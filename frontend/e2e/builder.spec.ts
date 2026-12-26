import { expect, test } from '@playwright/test';
import type { ResumeWorkspace } from '../src/lib/resumeDraft';

for (const width of [390, 1440]) {
  test('edit, export and restore a resume at ' + width + 'px', async ({ page }) => {
    const mobile = width < 800;
    await page.setViewportSize({ width, height: 930 });
    const user = { id: 'u1', name: 'Anita Rao', email: 'student@example.org', onboardingCompleted: true, role: 'user' };
    const profile = {
      location: 'Bengaluru', phone: '+91 00000 00000', careerPreferences: { targetRole: 'Frontend Engineer' },
      skills: { languages: ['TypeScript', 'JavaScript'], frameworks: ['React'], tools: ['Git', 'Figma'], certifications: ['Web accessibility basics'] },
      education: { collegeName: 'Example Institute of Technology', degree: 'B.Tech', branch: 'Computer Science', graduationYear: 2026 },
      githubUrl: 'https://example.org/projects',
    };
    const workspace: ResumeWorkspace = { revision: 0, versions: [] };
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/api/**', route => {
      const path = new URL(route.request().url()).pathname;
      const data: Record<string, unknown> = {
        '/api/auth/login': { user, accessToken: 'mock', csrfToken: 'mock' }, '/api/profile': profile,
        '/api/resume/draft': workspace,
        '/api/dashboard': {
          scores: { ats: 0, coding: 0, interview: 0, jobMatch: 0 }, placementReadiness: 0,
          resume: { status: 'not_uploaded', atsScore: 0, topSkills: [] }, applicationStats: {}, skillGaps: ['Testing'],
        },
      };
      if (path === '/api/resume/draft' && route.request().method() === 'PUT') {
        const body = route.request().postDataJSON();
        if (body.revision !== workspace.revision) return route.fulfill({ status: 409, json: { message: 'Newer draft exists' } });
        workspace.versions.unshift({ number: ++workspace.revision, content: body.content, createdAt: new Date().toISOString() });
      }
      return route.fulfill({ json: { success: true, data: data[path] ?? { count: 0 } } });
    });
    await page.goto('/login');
    await page.locator('input[type=email]').fill(user.email);
    await page.locator('input[type=password]').fill('Mock-pass-123');
    await page.locator('button[type=submit]').click();
    await expect(page.getByRole('heading', { name: /Welcome back/ })).toBeVisible();
    if (mobile) await page.getByRole('button', { name: 'Open navigation' }).click();
    await page.getByRole('button', { name: 'Resume & profile' }).click();
    await page.getByRole('link', { name: 'Resume Builder' }).click();
    await expect(page.getByLabel('Full name')).toHaveValue(user.name);
    await page.getByRole('button', { name: /Profile summary/ }).click();
    await page.getByRole('textbox', { name: 'Summary' }).fill('Frontend engineer focused on accessible design systems and fast interfaces. Built tools for college clubs and student volunteers.');
    await page.getByRole('button', { name: /Projects/ }).click();
    await page.getByRole('button', { name: 'Add project' }).click();
    await page.getByLabel('Project name').fill('Campus event directory');
    await page.getByLabel('Tools or project link').fill('React, TypeScript');
    await page.getByRole('textbox', { name: 'Highlights' }).fill('Built an accessible calendar for 12 student clubs.\nReduced duplicate event listings by 35% with a shared submission form.');
    await page.getByRole('button', { name: 'Save version' }).click();
    await expect(page.getByText('Saved · Version 1')).toBeVisible();
    await page.getByRole('button', { name: /Contact details/ }).click();
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.getByLabel('Target role').fill('Product Engineer');
    if (mobile) await page.getByRole('button', { name: 'Preview', exact: true }).click();
    await page.getByRole('button', { name: 'teal accent' }).click();
    await page.getByRole('button', { name: 'classic', exact: true }).click();
    await expect(page.locator('.cv-stage article')).toContainText('Product Engineer');
    await page.getByRole('button', { name: 'Save version' }).click();
    await expect(page.getByText('Saved · Version 2')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({ path: 'node_modules/.tmp/builder-' + width + '.png', fullPage: true });
    await page.getByRole('button', { name: 'Expand preview' }).click();
    await expect(page.getByRole('dialog')).toContainText('Campus event directory');
    await page.keyboard.press('Escape');
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('#root')).toBeHidden();
    await expect(page.locator('.cv-print')).toContainText('TypeScript');
    const pdf = await page.pdf({ path: 'node_modules/.tmp/resume-' + width + '.pdf', preferCSSPageSize: true });
    expect(pdf.toString('ascii', 0, 4)).toBe('%PDF');
    await page.emulateMedia({ media: 'screen' });
    await page.reload();
    await page.getByRole('button', { name: 'Version history' }).click();
    await page.getByRole('button', { name: /Version 1 ·/ }).click();
    await expect(page.getByLabel('Target role')).toHaveValue('Frontend Engineer');
    await page.getByRole('button', { name: 'Save version' }).click();
    await expect(page.getByText('Saved · Version 3')).toBeVisible();
    expect(workspace.versions[0].content).toEqual(workspace.versions[2].content);
    // Simulate a save from another tab before this tab attempts to save its edits.
    workspace.revision += 1;
    workspace.versions.unshift({ ...workspace.versions[0], number: workspace.revision });
    await page.getByLabel('Target role').fill('Local edit');
    await page.getByRole('button', { name: 'Save version' }).click();
    await expect(page.getByRole('button', { name: 'Keep my edits' })).toBeVisible();
    await expect(page.getByLabel('Target role')).toHaveValue('Local edit');
    await expect(page.getByRole('button', { name: 'Save version' })).toBeDisabled();
    await page.getByRole('button', { name: 'Keep my edits' }).click();
    await page.getByRole('button', { name: 'Save version' }).click();
    await expect(page.getByText('Saved · Version 5')).toBeVisible();
    expect(workspace.versions[0].content.role).toBe('Local edit');
    expect(errors).toEqual([]);
  });
}
