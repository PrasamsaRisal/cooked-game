import { test, expect, chromium, type Browser, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Visual regression / design-verification loop.
 *
 *   npm run test:visual
 *
 * Boots the dev server (playwright.config.ts -> webServer on :5174) and, for
 * every one of the 4 pixel themes × (mobile 390×844, desktop 1280×800):
 *   1. opens the homepage (checks COOKED title, how-to-play above the fold on
 *      mobile, theme switch changes the CSS variables),
 *   2. clicks PLAY, swipes the practice ping left with a real pointer drag,
 *   3. starts Day 1, drag-swipes a real ping, lets the day finish -> daily report,
 *   4. jumps to Day 7 (`?startDay=7`, dev-only) -> boss round,
 *   5. lets the boss day play out -> result screen.
 * Screenshots go to ./screenshots/<theme>-<viewport>-<screen>.png.
 * The test also fails on console errors, page errors or failed requests
 * (the AI endpoints are deliberately aborted to exercise the offline fallback).
 */

const BASE = process.env.VISUAL_BASE || 'http://127.0.0.1:5176';
const OUT = path.resolve(process.cwd(), 'screenshots');
const SPEED = 4;

const THEMES = ['neon', 'gameboy', 'synthwave', 'paper'] as const;
type Theme = (typeof THEMES)[number];

const VIEWPORTS = [
  { name: 'mobile', width: 390, height: 844 },
  { name: 'desktop', width: 1280, height: 800 },
] as const;
type ViewportDef = (typeof VIEWPORTS)[number];

interface StatePing {
  id: string;
  truth: 'noise' | 'matters';
  status: string;
}

interface Snapshot {
  status: string;
  day: number;
  active: StatePing[];
  summary: boolean;
  result: boolean;
}

function isAllowedError(text: string): boolean {
  // AI endpoint is intentionally aborted to test the offline fallback path.
  return /api\/(notifications|autopsy)/i.test(text);
}

function attachListeners(page: Page): { consoleErrors: string[]; pageErrors: string[]; failed: string[] } {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const failed: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    // Chromium logs a bare "Failed to load resource" for the aborted AI call;
    // the resource URL is only available on msg.location().
    const url = msg.location()?.url ?? '';
    if (isAllowedError(text) || isAllowedError(url)) return;
    consoleErrors.push(`${text} ${url}`.trim());
  });
  page.on('requestfailed', (req) => {
    if (/\/api\/(notifications|autopsy)/.test(req.url())) return;
    failed.push(`${req.method()} ${req.url()} :: ${req.failure()?.errorText ?? 'failed'}`);
  });
  return { consoleErrors, pageErrors, failed };
}

async function shot(page: Page, name: string, fullPage = false): Promise<void> {
  // Let fonts, pop-in animations and pixel particles settle for a clean frame.
  await page.waitForTimeout(220);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage, animations: 'disabled' });
}

async function snapshot(page: Page): Promise<Snapshot | null> {
  return page.evaluate(() => {
    const st = (window as unknown as { __cookedState?: any }).__cookedState;
    const summary = !!document.querySelector('.summary-screen');
    const result = !!document.querySelector('.result-screen');
    if (!st) return summary || result ? { status: 'none', day: 0, active: [], summary, result } : null;
    return {
      status: st.status,
      day: st.day,
      active: st.pings
        .filter((p: any) => p.status === 'active')
        .map((p: any) => ({ id: p.id, truth: p.truth, status: p.status })),
      summary,
      result,
    };
  });
}

/** Real mouse-pointer drag on an element, used for the practice card + round cards. */
async function dragEl(page: Page, selector: string, dx: number): Promise<void> {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`no bounding box for ${selector}`);
  const sx = box.x + box.width / 2;
  const sy = box.y + Math.min(box.height - 10, box.height / 2);
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move(sx + dx * 0.35, sy + 4, { steps: 3 });
  await page.mouse.move(sx + dx * 0.75, sy + 8, { steps: 3 });
  await page.mouse.move(sx + dx, sy + 10, { steps: 3 });
  await page.mouse.up();
}

