export interface RemoteMergeAdapter<TLocal, TRemote> {
  getId: (row: TRemote) => string;
  getUpdatedAtMs: (row: TRemote) => number;
  toLocal: (row: TRemote, existing: TLocal | undefined) => TLocal;
  shouldAccept?: (existing: TLocal | undefined, remoteMs: number, localMs: number) => boolean;
}

/**
 * Eliminates N+1 IndexedDB and Supabase lookup/write loops by providing O(1)
 * batch chunking and single-pass remote-to-local merge diffing.
 */
export class BatchDataHelper {
  /** Splits a collection into fixed-size chunks for batched network or DB operations. */
  static chunk<T>(items: readonly T[], chunkSize: number): T[][] {
    const size = Math.max(1, Math.floor(chunkSize));
    const chunks: T[][] = [];
    for (let i = 0; i < items.length; i += size) {
      chunks.push(items.slice(i, i + size));
    }
    return chunks;
  }

  /**
   * Indexes local records into a Map in O(N) once, diffs incoming remote rows
   * without per-row storage queries, and returns only records that need persistence.
   */
  static selectNewerRemoteRecords<
    TLocal extends { id: string; updatedAt: string },
    TRemote,
  >(
    localItems: readonly TLocal[],
    remoteRows: readonly TRemote[],
    adapter: RemoteMergeAdapter<TLocal, TRemote>
  ): { mergedMap: Map<string, TLocal>; toPersist: TLocal[] } {
    const mergedMap = new Map<string, TLocal>();
    for (const item of localItems) {
      mergedMap.set(item.id, item);
    }

    const persistMap = new Map<string, TLocal>();

    for (const row of remoteRows) {
      const id = adapter.getId(row);
      if (!id) continue;

      const existing = mergedMap.get(id);
      const remoteMs = adapter.getUpdatedAtMs(row);
      const localMs = existing ? new Date(existing.updatedAt || 0).getTime() : -1;

      const accept = adapter.shouldAccept
        ? adapter.shouldAccept(existing, remoteMs, localMs)
        : !existing || remoteMs >= localMs;

      if (!accept) continue;

      const nextRecord = adapter.toLocal(row, existing);
      mergedMap.set(id, nextRecord);
      persistMap.set(id, nextRecord);
    }

    return {
      mergedMap,
      toPersist: Array.from(persistMap.values()),
    };
  }
}
