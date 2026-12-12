import { test, expect } from '@playwright/test';

test('main flow: landing, editor, 3D viewer, walkthrough, reports', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/');
  await page.evaluate(() => {
    localStorage.setItem('aih-tour-done', '1');
    sessionStorage.setItem('aih-intro-seen', '1');
  });
  await page.reload();

  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.goto('/editor');
  await expect(page.getByText('Generate 3D')).toBeVisible();

  await page.goto('/viewer');
  await expect(page.getByText('Walk Inside')).toBeVisible();

  await page.goto('/analysis');
  await expect(page.getByText('Sun & Environment')).toBeVisible();

  await page.goto('/reports');
  await expect(page.getByText('English PDF')).toBeVisible();

  expect(errors).toEqual([]);
});
