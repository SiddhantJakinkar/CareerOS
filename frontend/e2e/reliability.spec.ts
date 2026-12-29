import { expect, test } from '@playwright/test';
import { workspace } from './workspace';

test.describe('phone browser', () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });

  test('uses phone width and loads account code only on navigation', async ({ page }) => {
    const accountRequests: string[] = [];
    page.on('request', req => {
      if (req.url().includes('/src/AccountApp.tsx')) accountRequests.push(req.url());
    });
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth])).toEqual([390, 390]);
    expect(accountRequests).toEqual([]);
    await page.getByText('Get started free').tap();
    await expect(page.locator('input[type=email]')).toBeVisible();
    expect(accountRequests).toHaveLength(1);
  });
});

test('offers a manual reload when a release chunk is unavailable', async ({ page }) => {
  await page.route('**/src/pages/auth/LoginPage.tsx*', route => route.abort(), { times: 1 });
  await page.goto('/login');
  await expect(page.getByRole('alert')).toContainText('Check your connection');
  await page.getByRole('button', { name: 'Reload page' }).click();
  await expect(page.locator('input[type=email]')).toBeVisible();
});

test('keeps cached progress visible and recovers after the service returns', async ({ page }) => {
  let fail = false;
  await workspace(page, 1280, 'user', async (path, route) => {
    if (path !== '/api/dashboard' || !fail) return false;
    await route.fulfill({ status: 503, json: { success: false } });
    return true;
  });
  await page.getByRole('link', { name: 'View reports' }).click();
  await expect(page.getByRole('heading', { name: 'Progress & reports' })).toBeVisible();
  fail = true;
  await page.goBack();
  await expect(page.getByText(/Showing data from/)).toBeVisible();
  await expect(page.getByRole('heading', { name: /Welcome back/ })).toBeVisible();
  fail = false;
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(page.getByText(/Showing data from/)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /Welcome back/ })).toBeVisible();
});
