import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import {
  Check,
  Copy,
  FileCode,
  FileSpreadsheet,
  Lock,
  Palette,
  Sparkles,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { SlideCanvasPreviewImg } from '@/components/common/SlideCanvasPreviewImg';
import { resolveCanvasDimensions } from '@/constants/dimensions';
import { resolveThemeSlideAppearance } from '@/constants/templates';
import { buildLayoutElements } from '@/features/templates/layoutEngine';
import {
  ensureGoogleFontLoaded,
  resolveMatchingGoogleFont,
} from '@/services/fonts/fontService';
import {
  ALL_CAROUSEL_THEME_STYLES,
  CUSTOM_THEME_CSV_SAMPLE,
  CUSTOM_THEME_JSON_SAMPLE,
  buildCustomThemeAiExtractionPrompt,
  buildStandardThemeSlides,
  estimateCompactPayloadBytes,
  exportCustomThemeToCsv,
  exportCustomThemeToJson,
  parseCustomThemeFromCsv,
  parseCustomThemeFromJson,
  type FontMatchInfo,
} from '@/services/themes/customThemeService';
import { useCustomThemesStore } from '@/stores/useCustomThemesStore';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { useToastStore } from '@/stores/useToastStore';
import type {
  CarouselTemplate,
  CustomThemeVisualStyle,
  TemplateCategory,
} from '@/types/domain';
import type { AspectRatioKey, CarouselThemeStyle, Slide } from '@/types/project';
import { cn } from '@/utils/cn';
import { generateSlideThumbnailSvg } from '@/utils/thumbnail';

export type CustomThemeModalTab = 'prompt' | 'json' | 'csv';

interface CustomThemeImportModalProps {
  open: boolean;
  initialTab?: CustomThemeModalTab;
  editingTemplate?: CarouselTemplate | null;
  onClose: () => void;
  onSaved?: (template: CarouselTemplate, openInEditor: boolean) => void;
}

const PALETTE_FIELDS: Array<{ key: keyof CarouselTemplate['palette']; label: string }> = [
  { key: 'background', label: 'Background' },
  { key: 'surface', label: 'Surface / Card' },
  { key: 'textPrimary', label: 'Teks Utama' },
  { key: 'textSecondary', label: 'Teks Sekunder' },
  { key: 'accent', label: 'Aksen' },
  { key: 'ctaBackground', label: 'CTA Bg' },
  { key: 'ctaText', label: 'CTA Teks' },
];

const CATEGORIES: TemplateCategory[] = [
  'Editorial Minimalist',
  'Educational',
  'Corporate',
  'Pastel Modern',
  'Typography Focus',
  'Data & Statistics',
  'Storytelling',
  'Comparison',
  'Listicle',
  'Quote',
  'Tutorial',
];

export function CustomThemeImportModal({
  open,
  initialTab = 'prompt',
  editingTemplate = null,
  onClose,
  onSaved,
}: CustomThemeImportModalProps) {
  const saveCustomTheme = useCustomThemesStore((s) => s.saveCustomTheme);
  const displayName = useSettingsStore((s) => s.settings.displayName);
  const pushToast = useToastStore((s) => s.pushToast);

  const [tab, setTab] = useState<CustomThemeModalTab>(initialTab);
  const [promptFormat, setPromptFormat] = useState<'json' | 'csv'>('json');
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const [jsonInput, setJsonInput] = useState('');
  const [csvInput, setCsvInput] = useState('');
  const [parseError, setParseError] = useState<string | null>(null);
  const [fontMatches, setFontMatches] = useState<FontMatchInfo[]>([]);
  const [draft, setDraft] = useState<CarouselTemplate | null>(null);
  const [fontReadyTick, setFontReadyTick] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!draft) return;
    let alive = true;
    void Promise.all([
      ensureGoogleFontLoaded(draft.fonts.heading),
      ensureGoogleFontLoaded(draft.fonts.body),
    ]).then(() => {
      if (alive) setFontReadyTick((t) => t + 1);
    });
    return () => {
      alive = false;
    };
  }, [draft?.fonts.heading, draft?.fonts.body]);

  useEffect(() => {
    if (!open) return;
    setParseError(null);
    setCopiedPrompt(false);
    if (editingTemplate) {
      setTab('json');
      setDraft(editingTemplate);
      setJsonInput(exportCustomThemeToJson(editingTemplate));
      setCsvInput(exportCustomThemeToCsv(editingTemplate));
      setFontMatches([]);
      void ensureGoogleFontLoaded(editingTemplate.fonts.heading);
      void ensureGoogleFontLoaded(editingTemplate.fonts.body);
      return;
    }

    setTab(initialTab);
    setDraft(null);
    setJsonInput('');
    setCsvInput('');
    setFontMatches([]);
  }, [open, initialTab, editingTemplate]);

  const parseJsonCore = (raw: string) => {
    try {
      const res = parseCustomThemeFromJson(raw);
      const nextTemplate = editingTemplate
        ? { ...res.template, id: editingTemplate.id, createdAt: editingTemplate.createdAt }
        : res.template;
      setDraft(nextTemplate);
      setFontMatches(res.fontMatches);
      setParseError(null);
      void ensureGoogleFontLoaded(nextTemplate.fonts.heading);
      void ensureGoogleFontLoaded(nextTemplate.fonts.body);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Format JSON tidak valid.');
    }
  };

  const parseCsvCore = (raw: string) => {
    try {
      const res = parseCustomThemeFromCsv(raw);
      const nextTemplate = editingTemplate
        ? { ...res.template, id: editingTemplate.id, createdAt: editingTemplate.createdAt }
        : res.template;
      setDraft(nextTemplate);
      setFontMatches(res.fontMatches);
      setParseError(null);
      void ensureGoogleFontLoaded(nextTemplate.fonts.heading);
      void ensureGoogleFontLoaded(nextTemplate.fonts.body);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Format CSV tidak valid.');
    }
  };

  const runJsonParse = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      setJsonInput(raw);
      setDraft(null);
      setParseError(null);
      setFontMatches([]);
      return;
    }
    // Auto-detect CSV pasted inside JSON tab
    const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (!trimmed.includes('{') && lines.length >= 2 && lines[0].includes(',')) {
      setTab('csv');
      setCsvInput(raw);
      parseCsvCore(raw);
      return;
    }
    setJsonInput(raw);
    parseJsonCore(raw);
  };

  const runCsvParse = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      setCsvInput(raw);
      setDraft(null);
      setParseError(null);
      setFontMatches([]);
      return;
    }
    // Auto-detect JSON pasted inside CSV tab
    if (/^(?:```json\s*)?\{/i.test(trimmed)) {
      setTab('json');
      setJsonInput(raw);
      parseJsonCore(raw);
      return;
    }
    setCsvInput(raw);
    parseCsvCore(raw);
  };

  const handleFileUpload = (mode: 'json' | 'csv') => (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      if (mode === 'json') {
        setTab('json');
        runJsonParse(content);
      } else {
        setTab('csv');
        runCsvParse(content);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const updateDraftPatch = (updater: (prev: CarouselTemplate) => CarouselTemplate) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      return {
        ...next,
        slides: buildStandardThemeSlides(next.palette, next.gradientStops),
      };
    });
  };

  const previewThumbnails = useMemo(() => {
    if (!draft) return [];
    const dims = resolveCanvasDimensions(draft.aspectRatio);
    return draft.slides.slice(0, 4).map((spec, idx) => {
      const appearance = resolveThemeSlideAppearance(
        draft.themeStyle,
        spec.layout,
        idx,
        draft.palette,
        {
          customPaletteOverride: true,
          gradientStops: draft.gradientStops,
        }
      );
      const slide: Slide = {
        id: `custom-prev-${idx}`,
        type: spec.type,
        headline: spec.headline,
        body: spec.body,
        supportingText: spec.supportingText,
        visualDirection: spec.visualDirection,
        imagePrompt: '',
        layout: spec.layout,
        ...appearance,
        elements: [],
      };
      const elements = buildLayoutElements(slide, {
        width: dims.width,
        height: dims.height,
        slideIndex: idx,
        totalSlides: draft.slides.length,
        palette: draft.palette,
        headingFont: draft.fonts.heading,
        bodyFont: draft.fonts.body,
        themeStyle: draft.themeStyle,
        customPaletteOverride: true,
        customVisualStyle: draft.visualStyle,
        brandName: displayName || 'Creator',
        authorName: displayName || 'Creator',
        projectTitle: draft.name,
      });
      const builtSlide: Slide = { ...slide, elements };
      return {
        key: `${spec.layout}-${idx}`,
        layout: spec.layout,
        width: dims.width,
        height: dims.height,
        slide: builtSlide,
        fallbackSvgUrl: generateSlideThumbnailSvg(builtSlide, dims.width, dims.height, 240),
      };
    });
  }, [draft, displayName]);

  const compactBytes = useMemo(
    () => (draft ? estimateCompactPayloadBytes(draft) : 0),
    [draft]
  );

  const aiPromptText = useMemo(
    () => buildCustomThemeAiExtractionPrompt(promptFormat),
    [promptFormat]
  );

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(aiPromptText);
      setCopiedPrompt(true);
      pushToast({
        title: `Prompt Ekstraksi ${promptFormat.toUpperCase()} disalin`,
        description: 'Kirim gambar referensi + paste prompt ini ke Gemini, ChatGPT, atau Claude.',
        variant: 'success',
      });
      window.setTimeout(() => setCopiedPrompt(false), 2000);
    } catch {
      pushToast({
        title: 'Gagal menyalin otomatis',
        description: 'Silakan blok dan salin teks prompt secara manual.',
        variant: 'info',
      });
    }
  };

  const handleSave = async (openInEditor: boolean) => {
    if (!draft) return;
    setSaving(true);
    try {
      const headingRes = resolveMatchingGoogleFont(draft.fonts.heading);
      const bodyRes = resolveMatchingGoogleFont(draft.fonts.body);
      const prepared: CarouselTemplate = {
        ...draft,
        isBuiltIn: false,
        customPaletteOverride: true,
        fonts: {
          heading: headingRes.family,
          body: bodyRes.family,
        },
        slides: buildStandardThemeSlides(draft.palette, draft.gradientStops),
      };
      const res = await saveCustomTheme(prepared);
      pushToast({
        title: `Tema "${res.template.name}" disimpan ke My Themes`,
        description: res.cloudSynced
          ? `Privat per akun & tersinkronisasi ke Supabase (${res.compactBytes} bytes).`
          : `Tersimpan lokal privat (${res.compactBytes} bytes).${res.cloudError ? ` Cloud: ${res.cloudError}` : ''}`,
        variant: 'success',
      });
      onSaved?.(res.template, openInEditor);
      onClose();
    } catch (err) {
      pushToast({
        title: 'Gagal menyimpan tema',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan.',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Buat & Import Tema Privat"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-[var(--border-color)] bg-[var(--surface-primary)] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-color)] px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="accent">
                <Lock className="mr-1 h-3 w-3" /> Privat • Khusus Pro
              </Badge>
              {compactBytes > 0 ? (
                <Badge tone="neutral">Ukuran DB: ~{compactBytes} bytes</Badge>
              ) : null}
            </div>
            <h2 className="mt-1 text-lg font-bold text-[var(--text-primary)]">
              {editingTemplate ? `Edit Tema: ${editingTemplate.name}` : 'Buat / Import Tema Pribadi'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-color)] text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-color)] bg-[var(--surface-secondary)]/60 px-5 py-2.5 text-xs">
          <button
            type="button"
            onClick={() => setTab('prompt')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-medium transition-colors cursor-pointer',
              tab === 'prompt'
                ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)] font-semibold'
                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]'
            )}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>1. Prompt AI (Dari Gambar)</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('json')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-medium transition-colors cursor-pointer',
              tab === 'json'
                ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)] font-semibold'
                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]'
            )}
          >
            <FileCode className="h-3.5 w-3.5" />
            <span>2. Upload / Paste JSON</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('csv')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-medium transition-colors cursor-pointer',
              tab === 'csv'
                ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)] font-semibold'
                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]'
            )}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>3. Upload / Paste CSV</span>
          </button>
        </div>

        {/* Body */}
        <div className="cs-scroller flex-1 space-y-4 overflow-y-auto p-5">
          {tab === 'prompt' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-3">
                  <p className="text-[11px] font-bold text-[var(--editorial-highlight)]">
                    Langkah 1
                  </p>
                  <p className="mt-0.5 text-xs font-semibold text-[var(--text-primary)]">
                    Kirim Gambar ke AI
                  </p>
                  <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                    Upload screenshot desain/carousel referensi ke Gemini, ChatGPT, atau Claude.
                  </p>
                </div>
                <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-3">
                  <p className="text-[11px] font-bold text-[var(--editorial-highlight)]">
                    Langkah 2
                  </p>
                  <p className="mt-0.5 text-xs font-semibold text-[var(--text-primary)]">
                    Paste Prompt Ekstraktor
                  </p>
                  <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                    AI otomatis mengekstrak warna hex, gradasi, gaya layout, & Google Fonts terdekat.
                  </p>
                </div>
                <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-3">
                  <p className="text-[11px] font-bold text-[var(--editorial-highlight)]">
                    Langkah 3
                  </p>
                  <p className="mt-0.5 text-xs font-semibold text-[var(--text-primary)]">
                    Import & Langsung Edit
                  </p>
                  <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                    Tempel hasilnya di tab JSON / CSV — font otomatis dimuat & bisa langsung diedit!
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setPromptFormat('json')}
                    className={cn(
                      'rounded-lg px-3 py-1 font-medium cursor-pointer',
                      promptFormat === 'json'
                        ? 'bg-[var(--surface-primary)] text-[var(--text-primary)] shadow-xs'
                        : 'text-[var(--text-secondary)]'
                    )}
                  >
                    Output JSON (Direkomendasikan)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPromptFormat('csv')}
                    className={cn(
                      'rounded-lg px-3 py-1 font-medium cursor-pointer',
                      promptFormat === 'csv'
                        ? 'bg-[var(--surface-primary)] text-[var(--text-primary)] shadow-xs'
                        : 'text-[var(--text-secondary)]'
                    )}
                  >
                    Output CSV
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" onClick={() => void handleCopyPrompt()}>
                    {copiedPrompt ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedPrompt ? 'Tersalin!' : 'Salin Prompt AI'}</span>
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => setTab(promptFormat)}
                  >
                    <span>Lanjut Paste {promptFormat.toUpperCase()} →</span>
                  </Button>
                </div>
              </div>

              <pre className="cs-scroller max-h-64 overflow-y-auto whitespace-pre-wrap rounded-2xl border border-[var(--border-color)] bg-[var(--app-background)] p-4 font-mono text-[11px] leading-relaxed text-[var(--text-primary)]">
                {aiPromptText}
              </pre>
            </div>
          ) : null}

          {tab === 'json' || tab === 'csv' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-[var(--text-secondary)]">
                  {tab === 'json'
                    ? 'Upload file .json atau tempel output JSON dari AI di bawah ini.'
                    : 'Upload file .csv atau tempel output CSV (header+baris atau key,value) di bawah ini.'}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      tab === 'json'
                        ? runJsonParse(CUSTOM_THEME_JSON_SAMPLE)
                        : runCsvParse(CUSTOM_THEME_CSV_SAMPLE)
                    }
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    <span>Isi Contoh</span>
                  </Button>
                  <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)]">
                    <Upload className="h-3.5 w-3.5" />
                    <span>Upload .{tab}</span>
                    <input
                      type="file"
                      accept={tab === 'json' ? '.json,application/json' : '.csv,text/csv'}
                      className="sr-only"
                      onChange={handleFileUpload(tab)}
                    />
                  </label>
                </div>
              </div>

              <textarea
                rows={7}
                value={tab === 'json' ? jsonInput : csvInput}
                onChange={(e) =>
                  tab === 'json' ? runJsonParse(e.target.value) : runCsvParse(e.target.value)
                }
                placeholder={
                  tab === 'json'
                    ? 'Tempel blok JSON tema di sini (boleh langsung copy-paste dari jawaban AI)...'
                    : 'Tempel blok CSV tema di sini...'
                }
                className="w-full rounded-2xl border border-[var(--border-color)] bg-[var(--input-background)] p-3 font-mono text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-color)]/30"
              />

              {parseError ? (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-300">
                  {parseError}
                </div>
              ) : null}

              {/* Live Extracted Preview & Fine-Tune Controls */}
              {draft ? (
                <div className="space-y-4 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/60 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Palette className="h-4 w-4 text-[var(--editorial-highlight)]" />
                      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                        Hasil Ekstraksi & Fine-Tune
                      </h3>
                    </div>
                    <Badge tone="success">Siap Pakai • {compactBytes} bytes di DB</Badge>
                  </div>

                  {fontMatches.some((f) => f.matched) ? (
                    <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
                      Font otomatis dicocokkan ke Google Fonts gratis terdekat:{' '}
                      {fontMatches
                        .filter((f) => f.matched)
                        .map((f) => `${f.role}: "${f.requested}" → "${f.resolved}"`)
                        .join(' • ')}
                    </div>
                  ) : null}

                  {/* Metadata & Font Editors */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <label className="text-[11px] text-[var(--text-secondary)]">
                      Nama Tema
                      <input
                        type="text"
                        value={draft.name}
                        onChange={(e) =>
                          updateDraftPatch((p) => ({ ...p, name: e.target.value }))
                        }
                        className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                      />
                    </label>
                    <label className="text-[11px] text-[var(--text-secondary)]">
                      Base Layout Style
                      <select
                        value={draft.themeStyle}
                        onChange={(e) =>
                          updateDraftPatch((p) => ({
                            ...p,
                            themeStyle: e.target.value as CarouselThemeStyle,
                          }))
                        }
                        className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                      >
                        {ALL_CAROUSEL_THEME_STYLES.map((styleId) => (
                          <option key={styleId} value={styleId}>
                            {styleId}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="text-[11px] text-[var(--text-secondary)]">
                        Rasio
                        <select
                          value={draft.aspectRatio}
                          onChange={(e) =>
                            updateDraftPatch((p) => ({
                              ...p,
                              aspectRatio: e.target.value as AspectRatioKey,
                            }))
                          }
                          className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1.5 text-xs text-[var(--text-primary)]"
                        >
                          <option value="4:5">4:5</option>
                          <option value="1:1">1:1</option>
                          <option value="9:16">9:16</option>
                        </select>
                      </label>
                      <label className="text-[11px] text-[var(--text-secondary)]">
                        Kategori
                        <select
                          value={draft.category}
                          onChange={(e) =>
                            updateDraftPatch((p) => ({
                              ...p,
                              category: e.target.value as TemplateCategory,
                            }))
                          }
                          className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1.5 text-xs text-[var(--text-primary)]"
                        >
                          {CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </div>

                  {/* Fonts */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="text-[11px] text-[var(--text-secondary)]">
                      Heading Font (Google Fonts otomatis dimuat)
                      <input
                        type="text"
                        value={draft.fonts.heading}
                        onChange={(e) => {
                          const val = e.target.value;
                          void ensureGoogleFontLoaded(val);
                          updateDraftPatch((p) => ({
                            ...p,
                            fonts: { ...p.fonts, heading: val },
                          }));
                        }}
                        className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                      />
                    </label>
                    <label className="text-[11px] text-[var(--text-secondary)]">
                      Body Font (Google Fonts otomatis dimuat)
                      <input
                        type="text"
                        value={draft.fonts.body}
                        onChange={(e) => {
                          const val = e.target.value;
                          void ensureGoogleFontLoaded(val);
                          updateDraftPatch((p) => ({
                            ...p,
                            fonts: { ...p.fonts, body: val },
                          }));
                        }}
                        className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                      />
                    </label>
                  </div>

                  {/* Visual Style Fine-Tune */}
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    <label className="text-[11px] text-[var(--text-secondary)]">
                      Perataan Teks
                      <select
                        value={draft.visualStyle?.alignment || 'left'}
                        onChange={(e) =>
                          updateDraftPatch((p) => ({
                            ...p,
                            visualStyle: {
                              ...(p.visualStyle || {}),
                              alignment: e.target.value as CustomThemeVisualStyle['alignment'],
                            },
                          }))
                        }
                        className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1.5 text-xs text-[var(--text-primary)]"
                      >
                        <option value="center">Tengah (Center)</option>
                        <option value="left">Kiri (Editorial)</option>
                      </select>
                    </label>
                    <label className="text-[11px] text-[var(--text-secondary)]">
                      Gaya Highlight Aksen
                      <select
                        value={draft.visualStyle?.accentStyle || 'pill'}
                        onChange={(e) =>
                          updateDraftPatch((p) => ({
                            ...p,
                            visualStyle: {
                              ...(p.visualStyle || {}),
                              accentStyle: e.target.value as CustomThemeVisualStyle['accentStyle'],
                            },
                          }))
                        }
                        className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1.5 text-xs text-[var(--text-primary)]"
                      >
                        <option value="circle">Lingkaran Coretan Tangan</option>
                        <option value="pill">Pill Kotak</option>
                        <option value="underline">Garis Bawah</option>
                        <option value="none">Tanpa Highlight</option>
                      </select>
                    </label>
                    <label className="text-[11px] text-[var(--text-secondary)]">
                      Dekorasi
                      <select
                        value={draft.visualStyle?.decoration || 'minimal'}
                        onChange={(e) =>
                          updateDraftPatch((p) => ({
                            ...p,
                            visualStyle: {
                              ...(p.visualStyle || {}),
                              decoration: e.target.value as CustomThemeVisualStyle['decoration'],
                            },
                          }))
                        }
                        className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1.5 text-xs text-[var(--text-primary)]"
                      >
                        <option value="sparkles">Sparkles ✦</option>
                        <option value="minimal">Minimal Polos</option>
                        <option value="frames">Frame Card</option>
                      </select>
                    </label>
                    <label className="text-[11px] text-[var(--text-secondary)]">
                      Posisi Brand
                      <select
                        value={draft.visualStyle?.headerBrand || 'bottom-left'}
                        onChange={(e) =>
                          updateDraftPatch((p) => ({
                            ...p,
                            visualStyle: {
                              ...(p.visualStyle || {}),
                              headerBrand: e.target.value as CustomThemeVisualStyle['headerBrand'],
                            },
                          }))
                        }
                        className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1.5 text-xs text-[var(--text-primary)]"
                      >
                        <option value="top-center">Atas Tengah</option>
                        <option value="bottom-left">Footer Bawah Kiri</option>
                      </select>
                    </label>
                  </div>

                  {/* Color Palette Swatch Fine-Tuning */}
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-7">
                    {PALETTE_FIELDS.map((field) => (
                      <label
                        key={field.key}
                        className="flex flex-col gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-2 text-[10px] text-[var(--text-secondary)]"
                      >
                        <span className="truncate font-medium">{field.label}</span>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="color"
                            value={draft.palette[field.key]}
                            onChange={(e) => {
                              const hex = e.target.value.toUpperCase();
                              updateDraftPatch((p) => ({
                                ...p,
                                palette: { ...p.palette, [field.key]: hex },
                              }));
                            }}
                            className="h-5 w-6 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
                          />
                          <span className="font-mono text-[10px] text-[var(--text-primary)]">
                            {draft.palette[field.key]}
                          </span>
                        </div>
                      </label>
                    ))}
                  </div>

                  {/* Live 4-Slide Preview */}
                  <div className="grid grid-cols-4 gap-2.5">
                    {previewThumbnails.map((item) => (
                      <div key={item.key} className="space-y-1">
                        <SlideCanvasPreviewImg
                          key={`${item.key}-${fontReadyTick}`}
                          slide={item.slide}
                          logicalWidth={item.width}
                          logicalHeight={item.height}
                          fallbackSvgUrl={item.fallbackSvgUrl}
                          alt={`${draft.name} ${item.layout}`}
                          previewWidth={260}
                          className="w-full rounded-lg border border-black/10 shadow-xs"
                        />
                        <p className="truncate text-center text-[10px] text-[var(--text-muted)]">
                          {item.layout}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-color)] bg-[var(--surface-secondary)]/50 px-5 py-3">
          <p className="text-[11px] text-[var(--text-muted)]">
            Tema ini bersifat privat — hanya terlihat &amp; dipakai di akunmu sendiri.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="ghost" onClick={onClose}>
              Batal
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={!draft || saving}
              onClick={() => void handleSave(false)}
            >
              Simpan ke My Themes
            </Button>
            <Button
              size="sm"
              disabled={!draft || saving}
              onClick={() => void handleSave(true)}
            >
              Simpan & Langsung Edit di Editor
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
