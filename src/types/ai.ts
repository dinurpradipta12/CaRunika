import type { GradientColorStop, LayoutId, SlideType } from './project';

export interface AIProjectMetaInput {
  topic: string;
  audience: string;
  objective: string;
  platform: string;
  niche?: string;
  tone: string;
  angle?: string;
  slideCount?: number;
  visualStyle?: string;
  ctaType?: string;
  language?: 'id' | 'en';
}

export interface AIIdeaResult {
  title: string;
  angle: string;
  direction: string;
  recommendedFormat: string;
}

export interface AIAngleResult {
  angleType: 'Educational' | 'Contrarian' | 'Problem-Solution' | 'Storytelling' | 'Data-Driven' | 'Practical Tutorial';
  title: string;
  thesis: string;
  hookExample: string;
}

export interface AIHookResult {
  hookType: 'Curiosity' | 'Contrarian' | 'Problem-Oriented' | 'Statistical' | 'Storytelling' | 'Direct Statement';
  text: string;
  rationale: string;
}

export interface AIStorylineStep {
  slideNumber: number;
  role: SlideType;
  purpose: string;
  keyMessage: string;
  recommendedLayout: LayoutId;
}

export interface CanonicalSlideInput {
  id: string;
  type: SlideType;
  headline: string;
  body: string;
  supportingText: string;
  visualDirection: string;
  imagePrompt: string;
  layout: LayoutId;
  layoutLocked?: boolean;
  background: string;
  backgroundGradientTo?: string;
  backgroundGradientStops?: GradientColorStop[];
}

export interface CanonicalCarouselPayload {
  project: {
    title: string;
    platform: string;
    aspectRatio: '4:5' | '1:1' | '9:16' | 'custom';
    brandId: string | null;
    totalSlides: number;
  };
  slides: CanonicalSlideInput[];
}

export type RewriteStyle =
  | 'shorten'
  | 'expand'
  | 'simplify'
  | 'professional'
  | 'conversational'
  | 'persuasive'
  | 'change-tone';

export interface AIEvaluationMetric {
  criterion:
    | 'Hook strength'
    | 'Storyline coherence'
    | 'Readability'
    | 'Information density'
    | 'Audience relevance'
    | 'CTA relevance'
    | 'Content redundancy';
  score: number;
  status: 'Good' | 'Needs Attention' | 'Critical Issue';
  feedback: string;
  suggestion: string;
}

export interface AIEvaluationReport {
  overallScore: number;
  summary: string;
  metrics: AIEvaluationMetric[];
  topRecommendations: string[];
}

export interface VisualDirectionPlan {
  visualConcept: string;
  recommendedLayout: LayoutId;
  typographyRecommendation: string;
  colorRecommendation: {
    background: string;
    accent: string;
    text: string;
  };
  imageDirection: string;
  decorativeElements: string[];
  compositionGuidance: string;
}
