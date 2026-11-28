import { getStoredProviderKey } from '@/services/ai/byokStorage';
import { isSupabaseConfigured } from '@/services/supabase/client';
import type { AIProviderId, AppSettings } from '@/types/settings';
import {
  AnthropicProvider,
  DeepSeekProvider,
  GeminiProvider,
  GrokProvider,
  GroqProvider,
  MistralProvider,
  OpenAIProvider,
  OpenRouterProvider,
} from './providers/EdgeAIProvider';
import { PromptOnlyProvider } from './providers/PromptOnlyProvider';
import type { AIProvider } from './types';

const promptOnly = new PromptOnlyProvider();

export const AI_PROVIDER_REGISTRY: Record<AIProviderId, AIProvider> = {
  gemini: GeminiProvider,
  openai: OpenAIProvider,
  anthropic: AnthropicProvider,
  grok: GrokProvider,
  deepseek: DeepSeekProvider,
  groq: GroqProvider,
  openrouter: OpenRouterProvider,
  mistral: MistralProvider,
  'prompt-only': promptOnly,
};

export function resolveActiveAIProvider(settings: Pick<AppSettings, 'ai'>): {
  provider: AIProvider;
  model: string;
  isPromptFallback: boolean;
} {
  if (settings.ai.mode === 'prompt' || settings.ai.defaultProvider === 'prompt-only') {
    return {
      provider: promptOnly,
      model: 'local-structured-engine',
      isPromptFallback: false,
    };
  }

  const chosenId = settings.ai.defaultProvider || 'gemini';
  const hasPersonalKey = Boolean(getStoredProviderKey(chosenId));
  if (!hasPersonalKey && !isSupabaseConfigured()) {
    return {
      provider: AI_PROVIDER_REGISTRY[chosenId],
      model: settings.ai.models[chosenId],
      isPromptFallback: true,
    };
  }

  const model = settings.ai.models[chosenId] || 'gemini-3-flash-preview';

  return {
    provider: AI_PROVIDER_REGISTRY[chosenId],
    model,
    isPromptFallback: false,
  };
}

export function getPromptOnlyProvider(): PromptOnlyProvider {
  return promptOnly;
}
