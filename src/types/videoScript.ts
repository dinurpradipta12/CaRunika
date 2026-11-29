import type { PipelineStage } from './pipeline';
import type { SyncStatus } from './project';

export type VideoPlatform = 'reels' | 'tiktok' | 'shorts';
export type VideoDurationTarget = '15s' | '30s' | '45s' | '60s' | '90s';
export type VideoScriptStyle =
  | 'talking-head'
  | 'storytelling'
  | 'problem-solution'
  | 'listicle-fast'
  | 'b-roll-voiceover'
  | 'pov-skit';

export type VideoScenePhase = 'hook' | 'problem' | 'value' | 'proof' | 'cta';

export interface VideoSceneItem {
  id: string;
  sceneNumber: number;
  phase: VideoScenePhase;
  timeRange: string;
  durationSec: number;
  visualShot: string;
  spokenAudio: string;
  onScreenText: string;
  sfxNote?: string;
}

export interface VideoScriptRecord {
  id: string;
  ownerId: string;
  brandId?: string;
  brandName?: string;
  sourceProjectId?: string;
  title: string;
  topic: string;
  platform: VideoPlatform;
  durationTarget: VideoDurationTarget;
  style: VideoScriptStyle;
  objective: string;
  targetAudience: string;
  hookVariations: string[];
  scenes: VideoSceneItem[];
  caption: string;
  hashtags: string[];
  brollChecklist: string[];
  estimatedWords: number;
  estimatedDurationSec: number;
  pipelineStage: PipelineStage;
  scheduledDate?: string;
  createdAt: string;
  updatedAt: string;
  syncStatus: SyncStatus;
}

export interface GenerateVideoScriptInput {
  topic: string;
  platform: VideoPlatform;
  durationTarget: VideoDurationTarget;
  style: VideoScriptStyle;
  objective?: string;
  targetAudience?: string;
  ctaGoal?: string;
  productName?: string;
}
