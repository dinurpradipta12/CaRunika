import { useEffect, useState, type ChangeEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Copy, Download, FileUp, Sparkles } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { BUILT_IN_TEMPLATES } from '@/constants/templates';
import { LAYOUT_DEFINITIONS } from '@/features/templates/layoutEngine';
import type { ValidationDiagnostic } from '@/schemas/carouselSchema';
import { buildInteractivePromptText, type PromptOutputFormat } from '@/services/ai/prompts/promptBuilder';
import {
  buildCanonicalFromCsvRows,
  parseCsvRaw,
  type CsvColumnMapping,
} from '@/services/import/csvImporter';
import { detectImportFormat, type ImportFormat } from '@/services/import/formatDetector';
import { importJsonCarousel } from '@/services/import/jsonImporter';
import {
  downloadImportTemplate,
  SAMPLE_CSV_TEMPLATE,
  SAMPLE_JSON_TEMPLATE,
  SAMPLE_TXT_TEMPLATE,
} from '@/services/import/templateDownloads';
import { importTxtScript } from '@/services/import/txtImporter';
import { useBrandsStore } from '@/stores/useBrandsStore';
import { useProjectsStore } from '@/stores/useProjectsStore';
import { useToastStore } from '@/stores/useToastStore';
import type { CanonicalCarouselPayload } from '@/types/ai';
import type { AspectRatioKey, LayoutId, SlideType } from '@/types/project';

