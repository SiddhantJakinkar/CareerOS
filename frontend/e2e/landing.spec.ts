import { audit } from './workspace';
import { expect, test } from '@playwright/test';

for (const width of [390, 1440, 768, 320]) {
  test('explore the public site at ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/api/**', route => route.fulfill({ status: 401, json: {} }));
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const capture = async (name: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await page.screenshot({ path: 'node_modules/.tmp/' + name + '-' + width + '.png' });
    };
    await capture('landing');
    if (width === 1440) {
      await page.screenshot({ path: 'node_modules/.tmp/whole.png', fullPage: true });
      await page.getByRole('button', { name: 'Features' }).click();
      await page.getByRole('menuitem', { name: 'Skill Roadmaps' }).click();
      await expect(page.getByRole('dialog').getByRole('checkbox')).toHaveCount(3);
      await page.keyboard.press('Escape');
    } else {
      await page.getByLabel('Open menu').click();
      await expect(page.getByRole('menuitem', { name: 'How it works' })).toBeVisible();
      await page.keyboard.press('Escape');
    }
    await page.getByRole('button', { name: 'View demo' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByText('See improved version').click();
    await expect(dialog.getByText(/120 club/)).toBeVisible();
    await dialog.getByLabel('Next demo').click();
    await dialog.getByText('Show a hint').click();
    await expect(dialog.getByText(/DevTools/)).toBeVisible();
    await capture('demo');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'View demo' })).toBeFocused();
    await page.getByRole('button', { name: 'Next tools' }).click();
    await expect(page.getByRole('button', { name: 'Previous tools' })).toBeEnabled();
    await page.getByRole('button', { name: /Job Matching/ }).click();
    await dialog.getByText('Save job').click();
    await expect(dialog.getByText('Job saved')).toBeVisible();
    await dialog.getByLabel('Close demo').click();
    await page.getByText('Get started free').click();
    await expect(page.locator('input[type=email]')).toBeVisible();
    await capture('register');
    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Hide password' }).click();
    await page.getByRole('link', { name: 'Sign in' }).click();
    await expect(page.locator('input[type=password]')).toBeVisible();
    await capture('login');
    expect(errors).toEqual([]);
  });
}

test('new student can navigate all five profile steps on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const user = { id: 'u2', name: 'Test Student', email: 'test@example.org', onboardingCompleted: false, role: 'user' };
  await page.route('**/api/**', route => route.fulfill({ json: { success: true, data: { user, accessToken: 'mock', csrfToken: 'mock' } } }));
  await page.goto('/register');
  await page.getByLabel('Full name').fill(user.name);
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill('Example!123');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Personal details')).toBeVisible();
  const next = page.getByRole('button', { name: 'Continue' });
  await next.click();
  await page.getByRole('button', { name: 'Commerce & Accounting' }).click();
  await page.getByLabel('College / University').fill('Test College');
  await audit(page);
  await page.screenshot({ path: 'node_modules/.tmp/onboarding.png', fullPage: true });
  await next.click();
  await expect(page.getByLabel('Target Role')).toHaveValue('Accounts Executive');
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByLabel('College / University')).toHaveValue('Test College');
  await next.click();
  await expect(page.getByText('Career preferences')).toBeVisible();
  await next.click();
  await expect(page.getByText('Your skills')).toBeVisible();
  await next.click();
  await expect(page.getByRole('button', { name: 'Finish setup' })).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
