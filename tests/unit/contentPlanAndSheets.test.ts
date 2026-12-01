import { beforeEach, describe, expect, it } from 'vitest';
import {
  deletePlannedContentItem,
  exportPhasingPlanToContentPlan,
  getPlannedContentItemById,
  listPlannedContentItems,
  updatePlannedContentItem,
} from '@/services/pipeline/contentPlanService';
import type { ContentPhasingTimelinePlan } from '@/types/phasing';

describe('Content Plan Service', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('exports phasing & timeline items to Content Plan, leaves unscripted notes empty, and upserts on re-export', () => {
    const plan: ContentPhasingTimelinePlan = {
      id: 'plan-1',
      planId: 'plan-1',
      title: 'Desember Plan',
      mainNiche: 'SaaS Marketing',
      brandObjective: 'Leads',
      year: 2026,
      month: 12,
      monthLabel: 'Desember 2026',
      strategy: 'balanced-weekly',
      strategyLabel: 'Balanced Weekly',
      preferredDays: [0, 2, 4],
      selectedIdeaIds: ['idea-1'],
      weeks: [],
      valueProportions: [],
      recommendationNote: 'Seimbang',
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
      items: [
        {
          id: 'ph-item-1',
          ideaId: 'idea-1',
          title: '5 Kesalahan Funnel UMKM',
          valueId: 'val-1',
          valueName: 'Edukasi',
          valueColorIndex: 0,
          pillarId: 'pil-1',
          pillarName: 'Growth',
          genericId: 'gen-1',
          genericName: 'Funnel Audit',
          funnel: 'TOFU',
          dateIso: '2026-12-03',
          weekNumber: 1,
          dayOfWeek: 3,
          platform: 'Carousel',
          cta: 'Simpan post ini',
        },
      ],
    };

    const first = exportPhasingPlanToContentPlan(plan, 'brand-1');
    expect(first).toEqual({ addedCount: 1, updatedCount: 0, totalExported: 1 });
    const stored = listPlannedContentItems('brand-1');
    expect(stored).toHaveLength(1);
    expect(stored[0].scheduledDate).toBe('2026-12-03');
    expect(stored[0].status).toBe('idea');
    expect(stored[0].notes).toBe('');

    // Update date and re-export -> should update rather than duplicate
    plan.items[0].dateIso = '2026-12-05';
    const second = exportPhasingPlanToContentPlan(plan, 'brand-1');
    expect(second).toEqual({ addedCount: 0, updatedCount: 1, totalExported: 1 });
    expect(listPlannedContentItems('brand-1')).toHaveLength(1);
    expect(listPlannedContentItems('brand-1')[0].scheduledDate).toBe('2026-12-05');

    updatePlannedContentItem(stored[0].id, {
      status: 'drafting',
      notes: 'Slide 1: Hook',
      linkedProjectId: 'proj-99',
    });
    const fetched = getPlannedContentItemById(stored[0].id);
    expect(fetched?.status).toBe('drafting');
    expect(fetched?.notes).toBe('Slide 1: Hook');
    expect(fetched?.linkedProjectId).toBe('proj-99');

    deletePlannedContentItem(stored[0].id);
    expect(listPlannedContentItems('brand-1')).toHaveLength(0);
  });
});
