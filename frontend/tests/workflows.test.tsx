import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from '@/App';
import { useAuthStore } from '@/store';
import axios from 'axios';
import { api } from '@/services/api';
import { getAccessToken, setAccessToken } from '@/services/tokenMemory';
import { readAttempt, saveAttempt } from '@/lib/assessmentAttempt';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import JobDetailsPage from '@/pages/jobs/JobDetailsPage';
import { applicationApi, profileApi } from '@/services/endpoints';
import ProfilePage from '@/pages/profile/ProfilePage';

window.scrollTo = vi.fn();

vi.mock('@/components/layout/AppLayout', async () => ({
  AppLayout: (await import('react-router-dom')).Outlet,
}));
vi.mock('@/pages/dashboard/DashboardPage', async () => {
  const { useQuery } = await import('@tanstack/react-query');
  return { default: function Dashboard() {
    const { data } = useQuery({
      queryKey: ['dashboard'],
      queryFn: async () => useAuthStore.getState().user?.name,
    });
    return <p>{data}</p>;
  } };
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useAuthStore.getState().logout();
});

it('fetches fresh dashboard data after switching users', async () => {
  const login = (name: string) => useAuthStore.getState().setAuth({
    id: name, name, email: name + '@example.org', role: 'user', onboardingCompleted: true,
  }, 'mock');
  login('Alice');
  window.history.replaceState(null, '', '/dashboard');
  render(<App />);
  await screen.findByText('Alice');
  act(() => { useAuthStore.getState().logout(); login('Bob'); });
  expect(await screen.findByText('Bob')).toBeTruthy();
  expect(screen.queryByText('Alice')).toBeNull();
});

it('keeps categorized skills when editing a cached profile', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: 300000 } } });
  const skills = { languages: ['Java'], frameworks: ['React'], databases: [], tools: [], certifications: [] };
  client.setQueryData(['profile'], { skills, education: {}, careerPreferences: {} });
  client.setQueryData(['resume-info'], null);
  const update = vi.spyOn(profileApi, 'update').mockRejectedValue(new Error('test'));
  render(<QueryClientProvider client={client}><ProfilePage /></QueryClientProvider>);
  fireEvent.click(screen.getByText('Edit Profile'));
  expect(screen.getByDisplayValue('Java, React')).toBeTruthy();
  fireEvent.click(screen.getByText('Save Changes'));
  await waitFor(() => expect(update).toHaveBeenCalledOnce());
  const payload = update.mock.calls[0][0];
  expect(payload.skills ?? skills).toEqual(skills);
});

it('does not refresh a failed sign-in', async () => {
  const csrf = vi.spyOn(axios, 'get').mockRejectedValue(new Error('unexpected refresh'));
  const adapter = async (config: unknown) => { throw { config, response: { status: 401 } }; };
  await expect(api.post('/auth/login', {}, { adapter })).rejects.toBeDefined();
  expect(csrf).not.toHaveBeenCalled();
});

it('settles every concurrent request when session refresh fails', async () => {
  useAuthStore.getState().setAuth({
    id: '1', name: 'A', email: 'a@example.org', role: 'user', onboardingCompleted: true,
  }, 'expired');
  const csrf = vi.spyOn(axios, 'get').mockResolvedValue({ data: { data: { csrfToken: 'csrf' } } });
  vi.spyOn(axios, 'post').mockRejectedValue({ isAxiosError: true, response: { status: 401 } });
  const adapter = async (config: unknown) => { throw { config, response: { status: 401 } }; };
  const results = await Promise.allSettled([api.get('/profile', { adapter }), api.get('/dashboard', { adapter })]);
  expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected']);
  expect(csrf).toHaveBeenCalledOnce();
  expect(useAuthStore.getState().isAuthenticated).toBe(false);
}, 2000);

it.each([new Error('offline'), ...[403, 429, 503].map(status => ({ isAxiosError: true, response: { status } }))])(
  'keeps a draft and allows retry after a temporary refresh failure %o', async failure => {
    const user = { id: '1', name: 'A', email: 'a@example.org', role: 'user' as const, onboardingCompleted: true };
    useAuthStore.getState().setAuth(user, 'expired');
    saveAttempt('1', 'exam', { attemptId: 'draft', currentQ: 0, startedAt: 1, deadline: 8, answers: { q: 'B' } });
    vi.spyOn(axios, 'get').mockResolvedValue({ data: { data: { csrfToken: 'csrf' } } });
    vi.spyOn(axios, 'post').mockRejectedValueOnce(failure)
      .mockResolvedValue({ data: { data: { user, accessToken: 'fresh' } } });
    const read = () => api.get('/profile', { adapter: async config => {
      if (config.headers.Authorization !== 'Bearer fresh') throw { config, response: { status: 401 } };
      return { data: 'ok', status: 200, statusText: 'OK', headers: {}, config };
    } });
    await expect(read()).rejects.toBeDefined();
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(readAttempt('1', 'exam')?.answers.q).toBe('B');
    expect((await read()).data).toBe('ok');
    expect(getAccessToken()).toBe('fresh');
  }
);

it('restores a session after retrying an unavailable bootstrap', async () => {
  const user = { id: '1', name: 'Asha', email: 'a@example.org', role: 'user' as const, onboardingCompleted: true };
  useAuthStore.getState().setAuth(user, 'old');
  setAccessToken(null);
  vi.spyOn(axios, 'get').mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue({ data: { data: { csrfToken: 'csrf' } } });
  vi.spyOn(axios, 'post').mockResolvedValue({ data: { data: { user, accessToken: 'restored' } } });
  window.history.replaceState(null, '', '/dashboard');
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Try Again' }));
  expect(await screen.findByText('Asha')).toBeTruthy();
  expect(getAccessToken()).toBe('restored');
});

