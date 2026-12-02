import { validateCanonicalCarousel } from '@/schemas/carouselSchema';
import {
  IdempotencyGuard,
  aiRequestRateLimiter,
  csrfSecurityGuard,
} from '@/lib/infra';
import {
  callDirectBrowserAI,
  DEFAULT_GEMINI_MODEL,
  getStoredProviderKey,
  getStoredProviderRecord,
  verifyAndConnectProviderKey,
} from '@/services/ai/byokStorage';
import { extractJsonFromInput } from '@/services/import/jsonImporter';
import { getSupabaseClient, isSupabaseConfigured } from '@/services/supabase/client';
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
import { buildCompleteInstructionText } from '../prompts/promptBuilder';
import {
  AIProviderError,
  type AIChatTurn,
  type AIProvider,
  type ProviderConnectionStatus,
} from '../types';

export const PROVIDER_MODELS: Record<Exclude<AIProviderId, 'prompt-only'>, string[]> = {
  gemini: ['gemini-4-hydrogen', 'gemini-3-flash-preview', 'gemini-3.1-pro-preview', 'gemini-2.5-flash'],
  openai: ['gpt-4.1-mini', 'gpt-4.1', 'gpt-4o-mini'],
  anthropic: ['claude-sonnet-4-20250514', 'claude-3-7-sonnet-latest', 'claude-3-5-haiku-latest'],
  grok: ['grok-3-mini', 'grok-3-latest', 'grok-2-vision-1212'],
  deepseek: ['deepseek-chat', 'deepseek-reasoner'],
  groq: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'mixtral-8x7b-32768'],
  openrouter: ['openai/gpt-4.1-mini', 'anthropic/claude-sonnet-4', 'google/gemini-2.5-flash'],
  mistral: ['mistral-large-latest', 'mistral-small-latest'],
};

function isEdgeNotDeployedMessage(message: string): boolean {
  return /Failed to send a request to the Edge Function|FunctionsFetchError|Requested function was not found/i.test(
    message
  );
}

function parseJsonResponse<T>(rawText: string, provider: AIProviderId): T {
  const cleaned = extractJsonFromInput(rawText);
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    throw new AIProviderError({
      code: 'INVALID_RESPONSE',
      provider,
      message: `${provider.toUpperCase()} returned malformed JSON that could not be parsed.`,
      retryable: true,
      suggestedAction: 'Retry generation or switch to Prompt-Based Mode.',
    });
  }
}

export class EdgeAIProvider implements AIProvider {
  readonly id: Exclude<AIProviderId, 'prompt-only'>;
  readonly label: string;
  private readonly defaultModel: string;

  constructor(id: Exclude<AIProviderId, 'prompt-only'>, label: string, defaultModel: string) {
    this.id = id;
    this.label = label;
    this.defaultModel = defaultModel;
  }

