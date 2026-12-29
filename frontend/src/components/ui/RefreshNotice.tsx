import { RefreshCw } from 'lucide-react';

export function RefreshNotice({ updatedAt, onRetry, paused, fetching }: {
  updatedAt: number; onRetry: () => void; paused: boolean; fetching: boolean;
}) {
  const time = new Date(updatedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  return <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface px-4 py-2 text-sm">
    <span>{paused ? 'Waiting for a connection.' : 'Couldn’t refresh.'} Showing data from {time}.</span>
    {!paused && <button type="button" className="flex min-h-10 items-center gap-2 font-semibold text-primary"
      onClick={onRetry} disabled={fetching}>
      <RefreshCw size={15} />{fetching ? 'Refreshing…' : 'Retry'}
    </button>}
  </div>;
}