async function runCombo(browser: Browser, theme: Theme, vp: ViewportDef): Promise<void> {
  const tag = `${theme}-${vp.name}`;
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  const errs = attachListeners(page);
  // Abort both AI routes: the game must fall back locally and stay deterministic.
  await page.route('**/api/**', (route) => route.abort());

  // ---- HOME -------------------------------------------------------------
  await page.goto(`${BASE}/?theme=${theme}`);
  await page.evaluate(() => localStorage.clear());
  await page.goto(`${BASE}/?theme=${theme}&speed=${SPEED}`, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await expect(page.locator('.title-screen')).toBeVisible();
  await expect(page.locator('h1')).toContainText('COOKED');
  await expect(page.locator('#start-btn')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  await expect(page.locator('.howto')).toBeVisible();
  await expect(page.locator('.howto-step')).toHaveCount(3);

  // how-to-play must be readable without scrolling on a phone home screen.
  const fold = await page.evaluate(() => {
    const r = document.querySelector('.howto')!.getBoundingClientRect();
    return {
      bottom: r.bottom,
      top: r.top,
      innerH: window.innerHeight,
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    };
  });
  expect(fold.scrollW, `${tag}: horizontal overflow on home`).toBeLessThanOrEqual(fold.innerW);
  if (vp.name === 'mobile') {
    expect(fold.top, `${tag}: how-to starts in viewport`).toBeGreaterThanOrEqual(0);
    expect(fold.bottom, `${tag}: how-to fully above the fold on mobile`).toBeLessThanOrEqual(fold.innerH + 1);
  }
  await shot(page, `${tag}-home`);

  // Theme switching UI must actually swap the CSS variables.
  const varOf = () =>
    page.evaluate(() => {
      const cs = getComputedStyle(document.documentElement);
      return [cs.getPropertyValue('--bg').trim(), cs.getPropertyValue('--lime').trim(), cs.getPropertyValue('--cream').trim()].join('|');
    });
  const beforeTheme = await varOf();
  const other: Theme = theme === 'paper' ? 'neon' : 'paper';
  await page.click(`[data-theme-btn="${other}"]`);
  await expect(page.locator('html')).toHaveAttribute('data-theme', other);
  const afterTheme = await varOf();
  expect(afterTheme, `${tag}: theme switch must change CSS vars`).not.toBe(beforeTheme);
  // Screenshot the alternate theme once per viewport as proof of the swap.
  if (theme === 'neon') await shot(page, `${tag}-theme-${other}`);
  await page.click(`[data-theme-btn="${theme}"]`);
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  expect(await varOf()).toBe(beforeTheme);

  // ---- PRACTICE (first visit) --------------------------------------------
  await page.click('#start-btn');
  await expect(page.locator('.practice-screen')).toBeVisible();
  await expect(page.locator('#practice-ping')).toBeVisible();
  await shot(page, `${tag}-practice`);

  // A real pointer drag to the LEFT must dismiss the demo noise ping.
  await dragEl(page, '#practice-ping', -150);
  await expect(page.locator('#practice-result')).toHaveClass(/show/, { timeout: 4000 });
  await expect(page.locator('#practice-result')).toContainText('Nice! Now survive 7 days.');
  await expect(page.locator('#practice-go')).toBeVisible();
  await shot(page, `${tag}-practice-done`);
  await page.click('#practice-go');

  // ---- DAY 1: coping -> round -> report card ------------------------------
  await expect(page.locator('.cope-card')).toHaveCount(3);
  await page.click('[data-move="night_plan"]');
  await expect(page.locator('.playfield')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.ai-badge')).toContainText('AI:');
  await expect(page.locator('#player-sprite')).toBeVisible();
  await expect(page.locator('#chai-btn')).toBeVisible();

  // Wait until a couple of pings are stacked on screen (a more honest mid-round
  // frame than a single lonely card), then let the pop-in animation settle.
  await page.waitForFunction(
    () => {
      const st = (window as unknown as { __cookedState?: any }).__cookedState;
      return !!st && st.status === 'running' && st.pings.filter((p: any) => p.status === 'active').length >= 2;
    },
    null,
    { timeout: 15_000 },
  );
  await page.waitForTimeout(320);
  await shot(page, `${tag}-round`);

  // Real pointer-drag swipe on an active noise ping (drag in either direction =
  // dismiss/swipe; tap = keep). If a ping expires mid-drag, try the next one.
  let swipedId: string | null = null;
  for (let attempt = 0; attempt < 18 && !swipedId; attempt++) {
    const snap = await snapshot(page);
    if (!snap || snap.summary || snap.result) break;
    const target = snap.active.find((p) => p.truth === 'noise') ?? null;
    if (!target) {
      await page.waitForTimeout(80);
      continue;
    }
    // Only drag a card that is alive, has finished its pop-in animation and is
    // actually the top element at its own centre (a scaled pop-in card is not
    // hit-testable at its bounding-box centre yet).
    const ready = await page.evaluate(
      (id) => {
        const st = (window as unknown as { __cookedState?: any }).__cookedState;
        if (st?.status !== 'running' || !st.pings.some((p: any) => p.id === id && p.status === 'active')) return false;
        const el = document.querySelector<HTMLElement>(`.ping-slot[data-id="${id}"] .ping`);
        if (!el) return false;
        if (el.getAnimations().some((a) => a.playState === 'running')) return false;
        const r = el.getBoundingClientRect();
        const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return !!top && el.contains(top);
      },
      target.id,
    );
    if (!ready) {
      await page.waitForTimeout(75);
      continue;
    }
    try {
      await dragEl(page, `.ping-slot[data-id="${target.id}"] .ping`, -150);
      await page.waitForTimeout(110);
      const rec = await page.evaluate(
        (id) => {
          const st = (window as unknown as { __cookedState?: any }).__cookedState;
          const p = st?.pings.find((x: any) => x.id === id);
          return p ? p.status : null;
        },
        target.id,
      );
      if (rec === 'swiped') swipedId = target.id;
    } catch {
      // Ping expired mid-drag (fast-forward); try the next one.
    }
  }
  expect(swipedId, `${tag}: pointer-drag swipe should dismiss (swipe) a round ping`).not.toBeNull();

  // Finish Day 1 correctly with the keyboard, exactly like a player would.
  for (let i = 0; i < 1200; i++) {
    const info = await snapshot(page);
    if (!info || info.summary || info.result) break;
    if (info.status === 'running' && info.active.length) {
      const p = info.active[0];
      await page.keyboard.press(p.truth === 'noise' ? 'ArrowLeft' : 'Enter');
    }
    await page.waitForTimeout(30);
  }
  await expect(page.locator('.summary-screen')).toBeVisible({ timeout: 15_000 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.locator('.report-card')).toBeVisible();
  await expect(page.locator('.report-mood')).toBeVisible();
  await shot(page, `${tag}-summary`, true);

  // ---- BOSS ROUND (Day 7, dev-only jump) -----------------------------------
  await page.goto(`${BASE}/?theme=${theme}&speed=${SPEED}&startDay=7`, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await expect(page.locator('.title-screen')).toBeVisible();
  await page.click('#start-btn');
  await expect(page.locator('.cope-card')).toHaveCount(3);
  await page.click('[data-move="night_plan"]');
  await expect(page.locator('#boss-layer')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#boss-sprite')).toBeVisible();
  await expect(page.locator('.game-screen')).toHaveClass(/storm/);
  await page.waitForFunction(
    () => {
      const st = (window as unknown as { __cookedState?: any }).__cookedState;
      return !!st && st.status === 'running' && st.pings.filter((p: any) => p.status === 'active').length >= 1;
    },
    null,
    { timeout: 15_000 },
  );
  await page.waitForTimeout(140);
  await shot(page, `${tag}-boss`);

  // ---- RESULT (let the boss day overwhelm the desk; fallback AI) ------------
  await expect(page.locator('.result-screen')).toBeVisible({ timeout: 60_000 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.locator('#autopsy-text')).not.toBeEmpty();
  await expect(page.locator('#share-canvas')).toBeVisible();
  await shot(page, `${tag}-result`, true);

  // ---- invariants for this theme × viewport --------------------------------
  expect(errs.pageErrors, `${tag}: page errors`).toEqual([]);
  expect(errs.consoleErrors, `${tag}: console errors`).toEqual([]);
  expect(errs.failed, `${tag}: failed requests`).toEqual([]);
  await context.close();
}

test.describe('COOKED visual loop', () => {
  test.beforeAll(() => {
    fs.mkdirSync(OUT, { recursive: true });
    for (const f of fs.readdirSync(OUT)) {
      if (f.endsWith('.png')) fs.rmSync(path.join(OUT, f));
    }
  });

  for (const theme of THEMES) {
    for (const vp of VIEWPORTS) {
      test(`${theme} · ${vp.name}: home → practice → round → report → boss → result`, async () => {
        test.setTimeout(150_000);
        const browser = await chromium.launch();
        try {
          await runCombo(browser, theme, vp);
        } finally {
          await browser.close();
        }
      });
    }
  }

  test('all 4 themes × 2 viewports produced their screenshots', async () => {
    const files = fs.readdirSync(OUT).filter((f) => f.endsWith('.png')).sort();
    const expected: string[] = [];
    for (const theme of THEMES) {
      for (const vp of VIEWPORTS) {
        for (const scr of ['home', 'practice', 'practice-done', 'round', 'summary', 'boss', 'result']) {
          expected.push(`${theme}-${vp.name}-${scr}.png`);
        }
      }
    }
    for (const f of expected) expect(files, `missing screenshot ${f}`).toContain(f);
    expect(files.length, 'screenshot count').toBeGreaterThanOrEqual(expected.length);
  });
});