export default function ImportPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialMode = searchParams.get('mode') || 'auto';

  const createFromCanonical = useProjectsStore((s) => s.createFromCanonical);
  const brands = useBrandsStore((s) => s.brands);
  const pushToast = useToastStore((s) => s.pushToast);

  const [rawInput, setRawInput] = useState<string>(() => {
    if (initialMode === 'csv') return SAMPLE_CSV_TEMPLATE;
    if (initialMode === 'json') return SAMPLE_JSON_TEMPLATE;
    if (initialMode === 'txt') return SAMPLE_TXT_TEMPLATE;
    return '';
  });
  const [fileName, setFileName] = useState<string>('');
  const [formatOverride, setFormatOverride] = useState<'auto' | 'csv' | 'txt' | 'json'>('auto');
  const [detectedFormat, setDetectedFormat] = useState<ImportFormat>('unknown');
  const [totalDetectedProjects, setTotalDetectedProjects] = useState<number>(0);
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [csvRows, setCsvRows] = useState<Record<string, string>[]>([]);
  const [csvMapping, setCsvMapping] = useState<CsvColumnMapping | null>(null);
  const [errors, setErrors] = useState<ValidationDiagnostic[]>([]);
  const [previewData, setPreviewData] = useState<CanonicalCarouselPayload | null>(null);

  const [selectedBrandId, setSelectedBrandId] = useState<string>(brands[0]?.id || '');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(BUILT_IN_TEMPLATES[0].id);

  const parseContent = (
    text: string,
    fName?: string,
    overrideMapping?: CsvColumnMapping,
    overrideFormat?: 'auto' | 'csv' | 'txt' | 'json'
  ) => {
    const trimmed = text.trim();
    if (!trimmed) {
      setDetectedFormat('unknown');
      setTotalDetectedProjects(0);
      setErrors([]);
      setPreviewData(null);
      setCsvHeaders([]);
      setCsvRows([]);
      return;
    }

    const activeMode = overrideFormat ?? formatOverride;
    const fmt: ImportFormat =
      activeMode !== 'auto' ? activeMode : detectImportFormat(trimmed, fName);
    setDetectedFormat(fmt);

    if (fmt === 'json') {
      setCsvHeaders([]);
      const res = importJsonCarousel(trimmed);
      setErrors(res.errors);
      setTotalDetectedProjects(res.data ? 1 : 0);
      setPreviewData(res.data || null);
      return;
    }

    if (fmt === 'csv') {
      const rawCsv = parseCsvRaw(trimmed);
      const map = overrideMapping || rawCsv.inferredMapping;
      setCsvHeaders(rawCsv.headers);
      setCsvRows(rawCsv.rows);
      setCsvMapping(map);

      if (rawCsv.errors.length > 0 && rawCsv.rows.length === 0) {
        setTotalDetectedProjects(0);
        setErrors(rawCsv.errors);
        setPreviewData(null);
        return;
      }

      const built = buildCanonicalFromCsvRows(rawCsv.rows, map);
      setTotalDetectedProjects(built.projects.length);
      setErrors([...rawCsv.errors, ...built.errors]);
      setPreviewData(built.projects[0] || null);
      return;
    }

    setCsvHeaders([]);
    const txtRes = importTxtScript(trimmed);
    setTotalDetectedProjects(txtRes.data ? 1 : 0);
    setErrors(txtRes.errors);
    setPreviewData(txtRes.data || null);
  };

  useEffect(() => {
    if (rawInput.trim()) {
      parseContent(rawInput, fileName, undefined, 'auto');
    }
  }, []);

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setFileName(file.name);
    setFormatOverride('auto');
    setRawInput(text);
    parseContent(text, file.name, undefined, 'auto');
    e.target.value = '';
  };

  const handleCreateProject = async () => {
    if (!previewData) return;
    const brand = brands.find((b) => b.id === selectedBrandId) || null;
    const template = BUILT_IN_TEMPLATES.find((t) => t.id === selectedTemplateId) || null;
    const created = await createFromCanonical(previewData, { brand, template });
    pushToast({ title: `Created "${created.title}"`, variant: 'success' });
    navigate(`/editor/${created.id}`);
  };

  const handleCopyPrompt = async (fmt: PromptOutputFormat) => {
    const prompt = buildInteractivePromptText(fmt, 'id');
    await navigator.clipboard?.writeText(prompt);
    pushToast({
      title: `Prompt AI (${fmt.toUpperCase()}) disalin`,
      description: 'Tempel ke ChatGPT/Gemini/Claude/Grok — AI akan tanya topik, pillar, value, pembawaan & tujuan dulu.',
      variant: 'success',
    });
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--text-primary)]">Universal Import Engine</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Import CSV, TXT, canonical JSON, or pasted AI scripts. Edit parsed slides before generating your project.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => downloadImportTemplate('csv')}>
            <Download className="h-3.5 w-3.5" />
            CSV Template
          </Button>
          <Button variant="outline" size="sm" onClick={() => downloadImportTemplate('txt')}>
            <Download className="h-3.5 w-3.5" />
            TXT Template
          </Button>
          <Button variant="outline" size="sm" onClick={() => downloadImportTemplate('json')}>
            <Download className="h-3.5 w-3.5" />
            JSON Example
          </Button>
        </div>
      </div>

      {/* 1-Click Copy AI Prompt Bar */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] px-5 py-3.5">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
            <Sparkles className="h-3.5 w-3.5 text-[var(--accent-color)]" />
            Salin Prompt untuk AI Eksternal (AI akan tanya topik, pillar, value, pembawaan &amp; tujuan dulu)
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
            Bawa prompt ini ke ChatGPT, Gemini, Claude, atau Grok agar hasilnya langsung siap tempel/import di bawah.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="xs" variant="primary" onClick={() => void handleCopyPrompt('csv')}>
            <Copy className="h-3.5 w-3.5" />
            Copy Prompt CSV
          </Button>
          <Button size="xs" variant="outline" onClick={() => void handleCopyPrompt('txt')}>
            <Copy className="h-3.5 w-3.5" />
            Copy Prompt TXT
          </Button>
          <Button size="xs" variant="outline" onClick={() => void handleCopyPrompt('json')}>
            <Copy className="h-3.5 w-3.5" />
            Copy Prompt JSON
          </Button>
        </div>
      </section>

      {/* Upload + Paste Panel */}
      <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <label className="inline-flex h-9 items-center gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] px-3.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] cursor-pointer">
              <FileUp className="h-4 w-4 text-[var(--accent-color)]" />
              <span>Upload CSV / TXT / JSON</span>
              <input
                type="file"
                accept=".csv,.txt,.json,text/csv,text/plain,application/json"
                className="sr-only"
                onChange={handleFileUpload}
              />
            </label>
            <select
              aria-label="Import format mode"
              value={formatOverride}
              onChange={(e) => {
                const nextFmt = e.target.value as 'auto' | 'csv' | 'txt' | 'json';
                setFormatOverride(nextFmt);
                parseContent(rawInput, fileName, undefined, nextFmt);
              }}
              className="h-8 rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 text-xs text-[var(--text-primary)]"
            >
              <option value="auto">Auto-detect</option>
              <option value="csv">CSV</option>
              <option value="txt">TXT</option>
              <option value="json">JSON</option>
            </select>
            {detectedFormat !== 'unknown' ? (
              <Badge tone="accent">Detected: {detectedFormat.toUpperCase()}</Badge>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <Button
              size="xs"
              variant="ghost"
              onClick={() => {
                setFormatOverride('auto');
                setRawInput(SAMPLE_CSV_TEMPLATE);
                setFileName('sample.csv');
                parseContent(SAMPLE_CSV_TEMPLATE, 'sample.csv', undefined, 'auto');
              }}
            >
              Load Sample CSV
            </Button>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => {
                setFormatOverride('auto');
                setRawInput(SAMPLE_TXT_TEMPLATE);
                setFileName('sample.txt');
                parseContent(SAMPLE_TXT_TEMPLATE, 'sample.txt', undefined, 'auto');
              }}
            >
              Load Sample TXT
            </Button>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => {
                setFormatOverride('auto');
                setRawInput(SAMPLE_JSON_TEMPLATE);
                setFileName('sample.json');
                parseContent(SAMPLE_JSON_TEMPLATE, 'sample.json', undefined, 'auto');
              }}
            >
              Load Sample JSON
            </Button>
          </div>
        </div>

        <textarea
          rows={9}
          aria-label="Paste CSV, TXT, or JSON script"
          value={rawInput}
          onChange={(e) => {
            const val = e.target.value;
            setFileName('');
            setRawInput(val);
            parseContent(val, undefined, undefined, formatOverride);
          }}
          placeholder="Paste your CSV rows, TXT script (PROJECT: ... / SLIDE 1 ...), or JSON output from AI here..."
          className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] p-3.5 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
        />

        {errors.length > 0 ? (
          <div className="rounded-xl border border-[var(--danger-color)]/40 bg-[var(--danger-soft)] p-3.5 space-y-1">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--danger-color)]">
              <AlertCircle className="h-4 w-4" />
              Validation Diagnostics ({errors.length})
            </p>
            <ul className="list-disc pl-5 text-xs text-[var(--danger-color)] space-y-0.5">
              {errors.map((err, i) => (
                <li key={`${err.path}-${i}`}>
                  <strong>{err.path}:</strong> {err.message}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      {/* CSV Column Mapping */}
      {detectedFormat === 'csv' && csvHeaders.length > 0 && csvMapping ? (
        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">CSV Column Mapping</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {(Object.keys(csvMapping) as Array<keyof CsvColumnMapping>).map((field) => (
              <label key={field} className="block text-xs text-[var(--text-secondary)]">
                {field}
                <select
                  value={csvMapping[field]}
                  onChange={(e) => {
                    const nextMap = { ...csvMapping, [field]: e.target.value };
                    setCsvMapping(nextMap);
                    const built = buildCanonicalFromCsvRows(csvRows, nextMap);
                    setTotalDetectedProjects(built.projects.length);
                    setErrors(built.errors);
                    setPreviewData(built.projects[0] || null);
                  }}
                  className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1.5 text-xs text-[var(--text-primary)]"
                >
                  <option value="">(Unmapped)</option>
                  {csvHeaders.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </section>
      ) : null}

      {/* Editable Preview & Project Generation */}
      {previewData ? (
        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-color)] pb-4">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-[var(--success-color)]" />
              <div>
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  Import Preview ({previewData.slides.length} slides)
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Review and fine-tune slides before creating the editable canvas project.
                </p>
                {totalDetectedProjects > 1 ? (
                  <p className="mt-0.5 text-[11px] font-medium text-[var(--accent-color)]">
                    {totalDetectedProjects} projects found in CSV —{' '}
                    <Link to="/batch" className="underline">
                      open Batch Generator
                    </Link>{' '}
                    to import all of them at once.
                  </p>
                ) : null}
              </div>
            </div>

            <Button onClick={() => void handleCreateProject()}>
              <Sparkles className="h-4 w-4" />
              Create Project &amp; Open Editor
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <label className="text-xs text-[var(--text-secondary)]">
              Project Title
              <input
                type="text"
                value={previewData.project.title}
                onChange={(e) =>
                  setPreviewData({
                    ...previewData,
                    project: { ...previewData.project, title: e.target.value },
                  })
                }
                className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
              />
            </label>

            <label className="text-xs text-[var(--text-secondary)]">
              Platform
              <input
                type="text"
                value={previewData.project.platform}
                onChange={(e) =>
                  setPreviewData({
                    ...previewData,
                    project: { ...previewData.project, platform: e.target.value },
                  })
                }
                className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
              />
            </label>

            <label className="text-xs text-[var(--text-secondary)]">
              Aspect Ratio
              <select
                value={previewData.project.aspectRatio}
                onChange={(e) =>
                  setPreviewData({
                    ...previewData,
                    project: {
                      ...previewData.project,
                      aspectRatio: e.target.value as AspectRatioKey,
                    },
                  })
                }
                className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
              >
                <option value="4:5">4:5 Portrait</option>
                <option value="1:1">1:1 Square</option>
                <option value="9:16">9:16 Story</option>
              </select>
            </label>

            <label className="text-xs text-[var(--text-secondary)]">
              Design Style Template
              <select
                value={selectedTemplateId}
                onChange={(e) => setSelectedTemplateId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
              >
                {BUILT_IN_TEMPLATES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-xs text-[var(--text-secondary)]">
              Brand Kit
              <select
                value={selectedBrandId}
                onChange={(e) => setSelectedBrandId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
              >
                <option value="">None</option>
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="space-y-3">
            {previewData.slides.map((slide, idx) => (
              <div
                key={slide.id}
                className="grid grid-cols-1 gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-3.5 md:grid-cols-12"
              >
                <div className="md:col-span-2 space-y-2">
                  <p className="text-xs font-semibold text-[var(--text-primary)]">
                    Slide {idx + 1}
                  </p>
                  <select
                    aria-label={`Slide ${idx + 1} type`}
                    value={slide.type}
                    onChange={(e) => {
                      const next = [...previewData.slides];
                      next[idx] = { ...slide, type: e.target.value as SlideType };
                      setPreviewData({ ...previewData, slides: next });
                    }}
                    className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-xs"
                  >
                    <option value="cover">cover</option>
                    <option value="content">content</option>
                    <option value="list">list</option>
                    <option value="quote">quote</option>
                    <option value="comparison">comparison</option>
                    <option value="stats">stats</option>
                    <option value="image-text">image-text</option>
                    <option value="full-image">full-image</option>
                    <option value="cta">cta</option>
                  </select>
                  <select
                    aria-label={`Slide ${idx + 1} layout`}
                    value={slide.layout}
                    onChange={(e) => {
                      const next = [...previewData.slides];
                      next[idx] = { ...slide, layout: e.target.value as LayoutId };
                      setPreviewData({ ...previewData, slides: next });
                    }}
                    className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-xs"
                  >
                    {LAYOUT_DEFINITIONS.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                  <label className="flex items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-[11px] text-[var(--text-secondary)]">
                    <input
                      type="color"
                      aria-label={`Slide ${idx + 1} background`}
                      value={slide.background || '#FFFFFF'}
                      onChange={(e) => {
                        const next = [...previewData.slides];
                        next[idx] = { ...slide, background: e.target.value.toUpperCase() };
                        setPreviewData({ ...previewData, slides: next });
                      }}
                      className="h-4 w-5 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
                    />
                    <span className="font-mono uppercase">{slide.background || '#FFFFFF'}</span>
                  </label>
                </div>

                <div className="md:col-span-5 space-y-2">
                  <input
                    type="text"
                    aria-label={`Slide ${idx + 1} headline`}
                    value={slide.headline}
                    onChange={(e) => {
                      const next = [...previewData.slides];
                      next[idx] = { ...slide, headline: e.target.value };
                      setPreviewData({ ...previewData, slides: next });
                    }}
                    placeholder="Headline"
                    className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs font-medium"
                  />
                  <textarea
                    rows={2}
                    aria-label={`Slide ${idx + 1} body`}
                    value={slide.body}
                    onChange={(e) => {
                      const next = [...previewData.slides];
                      next[idx] = { ...slide, body: e.target.value };
                      setPreviewData({ ...previewData, slides: next });
                    }}
                    placeholder="Body copy"
                    className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs"
                  />
                </div>

                <div className="md:col-span-5 space-y-2">
                  <input
                    type="text"
                    aria-label={`Slide ${idx + 1} supporting text`}
                    value={slide.supportingText}
                    onChange={(e) => {
                      const next = [...previewData.slides];
                      next[idx] = { ...slide, supportingText: e.target.value };
                      setPreviewData({ ...previewData, slides: next });
                    }}
                    placeholder="Supporting text / CTA pill"
                    className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    aria-label={`Slide ${idx + 1} visual direction`}
                    value={slide.visualDirection}
                    onChange={(e) => {
                      const next = [...previewData.slides];
                      next[idx] = { ...slide, visualDirection: e.target.value };
                      setPreviewData({ ...previewData, slides: next });
                    }}
                    placeholder="Visual direction"
                    className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
