import { test, expect } from '@playwright/test';
import { audit, layout, workspace } from './workspace';

const groups = [
  ['dashboard', 'jobs', 'jobs/1', 'applications'],
  ['resume-builder', 'resume-analyzer', 'profile'],
  ['ai-interview', 'coding', 'skill-gap', 'roadmap'],
  ['reports', 'career-chat', 'linkedin', 'notifications'],
];

for (const [index, paths] of groups.entries()) {
  test('accessible student screens ' + paths.join(', '), async ({ page }) => {
    const width = [1440, 320, 390, 768][index];
    await workspace(page, width);
    if (index % 2 === 1) await page.getByRole('button', { name: 'Use dark theme' }).click();
    for (const path of paths) {
      if (path !== 'dashboard') await page.goto('/' + path);
      await expect(page.locator('main h1').first()).toBeVisible();
      if (path === 'profile') await page.getByRole('button', { name: 'Edit Profile' }).click();
      await layout(page, 'audit-' + path.replace('/', '-'));
      await audit(page);
    }
  });
}
test('accessible public pages', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const path of ['/', '/login', '/register', '/verify-email']) {
    await page.goto(path);
    await expect(page.locator('h1').first()).toBeVisible();
    await audit(page);
  }
});

test('keyboard shortcuts, assessment questions and results at 320px', async ({ page }) => {
  let submitted: { questionId: string; answer: string }[] = [];
  await workspace(page, 320, 'user', async (path, route) => {
    if (path !== '/api/tests/submit') return false;
    submitted = route.request().postDataJSON().answers;
    await route.fulfill({ json: { success: true, data: { score: 9, maxScore: 10, percentage: 90 } } });
    return true;
  });
  await page.getByRole('button', { name: 'Use dark theme' }).click();
  await page.goto('/coding');
  await expect(page.getByRole('link', { name: 'Review test' })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Generate AI assessment' })).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  const start = page.getByRole('button', { name: 'Start Assessment' });
  await expect(start).toBeVisible();
  await layout(page, 'test-start');
  await audit(page);
  await start.press('Enter');
  await page.getByRole('radio', { name: 'HTML' }).press('Space');
  await expect(page.getByRole('button', { name: 'Question 1 answered' })).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).press('Enter');
  await expect(page.getByRole('heading', { name: /Why do labels matter/ })).toBeFocused();
  await page.getByLabel('Your answer').fill('Labels identify controls.');
  await expect(page.getByText('2 of 2 answered')).toBeVisible();
  await layout(page, 'test-in-progress');
  await audit(page);
  await page.getByRole('button', { name: 'Submit assessment' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Assessment Complete' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Assessment Complete' })).toBeFocused();
  expect(submitted.map(row => row.answer)).toEqual(['HTML', 'Labels identify controls.']);
  await layout(page, 'test-completed');
  await audit(page);
});

test('screening setup and recovery from an unavailable assessment', async ({ page }) => {
  let unavailable = true;
  await workspace(page, 390, 'user', async (path, route) => {
    if (!unavailable || path !== '/api/tests/sample') return false;
    await route.fulfill({ json: { success: true, data: null } });
    return true;
  });
  await page.goto('/coding/sample');
  await expect(page.getByText(/assessment isn’t available/)).toBeVisible();
  unavailable = false;
  await page.getByRole('button', { name: 'Try Again' }).click();
  await expect(page.getByRole('heading', { name: 'Web fundamentals' })).toBeVisible();
  await page.goto('/interview/join/demo');
  await expect(page.getByRole('heading', { name: 'Screening Interview', exact: true })).toBeVisible();
  await layout(page, 'screening');
  await audit(page);
});
