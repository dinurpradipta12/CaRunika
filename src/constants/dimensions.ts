import type { AspectRatioKey } from '@/types/project';

export interface AspectRatioSpec {
  key: AspectRatioKey;
  label: string;
  shortLabel: string;
  width: number;
  height: number;
  platformHint: string;
}

export const ASPECT_RATIO_SPECS: Record<Exclude<AspectRatioKey, 'custom'>, AspectRatioSpec> = {
  '4:5': {
    key: '4:5',
    label: 'Instagram Portrait (1080 × 1350)',
    shortLabel: '4:5 Portrait',
    width: 1080,
    height: 1350,
    platformHint: 'Instagram & LinkedIn Carousel',
  },
  '1:1': {
    key: '1:1',
    label: 'Instagram Square (1080 × 1080)',
    shortLabel: '1:1 Square',
    width: 1080,
    height: 1080,
    platformHint: 'Universal Square Feed',
  },
  '9:16': {
    key: '9:16',
    label: 'Story / Reels (1080 × 1920)',
    shortLabel: '9:16 Story',
    width: 1080,
    height: 1920,
    platformHint: 'IG Stories / TikTok Slides',
  },
};

export function resolveCanvasDimensions(
  aspectRatio: AspectRatioKey,
  customWidth?: number,
  customHeight?: number
): { width: number; height: number } {
  if (aspectRatio === 'custom') {
    return {
      width: Math.max(320, Math.min(4096, Math.round(customWidth || 1080))),
      height: Math.max(320, Math.min(4096, Math.round(customHeight || 1350))),
    };
  }
  const spec = ASPECT_RATIO_SPECS[aspectRatio];
  return { width: spec.width, height: spec.height };
}
