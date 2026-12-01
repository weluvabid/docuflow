import { expect, test } from '@playwright/test';
import {
  createMultipagePdfFixture,
  createPasswordProtectedPdfFixture,
  createPdfFixture,
} from './pdf-fixtures';

test('uses the bundled Atkinson Hyperlegible font for application UI', async ({ page }) => {
  await page.goto('/');

  const fontState = await page.evaluate(async () => {
    await document.fonts.ready;

    return {
      family: getComputedStyle(document.body).fontFamily,
      loaded: document.fonts.check('400 16px "Atkinson Hyperlegible"'),
    };
  });

  expect(fontState.family).toContain('Atkinson Hyperlegible');
  expect(fontState.loaded).toBe(true);
});

test('exposes the upload surface and PDF pages through accessible landmarks', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('main', { name: 'PDF viewer' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Open a document' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Choose a file' })).toBeVisible();

  await page.locator('input[type="file"]').setInputFiles({
    name: 'accessible.pdf',
    mimeType: 'application/pdf',
    buffer: createPdfFixture(),
  });

  const pages = page.getByRole('region', { name: 'Document pages' });

  await expect(pages).toBeVisible();
  await expect(page.getByRole('img', { name: 'Page 1' })).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Page 1 of 1');

  const skipLink = page.getByRole('link', { name: 'Skip to PDF pages' });

  await skipLink.focus();
  await skipLink.press('Enter');

  await expect(pages).toBeFocused();
  await expect(skipLink).not.toBeFocused();
  await expect(pages).toHaveCSS('outline-color', 'rgb(168, 162, 158)');

  const hiddenBounds = await skipLink.boundingBox();

  expect(hiddenBounds).not.toBeNull();
  expect((hiddenBounds?.y ?? 0) + (hiddenBounds?.height ?? 0)).toBeLessThanOrEqual(0);
});

test('supports keyboard scrolling and announces the current document page', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'keyboard-navigation.pdf',
    mimeType: 'application/pdf',
    buffer: createMultipagePdfFixture(24),
  });

  const pages = page.getByRole('region', { name: 'Document pages' });

  await expect(pages).toBeVisible();
  await pages.focus();
  await pages.press('PageDown');
  await pages.press('PageDown');
  await pages.press('PageDown');
  await pages.press('PageDown');
  await pages.press('PageDown');
  await expect.poll(() => pages.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);

  // End guarantees the viewport reaches the final page across browser-specific
  // PageDown scroll increments, so the live-region assertion tests page tracking
  // rather than a particular keyboard-scroll distance.
  await pages.press('End');
  await expect.poll(() => pages.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await expect(page.getByRole('status')).toHaveText('Page 24 of 24');

  await pages.press('Home');
  await expect.poll(() => pages.evaluate((element) => element.scrollTop)).toBe(0);
  await expect(page.getByRole('status')).toHaveText('Page 1 of 24');
});

test('moves focus to the password field and exposes retry feedback', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'protected.pdf',
    mimeType: 'application/pdf',
    buffer: createPasswordProtectedPdfFixture('secret'),
  });

  const password = page.getByLabel('Password');

  await expect(password).toBeFocused();
  await password.fill('incorrect');
  await page.getByRole('button', { name: 'Unlock PDF' }).click();
  await expect(password).toBeFocused();
  await expect(password).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByRole('status')).toHaveText('Incorrect password. Try again.');
});

test('keeps the skip link visually hidden until keyboard focus', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'skip-link.pdf',
    mimeType: 'application/pdf',
    buffer: createPdfFixture(),
  });

  const skipLink = page.getByRole('link', { name: 'Skip to PDF pages' });

  await expect(skipLink).toBeAttached();

  const hiddenBounds = await skipLink.boundingBox();

  expect(hiddenBounds).not.toBeNull();
  expect(
    (hiddenBounds?.y ?? Number.POSITIVE_INFINITY) +
      (hiddenBounds?.height ?? Number.POSITIVE_INFINITY),
  ).toBeLessThanOrEqual(0);

  await skipLink.focus();
  await expect(skipLink).toBeVisible();
  await expect(skipLink).toHaveCSS('top', '16px');
});

test('supports document and page keyboard shortcuts', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'keyboard-shortcuts.pdf',
    mimeType: 'application/pdf',
    buffer: createMultipagePdfFixture(24),
  });

  const pages = page.getByRole('region', { name: 'Document pages' });
  const status = page.getByRole('status');

  await pages.focus();
  await page.keyboard.press('n');
  await expect(status).toHaveText('Page 2 of 24');
  await expect
    .poll(() =>
      pages.evaluate((element) => {
        const page = element.querySelector<HTMLElement>('[data-index="1"]');

        return page
          ? Math.round(page.getBoundingClientRect().top - element.getBoundingClientRect().top)
          : null;
      }),
    )
    .toBe(16);

  await page.keyboard.press('p');
  await expect(status).toHaveText('Page 1 of 24');
  await expect
    .poll(() =>
      pages.evaluate((element) => {
        const page = element.querySelector<HTMLElement>('[data-index="0"]');

        return page
          ? Math.round(page.getBoundingClientRect().top - element.getBoundingClientRect().top)
          : null;
      }),
    )
    .toBe(16);

  await page.keyboard.press('g');
  await expect(page.getByRole('spinbutton', { name: 'Go to page' })).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Open a document' })).toHaveCount(0);

  // Escape leaves focus in the page-number input; return to the document region
  // before testing the global close shortcut, which intentionally ignores inputs.
  await pages.focus();
  await page.keyboard.press('c');
  await expect(page.getByRole('heading', { name: 'Open a document' })).toBeVisible();
});
