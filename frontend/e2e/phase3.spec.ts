import { expect, test, type Route } from '@playwright/test';
import { audit, layout, workspace } from './workspace';

async function reply(route: Route, data: unknown) {
  await route.fulfill({ json: { success: true, data } });
  return true;
}

const college = 'Eastern Institute of Technology';
const since = new Date().toISOString();
const person = { name: 'Rohan Mehta', email: 'rohan.mehta@example.org', userId: '1', readiness: 46 };
const students = {
  totalStudents: 128, activeStudents: 105, averageReadiness: 67, averageCoding: 75, averageInterview: 69,
  averageAts: 81, placementRate: 52, atRiskCount: 27,
  readinessDistribution: [{ range: '0-25', count: 6 }, { range: '26-50', count: 22 }, { range: '51-75', count: 65 }, { range: '76-100', count: 35 }],
  applications: { total: 301, applied: 301, interviews: 63, selected: 92, rejected: 30 },
  branchBreakdown: [{ branch: 'Computer Science', count: 84, avgReadiness: 72 }, { branch: 'Electronics', count: 44, avgReadiness: 57 }],
  topPerformers: [{ ...person, name: 'Ira Sen', userId: '2', readiness: 94, branch: 'Computer Science', college }],
  atRiskStudents: [{ ...person, weakAreas: ['Resume/ATS', 'Interview'] },
    { ...person, userId: '3', name: 'Meera Rao', email: 'meera@example.org', weakAreas: ['Coding'] }],
  recentPlacements: [{ studentName: 'Ira Sen', company: 'Example Labs', role: 'Software Engineer', date: since }],
};
const student = {
  user: person,
  profile: { placementReadinessScore: 46, codingScore: 71, interviewScore: 40, jobMatchScore: 66, atsScore: 28,
    academicStream: 'engineering', careerPreferences: { targetRole: 'Frontend engineer' },
    education: { collegeName: college, degree: 'B.Tech', branch: 'Computer Science' } },
  applications: [{ _id: '1', jobId: { title: 'Graduate Developer', company: 'Example Labs' }, updatedAt: since, status: 'technical_round' }],
  interviews: [{ _id: '1', domain: 'hr', type: 'live', status: 'in_progress', overallScore: 0, createdAt: since }],
  codingResults: [{ _id: '1', percentage: 71, testId: { title: 'React fundamentals', category: 'Frontend' }, completedAt: since }],
};

