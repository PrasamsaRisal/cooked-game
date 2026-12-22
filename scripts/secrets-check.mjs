// Fails if anything that looks like an API key is found in the repo or in dist/.
// Prints file paths + pattern labels only, never the matched text.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const SKIP_DIRS = new Set(['.git', 'node_modules', '.vercel', '.netlify', 'coverage', '.vite']);
const SKIP_FILES = new Set(['.env', 'package-lock.json']);
const MAX_BYTES = 2 * 1024 * 1024;

// Token-shaped patterns (prefix + enough entropy to be a real credential, not prose).
const PATTERNS = [
  { label: 'groq-key', re: /gsk_[A-Za-z0-9]{30,}/ },
  { label: 'google-api-key', re: /AIza[0-9A-Za-z_-]{30,}/ },
  { label: 'openrouter-key', re: /sk-or-v1-[A-Fa-f0-9]{32,}/ },
  { label: 'openai-style-key', re: /(?<![A-Za-z0-9])sk-[A-Za-z0-9_-]{24,}/ },
  { label: 'xai-key', re: /xai-[A-Za-z0-9]{24,}/ },
  { label: 'github-token', re: /(?:ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/ },
  { label: 'cerebras-key', re: /csk-[A-Za-z0-9]{24,}/ },
  { label: 'private-key-block', re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
];

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(path.join(dir, entry.name), out);
    } else if (entry.isFile()) {
      if (entry.name === '.env' || (entry.name.startsWith('.env.') && entry.name !== '.env.example')) continue;
      if (SKIP_FILES.has(entry.name)) continue;
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

const findings = [];
const files = walk(root);
for (const file of files) {
  const stat = fs.statSync(file);
  if (stat.size > MAX_BYTES) continue;
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    continue;
  }
  if (text.includes('\u0000')) continue;
  for (const p of PATTERNS) {
    if (p.re.test(text)) {
      findings.push(`${path.relative(root, file)}  [${p.label}]`);
    }
  }
}

const distDir = path.join(root, 'dist');
if (fs.existsSync(distDir)) {
  const distFiles = walk(distDir);
  if (!distFiles.length) findings.push('dist/  [empty dist directory]');
}

if (findings.length > 0) {
  console.error('SECRET CHECK FAILED — key-like strings found (values not shown):');
  for (const f of findings) console.error('  ' + f);
  process.exit(1);
}
console.log(`Secret check passed: scanned ${files.length} files (including dist/ if present). No key-like strings found.`);
