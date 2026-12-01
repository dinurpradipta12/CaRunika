import type { PipelineStage } from '@/types/pipeline';
import type { ContentPhasingTimelinePlan, ScheduledContentItem } from '@/types/phasing';
import { createId } from '@/utils/id';

export interface PlannedContentItem {
  id: string;
  phasingItemId?: string;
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

export function listPlannedContentItems(brandId?: string | null): PlannedContentItem[] {
  const all = readAllItems();
  if (!brandId) return all;
  return all.filter((item) => !item.brandId || item.brandId === brandId);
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

  const buildNotes = (it: ScheduledContentItem) =>
    [
      `Pillar: ${it.pillarName}`,
      `Topik: ${it.genericName}`,
      `Funnel: ${it.funnel}`,
      it.cta ? `CTA: ${it.cta}` : '',
    ]
      .filter(Boolean)
      .join(' | ');

  for (const item of plan.items) {
    const key = `${brandId || 'default'}::${item.id}`;
    const existingIdx = byPhasingKey.get(key);
    if (existingIdx !== undefined) {
      const prev = existing[existingIdx];
      existing[existingIdx] = {
        ...prev,
        title: item.title,
        pillar: item.valueName || item.pillarName,
        genericTopic: item.genericName,
        funnel: item.funnel,
        format: item.platform || 'Carousel',
        scheduledDate: item.dateIso,
        notes: buildNotes(item),
        updatedAt: now,
      };
      updatedCount += 1;
    } else {
      existing.unshift({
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
        notes: buildNotes(item),
        createdAt: now,
        updatedAt: now,
      });
      addedCount += 1;
    }
  }

  writeAllItems(existing);
  return {
    addedCount,
    updatedCount,
    totalExported: plan.items.length,
  };
}

export function updatePlannedContentItem(
  id: string,
  patch: Partial<Pick<PlannedContentItem, 'title' | 'pillar' | 'format' | 'scheduledDate' | 'status' | 'previewUrl' | 'notes'>>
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
  return updated;
}

export function deletePlannedContentItem(id: string): void {
  const all = readAllItems().filter((item) => item.id !== id);
  writeAllItems(all);
}
