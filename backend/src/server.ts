import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { connectRedis, disconnectRedis } from './config/redis.js';
import { createShutdown } from './utils/shutdown.js';
import { initSentry } from './config/sentry.js';
import { env, getAllowedOrigins } from './config/env.js';
import routes from './routes/index.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { optionalAuthenticate } from './middleware/auth.js';
import { generalLimiter } from './middleware/rateLimiter.js';
import { startScheduler } from './scheduler/index.js';
import { seedAssessmentTestsIfNeeded } from './controllers/coding.controller.js';
import { logger } from './utils/logger.js';

const app = express();
app.set('trust proxy', 1);

const allowedOrigins = getAllowedOrigins();

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'https:'],
        connectSrc: ["'self'", ...allowedOrigins, 'https://*.sentry.io'],
        fontSrc: ["'self'", 'data:'],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginEmbedderPolicy: false,
  })
);

app.use(
  cors({
    origin(origin, callback) {
      if (origin && allowedOrigins.includes(origin)) {
        callback(null, origin);
        return;
      }
      callback(null, false);
    },
    credentials: true,
  })
);
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  if (app.locals.draining) {
    res.set('Connection', 'close').set('Retry-After', '5').status(503).json({
      success: false, message: 'Server restarting. Please retry shortly.',
    });
    return;
  }
  next();
});
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(cookieParser());
// Identify signed-in students before the shared middleware. Protected routes still enforce authentication.
app.use(optionalAuthenticate, generalLimiter);

app.use('/api', routes);

app.use(notFoundHandler);
app.use(errorHandler);

async function bootstrap(): Promise<void> {
  initSentry();
  await connectDatabase();
  await connectRedis();
  await seedAssessmentTestsIfNeeded();
  const stopScheduler = startScheduler();
  const server = app.listen(Number(env.PORT), () => {
    logger.info(`Server running on port ${env.PORT}`);
  });
  const shutdown = createShutdown(server, stopScheduler, async () => {
    await Promise.all([disconnectRedis(), disconnectDatabase()]);
  });

  function stop(signal: NodeJS.Signals) {
    if (app.locals.draining) return;
    app.locals.draining = true;
    logger.info('Finishing active requests before shutdown', { signal });
    const deadline = setTimeout(() => {
      logger.error('Shutdown deadline exceeded');
      process.exit(1);
    }, 25_000);
    shutdown().then(() => {
      clearTimeout(deadline);
      logger.info('Shutdown complete');
    }, error => {
      logger.error('Shutdown failed', { error });
      process.exit(1);
    });
  }
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

if (require.main === module) bootstrap().catch((error) => {
  logger.error('Failed to start server', { error });
  process.exit(1);
});

export default app;
