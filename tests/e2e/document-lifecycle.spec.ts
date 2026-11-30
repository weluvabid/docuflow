import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createMultipagePdfFixture, createPdfFixture } from './pdf-fixtures';

const pdf = createPdfFixture();

async function openPdf(page: Page, name: string) {
  await page.locator('input[type="file"]').setInputFiles({
    name,
    mimeType: 'application/pdf',
    buffer: pdf,
  });
  await expect(page.locator('.performance-hud')).toBeVisible();
  await expect(page.locator('.document-name')).toHaveText(name);
  await expect(page.locator('canvas[aria-label="Page 1"]')).toBeVisible();
}

test('replaces the active PDF and renders the replacement document', async ({ page }) => {
  await page.goto('/');

  await openPdf(page, 'first.pdf');
  await page.getByRole('button', { name: 'Open PDF' }).click();
  await openPdf(page, 'second.pdf');

  await expect(page.locator('.document-name')).toHaveText('second.pdf');
  await expect(page.getByTestId('pdf-load-error')).toHaveCount(0);
});

test('recovers after a rejected replacement file', async ({ page }) => {
  await page.goto('/');
  await openPdf(page, 'valid.pdf');

  await page.getByRole('button', { name: 'Open PDF' }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: 'invalid.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('not a PDF'),
  });

  await expect(page.getByTestId('pdf-load-error')).toBeVisible();
  await page.getByRole('button', { name: 'Choose a file' }).click();
  await openPdf(page, 'recovered.pdf');
});

test('keeps only the latest document when replacements arrive during loading', async ({ page }) => {
  await page.goto('/');

  const input = page.locator('input[type="file"]');
  const replacements = [
    { name: 'superseded-large.pdf', buffer: createMultipagePdfFixture(900) },
    { name: 'superseded-medium.pdf', buffer: createMultipagePdfFixture(600) },
    { name: 'latest-document.pdf', buffer: createMultipagePdfFixture(160) },
  ];

  for (const replacement of replacements) {
    await input.setInputFiles({
      name: replacement.name,
      mimeType: 'application/pdf',
      buffer: replacement.buffer,
    });
  }

  await expect(page.locator('.performance-hud')).toBeVisible();
  await expect(page.locator('.document-name')).toHaveText('latest-document.pdf');

  const scrollport = page.locator('.viewer-scrollport');

  await scrollport.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });

  await expect(page.locator('canvas[aria-label="Page 160"]')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('[data-metric="active-renders"]')).toHaveText('0', {
    timeout: 10_000,
  });
  await expect(page.locator('[data-metric="queued-renders"]')).toHaveText('0', {
    timeout: 10_000,
  });
  await expect(page.getByTestId('pdf-load-error')).toHaveCount(0);
});
