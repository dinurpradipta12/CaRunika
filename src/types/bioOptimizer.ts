export type BioPlatform = 'instagram' | 'tiktok' | 'linkedin';

export interface BioProfileSnapshot {
  username: string;
  displayName: string;
  bio: string;
  ctaLink: string;
  category?: string;
  statsLabel?: string;
}

export interface BioNameEvaluationItem {
  id: string;
  metric: string;
  beforeScore: number; // 0-100
  afterScore: number; // 0-100
  beforeStatus: 'weak' | 'fair' | 'strong';
  afterStatus: 'weak' | 'fair' | 'strong';
  beforeNote: string;
  afterNote: string;
}

export interface BioCriticalEvaluationItem {
  id: string;
  area: string;
  issue: string;
  action: string;
}

export interface BioOptimizationResult {
  id: string;
  createdAt: string;
  platform: BioPlatform;
  summary: string;
  beforeScore: number;
  afterScore: number;
  readAccuracyPercent: number;
  readNotes?: string;
  before: BioProfileSnapshot;
  after: BioProfileSnapshot;
  improvements: {
    usernameNote: string;
    nameNote: string;
    bioNote: string;
    ctaNote: string;
  };
  nameEvaluations: BioNameEvaluationItem[];
  criticalEvaluations: BioCriticalEvaluationItem[];
  optimizedApplied: boolean;
}
