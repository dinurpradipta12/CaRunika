/**
 * Serializes async read-modify-write tasks per entity key in strict FIFO order
 * so concurrent mutations to the same record never race or overwrite each other,
 * while tasks on distinct keys continue executing in parallel.
 */
export class KeyedTransactionQueue {
  private readonly chains = new Map<string, Promise<unknown>>();

  /**
   * Enqueues `task` under `key`. A rejected task does not poison subsequent tasks
   * enqueued under the same key. Note: calls are non-reentrant per key.
   */
  enqueue<T>(
    key: string,
    task: () => Promise<T>,
    options?: { timeoutMs?: number }
  ): Promise<T> {
    const prev = this.chains.get(key) ?? Promise.resolve();

    const runTask = async (): Promise<T> => {
      if (!options?.timeoutMs || options.timeoutMs <= 0) {
        return await task();
      }

      return await new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(new Error(`Transaction queue timeout (${options.timeoutMs}ms) for key "${key}".`));
        }, options.timeoutMs);

        task()
          .then((res) => {
            clearTimeout(timer);
            resolve(res);
          })
          .catch((err) => {
            clearTimeout(timer);
            reject(err);
          });
      });
    };

    const nextPromise = prev.catch(() => undefined).then(runTask);
    const tail = nextPromise.catch(() => undefined);
    this.chains.set(key, tail);

    void tail.finally(() => {
      if (this.chains.get(key) === tail) {
        this.chains.delete(key);
      }
    });

    return nextPromise;
  }

  /** Number of entity keys currently holding active or queued work. */
  pendingKeysCount(): number {
    return this.chains.size;
  }
}

/**
 * Limits concurrent execution across independent async workers so bulk sync or
 * background jobs do not saturate browser connection pools or remote APIs.
 */
export class BoundedConcurrencyQueue {
  private readonly maxConcurrency: number;
  private activeCount = 0;
  private readonly waiters: Array<() => void> = [];

  constructor(maxConcurrency: number) {
    this.maxConcurrency = Math.max(1, Math.floor(maxConcurrency));
  }

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.activeCount >= this.maxConcurrency) {
      await new Promise<void>((resolve) => {
        this.waiters.push(resolve);
      });
    }

    this.activeCount += 1;
    try {
      return await task();
    } finally {
      this.activeCount = Math.max(0, this.activeCount - 1);
      const next = this.waiters.shift();
      if (next) next();
    }
  }

  /** Processes an array with bounded concurrency while preserving item order. */
  static async mapBatch<T, R>(
    items: readonly T[],
    concurrency: number,
    worker: (item: T, index: number) => Promise<R>
  ): Promise<R[]> {
    const queue = new BoundedConcurrencyQueue(concurrency);
    return Promise.all(items.map((item, idx) => queue.run(() => worker(item, idx))));
  }
}

export const projectMutationQueue = new KeyedTransactionQueue();
export const cloudSyncQueue = new KeyedTransactionQueue();
export const quotaMutationQueue = new KeyedTransactionQueue();
export const chatSessionQueue = new KeyedTransactionQueue();
export const ideationMutationQueue = new KeyedTransactionQueue();