for (const width of [320, 1440]) {
  test('placement overview and student details at ' + width, async ({ page }) => {
    const admin = width === 1440;
    let selected = '';
    await workspace(page, width, admin ? 'admin' : 'counselor', async (path, route) => {
      if (path.endsWith('/colleges')) return reply(route, admin ? [college, 'West University'] : [college]);
      if (path.endsWith('/overview')) {
        selected = new URL(route.request().url()).searchParams.get('college') ?? '';
        return reply(route, selected === 'West University' ? { totalStudents: 0 } : students);
      }
      if (path.endsWith('/students/1')) return reply(route, student);
      return false;
    });
    await page.goto('/placement-cell');
    await expect(page.getByText('27', { exact: true })).toBeVisible();
    if (admin) {
      await page.getByLabel('College').selectOption('West University');
      await expect(page.getByText('No students yet')).toBeVisible();
      await page.getByLabel('College').selectOption(college);
      await expect(page.getByText('27', { exact: true })).toBeVisible();
      expect(selected).toBe(college);
    } else {
      await expect(page.getByRole('combobox')).toHaveCount(0);
      await page.getByRole('button', { name: 'Use dark theme' }).click();
    }
    await layout(page, 'cohort');
    await audit(page);
    await page.getByRole('button', { name: 'Top performers' }).click();
    await expect(page.getByText('Ira Sen').first()).toBeVisible();
    await page.getByRole('button', { name: 'Needs support' }).click();
    await page.getByLabel('Search this list').fill('Rohan');
    await expect(page.getByText('Meera Rao')).toHaveCount(0);
    await page.getByRole('link', { name: /Rohan Mehta/ }).click();
    await expect(page.getByText('In progress')).toBeVisible();
    await expect(page.getByText('React fundamentals')).toBeVisible();
    await layout(page, 'student');
    await audit(page);
    await page.getByRole('link', { name: /Back to Placement Cell/ }).click();
    if (admin) await expect(page.getByLabel('College')).toHaveValue(college);
  });

  test('chat history, drafts, failed sends and deletion at ' + width, async ({ page }) => {
    let calls = 0;
    const old = { _id: 'first', title: 'Campus strategy', updatedAt: since, messages: [{ role: 'user', content: 'My earlier question', createdAt: since }] };
    await workspace(page, width, 'user', async (path, route) => {
      if (path === '/api/chat/first') return reply(route, {});
      if (path !== '/api/chat') return false;
      if (route.request().method() === 'GET') return reply(route, [old]);
      if (!calls++) { await route.fulfill({ status: 503, json: { message: 'Service unavailable.' } }); return true; }
      return reply(route, { chat: { _id: 'next', title: 'Practice tips', updatedAt: since, messages: [
        { role: 'user', content: route.request().postDataJSON().message, createdAt: since },
        { role: 'assistant', content: '## Interview plan\n- **Today** review your projects.\n- Practice one example aloud.', createdAt: since },
      ] } });
    });
    await page.goto('/career-chat');
    const input = page.getByLabel('Message Career Copilot');
    await expect(input).toBeVisible();
    if (width > 1000) await expect(page.getByText('Campus strategy')).toBeVisible();
    await layout(page, 'copilot');
    await page.getByRole('button', { name: /Practice an interview/ }).click();
    await expect(input).toBeFocused();
    await input.press('Shift+Enter');
    await input.pressSequentially('Help.');
    expect(calls).toBe(0);
    await input.press('Enter');
    await expect(page.getByText(/Your draft is still here/)).toBeVisible();
    await expect(input).toHaveValue(/Help\./);
    await page.getByRole('button', { name: 'Send message' }).click();
    await expect(page.getByText('Interview plan')).toBeVisible();
    await expect(input).toHaveValue('');
    await layout(page, 'conversation');
    await audit(page);
    await input.fill('Draft kept on this chat');
    if (width < 1000) await page.getByLabel('Conversation history').click();
    await page.getByRole('searchbox', { name: 'Search conversations' }).fill('campus');
    await page.getByRole('button', { name: /Campus strategy/ }).first().click();
    await expect(page.getByText('My earlier question')).toBeVisible();
    if (width < 1000) await page.getByLabel('Conversation history').click();
    await page.getByRole('button', { name: 'Delete Campus strategy' }).click();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Delete Campus strategy' }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.getByText('Campus strategy')).toHaveCount(0);
    await page.getByRole('button', { name: /^Practice tips/ }).click();
    await expect(input).toHaveValue('Draft kept on this chat');
  });

  test('LinkedIn profile review and notifications at ' + width, async ({ page }) => {
    const area = { score: 84, suggestions: ['Include a specific outcome.'] };
    const notes = [
      { _id: '1', title: 'Interview complete', type: 'interview', createdAt: since, message: 'Read your feedback for Frontend Engineer.', link: '/reports', isRead: false },
      { _id: '2', title: 'Application updated', type: 'application', createdAt: since, message: 'Technical round scheduled.', link: '/applications', isRead: false },
      { _id: '3', title: 'Roadmap ready', type: 'roadmap', createdAt: '2025-01-01', message: 'Your next steps are ready.', link: '//example.org', isRead: true },
    ];
    await workspace(page, width, 'user', async (path, route) => {
      if (path === '/api/linkedin/analyze') return reply(route, { profileScore: 74,
        headline: area, experience: area, skills: area, projects: area, overallSuggestions: ['Show how your work helped a team.'],
        about: { score: 36, suggestions: ['Mention the role you want.'] } });
      if (path === '/api/notifications') return reply(route, new URL(route.request().url()).searchParams.has('unread')
        ? notes.filter(note => !note.isRead) : notes);
      if (path.endsWith('unread-count')) return reply(route, { count: notes.filter(n => !n.isRead).length });
      if (path.startsWith('/api/notifications/')) {
        for (const note of notes) if (path.endsWith('read-all') || path.endsWith(note._id + '/read')) note.isRead = true;
        return reply(route, {});
      }
      return false;
    });
    await page.goto('/linkedin');
    const text = page.getByLabel('Profile text');
    await expect(text).toBeVisible();
    await layout(page, 'linkedin');
    await page.getByLabel('LinkedIn profile URL').fill('https://www.linkedin.com/in/example');
    await text.fill('a'.repeat(3001));
    await expect(page.getByRole('button', { name: 'Analyze profile' })).toBeDisabled();
    await text.fill('I build user interfaces for students. I designed a keyboard-friendly form using React.');
    await page.getByRole('button', { name: 'Analyze profile' }).click();
    await page.getByRole('checkbox', { name: 'Mention the role you want.' }).check();
    await expect(page.getByText('1 of 5 changes made')).toBeVisible();
    await layout(page, 'linkedin-review');
    await audit(page);
    await page.getByRole('button', { name: 'Edit profile text' }).click();
    await expect(text).toHaveValue(/keyboard-friendly/);
    await page.getByRole('button', { name: 'Notifications' }).click();
    await expect(page.getByText('Interview complete')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Roadmap ready' })).toHaveCount(0);
    await layout(page, 'inbox');
    await audit(page);
    await page.getByRole('button', { name: /Unread 2/ }).click();
    await page.getByRole('button', { name: /Mark as read — Interview/ }).click();
    await expect(page.getByText('Interview complete')).toHaveCount(0);
    await page.getByRole('button', { name: 'Mark all as read' }).click();
    await expect(page.getByText('You’re all caught up')).toBeVisible();
    await page.getByRole('button', { name: 'Show all updates' }).click();
    await page.getByRole('link', { name: 'Interview complete' }).click();
    await page.waitForURL('**/reports');
  });
}

test('older unread notifications remain reachable after 50 newer updates', async ({ page }) => {
  let unread = true;
  const row = { title: 'Viewed report', message: 'Feedback available.', type: 'interview', createdAt: since, isRead: true };
  await workspace(page, 390, 'user', async (path, route) => {
    if (path.endsWith('unread-count')) return reply(route, { count: Number(unread) });
    if (path.endsWith('read-all')) { unread = false; return reply(route, {}); }
    if (path !== '/api/notifications') return false;
    if (new URL(route.request().url()).searchParams.get('unread') === '1') {
      return reply(route, unread ? [{ ...row, _id: 'old', title: 'Older alert', isRead: false }] : []);
    }
    return reply(route, Array.from({ length: 50 }, (_, i) => ({ ...row, _id: String(i) })));
  });
  await page.goto('/notifications');
  await expect(page.getByText('Viewed report')).toHaveCount(50);
  await page.getByRole('button', { name: 'Unread 1' }).click();
  await expect(page.getByText('Older alert')).toBeVisible();
  await page.getByRole('button', { name: 'Mark all as read' }).click();
  await expect(page.getByRole('button', { name: 'Unread 0' })).toBeVisible();
  await expect(page.getByText('You’re all caught up')).toBeVisible();
});
