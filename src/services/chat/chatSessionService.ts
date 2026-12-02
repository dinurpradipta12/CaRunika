import { chatSessionQueue } from '@/lib/infra';
import { matchesActiveBrandScope } from '@/services/brands/brandVoiceService';
import { db, type ChatSessionRecord } from '@/services/storage/db';
import { localPrefs } from '@/services/storage/localPrefs';
import { ensureAnonymousSession, getSupabaseClient, isSupabaseConfigured } from '@/services/supabase/client';
import { createId } from '@/utils/id';

/** Chat memory expires automatically after 24 hours. */
export const CHAT_SESSION_TTL_MS = 24 * 60 * 60 * 1000;

export function computeExpiryIso(fromMs = Date.now()): string {
  return new Date(fromMs + CHAT_SESSION_TTL_MS).toISOString();
}

export function isSessionExpired(expiresAt: string, nowMs = Date.now()): boolean {
  const ts = Date.parse(expiresAt);
  if (Number.isNaN(ts)) return true;
  return ts <= nowMs;
}

export function formatRemainingTtl(expiresAt: string, nowMs = Date.now()): string {
  const diffMs = Math.max(0, Date.parse(expiresAt) - nowMs);
  const totalMinutes = Math.floor(diffMs / 60000);
  if (totalMinutes <= 1) return 'Kurang dari 1m';
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours <= 0) return `${minutes}m tersisa`;
  return `${hours}j ${minutes}m tersisa`;
}

export function deriveChatSessionTitle(
  messages: ChatSessionRecord['messages'],
  previewData: ChatSessionRecord['previewData']
): string {
  if (previewData?.project?.title?.trim()) {
    return previewData.project.title.trim().slice(0, 64);
  }
  const firstUserMsg = messages.find((m) => m.role === 'user' && m.text?.trim());
  if (firstUserMsg?.text) {
    const clean = firstUserMsg.text.trim().replace(/\s+/g, ' ');
    return clean.length > 56 ? `${clean.slice(0, 55)}…` : clean;
  }
  return 'Sesi Cozel Baru';
}

function belongsToActiveUser(ownerId: string | undefined, activeOwnerId: string): boolean {
  if (!activeOwnerId) return !ownerId;
  return !ownerId || ownerId === activeOwnerId;
}

/** Delete locally and cloud-expired (>24h) chat sessions scoped to the active user. */
export async function pruneExpiredChatSessions(nowMs = Date.now()): Promise<number> {
  const activeOwnerId = localPrefs.getWorkspaceUserId();
  const nowIso = new Date(nowMs).toISOString();
  const allLocal = await db.chatSessions.toArray();
  const expiredIds = allLocal
    .filter((s) => belongsToActiveUser(s.ownerId, activeOwnerId) && isSessionExpired(s.expiresAt, nowMs))
    .map((s) => s.id);
  if (expiredIds.length > 0) {
    await db.chatSessions.bulkDelete(expiredIds);
  }

  if (isSupabaseConfigured()) {
    try {
      const client = getSupabaseClient();
      const { user } = await ensureAnonymousSession();
      if (client && user) {
        await client
          .from('chat_sessions')
          .delete()
          .eq('owner_id', user.id)
          .lte('expires_at', nowIso);
      }
    } catch {
      // Ignore network/table-not-yet-migrated failures during prune
    }
  }

  return expiredIds.length;
}

export function isOwnershipConflictError(
  error: { code?: string; message?: string; status?: number } | null | undefined
): boolean {
  if (!error) return false;
  if (error.code === '42501' || error.status === 403) return true;
  return /row-level security|cross-user|permission|forbidden|403/i.test(
    String(error.message || '')
  );
}

export async function rekeyLocalChatSession(
  record: ChatSessionRecord
): Promise<ChatSessionRecord> {
  const nextId = createId('chat');
  const nextRecord: ChatSessionRecord = {
    ...record,
    id: nextId,
    syncStatus: 'pending',
  };
  await db.chatSessions.put(nextRecord);
  await db.chatSessions.delete(record.id);
  return nextRecord;
}

