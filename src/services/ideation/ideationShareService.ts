import {
  ensureAnonymousSession,
  getSupabaseClient,
  isSupabaseConfigured,
} from '@/services/supabase/client';
import type { ContentIdeationTree } from '@/types/ideation';
import { createId } from '@/utils/id';

export interface IdeationShareLinkRecord {
  id: string;
  planId: string;
  brandId?: string | null;
  brandName?: string;
  title: string;
  shareToken: string;
  treeSnapshot: ContentIdeationTree;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateIdeationShareResult {
  record: IdeationShareLinkRecord;
  shareUrl: string;
  cloudSynced: boolean;
  cloudError?: string;
}

const LOCAL_STORAGE_KEY = 'cozel_ideation_share_links_v1';

function generateShareToken(): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
  return `idea_${randomPart}`;
}

export function buildIdeationPreviewUrl(shareToken: string): string {
  if (typeof window === 'undefined') return `/ideation-preview/${shareToken}`;
  return `${window.location.origin}/ideation-preview/${shareToken}`;
}

function readLocalShares(): IdeationShareLinkRecord[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as IdeationShareLinkRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalShares(list: IdeationShareLinkRecord[]): void {
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore storage quota errors
  }
}

async function pushIdeationShareToCloud(
  record: IdeationShareLinkRecord
): Promise<{ synced: boolean; error?: string }> {
  if (!isSupabaseConfigured()) {
    return {
      synced: false,
      error: 'Supabase belum dikonfigurasi. Link hanya aktif di browser lokal ini.',
    };
  }
  try {
    const client = getSupabaseClient();
    const { user, error: authErr } = await ensureAnonymousSession();
    if (!client) {
      return { synced: false, error: 'Client Supabase tidak tersedia.' };
    }
    if (!user) {
      return {
        synced: false,
        error: authErr || 'Sesi Supabase belum aktif.',
      };
    }

    const { error } = await client.from('ideation_share_links').upsert(
      {
        id: record.id,
        owner_id: user.id,
        brand_id: record.brandId ?? null,
        brand_name: record.brandName ?? null,
        plan_id: record.planId,
        title: record.title,
        share_token: record.shareToken,
        tree_snapshot: record.treeSnapshot,
        is_active: record.isActive,
        created_at: record.createdAt,
        updated_at: record.updatedAt,
      },
      { onConflict: 'id' }
    );

    if (error) {
      const missingTable = /relation .*ideation_share_links.* does not exist|could not find the table/i.test(
        error.message
      );
      return {
        synced: false,
        error: missingTable
          ? 'Tabel ideation_share_links belum dimigrasi di Supabase (jalankan migrasi 023).'
          : `Gagal sync ke Supabase: ${error.message}`,
      };
    }

    return { synced: true };
  } catch (err) {
    return {
      synced: false,
      error: err instanceof Error ? err.message : 'Gagal terhubung ke cloud Supabase.',
    };
  }
}

export async function createOrRefreshIdeationShareLink(
  tree: ContentIdeationTree,
  options?: { brandId?: string | null; brandName?: string }
): Promise<CreateIdeationShareResult> {
  const existingList = readLocalShares();
  const existing = existingList.find((r) => r.planId === tree.planId);
  const nowIso = new Date().toISOString();

  const record: IdeationShareLinkRecord = {
    id: existing?.id || createId('ishare'),
    planId: tree.planId,
    brandId: options?.brandId ?? existing?.brandId ?? null,
    brandName: options?.brandName || existing?.brandName,
    title: tree.mainNiche || 'Content Ideation Board',
    shareToken: existing?.shareToken || generateShareToken(),
    treeSnapshot: tree,
    isActive: true,
    createdAt: existing?.createdAt || nowIso,
    updatedAt: nowIso,
  };

  const nextList = [record, ...existingList.filter((r) => r.id !== record.id)];
  writeLocalShares(nextList);

  const cloud = await pushIdeationShareToCloud(record);

  return {
    record,
    shareUrl: buildIdeationPreviewUrl(record.shareToken),
    cloudSynced: cloud.synced,
    cloudError: cloud.error,
  };
}

function mapRowToShareRecord(
  row: Record<string, unknown>,
  fallbackToken: string
): IdeationShareLinkRecord {
  return {
    id: String(row.id || ''),
    planId: String(row.plan_id || ''),
    brandId: typeof row.brand_id === 'string' ? row.brand_id : null,
    brandName: typeof row.brand_name === 'string' ? row.brand_name : undefined,
    title: String(row.title || 'Content Ideation Board'),
    shareToken: String(row.share_token || fallbackToken),
    treeSnapshot: row.tree_snapshot as ContentIdeationTree,
    isActive: Boolean(row.is_active),
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: String(row.updated_at || new Date().toISOString()),
  };
}

export async function getPublicIdeationShareByToken(
  shareToken: string
): Promise<IdeationShareLinkRecord | null> {
  const cleanToken = shareToken.trim();
  if (!cleanToken) return null;

  if (isSupabaseConfigured()) {
    try {
      const client = getSupabaseClient();
      if (client) {
        const rpcRes = await client.rpc('get_public_ideation_share', {
          p_share_token: cleanToken,
        });

        if (!rpcRes.error && rpcRes.data && typeof rpcRes.data === 'object') {
          const rpcRow = rpcRes.data as Record<string, unknown>;
          if (typeof rpcRow.share_token === 'string' && rpcRow.tree_snapshot) {
            return mapRowToShareRecord(rpcRow, cleanToken);
          }
        }

        const { data, error } = await client
          .from('ideation_share_links')
          .select('*')
          .eq('share_token', cleanToken)
          .eq('is_active', true)
          .maybeSingle();

        if (!error && data) {
          return mapRowToShareRecord(data as Record<string, unknown>, cleanToken);
        }

        if (error) {
          console.warn(
            '[IdeationShare] Gagal membaca link publik dari Supabase:',
            error.code || error.message
          );
        }
      }
    } catch (err) {
      console.warn('[IdeationShare] Exception saat membaca link publik:', err);
    }
  }

  const local = readLocalShares().find((r) => r.shareToken === cleanToken && r.isActive);
  return local || null;
}
