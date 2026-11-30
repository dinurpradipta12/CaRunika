import type { SyncStatus } from './project';

export type PipelineStage =
  | 'idea'
  | 'drafting'
  | 'client_review'
  | 'revision'
  | 'approved'
  | 'scheduled'
  | 'published';

export interface PipelineStageMeta {
  id: PipelineStage;
  label: string;
  shortLabel: string;
  description: string;
  badgeTone: string;
}

export const PIPELINE_STAGES: PipelineStageMeta[] = [
  {
    id: 'idea',
    label: 'Ide Konten',
    shortLabel: 'Ide',
    description: 'Konsep awal siap masuk produksi',
    badgeTone: 'bg-[var(--surface-secondary)] text-[var(--text-secondary)] border-[var(--border-color)]',
  },
  {
    id: 'drafting',
    label: 'Drafting',
    shortLabel: 'Draft',
    description: 'Penulisan copy, layout & desain visual',
    badgeTone: 'bg-sky-500/10 text-sky-700 border-sky-500/25',
  },
  {
    id: 'client_review',
    label: 'Review Klien',
    shortLabel: 'Review',
    description: 'Menunggu masukan atau persetujuan klien',
    badgeTone: 'bg-amber-500/12 text-amber-700 border-amber-500/30',
  },
  {
    id: 'revision',
    label: 'Perlu Revisi',
    shortLabel: 'Revisi',
    description: 'Ada catatan revisi dari klien / editor',
    badgeTone: 'bg-rose-500/12 text-rose-700 border-rose-500/30',
  },
  {
    id: 'approved',
    label: 'Siap Tayang',
    shortLabel: 'Approved',
    description: 'Sudah disetujui dan siap dijadwalkan',
    badgeTone: 'bg-emerald-500/12 text-emerald-700 border-emerald-500/30',
  },
  {
    id: 'scheduled',
    label: 'Terjadwal',
    shortLabel: 'Jadwal',
    description: 'Sudah masuk antrean tanggal publish',
    badgeTone: 'bg-violet-500/12 text-violet-700 border-violet-500/30',
  },
  {
    id: 'published',
    label: 'Sudah Publish',
    shortLabel: 'Published',
    description: 'Tayang di platform & siap diaudit',
    badgeTone: 'bg-[var(--accent-soft)] text-[var(--text-primary)] border-[var(--editorial-highlight)]/30',
  },
];

export type ClientReviewStatus = 'pending' | 'changes_requested' | 'approved';
export type ClientReviewDecision = 'comment' | 'changes_requested' | 'approved';

export interface ClientReviewSlideSnapshot {
  index: number;
  layout: string;
  headline: string;
  body: string;
  supportingText: string;
  background: string;
  svgMarkup?: string;
}

export interface ClientReviewLinkRecord {
  id: string;
  ownerId: string;
  brandId?: string | null;
  projectId: string;
  projectTitle: string;
  brandName?: string;
  platform: string;
  aspectRatio: string;
  shareToken: string;
  reviewStatus: ClientReviewStatus;
  isActive: boolean;
  allowComments: boolean;
  slidesSnapshot: ClientReviewSlideSnapshot[];
  caption?: string;
  hashtags?: string[];
  expiresAt?: string;
  lastReviewedAt?: string;
  createdAt: string;
  updatedAt: string;
  syncStatus: SyncStatus;
}

export interface ClientReviewCommentRecord {
  id: string;
  reviewLinkId: string;
  slideIndex: number | null;
  reviewerName: string;
  decision: ClientReviewDecision;
  comment: string;
  isResolved: boolean;
  createdAt: string;
}
