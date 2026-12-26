import type { QueryClient } from '@tanstack/react-query';

// The profile uploader and analyzer both replace the active file and merge analyzed skills.
export function refreshResume(client: QueryClient) {
  client.removeQueries({ queryKey: ['job-match'] });
  for (const key of ['resume-report', 'resume-info', 'profile', 'dashboard', 'reports', 'analytics', 'jobs-recommended', 'job', 'interview-domains']) {
    void client.invalidateQueries({ queryKey: [key] });
  }
}
