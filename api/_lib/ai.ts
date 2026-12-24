// Provider-agnostic AI caller. Keys come only from process.env / the env passed by
// the local dev middleware. Nothing here is ever imported by client code.
import providersRaw from '../../config/providers.json' with { type: 'json' };

export type Env = Record<string, string | undefined>;
export type ChatMessage = { role: 'system' | 'user'; content: string };

interface ProviderCfg {
  label: string;
  kind: 'openai' | 'gemini';
  baseUrl?: string;
  baseUrlEnv?: string;
  model: string;
  envKey: string;
  envModel?: string;
  tokenParam?: 'max_tokens' | 'max_completion_tokens';
  reasoningEffort?: string;
  extraHeaders?: Record<string, string>;
}

interface ProvidersFile {
  order: string[];
  timeoutMs: number;
  retries: number;
  totalBudgetMs: number;
  providers: Record<string, ProviderCfg>;
}

const CONFIG = providersRaw as unknown as ProvidersFile;

export interface ConfiguredProvider {
  id: string;
  label: string;
  kind: 'openai' | 'gemini';
  baseUrl: string;
  model: string;
  apiKey: string;
  tokenParam: 'max_tokens' | 'max_completion_tokens';
  reasoningEffort?: string;
  extraHeaders?: Record<string, string>;
}

export interface AiDeps {
  fetchImpl?: typeof fetch;
  now?: () => number;
  timeoutMs?: number;
  totalBudgetMs?: number;
  retries?: number;
}

function readConfiguredProviders(env: Env): ConfiguredProvider[] {
  const out: ConfiguredProvider[] = [];
  for (const id of CONFIG.order) {
    const cfg = CONFIG.providers[id];
    if (!cfg) continue;
    const apiKey = (env[cfg.envKey] ?? '').trim();
    if (!apiKey) continue;
    const baseUrl = (cfg.baseUrlEnv ? (env[cfg.baseUrlEnv] ?? '').trim() : (cfg.baseUrl ?? '')).replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(baseUrl)) continue;
    const model = ((cfg.envModel ? env[cfg.envModel] : '') ?? '').trim() || cfg.model;
    if (!model) continue;
    out.push({
      id,
      label: cfg.label,
      kind: cfg.kind,
      baseUrl,
      model,
      apiKey,
      tokenParam: cfg.tokenParam ?? 'max_tokens',
      reasoningEffort: cfg.reasoningEffort,
      extraHeaders: cfg.extraHeaders,
    });
  }
  return out;
}

export function getConfiguredProviders(env: Env): ConfiguredProvider[] {
  return readConfiguredProviders(env);
}

export function providerOrder(): string[] {
  return CONFIG.order.slice();
}

export function providerTimeoutMs(): number {
  return CONFIG.timeoutMs;
}

