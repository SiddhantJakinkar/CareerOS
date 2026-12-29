import { useState } from 'react';
import { Link } from 'react-router-dom';
import { isJobClosed } from '@/lib/indiaJobs';
import * as Dialog from '@radix-ui/react-dialog';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { applicationApi } from '@/services/endpoints';
import { getErrorMessage } from '@/services/api';
import { openExternalUrl, safeExternalUrl } from '@/lib/utils';
import type { Job } from '@/types';

export function ApplyAction({ job, compact = false }: { job: Job; compact?: boolean }) {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [expired, setExpired] = useState<Job | null>(null);
  const url = safeExternalUrl(job.applyUrl);
  const track = useMutation({
    mutationFn: () => applicationApi.create({ jobId: job._id, status: 'applied' }),
    onSuccess: () => {
      setOpen(false);
      toast.success('Application tracked!');
      void client.invalidateQueries({ queryKey: ['applications'] });
      void client.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: error => toast.error(getErrorMessage(error)),
  });

  if (job.duplicateOf) return <Link className="text-sm font-semibold text-primary hover:underline"
    to={'/jobs/' + job.duplicateOf}>View original listing</Link>;
  if (!open && (expired === job || isJobClosed(job))) return <span className="rounded-lg bg-surface-hover px-3 py-2 text-sm font-semibold text-text-muted">
    Listing expired
  </span>;
  if (compact && !url) return null;
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <Button variant={compact ? 'secondary' : 'default'} size={compact ? 'sm' : 'default'}
          className={compact ? 'h-auto min-h-10 max-w-full whitespace-normal py-2' : undefined}
          onClick={event => {
            if (isJobClosed(job)) {
              event.preventDefault();
              setExpired(job);
              return;
            }
            if (url) openExternalUrl(url);
          }}>
          {!compact && <Send size={16} />}
          {!url ? 'Track application' : compact && job.publisher ? 'Apply on ' + job.publisher : 'Apply'}
          {compact && <ExternalLink size={14} className="shrink-0" />}
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/45 backdrop-blur-sm" />
        <Dialog.Content className="glass-card fixed top-1/2 left-1/2 z-50 max-h-[90dvh] w-[min(92vw,440px)] -translate-1/2 overflow-y-auto p-6">
          <Dialog.Title className="text-xl font-bold tracking-tight">Did you submit your application?</Dialog.Title>
          <Dialog.Description className="mt-3 text-sm leading-relaxed text-text-muted">
            Confirm after submitting for {job.title} at {job.company}. CareerOS will update your tracker.
          </Dialog.Description>
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <Dialog.Close asChild><Button variant="secondary" disabled={track.isPending}>Not yet</Button></Dialog.Close>
            <Button onClick={() => track.mutate()} loading={track.isPending}>I applied</Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
