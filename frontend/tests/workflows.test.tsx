import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from '@/App';
import { useAuthStore } from '@/store';
import axios from 'axios';
import { api } from '@/services/api';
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
  const csrf = vi.spyOn(axios, 'get').mockRejectedValue(new Error('refresh failed'));
  const adapter = async (config: unknown) => { throw { config, response: { status: 401 } }; };
  const results = await Promise.allSettled([api.get('/profile', { adapter }), api.get('/dashboard', { adapter })]);
  expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected']);
  expect(csrf).toHaveBeenCalledOnce();
  expect(useAuthStore.getState().isAuthenticated).toBe(false);
}, 2000);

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
