import { localPrefs } from '@/services/storage/localPrefs';
import type { BioOptimizationResult } from '@/types/bioOptimizer';
import { createId } from '@/utils/id';

export interface SavedBioAnalysisRecord {
  id: string;
  ownerId: string;
  title: string;
  platform: BioOptimizationResult['platform'];
  username: string;
  beforeScore: number;
  afterScore: number;
  readAccuracyPercent: number;
  result: BioOptimizationResult;
  createdAt: string;
  updatedAt: string;
}

const STORAGE_KEY = 'cozel_saved_bio_analyses_v1';

function getActiveOwnerId(): string {
  return localPrefs.getWorkspaceUserId() || 'local-owner';
}

function readAllRaw(): SavedBioAnalysisRecord[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as SavedBioAnalysisRecord[]) : [];
  } catch {
    return [];
  }
}

function writeAllRaw(records: SavedBioAnalysisRecord[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  } catch {
    // ignore quota errors
  }
}

export function listSavedBioAnalyses(): SavedBioAnalysisRecord[] {
  const ownerId = getActiveOwnerId();
  return readAllRaw()
    .filter((r) => r.ownerId === ownerId)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
}

export function getSavedBioAnalysisById(id: string): SavedBioAnalysisRecord | null {
  const ownerId = getActiveOwnerId();
  return readAllRaw().find((r) => r.id === id && r.ownerId === ownerId) || null;
}

export function saveBioAnalysis(
  result: BioOptimizationResult,
  existingId?: string | null
): SavedBioAnalysisRecord {
  const ownerId = getActiveOwnerId();
  const now = new Date().toISOString();
  const all = readAllRaw();
  const targetId = existingId || createId('bio-save');
  const existingIdx = all.findIndex((r) => r.id === targetId && r.ownerId === ownerId);

  // Store lightweight text/JSON copy ONLY — never any raw screenshot image data.
  const cleanResult: BioOptimizationResult = {
    ...result,
    optimizedApplied: true,
  };

  const record: SavedBioAnalysisRecord = {
    id: targetId,
    ownerId,
    title: `${result.after.displayName || result.before.displayName || result.before.username}`,
    platform: result.platform,
    username: result.before.username || result.after.username || '@profil',
    beforeScore: result.beforeScore,
    afterScore: result.afterScore,
    readAccuracyPercent: result.readAccuracyPercent,
    result: cleanResult,
    createdAt: existingIdx >= 0 ? all[existingIdx].createdAt : now,
    updatedAt: now,
  };

  if (existingIdx >= 0) {
    all[existingIdx] = record;
  } else {
    all.unshift(record);
  }

  writeAllRaw(all.slice(0, 100));
  return record;
}

export function deleteSavedBioAnalysis(id: string): void {
  const ownerId = getActiveOwnerId();
  const next = readAllRaw().filter((r) => !(r.id === id && r.ownerId === ownerId));
  writeAllRaw(next);
}
