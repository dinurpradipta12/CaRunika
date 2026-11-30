import type { SyncStatus } from '@/types/project';

export type AnalyticsPlatform = 'instagram' | 'threads' | 'linkedin';
export type AnalyticsContentFormat = 'carousel' | 'reels' | 'single' | 'threads' | 'linkedin';

export interface ContentPostMetrics {
  title: string;
  platform: AnalyticsPlatform;
  format: AnalyticsContentFormat;
  postUrl?: string;
  caption?: string;
  followers?: number;
  reach: number;
  nonFollowerReachPct?: number;
  impressions?: number;
  likes: number;
  comments: number;
  saves: number;
  shares: number;
  profileVisits?: number;
  avgWatchSec?: number;
}

export interface AuditDiagnosticItem {
  id: string;
  severity: 'critical' | 'warning' | 'good';
  area: 'hook' | 'retention' | 'value' | 'cta' | 'distribution';
  title: string;
  evidence: string;
  fixAction: string;
}

export interface ContentAuditDiagnostic {
  overallScore: number;
  grade: 'A' | 'B' | 'C' | 'D';
  engagementRatePct: number;
  saveRatePct: number;
  shareRatePct: number;
  nonFollowerRatioPct?: number;
  rootCauses: AuditDiagnosticItem[];
  strengths: string[];
  rewritePrompt: string;
  aiNarrative?: string;
}

export interface AccountCsvPostRow {
  id: string;
  title: string;
  publishedAt?: string;
  dayName?: string;
  hourLabel?: string;
  platform: AnalyticsPlatform;
  format: AnalyticsContentFormat;
  reach: number;
  impressions: number;
  likes: number;
  comments: number;
  saves: number;
  shares: number;
  engagementRatePct: number;
  saveRatePct: number;
}

export interface AccountFormatBreakdown {
  format: AnalyticsContentFormat;
  count: number;
  avgReach: number;
  avgEngagementRatePct: number;
  avgSaveRatePct: number;
}

export interface AccountDashboardSummary {
  totalPosts: number;
  avgReach: number;
  avgEngagementRatePct: number;
  avgSaveRatePct: number;
  totalSaves: number;
  totalShares: number;
  bestDayLabel: string;
  bestHourLabel: string;
  topPosts: AccountCsvPostRow[];
  bottomPosts: AccountCsvPostRow[];
  formatBreakdown: AccountFormatBreakdown[];
  recommendations: string[];
}

export interface PrePublishCheckItem {
  id: string;
  label: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
  suggestion?: string;
}

export interface PrePublishAuditResult {
  overallScore: number;
  hookScore: number;
  readabilityScore: number;
  ctaScore: number;
  checks: PrePublishCheckItem[];
  rewritePrompt: string;
}

export interface SavedAnalyticsAuditRecord {
  id: string;
  ownerId: string;
  brandId?: string | null;
  kind: 'post-audit' | 'account-csv' | 'pre-publish';
  title: string;
  platform: AnalyticsPlatform;
  overallScore: number;
  postMetrics?: ContentPostMetrics;
  diagnostic?: ContentAuditDiagnostic;
  accountSummary?: AccountDashboardSummary;
  prePublish?: PrePublishAuditResult;
  createdAt: string;
  updatedAt: string;
  syncStatus: SyncStatus;
}
