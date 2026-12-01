import { getSupabaseClient } from '@/services/supabase/client';
import type { ContentPhasingTimelinePlan } from '@/types/phasing';
import type { PipelineStage } from '@/types/pipeline';
import { createId } from '@/utils/id';

export interface PlannedContentItem {
  id: string;
  phasingItemId?: string;
  linkedProjectId?: string;
  brandId?: string | null;
  title: string;
  pillar: string;
  genericTopic?: string;
  funnel?: string;
  format: string;
  scheduledDate: string; // YYYY-MM-DD
  status: PipelineStage;
  previewUrl?: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface ContentPlanRow {
  id: string;
  sourceKind: 'project' | 'video' | 'plan';
  title: string;
  pillar: string;
  format: string;
  funnel?: string;
  scheduledDate: string;
  status: PipelineStage;
  previewUrl: string;
  notes: string;
  brandId?: string | null;
  updatedAt: string;
}

const STORAGE_KEY = 'cozel_content_plan_items_v1';
const PHASING_SNAPSHOT_KEY = 'cozel_content_plan_phasing_v1';

function readAllItems(): PlannedContentItem[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PlannedContentItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAllItems(items: PlannedContentItem[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

export function saveExportedPhasingPlan(
  plan: ContentPhasingTimelinePlan,
  brandId?: string | null
): void {
  try {
    const key = `${PHASING_SNAPSHOT_KEY}:${brandId || 'default'}`;
    window.localStorage.setItem(key, JSON.stringify(plan));
  } catch {
    // ignore storage quota errors
  }
}

export function loadExportedPhasingPlan(
  brandId?: string | null
): ContentPhasingTimelinePlan | null {
  try {
    const key = `${PHASING_SNAPSHOT_KEY}:${brandId || 'default'}`;
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ContentPhasingTimelinePlan;
    return parsed && Array.isArray(parsed.items) ? parsed : null;
  } catch {
    return null;
  }
}

async function upsertItemsToCloud(items: PlannedContentItem[]): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase || items.length === 0) return;
  try {
    const { data: userData } = await supabase.auth.getUser();
    const userId = userData.user?.id;
    if (!userId) return;

    const payload = items.map((item) => ({
      id: item.id,
      owner_id: userId,
      phasing_item_id: item.phasingItemId ?? null,
      brand_id: item.brandId ?? null,
      title: item.title,
      pillar: item.pillar,
      generic_topic: item.genericTopic ?? null,
      funnel: item.funnel ?? null,
      format: item.format,
      scheduled_date: item.scheduledDate || null,
      status: item.status,
      preview_url: item.previewUrl ?? null,
      notes: item.notes,
      updated_at: item.updatedAt,
    }));

    await supabase.from('content_plan_items').upsert(payload, { onConflict: 'id' });
  } catch {
    // non-fatal: localStorage remains source of truth when offline
  }
}

async function deleteItemFromCloud(id: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  try {
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user?.id) return;
    await supabase.from('content_plan_items').delete().eq('id', id);
  } catch {
    // ignore offline errors
  }
}

export async function syncPlannedContentItemsFromCloud(
  brandId?: string | null
): Promise<PlannedContentItem[]> {
  const localAll = readAllItems();
  const supabase = getSupabaseClient();
  if (!supabase) return listPlannedContentItems(brandId);

  try {
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user?.id) return listPlannedContentItems(brandId);

    const { data, error } = await supabase
      .from('content_plan_items')
      .select('*')
      .order('scheduled_date', { ascending: true });

    if (error || !Array.isArray(data)) {
      return listPlannedContentItems(brandId);
    }

    const mergedById = new Map<string, PlannedContentItem>();
    for (const item of localAll) {
      mergedById.set(item.id, item);
    }

    for (const row of data as Array<Record<string, unknown>>) {
      const id = String(row.id || '');
      if (!id) continue;
      const cloudUpdated = String(row.updated_at || new Date().toISOString());
      const existingLocal = mergedById.get(id);
      if (
        existingLocal &&
        new Date(existingLocal.updatedAt).getTime() > new Date(cloudUpdated).getTime()
      ) {
        continue;
      }
      mergedById.set(id, {
        id,
        phasingItemId: typeof row.phasing_item_id === 'string' ? row.phasing_item_id : undefined,
        linkedProjectId: existingLocal?.linkedProjectId,
        brandId: typeof row.brand_id === 'string' ? row.brand_id : null,
        title: String(row.title || ''),
        pillar: String(row.pillar || ''),
        genericTopic: typeof row.generic_topic === 'string' ? row.generic_topic : undefined,
        funnel: typeof row.funnel === 'string' ? row.funnel : undefined,
        format: String(row.format || 'Carousel'),
        scheduledDate: typeof row.scheduled_date === 'string' ? row.scheduled_date : '',
        status: (row.status as PipelineStage) || 'idea',
        previewUrl: typeof row.preview_url === 'string' ? row.preview_url : undefined,
        notes: typeof row.notes === 'string' ? row.notes : '',
        createdAt: String(row.created_at || cloudUpdated),
        updatedAt: cloudUpdated,
      });
    }

    const nextAll = Array.from(mergedById.values());
    writeAllItems(nextAll);
    return listPlannedContentItems(brandId);
  } catch {
    return listPlannedContentItems(brandId);
  }
}

