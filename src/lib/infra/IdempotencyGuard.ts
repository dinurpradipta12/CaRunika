/**
 * Deduplicates concurrent identical async operations and caches resolved results
 * within a configurable TTL so double-clicks or rapid duplicate triggers cannot
 * cause duplicate mutations. Rejected executions are never cached so retries work.
 */
export class IdempotencyGuard {
  private readonly inFlight = new Map<string, Promise<unknown>>();
  private readonly completedCache = new Map<string, { value: unknown; expiresAt: number }>();

  /**
   * Deduplicates concurrent calls sharing the same `key` while the task is in flight.
   */
  dedupeInFlight<T>(key: string, task: () => Promise<T>): Promise<T> {
    const active = this.inFlight.get(key);
    if (active) {
      return active as Promise<T>;
    }

    const promise = (async () => await task())().finally(() => {
      if (this.inFlight.get(key) === promise) {
        this.inFlight.delete(key);
      }
    });

    this.inFlight.set(key, promise);
    return promise;
  }

  /**
   * Executes `task` at most once for `key` within `ttlMs` (replaying the cached
   * result for duplicate callers). Failures are evicted immediately for clean retry.
   */
  async executeOnce<T>(key: string, ttlMs: number, task: () => Promise<T>): Promise<T> {
    const now = Date.now();
    const cached = this.completedCache.get(key);
    if (cached) {
      if (cached.expiresAt > now) {
        return cached.value as T;
      }
      this.completedCache.delete(key);
    }

    const value = await this.dedupeInFlight(key, task);
    if (ttlMs > 0) {
      this.pruneExpired(now);
      this.completedCache.set(key, { value, expiresAt: now + ttlMs });
    }
    return value;
  }

  private pruneExpired(nowMs: number): void {
    if (this.completedCache.size <= 200) return;
    for (const [k, entry] of this.completedCache.entries()) {
      if (entry.expiresAt <= nowMs) {
        this.completedCache.delete(k);
      }
    }
    if (this.completedCache.size > 200) {
      const oldestKey = this.completedCache.keys().next().value;
      if (oldestKey !== undefined) {
        this.completedCache.delete(oldestKey);
      }
    }
  }

  /**
   * Builds a deterministic FNV-1a key from a namespace and structured payload.
   */
  static createKey(namespace: string, payload: unknown): string {
    const serialized = JSON.stringify(payload ?? null) ?? 'null';
    let hash = 0x811c9dc5;
    for (let i = 0; i < serialized.length; i += 1) {
      hash ^= serialized.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    const hex = (hash >>> 0).toString(16).padStart(8, '0');
    return `${namespace}:${hex}`;
  }

  /**
   * Generates a unique request header key suitable for `X-Idempotency-Key`.
   */
  static generateRequestKey(prefix = 'idem'): string {
    const rand =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().slice(0, 8)
        : Math.random().toString(36).slice(2, 10);
    return `${prefix}_${Date.now().toString(36)}_${rand}`;
  }

  clear(): void {
    this.inFlight.clear();
    this.completedCache.clear();
  }
}

export const globalIdempotencyGuard = new IdempotencyGuard();
