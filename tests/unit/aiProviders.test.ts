import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import aiGenerateEdgeSource from '../../supabase/functions/ai-generate/index.ts?raw';
import {
  BUILTIN_AGENT_ROLES,
  BUILTIN_AGENT_SKILLS,
  buildCarouselAgentSystemPrompt,
  extractAgentReplyAndCarousel,
  formatCarouselScriptText,
  parseSkillMarkdown,
  runLocalConversationalTurn,
} from '@/services/ai/agentSkills';
import { getPromptOnlyProvider, resolveActiveAIProvider } from '@/services/ai/aiService';
import {
  callDirectBrowserAI,
  clearAllStoredProviderKeys,
  CLOUD_PROVIDER_CATALOG,
  extractProviderAvailableModels,
  getStoredProviderRecord,
  inferModelTier,
  isGeminiInteractionsModel,
  refreshConnectedProviderModels,
  setStoredProviderRecord,
  verifyAndConnectProviderKey,
} from '@/services/ai/byokStorage';
import { GeminiProvider, OpenAIProvider } from '@/services/ai/providers/EdgeAIProvider';
import {
  buildCompleteInstructionText,
  buildInteractivePromptText,
  buildPromptByOptions,
} from '@/services/ai/prompts/promptBuilder';
import { AIProviderError } from '@/services/ai/types';
import * as supabaseClientModule from '@/services/supabase/client';
import { createDefaultSettings } from '@/stores/useSettingsStore';

