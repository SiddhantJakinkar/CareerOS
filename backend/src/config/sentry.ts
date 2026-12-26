import * as Sentry from '@sentry/node';
import { env } from './env.js';
import { logger } from '../utils/logger.js';

export function initSentry(): void {
  if (!env.SENTRY_DSN) return;

  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.NODE_ENV,
    beforeSend(event) {
      // Requests can contain resumes, interview transcripts or credentials.
      delete event.request;
      delete event.user;
      delete event.breadcrumbs;
      return event;
    },
    tracesSampleRate: env.NODE_ENV === 'production' ? 0.1 : 0,
  });

  logger.info('Sentry initialized');
}

export { Sentry };
