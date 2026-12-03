import type { AspectRatioKey, BrandSnapshot, CarouselThemeStyle, GradientColorStop, LayoutId, SlideType } from './project';

export type Brand = BrandSnapshot & {
  createdAt: string;
  updatedAt: string;
};

export type TemplateCategory =
  | 'Editorial Minimalist'
  | 'Educational'
  | 'Corporate'
  | 'Pastel Modern'
  | 'Typography Focus'
  | 'Data & Statistics'
  | 'Storytelling'
  | 'Comparison'
  | 'Listicle'
  | 'Quote'
  | 'Tutorial';

export interface TemplateSlideBlueprint {
  type: SlideType;
  layout: LayoutId;
  headline: string;
  body: string;
  supportingText: string;
  visualDirection: string;
  background: string;
  backgroundGradientTo?: string;
  backgroundGradientStops?: GradientColorStop[];
}

export interface CustomThemeVisualStyle {
  alignment?: 'center' | 'left';
  accentStyle?: 'circle' | 'pill' | 'underline' | 'none';
  decoration?: 'sparkles' | 'minimal' | 'frames';
  headerBrand?: 'top-center' | 'bottom-left';
}

export interface CarouselTemplate {
  id: string;
  ownerId?: string;
  name: string;
  themeStyle: CarouselThemeStyle;
  category: TemplateCategory;
  description: string;
  aspectRatio: AspectRatioKey;
  isBuiltIn: boolean;
  customPaletteOverride?: boolean;
  gradientStops?: GradientColorStop[];
  visualStyle?: CustomThemeVisualStyle;
  palette: {
    background: string;
    surface: string;
    textPrimary: string;
    textSecondary: string;
    accent: string;
    ctaBackground: string;
    ctaText: string;
  };
  fonts: {
    heading: string;
    body: string;
  };
  fontNotes?: {
    headingMatchedFrom?: string;
    bodyMatchedFrom?: string;
  };
  layoutsIncluded: LayoutId[];
  slides: TemplateSlideBlueprint[];
  createdAt: string;
  updatedAt?: string;
}

export type FontFormat = 'ttf' | 'otf' | 'woff' | 'woff2' | 'system' | 'google';

export interface FontRecord {
  id: string;
  name: string;
  family: string;
  category: 'Uploaded' | 'Local System' | 'Google Editorial' | 'Google Sans';
  format: FontFormat;
  dataUrl?: string;
  storagePath?: string;
  licenseNote?: string;
  createdAt: string;
}

export type ContentLibraryCategory =
  | 'Hooks'
  | 'Headlines'
  | 'CTAs'
  | 'Storylines'
  | 'Quotes'
  | 'Educational content'
  | 'Saved scripts'
  | 'Visual references';

export interface ContentLibraryItem {
  id: string;
  category: ContentLibraryCategory;
  title: string;
  content: string;
  tags: string[];
  platform?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoredAsset {
  id: string;
  projectId: string | null;
  type: 'image' | 'logo' | 'svg';
  name: string;
  mimeType: string;
  dataUrl: string;
  width?: number;
  height?: number;
  storagePath?: string;
  createdAt: string;
}

export interface ReferenceImageRecord {
  id: string;
  projectId: string;
  name: string;
  dataUrl: string;
  notes: string;
  extractedPalette?: string[];
  aiAnalysis?: {
    colorPalette: string[];
    typographyStyle: string;
    composition: string;
    spacing: string;
    visualMood: string;
    designDirection: string;
    source: 'vision-ai' | 'local-color-extractor';
  };
  storagePath?: string;
  createdAt: string;
}

export interface ExportHistoryItem {
  id: string;
  projectId: string;
  projectTitle: string;
  format: 'png' | 'jpg' | 'pdf' | 'zip' | 'pptx';
  slideCount: number;
  width: number;
  height: number;
  createdAt: string;
}
