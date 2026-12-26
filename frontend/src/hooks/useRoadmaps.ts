import { useQuery } from '@tanstack/react-query';
import { skillsApi } from '@/services/endpoints';

export function useRoadmaps() {
  return useQuery({
    queryKey: ['roadmaps'],
    queryFn: async () => {
      const { data } = (await skillsApi.getRoadmaps()).data;
      return Array.isArray(data) ? data : [];
    },
  });
}
