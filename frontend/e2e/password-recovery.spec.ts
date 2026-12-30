import { expect, test } from '@playwright/test';
import { audit, layout } from './workspace';

const token = 'a'.repeat(64);
const email = 'student@example.org';
const password = 'SamplePass1!';

for (const width of [320, 1440]) {
  test('request and redeem a password reset link at ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.clock.install();
    let requests = 0;
    let resets = 0;
    await page.route('**/api/**', route => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      expect(request.method()).toBe('POST');
      if (path === '/api/auth/forgot-password') {
        expect(request.postDataJSON()).toEqual({ email });
        requests++;
        return route.fulfill({ status: 202, json: { success: true } });
      }
      expect(path).toBe('/api/auth/reset-password');
      expect(request.postDataJSON()).toEqual({ token, password });
      resets++;
      if (resets === 1) return route.fulfill({ status: 503, json: { message: 'Try again shortly.' } });
      return route.fulfill({ json: { success: true } });
    });
    await page.goto('/login');
    await page.getByRole('link', { name: 'Forgot password?' }).click();
    await expect(page).toHaveURL(/\/forgot-password$/);
    const send = page.getByRole('button', { name: 'Send reset link' });
    await send.click();
    await expect(page.getByRole('alert')).toContainText('valid email');
    expect(requests).toBe(0);
    await page.getByLabel('Email').fill(email);
    await layout(page, 'forgot-password');
    await send.click();
    await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Resend in/ })).toBeDisabled();
    await page.clock.fastForward(61_000);
    await page.getByRole('button', { name: 'Resend reset link' }).click();
    await expect.poll(() => requests).toBe(2);
    await page.getByRole('button', { name: 'Use a different email' }).click();
    await expect(page.getByLabel('Email')).toBeVisible();
    await page.goto('/reset-password#token=' + token);
    await expect(page.getByRole('heading', { name: 'Choose a new password' })).toBeVisible();
    await expect(page).toHaveURL(/\/reset-password$/);
    expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, history.state]))).not.toContain(token);
    expect(resets).toBe(0);
    await layout(page, 'reset-password');
    if (width === 320) await audit(page);
    const first = page.getByLabel('New password', { exact: true });
    const confirm = page.getByLabel('Confirm new password');
    const submit = page.getByRole('button', { name: 'Reset password' });
    await first.fill('bad');
    await confirm.fill('bad');
    await submit.click();
    await expect(first).toHaveAccessibleDescription(/at least 8/);
    await first.fill(password);
    await submit.click();
    await expect(page.getByText('Passwords do not match.')).toBeVisible();
    expect(resets).toBe(0);
    await confirm.fill(password);
    await submit.click();
    await expect(page.getByRole('alert')).toHaveText('Try again shortly.');
    await expect(first).toHaveValue(password);
    await submit.click();
    await expect(page.getByRole('heading', { name: 'Password updated' })).toBeVisible();
    await page.getByRole('link', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/login$/);
  });
}

test('missing and expired links lead to a fresh request without authenticating', async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({
    status: 400, json: { success: false, code: 'RESET_LINK_INVALID', message: 'Invalid or expired' },
  }));
  await page.goto('/reset-password');
  await expect(page.getByRole('heading', { name: 'This link is unavailable' })).toBeVisible();
  await page.goto('/reset-password#token=' + token);
  await page.getByLabel('New password', { exact: true }).fill(password);
  await page.getByLabel('Confirm new password').fill(password);
  await page.getByRole('button', { name: 'Reset password' }).click();
  await page.getByRole('link', { name: 'Request a new link' }).click();
  await expect(page.getByLabel('Email')).toBeVisible();
  await audit(page);
});
