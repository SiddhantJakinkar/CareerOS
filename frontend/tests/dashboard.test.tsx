import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, cleanup, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import DashboardPage from '@/pages/dashboard/DashboardPage';
import { dashboardApi } from '@/services/endpoints';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function dashboard(status: string, completed = false, freshMatch?: number) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const data = {
    placementReadiness: 0,
    scores: { ats: 0, coding: 0, interview: 0, jobMatch: 0 },
    resume: { status, atsScore: 0, topSkills: [] },
    recommendedJobs: [], skillGaps: [], applicationStats: {}, recentActivities: [],
    codingProgress: completed ? [{ percentage: 0 }] : [],
    interviewProgress: [{ status: completed ? 'completed' : 'in_progress', overallScore: 0 }],
  };
  client.setQueryData(['dashboard'], data);
  const fresh = freshMatch == null ? data : {
    ...data,
    scores: { ...data.scores, jobMatch: freshMatch },
    recommendedJobs: [{ _id: 'test', title: 'Developer', company: 'Example', matchScore: { totalScore: freshMatch } }],
  };
  vi.spyOn(dashboardApi, 'get').mockResolvedValue({ data: { data: fresh } } as never);
  render(<QueryClientProvider client={client}><MemoryRouter><DashboardPage /></MemoryRouter></QueryClientProvider>);
}

describe('dashboard guidance', () => {
  it('suggests upload when the server returns a not_uploaded resume object', () => {
    dashboard('not_uploaded');
    expect(screen.getByRole('link', { name: 'Upload your resume' })).toBeTruthy();
    expect(screen.queryByText('0% ATS')).toBeNull();
    expect(screen.getAllByText('Not attempted')).toHaveLength(2);
  });
  it('suggests analysis for a pending upload without showing a result', () => {
    dashboard('pending');
    expect(screen.getByRole('link', { name: 'Analyze resume' })).toBeTruthy();
    expect(screen.queryByText('0% ATS')).toBeNull();
  });
  it('refreshes a cached match and links to the recommendations behind the new score', async () => {
    dashboard('analyzed', true, 83);
    expect(await screen.findByText('83% match')).toBeTruthy();
    const tile = screen.getByRole('link', { name: /Best job match/ });
    expect(within(tile).getByText('83%')).toBeTruthy();
    expect(tile.getAttribute('href')).toBe('/jobs?view=recommended');
  });

  it('shows genuine zero scores when work has been completed', () => {
    dashboard('analyzed', true);
    expect(screen.getByText('0% ATS')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Analyze resume' })).toBeNull();
    for (const label of [/Interview Score/, /Aptitude Score|Coding Score/]) {
      expect(within(screen.getByRole('link', { name: label })).getByText('0%')).toBeTruthy();
    }
  });
});