  private async invokeEdge<T>(
    functionName: 'ai-generate' | 'ai-rewrite' | 'ai-evaluate',
    body: Record<string, unknown>
  ): Promise<T> {
    if (!isSupabaseConfigured()) {
      throw new AIProviderError({
        code: 'SUPABASE_NOT_CONFIGURED',
        provider: this.id,
        message: 'Supabase is not configured. API Mode requires Supabase Edge Functions to protect your API secrets.',
        retryable: false,
        suggestedAction: 'Use Prompt-Based Mode now, or configure VITE_SUPABASE_URL & Edge Function secrets in Settings.',
      });
    }

    const client = getSupabaseClient();
    if (!client) {
      throw new AIProviderError({
        code: 'SUPABASE_NOT_CONFIGURED',
        provider: this.id,
        message: 'Supabase client could not be initialized.',
        retryable: false,
      });
    }

    const isHealthCheck = body.action === 'health-check';
    if (!isHealthCheck) {
      const rate = aiRequestRateLimiter.check(`edge:${this.id}:${functionName}`);
      if (!rate.allowed) {
        throw new AIProviderError({
          code: 'QUOTA_EXCEEDED',
          provider: this.id,
          message: `Batas laju request AI ke ${this.label} tercapai. Tunggu ${Math.max(1, Math.ceil(rate.retryAfterMs / 1000))} detik.`,
          retryable: true,
        });
      }
    }

    const headers = csrfSecurityGuard.buildProtectedHeaders({
      idempotencyKey: isHealthCheck
        ? undefined
        : IdempotencyGuard.generateRequestKey('edge'),
    });

    let responseData: unknown;
    let invokeError: { message?: string; context?: { status?: number } } | null = null;
    try {
      const res = await client.functions.invoke(functionName, { body, headers });
      responseData = res.data;
      invokeError = (res.error as { message?: string; context?: { status?: number } } | null) ?? null;
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : '';
      if (isEdgeNotDeployedMessage(errMsg)) {
        throw new AIProviderError({
          code: 'EDGE_NOT_DEPLOYED',
          provider: this.id,
          message: 'Edge Function "ai-generate" belum di-deploy ke Supabase',
          retryable: true,
          suggestedAction:
            'Buka Settings -> AI & Sync untuk menyalin kode ai-generate ke Supabase Dashboard atau jalankan pnpm run supabase:deploy.',
        });
      }
      throw new AIProviderError({
        code: 'PROVIDER_UNREACHABLE',
        provider: this.id,
        message: errMsg || `Unable to reach ${this.label} via Edge Function.`,
        retryable: true,
      });
    }

    if (invokeError !== null) {
      const msg = invokeError.message || 'Edge Function request failed';
      const status = invokeError.context?.status;
      if (isEdgeNotDeployedMessage(msg) || (status === 404 && !/model/i.test(msg))) {
        throw new AIProviderError({
          code: 'EDGE_NOT_DEPLOYED',
          provider: this.id,
          message: 'Edge Function "ai-generate" belum di-deploy ke Supabase',
          retryable: true,
          suggestedAction:
            'Buka Settings -> AI & Sync untuk menyalin kode ai-generate ke Supabase Dashboard atau jalankan pnpm run supabase:deploy.',
        });
      }
      if (status === 429 || /quota|rate limit|429/i.test(msg)) {
        throw new AIProviderError({
          code: 'QUOTA_EXCEEDED',
          provider: this.id,
          message: `${this.label} quota or rate limit exceeded.`,
          retryable: true,
          suggestedAction: 'Wait briefly, switch AI provider/model, or continue with Prompt-Based Mode.',
        });
      }
      if (/key|secret|unauthorized|401/i.test(msg)) {
        throw new AIProviderError({
          code: 'API_KEY_MISSING',
          provider: this.id,
          message: `${this.label} API key is missing or invalid on the Supabase Edge Function.`,
          retryable: false,
        });
      }
      if (/model|404/i.test(msg)) {
        throw new AIProviderError({
          code: 'MODEL_UNAVAILABLE',
          provider: this.id,
          message: `Selected model is unavailable for ${this.label}.`,
          retryable: false,
        });
      }
      throw new AIProviderError({
        code: 'REQUEST_FAILED',
        provider: this.id,
        message: msg,
        retryable: true,
      });
    }

    if (
      responseData &&
      typeof responseData === 'object' &&
      'error' in responseData &&
      typeof (responseData as { error?: string }).error === 'string'
    ) {
      const errObj = responseData as { error: string; code?: string };
      throw new AIProviderError({
        code: (errObj.code as AIProviderError['code']) || 'REQUEST_FAILED',
        provider: this.id,
        message: errObj.error,
        retryable: errObj.code !== 'API_KEY_MISSING',
      });
    }

    return responseData as T;
  }

