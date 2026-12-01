import { resolveLineageForIdea } from '@/services/ai/ideationEngine';
import type { ContentIdeationTree, IdeationLineage } from '@/types/ideation';
import type {
  CalendarDayCell,
  ContentPhasingTimelinePlan,
  PhasingStrategyId,
  PhasingWeekGroup,
  ScheduledContentItem,
  ValueProportionSummary,
} from '@/types/phasing';
import { createId } from '@/utils/id';

export const DAY_SHORT_LABELS_ID = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] as const;

export const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

export const PHASING_STRATEGY_META: Record<
  PhasingStrategyId,
  { label: string; description: string }
> = {
  'funnel-progression': {
    label: 'Funnel Progression (Direkomendasikan)',
    description:
      'Mengalirkan TOFU dominan di Week 1–2, MOFU/Otoritas di Week 2–4, dan BOFU/Konversi di Week 4–5 sambil tetap menjaga variasi multi-Value per minggu.',
  },
  'balanced-weekly': {
    label: 'Balanced Multi-Value Mingguan',
    description:
      'Setiap minggu memadukan seluruh Content Value secara merata sesuai persentase target agar ritme feed seimbang.',
  },
  'campaign-sprint': {
    label: 'Campaign Sprint (Launch -> Proof -> Closing)',
    description:
      'Week 1 buka awareness masalah, Week 2–3 fokus edukasi & studi kasus produk, Week 4–5 dorong closing & retention.',
  },
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toIsoDate(year: number, month1Based: number, day: number): string {
  return `${year}-${pad2(month1Based)}-${pad2(day)}`;
}

/**
 * Build up to 5 Monday-to-Sunday calendar weeks covering all days of (year, month).
 * Always returns 5 week rows (Week 1..5) so Phasing & Timeline columns stay consistent.
 */
export function buildMonthCalendarWeeks(
  year: number,
  month1Based: number
): CalendarDayCell[][] {
  const daysInMonth = new Date(year, month1Based, 0).getDate();
  // JS getDay(): 0=Sun, 1=Mon..6=Sat -> convert to Monday-first 0..6
  const firstJsDay = new Date(year, month1Based - 1, 1).getDay();
  const mondayOffset = (firstJsDay + 6) % 7;

  const cells: CalendarDayCell[] = [];

  // Previous month trailing cells before day 1
  if (mondayOffset > 0) {
    const prevMonthYear = month1Based === 1 ? year - 1 : year;
    const prevMonth = month1Based === 1 ? 12 : month1Based - 1;
    const prevDays = new Date(prevMonthYear, prevMonth, 0).getDate();
    for (let i = mondayOffset - 1; i >= 0; i--) {
      const d = prevDays - i;
      const dow = (mondayOffset - 1 - i) % 7;
      cells.push({
        isoDate: toIsoDate(prevMonthYear, prevMonth, d),
        dayOfMonth: d,
        dayOfWeek: dow,
        dayLabel: DAY_SHORT_LABELS_ID[dow],
        inMonth: false,
      });
    }
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const dow = (mondayOffset + d - 1) % 7;
    cells.push({
      isoDate: toIsoDate(year, month1Based, d),
      dayOfMonth: d,
      dayOfWeek: dow,
      dayLabel: DAY_SHORT_LABELS_ID[dow],
      inMonth: true,
    });
  }

  // Pad up to 35 cells (5 weeks x 7 days) or if 6th week overflowed, merge overflow check cleanly to 5 visible weeks covering the whole month
  const nextMonthYear = month1Based === 12 ? year + 1 : year;
  const nextMonth = month1Based === 12 ? 1 : month1Based + 1;
  let nextDay = 1;
  while (cells.length % 7 !== 0 || cells.length < 35) {
    const dow = cells.length % 7;
    cells.push({
      isoDate: toIsoDate(nextMonthYear, nextMonth, nextDay),
      dayOfMonth: nextDay,
      dayOfWeek: dow,
      dayLabel: DAY_SHORT_LABELS_ID[dow],
      inMonth: false,
    });
    nextDay++;
  }

  const weeks: CalendarDayCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }

  // If a month spans 6 calendar rows (e.g. 31 days starting Saturday/Sunday), fold day 30/31 tail into Week 5
  if (weeks.length > 5) {
    const week5 = weeks[4];
    const extraInMonth = weeks[5].filter((c) => c.inMonth);
    if (extraInMonth.length > 0) {
      // Keep real week-5 slots, replace leading out-of-month or append cleanly? Better: keep 5 weeks by clamping to first 5 rows when possible, or attach extra inMonth days directly to week 5 so no selected month day is ever lost!
      week5.push(...extraInMonth);
    }
    return weeks.slice(0, 5);
  }

  return weeks;
}