function buildRequest(
  p: ConfiguredProvider,
  messages: ChatMessage[],
  maxTokens: number,
): { url: string; headers: Record<string, string>; body: string } {
  if (p.kind === 'gemini') {
    const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
    const user = messages.filter((m) => m.role === 'user').map((m) => m.content).join('\n\n');
    return {
      url: `${p.baseUrl}/models/${encodeURIComponent(p.model)}:generateContent`,
      headers: { 'content-type': 'application/json', 'x-goog-api-key': p.apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: {
          temperature: 0.9,
          maxOutputTokens: maxTokens,
          responseMimeType: 'application/json',
        },
      }),
    };
  }

  const body: Record<string, unknown> = {
    model: p.model,
    messages,
    temperature: 0.9,
    [p.tokenParam]: maxTokens,
  };
  if (p.reasoningEffort) body.reasoning_effort = p.reasoningEffort;
  return {
    url: `${p.baseUrl}/chat/completions`,
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${p.apiKey}`,
      ...(p.extraHeaders ?? {}),
    },
    body: JSON.stringify(body),
  };
}

function extractText(p: ConfiguredProvider, data: unknown): string | null {
  try {
    const root = data as Record<string, any>;
    if (p.kind === 'gemini') {
      const parts = root?.candidates?.[0]?.content?.parts;
      if (!Array.isArray(parts)) return null;
      const text = parts.map((part: any) => (typeof part?.text === 'string' ? part.text : '')).join('');
      return text.trim() || null;
    }
    const content = root?.choices?.[0]?.message?.content;
    if (typeof content === 'string') return content.trim() || null;
    if (Array.isArray(content)) {
      const text = content.map((c: any) => (typeof c?.text === 'string' ? c.text : '')).join('');
      return text.trim() || null;
    }
    return null;
  } catch {
    return null;
  }
}

type AttemptResult = { ok: true; text: string } | { ok: false; error: string };

async function callOnce(
  p: ConfiguredProvider,
  messages: ChatMessage[],
  maxTokens: number,
  timeoutMs: number,
  fetchImpl: typeof fetch,
): Promise<AttemptResult> {
  const { url, headers, body } = buildRequest(p, messages, maxTokens);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(200, timeoutMs));
  try {
    const res = await fetchImpl(url, { method: 'POST', headers, body, signal: controller.signal });
    if (!res.ok) return { ok: false, error: String(res.status) };
    const data = await res.json();
    const text = extractText(p, data);
    if (!text) return { ok: false, error: 'empty' };
    return { ok: true, text };
  } catch (err) {
    const name = (err as { name?: string } | null)?.name;
    return { ok: false, error: name === 'AbortError' ? 'timeout' : 'network' };
  } finally {
    clearTimeout(timer);
  }
}

function isHardFailure(error: string): boolean {
  return ['400', '401', '403', '404', '422'].includes(error);
}

export type GenerateResult<T> =
  | { ok: true; value: T; provider: string; providerId: string }
  | { ok: false; errors: string[] };

/**
 * Tries configured providers in order. Each provider gets a hard timeout and at
 * least one retry for transient failures (timeout, network, 429, 5xx, parse/validation).
 * Stops at the overall budget so a serverless request can never hang.
 */
export async function generateValidated<T>(
  messages: ChatMessage[],
  env: Env,
  validate: (raw: unknown) => { ok: true; value: T } | { ok: false; error: string },
  opts: { maxTokens: number; parse: (text: string) => unknown | null },
  deps: AiDeps = {},
): Promise<GenerateResult<T>> {
  const providers = readConfiguredProviders(env);
  const errors: string[] = [];
  if (providers.length === 0) return { ok: false, errors: ['no_providers_configured'] };

  const fetchImpl = deps.fetchImpl ?? fetch;
  const now = deps.now ?? (() => Date.now());
  const started = now();
  const timeoutMs = deps.timeoutMs ?? CONFIG.timeoutMs;
  const budgetMs = deps.totalBudgetMs ?? CONFIG.totalBudgetMs;
  const retries = deps.retries ?? CONFIG.retries;

  for (const p of providers) {
    for (let attempt = 0; attempt <= retries; attempt++) {
      const elapsed = now() - started;
      if (elapsed >= budgetMs) return { ok: false, errors: [...errors, 'budget_exhausted'] };

      const remaining = budgetMs - elapsed;
      const result = await callOnce(p, messages, opts.maxTokens, Math.min(timeoutMs, remaining), fetchImpl);

      if (result.ok) {
        const parsed = opts.parse(result.text);
        const validated = parsed === null ? { ok: false as const, error: 'invalid_json' } : validate(parsed);
        if (validated.ok) {
          return { ok: true, value: validated.value, provider: p.label, providerId: p.id };
        }
        errors.push(`${p.id}:invalid:${validated.error}`);
        // retry once on validation failure, then move on to the next provider
        continue;
      }

      errors.push(`${p.id}:${result.error}`);
      if (isHardFailure(result.error)) break; // bad key/model — don't waste a retry
      // transient failure: loop retries, then fall through to the next provider
    }
  }

  return { ok: false, errors };
}

/** Small helper used by the product-level tests (never logs keys or headers). */
export function describeProviderStatus(p: ConfiguredProvider): string {
  return `${p.label} (${p.id}) model=${p.model}`;
}