async function upsertChatRowWithBrandFallback(
  client: NonNullable<ReturnType<typeof getSupabaseClient>>,
  baseRow: Record<string, unknown>,
  brandId: string | null
) {
  let res = await client
    .from('chat_sessions')
    .upsert({ ...baseRow, brand_id: brandId }, { onConflict: 'id' });

  if (res.error && /brand_id/i.test(res.error.message)) {
    res = await client.from('chat_sessions').upsert(baseRow, { onConflict: 'id' });
  }
  return res;
}

async function pushChatSessionToSupabase(record: ChatSessionRecord): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  try {
    const client = getSupabaseClient();
    const { user } = await ensureAnonymousSession();
    if (!client || !user) return false;

    const workspaceKey = record.ownerId || localPrefs.ensureWorkspaceUserId();
    const buildRow = (id: string) => ({
      id,
      owner_id: user.id,
      workspace_key: workspaceKey,
      title: record.title,
      messages: record.messages,
      local_draft: {
        ...record.localDraft,
        ...(record.ideationTree ? { __ideationTree: record.ideationTree } : {}),
        __brandId: record.brandId ?? null,
      },
      preview_data: record.previewData,
      selected_template_id: record.selectedTemplateId,
      aspect_ratio: record.aspectRatio,
      created_at: record.createdAt,
      updated_at: record.updatedAt,
      expires_at: record.expiresAt,
    });

    const firstAttempt = await upsertChatRowWithBrandFallback(
      client,
      buildRow(record.id),
      record.brandId ?? null
    );

    if (!firstAttempt.error) {
      await db.chatSessions.update(record.id, { syncStatus: 'synced' });
      return true;
    }

    // If an old local session ID collides with another owner's row in Supabase (403 / 42501),
    // re-key locally with a fresh chat_* ID and retry once so sync heals permanently.
    if (isOwnershipConflictError(firstAttempt.error as { code?: string; message?: string; status?: number })) {
      const rekeyed = await rekeyLocalChatSession(record);

      const retryAttempt = await upsertChatRowWithBrandFallback(
        client,
        buildRow(rekeyed.id),
        rekeyed.brandId ?? null
      );

      if (!retryAttempt.error) {
        await db.chatSessions.update(rekeyed.id, { syncStatus: 'synced' });
        return true;
      }

      if (isOwnershipConflictError(retryAttempt.error as { code?: string; message?: string; status?: number })) {
        await db.chatSessions.update(rekeyed.id, { syncStatus: 'local-only' });
      }
    }
  } catch {
    // Gracefully stay local-only until cloud migration runs
  }
  return false;
}

export async function saveChatSession(
  input: Omit<ChatSessionRecord, 'ownerId' | 'updatedAt' | 'expiresAt' | 'syncStatus'> & {
    ownerId?: string;
    updatedAt?: string;
    expiresAt?: string;
  }
): Promise<ChatSessionRecord> {
  return chatSessionQueue.enqueue(`chat:${input.id}`, async () => {
    const activeOwnerId = input.ownerId || localPrefs.ensureWorkspaceUserId();
    const nowMs = Date.now();
    const nowIso = input.updatedAt || new Date(nowMs).toISOString();
    const expiresAt = input.expiresAt || computeExpiryIso(nowMs);

    const sanitizedMessages = input.messages.filter(
      (m) => !(m.role === 'assistant' && m.kind === 'chat' && !m.text?.trim() && !m.payload)
    );

    const record: ChatSessionRecord = {
      ...input,
      ownerId: activeOwnerId,
      title: input.title || deriveChatSessionTitle(sanitizedMessages, input.previewData),
      messages: sanitizedMessages,
      updatedAt: nowIso,
      expiresAt,
      syncStatus: isSupabaseConfigured() ? 'pending' : 'local-only',
    };

    await db.chatSessions.put(record);
    void pushChatSessionToSupabase(record);
    return record;
  });
}

