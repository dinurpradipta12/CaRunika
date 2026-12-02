import { matchesActiveBrandScope } from '@/services/brands/brandVoiceService';
import { db } from '@/services/storage/db';
import { localPrefs } from '@/services/storage/localPrefs';
import { ensureAnonymousSession, getSupabaseClient, isSupabaseConfigured } from '@/services/supabase/client';
import type { SavedAnalyticsAuditRecord } from '@/types/analytics';
import { createId } from '@/utils/id';

function isOwnedByActiveUser(ownerId: string | undefined, activeOwnerId: string): boolean {
  if (!ownerId || !activeOwnerId) return false;
  return ownerId === activeOwnerId;
}

async function pushAuditToCloud(record: SavedAnalyticsAuditRecord, workspaceKey: string): Promise<void> {
  if (!isSupabaseConfigured()) return;
  try {
    const client = getSupabaseClient();
    const { user } = await ensureAnonymousSession();
    if (!client || !user) return;

    const baseRow = {
      id: record.id,
      owner_id: user.id,
      workspace_key: workspaceKey,
      kind: record.kind,
      title: record.title,
      platform: record.platform,
      overall_score: record.overallScore,
      payload: {
        brandId: record.brandId ?? null,
        postMetrics: record.postMetrics,
        diagnostic: record.diagnostic,
        accountSummary: record.accountSummary,
        prePublish: record.prePublish,
      },
      created_at: record.createdAt,
      updated_at: record.updatedAt,
    };

    const { error } = await client
      .from('content_analytics_audits')
      .upsert({ ...baseRow, brand_id: record.brandId ?? null }, { onConflict: 'id' });
    if (error && /brand_id/i.test(error.message)) {
      await client.from('content_analytics_audits').upsert(baseRow, { onConflict: 'id' });
    }
  } catch {
    // Cloud table optional until SQL migration 011 runs; local persistence still succeeds
  }
}

export async function listSavedAnalyticsAudits(
  brandId?: string | null
): Promise<SavedAnalyticsAuditRecord[]> {
  const activeOwnerId = localPrefs.ensureWorkspaceUserId(localPrefs.getDisplayName() || 'Creator');
  const localRows = await db.analyticsAudits.orderBy('updatedAt').reverse().toArray();
  const owned = localRows.filter((r) => isOwnedByActiveUser(r.ownerId, activeOwnerId));

  if (isSupabaseConfigured()) {
    try {
      const client = getSupabaseClient();
      const { user } = await ensureAnonymousSession();
      if (client && user) {
        const { data, error } = await client
          .from('content_analytics_audits')
          .select('*')
          .eq('owner_id', user.id)
          .order('updated_at', { ascending: false })
          .limit(40);

        if (!error && Array.isArray(data)) {
          const merged = new Map<string, SavedAnalyticsAuditRecord>();
          for (const row of owned) merged.set(row.id, row);
          const toPersist: SavedAnalyticsAuditRecord[] = [];

          for (const row of data) {
            const existing = merged.get(row.id);
            if (!existing || new Date(row.updated_at).getTime() >= new Date(existing.updatedAt).getTime()) {
              const p = (row.payload || {}) as Partial<SavedAnalyticsAuditRecord>;
              const rec: SavedAnalyticsAuditRecord = {
                id: row.id,
                ownerId: activeOwnerId,
                brandId:
                  typeof row.brand_id === 'string' && row.brand_id
                    ? row.brand_id
                    : p.brandId ?? null,
                kind: row.kind,
                title: row.title,
                platform: row.platform,
                overallScore: row.overall_score ?? 0,
                postMetrics: p.postMetrics,
                diagnostic: p.diagnostic,
                accountSummary: p.accountSummary,
                prePublish: p.prePublish,
                createdAt: row.created_at,
                updatedAt: row.updated_at,
                syncStatus: 'synced',
              };
              merged.set(rec.id, rec);
              toPersist.push(rec);
            }
          }
          if (toPersist.length > 0) {
            await db.analyticsAudits.bulkPut(toPersist);
          }
          const sorted = Array.from(merged.values()).sort(
            (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
          );
          return brandId !== undefined
            ? sorted.filter((item) => matchesActiveBrandScope(item.brandId, brandId))
            : sorted;
        }
      }
    } catch {
      // Fallback safely to local records
    }
  }

  return brandId !== undefined
    ? owned.filter((item) => matchesActiveBrandScope(item.brandId, brandId))
    : owned;
}

export async function saveAnalyticsAudit(
  draft: Omit<SavedAnalyticsAuditRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt' | 'syncStatus'>
): Promise<SavedAnalyticsAuditRecord> {
  const activeOwnerId = localPrefs.ensureWorkspaceUserId(localPrefs.getDisplayName() || 'Creator');
  const now = new Date().toISOString();
  const record: SavedAnalyticsAuditRecord = {
    ...draft,
    id: createId('audit'),
    ownerId: activeOwnerId,
    createdAt: now,
    updatedAt: now,
    syncStatus: isSupabaseConfigured() ? 'synced' : 'local-only',
  };

  await db.analyticsAudits.put(record);
  await pushAuditToCloud(record, activeOwnerId);
  return record;
}

export async function deleteAnalyticsAudit(id: string): Promise<void> {
  const activeOwnerId = localPrefs.ensureWorkspaceUserId(localPrefs.getDisplayName() || 'Creator');
  const existing = await db.analyticsAudits.get(id);
  if (existing && !isOwnedByActiveUser(existing.ownerId, activeOwnerId)) {
    return;
  }
  await db.analyticsAudits.delete(id);

  if (isSupabaseConfigured()) {
    try {
      const client = getSupabaseClient();
      const { user } = await ensureAnonymousSession();
      if (client && user) {
        await client
          .from('content_analytics_audits')
          .delete()
          .eq('id', id)
          .eq('owner_id', user.id);
      }
    } catch {
      // Ignore remote error
    }
  }
}