  async checkStatus(model: string): Promise<ProviderConnectionStatus> {
    const personalRecord = getStoredProviderRecord(this.id);
    if (personalRecord?.apiKey) {
      if (personalRecord.verified) {
        return {
          provider: this.id,
          configured: true,
          available: true,
          model: model || this.defaultModel,
          message: 'Terhubung langsung (Personal API Key)',
        };
      }
      const verified = await verifyAndConnectProviderKey(this.id, personalRecord.apiKey);
      return {
        provider: this.id,
        configured: true,
        available: verified.ok,
        model: model || this.defaultModel,
        message: verified.ok ? 'Terhubung langsung (Personal API Key)' : verified.message,
      };
    }

    const isEdgeCapable = this.id === 'gemini' || this.id === 'openai' || this.id === 'grok';
    if (!isSupabaseConfigured() || !isEdgeCapable) {
      return {
        provider: this.id,
        configured: false,
        available: false,
        model: model || this.defaultModel,
        message: 'Belum terhubung — masukkan API Key pribadi di Settings.',
      };
    }
    try {
      const res = await this.invokeEdge<{ available: boolean; configured: boolean; message?: string }>('ai-generate', {
        action: 'health-check',
        provider: this.id,
        model: model || this.defaultModel,
      });
      return {
        provider: this.id,
        configured: Boolean(res.configured),
        available: Boolean(res.available),
        model: model || this.defaultModel,
        message: res.message || (res.available ? 'Connected via Supabase Edge Proxy' : 'Secret not configured on server'),
      };
    } catch (err) {
      const edgeNotDeployed =
        err instanceof AIProviderError && err.code === 'EDGE_NOT_DEPLOYED';
      return {
        provider: this.id,
        configured: true,
        available: false,
        edgeNotDeployed,
        model: model || this.defaultModel,
        message: edgeNotDeployed
          ? 'Edge Function ai-generate belum di-deploy'
          : err instanceof Error
            ? err.message
            : 'Unable to reach provider',
      };
    }
  }

  async generateText(prompt: string, systemPrompt?: string, model?: string): Promise<string> {
    const personalKey = getStoredProviderKey(this.id);
    if (personalKey) {
      const text = await callDirectBrowserAI({
        provider: this.id,
        apiKey: personalKey,
        model: model || this.defaultModel,
        prompt,
        systemPrompt,
      });
      if (!text.trim()) {
        throw new AIProviderError({
          code: 'INVALID_RESPONSE',
          provider: this.id,
          message: 'Empty response from AI provider.',
        });
      }
      return text;
    }

    const res = await this.invokeEdge<{ text: string }>('ai-generate', {
      action: 'text',
      provider: this.id,
      model: model || this.defaultModel,
      prompt,
      systemPrompt,
    });
    if (!res?.text) {
      throw new AIProviderError({
        code: 'INVALID_RESPONSE',
        provider: this.id,
        message: 'Empty response from AI provider.',
      });
    }
    return res.text;
  }

  async chat(turns: AIChatTurn[], systemPrompt: string, model?: string): Promise<string> {
    const personalKey = getStoredProviderKey(this.id);
    if (personalKey) {
      const text = await callDirectBrowserAI({
        provider: this.id,
        apiKey: personalKey,
        model: model || this.defaultModel,
        turns,
        systemPrompt,
      });
      if (!text.trim()) {
        throw new AIProviderError({
          code: 'INVALID_RESPONSE',
          provider: this.id,
          message: 'Empty response from AI provider.',
        });
      }
      return text;
    }

    const transcript = turns
      .map((t) => `${t.role === 'assistant' ? 'Assistant' : 'User'}: ${t.content}`)
      .join('\n\n');
    return this.generateText(transcript, systemPrompt, model);
  }

  async generateIdeas(input: AIProjectMetaInput, model?: string): Promise<AIIdeaResult[]> {
    const prompt = `Return a JSON array of 4 objects with keys: title, angle, direction, recommendedFormat.\nTopic: ${input.topic}\nAudience: ${input.audience}\nObjective: ${input.objective}\nPlatform: ${input.platform}\nNiche: ${input.niche || ''}\nTone: ${input.tone}\nLanguage: ${input.language === 'en' ? 'English' : 'Indonesian'}`;
    const text = await this.generateText(prompt, 'Return strictly a valid JSON array.', model);
    return parseJsonResponse<AIIdeaResult[]>(text, this.id);
  }

