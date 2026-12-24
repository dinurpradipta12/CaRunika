import { ideationMutationQueue } from '@/lib/infra';
import { computeIdeationAudit } from '@/services/ai/ideationEngine';
import { matchesActiveBrandScope } from '@/services/brands/brandVoiceService';
import { db, type SavedIdeationRecord, type StoredChatMessage } from '@/services/storage/db';
import { buildWorkspaceUserId, localPrefs } from '@/services/storage/localPrefs';
import { ensureAnonymousSession, getSupabaseClient, isSupabaseConfigured } from '@/services/supabase/client';
import type { ContentIdeationTree, IdeationSpecificIdea } from '@/types/ideation';
import type { ContentPhasingTimelinePlan } from '@/types/phasing';
import { createId } from '@/utils/id';

function countScriptedRecursive(ideas: IdeationSpecificIdea[]): number {
  return ideas.reduce((sum, idea) => {
    const selfCount = idea.status === 'scripted' ? 1 : 0;
    const subCount = idea.subIdeas ? countScriptedRecursive(idea.subIdeas) : 0;
    return sum + selfCount + subCount;
  }, 0);
}

export function countScriptedIdeas(tree: ContentIdeationTree): number {
  let count = 0;
  for (const val of tree.values) {
    for (const pil of val.pillars) {
      for (const gen of pil.generics) {
        count += countScriptedRecursive(gen.specificIdeas);
      }
    }
  }
  return count;
}

function resolveActiveOwnerId(): string {
  const existing = localPrefs.getWorkspaceUserId();
  if (existing) return existing;
  const generated = buildWorkspaceUserId(localPrefs.getDisplayName() || 'creator');
  localPrefs.setWorkspaceUserId(generated);
  return generated;
}

/** Strict ownership check — cross-user access is always denied locally. */
function isOwnedByActiveUser(ownerId: string | undefined, activeOwnerId: string): boolean {
  if (!ownerId || !activeOwnerId) return false;
  return ownerId === activeOwnerId;
}

function isAccessibleLocalOwner(ownerId: string | undefined, activeOwnerId: string): boolean {
  if (isOwnedByActiveUser(ownerId, activeOwnerId)) return true;
  return ownerId === 'usr_anonymous_local';
}

interface StoredTreePayload extends ContentIdeationTree {
  __phasingPlan?: ContentPhasingTimelinePlan | null;
  __brandId?: string | null;
}

interface CloudIdeationBoardRow {
  id: string;
  owner_id: string;
  workspace_key: string | null;
  brand_id?: string | null;
  title: string;
  main_niche: string;
  brand_objective: string;
  status: 'active' | 'archived';
  total_ideas: number;
  scripted_ideas: number;
  tree_data: StoredTreePayload;
  chat_session_id: string | null;
  chat_messages: StoredChatMessage[] | null;
  created_at: string;
  updated_at: string;
}

function unwrapTreePayload(raw: StoredTreePayload): {
  tree: ContentIdeationTree;
  phasingPlan: ContentPhasingTimelinePlan | null;
  brandId: string | null;
} {
  const { __phasingPlan, __brandId, ...pureTree } = raw;
  return {
    tree: pureTree,
    phasingPlan: __phasingPlan ?? null,
    brandId: typeof __brandId === 'string' && __brandId.trim() ? __brandId.trim() : null,
  };
}

async function pushIdeationToCloud(record: SavedIdeationRecord, workspaceKey: string): Promise<void> {
  if (!isSupabaseConfigured()) return;
  try {
    const client = getSupabaseClient();
    const { user } = await ensureAnonymousSession();
    if (!client || !user) return;

    const payloadTree: StoredTreePayload = {
      ...record.tree,
      __phasingPlan: record.phasingPlan ?? null,
      __brandId: record.brandId ?? null,
    };

    const baseRow = {
      id: record.id,
      owner_id: user.id,
      workspace_key: workspaceKey,
      title: record.title,
      main_niche: record.mainNiche,
      brand_objective: record.brandObjective,
      status: record.status,
      total_ideas: record.totalIdeas,
      scripted_ideas: record.scriptedIdeas,
      tree_data: payloadTree,
      chat_session_id: record.chatSessionId || null,
      chat_messages: record.chatMessages,
      created_at: record.createdAt,
      updated_at: record.updatedAt,
    };

    const { error } = await client
      .from('ideation_boards')
      .upsert({ ...baseRow, brand_id: record.brandId ?? null }, { onConflict: 'id' });
    if (error && /brand_id/i.test(error.message)) {
      await client.from('ideation_boards').upsert(baseRow, { onConflict: 'id' });
    }
  } catch {
    // Non-fatal offline fallback
  }
}