function formatWeekDateRange(days: CalendarDayCell[], month1Based: number): string {
  const inMonthDays = days.filter((d) => d.inMonth);
  if (inMonthDays.length === 0) return '-';
  const monthShort = MONTH_NAMES_ID[month1Based - 1].slice(0, 3);
  const first = inMonthDays[0].dayOfMonth;
  const last = inMonthDays[inMonthDays.length - 1].dayOfMonth;
  return first === last ? `${first} ${monthShort}` : `${first}–${last} ${monthShort}`;
}

function resolveWeekFocus(weekNum: number, strategy: PhasingStrategyId): string {
  if (strategy === 'campaign-sprint') {
    const map = [
      'Hook & Problem Awareness',
      'Edukasi Solusi Inti',
      'Studi Kasus & Social Proof',
      'Offer & Penanganan Keberatan',
      'Urgency & Retention',
    ];
    return map[weekNum - 1] || 'Eksekusi Lanjutan';
  }
  if (strategy === 'balanced-weekly') {
    return `Mix Proporsional Minggu ke-${weekNum}`;
  }
  const map = [
    'Reach, Hook & Edukasi Dasar (TOFU)',
    'Eksplorasi Masalah & Insight (TOFU–MOFU)',
    'Pertimbangan Solusi & Proof (MOFU)',
    'Penawaran & Diferensiasi (MOFU–BOFU)',
    'Konversi, CTA Akhir & Loyalitas (BOFU/Ret)',
  ];
  return map[weekNum - 1] || 'Evaluasi & Retention';
}

interface ValueDefinition {
  id: string;
  name: string;
  colorIndex: number;
  targetPct: number;
}

function recomputeWeeksAndProportionsFromDefs(
  valueDefs: ValueDefinition[],
  rawWeeks: CalendarDayCell[][],
  items: ScheduledContentItem[],
  month1Based: number,
  strategy: PhasingStrategyId
): { weeks: PhasingWeekGroup[]; valueProportions: ValueProportionSummary[] } {
  const weeks: PhasingWeekGroup[] = rawWeeks.map((days, wIdx) => {
    const weekNumber = (wIdx + 1) as 1 | 2 | 3 | 4 | 5;
    const weekItems = items.filter((it) => it.weekNumber === weekNumber);
    const countsByVal = new Map<string, number>();
    for (const it of weekItems) {
      countsByVal.set(it.valueId, (countsByVal.get(it.valueId) || 0) + 1);
    }

    const valueCounts = valueDefs
      .map((v) => ({
        valueId: v.id,
        valueName: v.name,
        colorIndex: v.colorIndex,
        count: countsByVal.get(v.id) || 0,
      }))
      .filter((vc) => vc.count > 0);

    return {
      weekNumber,
      label: `Week ${weekNumber}`,
      dateRangeLabel: formatWeekDateRange(days, month1Based),
      focusNote: resolveWeekFocus(weekNumber, strategy),
      days,
      valueCounts,
      totalItems: weekItems.length,
    };
  });

  const totalScheduled = items.length;
  const totalCountsByVal = new Map<string, number>();
  for (const it of items) {
    totalCountsByVal.set(it.valueId, (totalCountsByVal.get(it.valueId) || 0) + 1);
  }

  const valueProportions: ValueProportionSummary[] = valueDefs.map((v) => {
    const actualCount = totalCountsByVal.get(v.id) || 0;
    const actualPct = totalScheduled > 0 ? Math.round((actualCount / totalScheduled) * 100) : 0;
    return {
      valueId: v.id,
      valueName: v.name,
      colorIndex: v.colorIndex,
      targetPct: v.targetPct,
      actualCount,
      actualPct,
    };
  });

  return { weeks, valueProportions };
}

