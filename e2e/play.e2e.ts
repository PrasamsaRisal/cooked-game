import { test, expect, type Page } from '@playwright/test';

/**
 * End-to-end gameplay tests. They drive the real UI (title -> coping -> 7 rounds
 * -> debriefs -> result) with the same keyboard controls a player uses.
 * `?speed=3` is a dev-only fast-forward; `window.__cookedState` is the dev-only
 * state hook the round loop mirrors each frame.
 */

type Mode = 'correct' | 'keep-all' | 'sloppy';

interface ActivePing {
  truth: 'noise' | 'matters';
  remaining: number;
}

interface Snapshot {
  status: string;
  day: number;
  cooked: number;
  sanity: number;
  active: ActivePing[];
  summary: boolean;
  result: boolean;
}

async function snapshot(page: Page): Promise<Snapshot | null> {
  return page.evaluate(() => {
    const st = (window as unknown as { __cookedState?: any }).__cookedState;
    const summary = !!document.querySelector('.summary-screen');
    const result = !!document.querySelector('.result-screen');
    if (!st) return summary || result ? ({ status: 'none', day: 0, cooked: 0, sanity: 0, active: [], summary, result } as Snapshot) : null;
    return {
      status: st.status,
      day: st.day,
      cooked: st.cooked,
      sanity: st.sanity,
      active: st.pings
        .filter((p: any) => p.status === 'active')
        .map((p: any) => ({ truth: p.truth, remaining: p.expiresAt - st.elapsed })),
      summary,
      result,
    };
  });
}

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });
  return errors;
}

async function openFresh(page: Page, speed = 3): Promise<void> {
  await page.goto(`/?speed=${speed}`);
  await page.evaluate(() => localStorage.clear());
  await page.goto(`/?speed=${speed}`);
  await expect(page.locator('.title-screen')).toBeVisible();
}

/** Plays the current day until the round ends (or summary/result shows). */
async function playRound(page: Page, mode: Mode): Promise<void> {
  let noiseKept = 0;
  await page.waitForFunction(
    () => {
      const st = (window as unknown as { __cookedState?: any }).__cookedState;
      return !!st || !!document.querySelector('.summary-screen') || !!document.querySelector('.result-screen');
    },
    null,
    { timeout: 20_000 },
  );

  for (let i = 0; i < 3000; i++) {
    const info = await snapshot(page);
    if (!info || info.summary || info.result) return;
    if (info.status !== 'running') {
      await page.waitForTimeout(40);
      continue;
    }
    const oldest = info.active[0];
    if (oldest) {
      const shouldAct = mode !== 'correct' || oldest.remaining < 1600 || info.active.length >= 3;
      if (shouldAct) {
        let keep: boolean;
        if (mode === 'keep-all') keep = true;
        else if (mode === 'sloppy') {
          // Keep noise early so the debrief finds a weak spot, then swipe the rest.
          keep = oldest.truth === 'matters' || noiseKept < 5;
          if (keep && oldest.truth === 'noise') noiseKept += 1;
        } else keep = oldest.truth === 'matters';
        await page.keyboard.press(keep ? 'Enter' : 'ArrowLeft');
      }
    }
    await page.waitForTimeout(35);
  }
  throw new Error(`round did not finish (day ${(await snapshot(page))?.day})`);
}

