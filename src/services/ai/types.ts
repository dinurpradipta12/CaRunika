import type {
  AIAngleResult,
  AIEvaluationReport,
  AIHookResult,
  AIIdeaResult,
  AIProjectMetaInput,
  AIStorylineStep,
  CanonicalCarouselPayload,
  RewriteStyle,
  VisualDirectionPlan,
} from '@/types/ai';
import type { AIProviderId } from '@/types/settings';

export type AIErrorCode =
  | 'SUPABASE_NOT_CONFIGURED'
  | 'EDGE_NOT_DEPLOYED'
  | 'API_KEY_MISSING'
  | 'QUOTA_EXCEEDED'
  | 'MODEL_UNAVAILABLE'
  | 'PROVIDER_UNREACHABLE'
  | 'INVALID_RESPONSE'
  | 'REQUEST_FAILED';

export class AIProviderError extends Error {
  readonly code: AIErrorCode;
  readonly provider: AIProviderId;
  readonly retryable: boolean;
  readonly suggestedAction: string;

  constructor(options: {
    code: AIErrorCode;
    provider: AIProviderId;
    message: string;
    retryable?: boolean;
    suggestedAction?: string;
  }) {
    super(options.message);
    this.name = 'AIProviderError';
    this.code = options.code;
    this.provider = options.provider;
    this.retryable = options.retryable ?? true;
    this.suggestedAction =
      options.suggestedAction ||
      'Switch to Prompt-Based Mode or verify your provider secret in Supabase Edge Functions.';
  }
}

export interface AIChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface ProviderConnectionStatus {
  provider: AIProviderId;
  configured: boolean;
  available: boolean;
  edgeNotDeployed?: boolean;
  model: string;
  message: string;
}

export interface AIProvider {
  id: AIProviderId;
  label: string;
  checkStatus(model: string): Promise<ProviderConnectionStatus>;
  generateText(prompt: string, systemPrompt?: string, model?: string): Promise<string>;
  chat?(turns: AIChatTurn[], systemPrompt: string, model?: string): Promise<string>;
  generateIdeas(input: AIProjectMetaInput, model?: string): Promise<AIIdeaResult[]>;
  generateAngles(input: AIProjectMetaInput, model?: string): Promise<AIAngleResult[]>;
  generateHooks(input: AIProjectMetaInput, model?: string): Promise<AIHookResult[]>;
  generateStoryline(input: AIProjectMetaInput, model?: string): Promise<AIStorylineStep[]>;
  generateScript(input: AIProjectMetaInput, storyline?: AIStorylineStep[], model?: string): Promise<CanonicalCarouselPayload>;
  rewriteContent(text: string, style: RewriteStyle, tone?: string, model?: string): Promise<string>;
  evaluateContent(payload: CanonicalCarouselPayload, audience?: string, model?: string): Promise<AIEvaluationReport>;
  generateVisualDirection(headline: string, body: string, slideType: string, model?: string): Promise<VisualDirectionPlan>;
  generateCaption(payload: CanonicalCarouselPayload, tone?: string, model?: string): Promise<{ caption: string; hashtags: string[] }>;
  analyzeReferenceImage?(imageDataUrl: string, notes?: string, model?: string): Promise<{
    colorPalette: string[];
    typographyStyle: string;
    composition: string;
    spacing: string;
    visualMood: string;
    designDirection: string;
  }>;
}