function extractValueDefsFromPlan(plan: ContentPhasingTimelinePlan): ValueDefinition[] {
  const map = new Map<string, ValueDefinition>();
  for (const vp of plan.valueProportions) {
    map.set(vp.valueId, {
      id: vp.valueId,
      name: vp.valueName,
      colorIndex: vp.colorIndex,
      targetPct: vp.targetPct,
    });
  }
  for (const it of plan.items) {
    if (!map.has(it.valueId)) {
      map.set(it.valueId, {
        id: it.valueId,
        name: it.valueName || it.pillarName || 'Umum',
        colorIndex: it.valueColorIndex ?? map.size,
        targetPct: 0,
      });
    }
  }
  return Array.from(map.values());
}

function recomputeWeeksAndProportions(
  tree: ContentIdeationTree,
  rawWeeks: CalendarDayCell[][],
  items: ScheduledContentItem[],
  month1Based: number,
  strategy: PhasingStrategyId
): { weeks: PhasingWeekGroup[]; valueProportions: ValueProportionSummary[] } {
  const valueDefs: ValueDefinition[] = tree.values.map((v, idx) => ({
    id: v.id,
    name: v.name,
    colorIndex: idx,
    targetPct: v.percentage,
  }));
  return recomputeWeeksAndProportionsFromDefs(valueDefs, rawWeeks, items, month1Based, strategy);
}

function buildRecommendationNote(
  items: ScheduledContentItem[],
  proportions: ValueProportionSummary[],
  strategy: PhasingStrategyId
): string {
  const total = items.length;
  if (total === 0) {
    return 'Pilih minimal beberapa Content Spesifik dari bagan Ideation untuk menyusun jadwal phasing.';
  }
  const perWeekAvg = Math.max(1, Math.round((total / 5) * 10) / 10);
  const propSummary = proportions
    .filter((p) => p.actualCount > 0)
    .map((p) => `${p.valueName} ${p.actualPct}% (target ${p.targetPct}%)`)
    .join(', ');

  return `Rekomendasi ${PHASING_STRATEGY_META[strategy].label}: ${total} konten terdistribusi ~${perWeekAvg} konten/minggu agar setiap minggu memuat campuran Content Value secara sehat. Komposisi aktual: ${propSummary}.`;
}

