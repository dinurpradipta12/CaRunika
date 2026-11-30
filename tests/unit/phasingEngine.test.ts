import { describe, expect, it } from 'vitest';
import { exportPhasingTimelineToPdf } from '@/services/export/phasingPdfExporter';
import { generateLocalIdeationTree } from '@/services/ai/ideationEngine';
import {
  buildMonthCalendarWeeks,
  generatePhasingTimelinePlan,
  moveScheduledItemToDate,
  removeScheduledItem,
} from '@/services/ideation/phasingEngine';

describe('phasingEngine & PDF export', () => {
  const sampleTree = generateLocalIdeationTree({
    mainNiche: 'Agency Digital Marketing',
    products: ['Audit Akun', 'Kelola Konten', 'Workshop Tim'],
    audience: 'Owner UMKM',
    specificNiche: 'Owner UMKM yang ingin menaikkan konversi dari Instagram',
    brandObjective: 'Trust & Inbound Leads',
  });

  const sampleIds = sampleTree.values.flatMap((v) =>
    v.pillars.slice(0, 1).flatMap((p) => p.generics.slice(0, 2).flatMap((g) => g.specificIdeas.slice(0, 2).map((s) => s.id)))
  ); // 3 values x 2 generics x 2 specifics = 12 selected ideas

  it('builds real Monday-Sunday Week 1-5 calendar covering every day of month', () => {
    const weeks = buildMonthCalendarWeeks(2026, 12); // December 2026
    expect(weeks).toHaveLength(5);
    const inMonthCount = weeks
      .flat()
      .filter((c) => c.inMonth)
      .reduce((sum) => sum + 1, 0);
    expect(inMonthCount).toBe(31);
    expect(weeks[0][0].dayOfWeek).toBe(0); // Senin
  });

  it('distributes selected ideas across Week 1-5 with multi-Value phasing & recalculates on move/remove', () => {
    const plan = generatePhasingTimelinePlan({
      tree: sampleTree,
      selectedIdeaIds: sampleIds,
      year: 2026,
      month: 12,
      strategy: 'balanced-weekly',
      preferredDays: [0, 2, 4], // Sen, Rab, Jum
    });

    expect(plan.weeks).toHaveLength(5);
    expect(plan.items).toHaveLength(12);
    expect(plan.valueProportions.reduce((s, p) => s + p.actualCount, 0)).toBe(12);
    expect(plan.weeks.some((w) => w.valueCounts.length >= 2)).toBe(true);

    // Move first scheduled item to another date in month
    const firstItem = plan.items[0];
    const lastDayInMonth = plan.weeks[4].days.find((d) => d.inMonth)!.isoDate;
    const moved = moveScheduledItemToDate(sampleTree, plan, firstItem.id, lastDayInMonth);
    const updatedItem = moved.items.find((it) => it.id === firstItem.id)!;
    expect(updatedItem.dateIso).toBe(lastDayInMonth);
    expect(updatedItem.weekNumber).toBe(5);

    // Remove item updates counts cleanly
    const removed = removeScheduledItem(sampleTree, moved, firstItem.id);
    expect(removed.items).toHaveLength(11);
    expect(removed.valueProportions.reduce((s, p) => s + p.actualCount, 0)).toBe(11);
  });

  it('exports Content Phasing & Timeline as a single-page HD landscape PDF', () => {
    const plan = generatePhasingTimelinePlan({
      tree: sampleTree,
      selectedIdeaIds: sampleIds,
      year: 2026,
      month: 12,
      strategy: 'funnel-progression',
      preferredDays: [0, 2, 4],
    });

    const samplePngDataUrl =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const doc = exportPhasingTimelineToPdf(plan, {
      save: false,
      logoDataUrl: samplePngDataUrl,
    });
    expect(doc.getNumberOfPages()).toBe(1);
    const out = doc.output('arraybuffer');
    expect(out.byteLength).toBeGreaterThan(2000);
  });
});
