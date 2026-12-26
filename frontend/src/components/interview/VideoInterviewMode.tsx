import { LiveMockInterview } from '@/components/interview/LiveMockInterview';
import type { InterviewDomainsData } from '@/components/interview/DomainSelector';

interface VideoInterviewModeProps extends InterviewDomainsData {
  jobId?: string;
  onSessionChange?: (active: boolean) => void;
}

export function VideoInterviewMode({ jobId, ...props }: VideoInterviewModeProps) {
  return <LiveMockInterview {...props} jobId={jobId} />;
}
