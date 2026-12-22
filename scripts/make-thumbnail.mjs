// Renders the 3:2 Devpost thumbnail (1200×800, <5MB) from the real pixel title screen.
//
//   node scripts/make-thumbnail.mjs                 # boots a throwaway Vite server on :5177
//   node scripts/make-thumbnail.mjs --url <base>    # use an already-running server
//
// Output: public/thumbnail.png (and public/thumbnail@2x.png at 1800×1200).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'public', 'thumbnail.png');
const out2x = path.join(root, 'public', 'thumbnail@2x.png');
const PORT = 5177;
const argUrl = process.argv.includes('--url') ? process.argv[process.argv.indexOf('--url') + 1] : null;
const base = argUrl || `http://127.0.0.1:${PORT}`;

async function waitFor(url, timeoutMs = 30_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`server did not start at ${url}`);
}

let server = null;
if (!argUrl) {
  server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], {
    cwd: root,
    stdio: 'ignore',
    detached: false,
  });
  await waitFor(base);
}

const browser = await chromium.launch();
try {
  for (const [file, width, height, scale] of [
    [out, 1200, 800, 1],
    [out2x, 1200, 800, 1.5],
  ]) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale });
    const page = await context.newPage();
    await page.goto(`${base}/?theme=neon&crt=on`, { waitUntil: 'load' });
    await page.evaluate(() => localStorage.clear());
    await page.goto(`${base}/?theme=neon&crt=on`, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready.then(() => true));
    await page.waitForSelector('.title-screen');
    await page.waitForTimeout(700);
    // Clean single-screen title frame: logo + flames + tagline + PLAY + how-to-play.
    await page.screenshot({ path: file, animations: 'disabled' });
    await context.close();
    console.log(`${path.relative(root, file)}  ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
  }
} finally {
  await browser.close();
  if (server) server.kill('SIGTERM');
}
