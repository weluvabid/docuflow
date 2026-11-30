import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  createMultipagePdfFixture,
  createPasswordProtectedPdfFixture,
  createPdfFixture,
} from './pdf-fixtures';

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
  await page.getByRole('button', { name: 'Close document and open a document' }).click();
  await openPdf(page, 'second.pdf');

  await expect(page.locator('.document-name')).toHaveText('second.pdf');
  await expect(page.getByTestId('pdf-load-error')).toHaveCount(0);
});

test('recovers after a rejected replacement file', async ({ page }) => {
  await page.goto('/');
  await openPdf(page, 'valid.pdf');

  await page.getByRole('button', { name: 'Close document and open a document' }).click();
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

test('prompts for a password and recovers from an incorrect password', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'protected.pdf',
    mimeType: 'application/pdf',
    buffer: createPasswordProtectedPdfFixture('secret'),
  });

  const passwordInput = page.getByLabel('Password');

  await expect(passwordInput).toBeVisible();
  await passwordInput.fill('incorrect');
  await page.getByRole('button', { name: 'Unlock PDF' }).click();
  await expect(page.getByRole('status')).toHaveText('Incorrect password. Try again.');

  await passwordInput.fill('secret');
  await page.getByRole('button', { name: 'Unlock PDF' }).click();
  await expect(page.locator('.document-name')).toHaveText('protected.pdf');
  await expect(page.locator('canvas[aria-label="Page 1"]')).toBeVisible();
  await expect(page.getByTestId('pdf-load-error')).toHaveCount(0);
});

test('releases a pending password request when cancelled and accepts another document', async ({
  page,
}) => {
  await page.goto('/');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'cancelled-protected.pdf',
    mimeType: 'application/pdf',
    buffer: createPasswordProtectedPdfFixture('secret'),
  });

  await expect(page.getByLabel('Password')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByTestId('pdf-load-error')).toHaveText('Password entry cancelled.');
  await openPdf(page, 'after-password-cancel.pdf');
});

test('rejects a truncated PDF and recovers without retaining the failed document', async ({
  page,
}) => {
  await page.goto('/');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'truncated.pdf',
    mimeType: 'application/pdf',
    buffer: createPdfFixture().subarray(0, 64),
  });

  await expect(page.getByTestId('pdf-load-error')).toBeVisible();
  await openPdf(page, 'after-truncated.pdf');
  await expect(page.getByTestId('pdf-load-error')).toHaveCount(0);
});

test('destroys document resources when the viewer is unmounted during scrolling', async ({
  page,
}) => {
  const pageErrors: string[] = [];

  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto('/');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'unmount-during-render.pdf',
    mimeType: 'application/pdf',
    buffer: createMultipagePdfFixture(900),
  });

  await expect(page.locator('.performance-hud')).toBeVisible();
  await page.locator('.viewer-scrollport').evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  await page.goto('about:blank');
  await page.waitForTimeout(250);
  expect(pageErrors).toEqual([]);
});