test.describe('COOKED — full game', () => {
  test('winning run: 7 days, debriefs, Remote-Ready result, share card, restart', async ({ page }) => {
    test.setTimeout(180_000);
    const errors = collectErrors(page);
    await openFresh(page, 3);

    await page.click('#start-btn');
    // First visit shows the 10-second interactive practice card; skip it here.
    await expect(page.locator('.practice-screen')).toBeVisible();
    await page.click('#practice-skip');
    await expect(page.locator('.cope-card')).toHaveCount(3);

    const copings = ['night_plan', 'phone_away', 'study_partner'];
    let sawSummary = false;

    for (let day = 1; day <= 7; day++) {
      await expect(page.locator('.cope-card')).toHaveCount(3, { timeout: 15_000 });
      const move = copings[(day - 1) % 3];
      await page.click(`[data-move="${move}"]`);

      await playRound(page, 'correct');
      await expect
        .poll(async () => (await snapshot(page))?.summary || (await snapshot(page))?.result, { timeout: 15_000 })
        .toBe(true);

      if (day < 7) {
        await expect(page.locator('.summary-screen')).toBeVisible();
        sawSummary = true;

        // Debrief sanity checks: stats, weak spot card, reveals or none, AI status strip.
        await expect(page.locator('.weak-card')).toBeVisible();
        await expect(page.locator('.reveal-row').first()).toBeVisible();
        await expect
          .poll(() => page.locator('#ai-tomorrow').getAttribute('data-source'), { timeout: 12_000 })
          .toMatch(/^(live|fallback)$/);
        const strip = await page.locator('#ai-tomorrow').innerText();
        expect(strip.length).toBeGreaterThan(10);

        await page.click('#continue-btn');
      }
    }

    expect(sawSummary).toBe(true);
    await expect(page.locator('.result-screen')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.result-screen')).toHaveClass(/win/);

    const title = (await page.locator('.verdict-title').innerText()).trim();
    expect(['Remote-Ready', 'Well Done']).toContain(title);
    await expect(page.locator('.verdict .eyebrow')).toContainText('DAY 7/7');

    const autopsy = (await page.locator('#autopsy-text').innerText()).trim();
    expect(autopsy.length).toBeGreaterThanOrEqual(40);
    expect(autopsy.length).toBeLessThanOrEqual(600);
    expect(autopsy).not.toMatch(/\{\w+\}/);
    expect(autopsy).not.toContain('×0');
    await expect(page.locator('#autopsy-meta')).toContainText('AI mode:');

    // Share canvas is drawn at 1080x1350 and the share/download button is available.
    const canvas = await page.evaluate(() => {
      const c = document.querySelector<HTMLCanvasElement>('#share-canvas');
      if (!c) return null;
      const ctx = c.getContext('2d');
      const px = ctx?.getImageData(0, 0, 1, 1).data;
      return { w: c.width, h: c.height, nonEmpty: !!px && px[3] === 255 };
    });
    expect(canvas).toEqual({ w: 1080, h: 1350, nonEmpty: true });
    await expect(page.locator('#share-btn')).toBeEnabled();

    // Best score + streak persisted.
    const stored = await page.evaluate(() => ({
      best: JSON.parse(localStorage.getItem('cooked.v1.best') ?? 'null') as { score: number; title: string } | null,
      streak: JSON.parse(localStorage.getItem('cooked.v1.streak') ?? 'null') as { count: number; last: string } | null,
    }));
    expect(stored.best?.score).toBeGreaterThan(0);
    expect(stored.best?.title).toBe(title);
    expect(stored.streak?.count).toBeGreaterThanOrEqual(1);
    expect(stored.streak?.last).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    // One-button restart returns to the coping screen; back to title shows the best line.
    await page.click('#again-btn');
    await expect(page.locator('.cope-card')).toHaveCount(3);
    await page.click('#quit-btn');
    await expect(page.locator('.title-screen')).toBeVisible();
    await expect(page.locator('.best-line')).toContainText(String(stored.best!.score));

    expect(errors).toEqual([]);
  });

  test('loss run: weak spot found, Fully Cooked result, real autopsy numbers', async ({ page }) => {
    test.setTimeout(180_000);
    const errors = collectErrors(page);
    await openFresh(page, 3);

    await page.click('#start-btn');
    // First visit shows the 10-second interactive practice card; skip it here.
    await expect(page.locator('.practice-screen')).toBeVisible();
    await page.click('#practice-skip');
    let weakSpotChecked = false;

    for (let day = 1; day <= 7; day++) {
      await expect(page.locator('.cope-card')).toHaveCount(3, { timeout: 15_000 });
      await page.click('[data-move="night_plan"]');

      // Day 1: keep some noise but survive to the debrief so the weak spot can be named.
      // Day 2+: keep everything so the oven wins quickly.
      await playRound(page, day === 1 ? 'sloppy' : 'keep-all');
      await expect
        .poll(async () => (await snapshot(page))?.summary || (await snapshot(page))?.result, { timeout: 15_000 })
        .toBe(true);

      const ended = await page.locator('.result-screen').count();
      if (ended) break;

      await expect(page.locator('.summary-screen')).toBeVisible();
      if (!weakSpotChecked) {
        await expect(page.locator('.weak-card')).toHaveClass(/found/);
        await expect(page.locator('.weak-card .tag')).toContainText(/WEAK SPOT FOUND/i);
        await expect(page.locator('.reveal-row').first()).toBeVisible();
        weakSpotChecked = true;
      }
      await page.click('#continue-btn');
    }

    expect(weakSpotChecked).toBe(true);
    await expect(page.locator('.result-screen')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.result-screen')).toHaveClass(/loss/);
    await expect(page.locator('.verdict-title')).toHaveText('Fully Cooked');
    await expect(page.locator('.verdict .eyebrow')).toContainText(/COOKED ON DAY [1-7]\/7/);

    const autopsy = (await page.locator('#autopsy-text').innerText()).trim();
    expect(autopsy.length).toBeGreaterThanOrEqual(40);
    expect(autopsy).not.toMatch(/\{\w+\}/);
    expect(autopsy).not.toContain('×0');
    await expect(page.locator('#autopsy-meta')).toContainText('AI mode:');

    const canvas = await page.evaluate(() => {
      const c = document.querySelector<HTMLCanvasElement>('#share-canvas');
      return c ? { w: c.width, h: c.height } : null;
    });
    expect(canvas).toEqual({ w: 1080, h: 1350 });

    expect(errors).toEqual([]);
  });
});