export function listPlannedContentItems(brandId?: string | null): PlannedContentItem[] {
  const all = readAllItems();
  if (!brandId) return all;
  return all.filter((item) => !item.brandId || item.brandId === brandId);
}

export function getPlannedContentItemById(id: string): PlannedContentItem | null {
  return readAllItems().find((item) => item.id === id) || null;
}

export function exportPhasingPlanToContentPlan(
  plan: ContentPhasingTimelinePlan,
  brandId?: string | null
): { addedCount: number; updatedCount: number; totalExported: number } {
  const existing = readAllItems();
  const byPhasingKey = new Map<string, number>();

  existing.forEach((item, idx) => {
    if (item.phasingItemId) {
      byPhasingKey.set(`${item.brandId || 'default'}::${item.phasingItemId}`, idx);
    }
  });

  let addedCount = 0;
  let updatedCount = 0;
  const now = new Date().toISOString();
  const touched: PlannedContentItem[] = [];

  for (const item of plan.items) {
    const key = `${brandId || 'default'}::${item.id}`;
    const existingIdx = byPhasingKey.get(key);
    if (existingIdx !== undefined) {
      const prev = existing[existingIdx];
      const next: PlannedContentItem = {
        ...prev,
        title: item.title,
        pillar: item.valueName || item.pillarName,
        genericTopic: item.genericName,
        funnel: item.funnel,
        format: item.platform || 'Carousel',
        scheduledDate: item.dateIso,
        notes: prev.notes || '',
        updatedAt: now,
      };
      existing[existingIdx] = next;
      touched.push(next);
      updatedCount += 1;
    } else {
      const created: PlannedContentItem = {
        id: createId('cplan'),
        phasingItemId: item.id,
        brandId: brandId ?? null,
        title: item.title,
        pillar: item.valueName || item.pillarName,
        genericTopic: item.genericName,
        funnel: item.funnel,
        format: item.platform || 'Carousel',
        scheduledDate: item.dateIso,
        status: 'idea',
        notes: '',
        createdAt: now,
        updatedAt: now,
      };
      existing.unshift(created);
      touched.push(created);
      addedCount += 1;
    }
  }

  writeAllItems(existing);
  saveExportedPhasingPlan(plan, brandId);
  void upsertItemsToCloud(touched);

  return {
    addedCount,
    updatedCount,
    totalExported: plan.items.length,
  };
}

export function updatePlannedContentItem(
  id: string,
  patch: Partial<
    Pick<
      PlannedContentItem,
      'title' | 'pillar' | 'format' | 'scheduledDate' | 'status' | 'previewUrl' | 'notes' | 'linkedProjectId'
    >
  >
): PlannedContentItem | null {
  const all = readAllItems();
  const idx = all.findIndex((item) => item.id === id);
  if (idx === -1) return null;
  const updated: PlannedContentItem = {
    ...all[idx],
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  all[idx] = updated;
  writeAllItems(all);
  void upsertItemsToCloud([updated]);
  return updated;
}

export function deletePlannedContentItem(id: string): void {
  const all = readAllItems().filter((item) => item.id !== id);
  writeAllItems(all);
  void deleteItemFromCloud(id);
}
