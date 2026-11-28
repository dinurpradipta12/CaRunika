import type { IdeationFunnelStage } from '@/types/ideation';

export type PhasingStrategyId =
  | 'funnel-progression'
  | 'balanced-weekly'
  | 'campaign-sprint';

export interface CalendarDayCell {
  isoDate: string; // YYYY-MM-DD
  dayOfMonth: number;
  dayOfWeek: number; // 0 = Senin .. 6 = Minggu
  dayLabel: string; // Sen, Sel, Rab, Kam, Jum, Sab, Min
  inMonth: boolean;
}

export interface PhasingWeekGroup {
  weekNumber: 1 | 2 | 3 | 4 | 5;
  label: string; // e.g. "Week 1"
  dateRangeLabel: string; // e.g. "1–6 Des"
  focusNote: string;
  days: CalendarDayCell[];
  valueCounts: Array<{
    valueId: string;
    valueName: string;
    colorIndex: number;
    count: number;
  }>;
  totalItems: number;
}

export interface ScheduledContentItem {
  id: string;
  ideaId: string;
  title: string;
  valueId: string;
  valueName: string;
  valueColorIndex: number;
  pillarId: string;
  pillarName: string;
  genericId: string;
  genericName: string;
  funnel: IdeationFunnelStage;
  dateIso: string; // YYYY-MM-DD
  weekNumber: 1 | 2 | 3 | 4 | 5;
  dayOfWeek: number; // 0 = Senin .. 6 = Minggu
  platform: string;
  cta: string;
}

export interface ValueProportionSummary {
  valueId: string;
  valueName: string;
  colorIndex: number;
  targetPct: number;
  actualCount: number;
  actualPct: number;
}

export interface ContentPhasingTimelinePlan {
  id: string;
  planId: string;
  title: string;
  mainNiche: string;
  brandObjective: string;
  year: number;
  month: number; // 1..12
  monthLabel: string; // e.g. "Desember 2026"
  strategy: PhasingStrategyId;
  strategyLabel: string;
  preferredDays: number[]; // 0=Senin..6=Minggu
  selectedIdeaIds: string[];
  weeks: PhasingWeekGroup[];
  items: ScheduledContentItem[];
  valueProportions: ValueProportionSummary[];
  recommendationNote: string;
  createdAt: string;
  updatedAt: string;
}