export async function loadSavedIdeations(
  brandId?: string | null
): Promise<SavedIdeationRecord[]> {
  const activeOwnerId = resolveActiveOwnerId();

  const allLocal = await db.ideationBoards.toArray();
  const localOwnedRaw = allLocal.filter((row) => isAccessibleLocalOwner(row.ownerId, activeOwnerId));
  const adoptedLocal: SavedIdeationRecord[] = [];
  const localOwned = localOwnedRaw.map((row) => {
    if (row.ownerId === 'usr_anonymous_local') {
      const adopted: SavedIdeationRecord = { ...row, ownerId: activeOwnerId };
      adoptedLocal.push(adopted);
      return adopted;
    }
    return row;
  });
  if (adoptedLocal.length > 0) {
    await db.ideationBoards.bulkPut(adoptedLocal);
  }
  const merged = new Map<string, SavedIdeationRecord>(localOwned.map((r) => [r.id, r]));

  if (isSupabaseConfigured()) {
    try {
      const client = getSupabaseClient();
      const { user } = await ensureAnonymousSession();
      if (client && user) {
        const { data } = await client
          .from('ideation_boards')
          .select('*')
          .eq('owner_id', user.id)
          .order('updated_at', { ascending: false })
          .limit(100);

        const cloudIds = new Set<string>();
        if (Array.isArray(data)) {
          const toPersist: SavedIdeationRecord[] = [];
          for (const row of data as CloudIdeationBoardRow[]) {
            if (!row.tree_data) continue;
            cloudIds.add(row.id);
            const localExisting = merged.get(row.id);
            if (!localExisting || Date.parse(row.updated_at) > Date.parse(localExisting.updatedAt)) {
              const { tree, phasingPlan, brandId: embeddedBrandId } = unwrapTreePayload(row.tree_data);
              const cloudRecord: SavedIdeationRecord = {
                id: row.id,
                ownerId: activeOwnerId,
                brandId: row.brand_id || embeddedBrandId,
                title: row.title,
                mainNiche: row.main_niche,
                brandObjective: row.brand_objective,
                status: row.status === 'archived' ? 'archived' : 'active',
                totalIdeas: row.total_ideas,
                scriptedIdeas: row.scripted_ideas,
                tree,
                phasingPlan,
                chatSessionId: row.chat_session_id || undefined,
                chatMessages: Array.isArray(row.chat_messages) ? row.chat_messages : [],
                createdAt: row.created_at,
                updatedAt: row.updated_at,
                syncStatus: 'synced',
              };
              merged.set(cloudRecord.id, cloudRecord);
              toPersist.push(cloudRecord);
            }
          }
          if (toPersist.length > 0) {
            await db.ideationBoards.bulkPut(toPersist);
          }
          // Non-blocking backup for local records not yet present in cloud
          for (const localRow of localOwned) {
            if (!cloudIds.has(localRow.id)) {
              void pushIdeationToCloud(localRow, activeOwnerId);
            }
          }
        }
      }
    } catch {
      // Offline / local fallback
    }
  }

  const list = Array.from(merged.values()).sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  if (brandId !== undefined) {
    return list.filter((item) => matchesActiveBrandScope(item.brandId, brandId));
  }
  return list;
}

export async function getSavedIdeationById(id: string): Promise<SavedIdeationRecord | null> {
  const activeOwnerId = resolveActiveOwnerId();
  if (!id) return null;

  const localRow = await db.ideationBoards.get(id);
  if (localRow && isAccessibleLocalOwner(localRow.ownerId, activeOwnerId)) {
    return localRow;
  }

  if (isSupabaseConfigured()) {
    try {
      const client = getSupabaseClient();
      const { user } = await ensureAnonymousSession();
      if (client && user) {
        const { data } = await client
          .from('ideation_boards')
          .select('*')
          .eq('id', id)
          .eq('owner_id', user.id)
          .maybeSingle();

        const row = data as CloudIdeationBoardRow | null;
        if (row?.tree_data) {
          const { tree, phasingPlan, brandId: embeddedBrandId } = unwrapTreePayload(row.tree_data);
          const restored: SavedIdeationRecord = {
            id: row.id,
            ownerId: activeOwnerId,
            brandId: row.brand_id || embeddedBrandId,
            title: row.title,
            mainNiche: row.main_niche,
            brandObjective: row.brand_objective,
            status: row.status === 'archived' ? 'archived' : 'active',
            totalIdeas: row.total_ideas,
            scriptedIdeas: row.scripted_ideas,
            tree,
            phasingPlan,
            chatSessionId: row.chat_session_id || undefined,
            chatMessages: Array.isArray(row.chat_messages) ? row.chat_messages : [],
            createdAt: row.created_at,
            updatedAt: row.updated_at,
            syncStatus: 'synced',
          };
          await db.ideationBoards.put(restored);
          return restored;
        }
      }
    } catch {
      // ignore
    }
  }

  return null;
}

