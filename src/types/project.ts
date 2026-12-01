import type { PipelineStage } from './pipeline';

export type AspectRatioKey = '4:5' | '1:1' | '9:16' | 'custom';

export type CarouselThemeStyle =
  | 'minimalis-manrope'
  | 'monochrome-ink'
  | 'obsidian-swiss'
  | 'aura-gradient'
  | 'espresso-highlight'
  | 'editorial-ivory'
  | 'cobalt-blueprint'
  | 'terracotta-warm'
  | 'sage-minimal'
  | 'midnight-neon'
  | 'crimson-press'
  | 'soft-card-editorial';

export type LayoutId =
  | 'editorial-cover'
  | 'editorial-content'
  | 'big-typography'
  | 'numbered-list'
  | 'quote'
  | 'comparison'
  | 'statistics'
  | 'image-text'
  | 'full-image'
  | 'cta-closing';

export type SlideType =
  | 'cover'
  | 'content'
  | 'list'
  | 'quote'
  | 'comparison'
  | 'stats'
  | 'image-text'
  | 'full-image'
  | 'cta';

export type ProjectStatus = 'draft' | 'in-progress' | 'ready' | 'archived';

export type SyncStatus = 'local-only' | 'pending' | 'syncing' | 'synced' | 'conflict' | 'failed';

export type ElementType = 'text' | 'heading' | 'paragraph' | 'rect' | 'circle' | 'line' | 'divider' | 'image' | 'logo' | 'svg' | 'adjustment';

export interface ElementShadow {
  enabled: boolean;
  color: string;
  blur: number;
  offsetX: number;
  offsetY: number;
}

export interface ElementFilters {
  brightness?: number; // -1 to 1
  contrast?: number; // -1 to 1
  saturation?: number; // -1 to 1
  blur?: number; // 0 to 1
  grayscale?: boolean;
  sepia?: boolean;
  tintColor?: string;
  tintOpacity?: number; // 0 to 1
}

export type AdjustmentKind =
  | 'brightness-contrast'
  | 'hue-saturation'
  | 'color-tint'
  | 'vignette'
  | 'blur-grain';

export interface BaseSlideElement {
  id: string;
  type: ElementType;
  name: string;
  role?: 'headline' | 'body' | 'supporting' | 'kicker' | 'badge' | 'brand' | 'decor' | 'media';
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  zIndex: number;
  locked: boolean;
  hidden: boolean;
  groupId?: string;
  groupName?: string;
  clipToElementId?: string;
  blendMode?: GlobalCompositeOperation;
  shadow?: ElementShadow;
  filters?: ElementFilters;
}

export interface TextSlideElement extends BaseSlideElement {
  type: 'text' | 'heading' | 'paragraph';
  text: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  italic: boolean;
  underline: boolean;
  textAlign: 'left' | 'center' | 'right' | 'justify';
  lineHeight: number;
  letterSpacing: number;
  color: string;
  backgroundColor?: string;
  textTransform: 'none' | 'uppercase' | 'lowercase' | 'capitalize';
  strokeColor?: string;
  strokeWidth?: number;
  padding?: number;
  borderRadius?: number;
}

export interface ShapeSlideElement extends BaseSlideElement {
  type: 'rect' | 'circle' | 'line' | 'divider';
  fill: string;
  stroke: string;
  strokeWidth: number;
  borderRadius: number;
  dashArray?: number[];
}

export interface ImageSlideElement extends BaseSlideElement {
  type: 'image' | 'logo';
  src: string;
  assetId?: string;
  fit: 'cover' | 'contain';
  borderRadius: number;
  stroke?: string;
  strokeWidth?: number;
}

export interface SvgSlideElement extends BaseSlideElement {
  type: 'svg';
  svgContent: string;
  fill: string;
  stroke?: string;
}

export interface AdjustmentSlideElement extends BaseSlideElement {
  type: 'adjustment';
  adjustmentKind: AdjustmentKind;
  intensity: number; // -1 to 1 or 0 to 1
  tintColor?: string;
}

export type SlideElement =
  | TextSlideElement
  | ShapeSlideElement
  | ImageSlideElement
  | SvgSlideElement
  | AdjustmentSlideElement;

export interface SlideBackground {
  type: 'solid' | 'gradient';
  color: string;
  gradientTo?: string;
  gradientAngle?: number;
}

export interface GradientColorStop {
  offset: number;
  color: string;
}

export interface Slide {
  id: string;
  type: SlideType;
  headline: string;
  body: string;
  supportingText: string;
  visualDirection: string;
  imagePrompt: string;
  layout: LayoutId;
  background: string;
  backgroundGradientTo?: string;
  backgroundGradientStops?: GradientColorStop[];
  backgroundAngle?: number;
  notes?: string;
  elements: SlideElement[];
}

export interface BrandSnapshot {
  id: string;
  ownerId?: string;
  name: string;
  handle?: string;
  niche?: string;
  logoDataUrl?: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  headingFont: string;
  bodyFont: string;
  toneOfVoice: string;
  targetAudience: string;
  description: string;
  visualGuidelines: string;
  products?: string[];
  forbiddenWords?: string[];
  contentPillars?: string[];
  defaultTemplateId?: string;
  footerText?: string;
  customWritingStyle?: string;
}

export interface ProjectExportPreferences {
  format: 'png' | 'jpg' | 'pdf' | 'zip';
  jpgQuality: number;
  includeProjectJsonInZip: boolean;
  filenamePrefix: string;
}

export type FooterBrandingAlign = 'left' | 'center' | 'right';
export type BrandLogoPlacement = 'top-right' | 'top-center' | 'top-left' | 'footer';

export interface DeckBrandingConfig {
  footerText?: string;
  footerAlign?: FooterBrandingAlign;
  showLogo?: boolean;
  logoDataUrl?: string;
  logoWidth?: number;
  logoHeight?: number;
  logoPlacement?: BrandLogoPlacement;
}

export interface Project {
  id: string;
  ownerId?: string;
  title: string;
  platform: string;
  aspectRatio: AspectRatioKey;
  width: number;
  height: number;
  brandId: string | null;
  brandSnapshot?: BrandSnapshot | null;
  templateId?: string | null;
  themeStyle?: CarouselThemeStyle;
  deckBranding?: DeckBrandingConfig;
  status: ProjectStatus;
  pipelineStage?: PipelineStage;
  scheduledDate?: string;
  clientName?: string;
  reviewShareToken?: string;
  thumbnailDataUrl?: string;
  slides: Slide[];
  caption?: string;
  hashtags?: string[];
  exportPreferences: ProjectExportPreferences;
  createdAt: string;
  updatedAt: string;
  cloudUpdatedAt?: string;
  syncStatus: SyncStatus;
}

export interface ProjectVersion {
  id: string;
  projectId: string;
  versionNumber: number;
  label: string;
  projectSnapshot: Project;
  createdAt: string;
}
