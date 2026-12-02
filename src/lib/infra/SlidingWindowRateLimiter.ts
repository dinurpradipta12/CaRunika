/**
 * Error raised when a caller exceeds the configured sliding-window request limit.
 */
export class RateLimitExceededError extends Error {
  readonly scope: string;
  readonly retryAfterMs: number;
  readonly limit: number;

  constructor(scope: string, retryAfterMs: number, limit: number, message?: string) {
    const waitSec = Math.max(1, Math.ceil(retryAfterMs / 1000));
    super(
      message ||
        `Terlalu banyak permintaan ke ${scope}. Coba lagi dalam ${waitSec} detik.`
    );
    this.name = 'RateLimitExceededError';
    this.scope = scope;
    this.retryAfterMs = retryAfterMs;
    this.limit = limit;
  }
}

export interface RateLimitCheckResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
}

/**
 * In-memory sliding-window rate limiter keyed by endpoint, provider, or action scope.
 */
export class SlidingWindowRateLimiter {
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private readonly timestamps = new Map<string, number[]>();

  constructor(maxRequests: number, windowMs: number) {
    this.maxRequests = Math.max(1, Math.floor(maxRequests));
    this.windowMs = Math.max(100, Math.floor(windowMs));
  }

  /** Evaluates and records a request timestamp if within the allowed window quota. */
  check(key: string, nowMs = Date.now()): RateLimitCheckResult {
    const cutoff = nowMs - this.windowMs;
    const existing = this.timestamps.get(key) ?? [];
    const recent = existing.filter((ts) => ts > cutoff);

    if (recent.length >= this.maxRequests) {
      const oldest = recent[0] ?? nowMs;
      const retryAfterMs = Math.max(1, oldest + this.windowMs - nowMs);
      this.timestamps.set(key, recent);
      return {
        allowed: false,
        remaining: 0,
        retryAfterMs,
      };
    }

    recent.push(nowMs);
    this.timestamps.set(key, recent);
    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - recent.length),
      retryAfterMs: 0,
    };
  }

  /** Checks the sliding window and throws `RateLimitExceededError` if exceeded. */
  assertAllowed(key: string, friendlyLabel?: string, nowMs = Date.now()): void {
    const res = this.check(key, nowMs);
    if (!res.allowed) {
      throw new RateLimitExceededError(
        friendlyLabel || key,
        res.retryAfterMs,
        this.maxRequests
      );
    }
  }

  /** Clears recorded timestamps for a single key or all keys. */
  reset(key?: string): void {
    if (key !== undefined) {
      this.timestamps.delete(key);
      return;
    }
    this.timestamps.clear();
  }
}

export const aiRequestRateLimiter = new SlidingWindowRateLimiter(25, 60_000);
export const mutationRpcRateLimiter = new SlidingWindowRateLimiter(40, 60_000);
