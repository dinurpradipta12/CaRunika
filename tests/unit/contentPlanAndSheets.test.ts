import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildGoogleSheetsCopyUrl,
  DEFAULT_MASTER_SHEETS_TEMPLATE_URL,
  detectTargetSheetTab,
  extractSpreadsheetId,
  INSTAGRAM_HEADERS,
  serializeContentPlanRowValuesForTab,
  SHEET_TABS,
  TEXT_PLATFORM_HEADERS,
} from '@/services/integrations/googleSheetsSyncService';
import {
  deletePlannedContentItem,
  exportPhasingPlanToContentPlan,
  listPlannedContentItems,
  updatePlannedContentItem,
} from '@/services/pipeline/contentPlanService';
import type { ContentPhasingTimelinePlan } from '@/types/phasing';

describe('Content Plan & Google Sheets Sync', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('exports phasing & timeline items to Content Plan and upserts on re-export', () => {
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
      selectedIdeaIds: ['idea-1', 'idea-2'],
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

    // Update date and re-export -> should update rather than duplicate
    plan.items[0].dateIso = '2026-12-05';
    const second = exportPhasingPlanToContentPlan(plan, 'brand-1');
    expect(second).toEqual({ addedCount: 0, updatedCount: 1, totalExported: 1 });
    expect(listPlannedContentItems('brand-1')).toHaveLength(1);
    expect(listPlannedContentItems('brand-1')[0].scheduledDate).toBe('2026-12-05');

    updatePlannedContentItem(stored[0].id, { status: 'scheduled' });
    expect(listPlannedContentItems('brand-1')[0].status).toBe('scheduled');

    deletePlannedContentItem(stored[0].id);
    expect(listPlannedContentItems('brand-1')).toHaveLength(0);
  });

  it('auto-routes Instagram, Threads, and LinkedIn rows to their matching tabs and distinct B:H vs B:G columns', () => {
    expect(extractSpreadsheetId(DEFAULT_MASTER_SHEETS_TEMPLATE_URL)).toBe(
      '1n2ja3xmGBbHe1Nav2bvXUflqItPLn5IckRzAVqfPk-o'
    );
    expect(buildGoogleSheetsCopyUrl(DEFAULT_MASTER_SHEETS_TEMPLATE_URL)).toBe(
      'https://docs.google.com/spreadsheets/d/1n2ja3xmGBbHe1Nav2bvXUflqItPLn5IckRzAVqfPk-o/copy'
    );
    expect(extractSpreadsheetId('invalid')).toBe('');

    expect(detectTargetSheetTab({ format: 'Carousel' })).toBe(SHEET_TABS.instagram);
    expect(detectTargetSheetTab({ format: 'Reels' })).toBe(SHEET_TABS.instagram);
    expect(detectTargetSheetTab({ format: 'Threads' })).toBe(SHEET_TABS.threads);
    expect(detectTargetSheetTab({ format: 'LinkedIn' })).toBe(SHEET_TABS.linkedin);

    const igValues = serializeContentPlanRowValuesForTab(
      {
        id: 'proj-1',
        sourceKind: 'project',
        title: 'Audit Bocil FYP',
        pillar: 'Growth',
        format: 'Carousel',
        scheduledDate: '2026-12-10',
        status: 'client_review',
        previewUrl: 'https://cozel.app/review/abc123',
        notes: 'Hook: Cek insight sekarang',
        updatedAt: '2026-12-01T00:00:00Z',
      },
      SHEET_TABS.instagram
    );
    expect(igValues).toHaveLength(INSTAGRAM_HEADERS.length); // 7 cols (B..H)
    expect(igValues).toEqual([
      '2026-12-10',
      'Growth',
      'Audit Bocil FYP',
      'Carousel',
      'https://cozel.app/review/abc123',
      'Hook: Cek insight sekarang',
      'Review Klien',
    ]);

    const threadsValues = serializeContentPlanRowValuesForTab(
      {
        id: 'proj-2',
        sourceKind: 'project',
        title: 'Thread Strategi 2027',
        pillar: 'Strategy',
        format: 'Threads',
        scheduledDate: '2026-12-11',
        status: 'scheduled',
        previewUrl: 'https://cozel.app/review/th99',
        notes: 'Hook thread',
        updatedAt: '2026-12-01T00:00:00Z',
      },
      SHEET_TABS.threads
    );
    expect(threadsValues).toHaveLength(TEXT_PLATFORM_HEADERS.length); // 6 cols (B..G)
    expect(threadsValues).toEqual([
      '2026-12-11',
      'Strategy',
      'Thread Strategi 2027',
      'Threads',
      'https://cozel.app/review/th99',
      'Terjadwal',
    ]);
  });
});
