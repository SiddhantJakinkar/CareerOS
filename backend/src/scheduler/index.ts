import cron from 'node-cron';
import { fetchAllJobs } from '../jobs/jobFetcher.js';
import { logger } from '../utils/logger.js';

export function startScheduler() {
  let stopped = false;
  let active: Promise<void> | undefined;
  function sync() {
    if (stopped || active) return;
    active = fetchAllJobs()
      .then(() => undefined)
      .catch(error => { logger.error('Job sync failed', { error }); })
      .finally(() => { active = undefined; });
  }

  const task = cron.schedule('*/30 * * * *', sync);
  const initial = setTimeout(sync, 15_000);
  logger.info('Scheduler started — job sync runs every 30 minutes');

  return async function stopScheduler() {
    stopped = true;
    clearTimeout(initial);
    task.stop();
    await active;
  };
}
