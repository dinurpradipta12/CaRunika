import type { PipelineStage } from '@/types/pipeline';

export type StudioAspectRatio = '4:5' | '1:1';

export type StudioPresetId =
  | 'editorial'
  | 'minimalist'
  | 'scrapbook-collage'
  | 'bold-dark'
  | 'soft-pastel'
  | 'magazine';

export type TitleAnimationType = 'none' | 'typewriter' | 'highlightSweep' | 'popIn';

export type WatermarkPosition = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'top-center';

export interface ReferenceStyleToken {
  styleName: string;
  bgColor: string;
  surfaceColor: string;
  accentColor: string;
  textColor: string;
  mutedColor: string;
  headingFontHint: string;
  bodyFontHint: string;
  coverLayout: string;
  contentLayout: string;
  ctaLayout: string;
  badgeStyle: string;
  photoTreatment: string;
  borderShadow: string;
  photoBackgroundOverlay?: boolean;
  textAlignment?: 'left' | 'center';
  accentDecoration?: 'circle' | 'sparkles' | 'pill' | 'underline' | 'none';
  headerPosition?: 'top-left' | 'top-center';
  overlayStrength?: number;
  antiSlopRules: string[];
  rawSummary: string;
  analyzedAt: string;
}

export interface SlideVideoConfig {
  assetId: string;
  mode: 'full' | 'floating';
  muted: boolean;
  loop: boolean;
}

export interface StudioSlide {
  id: string;
  index: number;
  role: 'cover' | 'content' | 'cta';
  html: string;
  css: string;
  headline: string;
  subheadline: string;
  body: string;
  tag: string;
  caption: string;
  assetIds: string[];
  aiGenerated: boolean;
  titleAnimation: TitleAnimationType;
  video?: SlideVideoConfig | null;
}

export interface DeckWatermarkConfig {
  enabled: boolean;
  imageDataUrl: string;
  position: WatermarkPosition;
  sizePx: number;
  opacity: number;
}

export interface StudioDeck {
  id: string;
  ownerId: string;
  workspaceId: string;
  title: string;
  topic: string;
  aspectRatio: StudioAspectRatio;
  presetId: StudioPresetId;
  headingFontFamily: string;
  bodyFontFamily: string;
  customFontId?: string | null;
  bgColor: string;
  accentColor: string;
  textColor: string;
  referenceStyle?: ReferenceStyleToken | null;
  watermark?: DeckWatermarkConfig | null;
  slides: StudioSlide[];
  caption: string;
  source?: 'studio' | 'carousel-agent';
  pipelineStage?: PipelineStage;
  scheduledDate?: string;
  scheduledDayLabel?: string;
  linkedProjectId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StudioPresetMeta {
  id: StudioPresetId;
  label: string;
  description: string;
  bgColor: string;
  surfaceColor: string;
  accentColor: string;
  textColor: string;
  mutedColor: string;
}

export const STUDIO_PRESETS: StudioPresetMeta[] = [
  {
    id: 'editorial',
    label: 'Editorial',
    description: 'Serif klasik, whitespace lega, kontras hangat.',
    bgColor: '#FAF8F4',
    surfaceColor: '#FFFFFF',
    accentColor: '#245245',
    textColor: '#18181B',
    mutedColor: '#52525B',
  },
  {
    id: 'minimalist',
    label: 'Minimalist',
    description: 'Grid Swiss rapi, tipografi bersih, aksen tegas.',
    bgColor: '#FFFFFF',
    surfaceColor: '#F4F4F5',
    accentColor: '#18181B',
    textColor: '#09090B',
    mutedColor: '#52525B',
  },
  {
    id: 'scrapbook-collage',
    label: 'Scrapbook Collage',
    description: 'Frame foto polaroid, stiker selotip, nuansa kertas.',
    bgColor: '#F6F0E6',
    surfaceColor: '#FFFDF8',
    accentColor: '#C2410C',
    textColor: '#292524',
    mutedColor: '#57534E',
  },
  {
    id: 'bold-dark',
    label: 'Bold Dark',
    description: 'Latar gelap sinematik dengan sorotan warna kontras tinggi.',
    bgColor: '#0F172A',
    surfaceColor: '#1E293B',
    accentColor: '#38BDF8',
    textColor: '#F8FAFC',
    mutedColor: '#94A3B8',
  },
  {
    id: 'soft-pastel',
    label: 'Soft Pastel',
    description: 'Nuansa pastel tenang dengan sudut membulat lembut.',
    bgColor: '#F3F7F5',
    surfaceColor: '#FFFFFF',
    accentColor: '#4F7B70',
    textColor: '#1F2F2C',
    mutedColor: '#586E6A',
  },
  {
    id: 'magazine',
    label: 'Magazine',
    description: 'Header editorial besar, garis pembatas tipis, blok kolom.',
    bgColor: '#F8F5F2',
    surfaceColor: '#ECE6DF',
    accentColor: '#9F1239',
    textColor: '#1C1917',
    mutedColor: '#57534E',
  },
];
