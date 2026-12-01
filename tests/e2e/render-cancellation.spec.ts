import { expect, test } from '@playwright/test';
import { createMultipagePdfFixture } from './pdf-fixtures';

const stressPdf = createMultipagePdfFixture(160);
const scrollTargets = [
  0.92, 0.04, 0.81, 0.12, 0.97, 0.02, 0.68, 0.24, 0.88, 0.08, 0.56, 0.16, 0.99, 0.01, 0.74, 0.31,
  0.93, 0.06, 0.62, 0.19, 0.84, 0.03, 0.5,
];

test('cancels obsolete renders during rapid bidirectional scrolling', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'render-cancellation-stress.pdf',
    mimeType: 'application/pdf',
    buffer: stressPdf,
  });

  await expect(page.locator('.performance-hud')).toBeVisible();
  await expect(page.locator('.document-name')).toHaveText('render-cancellation-stress.pdf');
  await expect(page.locator('[data-metric="rendered-pages"]')).not.toHaveText('0');

  const scrollport = page.locator('.viewer-scrollport');

  await scrollport.evaluate(async (element, targets) => {
    const maxScrollTop = element.scrollHeight - element.clientHeight;

    for (const target of targets) {
      element.scrollTop = Math.round(maxScrollTop * target);
      // One frame lets virtualization commit the new range before the next jump.
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
  }, scrollTargets);

  // Leave the viewer at a stable, non-edge position and wait for its visible page to render.
  await scrollport.evaluate((element) => {
    element.scrollTop = Math.round((element.scrollHeight - element.clientHeight) * 0.5);
  });

  await expect
    .poll(
      () =>
        scrollport
          .locator('[data-index] canvas')
          .evaluateAll((canvases) =>
            canvases.some((canvas) => (canvas as HTMLCanvasElement).style.opacity === '1'),
          ),
      { timeout: 15_000 },
    )
    .toBe(true);

  await expect(page.locator('[data-metric="active-renders"]')).toHaveText('0', {
    timeout: 15_000,
  });
  await expect(page.locator('[data-metric="queued-renders"]')).toHaveText('0', {
    timeout: 15_000,
  });
  await expect(page.getByTestId('pdf-load-error')).toHaveCount(0);

  const finalState = await page.evaluate(() => {
    const readMetric = (name: string) =>
      document.querySelector(`[data-metric="${name}"]`)?.textContent?.trim() ?? '';
    const scrollportElement = document.querySelector('.viewer-scrollport');

    return {
      renderedPages: Number(readMetric('rendered-pages')),
      canvasCount: scrollportElement?.querySelectorAll('canvas').length ?? 0,
      activeRenders: Number(readMetric('active-renders')),
      queuedRenders: Number(readMetric('queued-renders')),
    };
  });

  expect(finalState.renderedPages).toBeGreaterThan(0);
  expect(finalState.renderedPages).toBeLessThanOrEqual(12);
  expect(finalState.canvasCount).toBeLessThanOrEqual(12);
  expect(finalState.activeRenders).toBe(0);
  expect(finalState.queuedRenders).toBe(0);

  process.stdout.write(
    `\nDocuFlow render cancellation: ${JSON.stringify(
      { scrollJumps: scrollTargets.length, ...finalState },
      null,
      2,
    )}\n`,
  );
});
