import type { Server } from 'node:http';

export function createShutdown(server: Server, stopScheduler: () => Promise<void>, disconnect: () => Promise<void>) {
  let closing: Promise<void> | undefined;

  async function drain() {
    const httpClosed = new Promise<void>((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
      server.closeIdleConnections();
    });
    // Keep MongoDB available to both final submissions and the current sync.
    const results = await Promise.allSettled([httpClosed, stopScheduler()]);
    await disconnect();
    for (const result of results) {
      if (result.status === 'rejected') throw result.reason;
    }
  }

  return () => closing ??= drain();
}