export function generatePhasingTimelinePlan(options: {
  tree: ContentIdeationTree;
  selectedIdeaIds: string[];
  year: number;
  month: number; // 1..12
  strategy: PhasingStrategyId;
  preferredDays?: number[]; // 0=Sen..6=Min
  defaultPlatform?: string;
}): ContentPhasingTimelinePlan {
  const { tree, selectedIdeaIds, year, month, strategy } = options;
  const preferredDays =
    options.preferredDays && options.preferredDays.length > 0
      ? [...options.preferredDays].sort((a, b) => a - b)
      : [0, 2, 4]; // Sen, Rab, Jum default
  const defaultPlatform = options.defaultPlatform || 'Instagram';

  const rawWeeks = buildMonthCalendarWeeks(year, month);
  const valueIndexMap = new Map<string, number>();
  tree.values.forEach((v, idx) => valueIndexMap.set(v.id, idx));

  const resolvedLineages: IdeationLineage[] = selectedIdeaIds
    .map((id) => resolveLineageForIdea(tree, id))
    .filter((lin): lin is IdeationLineage => lin !== null);

  // Order lineages strategically by chosen mode
  const funnelRank = (f: IdeationLineage['idea']['primaryFunnel']) =>
    f === 'TOFU' ? 0 : f === 'MOFU' ? 1 : f === 'BOFU' ? 2 : 3;

  let ordered: IdeationLineage[] = [...resolvedLineages];
  if (strategy === 'funnel-progression' || strategy === 'campaign-sprint') {
    ordered.sort((a, b) => {
      const fDiff = funnelRank(a.idea.primaryFunnel) - funnelRank(b.idea.primaryFunnel);
      if (fDiff !== 0) return fDiff;
      return (valueIndexMap.get(a.value.id) || 0) - (valueIndexMap.get(b.value.id) || 0);
    });
  } else {
    // Interleave across Content Values round-robin so every week keeps balanced multi-value mix
    const buckets = new Map<string, IdeationLineage[]>();
    for (const lin of resolvedLineages) {
      const list = buckets.get(lin.value.id) || [];
      list.push(lin);
      buckets.set(lin.value.id, list);
    }
    const bucketLists = Array.from(buckets.values());
    const interleaved: IdeationLineage[] = [];
    let added = true;
    let round = 0;
    while (added) {
      added = false;
      for (const b of bucketLists) {
        if (round < b.length) {
          interleaved.push(b[round]);
          added = true;
        }
      }
      round++;
    }
    ordered = interleaved;
  }

  // Collect candidate dates per week respecting preferredDays first, then remaining in-month days
  const slots: Array<{ isoDate: string; weekNumber: 1 | 2 | 3 | 4 | 5; dayOfWeek: number }> = [];
  rawWeeks.forEach((weekDays, wIdx) => {
    const weekNum = (wIdx + 1) as 1 | 2 | 3 | 4 | 5;
    const inMonthDays = weekDays.filter((d) => d.inMonth);
    const preferred = inMonthDays.filter((d) => preferredDays.includes(d.dayOfWeek));
    const chosen = preferred.length > 0 ? preferred : inMonthDays;
    chosen.forEach((d) => {
      slots.push({
        isoDate: d.isoDate,
        weekNumber: weekNum,
        dayOfWeek: d.dayOfWeek,
      });
    });
  });

  // Fallback slots if more ideas than chosen posting days: cycle cleanly through all in-month dates across weeks 1..5
  const allInMonthSlots: Array<{
    isoDate: string;
    weekNumber: 1 | 2 | 3 | 4 | 5;
    dayOfWeek: number;
  }> = [];
  rawWeeks.forEach((weekDays, wIdx) => {
    const weekNum = (wIdx + 1) as 1 | 2 | 3 | 4 | 5;
    weekDays
      .filter((d) => d.inMonth)
      .forEach((d) => {
        allInMonthSlots.push({
          isoDate: d.isoDate,
          weekNumber: weekNum,
          dayOfWeek: d.dayOfWeek,
        });
      });
  });

  const activePool = slots.length > 0 ? slots : allInMonthSlots;
  const items: ScheduledContentItem[] = ordered.map((lin, idx) => {
    const poolSlot =
      idx < activePool.length
        ? activePool[Math.floor((idx * activePool.length) / Math.max(1, ordered.length))] ||
          activePool[idx % activePool.length]
        : allInMonthSlots[idx % Math.max(1, allInMonthSlots.length)];

    // When count <= activePool.length, spread evenly across activePool without clumping into Week 1!
    const spreadIdx =
      ordered.length <= activePool.length
        ? Math.min(
            activePool.length - 1,
            Math.floor((idx * activePool.length) / Math.max(1, ordered.length))
          )
        : idx % activePool.length;
    const slot = ordered.length <= activePool.length ? activePool[spreadIdx] : poolSlot;

    return {
      id: createId('sched'),
      ideaId: lin.idea.id,
      title: lin.idea.title,
      valueId: lin.value.id,
      valueName: lin.value.name,
      valueColorIndex: valueIndexMap.get(lin.value.id) || 0,
      pillarId: lin.pillar.id,
      pillarName: lin.pillar.name,
      genericId: lin.generic.id,
      genericName: lin.generic.name,
      funnel: lin.idea.primaryFunnel,
      dateIso: slot.isoDate,
      weekNumber: slot.weekNumber,
      dayOfWeek: slot.dayOfWeek,
      platform: defaultPlatform,
      cta: lin.idea.cta,
    };
  });

  // Keep chronological order by date
  items.sort((a, b) => a.dateIso.localeCompare(b.dateIso));

  const { weeks, valueProportions } = recomputeWeeksAndProportions(
    tree,
    rawWeeks,
    items,
    month,
    strategy
  );

  const nowIso = new Date().toISOString();
  return {
    id: createId('phase'),
    planId: tree.planId,
    title: tree.mainNiche,
    mainNiche: tree.mainNiche,
    brandObjective: tree.brandObjective,
    year,
    month,
    monthLabel: `${MONTH_NAMES_ID[month - 1]} ${year}`,
    strategy,
    strategyLabel: PHASING_STRATEGY_META[strategy].label,
    preferredDays,
    selectedIdeaIds: ordered.map((l) => l.idea.id),
    weeks,
    items,
    valueProportions,
    recommendationNote: buildRecommendationNote(items, valueProportions, strategy),
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function moveScheduledItemToDate(
  tree: ContentIdeationTree,
  plan: ContentPhasingTimelinePlan,
  itemId: string,
  targetDateIso: string
): ContentPhasingTimelinePlan {
  const targetWeekGroup = plan.weeks.find((w) => w.days.some((d) => d.isoDate === targetDateIso));
  const targetDay = targetWeekGroup?.days.find((d) => d.isoDate === targetDateIso);
  if (!targetWeekGroup || !targetDay) return plan;

  const nextItems = plan.items
    .map((it) =>
      it.id === itemId
        ? {
            ...it,
            dateIso: targetDay.isoDate,
            weekNumber: targetWeekGroup.weekNumber,
            dayOfWeek: targetDay.dayOfWeek,
          }
        : it
    )
    .sort((a, b) => a.dateIso.localeCompare(b.dateIso));

  const rawWeeks = plan.weeks.map((w) => w.days);
  const { weeks, valueProportions } = recomputeWeeksAndProportions(
    tree,
    rawWeeks,
    nextItems,
    plan.month,
    plan.strategy
  );

  return {
    ...plan,
    weeks,
    items: nextItems,
    valueProportions,
    recommendationNote: buildRecommendationNote(nextItems, valueProportions, plan.strategy),
    updatedAt: new Date().toISOString(),
  };
}

export function removeScheduledItem(
  tree: ContentIdeationTree,
  plan: ContentPhasingTimelinePlan,
  itemId: string
): ContentPhasingTimelinePlan {
  const nextItems = plan.items.filter((it) => it.id !== itemId);
  const rawWeeks = plan.weeks.map((w) => w.days);
  const { weeks, valueProportions } = recomputeWeeksAndProportions(
    tree,
    rawWeeks,
    nextItems,
    plan.month,
    plan.strategy
  );

  return {
    ...plan,
    selectedIdeaIds: nextItems.map((it) => it.ideaId),
    weeks,
    items: nextItems,
    valueProportions,
    recommendationNote: buildRecommendationNote(nextItems, valueProportions, plan.strategy),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Standalone helpers for mutating a persisted ContentPhasingTimelinePlan inside Content Plan
 * without requiring the full ContentIdeationTree.
 */
export function moveSavedPhasingItemDate(
  plan: ContentPhasingTimelinePlan,
  itemId: string,
  targetDateIso: string
): ContentPhasingTimelinePlan {
  const targetWeekGroup = plan.weeks.find((w) => w.days.some((d) => d.isoDate === targetDateIso));
  const targetDay = targetWeekGroup?.days.find((d) => d.isoDate === targetDateIso);
  if (!targetWeekGroup || !targetDay) return plan;

  const nextItems = plan.items
    .map((it) =>
      it.id === itemId
        ? {
            ...it,
            dateIso: targetDay.isoDate,
            weekNumber: targetWeekGroup.weekNumber,
            dayOfWeek: targetDay.dayOfWeek,
          }
        : it
    )
    .sort((a, b) => a.dateIso.localeCompare(b.dateIso));

  const rawWeeks = plan.weeks.map((w) => w.days);
  const valueDefs = extractValueDefsFromPlan(plan);
  const { weeks, valueProportions } = recomputeWeeksAndProportionsFromDefs(
    valueDefs,
    rawWeeks,
    nextItems,
    plan.month,
    plan.strategy
  );

  return {
    ...plan,
    weeks,
    items: nextItems,
    valueProportions,
    recommendationNote: buildRecommendationNote(nextItems, valueProportions, plan.strategy),
    updatedAt: new Date().toISOString(),
  };
}

export function removeSavedPhasingItem(
  plan: ContentPhasingTimelinePlan,
  itemId: string
): ContentPhasingTimelinePlan {
  const nextItems = plan.items.filter((it) => it.id !== itemId);
  const rawWeeks = plan.weeks.map((w) => w.days);
  const valueDefs = extractValueDefsFromPlan(plan);
  const { weeks, valueProportions } = recomputeWeeksAndProportionsFromDefs(
    valueDefs,
    rawWeeks,
    nextItems,
    plan.month,
    plan.strategy
  );

  return {
    ...plan,
    selectedIdeaIds: nextItems.map((it) => it.ideaId),
    weeks,
    items: nextItems,
    valueProportions,
    recommendationNote: buildRecommendationNote(nextItems, valueProportions, plan.strategy),
    updatedAt: new Date().toISOString(),
  };
}

export function rescheduleSavedPhasingPlan(
  plan: ContentPhasingTimelinePlan,
  options: { year?: number; month?: number; strategy?: PhasingStrategyId }
): ContentPhasingTimelinePlan {
  const year = options.year ?? plan.year;
  const month = options.month ?? plan.month;
  const strategy = options.strategy ?? plan.strategy;
  const preferredDays =
    plan.preferredDays && plan.preferredDays.length > 0 ? plan.preferredDays : [0, 2, 4];

  const rawWeeks = buildMonthCalendarWeeks(year, month);
  const valueDefs = extractValueDefsFromPlan(plan);
  const valueIndexMap = new Map<string, number>();
  valueDefs.forEach((v, idx) => valueIndexMap.set(v.id, idx));

  const funnelRank = (f: ScheduledContentItem['funnel']) =>
    f === 'TOFU' ? 0 : f === 'MOFU' ? 1 : f === 'BOFU' ? 2 : 3;

  let ordered: ScheduledContentItem[] = [...plan.items];
  if (strategy === 'funnel-progression' || strategy === 'campaign-sprint') {
    ordered.sort((a, b) => {
      const fDiff = funnelRank(a.funnel) - funnelRank(b.funnel);
      if (fDiff !== 0) return fDiff;
      return (valueIndexMap.get(a.valueId) || 0) - (valueIndexMap.get(b.valueId) || 0);
    });
  } else {
    const buckets = new Map<string, ScheduledContentItem[]>();
    for (const it of plan.items) {
      const list = buckets.get(it.valueId) || [];
      list.push(it);
      buckets.set(it.valueId, list);
    }
    const bucketLists = Array.from(buckets.values());
    const interleaved: ScheduledContentItem[] = [];
    let added = true;
    let round = 0;
    while (added) {
      added = false;
      for (const b of bucketLists) {
        if (round < b.length) {
          interleaved.push(b[round]);
          added = true;
        }
      }
      round++;
    }
    ordered = interleaved;
  }

  const slots: Array<{ isoDate: string; weekNumber: 1 | 2 | 3 | 4 | 5; dayOfWeek: number }> = [];
  const allInMonthSlots: Array<{
    isoDate: string;
    weekNumber: 1 | 2 | 3 | 4 | 5;
    dayOfWeek: number;
  }> = [];

  rawWeeks.forEach((weekDays, wIdx) => {
    const weekNum = (wIdx + 1) as 1 | 2 | 3 | 4 | 5;
    const inMonthDays = weekDays.filter((d) => d.inMonth);
    const preferred = inMonthDays.filter((d) => preferredDays.includes(d.dayOfWeek));
    const chosen = preferred.length > 0 ? preferred : inMonthDays;
    chosen.forEach((d) => {
      slots.push({ isoDate: d.isoDate, weekNumber: weekNum, dayOfWeek: d.dayOfWeek });
    });
    inMonthDays.forEach((d) => {
      allInMonthSlots.push({ isoDate: d.isoDate, weekNumber: weekNum, dayOfWeek: d.dayOfWeek });
    });
  });

  const activePool = slots.length > 0 ? slots : allInMonthSlots;
  const nextItems: ScheduledContentItem[] = ordered.map((it, idx) => {
    const poolSlot =
      idx < activePool.length
        ? activePool[Math.floor((idx * activePool.length) / Math.max(1, ordered.length))] ||
          activePool[idx % activePool.length]
        : allInMonthSlots[idx % Math.max(1, allInMonthSlots.length)];
    const spreadIdx =
      ordered.length <= activePool.length
        ? Math.min(
            activePool.length - 1,
            Math.floor((idx * activePool.length) / Math.max(1, ordered.length))
          )
        : idx % activePool.length;
    const slot = ordered.length <= activePool.length ? activePool[spreadIdx] : poolSlot;
    return {
      ...it,
      dateIso: slot.isoDate,
      weekNumber: slot.weekNumber,
      dayOfWeek: slot.dayOfWeek,
    };
  });

  nextItems.sort((a, b) => a.dateIso.localeCompare(b.dateIso));

  const { weeks, valueProportions } = recomputeWeeksAndProportionsFromDefs(
    valueDefs,
    rawWeeks,
    nextItems,
    month,
    strategy
  );

  return {
    ...plan,
    year,
    month,
    monthLabel: `${MONTH_NAMES_ID[month - 1]} ${year}`,
    strategy,
    strategyLabel: PHASING_STRATEGY_META[strategy].label,
    weeks,
    items: nextItems,
    valueProportions,
    recommendationNote: buildRecommendationNote(nextItems, valueProportions, strategy),
    updatedAt: new Date().toISOString(),
  };
}

export function buildFallbackPhasingPlanFromPlannedItems(
  plannedItems: Array<{
    id: string;
    phasingItemId?: string;
    title: string;
    pillar: string;
    genericTopic?: string;
    funnel?: string;
    format: string;
    scheduledDate: string;
  }>,
  brandName?: string
): ContentPhasingTimelinePlan | null {
  if (plannedItems.length === 0) return null;

  // Determine target year/month from the earliest scheduledDate (or current month)
  const dated = plannedItems
    .map((p) => p.scheduledDate)
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort();
  const refDate = dated[0] ? new Date(`${dated[0]}T00:00:00`) : new Date();
  const year = refDate.getFullYear();
  const month = refDate.getMonth() + 1;
  const rawWeeks = buildMonthCalendarWeeks(year, month);

  const valueMap = new Map<string, ValueDefinition>();
  for (const p of plannedItems) {
    const vName = p.pillar?.trim() || 'Konten Utama';
    const vId = `val-${vName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    if (!valueMap.has(vId)) {
      valueMap.set(vId, {
        id: vId,
        name: vName,
        colorIndex: valueMap.size,
        targetPct: 0,
      });
    }
  }
  const valueDefs = Array.from(valueMap.values());
  const evenPct = valueDefs.length > 0 ? Math.round(100 / valueDefs.length) : 100;
  valueDefs.forEach((v) => {
    v.targetPct = evenPct;
  });

  const dateToSlot = new Map<string, { weekNumber: 1 | 2 | 3 | 4 | 5; dayOfWeek: number }>();
  const inMonthDates: Array<{ isoDate: string; weekNumber: 1 | 2 | 3 | 4 | 5; dayOfWeek: number }> =
    [];
  rawWeeks.forEach((days, wIdx) => {
    const weekNumber = (wIdx + 1) as 1 | 2 | 3 | 4 | 5;
    for (const d of days) {
      dateToSlot.set(d.isoDate, { weekNumber, dayOfWeek: d.dayOfWeek });
      if (d.inMonth) {
        inMonthDates.push({ isoDate: d.isoDate, weekNumber, dayOfWeek: d.dayOfWeek });
      }
    }
  });

  const items: ScheduledContentItem[] = plannedItems.map((p, idx) => {
    const vName = p.pillar?.trim() || 'Konten Utama';
    const vId = `val-${vName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    const vDef = valueMap.get(vId)!;
    const matchedSlot = p.scheduledDate ? dateToSlot.get(p.scheduledDate) : undefined;
    const fallbackSlot = inMonthDates[idx % Math.max(1, inMonthDates.length)] || {
      isoDate: toIsoDate(year, month, 1),
      weekNumber: 1 as const,
      dayOfWeek: 0,
    };
    const dateIso = matchedSlot ? p.scheduledDate : fallbackSlot.isoDate;
    const weekNumber = matchedSlot ? matchedSlot.weekNumber : fallbackSlot.weekNumber;
    const dayOfWeek = matchedSlot ? matchedSlot.dayOfWeek : fallbackSlot.dayOfWeek;
    const rawFunnel = (p.funnel || '').toUpperCase();
    const funnel: ScheduledContentItem['funnel'] =
      rawFunnel === 'TOFU' || rawFunnel === 'MOFU' || rawFunnel === 'BOFU' || rawFunnel === 'RETENTION'
        ? (rawFunnel as ScheduledContentItem['funnel'])
        : 'TOFU';

    return {
      id: p.phasingItemId || p.id,
      ideaId: p.phasingItemId || p.id,
      title: p.title,
      valueId: vDef.id,
      valueName: vDef.name,
      valueColorIndex: vDef.colorIndex,
      pillarId: vDef.id,
      pillarName: vDef.name,
      genericId: `gen-${p.id}`,
      genericName: p.genericTopic || vDef.name,
      funnel,
      dateIso,
      weekNumber,
      dayOfWeek,
      platform: p.format || 'Carousel',
      cta: '',
    };
  });

  items.sort((a, b) => a.dateIso.localeCompare(b.dateIso));
  const strategy: PhasingStrategyId = 'funnel-progression';
  const { weeks, valueProportions } = recomputeWeeksAndProportionsFromDefs(
    valueDefs,
    rawWeeks,
    items,
    month,
    strategy
  );

  const nowIso = new Date().toISOString();
  return {
    id: `saved-phase-${year}-${month}`,
    planId: `saved-phase-${year}-${month}`,
    title: brandName || 'Content Plan Tersimpan',
    mainNiche: brandName || 'Content Plan',
    brandObjective: 'Eksekusi konten terjadwal',
    year,
    month,
    monthLabel: `${MONTH_NAMES_ID[month - 1]} ${year}`,
    strategy,
    strategyLabel: PHASING_STRATEGY_META[strategy].label,
    preferredDays: [0, 2, 4],
    selectedIdeaIds: items.map((i) => i.ideaId),
    weeks,
    items,
    valueProportions,
    recommendationNote: buildRecommendationNote(items, valueProportions, strategy),
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}
