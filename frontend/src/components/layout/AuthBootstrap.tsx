import { useEffect, useState, type ReactNode } from 'react';
import { useAuthStore } from '@/store';
import { refreshSession } from '@/services/api';
import { getAccessToken } from '@/services/tokenMemory';
import { PageSkeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/empty-state';

export function AuthBootstrap({ children }: { children: ReactNode }) {
  const authenticated = useAuthStore(s => s.isAuthenticated);
  // AccountApp mounts a new session boundary on every account change.
  const [state, setState] = useState(() => authenticated && !getAccessToken() ? 'checking' : 'ready');

  useEffect(() => {
    if (state !== 'checking') return;
    let cancelled = false;
    refreshSession().then(token => {
      if (cancelled) return;
      if (token) setState('ready');
      else useAuthStore.getState().logout();
    }, () => {
      if (!cancelled) setState('unavailable');
    });
    return () => { cancelled = true; };
  }, [state]);

  if (state === 'checking') return <PageSkeleton />;
  if (state === 'unavailable') return <main className="mx-auto max-w-md p-6 text-center">
    <ErrorState message="We couldn’t check your session. Check your connection and try again."
      onRetry={() => setState('checking')} />
    <button type="button" className="min-h-11 font-semibold text-primary"
      onClick={() => useAuthStore.getState().logout()}>Sign out and clear local drafts</button>
  </main>;
  return <>{children}</>;
}
