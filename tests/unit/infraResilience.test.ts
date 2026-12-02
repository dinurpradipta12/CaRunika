import { describe, expect, it, vi } from 'vitest';
import {
  BatchDataHelper,
  CsrfSecurityGuard,
  IdempotencyGuard,
  KeyedTransactionQueue,
  RateLimitExceededError,
  SlidingWindowRateLimiter,
} from '@/lib/infra';

describe('Infrastructure Resilience Helpers', () => {
  it('KeyedTransactionQueue enforces strict FIFO ordering per key, parallel across keys, and recovers on failure', async () => {
    const queue = new KeyedTransactionQueue();
    const events: string[] = [];

    const p1 = queue.enqueue('proj-A', async () => {
      await new Promise((r) => setTimeout(r, 35));
      events.push('A1');
      return 1;
    });
    const p2 = queue.enqueue('proj-A', async () => {
      events.push('A2');
      throw new Error('transient error');
    });
    const p3 = queue.enqueue('proj-A', async () => {
      events.push('A3');
      return 3;
    });
    const pB = queue.enqueue('proj-B', async () => {
      await new Promise((r) => setTimeout(r, 5));
      events.push('B1');
      return 'b';
    });

    await expect(p1).resolves.toBe(1);
    await expect(p2).rejects.toThrow('transient error');
    await expect(p3).resolves.toBe(3);
    await expect(pB).resolves.toBe('b');

    expect(events.filter((e) => e.startsWith('A'))).toEqual(['A1', 'A2', 'A3']);
    // proj-B finished concurrently without waiting for proj-A's 35ms task
    expect(events[0]).toBe('B1');
    expect(queue.pendingKeysCount()).toBe(0);
  });

  it('SlidingWindowRateLimiter enforces sliding window quota and recovers after window elapses', () => {
    const limiter = new SlidingWindowRateLimiter(3, 1000);

    expect(limiter.check('gemini', 1000).allowed).toBe(true);
    expect(limiter.check('gemini', 1200).allowed).toBe(true);
    expect(limiter.check('gemini', 1400).allowed).toBe(true);

    const blocked = limiter.check('gemini', 1500);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterMs).toBeGreaterThan(0);

    expect(() => limiter.assertAllowed('gemini', 'Gemini', 1500)).toThrow(RateLimitExceededError);

    // After t=2001 (1000 + 1000 elapsed), oldest timestamp falls outside window
    expect(limiter.check('gemini', 2001).allowed).toBe(true);
  });

  it('IdempotencyGuard deduplicates in-flight calls, caches resolved executeOnce results, and allows retry after error', async () => {
    const guard = new IdempotencyGuard();
    const inFlightWorker = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 20));
      return { ok: true };
    });

    const concurrent = await Promise.all([
      guard.dedupeInFlight('sync', inFlightWorker),
      guard.dedupeInFlight('sync', inFlightWorker),
      guard.dedupeInFlight('sync', inFlightWorker),
      guard.dedupeInFlight('sync', inFlightWorker),
      guard.dedupeInFlight('sync', inFlightWorker),
    ]);
    expect(inFlightWorker).toHaveBeenCalledTimes(1);
    expect(concurrent).toHaveLength(5);

    let failFirst = true;
    const flakyWorker = vi.fn(async () => {
      if (failFirst) {
        failFirst = false;
        throw new Error('network down');
      }
      return 'paid-id-123';
    });

    await expect(guard.executeOnce('qris:1', 5000, flakyWorker)).rejects.toThrow('network down');
    // Error was NOT cached, so retry executes again and succeeds
    await expect(guard.executeOnce('qris:1', 5000, flakyWorker)).resolves.toBe('paid-id-123');
    // Subsequent call within TTL replays cached result without invoking worker
    await expect(guard.executeOnce('qris:1', 5000, flakyWorker)).resolves.toBe('paid-id-123');
    expect(flakyWorker).toHaveBeenCalledTimes(2);
  });

  it('CsrfSecurityGuard maintains session token, rotates cleanly, builds headers, and validates origins', () => {
    const csrf = new CsrfSecurityGuard();
    const t1 = csrf.getToken();
    const t2 = csrf.getToken();
    expect(t1.length).toBeGreaterThanOrEqual(16);
    expect(t2).toBe(t1);

    const headers = csrf.buildProtectedHeaders({ idempotencyKey: 'idem_test_1' });
    expect(headers['X-Cozel-CSRF-Token']).toBe(t1);
    expect(headers['X-Requested-With']).toBe('CozelStudioWeb');
    expect(headers['X-Idempotency-Key']).toBe('idem_test_1');

    const rotated = csrf.rotateToken();
    expect(rotated).not.toBe(t1);
    expect(csrf.getToken()).toBe(rotated);

    expect(csrf.validateOrigin('https://cozel.pages.dev', null, ['https://cozel.pages.dev'])).toBe(true);
    expect(csrf.validateOrigin('https://evil.example', null, ['https://cozel.pages.dev'])).toBe(false);
    expect(csrf.validateOrigin('http://localhost:5173', null, [])).toBe(true);
  });

  it('BatchDataHelper chunks arrays cleanly and diffs newer remote records in O(N)', () => {
    expect(BatchDataHelper.chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);

    const local = [
      { id: '1', updatedAt: '2026-12-01T10:00:00.000Z', title: 'Local Newer' },
      { id: '2', updatedAt: '2026-12-01T08:00:00.000Z', title: 'Local Older' },
    ];
    const remote = [
      { id: '1', updated_at: '2026-12-01T09:00:00.000Z', title: 'Remote Stale' },
      { id: '2', updated_at: '2026-12-01T09:30:00.000Z', title: 'Remote Fresh' },
      { id: '3', updated_at: '2026-12-01T09:30:00.000Z', title: 'Remote New' },
    ];

    const { mergedMap, toPersist } = BatchDataHelper.selectNewerRemoteRecords(local, remote, {
      getId: (r) => r.id,
      getUpdatedAtMs: (r) => Date.parse(r.updated_at),
      toLocal: (r) => ({ id: r.id, updatedAt: r.updated_at, title: r.title }),
    });

    expect(mergedMap.get('1')?.title).toBe('Local Newer');
    expect(mergedMap.get('2')?.title).toBe('Remote Fresh');
    expect(mergedMap.get('3')?.title).toBe('Remote New');
    expect(toPersist.map((r) => r.id)).toEqual(['2', '3']);
  });
});
