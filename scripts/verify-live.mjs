#!/usr/bin/env node
// Post-deploy check: hits the deployed game's own /api endpoints with a tiny valid
// payload and reports which AI mode is active. Takes only a public URL; reads no
// local secrets and prints no headers. Usage:
//   npm run check:live -- https://your-deployment.vercel.app
const base = (process.argv[2] || 'https://cooked-game.vercel.app').replace(/\/+$/, '');

if (!/^https?:\/\//.test(base)) {
  console.error('Usage: npm run check:live -- https://your-deployment.vercel.app');
  process.exit(2);
}

const slots = [
  { id: 'qa-1', category: 'noise', truth: 'noise', sender_type: 'reels', style: 'reels', bias: null },
  { id: 'qa-2', category: 'matters', truth: 'matters', sender_type: 'mom', style: 'sms', bias: null },
  { id: 'qa-3', category: 'trap', truth: 'noise', sender_type: 'spam', style: 'urgent', bias: 'urgent_bait' },
];

const dayBody = {
  day: 2,
  cooked: 20,
  coping_move: 'night_plan',
  mistakes: [],
  swiped_matters_count: 0,
  kept_noise_count: 0,
  weak_spot: 'none',
  slots,
  seed: 12345,
  stats: { keptNoise: 0, swipedMatters: 0, expiredMatters: 0, mattersMissed: 0, keptUrgent: 0, keptReels: 0, noiseDismissed: 0, mattersKept: 0 },
};

const autopsyBody = {
  day: 2,
  cooked: 100,
  sanity: 0,
  score: 420,
  won: false,
  days_survived: 1,
  max_combo: 6,
  weak_spot: 'none',
  mistakes: [],
  stats: { keptNoise: 2, swipedMatters: 0, expiredMatters: 1, mattersMissed: 1, keptUrgent: 1, keptReels: 1, noiseDismissed: 8, mattersKept: 5 },
  seed: 12345,
};

async function post(path, body) {
  const started = Date.now();
  const res = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const ms = Date.now() - started;
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* non-JSON */
  }
  return { status: res.status, ms, data };
}

let failed = false;

console.log(`COOKED live check → ${base}\n`);

// 1. the page itself
try {
  const page = await fetch(base, { signal: AbortSignal.timeout(15000) });
  const html = await page.text();
  const ok = page.ok && /<title>COOKED/i.test(html) && html.includes('/assets/');
  console.log(`page:          ${ok ? 'OK' : 'UNEXPECTED'} (HTTP ${page.status})`);
  if (!ok) failed = true;
} catch (err) {
  console.log(`page:          UNREACHABLE (${err?.name === 'TimeoutError' ? 'timeout' : 'network error'})`);
  failed = true;
}

// 2. /api/notifications
try {
  const r = await post('/api/notifications', dayBody);
  const d = r.data ?? {};
  const notes = Array.isArray(d.notifications) ? d.notifications : [];
  const idsOk = notes.length === slots.length && slots.every((s) => notes.some((n) => n.id === s.id));
  if (r.status === 200 && idsOk && typeof d.roast === 'string' && typeof d.weak_spot_line === 'string') {
    const mode = d.source === 'live' ? `LIVE (${d.provider ?? 'provider'})` : 'FALLBACK (no AI provider configured or all failed)';
    console.log(`notifications: 200 in ${r.ms}ms · AI mode: ${mode} · ${notes.length}/${slots.length} slots filled`);
    console.log(`  sample:       ${notes.map((n) => `${n.sender}: ${n.text}`).slice(0, 2).join(' | ')}`);
    console.log(`  weak line:    ${d.weak_spot_line}`);
  } else {
    console.log(`notifications: UNEXPECTED (HTTP ${r.status}${r.status === 404 ? ' — /api functions not deployed?' : ''})`);
    failed = true;
  }
} catch (err) {
  console.log(`notifications: UNREACHABLE (${err?.name === 'TimeoutError' ? 'timeout' : 'network error'})`);
  failed = true;
}

// 3. /api/autopsy
try {
  const r = await post('/api/autopsy', autopsyBody);
  const d = r.data ?? {};
  if (r.status === 200 && typeof d.autopsy === 'string' && d.autopsy.length >= 40) {
    const mode = d.source === 'live' ? `LIVE (${d.provider ?? 'provider'})` : 'FALLBACK';
    console.log(`autopsy:       200 in ${r.ms}ms · AI mode: ${mode} · ${d.autopsy.length} chars`);
    console.log(`  text:         ${d.autopsy.slice(0, 120)}${d.autopsy.length > 120 ? '…' : ''}`);
  } else {
    console.log(`autopsy:       UNEXPECTED (HTTP ${r.status})`);
    failed = true;
  }
} catch (err) {
  console.log(`autopsy:       UNREACHABLE (${err?.name === 'TimeoutError' ? 'timeout' : 'network error'})`);
  failed = true;
}

console.log('');
if (failed) {
  console.log('Result: something is off — check the Vercel deployment log and that the URL is the production domain.');
  process.exit(1);
}
console.log('Result: deployment is healthy. Open the URL, play Day 1 (always fallback), then check the Day 2 HUD badge.');
