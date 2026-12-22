// Prints set/missing per variable, then makes one tiny test call per configured provider.
// NEVER prints key values, request headers, full URLs, or provider response bodies.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnvFile } from './load-env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(fs.readFileSync(path.join(root, 'config', 'providers.json'), 'utf8'));
const env = { ...loadEnvFile(path.join(root, '.env')), ...process.env };

const VARS = [
  'GROQ_API_KEY',
  'GROQ_MODEL',
  'GEMINI_API_KEY',
  'GEMINI_MODEL',
  'OMNIROUTE_BASE_URL',
  'OMNIROUTE_API_KEY',
  'OMNIROUTE_MODEL',
  'CEREBRAS_API_KEY',
  'CEREBRAS_MODEL',
  'OPENROUTER_API_KEY',
  'OPENROUTER_MODEL',
];

console.log('COOKED — key check (values are never printed)\n');
for (const name of VARS) {
  console.log(`${name}: ${(env[name] ?? '').trim() ? 'set' : 'missing'}`);
}

function isPrivateHost(rawUrl) {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (host === 'localhost' || host === '::1' || host === '0.0.0.0' || host.endsWith('.local')) return true;
    if (host.startsWith('127.') || host.startsWith('10.') || host.startsWith('192.168.')) return true;
    const m = host.match(/^172\.(\d+)\./);
    if (m && Number(m[1]) >= 16 && Number(m[1]) <= 31) return true;
    if (host.startsWith('169.254.')) return true;
    return false;
  } catch {
    return true;
  }
}

function providerConfig(id) {
  const cfg = config.providers[id];
  if (!cfg) return null;
  const apiKey = (env[cfg.envKey] ?? '').trim();
  const baseUrl = (cfg.baseUrlEnv ? (env[cfg.baseUrlEnv] ?? '').trim() : (cfg.baseUrl ?? '')).replace(/\/+$/, '');
  const model = ((cfg.envModel ? env[cfg.envModel] : '') ?? '').trim() || cfg.model;
  if (!apiKey || !baseUrl || !model) return null;
  return { id, cfg, apiKey, baseUrl, model };
}

async function testOpenAICompatible(p) {
  const { cfg, apiKey, baseUrl, model } = p;
  const body = {
    model,
    messages: [{ role: 'user', content: 'Reply with the single word: OK' }],
    temperature: 0,
    [cfg.tokenParam ?? 'max_tokens']: 32,
  };
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${apiKey}`,
      ...(cfg.extraHeaders ?? {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12000),
  });
  await res.arrayBuffer().catch(() => {});
  return res.ok;
}

async function testGemini(p) {
  const { apiKey, baseUrl, model } = p;
  const res = await fetch(`${baseUrl}/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: 'Reply with the single word: OK' }] }],
      generationConfig: { maxOutputTokens: 16, temperature: 0 },
    }),
    signal: AbortSignal.timeout(12000),
  });
  await res.arrayBuffer().catch(() => {});
  return res.ok;
}

console.log('\nProvider tests (in fallback order):');
let tested = 0;
for (const id of config.order) {
  const p = providerConfig(id);
  if (!p) {
    console.log(`- ${id}: skipped (not configured)`);
    continue;
  }
  tested += 1;
  if (id === 'omniroute' && isPrivateHost(p.baseUrl)) {
    console.log('- omniroute: WARNING — base URL is a local/private address; Vercel cannot reach it. Configure Groq or Gemini for production.');
  }
  try {
    const ok = p.cfg.kind === 'gemini' ? await testGemini(p) : await testOpenAICompatible(p);
    if (ok) {
      console.log(`- ${id} [${p.model}]: OK`);
    } else {
      console.log(`- ${id} [${p.model}]: FAILED`);
    }
  } catch (err) {
    const name = err?.name === 'TimeoutError' || err?.name === 'AbortError' ? 'timeout' : 'network error';
    console.log(`- ${id} [${p.model}]: FAILED (${name})`);
  }
}

if (tested === 0) {
  console.log('\nNo providers configured. The game still works 100% on the built-in fallback pool.');
} else {
  console.log('\nNote: FAILED above does not include HTTP codes or response bodies on purpose. Check the provider dashboard for the key/model/quota.');
}
