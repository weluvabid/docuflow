import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createGeometryPdfFixture } from './pdf-fixtures';

const pageSizes = [
  { width: 612, height: 792 }, // portrait
  { width: 792, height: 612 }, // landscape
  { width: 700, height: 700 }, // square
  { width: 400, height: 1000 }, // tall
  { width: 1000, height: 400 }, // wide
  { width: 14_400, height: 18_000 }, // unusually large media box
] as const;
const geometryPdf = createGeometryPdfFixture(pageSizes);

async function waitForRenderedPage(page: Page, pageNumber: number) {
  const canvas = page.locator(`canvas[aria-label="Page ${pageNumber}"]`);

  await expect(canvas).toBeAttached({ timeout: 10_000 });
  await expect
    .poll(() => canvas.evaluate((element) => (element as HTMLCanvasElement).style.opacity), {
      timeout: 15_000,
    })
    .toBe('1');

  return canvas;
}

test('renders mixed page geometries correctly at high DPI and after viewport resizing', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await page.evaluate(() => {
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 2 });
  });

  await page.locator('input[type="file"]').setInputFiles({
    name: 'mixed-page-geometries.pdf',
    mimeType: 'application/pdf',
    buffer: geometryPdf,
  });

  await expect(page.locator('.performance-hud')).toBeVisible();
  await expect(page.locator('.document-name')).toHaveText('mixed-page-geometries.pdf');

  const scrollport = page.locator('.viewer-scrollport');
  const shellWidth = await page
    .locator('.pdf-page-shell')
    .first()
    .evaluate((element) => {
      return element.clientWidth;
    });
  const expectedCssWidth = Math.min(1280 - 48, 960) - 2;

  expect(shellWidth).toBe(expectedCssWidth);

  for (let index = 0; index < pageSizes.length; index += 1) {
    const size = pageSizes[index];

    if (!size) {
      throw new Error(`Missing expected geometry for page ${index + 1}.`);
    }

    if (index > 0) {
      const precedingHeight = pageSizes
        .slice(0, index)
        .reduce(
          (total, dimensions) => total + (shellWidth * dimensions.height) / dimensions.width + 26,
          0,
        );

      await scrollport.evaluate((element, offset) => {
        element.scrollTop = offset;
      }, precedingHeight);
    }

    const canvas = await waitForRenderedPage(page, index + 1);
    const dimensions = await canvas.evaluate((element) => {
      const target = element as HTMLCanvasElement;

      return {
        backingWidth: target.width,
        backingHeight: target.height,
        cssWidth: Number.parseFloat(target.style.width),
        cssHeight: Number.parseFloat(target.style.height),
        opacity: target.style.opacity,
      };
    });

    expect(dimensions.cssWidth / dimensions.cssHeight).toBeCloseTo(size.width / size.height, 2);
    expect(dimensions.backingWidth / dimensions.cssWidth).toBeCloseTo(2, 1);
    expect(dimensions.backingHeight / dimensions.cssHeight).toBeCloseTo(2, 1);
    expect(dimensions.opacity).toBe('1');
  }

  const firstPage = page.locator('canvas[aria-label="Page 1"]');

  await scrollport.evaluate((element) => {
    element.scrollTop = 0;
  });
  await waitForRenderedPage(page, 1);
  const widthBeforeResize = await firstPage.evaluate((element) =>
    Number.parseFloat((element as HTMLCanvasElement).style.width),
  );

  await page.setViewportSize({ width: 900, height: 900 });
  await expect
    .poll(() =>
      firstPage.evaluate((element) =>
        Number.parseFloat((element as HTMLCanvasElement).style.width),
      ),
    )
    .toBeLessThan(widthBeforeResize);

  const resizedDimensions = await firstPage.evaluate((element) => {
    const canvas = element as HTMLCanvasElement;

    return {
      backingWidth: canvas.width,
      cssWidth: Number.parseFloat(canvas.style.width),
      cssHeight: Number.parseFloat(canvas.style.height),
    };
  });

  expect(resizedDimensions.backingWidth / resizedDimensions.cssWidth).toBeCloseTo(2, 1);
  expect(resizedDimensions.cssWidth / resizedDimensions.cssHeight).toBeCloseTo(
    pageSizes[0].width / pageSizes[0].height,
    2,
  );
  await expect(page.getByTestId('pdf-load-error')).toHaveCount(0);
});
