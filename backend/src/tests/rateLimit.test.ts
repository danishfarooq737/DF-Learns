import type { NextFunction, Request, Response } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Rate-limiter tests. Redis is mocked with an in-memory fake that
 * implements the same fixed-window semantics as the Lua script in
 * rateLimit.ts (INCR, TTL set only on the first hit of a window), so
 * no real Redis server is needed.
 */
const { MockRedis, mockRedisState } = vi.hoisted(() => {
  interface FakeCounter {
    count: number;
    resetAt: number;
  }
  const state = {
    counters: new Map<string, FakeCounter>(),
    evalCalls: [] as Array<{ key: string; windowMs: number }>,
    shouldFail: false,
    instances: 0,
  };

  class MockRedis {
    constructor(_url?: string, _options?: Record<string, unknown>) {
      state.instances += 1;
    }

    on(_event: string, _listener: (...args: Array<unknown>) => void): void {
      // No-op: the production code attaches an 'error' listener here.
    }

    async eval(
      _script: string,
      _keyCount: number,
      key: string,
      windowMs: string,
    ): Promise<number> {
      if (state.shouldFail) {
        throw new Error('mock Redis unavailable');
      }
      const now = Date.now();
      const windowMsNumber = Number(windowMs);
      state.evalCalls.push({ key, windowMs: windowMsNumber });
      const existingCounter = state.counters.get(key);
      if (existingCounter !== undefined && existingCounter.resetAt > now) {
        existingCounter.count += 1;
        return existingCounter.count;
      }
      state.counters.set(key, { count: 1, resetAt: now + windowMsNumber });
      return 1;
    }

    async pttl(key: string): Promise<number> {
      const existingCounter = state.counters.get(key);
      if (existingCounter === undefined) {
        return -2;
      }
      return existingCounter.resetAt - Date.now();
    }
  }

  return { MockRedis, mockRedisState: state };
});

vi.mock('ioredis', () => ({ default: MockRedis }));

type RateLimiterModule = typeof import('../middleware/rateLimit');

interface RunOutcome {
  nextCalled: boolean;
  nextError: unknown;
  thrownError: unknown;
}

/** Lets the Redis path's promise chain settle after a middleware call. */
async function flushAsync(): Promise<void> {
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
}

/** Runs one request through a limiter and captures next()/throw outcomes. */
async function runMiddleware(
  middleware: (request: Request, response: Response, next: NextFunction) => void,
  ip: string,
): Promise<RunOutcome> {
  const request = { ip, body: {} } as unknown as Request;
  const outcome: RunOutcome = { nextCalled: false, nextError: undefined, thrownError: undefined };
  const next: NextFunction = (error?: unknown) => {
    outcome.nextCalled = true;
    outcome.nextError = error;
  };
  try {
    middleware(request, {} as Response, next);
  } catch (error) {
    outcome.thrownError = error;
  }
  await flushAsync();
  return outcome;
}

/** Fresh module import so the Redis-client singleton resets per test. */
async function loadRateLimiterModule(): Promise<RateLimiterModule> {
  vi.resetModules();
  return import('../middleware/rateLimit');
}

/**
 * The rate-limit module is re-imported fresh per test (vi.resetModules),
 * so its AppError class is a different copy from any static import here.
 * Identify a 429 structurally instead of with instanceof.
 */