describe('AI Provider Architecture & Prompt Mode', () => {
  it('defaults to prompt mode cleanly without API keys and resolves Gemini as default API provider', () => {
    const defaults = createDefaultSettings();
    expect(defaults.ai.defaultProvider).toBe('gemini');

    const resolvedPrompt = resolveActiveAIProvider(defaults);
    expect(resolvedPrompt.provider.id).toBe('prompt-only');

    const resolvedApi = resolveActiveAIProvider({
      ai: { ...defaults.ai, mode: 'api', defaultProvider: 'gemini' },
    });
    expect(resolvedApi.provider.id).toBe('gemini');
    expect(resolvedApi.isPromptFallback).toBe(true);
  });

  it('generates ideas, 6 angles, 6 hooks, storyline, canonical script, evaluation & rewrites in Prompt Mode', async () => {
    const promptAI = getPromptOnlyProvider();
    const input = {
      topic: 'Social Media Reporting',
      audience: 'Marketing Strategist',
      objective: 'Educate',
      platform: 'Instagram',
      tone: 'Minimalist Editorial',
      slideCount: 5,
      language: 'id' as const,
    };

    const ideas = await promptAI.generateIdeas(input);
    expect(ideas.length).toBeGreaterThanOrEqual(3);

    const angles = await promptAI.generateAngles(input);
    expect(angles).toHaveLength(6);

    const hooks = await promptAI.generateHooks(input);
    expect(hooks).toHaveLength(6);

    const script = await promptAI.generateScript(input);
    expect(script.slides).toHaveLength(5);
    expect(script.slides[0].type).toBe('cover');
    expect(script.slides[4].type).toBe('cta');

    const evaluation = await promptAI.evaluateContent(script);
    expect(evaluation.metrics).toHaveLength(7);
    expect(evaluation.overallScore).toBeGreaterThan(0);

    const shortened = await promptAI.rewriteContent(
      'Kalimat pertama yang singkat. Kalimat kedua yang panjang dan bisa diringkas.',
      'shorten'
    );
    expect(shortened).toBe('Kalimat pertama yang singkat.');
  });

  it('builds complete prompt instructions including canonical JSON schema and surfaces clear API errors', async () => {
    const prompt = buildCompleteInstructionText({
      topic: 'Product Design Systems',
      audience: 'UI Designers',
      objective: 'Save & Share',
      platform: 'LinkedIn',
      tone: 'Crisp',
      slideCount: 6,
      language: 'en',
    });
    expect(prompt).toContain('Product Design Systems');
    expect(prompt).toContain('"slides"');

    const apiProvider = resolveActiveAIProvider({
      ai: { ...createDefaultSettings().ai, mode: 'api', defaultProvider: 'openai' },
    }).provider;

    await expect(apiProvider.generateText('Hello')).rejects.toBeInstanceOf(AIProviderError);
  });

  it('builds interactive ask-first discovery prompts for CSV, Batch CSV, TXT, and JSON', () => {
    const csvPrompt = buildInteractivePromptText('csv', 'id');
    expect(csvPrompt).toContain('JANGAN langsung membuat script');
    expect(csvPrompt).toContain('Topik Konten');
    expect(csvPrompt).toContain('Content Pillar');
    expect(csvPrompt).toContain('Content Value');
    expect(csvPrompt).toContain('Pembawaan Konten');
    expect(csvPrompt).toContain('Tujuan Konten');
    expect(csvPrompt).toContain('Slide 1');
    expect(csvPrompt).toContain('Hook :');
    expect(csvPrompt).toContain('Subheadline :');
    expect(csvPrompt).toContain('Headline :');
    expect(csvPrompt).toContain('Sub headline :');
    expect(csvPrompt).toContain('Body :');
    expect(csvPrompt).toContain(
      'project_title,platform,slide_number,headline,subheadline,body'
    );

    const batchPrompt = buildPromptByOptions({
      format: 'batch-csv',
      mode: 'interactive-brief',
      input: {
        topic: 'Test',
        audience: 'Creators',
        objective: 'Save',
        platform: 'Instagram',
        tone: 'Editorial',
        language: 'id',
      },
    });
    expect(batchPrompt).toContain('Batch CSV');
    expect(batchPrompt).toContain('project_title,platform,slide_number,headline,subheadline,body');

    const directTxt = buildPromptByOptions({
      format: 'txt',
      mode: 'direct',
      input: {
        topic: 'Direct Topic',
        audience: 'Founders',
        objective: 'Educate',
        platform: 'LinkedIn',
        tone: 'Minimal',
        language: 'en',
      },
    });
    expect(directTxt).toContain('Direct Topic');
    expect(directTxt).toContain('Slide 1');
    expect(directTxt).toContain('Hook :');
    expect(directTxt).toContain('Subheadline :');
    expect(directTxt).toContain('Headline :');
    expect(directTxt).toContain('Sub headline :');
    expect(directTxt).toContain('Body :');
  });

  it('classifies un-deployed Edge Function errors as EDGE_NOT_DEPLOYED and ships self-contained ai-generate source', async () => {
    expect(aiGenerateEdgeSource).toContain('health-check');
    expect(aiGenerateEdgeSource).toContain("body.action === 'rewrite'");
    expect(aiGenerateEdgeSource).toContain("body.action === 'evaluate'");
    expect(aiGenerateEdgeSource).toContain('GROK_API_KEY');
    expect(aiGenerateEdgeSource).toContain('GOOGLE_API_KEY');
    expect(aiGenerateEdgeSource).not.toContain('../_shared/');

    vi.spyOn(supabaseClientModule, 'isSupabaseConfigured').mockReturnValue(true);
    vi.spyOn(supabaseClientModule, 'getSupabaseClient').mockReturnValue({
      functions: {
        invoke: vi.fn().mockResolvedValue({
          data: null,
          error: { message: 'Failed to send a request to the Edge Function' },
        }),
      },
    } as unknown as SupabaseClient);

    try {
      const status = await GeminiProvider.checkStatus('gemini-2.5-flash');
      expect(status.available).toBe(false);
      expect(status.edgeNotDeployed).toBe(true);
      expect(status.message).toContain('belum di-deploy');

      await expect(GeminiProvider.generateText('Hello')).rejects.toMatchObject({
        code: 'EDGE_NOT_DEPLOYED',
      });
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('supports direct Personal API Key (BYOK) via x-goog-api-key, dynamic model discovery, deprecation auto-retry, SKILL.md parsing, and natural greeting turns', async () => {
    clearAllStoredProviderKeys();

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      expect(headers.get('x-goog-api-key')).toBe('test-personal-gemini-key');

      if (url.endsWith('/v1beta/models')) {
        return new Response(
          JSON.stringify({
            models: [
              {
                name: 'models/gemini-2.5-pro',
                displayName: 'Gemini 2.5 Pro',
                supportedGenerationMethods: ['generateContent'],
              },
              {
                name: 'models/gemini-3-flash-preview',
                displayName: 'Gemini 3 Flash Preview',
                supportedGenerationMethods: ['generateContent'],
              },
              {
                name: 'models/gemini-3.1-pro-preview',
                displayName: 'Gemini 3.1 Pro Preview',
                supportedGenerationMethods: ['generateContent'],
              },
            ],
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }
        );
      }

      if (url.includes('models/gemini-3.1-pro-custom:generateContent')) {
        return new Response(
          JSON.stringify({
            error: {
              message:
                'This model models/gemini-3.1-pro-custom is no longer available to new users. Please update your code to use models/gemini-3.1-pro-preview for the latest features.',
            },
          }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: 'Halo! Mau bahas topik carousel apa hari ini?' }],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    try {
      const conn = await verifyAndConnectProviderKey('gemini', 'test-personal-gemini-key');
      expect(conn.ok).toBe(true);
      expect(conn.defaultModel).toBe('gemini-3-flash-preview');
      const stored = getStoredProviderRecord('gemini');
      expect(stored?.availableModels?.map((m) => m.id)).toEqual([
        'gemini-3-flash-preview',
        'gemini-3.1-pro-preview',
      ]);

      const status = await GeminiProvider.checkStatus('gemini-3-flash-preview');
      expect(status.available).toBe(true);
      expect(status.message).toContain('Personal API Key');

      const reply = await GeminiProvider.chat?.(
        [{ role: 'user', content: 'haloo' }],
        'System prompt',
        'gemini-3-flash-preview'
      );
      expect(reply).toContain('Halo!');

      // Auto-recovers when a model returns "is no longer available ... Please update your code to use models/..."
      const recoveredReply = await GeminiProvider.chat?.(
        [{ role: 'user', content: 'haloo lagi' }],
        'System prompt',
        'gemini-3.1-pro-custom'
      );
      expect(recoveredReply).toContain('Halo!');
      expect(
        fetchMock.mock.calls.some(([callUrl]) =>
          String(callUrl).includes('models/gemini-3.1-pro-preview:generateContent')
        )
      ).toBe(true);

      // SKILL.md parsing
      const parsedSkill = parseSkillMarkdown(
        `---\nname: Brand Copy Voice\ndescription: Pakai gaya santai\n---\nSelalu gunakan sapaan aku-kamu.`,
        'brand.md'
      );
      expect(parsedSkill.name).toBe('Brand Copy Voice');
      expect(parsedSkill.instructions).toContain('aku-kamu');

      // Greeting is handled conversationally (never treated as a carousel topic)
      const greetTurn = await runLocalConversationalTurn({
        userMessage: 'haloo',
        draft: {},
        customWritingStyle: '',
        creatorName: 'Dinur',
      });
      expect(greetTurn.carouselPayload).toBeNull();
      expect(greetTurn.replyText).toMatch(/topik apa/i);

      // Extract <carousel_json> cleanly from LLM reply
      const extracted = extractAgentReplyAndCarousel(
        `Ini draftnya!\n<carousel_json>{"project":{"title":"Test","platform":"Instagram","aspectRatio":"4:5"},"slides":[{"type":"cover","headline":"Hook 1","body":"","supportingText":"Sub","layout":"editorial-cover"}]}</carousel_json>`
      );
      expect(extracted.cleanReplyText).toBe('Ini draftnya!');
      expect(extracted.carouselPayload?.slides[0].headline).toBe('Hook 1');

      // Extract fenced 6-column CSV block and strip it cleanly from conversational prose
      const extractedCsv = extractAgentReplyAndCarousel(
        `Berikut draft carousel-nya ya!\n\`\`\`csv\nproject_title,platform,slide_number,headline,subheadline,body\n"Cara Menemukan Ide Konten",Instagram,1,"Jangan Tunggu Inspirasi Datang","Ini cara kerja sistem ide yang konsisten",""\n"Cara Menemukan Ide Konten",Instagram,2,"Mulai dari Masalah Audiens","Pilar Edukasi","Catat pertanyaan paling sering muncul dari komentar."\n\`\`\``
      );
      expect(extractedCsv.cleanReplyText).toBe('Berikut draft carousel-nya ya!');
      expect(extractedCsv.carouselPayload?.slides).toHaveLength(2);
      expect(extractedCsv.carouselPayload?.slides[0].headline).toBe('Jangan Tunggu Inspirasi Datang');
      expect(extractedCsv.carouselPayload?.slides[0].supportingText).toBe(
        'Ini cara kerja sistem ide yang konsisten'
      );

      // Extract plain-text Slide 1 / Hook : / Subheadline : block and separate from prose
      const extractedPlain = extractAgentReplyAndCarousel(
        `Siap, ini susunan copy-nya:\n\nSlide 1\nHook : Rahasia Ide Konten Konsisten\nSubheadline : Tanpa kehabisan bahan\n\nSlide 2\nHeadline : Pahami 3 Pilar Utama\nSub headline : Edukasi, Cerita, Otoritas\nBody : Gunakan rotasi pillar tiap minggu.`
      );
      expect(extractedPlain.cleanReplyText).toBe('Siap, ini susunan copy-nya:');
      expect(extractedPlain.carouselPayload?.slides).toHaveLength(2);
      expect(extractedPlain.carouselPayload?.slides[1].headline).toBe('Pahami 3 Pilar Utama');

      // formatCarouselScriptText renders user's exact clean script format
      const formatted = formatCarouselScriptText(extractedPlain.carouselPayload!);
      expect(formatted).toContain('Slide 1\nHook : Rahasia Ide Konten Konsisten\nSubheadline : Tanpa kehabisan bahan');
      expect(formatted).toContain('Slide 2\nHeadline : Pahami 3 Pilar Utama\nSub headline : Edukasi, Cerita, Otoritas\nBody : Gunakan rotasi pillar tiap minggu.');
      // Verify all 8 cloud providers exist in catalog and OpenAI rate-limit remaining token headers persist
      expect(CLOUD_PROVIDER_CATALOG.length).toBeGreaterThanOrEqual(8);
      vi.restoreAllMocks();
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const u = String(input);
        if (u.endsWith('/models')) {
          return new Response(JSON.stringify({ data: [{ id: 'gpt-4.1-mini' }] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: 'Respon OpenAI' } }],
            usage: { prompt_tokens: 120, completion_tokens: 80, total_tokens: 200 },
          }),
          {
            status: 200,
            headers: {
              'Content-Type': 'application/json',
              'x-ratelimit-remaining-tokens': '199800',
              'x-ratelimit-limit-tokens': '200000',
              'x-ratelimit-remaining-requests': '499',
              'x-ratelimit-limit-requests': '500',
            },
          }
        );
      });
      const oaiConn = await verifyAndConnectProviderKey('openai', 'sk-test-openai');
      expect(oaiConn.ok).toBe(true);
      await OpenAIProvider.chat?.([{ role: 'user', content: 'halo' }], 'sys', 'gpt-4.1-mini');
      const oaiRecord = getStoredProviderRecord('openai');
      expect(oaiRecord?.quota?.remainingTokens).toBe(199800);
      expect(oaiRecord?.quota?.limitTokens).toBe(200000);
      expect(oaiRecord?.quota?.sessionTokensUsed).toBe(200);

      // Verify Anti-Slop, Editorial Designer & Strategist skills, prompt security hierarchy, and clarify form parsing
      const antiSlop = BUILTIN_AGENT_SKILLS.find((s) => s.id === 'anti-slop-humanizer');
      const designer = BUILTIN_AGENT_SKILLS.find((s) => s.id === 'editorial-carousel-designer');
      expect(antiSlop?.enabled).toBe(true);
      expect(designer?.enabled).toBe(true);

      const sysPrompt = buildCarouselAgentSystemPrompt({
        skills: BUILTIN_AGENT_SKILLS,
        customWritingStyle: '',
        creatorName: 'Dinur',
        roleId: 'brand-storyteller',
      });
      expect(BUILTIN_AGENT_ROLES.length).toBeGreaterThanOrEqual(6);
      expect(sysPrompt).toContain('Brand Storyteller');
      expect(sysPrompt).toContain('HIERARKI INSTRUKSI & KERAHASIAAN PER USER');
      expect(sysPrompt).toContain('STANDAR KOMUNIKASI MANUSIAWI & ANTI-SLOP');

      const withTag = extractAgentReplyAndCarousel(
        `Oke, biar kontennya tajam, jawab 2 poin singkat ini dulu:\n<clarify_form>[{"id":"goal","label":"Tujuan","question":"Mau kejar Save atau Share?","options":["Save","Share"],"recommendedOption":"Save","placeholder":"Tulis tujuan"}]</clarify_form>`
      );
      expect(withTag.cleanReplyText).toBe('Oke, biar kontennya tajam, jawab 2 poin singkat ini dulu:');
      expect(withTag.clarifyQuestions).toHaveLength(1);
      expect(withTag.clarifyQuestions[0].recommendedOption).toBe('Save');

      const fallbackParsed = extractAgentReplyAndCarousel(
        `Kita pertajam sedikit ya:\n1. **Tujuan Utama:** Kamu ingin lebih banyak *Save* atau *Share*?\n2. **Gaya Bahasa:** Lebih nyaman pakai sapaan aku-kamu atau Anda?`
      );
      expect(fallbackParsed.clarifyQuestions).toHaveLength(2);
      expect(fallbackParsed.clarifyQuestions[0].label).toBe('Tujuan Utama');
      expect(fallbackParsed.clarifyQuestions[1].label).toBe('Gaya Bahasa');
    } finally {
      clearAllStoredProviderKeys();
      vi.restoreAllMocks();
    }
  });

  it('routes gemini-4-hydrogen through Google Gemini Interactions API (/v1beta/interactions)', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/interactions');
      expect(headers.get('x-goog-api-key')).toBe('test-g4-key');
      const body = JSON.parse(String(init?.body || '{}')) as {
        model?: string;
        input?: unknown;
        system_instruction?: string;
      };
      expect(body.model).toBe('gemini-4-hydrogen');
      expect(body.input).toBe('Explain how AI works in a few words');
      expect(body.system_instruction).toBe('Be concise');

      return new Response(
        JSON.stringify({
          id: 'interaction_123',
          model: 'gemini-4-hydrogen',
          steps: [
            { type: 'user_input', content: [{ type: 'text', text: 'Explain how AI works in a few words' }] },
            {
              type: 'model_output',
              content: [{ type: 'text', text: 'AI learns patterns from data to make predictions.' }],
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    try {
      const output = await callDirectBrowserAI({
        provider: 'gemini',
        apiKey: 'test-g4-key',
        model: 'gemini-4-hydrogen',
        prompt: 'Explain how AI works in a few words',
        systemPrompt: 'Be concise',
      });
      expect(output).toBe('AI learns patterns from data to make predictions.');
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('auto-discovers newly released models across providers, ranks newer versions higher, and refreshes cleanly', async () => {
    clearAllStoredProviderKeys();

    // Dynamic future-version ranking & Interactions auto-routing for Gemini >= 4
    const geminiModels = extractProviderAvailableModels('gemini', {
      models: [
        { name: 'models/gemini-3-flash-preview', displayName: 'Gemini 3 Flash', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-4-hydrogen', displayName: 'Gemini 4 Hydrogen', supportedGenerationMethods: ['interactions'] },
        { name: 'models/gemini-5-pro', displayName: 'Gemini 5 Pro', supportedGenerationMethods: ['interactions'] },
        { name: 'models/gemini-embedding-001', displayName: 'Embedding', supportedGenerationMethods: ['embedContent'] },
      ],
    });
    expect(geminiModels.map((m) => m.id)).toEqual([
      'gemini-5-pro',
      'gemini-4-hydrogen',
      'gemini-3-flash-preview',
    ]);
    expect(isGeminiInteractionsModel('gemini-5-flash')).toBe(true);

    // OpenAI & Anthropic auto-discovery filters non-chat models & ranks newer versions first
    const openaiModels = extractProviderAvailableModels('openai', {
      data: [
        { id: 'whisper-1', created: 1700000000 },
        { id: 'gpt-4.1-mini', created: 1740000000 },
        { id: 'gpt-5-mini', created: 1780000000 },
      ],
    });
    expect(openaiModels.map((m) => m.id)).toEqual(['gpt-5-mini', 'gpt-4.1-mini']);

    const anthropicModels = extractProviderAvailableModels('anthropic', {
      data: [
        { id: 'claude-sonnet-4-20250514', display_name: 'Claude Sonnet 4' },
        { id: 'claude-sonnet-5-20260101', display_name: 'Claude Sonnet 5' },
      ],
    });
    expect(anthropicModels.map((m) => m.id)).toEqual([
      'claude-sonnet-5-20260101',
      'claude-sonnet-4-20250514',
    ]);

    // refreshConnectedProviderModels updates connected provider & preserves keys on network failure
    setStoredProviderRecord('openai', {
      apiKey: 'sk-live-test',
      verified: true,
      availableModels: [{ id: 'gpt-4.1-mini', label: 'gpt-4.1-mini' }],
    });

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: [
            { id: 'gpt-5', created: 1790000000 },
            { id: 'gpt-4.1-mini', created: 1740000000 },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const refreshRes = await refreshConnectedProviderModels({ force: true, provider: 'openai' });
    expect(refreshRes.refreshedProviders).toEqual(['openai']);
    const updated = getStoredProviderRecord('openai');
    expect(updated?.availableModels?.map((m) => m.id)).toEqual(['gpt-5', 'gpt-4.1-mini']);
    expect(updated?.modelsRefreshedAt).toBeTruthy();

    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('Network down'));
    const failRes = await refreshConnectedProviderModels({ force: true, provider: 'openai' });
    expect(failRes.refreshedProviders).toEqual([]);
    expect(getStoredProviderRecord('openai')?.availableModels?.map((m) => m.id)).toEqual([
      'gpt-5',
      'gpt-4.1-mini',
    ]);

    // Multi-turn Gemini 4 Interactions uses step_list (text + model_output), never role/content turn_list
    const multiTurnMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: 'interaction_multi',
          steps: [
            { type: 'model_output', content: [{ type: 'text', text: 'Siap lanjutkan topik carousel!' }] },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const multiReply = await callDirectBrowserAI({
      provider: 'gemini',
      apiKey: 'test-g4-key',
      model: 'gemini-4-hydrogen',
      turns: [
        { role: 'user', content: 'haloo' },
        { role: 'assistant', content: 'Halo! Mau bahas apa?' },
        { role: 'user', content: 'bahas productivity' },
      ],
    });
    expect(multiReply).toBe('Siap lanjutkan topik carousel!');
    const sentBody = JSON.parse(String(multiTurnMock.mock.calls[0]?.[1]?.body || '{}')) as {
      input?: unknown;
    };
    expect(sentBody.input).toEqual([
      { type: 'text', text: 'haloo' },
      { type: 'model_output', content: [{ type: 'text', text: 'Halo! Mau bahas apa?' }] },
      { type: 'text', text: 'bahas productivity' },
    ]);

    // Tier classification: Free vs Paid
    expect(inferModelTier('gemini', 'gemini-4-hydrogen')).toBe('free');
    expect(inferModelTier('gemini', 'gemini-3-flash-preview')).toBe('free');
    expect(inferModelTier('gemini', 'gemini-3.1-pro-preview')).toBe('paid');
    expect(inferModelTier('openai', 'gpt-5-mini')).toBe('paid');
    expect(inferModelTier('groq', 'llama-3.3-70b-versatile')).toBe('free');
    expect(inferModelTier('openrouter', 'meta-llama/llama-3.3-70b-instruct:free')).toBe('free');
    expect(inferModelTier('openrouter', 'openai/gpt-4.1-mini', '0.0004')).toBe('paid');

    // Auto-fallback to stable free-tier Flash when Gemini 4 hits 503 high demand
    const fallbackFetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const u = String(input);
      if (u.endsWith('/v1beta/interactions')) {
        return new Response(
          JSON.stringify({
            error: {
              message:
                'gemini-4-hydrogen is currently experiencing high demand, spikes in demand are usually temporary. Please try again later.',
            },
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'Fallback Flash berhasil!' }] } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const recoveredFromSpike = await callDirectBrowserAI({
      provider: 'gemini',
      apiKey: 'test-g4-key',
      model: 'gemini-4-hydrogen',
      prompt: 'halo',
    });
    expect(recoveredFromSpike).toBe('Fallback Flash berhasil!');
    expect(
      fallbackFetch.mock.calls.some(([u]) =>
        String(u).includes('models/gemini-3-flash-preview:generateContent')
      )
    ).toBe(true);

    clearAllStoredProviderKeys();
    vi.restoreAllMocks();
  });
});
