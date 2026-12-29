import { createClient, type RedisClientType } from 'redis';
import { env } from './env.js';
import { logger } from '../utils/logger.js';

let client: RedisClientType | null = null;

export async function connectRedis(): Promise<RedisClientType | null> {
  if (!env.REDIS_URL) {
    logger.info('Redis not configured — using in-memory cache');
    return null;
  }

  try {
    const redis = createClient({
      url: env.REDIS_URL,
      socket: { connectTimeout: 3000, reconnectStrategy: false },
      commandOptions: { timeout: 1500 },
      disableOfflineQueue: true,
      commandsQueueMaxLength: 1000,
    });
    redis.on('error', () => logger.warn('Redis connection error'));
    await redis.connect();
    client = redis;
    logger.info('Redis connected');
    return client;
  } catch {
    logger.warn('Redis unavailable — using in-memory cache');
    return null;
  }
}

// A cache outage must not turn an already saved assessment into a failed submission.
// Stay on one store until restart so a missed invalidation cannot resurface on reconnect.
export async function withCacheStore<T>(
  remote: (redis: RedisClientType) => Promise<T>, local: () => T
): Promise<T> {
  const current = client;
  if (current?.isReady) {
    try {
      return await remote(current);
    } catch {
      // Fall back for this operation as well as subsequent reads and writes.
    }
  }
  if (current && current === client) {
    client = null;
    logger.warn('Redis unavailable — switching to in-memory cache until restart');
    if (current.isOpen) current.destroy();
  }
  return local();
}

export async function disconnectRedis(): Promise<void> {
  const current = client;
  client = null;
  if (current?.isOpen) current.destroy();
}
