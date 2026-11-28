import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { saveAs } from 'file-saver';
import {
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
  Copy,
  Download,
  Loader2,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { BUILT_IN_TEMPLATES } from '@/constants/templates';
import { getPromptOnlyProvider, resolveActiveAIProvider } from '@/services/ai/aiService';
import {
  buildPromptByOptions,
  getFormatRulesText,
  type PromptInteractionMode,
  type PromptOutputFormat,
} from '@/services/ai/prompts/promptBuilder';
import { PROVIDER_MODELS } from '@/services/ai/providers/EdgeAIProvider';
import { importCsvText } from '@/services/import/csvImporter';
import { detectImportFormat } from '@/services/import/formatDetector';
import { importJsonCarousel } from '@/services/import/jsonImporter';
import { importTxtScript } from '@/services/import/txtImporter';
import { useBrandsStore } from '@/stores/useBrandsStore';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { useProjectsStore } from '@/stores/useProjectsStore';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { useToastStore } from '@/stores/useToastStore';
import type {
  AIAngleResult,
  AIEvaluationReport,
  AIHookResult,
  AIIdeaResult,
  AIProjectMetaInput,
  AIStorylineStep,
  CanonicalCarouselPayload,
  RewriteStyle,
} from '@/types/ai';
import type { AIProviderId } from '@/types/settings';
import { cn } from '@/utils/cn';

type AITab = 'prompt' | 'ideas' | 'angles' | 'hooks' | 'storyline' | 'script' | 'rewrite' | 'evaluate' | 'shorten';

export default function AIStudioPage() {
  const navigate = useNavigate();
  const settings = useSettingsStore((s) => s.settings);
  const updateSettings = useSettingsStore((s) => s.updateSettings);
  const brands = useBrandsStore((s) => s.brands);
  const addLibraryItem = useLibraryStore((s) => s.addItem);
  const createFromCanonical = useProjectsStore((s) => s.createFromCanonical);
  const pushToast = useToastStore((s) => s.pushToast);

  const [tab, setTab] = useState<AITab>('script');
  const [promptFormat, setPromptFormat] = useState<PromptOutputFormat>('csv');
  const [promptInteractionMode, setPromptInteractionMode] =
    useState<PromptInteractionMode>('interactive-brief');
  const [loading, setLoading] = useState(false);
  const [errorInfo, setErrorInfo] = useState<{ message: string; action: string } | null>(null);

  const [meta, setMeta] = useState<AIProjectMetaInput>({
    topic: 'Social Media Reporting yang Actionable',
    audience: 'Social Media Strategist & Brand Team',
    objective: 'Educate & Drive Saves',
    platform: 'Instagram',
    niche: 'Digital Marketing',
    tone: 'Minimalist Editorial',
    slideCount: 6,
    angle: 'Problem-Solution',
    visualStyle: 'Editorial Minimalist',
    ctaType: 'Save & Share Checklist',
    language: 'id',
  });

  const [ideas, setIdeas] = useState<AIIdeaResult[]>([]);
  const [angles, setAngles] = useState<AIAngleResult[]>([]);
  const [hooks, setHooks] = useState<AIHookResult[]>([]);
  const [storyline, setStoryline] = useState<AIStorylineStep[]>([]);
  const [scriptPayload, setScriptPayload] = useState<CanonicalCarouselPayload | null>(null);
  const [captionResult, setCaptionResult] = useState<{ caption: string; hashtags: string[] } | null>(null);

  const [rewriteInput, setRewriteInput] = useState(
    'Reporting media sosial sering kali hanya berisi kumpulan screenshot grafik tanpa penjelasan mengapa angka tersebut naik atau turun.'
  );
  const [rewriteStyle, setRewriteStyle] = useState<RewriteStyle>('shorten');
  const [rewriteOutput, setRewriteOutput] = useState('');
  const [evalReport, setEvalReport] = useState<AIEvaluationReport | null>(null);
  const [externalJsonPaste, setExternalJsonPaste] = useState('');

  const [selectedBrandId, setSelectedBrandId] = useState(brands[0]?.id || '');

  const activeResolved = resolveActiveAIProvider(settings);

  const runWithFallback = async <T,>(
    fn: () => Promise<T>,
    localFallback: () => Promise<T>,
    onDone: (res: T) => void
  ) => {
    setLoading(true);
    setErrorInfo(null);
    try {
      const res = await fn();
      onDone(res);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Provider request failed.';
      setErrorInfo({
        message,
        action: 'You can retry, switch providers, or generate with Prompt-Based Mode.',
      });
      const fallbackRes = await localFallback();
      onDone(fallbackRes);
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateIdeas = () =>
    void runWithFallback(
      () => activeResolved.provider.generateIdeas(meta, activeResolved.model),
      () => getPromptOnlyProvider().generateIdeas(meta),
      setIdeas
    );

  const handleGenerateAngles = () =>
    void runWithFallback(
      () => activeResolved.provider.generateAngles(meta, activeResolved.model),
      () => getPromptOnlyProvider().generateAngles(meta),
      setAngles
    );

  const handleGenerateHooks = () =>
    void runWithFallback(
      () => activeResolved.provider.generateHooks(meta, activeResolved.model),
      () => getPromptOnlyProvider().generateHooks(meta),
      setHooks
    );

  const handleGenerateStoryline = () =>
    void runWithFallback(
      () => activeResolved.provider.generateStoryline(meta, activeResolved.model),
      () => getPromptOnlyProvider().generateStoryline(meta),
      setStoryline
    );

  const handleGenerateScript = () =>
    void runWithFallback(
      () => activeResolved.provider.generateScript(meta, storyline, activeResolved.model),
      () => getPromptOnlyProvider().generateScript(meta, storyline),
      async (payload) => {
        setScriptPayload(payload);
        const cap = await getPromptOnlyProvider().generateCaption(payload);
        setCaptionResult(cap);
      }
    );

  const handleRewrite = () =>
    void runWithFallback(
      () => activeResolved.provider.rewriteContent(rewriteInput, rewriteStyle, meta.tone, activeResolved.model),
      () => getPromptOnlyProvider().rewriteContent(rewriteInput, rewriteStyle, meta.tone),
      setRewriteOutput
    );

  const handleEvaluate = async () => {
    const target =
      scriptPayload || (await getPromptOnlyProvider().generateScript(meta, storyline));
    if (!scriptPayload) setScriptPayload(target);
    void runWithFallback(
      () => activeResolved.provider.evaluateContent(target, meta.audience, activeResolved.model),
      () => getPromptOnlyProvider().evaluateContent(target),
      setEvalReport
    );
  };

  const handleOpenInEditor = async (payload: CanonicalCarouselPayload) => {
    const brand = brands.find((b) => b.id === selectedBrandId) || null;
    const project = await createFromCanonical(payload, {
      brand,
      template: BUILT_IN_TEMPLATES[0],
    });
    if (captionResult) {
      await useProjectsStore.getState().saveProject({
        ...project,
        caption: captionResult.caption,
        hashtags: captionResult.hashtags,
      });
    }
    pushToast({ title: `Created "${project.title}"`, variant: 'success' });
    navigate(`/editor/${project.id}`);
  };

  const handleImportExternalOutput = () => {
    const clean = externalJsonPaste.trim();
    const detected = detectImportFormat(clean);

    if (detected === 'csv') {
      const csvRes = importCsvText(clean);
      if (csvRes.projects.length === 0) {
        pushToast({
          title: 'CSV parse warning',
          description: csvRes.errors[0]?.message || 'Check CSV columns and quotes.',
          variant: 'error',
        });
        return;
      }
      setScriptPayload(csvRes.projects[0]);
      void handleOpenInEditor(csvRes.projects[0]);
      return;
    }

    if (detected === 'txt') {
      const txtRes = importTxtScript(clean);
      if (!txtRes.data || txtRes.errors.length > 0) {
        pushToast({
          title: 'TXT script error',
          description: txtRes.errors[0]?.message || 'Check SLIDE / HEADLINE formatting.',
          variant: 'error',
        });
        return;
      }
      setScriptPayload(txtRes.data);
      void handleOpenInEditor(txtRes.data);
      return;
    }

    const parsed = importJsonCarousel(clean);
    if (!parsed.data || parsed.errors.length > 0) {
      pushToast({
        title: 'Invalid AI output',
        description: parsed.errors[0]?.message || 'Check CSV, TXT, or JSON formatting.',
        variant: 'error',
      });
      return;
    }
    setScriptPayload(parsed.data);
    void handleOpenInEditor(parsed.data);
  };

  const externalDetectionSummary = useMemo(() => {
    const clean = externalJsonPaste.trim();
    if (!clean) return null;
    const fmt = detectImportFormat(clean);
    if (fmt === 'csv') {
      const res = importCsvText(clean);
      const count = res.projects[0]?.slides.length ?? 0;
      return {
        fmt,
        slideCount: count,
        error: res.projects.length === 0 ? res.errors[0]?.message : undefined,
      };
    }
    if (fmt === 'txt') {
      const res = importTxtScript(clean);
      return {
        fmt,
        slideCount: res.data?.slides.length ?? 0,
        error: !res.data ? res.errors[0]?.message : undefined,
      };
    }
    const res = importJsonCarousel(clean);
    return {
      fmt,
      slideCount: res.data?.slides.length ?? 0,
      error: !res.data ? res.errors[0]?.message : undefined,
    };
  }, [externalJsonPaste]);

  const assembledPrompt = buildPromptByOptions({
    format: promptFormat,
    mode: promptInteractionMode,
    input: meta,
  });
  const formatRulesOnly = getFormatRulesText(promptFormat);

  const copyText = async (txt: string, label: string) => {
    await navigator.clipboard?.writeText(txt);
    pushToast({ title: `Copied ${label}`, variant: 'success' });
  };

  const tabs: Array<{ id: AITab; label: string }> = [
    { id: 'ideas', label: '1. Ideas' },
    { id: 'angles', label: '2. Angles' },
    { id: 'hooks', label: '3. Hooks' },
    { id: 'storyline', label: '4. Storyline' },
    { id: 'script', label: '5. Script Generator' },
    { id: 'rewrite', label: '6. Rewriter' },
    { id: 'evaluate', label: '7. Evaluator' },
    { id: 'shorten', label: '8. Shortener' },
    { id: 'prompt', label: 'Prompt Mode Export' },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 md:p-8">
      {/* Header + Provider Switcher */}
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-5">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--text-primary)]">AI Content Intelligence</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Develop ideas, angles, hooks, storylines, scripts, and evaluations — in API Mode or zero-API Prompt Mode.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-1 text-xs">
            <button
              type="button"
              onClick={() => void updateSettings({ ai: { ...settings.ai, mode: 'prompt' } })}
              className={cn(
                'rounded-lg px-3 py-1 font-medium cursor-pointer',
                settings.ai.mode === 'prompt'
                  ? 'bg-[var(--surface-primary)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)]'
              )}
            >
              Prompt Mode
            </button>
            <button
              type="button"
              onClick={() => void updateSettings({ ai: { ...settings.ai, mode: 'api' } })}
              className={cn(
                'rounded-lg px-3 py-1 font-medium cursor-pointer',
                settings.ai.mode === 'api'
                  ? 'bg-[var(--surface-primary)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)]'
              )}
            >
              API Mode
            </button>
          </div>

          {settings.ai.mode === 'api' ? (
            <select
              aria-label="Select AI Provider"
              value={settings.ai.defaultProvider}
              onChange={(e) =>
                void updateSettings({
                  ai: { ...settings.ai, defaultProvider: e.target.value as AIProviderId },
                })
              }
              className="rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
            >
              <option value="gemini">Google Gemini (Default)</option>
              <option value="openai">OpenAI</option>
              <option value="grok">xAI Grok</option>
              <option value="prompt-only">Prompt-Only Local</option>
            </select>
          ) : null}

          {settings.ai.mode === 'api' && settings.ai.defaultProvider !== 'prompt-only' ? (
            <select
              aria-label="Select AI Model"
              value={settings.ai.models[settings.ai.defaultProvider]}
              onChange={(e) =>
                void updateSettings({
                  ai: {
                    ...settings.ai,
                    models: {
                      ...settings.ai.models,
                      [settings.ai.defaultProvider]: e.target.value,
                    },
                  },
                })
              }
              className="rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
            >
              {PROVIDER_MODELS[settings.ai.defaultProvider].map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          ) : null}
        </div>
      </div>

      {errorInfo ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--warning-color)]/40 bg-[var(--warning-soft)] p-3.5 text-xs text-[var(--warning-color)]">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">{errorInfo.message}</p>
              <p>{errorInfo.action} (Local structured fallback generated below.)</p>
            </div>
          </div>
          <Button
            size="xs"
            variant="outline"
            onClick={() => void updateSettings({ ai: { ...settings.ai, mode: 'prompt' } })}
          >
            Switch to Prompt Mode
          </Button>
        </div>
      ) : null}

      {/* Shared Brief Inputs */}
      <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-5 space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs text-[var(--text-secondary)]">
            Content Topic
            <input
              type="text"
              value={meta.topic}
              onChange={(e) => setMeta({ ...meta, topic: e.target.value })}
              className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
            />
          </label>
          <label className="text-xs text-[var(--text-secondary)]">
            Target Audience
            <input
              type="text"
              value={meta.audience}
              onChange={(e) => setMeta({ ...meta, audience: e.target.value })}
              className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
            />
          </label>
          <label className="text-xs text-[var(--text-secondary)]">
            Objective
            <input
              type="text"
              value={meta.objective}
              onChange={(e) => setMeta({ ...meta, objective: e.target.value })}
              className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
            />
          </label>
          <label className="text-xs text-[var(--text-secondary)]">
            Tone of Voice
            <input
              type="text"
              value={meta.tone}
              onChange={(e) => setMeta({ ...meta, tone: e.target.value })}
              className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
            />
          </label>
          <label className="text-xs text-[var(--text-secondary)]">
            Platform
            <select
              value={meta.platform}
              onChange={(e) => setMeta({ ...meta, platform: e.target.value })}
              className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
            >
              <option value="Instagram">Instagram</option>
              <option value="LinkedIn">LinkedIn</option>
              <option value="TikTok">TikTok</option>
            </select>
          </label>
          <label className="text-xs text-[var(--text-secondary)]">
            Slides Count
            <input
              type="number"
              min={3}
              max={12}
              value={meta.slideCount || 6}
              onChange={(e) => setMeta({ ...meta, slideCount: Number(e.target.value) || 6 })}
              className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
            />
          </label>
          <label className="text-xs text-[var(--text-secondary)]">
            Language
            <select
              value={meta.language || 'id'}
              onChange={(e) => setMeta({ ...meta, language: e.target.value as 'id' | 'en' })}
              className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
            >
              <option value="id">Bahasa Indonesia</option>
              <option value="en">English</option>
            </select>
          </label>
          <label className="text-xs text-[var(--text-secondary)]">
            Target Brand
            <select
              value={selectedBrandId}
              onChange={(e) => setSelectedBrandId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
            >
              <option value="">Default Style</option>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap gap-1.5 border-t border-[var(--border-color)] pt-3">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                'rounded-full px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors',
                tab === t.id
                  ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                  : 'bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]'
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </section>

      {/* Active AI Tab Workspace */}
      <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-5 space-y-4">
        {tab === 'ideas' ? (
          <>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Idea Generator</h2>
              <Button disabled={loading} onClick={handleGenerateIdeas}>
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                Generate Ideas
              </Button>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {ideas.map((idea, i) => (
                <div key={i} className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-4 space-y-2">
                  <Badge tone="accent">{idea.recommendedFormat}</Badge>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">{idea.title}</h3>
                  <p className="text-xs text-[var(--text-secondary)]">{idea.direction}</p>
                  <div className="flex gap-2 pt-1">
                    <Button
                      size="xs"
                      onClick={() => {
                        setMeta({ ...meta, topic: idea.title, angle: idea.angle });
                        setTab('script');
                      }}
                    >
                      Use for Script
                    </Button>
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() =>
                        void addLibraryItem({
                          category: 'Educational content',
                          title: idea.title,
                          content: idea.direction,
                        }).then(() => pushToast({ title: 'Saved idea to Content Library', variant: 'success' }))
                      }
                    >
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      Save
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : null}

        {tab === 'angles' ? (
          <>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Angle Generator (6 Strategic Angles)</h2>
              <Button disabled={loading} onClick={handleGenerateAngles}>
                Generate 6 Angles
              </Button>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {angles.map((a, i) => (
                <div key={i} className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-4 space-y-2">
                  <Badge tone="accent">{a.angleType}</Badge>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">{a.title}</h3>
                  <p className="text-xs text-[var(--text-secondary)]">{a.thesis}</p>
                  <p className="rounded-lg bg-[var(--surface-primary)] p-2 text-[11px] italic text-[var(--text-secondary)]">
                    “{a.hookExample}”
                  </p>
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => {
                      setMeta({ ...meta, angle: a.angleType });
                      setTab('script');
                    }}
                  >
                    Apply Angle
                  </Button>
                </div>
              ))}
            </div>
          </>
        ) : null}

        {tab === 'hooks' ? (
          <>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Hook Generator</h2>
              <Button disabled={loading} onClick={handleGenerateHooks}>
                Generate Hooks
              </Button>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {hooks.map((h, i) => (
                <div key={i} className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-4 space-y-2">
                  <Badge tone="accent">{h.hookType}</Badge>
                  <p className="text-sm font-semibold text-[var(--text-primary)]">{h.text}</p>
                  <p className="text-xs text-[var(--text-secondary)]">{h.rationale}</p>
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() =>
                      void addLibraryItem({
                        category: 'Hooks',
                        title: `${h.hookType}: ${meta.topic}`,
                        content: h.text,
                      }).then(() => pushToast({ title: 'Hook saved to Content Library', variant: 'success' }))
                    }
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    Save Hook
                  </Button>
                </div>
              ))}
            </div>
          </>
        ) : null}

        {tab === 'storyline' ? (
          <>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Storyline Builder</h2>
              <div className="flex gap-2">
                <Button disabled={loading} onClick={handleGenerateStoryline}>
                  Build Storyline
                </Button>
                {storyline.length > 0 ? (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setTab('script');
                      handleGenerateScript();
                    }}
                  >
                    Generate Full Script →
                  </Button>
                ) : null}
              </div>
            </div>
            <div className="space-y-2">
              {storyline.map((step, idx) => (
                <div
                  key={step.slideNumber}
                  className="grid grid-cols-1 gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-3 sm:grid-cols-12 items-center"
                >
                  <span className="sm:col-span-2 text-xs font-semibold">
                    Slide {step.slideNumber} ({step.role})
                  </span>
                  <input
                    type="text"
                    value={step.purpose}
                    onChange={(e) => {
                      const next = [...storyline];
                      next[idx] = { ...step, purpose: e.target.value };
                      setStoryline(next);
                    }}
                    className="sm:col-span-3 rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    value={step.keyMessage}
                    onChange={(e) => {
                      const next = [...storyline];
                      next[idx] = { ...step, keyMessage: e.target.value };
                      setStoryline(next);
                    }}
                    className="sm:col-span-5 rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs"
                  />
                  <Badge tone="neutral" className="sm:col-span-2 justify-center">
                    {step.recommendedLayout}
                  </Badge>
                </div>
              ))}
            </div>
          </>
        ) : null}

        {tab === 'script' ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold">Script Generator</h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Produces canonical structured slides ready to turn directly into an editable Carousel Editor project.
                </p>
              </div>
              <div className="flex gap-2">
                <Button disabled={loading} onClick={handleGenerateScript}>
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  Generate Script
                </Button>
                {scriptPayload ? (
                  <Button variant="secondary" onClick={() => void handleOpenInEditor(scriptPayload)}>
                    Create Carousel &amp; Open Editor
                  </Button>
                ) : null}
              </div>
            </div>

            {scriptPayload ? (
              <div className="space-y-3">
                {scriptPayload.slides.map((s, idx) => (
                  <div
                    key={s.id}
                    className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold">
                        Slide {idx + 1} • {s.type} ({s.layout})
                      </span>
                      <span className="text-[11px] text-[var(--text-muted)]">{s.visualDirection}</span>
                    </div>
                    <input
                      type="text"
                      value={s.headline}
                      onChange={(e) => {
                        const next = [...scriptPayload.slides];
                        next[idx] = { ...s, headline: e.target.value };
                        setScriptPayload({ ...scriptPayload, slides: next });
                      }}
                      className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-1.5 text-sm font-semibold"
                    />
                    <textarea
                      rows={2}
                      value={s.body}
                      onChange={(e) => {
                        const next = [...scriptPayload.slides];
                        next[idx] = { ...s, body: e.target.value };
                        setScriptPayload({ ...scriptPayload, slides: next });
                      }}
                      className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-1.5 text-xs"
                    />
                  </div>
                ))}

                {captionResult ? (
                  <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Generated Social Caption
                      </h3>
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() =>
                          void copyText(
                            `${captionResult.caption}\n\n${captionResult.hashtags.join(' ')}`,
                            'Caption'
                          )
                        }
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Copy Caption
                      </Button>
                    </div>
                    <p className="whitespace-pre-wrap text-xs text-[var(--text-primary)]">{captionResult.caption}</p>
                    <p className="text-xs text-[var(--accent-color)]">{captionResult.hashtags.join(' ')}</p>
                  </div>
                ) : null}
              </div>
            ) : null}
          </>
        ) : null}

        {tab === 'rewrite' || tab === 'shorten' ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold">
                {tab === 'shorten' ? 'Slide Shortener (Original vs Revised)' : 'Script Rewriter'}
              </h2>
              <Button disabled={loading} onClick={handleRewrite}>
                <RefreshCw className="h-4 w-4" />
                {tab === 'shorten' ? 'Shorten Slide Text' : 'Rewrite Text'}
              </Button>
            </div>

            {tab === 'rewrite' ? (
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['shorten', 'Shorten'],
                    ['expand', 'Expand'],
                    ['simplify', 'Simplify'],
                    ['professional', 'More Professional'],
                    ['conversational', 'Conversational'],
                    ['persuasive', 'Persuasive'],
                    ['change-tone', 'Change Tone'],
                  ] as const
                ).map(([st, label]) => (
                  <Button
                    key={st}
                    size="xs"
                    variant={rewriteStyle === st ? 'primary' : 'outline'}
                    onClick={() => setRewriteStyle(st)}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Original Text
                <textarea
                  rows={6}
                  value={rewriteInput}
                  onChange={(e) => setRewriteInput(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] p-3 text-sm"
                />
              </label>

              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Revised Text
                <textarea
                  rows={6}
                  value={rewriteOutput}
                  onChange={(e) => setRewriteOutput(e.target.value)}
                  placeholder="Click Rewrite / Shorten to compare..."
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] p-3 text-sm"
                />
              </label>
            </div>
          </>
        ) : null}

        {tab === 'evaluate' ? (
          <>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Content Evaluator</h2>
              <Button disabled={loading} onClick={() => void handleEvaluate()}>
                Run 7-Point Evaluation
              </Button>
            </div>
            {evalReport ? (
              <div className="space-y-4">
                <div className="flex items-center gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-4">
                  <CheckCircle2 className="h-5 w-5 text-[var(--accent-color)]" />
                  <div>
                    <p className="text-sm font-semibold">Overall Score: {evalReport.overallScore}/100</p>
                    <p className="text-xs text-[var(--text-secondary)]">{evalReport.summary}</p>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {evalReport.metrics.map((m) => (
                    <div key={m.criterion} className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-3.5 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[var(--text-primary)]">{m.criterion}</span>
                        <Badge tone={m.status === 'Good' ? 'success' : m.status === 'Needs Attention' ? 'warning' : 'danger'}>
                          {m.score}/100 • {m.status}
                        </Badge>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)]">{m.feedback}</p>
                      <p className="text-[11px] text-[var(--accent-color)]">Tip: {m.suggestion}</p>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </>
        ) : null}

        {tab === 'prompt' ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">Prompt-Based Mode (Zero-API Workflow)</h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Copy prompt siap pakai ke ChatGPT / Gemini / Claude / Grok. Pilih mode interaktif agar AI menanyakan topik, pillar, value, pembawaan &amp; tujuan sebelum menulis output.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => void copyText(assembledPrompt, `Prompt (${promptFormat.toUpperCase()})`)}
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy Prompt ({promptFormat.toUpperCase()})
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void copyText(formatRulesOnly, `${promptFormat.toUpperCase()} Format Rules`)}
                >
                  Copy Format Rules
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    const blob = new Blob([assembledPrompt], { type: 'text/plain;charset=utf-8' });
                    saveAs(blob, `carousel-studio-prompt-${promptFormat}.txt`);
                  }}
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Prompt TXT
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-3.5 sm:grid-cols-2">
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Gaya Prompt
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    size="xs"
                    variant={promptInteractionMode === 'interactive-brief' ? 'primary' : 'outline'}
                    onClick={() => setPromptInteractionMode('interactive-brief')}
                  >
                    AI Bertanya Dulu (Brief Interaktif)
                  </Button>
                  <Button
                    size="xs"
                    variant={promptInteractionMode === 'direct' ? 'primary' : 'outline'}
                    onClick={() => setPromptInteractionMode('direct')}
                  >
                    Langsung Generate dari Form
                  </Button>
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Format Output AI (Siap Import)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['csv', 'CSV'],
                      ['batch-csv', 'Batch CSV'],
                      ['txt', 'TXT'],
                      ['json', 'JSON'],
                    ] as const
                  ).map(([fmtId, label]) => (
                    <Button
                      key={fmtId}
                      size="xs"
                      variant={promptFormat === fmtId ? 'primary' : 'outline'}
                      onClick={() => setPromptFormat(fmtId)}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
              </div>
            </div>

            <textarea
              readOnly
              rows={11}
              aria-label="Generated AI prompt preview"
              value={assembledPrompt}
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-3 font-mono text-xs text-[var(--text-primary)]"
            />

            <div className="space-y-2 border-t border-[var(--border-color)] pt-4">
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                Paste Output AI (CSV / TXT / JSON) → Langsung Buka di Carousel Editor
              </p>
              <textarea
                rows={6}
                value={externalJsonPaste}
                onChange={(e) => setExternalJsonPaste(e.target.value)}
                placeholder="Tempel hasil CSV, TXT, atau JSON dari ChatGPT / Gemini / Claude / Grok di sini..."
                className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] p-3 font-mono text-xs"
              />
              {externalDetectionSummary ? (
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Detected:{' '}
                  <strong className="text-[var(--text-primary)]">
                    {externalDetectionSummary.fmt.toUpperCase()}
                  </strong>{' '}
                  •{' '}
                  {externalDetectionSummary.error
                    ? externalDetectionSummary.error
                    : `${externalDetectionSummary.slideCount} slides ready to import`}
                </p>
              ) : null}
              <Button disabled={!externalJsonPaste.trim()} onClick={handleImportExternalOutput}>
                Import &amp; Open Editor
              </Button>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
