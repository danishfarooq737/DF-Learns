import type { NextFunction, Request, Response } from 'express';
import Redis from 'ioredis';
import { AppError } from '../utils/appError';
import { logger } from '../utils/logger';

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

export interface RateLimiterOptions {
  /** Length of one counting window, in milliseconds. */
  windowMs: number;
  /** Maximum requests allowed per key inside one window. */
  maxAttempts: number;
  /** Prefix for the in-memory key, so limiters do not share counters. */
  keyPrefix: string;
  /** Message returned with the 429 response. */
  message: string;
  /**
   * Extra key segment, e.g. the email from the request body, so limits are
   * per IP + identifier instead of per IP alone.
   */
  keySelector?: (request: Request) => string;
}

/**
 * Lua script for an atomic fixed-window increment: INCR the key and set
 * its TTL (in milliseconds) only on the first hit of a window, so the
 * window never slides. Returns the new counter value.
 */
const FIXED_WINDOW_SCRIPT = `
local currentCount = redis.call('INCR', KEYS[1])
if currentCount == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
return currentCount
`;

interface RedisCheckResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

/**
 * Lazily created Redis client shared by every Redis-backed limiter, so
 * five limiters do not open five connections.
 */
let sharedRedisClient: Redis | null = null;

/**
 * Reads REDIS_URL at limiter-creation time; a blank value counts as
 * unset. Read from process.env (rather than the validated env
 * singleton) so the choice is testable per limiter; env.ts validates
 * the same variable at boot.
 */
function resolveRedisUrl(): string | undefined {
  const redisUrl = process.env.REDIS_URL;
  if (redisUrl === undefined) {
    return undefined;
  }
  const trimmedUrl = redisUrl.trim();
  return trimmedUrl === '' ? undefined : trimmedUrl;
}

/**
 * Creates (once) the shared Redis client. Returns null when the URL is
 * unusable, so the caller can fall back to the in-memory limiter.
 * ioredis supports rediss:// TLS URLs (Upstash-style providers). An
 * 'error' listener is attached so a down Redis never crashes the
 * process with an unhandled error event; commands fail fast
 * (maxRetriesPerRequest: 1) and the middleware fails open instead.
 */
function createSharedRedisClient(redisUrl: string): Redis | null {
  if (sharedRedisClient !== null) {
    return sharedRedisClient;
  }
  try {
    const redisClient = new Redis(redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableReadyCheck: false,
    });
    redisClient.on('error', (redisError: Error) => {
      logger.warn({ err: redisError }, 'Redis rate-limit client error — failing open');
    });
    sharedRedisClient = redisClient;
    return redisClient;
  } catch (creationError) {
    logger.warn(
      { err: creationError },
      'Could not create the Redis rate-limit client — using the in-memory limiter',
    );
    return null;
  }
}

/** Builds the counter key exactly as the in-memory limiter does. */
function buildRateLimitKey(options: RateLimiterOptions, request: Request): string {
  const identifier = options.keySelector === undefined ? '' : options.keySelector(request);
  return `${options.keyPrefix}:${request.ip ?? 'unknown'}:${identifier}`;
}

/**
 * In-memory fixed-window rate limiter. Deliberately simple and
 * dependency free; used whenever REDIS_URL is unset, so a single
 * instance without Redis behaves exactly as before. Counters are pruned
 * on a timer that does not keep the process alive.
 */
function createInMemoryRateLimiter(options: RateLimiterOptions) {
  const attempts = new Map<string, RateLimitEntry>();

  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of attempts) {
      if (entry.resetAt <= now) {
        attempts.delete(key);
      }
    }
  }, options.windowMs);
  cleanupTimer.unref();

  return (request: Request, _response: Response, next: NextFunction): void => {
    const key = buildRateLimitKey(options, request);
    const now = Date.now();
    const existingEntry = attempts.get(key);

    if (existingEntry !== undefined && existingEntry.resetAt > now) {
      if (existingEntry.count >= options.maxAttempts) {
        const retryAfterSeconds = Math.ceil((existingEntry.resetAt - now) / 1000);
        logger.warn(
          { key, retryAfterSeconds },
          'Rate limit exceeded — request rejected',
        );
        const error = new AppError(429, 'RATE_LIMITED', options.message, {
          retryAfterSeconds,
        });
        throw error;
      }
      existingEntry.count += 1;
      next();
      return;
    }

    attempts.set(key, { count: 1, resetAt: now + options.windowMs });
    next();
  };
}

/** Runs the atomic fixed-window increment in Redis and returns the count. */
async function incrementRedisCounter(
  redisClient: Redis,
  key: string,
  windowMs: number,
): Promise<number> {
  const rawCount = await redisClient.eval(FIXED_WINDOW_SCRIPT, 1, key, String(windowMs));
  return Number(rawCount);
}

/** Remaining seconds of the current window, from the key's TTL. */
async function redisRetryAfterSeconds(
  redisClient: Redis,
  key: string,
  windowMs: number,
): Promise<number> {
  const ttlMs = await redisClient.pttl(key);
  if (ttlMs > 0) {
    return Math.ceil(ttlMs / 1000);
  }
  return Math.ceil(windowMs / 1000);
}

/** Checks one request against the Redis counter for its key. */
async function checkRedisRateLimit(
  redisClient: Redis,
  options: RateLimiterOptions,
  key: string,
): Promise<RedisCheckResult> {
  const attemptCount = await incrementRedisCounter(redisClient, key, options.windowMs);
  if (attemptCount <= options.maxAttempts) {
    return { allowed: true, retryAfterSeconds: 0 };
  }
  const retryAfterSeconds = await redisRetryAfterSeconds(redisClient, key, options.windowMs);
  return { allowed: false, retryAfterSeconds };
}

/**
 * Redis-backed fixed-window rate limiter. Same windowMs / maxAttempts /
 * keyPrefix semantics as the in-memory limiter, with counters shared
 * across instances. Any Redis failure fails OPEN (the request is
 * allowed) and logs a warning — a down cache must never 500 requests
 * or crash the server.
 */
function createRedisRateLimiter(options: RateLimiterOptions, redisClient: Redis) {
  return (request: Request, _response: Response, next: NextFunction): void => {
    const key = buildRateLimitKey(options, request);
    checkRedisRateLimit(redisClient, options, key)
      .then((checkResult) => {
        if (checkResult.allowed) {
          next();
          return;
        }
        logger.warn(
          { key, retryAfterSeconds: checkResult.retryAfterSeconds },
          'Rate limit exceeded — request rejected',
        );
        next(
          new AppError(429, 'RATE_LIMITED', options.message, {
            retryAfterSeconds: checkResult.retryAfterSeconds,
          }),
        );
      })
      .catch((redisError: unknown) => {
        logger.warn(
          { err: redisError, key },
          'Redis rate-limit check failed — failing open',
        );
        next();
      });
  };
}

/**
 * Fixed-window rate limiter. When REDIS_URL is set, counters live in
 * Redis (shared across instances); otherwise the in-memory limiter is
 * used unchanged. The exported interface is identical either way, so
 * existing middleware keeps working.
 */
export function createRateLimiter(options: RateLimiterOptions) {
  const redisUrl = resolveRedisUrl();
  if (redisUrl === undefined) {
    return createInMemoryRateLimiter(options);
  }
  const redisClient = createSharedRedisClient(redisUrl);
  if (redisClient === null) {
    return createInMemoryRateLimiter(options);
  }
  return createRedisRateLimiter(options, redisClient);
}