export async function saveIdeationBoard(input: {
  id?: string;
  brandId?: string | null;
  title?: string;
  tree: ContentIdeationTree;
  phasingPlan?: ContentPhasingTimelinePlan | null;
  chatSessionId?: string;
  chatMessages?: StoredChatMessage[];
  status?: 'active' | 'archived';
}): Promise<SavedIdeationRecord> {
  const activeOwnerId = resolveActiveOwnerId();
  const boardId = input.id || createId('idea');

  return ideationMutationQueue.enqueue(`ideation:${boardId}`, async () => {
    const existing = input.id ? await db.ideationBoards.get(input.id) : undefined;
    if (existing && !isAccessibleLocalOwner(existing.ownerId, activeOwnerId)) {
      throw new Error('Cross-user modification denied');
    }

    const nowIso = new Date().toISOString();
    const audit = computeIdeationAudit(input.tree);
    const scriptedIdeas = countScriptedIdeas(input.tree);

    const record: SavedIdeationRecord = {
      id: existing ? existing.id : boardId,
      ownerId: activeOwnerId,
      brandId: input.brandId !== undefined ? input.brandId : existing?.brandId ?? null,
      title:
        (input.title || input.tree.mainNiche || existing?.title || 'Peta Content Ideation').trim(),
      mainNiche: input.tree.mainNiche,
      brandObjective: input.tree.brandObjective,
      status: input.status || existing?.status || 'active',
      totalIdeas: audit.specificsCount,
      scriptedIdeas,
      tree: input.tree,
      phasingPlan: input.phasingPlan !== undefined ? input.phasingPlan : existing?.phasingPlan ?? null,
      chatSessionId: input.chatSessionId || existing?.chatSessionId,
      chatMessages: input.chatMessages ?? existing?.chatMessages ?? [],
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
      syncStatus: isSupabaseConfigured() ? 'synced' : 'local-only',
    };

    await db.ideationBoards.put(record);
    await pushIdeationToCloud(record, activeOwnerId);
    return record;
  });
}

export async function archiveIdeationBoard(id: string): Promise<void> {
  const existing = await getSavedIdeationById(id);
  if (!existing) return;
  await saveIdeationBoard({
    id: existing.id,
    title: existing.title,
    tree: existing.tree,
    chatSessionId: existing.chatSessionId,
    chatMessages: existing.chatMessages,
    status: 'archived',
  });
}

export async function restoreIdeationBoard(id: string): Promise<void> {
  const existing = await getSavedIdeationById(id);
  if (!existing) return;
  await saveIdeationBoard({
    id: existing.id,
    title: existing.title,
    tree: existing.tree,
    chatSessionId: existing.chatSessionId,
    chatMessages: existing.chatMessages,
    status: 'active',
  });
}

export async function duplicateIdeationBoard(id: string): Promise<SavedIdeationRecord | null> {
  const existing = await getSavedIdeationById(id);
  if (!existing) return null;
  const clonedTree: ContentIdeationTree = structuredClone(existing.tree);
  return saveIdeationBoard({
    title: `${existing.title} (Salinan)`,
    tree: clonedTree,
    chatMessages: existing.chatMessages,
    status: 'active',
  });
}

export async function deleteIdeationBoard(id: string): Promise<void> {
  const activeOwnerId = resolveActiveOwnerId();
  if (!id) return;

  const existing = await db.ideationBoards.get(id);
  if (!existing || !isAccessibleLocalOwner(existing.ownerId, activeOwnerId)) {
    return;
  }

  await db.ideationBoards.delete(id);

  if (isSupabaseConfigured()) {
    try {
      const client = getSupabaseClient();
      const { user } = await ensureAnonymousSession();
      if (client && user) {
        await client
          .from('ideation_boards')
          .delete()
          .eq('id', id)
          .eq('owner_id', user.id);
      }
    } catch {
      // Offline non-fatal
    }
  }
}
