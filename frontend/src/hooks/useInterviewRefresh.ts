import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';

export function useInterviewRefresh() {
  const client = useQueryClient();
  return useCallback(() => {
    for (const key of ['interviews', 'dashboard', 'profile', 'reports', 'analytics', 'notifications-unread', 'job', 'jobs-recommended']) {
      void client.invalidateQueries({ queryKey: [key] });
    }
  }, [client]);
}
