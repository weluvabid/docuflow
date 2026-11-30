import { expect, test } from '@playwright/test';

test('shows the PDF upload surface', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Drop a PDF to get started' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Choose a file' })).toBeVisible();
});