it('never replays an old request with a different student’s credentials', async () => {
  const user = { id: '1', name: 'A', email: 'a@example.org', role: 'user' as const, onboardingCompleted: true };
  useAuthStore.getState().setAuth(user, 'first');
  const csrf = vi.spyOn(axios, 'get');
  const adapter = vi.fn(async (config: unknown) => {
    useAuthStore.getState().setAuth({ ...user, id: '2' }, 'second');
    throw { config, response: { status: 401 } };
  });
  await expect(api.post('/tests/submit', {}, { adapter })).rejects.toBeDefined();
  expect(adapter).toHaveBeenCalledOnce();
  expect(csrf).not.toHaveBeenCalled();
  expect(getAccessToken()).toBe('second');
});

it('opens the employer site and waits for confirmation before tracking', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: 300000 } } });
  const job = { _id: '123', title: 'Engineer', company: 'Example', applyUrl: 'https://example.org/job' };
  client.setQueryData(['job', job._id], { job });
  client.setQueryData(['job-match', job._id], null);
  client.setQueryData(['company-research', job._id], null);
  client.setQueryData(['saved-jobs'], []);
  const open = vi.spyOn(window, 'open').mockReturnValue(null);
  const track = vi.spyOn(applicationApi, 'create').mockResolvedValue({} as never);
  render(<QueryClientProvider client={client}>
    <MemoryRouter initialEntries={['/jobs/123']}>
      <Routes><Route path="/jobs/:id" element={<JobDetailsPage />} /></Routes>
    </MemoryRouter>
  </QueryClientProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
  await waitFor(() => expect(open).toHaveBeenCalledOnce());
  expect(track).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'I applied' }));
  await waitFor(() => expect(track).toHaveBeenCalledWith({ jobId: '123', status: 'applied' }));
});

it('allows applications from search cards to be tracked only after explicit confirmation', async () => {
  const { default: JobSearchPage } = await import('@/pages/jobs/JobSearchPage');
  const { jobApi } = await import('@/services/endpoints');
  const job = { _id: 'search-1', title: 'Developer', company: 'Example', applyUrl: 'https://example.org/job' };
  vi.spyOn(jobApi, 'search').mockResolvedValue({ data: { data: { jobs: [job], total: 1 } } } as never);
  vi.spyOn(jobApi, 'saved').mockResolvedValue({ data: { data: [] } } as never);
  const open = vi.spyOn(window, 'open').mockReturnValue(null);
  const track = vi.spyOn(applicationApi, 'create').mockResolvedValue({} as never);
  render(<QueryClientProvider client={new QueryClient()}>
    <MemoryRouter initialEntries={['/jobs']}><JobSearchPage /></MemoryRouter>
  </QueryClientProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'Apply' }));
  expect(open).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: 'Not yet' }));
  expect(track).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
  fireEvent.click(screen.getByRole('button', { name: 'I applied' }));
  await waitFor(() => expect(track).toHaveBeenCalledWith({ jobId: job._id, status: 'applied' }));
});

it('keeps saved jobs accessible without offering an expired or duplicate application link', async () => {
  const { default: JobSearchPage } = await import('@/pages/jobs/JobSearchPage');
  const { jobApi } = await import('@/services/endpoints');
  const old = { company: 'Example', title: 'Analyst', archivedAt: '2026-01-01', applyUrl: 'https://example.org/old' };
  vi.spyOn(jobApi, 'saved').mockResolvedValue({ data: { data: [
    { jobId: { ...old, _id: 'expired' } },
    { jobId: { ...old, _id: 'copy', duplicateOf: 'original' } },
  ] } } as never);
  render(<QueryClientProvider client={new QueryClient()}>
    <MemoryRouter initialEntries={['/jobs?view=saved']}><JobSearchPage /></MemoryRouter>
  </QueryClientProvider>);
  expect(await screen.findByText('Listing expired')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'View original listing' }).getAttribute('href')).toBe('/jobs/original');
  expect(screen.getAllByRole('button', { name: 'Unsave Analyst' })).toHaveLength(2);
  expect(screen.queryByRole('button', { name: /^Apply/ })).toBeNull();
});

it('checks the deadline again before opening an employer link from an old tab', async () => {
  const { ApplyAction } = await import('@/components/jobs/ApplyAction');
  const time = Date.now();
  const clock = vi.spyOn(Date, 'now').mockReturnValue(time);
  const open = vi.spyOn(window, 'open').mockReturnValue(null);
  const job = {
    _id: 'closing', source: 'jsearch', postedAt: new Date(time).toISOString(),
    deadline: new Date(time + 5000).toISOString(), applyUrl: 'https://example.org/job',
  } as import('@/types').Job;
  render(<QueryClientProvider client={new QueryClient()}><ApplyAction job={job} /></QueryClientProvider>);
  const button = screen.getByRole('button', { name: 'Apply' });
  clock.mockReturnValue(time + 5000);
  fireEvent.click(button);
  expect(open).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByText('Listing expired')).toBeTruthy();
});

it('uses the earlier of first observation and publication for an imported job', async () => {
  const { isJobClosed } = await import('@/lib/indiaJobs');
  const now = Date.now();
  const job = {
    source: 'adzuna', postedAt: new Date(now).toISOString(),
    createdAt: new Date(now - 30 * 86_400_000).toISOString(),
  } as import('@/types').Job;
  expect(isJobClosed(job, now)).toBe(true);
  expect(isJobClosed({ ...job, source: 'manual' }, now)).toBe(false);
});
