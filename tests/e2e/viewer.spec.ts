import { expect, test } from '@playwright/test';
import { createMultipagePdfFixture, createTextPdfFixture } from './pdf-fixtures';

test('shows the PDF upload surface', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Open a document' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Choose a file' })).toBeVisible();
});

test('supports previous, next and direct page navigation', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'page-navigation.pdf',
    mimeType: 'application/pdf',
    buffer: createMultipagePdfFixture(24),
  });

  const pageStatus = page.getByRole('status').filter({ hasText: /Page \d+ of 24/ });
  const pageInput = page.getByRole('spinbutton', { name: 'Go to page' });

  await expect(pageInput).toHaveValue('1');
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(pageStatus).toContainText(/Page 2 of 24/);

  await page.getByRole('button', { name: 'Previous page' }).click();
  await expect(pageStatus).toContainText(/Page 1 of 24/);

  await pageInput.fill('24');
  await pageInput.press('Enter');
  await expect(pageStatus).toContainText(/Page 24 of 24/);

  await expect(page.getByRole('button', { name: 'Next page' })).toBeDisabled();
});

test('renders a selectable text layer over the PDF canvas', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'selectable-text.pdf',
    mimeType: 'application/pdf',
    buffer: createTextPdfFixture(),
  });

  const textLayer = page.locator('.pdf-page-text-layer');

  await expect(textLayer.locator('span').filter({ hasText: 'Selectable PDF text' })).toHaveCount(1);

  const scaleFactor = await textLayer.evaluate((element) =>
    Number.parseFloat(getComputedStyle(element).getPropertyValue('--total-scale-factor')),
  );

  expect(scaleFactor).toBeGreaterThan(0);

  const text = textLayer.locator('span').filter({ hasText: 'Selectable PDF text' }).first();
  const bounds = await text.boundingBox();

  expect(bounds).not.toBeNull();

  if (!bounds) {
    throw new Error('Selectable PDF text has no layout bounds.');
  }

  await page.mouse.move(bounds.x + 3, bounds.y + bounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + Math.min(bounds.width - 2, 145), bounds.y + bounds.height / 2);
  await page.mouse.up();

  await expect
    .poll(() => page.evaluate(() => window.getSelection()?.toString() ?? ''))
    .toContain('Selectable');
});