export async function loadActiveChatSessions(
  brandId?: string | null
): Promise<ChatSessionRecord[]> {
  const activeOwnerId = localPrefs.getWorkspaceUserId();
  await pruneExpiredChatSessions();
  const localActive = await db.chatSessions.toArray();
  const mergedMap = new Map<string, ChatSessionRecord>();
  const toPersist: ChatSessionRecord[] = [];

  for (const s of localActive) {
    if (!belongsToActiveUser(s.ownerId, activeOwnerId)) continue;
    if (!isSessionExpired(s.expiresAt)) {
      const normalized = s.ownerId || !activeOwnerId ? s : { ...s, ownerId: activeOwnerId };
      if (!s.ownerId && activeOwnerId) {
        toPersist.push(normalized);
      }
      mergedMap.set(normalized.id, normalized);
    }
  }

  if (isSupabaseConfigured()) {
    try {
      const client = getSupabaseClient();
      const { user } = await ensureAnonymousSession();
      if (client && user) {
        const nowIso = new Date().toISOString();
        const { data, error } = await client
          .from('chat_sessions')
          .select('*')
          .eq('owner_id', user.id)
          .gt('expires_at', nowIso)
          .order('updated_at', { ascending: false })
          .limit(30);

        if (!error && Array.isArray(data)) {
          for (const row of data) {
            const rawDraft =
              row.local_draft && typeof row.local_draft === 'object'
                ? { ...(row.local_draft as Record<string, unknown>) }
                : {};
            const restoredTree =
              (rawDraft.__ideationTree as ChatSessionRecord['ideationTree']) || null;
            const embeddedBrandId =
              typeof rawDraft.__brandId === 'string' ? rawDraft.__brandId : null;
            delete rawDraft.__ideationTree;
            delete rawDraft.__brandId;

            const cloudRec: ChatSessionRecord = {
              id: String(row.id),
              ownerId:
                typeof row.workspace_key === 'string' && row.workspace_key
                  ? row.workspace_key
                  : activeOwnerId,
              brandId:
                typeof row.brand_id === 'string' && row.brand_id
                  ? row.brand_id
                  : embeddedBrandId,
              title: String(row.title || 'Sesi Cozel'),
              messages: Array.isArray(row.messages) ? row.messages : [],
              localDraft: rawDraft as ChatSessionRecord['localDraft'],
              previewData: (row.preview_data as ChatSessionRecord['previewData']) || null,
              ideationTree: restoredTree,
              selectedTemplateId: String(row.selected_template_id || 'tpl-monochrome-ink'),
              aspectRatio: (row.aspect_ratio as ChatSessionRecord['aspectRatio']) || '4:5',
              createdAt: String(row.created_at || row.updated_at || nowIso),
              updatedAt: String(row.updated_at || nowIso),
              expiresAt: String(row.expires_at),
              syncStatus: 'synced',
            };
            if (!belongsToActiveUser(cloudRec.ownerId, activeOwnerId)) continue;
            const existing = mergedMap.get(cloudRec.id);
            if (!existing || Date.parse(cloudRec.updatedAt) > Date.parse(existing.updatedAt)) {
              mergedMap.set(cloudRec.id, cloudRec);
              toPersist.push(cloudRec);
            }
          }
        }
      }
    } catch {
      // Fall back to local IndexedDB sessions smoothly
    }
  }

  if (toPersist.length > 0) {
    await db.chatSessions.bulkPut(toPersist);
  }

  const allOwned = [...mergedMap.values()].sort(
    (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
  );
  if (brandId !== undefined) {
    return allOwned.filter((s) => matchesActiveBrandScope(s.brandId, brandId));
  }
  return allOwned;
}

export async function deleteChatSession(sessionId: string): Promise<void> {
  const activeOwnerId = localPrefs.getWorkspaceUserId();
  const existing = await db.chatSessions.get(sessionId);
  if (existing && !belongsToActiveUser(existing.ownerId, activeOwnerId)) {
    return;
  }

  await db.chatSessions.delete(sessionId);
  if (isSupabaseConfigured()) {
    try {
      const client = getSupabaseClient();
      const { user } = await ensureAnonymousSession();
      if (client && user) {
        await client
          .from('chat_sessions')
          .delete()
          .eq('id', sessionId)
          .eq('owner_id', user.id);
      }
    } catch {
      // Ignore network issues
    }
  }
}

export async function syncPendingChatSessionsToCloud(): Promise<number> {
  if (!isSupabaseConfigured()) return 0;
  const activeOwnerId = localPrefs.getWorkspaceUserId();
  await pruneExpiredChatSessions();
  const pending = await db.chatSessions.where('syncStatus').equals('pending').toArray();
  let count = 0;
  for (const s of pending) {
    if (!belongsToActiveUser(s.ownerId, activeOwnerId)) continue;
    if (await pushChatSessionToSupabase(s)) {
      count += 1;
    }
  }
  return count;
}
