import { test, expect, type Page } from '@playwright/test';

/** Mobile layout checks (Pixel 7: 412x915). No horizontal overflow at any step. */
function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });
  return errors;
}

async function noOverflow(page: Page): Promise<void> {
  const { scrollW, innerW } = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
  }));
  expect(scrollW).toBeLessThanOrEqual(innerW);
}

test('mobile: title -> coping -> Day 1 round, keyboard hints hidden, no overflow', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/?speed=2');
  await page.evaluate(() => localStorage.clear());
  await page.goto('/?speed=2');

  await expect(page.locator('.title-screen')).toBeVisible();
  await expect(page.locator('h1')).toContainText('COOKED');
  await noOverflow(page);

  await page.click('#start-btn');
  // First visit shows the 10-second interactive practice card; skip it here.
  await expect(page.locator('.practice-screen')).toBeVisible();
  await page.click('#practice-skip');
  await expect(page.locator('.cope-card')).toHaveCount(3);
  await noOverflow(page);

  await page.click('[data-move="phone_away"]');
  await expect(page.locator('.playfield')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.ai-badge')).toContainText('AI:');
  await noOverflow(page);

  // Desktop-only keyboard hint is hidden on narrow screens.
  await expect(page.locator('.hints .h-keys')).toBeHidden();

  // Wait for at least one ping and resolve it via keyboard.
  await page.waitForFunction(
    () => {
      const st = (window as unknown as { __cookedState?: any }).__cookedState;
      return !!st && st.pings.some((p: any) => p.status === 'active');
    },
    null,
    { timeout: 10_000 },
  );
  const truth = await page.evaluate(() => {
    const st = (window as unknown as { __cookedState?: any }).__cookedState;
    return st.pings.find((p: any) => p.status === 'active')?.truth;
  });
  await page.keyboard.press(truth === 'noise' ? 'ArrowLeft' : 'Enter');
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const st = (window as unknown as { __cookedState?: any }).__cookedState;
          return st ? st.log.length : 0;
        }),
      { timeout: 5_000 },
    )
    .toBeGreaterThan(0);

  await noOverflow(page);
  expect(errors).toEqual([]);
});