  async generateAngles(input: AIProjectMetaInput, model?: string): Promise<AIAngleResult[]> {
    const prompt = `Return a JSON array of 6 angle objects for topic "${input.topic}" with keys: angleType (one of Educational, Contrarian, Problem-Solution, Storytelling, Data-Driven, Practical Tutorial), title, thesis, hookExample. Language: ${input.language === 'en' ? 'English' : 'Indonesian'}.`;
    const text = await this.generateText(prompt, 'Return strictly a valid JSON array.', model);
    return parseJsonResponse<AIAngleResult[]>(text, this.id);
  }

  async generateHooks(input: AIProjectMetaInput, model?: string): Promise<AIHookResult[]> {
    const prompt = `Return a JSON array of 6 hook objects for topic "${input.topic}" with keys: hookType (Curiosity, Contrarian, Problem-Oriented, Statistical, Storytelling, Direct Statement), text, rationale. Language: ${input.language === 'en' ? 'English' : 'Indonesian'}.`;
    const text = await this.generateText(prompt, 'Return strictly a valid JSON array.', model);
    return parseJsonResponse<AIHookResult[]>(text, this.id);
  }

  async generateStoryline(input: AIProjectMetaInput, model?: string): Promise<AIStorylineStep[]> {
    const count = input.slideCount || 6;
    const prompt = `Return a JSON array of ${count} storyline steps for "${input.topic}" with keys: slideNumber, role (cover|content|list|quote|comparison|stats|image-text|full-image|cta), purpose, keyMessage, recommendedLayout. Language: ${input.language === 'en' ? 'English' : 'Indonesian'}.`;
    const text = await this.generateText(prompt, 'Return strictly a valid JSON array.', model);
    return parseJsonResponse<AIStorylineStep[]>(text, this.id);
  }

  async generateScript(
    input: AIProjectMetaInput,
    storyline?: AIStorylineStep[],
    model?: string
  ): Promise<CanonicalCarouselPayload> {
    const basePrompt = buildCompleteInstructionText(input);
    const fullPrompt = storyline?.length
      ? `${basePrompt}\n\nFollow this storyline outline:\n${JSON.stringify(storyline, null, 2)}`
      : basePrompt;

    const text = await this.generateText(fullPrompt, 'Return ONLY valid canonical Carousel Studio JSON.', model);
    const raw = parseJsonResponse<unknown>(text, this.id);
    const validated = validateCanonicalCarousel(raw);
    if (!validated.success || !validated.data) {
      throw new AIProviderError({
        code: 'INVALID_RESPONSE',
        provider: this.id,
        message: `Generated script failed schema validation: ${validated.errors[0]?.message || 'invalid structure'}`,
      });
    }
    return validated.data;
  }

  async rewriteContent(text: string, style: RewriteStyle, tone?: string, model?: string): Promise<string> {
    if (getStoredProviderKey(this.id)) {
      const prompt = `Rewrite the following carousel slide copy using style="${style}" and tone="${tone || 'Minimalist editorial'}". Return ONLY the revised text without quotes or commentary.\n\nOriginal:\n${text}`;
      return (await this.generateText(prompt, undefined, model)).trim();
    }

    const res = await this.invokeEdge<{ text: string }>('ai-generate', {
      action: 'rewrite',
      provider: this.id,
      model: model || this.defaultModel,
      text,
      style,
      tone,
    });
    return res.text;
  }

  async evaluateContent(
    payload: CanonicalCarouselPayload,
    audience?: string,
    model?: string
  ): Promise<AIEvaluationReport> {
    if (getStoredProviderKey(this.id)) {
      const prompt = `Evaluate this carousel script for audience "${audience || 'general creators'}".
Return strictly valid JSON matching:
{
  "overallScore": number,
  "summary": "string",
  "metrics": [
    { "criterion": "Hook strength" | "Storyline coherence" | "Readability" | "Information density" | "Audience relevance" | "CTA relevance" | "Content redundancy", "score": number, "status": "Good" | "Needs Attention" | "Critical Issue", "feedback": "string", "suggestion": "string" }
  ],
  "topRecommendations": ["string"]
}

Carousel JSON:
${JSON.stringify(payload)}`;
      const text = await this.generateText(prompt, 'Return strictly valid JSON.', model);
      return parseJsonResponse<AIEvaluationReport>(text, this.id);
    }

    return this.invokeEdge<AIEvaluationReport>('ai-generate', {
      action: 'evaluate',
      provider: this.id,
      model: model || this.defaultModel,
      carousel: payload,
      audience,
    });
  }

