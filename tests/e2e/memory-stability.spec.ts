import { expect, test } from '@playwright/test';
import { createMultipagePdfFixture } from './pdf-fixtures';

const stressPdf = createMultipagePdfFixture(160);
const cycles = 6;

test('keeps rendered canvas memory bounded across repeated document and scroll cycles', async ({
  page,
}) => {
  await page.goto('/');

  let peakCanvasMemoryMb = 0;
  let peakRenderedPages = 0;

  for (let cycle = 0; cycle < cycles; cycle += 1) {
    const name = `memory-cycle-${cycle + 1}.pdf`;

    await page.locator('input[type="file"]').setInputFiles({
      name,
      mimeType: 'application/pdf',
      buffer: stressPdf,
    });

    await expect(page.locator('.performance-hud')).toBeVisible();
    await expect(page.locator('.document-name')).toHaveText(name);
    await expect(page.locator('[data-metric="rendered-pages"]')).not.toHaveText('0');

    const scrollport = page.locator('.viewer-scrollport');

    await scrollport.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    await expect.poll(() => scrollport.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    await scrollport.evaluate((element) => {
      element.scrollTop = 0;
    });

    await expect(page.locator('[data-metric="active-renders"]')).toHaveText('0', {
      timeout: 10_000,
    });
    await expect(page.locator('[data-metric="queued-renders"]')).toHaveText('0', {
      timeout: 10_000,
    });

    const metrics = await page.evaluate(() => {
      const readMetric = (name: string) =>
        document.querySelector(`[data-metric="${name}"]`)?.textContent?.trim() ?? '';

      return {
        memoryMb: Number.parseFloat(readMetric('canvas-memory')),
        renderedPages: Number(readMetric('rendered-pages')),
        canvasCount: document.querySelectorAll('.viewer-scrollport canvas').length,
        devicePixelRatio: window.devicePixelRatio,
      };
    });

    peakCanvasMemoryMb = Math.max(peakCanvasMemoryMb, metrics.memoryMb);
    peakRenderedPages = Math.max(peakRenderedPages, metrics.renderedPages);

    expect(metrics.devicePixelRatio).toBe(1);
    expect(metrics.canvasCount).toBeLessThanOrEqual(12);
    expect(metrics.renderedPages).toBeLessThanOrEqual(12);
    expect(metrics.memoryMb).toBeLessThan(64);
    await expect(page.getByTestId('pdf-load-error')).toHaveCount(0);
  }

  process.stdout.write(
    `\nDocuFlow memory stability: ${JSON.stringify(
      {
        cycles,
        pagesPerDocument: 160,
        devicePixelRatio: 1,
        peakCanvasMemoryMb,
        peakRenderedPages,
      },
      null,
      2,
    )}\n`,
  );
});
