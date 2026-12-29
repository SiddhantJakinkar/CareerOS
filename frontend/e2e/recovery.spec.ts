import { test, expect } from '@playwright/test';
import { audit, layout, workspace } from './workspace';

test('a timed attempt survives navigation, a failed submission and reloading the retry page', async ({ page }) => {
  const requests: { attemptId: string; answers: { answer: string }[] }[] = [];
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  await workspace(page, 320, 'user', async (path, route) => {
    if (path !== '/api/tests/submit') return false;
    requests.push(route.request().postDataJSON());
    if (requests.length === 1) {
      await hold;
      await route.fulfill({ status: 503, json: { message: 'Service unavailable' } });
    } else {
      await route.fulfill({ json: { success: true, data: { score: 10, maxScore: 10, percentage: 100 } } });
    }
    return true;
  });
  await page.goto('/coding/sample');
  await page.getByRole('button', { name: 'Start Assessment' }).click();
  await page.getByRole('radio', { name: 'HTML' }).check();
  await page.getByRole('button', { name: 'Submit assessment' }).click();
  await expect(page.getByRole('dialog')).toContainText('1 unanswered');
  await page.getByRole('button', { name: 'Review unanswered' }).click();
  const editor = page.getByLabel('Your answer');
  await editor.fill('They name the control.');
  await page.getByRole('button', { name: 'Notifications' }).click();
  await page.waitForURL('**/notifications');
  await page.goto('/coding');
  await page.getByRole('link', { name: 'Resume assessment' }).click();
  await expect(editor).toHaveValue('They name the control.');
  await expect(page.getByText('2 of 2 answered')).toBeVisible();
  await page.getByRole('button', { name: 'Submit assessment' }).click();
  await expect(editor).not.toBeEditable();
  await expect(page.getByText('Submitting your answers…')).toBeVisible();
  release();
  await expect(page.getByText('Service unavailable')).toBeVisible();
  await expect(editor).not.toBeEditable();
  await page.getByRole('button', { name: 'Previous' }).click();
  await expect(page.getByRole('radio', { name: 'HTML' })).toBeDisabled();
  await layout(page, 'retry-assessment');
  await audit(page);
  await page.reload();
  await expect(page.getByText('Submission not yet confirmed')).toBeVisible();
  expect(requests).toHaveLength(1);
  await page.getByRole('button', { name: 'Retry submission' }).click();
  await expect(page.getByRole('heading', { name: 'Assessment Complete' })).toBeVisible();
  expect(requests[0].attemptId).toBeTruthy();
  expect(requests[1]).toEqual(requests[0]);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Start Assessment' })).toBeVisible();
});

test('expiry locks the latest answers and retry uses the original time limit', async ({ page }) => {
  const calls: { answers: { answer: string }[]; timeTaken: number }[] = [];
  await workspace(page, 390, 'user', async (path, route) => {
    if (path !== '/api/tests/submit') return false;
    calls.push(route.request().postDataJSON());
    if (calls.length === 1) await route.abort();
    else await route.fulfill({ json: { success: true, data: { score: 5, maxScore: 10, percentage: 50 } } });
    return true;
  });
  await page.goto('/coding/sample');
  await page.clock.install();
  await page.getByRole('button', { name: 'Start Assessment' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByLabel('Your answer').fill('My last edit');
  await page.getByRole('button', { name: 'Submit assessment' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.clock.fastForward(901000);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Retry submission' })).toBeVisible();
  await expect(page.getByLabel('Your answer')).not.toBeEditable();
  await page.clock.fastForward(60000);
  expect(calls).toHaveLength(1);
  expect(calls[0].timeTaken).toBe(900);
  expect(calls[0].answers[0].answer).toBe('My last edit');
  await page.getByRole('button', { name: 'Retry submission' }).click();
  await expect(page.getByRole('heading', { name: 'Assessment Complete' })).toBeVisible();
  expect(calls[1]).toEqual(calls[0]);
});

for (const initial of ['delayed', 'failed']) {
  test('Copilot keeps a new reply when the first history request is ' + initial, async ({ page }) => {
    const updatedAt = new Date().toISOString();
    const older = { _id: 'past', title: 'Saved thread', updatedAt, messages: [] };
    const chat = { _id: 'newer', title: 'New thread', updatedAt, messages: [
      { role: 'assistant', content: 'Choose one project to discuss.', createdAt: updatedAt },
    ] };
    let reads = 0;
    let release!: () => void;
    const hold = new Promise<void>(resolve => { release = resolve; });
    await workspace(page, 1440, 'user', async (path, route) => {
      if (path !== '/api/chat') return false;
      if (route.request().method() === 'POST') {
        await route.fulfill({ json: { success: true, data: { chat } } });
      } else if (++reads === 1) {
        if (initial === 'delayed') {
          await hold;
          await route.fulfill({ json: { success: true, data: [older] } });
        } else {
          await route.fulfill({ status: 403, json: { message: 'Temporary failure' } });
        }
      } else {
        await route.fulfill({ json: { success: true, data: [chat, older] } });
      }
      return true;
    });
    await page.goto('/career-chat');
    await expect.poll(() => reads).toBe(1);
    if (initial === 'failed') await expect(page.getByRole('button', { name: 'Retry history' })).toBeVisible();
    const editor = page.getByLabel('Message Career Copilot');
    await editor.fill('Help me prepare');
    await editor.press('Enter');
    await expect(page.getByText('Choose one project to discuss.')).toBeVisible();
    release();
    await expect(page.getByText('Saved thread')).toBeVisible();
    await expect(page.getByText('New thread')).toHaveCount(1);
    await expect(page.getByText('Choose one project to discuss.')).toBeVisible();
    expect(reads).toBe(2);
  });
}

test('switching interview mode immediately after choosing a role preserves both settings', async ({ page }) => {
  await workspace(page, 390, 'user', async (path, route) => {
    if (path !== '/api/jobs/saved') return false;
    await route.fulfill({ json: { success: true, data: [{ jobId: { _id: '1', title: 'Frontend engineer', company: 'Studio' } }] } });
    return true;
  });
  await page.goto('/ai-interview');
  await expect(page.getByRole('option', { name: /Frontend engineer/ })).toBeAttached();
  // Issue both events in one browser task so waiting for a render cannot hide the race.
  await page.getByLabel('Practice for a role').evaluate(element => {
    const select = element as HTMLSelectElement;
    const video = [...document.querySelectorAll<HTMLButtonElement>('[aria-label="Interview mode"] button')]
      .find(button => button.textContent?.includes('Video'));
    select.value = '1';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    video!.click();
  });
  await expect(page.getByRole('button', { name: /^Video/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Practice for a role')).toHaveValue('1');
  await expect(page.getByRole('button', { name: 'Start Job Practice Interview' })).toBeDisabled();
});