  async generateVisualDirection(
    headline: string,
    body: string,
    slideType: string,
    model?: string
  ): Promise<VisualDirectionPlan> {
    const prompt = `Recommend concrete visual direction JSON for slide type "${slideType}". Headline: "${headline}". Body: "${body}". Keys: visualConcept, recommendedLayout (one of editorial-cover, editorial-content, big-typography, numbered-list, quote, comparison, statistics, image-text, full-image, cta-closing), typographyRecommendation, colorRecommendation {background, accent, text}, imageDirection, decorativeElements (string[]), compositionGuidance.`;
    const text = await this.generateText(prompt, 'Return strictly valid JSON.', model);
    return parseJsonResponse<VisualDirectionPlan>(text, this.id);
  }

  async generateCaption(
    payload: CanonicalCarouselPayload,
    tone?: string,
    model?: string
  ): Promise<{ caption: string; hashtags: string[] }> {
    const prompt = `Write an engaging social caption and 5 hashtags for this carousel in JSON {caption, hashtags: string[]}. Tone: ${tone || 'Editorial'}.\nSlides: ${JSON.stringify(payload.slides)}`;
    const text = await this.generateText(prompt, 'Return strictly valid JSON.', model);
    return parseJsonResponse<{ caption: string; hashtags: string[] }>(text, this.id);
  }

  async analyzeReferenceImage(imageDataUrl: string, notes?: string, model?: string) {
    const personalKey = getStoredProviderKey(this.id);
    if (personalKey) {
      const text = await callDirectBrowserAI({
        provider: this.id,
        apiKey: personalKey,
        model: model || this.defaultModel,
        imageDataUrl,
        systemPrompt:
          'Return strictly valid JSON with keys: colorPalette (string[]), typographyStyle, composition, spacing, visualMood, designDirection.',
        prompt: `Analyze this visual design reference image for carousel layout direction. User notes: ${notes || 'None'}`,
      });
      return parseJsonResponse<{
        colorPalette: string[];
        typographyStyle: string;
        composition: string;
        spacing: string;
        visualMood: string;
        designDirection: string;
      }>(text, this.id);
    }

    const res = await this.invokeEdge<{
      colorPalette: string[];
      typographyStyle: string;
      composition: string;
      spacing: string;
      visualMood: string;
      designDirection: string;
    }>('ai-generate', {
      action: 'analyze-image',
      provider: this.id,
      model: model || this.defaultModel,
      imageDataUrl,
      notes,
    });
    return res;
  }
}

export const GeminiProvider = new EdgeAIProvider('gemini', 'Google Gemini', DEFAULT_GEMINI_MODEL);
export const OpenAIProvider = new EdgeAIProvider('openai', 'OpenAI', 'gpt-4.1-mini');
export const AnthropicProvider = new EdgeAIProvider('anthropic', 'Anthropic Claude', 'claude-sonnet-4-20250514');
export const GrokProvider = new EdgeAIProvider('grok', 'xAI Grok', 'grok-3-mini');
export const DeepSeekProvider = new EdgeAIProvider('deepseek', 'DeepSeek', 'deepseek-chat');
export const GroqProvider = new EdgeAIProvider('groq', 'Groq', 'llama-3.3-70b-versatile');
export const OpenRouterProvider = new EdgeAIProvider('openrouter', 'OpenRouter', 'openai/gpt-4.1-mini');
export const MistralProvider = new EdgeAIProvider('mistral', 'Mistral AI', 'mistral-large-latest');
