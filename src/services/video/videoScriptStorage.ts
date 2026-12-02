import { matchesActiveBrandScope } from '@/services/brands/brandVoiceService';
import { db } from '@/services/storage/db';
import { localPrefs } from '@/services/storage/localPrefs';
import {
  ensureAnonymousSession,
  getSupabaseClient,
  isSupabaseConfigured,
} from '@/services/supabase/client';
import type { VideoScriptRecord } from '@/types/videoScript';
import { createId } from '@/utils/id';

function isOwnedByActiveUser(ownerId: string | undefined, activeOwnerId: string): boolean {
  if (!ownerId || !activeOwnerId) return false;
  return ownerId === activeOwnerId;
}

async function pushVideoScriptToCloud(record: VideoScriptRecord): Promise<void> {
  if (!isSupabaseConfigured()) return;
  try {
    const client = getSupabaseClient();
    const { user } = await ensureAnonymousSession();
    if (!client || !user) return;

    await client.from('video_scripts').upsert(
      {
        id: record.id,
        owner_id: user.id,
        brand_id: record.brandId || null,
        brand_name: record.brandName || null,
        source_project_id: record.sourceProjectId || null,
        title: record.title,
        topic: record.topic,
        platform: record.platform,
        duration_target: record.durationTarget,
        style: record.style,
        pipeline_stage: record.pipelineStage,
        scheduled_date: record.scheduledDate || null,
        payload: {
          objective: record.objective,
          targetAudience: record.targetAudience,
          hookVariations: record.hookVariations,
          scenes: record.scenes,
          caption: record.caption,
          hashtags: record.hashtags,
          brollChecklist: record.brollChecklist,
          estimatedWords: record.estimatedWords,
          estimatedDurationSec: record.estimatedDurationSec,
        },
        created_at: record.createdAt,
        updated_at: record.updatedAt,
      },
      { onConflict: 'id' }
    );
  } catch {
    // Cloud sync optional until migration 012 is applied
  }
}

export async function listVideoScripts(
  brandId?: string | null
): Promise<VideoScriptRecord[]> {
  const activeOwnerId = localPrefs.ensureWorkspaceUserId(localPrefs.getDisplayName() || 'Creator');
  const localRows = await db.videoScripts.orderBy('updatedAt').reverse().toArray();
  const owned = localRows.filter((r) => isOwnedByActiveUser(r.ownerId, activeOwnerId));

  if (isSupabaseConfigured()) {
    try {
      const client = getSupabaseClient();
      const { user } = await ensureAnonymousSession();
      if (client && user) {
        const { data, error } = await client
          .from('video_scripts')
          .select('*')
          .eq('owner_id', user.id)
          .order('updated_at', { ascending: false })
          .limit(50);

        if (!error && Array.isArray(data)) {
          const merged = new Map<string, VideoScriptRecord>();
          for (const item of owned) merged.set(item.id, item);

          const toPersist: VideoScriptRecord[] = [];
          for (const row of data) {
            const existing = merged.get(row.id);
            if (!existing || new Date(row.updated_at).getTime() >= new Date(existing.updatedAt).getTime()) {
              const p = (row.payload || {}) as Partial<VideoScriptRecord>;
              const rec: VideoScriptRecord = {
                id: row.id,
                ownerId: activeOwnerId,
                brandId: row.brand_id || undefined,
                brandName: row.brand_name || undefined,
                sourceProjectId: row.source_project_id || undefined,
                title: row.title,
                topic: row.topic || '',
                platform: row.platform,
                durationTarget: row.duration_target,
                style: row.style,
                objective: p.objective || '',
                targetAudience: p.targetAudience || '',
                hookVariations: Array.isArray(p.hookVariations) ? p.hookVariations : [],
                scenes: Array.isArray(p.scenes) ? p.scenes : [],
                caption: p.caption || '',
                hashtags: Array.isArray(p.hashtags) ? p.hashtags : [],
                brollChecklist: Array.isArray(p.brollChecklist) ? p.brollChecklist : [],
                estimatedWords: p.estimatedWords || 0,
                estimatedDurationSec: p.estimatedDurationSec || 0,
                pipelineStage: row.pipeline_stage || 'drafting',
                scheduledDate: row.scheduled_date || undefined,
                createdAt: row.created_at,
                updatedAt: row.updated_at,
                syncStatus: 'synced',
              };
              merged.set(rec.id, rec);
              toPersist.push(rec);
            }
          }
          if (toPersist.length > 0) {
            await db.videoScripts.bulkPut(toPersist);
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
      // Fall back to local Dexie rows
    }
  }

  return brandId !== undefined
    ? owned.filter((item) => matchesActiveBrandScope(item.brandId, brandId))
    : owned;
}

export async function saveVideoScript(
  input: Omit<VideoScriptRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt' | 'syncStatus'> & {
    id?: string;
    createdAt?: string;
  }
): Promise<VideoScriptRecord> {
  const activeOwnerId = localPrefs.ensureWorkspaceUserId(localPrefs.getDisplayName() || 'Creator');
  const now = new Date().toISOString();
  const id = input.id || createId('vscr');
  const existing = await db.videoScripts.get(id);

  const record: VideoScriptRecord = {
    ...input,
    id,
    ownerId: existing?.ownerId || activeOwnerId,
    createdAt: existing?.createdAt || input.createdAt || now,
    updatedAt: now,
    syncStatus: isSupabaseConfigured() ? 'synced' : 'local-only',
  };

  await db.videoScripts.put(record);
  await pushVideoScriptToCloud(record);
  return record;
}

export async function deleteVideoScript(id: string): Promise<void> {
  const activeOwnerId = localPrefs.ensureWorkspaceUserId(localPrefs.getDisplayName() || 'Creator');
  const existing = await db.videoScripts.get(id);
  if (existing && !isOwnedByActiveUser(existing.ownerId, activeOwnerId)) {
    return;
  }
  await db.videoScripts.delete(id);

  if (isSupabaseConfigured()) {
    try {
      const client = getSupabaseClient();
      const { user } = await ensureAnonymousSession();
      if (client && user) {
        await client.from('video_scripts').delete().eq('id', id).eq('owner_id', user.id);
      }
    } catch {
      // Ignore remote error
    }
  }
}