interface RateLimitErrorShape {
  statusCode: number;
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

function asRateLimitError(error: unknown): RateLimitErrorShape | undefined {
  if (
    error instanceof Error &&
    typeof (error as unknown as RateLimitErrorShape).statusCode === 'number' &&
    typeof (error as unknown as RateLimitErrorShape).code === 'string'
  ) {
    return error as unknown as RateLimitErrorShape;
  }
  return undefined;
}

function rateLimitError(outcome: RunOutcome): RateLimitErrorShape | undefined {
  return asRateLimitError(outcome.thrownError) ?? asRateLimitError(outcome.nextError);
}

describe('createRateLimiter', () => {
  beforeEach(() => {
    mockRedisState.counters.clear();
    mockRedisState.evalCalls.length = 0;
    mockRedisState.shouldFail = false;
    mockRedisState.instances = 0;
    delete process.env.REDIS_URL;
  });

  afterEach(() => {
    delete process.env.REDIS_URL;
    vi.resetModules();
  });

  it('uses the in-memory limiter unchanged when REDIS_URL is unset', async () => {
    const { createRateLimiter } = await loadRateLimiterModule();
    const limiter = createRateLimiter({
      windowMs: 60_000,
      maxAttempts: 2,
      keyPrefix: 'test-memory',
      message: 'Slow down',
    });

    const first = await runMiddleware(limiter, '1.2.3.4');
    const second = await runMiddleware(limiter, '1.2.3.4');
    const third = await runMiddleware(limiter, '1.2.3.4');
    const otherIp = await runMiddleware(limiter, '5.6.7.8');

    expect(first.nextCalled).toBe(true);
    expect(first.nextError).toBeUndefined();
    expect(second.nextCalled).toBe(true);
    const limitError = rateLimitError(third);
    expect(limitError).toBeDefined();
    expect(limitError?.statusCode).toBe(429);
    expect(limitError?.code).toBe('RATE_LIMITED');
    expect(limitError?.message).toBe('Slow down');
    expect(otherIp.nextCalled).toBe(true);
    expect(otherIp.nextError).toBeUndefined();
    expect(mockRedisState.instances).toBe(0);
    expect(mockRedisState.evalCalls).toHaveLength(0);
  });

  it('uses the in-memory limiter when REDIS_URL is an empty string', async () => {
    process.env.REDIS_URL = '   ';
    const { createRateLimiter } = await loadRateLimiterModule();
    const limiter = createRateLimiter({
      windowMs: 60_000,
      maxAttempts: 1,
      keyPrefix: 'test-blank-url',
      message: 'Slow down',
    });

    const first = await runMiddleware(limiter, '1.2.3.4');
    const second = await runMiddleware(limiter, '1.2.3.4');

    expect(first.nextCalled).toBe(true);
    expect(rateLimitError(second)).toBeDefined();
    expect(mockRedisState.instances).toBe(0);
  });

  it('counts in Redis and blocks over the limit when REDIS_URL is set', async () => {
    process.env.REDIS_URL = 'redis://localhost:6379';
    const { createRateLimiter } = await loadRateLimiterModule();
    const limiter = createRateLimiter({
      windowMs: 60_000,
      maxAttempts: 2,
      keyPrefix: 'test-redis',
      message: 'Slow down',
    });

    const first = await runMiddleware(limiter, '1.2.3.4');
    const second = await runMiddleware(limiter, '1.2.3.4');
    const third = await runMiddleware(limiter, '1.2.3.4');
    const otherIp = await runMiddleware(limiter, '5.6.7.8');

    expect(first.nextCalled).toBe(true);
    expect(first.nextError).toBeUndefined();
    expect(second.nextCalled).toBe(true);
    expect(second.nextError).toBeUndefined();
    expect(third.nextCalled).toBe(true);
    const limitError = rateLimitError(third);
    expect(limitError).toBeDefined();
    expect(limitError?.statusCode).toBe(429);
    expect(limitError?.code).toBe('RATE_LIMITED');
    expect(limitError?.message).toBe('Slow down');
    expect(limitError?.details).toEqual(
      expect.objectContaining({ retryAfterSeconds: expect.any(Number) }),
    );
    expect(otherIp.nextCalled).toBe(true);
    expect(otherIp.nextError).toBeUndefined();

    expect(mockRedisState.instances).toBe(1);
    expect(mockRedisState.evalCalls).toHaveLength(4);
    expect(mockRedisState.evalCalls[0]).toEqual({ key: 'test-redis:1.2.3.4:', windowMs: 60_000 });
    expect(mockRedisState.evalCalls[3]).toEqual({ key: 'test-redis:5.6.7.8:', windowMs: 60_000 });
  });

  it('fails open when Redis errors', async () => {
    process.env.REDIS_URL = 'redis://localhost:6379';
    mockRedisState.shouldFail = true;
    const { createRateLimiter } = await loadRateLimiterModule();
    const limiter = createRateLimiter({
      windowMs: 60_000,
      maxAttempts: 1,
      keyPrefix: 'test-redis-down',
      message: 'Slow down',
    });

    const outcomes: Array<RunOutcome> = [];
    for (let attempt = 0; attempt < 5; attempt += 1) {
      outcomes.push(await runMiddleware(limiter, '1.2.3.4'));
    }

    for (const outcome of outcomes) {
      expect(outcome.nextCalled).toBe(true);
      expect(outcome.nextError).toBeUndefined();
      expect(outcome.thrownError).toBeUndefined();
    }
  });

  it('shares one Redis client across limiters created in the same process', async () => {
    process.env.REDIS_URL = 'redis://localhost:6379';
    const { createRateLimiter } = await loadRateLimiterModule();
    createRateLimiter({
      windowMs: 60_000,
      maxAttempts: 5,
      keyPrefix: 'first-limiter',
      message: 'Slow down',
    });
    createRateLimiter({
      windowMs: 60_000,
      maxAttempts: 5,
      keyPrefix: 'second-limiter',
      message: 'Slow down',
    });

    expect(mockRedisState.instances).toBe(1);
  });
});
