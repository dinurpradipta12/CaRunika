import { useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Copy, Download, FileUp, Layers, Sparkles } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { BUILT_IN_TEMPLATES } from '@/constants/templates';
import { buildInteractivePromptText } from '@/services/ai/prompts/promptBuilder';
import { exportBatchProjectsToZip } from '@/services/export/exportEngine';
import { importCsvText } from '@/services/import/csvImporter';
import { detectImportFormat } from '@/services/import/formatDetector';
import { importJsonCarousel } from '@/services/import/jsonImporter';
import { importTxtScript } from '@/services/import/txtImporter';
import { useBrandsStore } from '@/stores/useBrandsStore';
import { useProjectsStore } from '@/stores/useProjectsStore';
import { useToastStore } from '@/stores/useToastStore';
import type { CanonicalCarouselPayload } from '@/types/ai';
import type { AspectRatioKey, Project } from '@/types/project';

interface BatchPreviewEntry {
  id: string;
  sourceName: string;
  payload?: CanonicalCarouselPayload;
  errors: string[];
}

const SAMPLE_MULTI_CSV = `project_title,platform,slide_number,slide_type,headline,body,supporting_text,visual_direction,image_prompt,layout,background
Reporting Playbook,Instagram,1,cover,Reporting Bukan Sekadar Screenshot,Memahami angka bukan berarti memahami performa.,Geser,Editorial cover,,editorial-cover,#F8F7F4
Reporting Playbook,Instagram,2,content,Mulai dari Tujuan,Setiap metrik butuh konteks keputusan.,Fokus insight,Editorial content,,editorial-content,#FFFFFF
Reporting Playbook,Instagram,3,cta,Terapkan Minggu Ini,Simpan carousel ini sebagai referensi tim.,Save Post,Closing CTA,,cta-closing,#1F2933
Weekly Content Ritual,Instagram,1,cover,Sistem Konten 30 Menit Seminggu,Bangun ritme menulis sebelum membuka desain.,Workflow,Minimal cover,,editorial-cover,#F6F8F7
Weekly Content Ritual,Instagram,2,list,3 Tahap Batching,"1. Riset topik\n2. Tulis hook dan struktur\n3. Terapkan template",Checklist,Numbered list,,numbered-list,#FFFFFF
Weekly Content Ritual,Instagram,3,cta,Mulai Batch Pertama Anda,Bagikan ke rekan tim Anda.,Save & Share,Closing CTA,,cta-closing,#1D2B28`;

export default function BatchGeneratorPage() {
  const navigate = useNavigate();
  const brands = useBrandsStore((s) => s.brands);
  const createFromCanonical = useProjectsStore((s) => s.createFromCanonical);
  const pushToast = useToastStore((s) => s.pushToast);

  const [batchText, setBatchText] = useState(SAMPLE_MULTI_CSV);
  const [entries, setEntries] = useState<BatchPreviewEntry[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState(BUILT_IN_TEMPLATES[0].id);
  const [selectedBrandId, setSelectedBrandId] = useState(brands[0]?.id || '');
  const [aspectRatio, setAspectRatio] = useState<AspectRatioKey>('4:5');
  const [maxSlides, setMaxSlides] = useState<number>(8);
  const [generatedProjects, setGeneratedProjects] = useState<Project[]>([]);
  const [busy, setBusy] = useState(false);
  const [exportStatus, setExportStatus] = useState('');

  const validateBatchText = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) {
      setEntries([]);
      return;
    }

    const fmt = detectImportFormat(trimmed);
    if (fmt === 'csv') {
      const csvRes = importCsvText(trimmed);
      if (csvRes.projects.length === 0) {
        setEntries([
          {
            id: 'err-csv',
            sourceName: 'CSV Input',
            errors: csvRes.errors.map((e) => e.message),
          },
        ]);
        return;
      }
      setEntries(
        csvRes.projects.map((proj, idx) => ({
          id: `batch-${idx}`,
          sourceName: proj.project.title,
          payload: {
            ...proj,
            project: { ...proj.project, aspectRatio },
            slides: proj.slides.slice(0, maxSlides),
          },
          errors: [],
        }))
      );
      return;
    }

    // Multi-script split by "===" separator
    const blocks = trimmed.split(/\n===\n/).map((b) => b.trim()).filter(Boolean);
    const parsed: BatchPreviewEntry[] = blocks.map((block, idx) => {
      const bFmt = detectImportFormat(block);
      if (bFmt === 'json') {
        const res = importJsonCarousel(block);
        return {
          id: `batch-${idx}`,
          sourceName: res.data?.project.title || `Script #${idx + 1}`,
          payload: res.data
            ? {
                ...res.data,
                project: { ...res.data.project, aspectRatio },
                slides: res.data.slides.slice(0, maxSlides),
              }
            : undefined,
          errors: res.errors.map((e) => `${e.path}: ${e.message}`),
        };
      }
      const txtRes = importTxtScript(block);
      return {
        id: `batch-${idx}`,
        sourceName: txtRes.data?.project.title || `Script #${idx + 1}`,
        payload: txtRes.data
          ? {
              ...txtRes.data,
              project: { ...txtRes.data.project, aspectRatio },
              slides: txtRes.data.slides.slice(0, maxSlides),
            }
          : undefined,
        errors: txtRes.errors.map((e) => `${e.path}: ${e.message}`),
      };
    });

    setEntries(parsed);
  };

  const handleMultiFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    if (files.length === 1 && files[0].name.toLowerCase().endsWith('.csv')) {
      const text = await files[0].text();
      setBatchText(text);
      validateBatchText(text);
      e.target.value = '';
      return;
    }

    const parts = await Promise.all(files.map((f) => f.text()));
    const combined = parts.join('\n===\n');
    setBatchText(combined);
    validateBatchText(combined);
    e.target.value = '';
  };

  const handleConfirmGenerate = async () => {
    const validEntries = entries.filter((e) => e.payload && e.errors.length === 0);
    if (validEntries.length === 0) return;
    setBusy(true);
    try {
      const template = BUILT_IN_TEMPLATES.find((t) => t.id === selectedTemplateId) || BUILT_IN_TEMPLATES[0];
      const brand = brands.find((b) => b.id === selectedBrandId) || null;
      const createdList: Project[] = [];

      for (const item of validEntries) {
        if (!item.payload) continue;
        const proj = await createFromCanonical(item.payload, { template, brand });
        createdList.push(proj);
      }

      setGeneratedProjects(createdList);
      pushToast({
        title: `Generated ${createdList.length} carousel project(s)`,
        variant: 'success',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleExportBatchZip = async () => {
    if (generatedProjects.length === 0) return;
    setBusy(true);
    try {
      const file = await exportBatchProjectsToZip(generatedProjects, setExportStatus);
      pushToast({ title: 'Batch ZIP exported', description: file, variant: 'success' });
    } finally {
      setBusy(false);
      setExportStatus('');
    }
  };

  const validCount = entries.filter((e) => e.payload && e.errors.length === 0).length;

  const handleCopyBatchPrompt = async () => {
    await navigator.clipboard?.writeText(buildInteractivePromptText('batch-csv', 'id'));
    pushToast({
      title: 'Prompt Batch CSV disalin',
      description: 'Tempel ke AI — AI akan tanya topik batch, pillar, value, pembawaan & tujuan dulu.',
      variant: 'success',
    });
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--text-primary)]">Batch Carousel Generator</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Import a multi-project CSV or upload multiple scripts to generate separate carousel projects in one pass.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void handleCopyBatchPrompt()}>
          <Copy className="h-3.5 w-3.5" />
          Copy AI Prompt (Batch CSV)
        </Button>
      </div>

      <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-5 space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs text-[var(--text-secondary)]">
            Shared Template
            <select
              value={selectedTemplateId}
              onChange={(e) => setSelectedTemplateId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
            >
              {BUILT_IN_TEMPLATES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>

          <label className="text-xs text-[var(--text-secondary)]">
            Shared Brand Kit
            <select
              value={selectedBrandId}
              onChange={(e) => setSelectedBrandId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
            >
              <option value="">Template Default</option>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>

          <label className="text-xs text-[var(--text-secondary)]">
            Aspect Ratio
            <select
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value as AspectRatioKey)}
              className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
            >
              <option value="4:5">4:5 Portrait (1080×1350)</option>
              <option value="1:1">1:1 Square (1080×1080)</option>
              <option value="9:16">9:16 Story (1080×1920)</option>
            </select>
          </label>

          <label className="text-xs text-[var(--text-secondary)]">
            Max Slides per Project
            <input
              type="number"
              min={2}
              max={20}
              value={maxSlides}
              onChange={(e) => setMaxSlides(Number(e.target.value) || 8)}
              className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex h-9 items-center gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] px-3.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] cursor-pointer">
            <FileUp className="h-4 w-4 text-[var(--accent-color)]" />
            <span>Upload Multi-Project CSV or Multiple TXT/JSON Files</span>
            <input
              type="file"
              multiple
              accept=".csv,.txt,.json"
              className="sr-only"
              onChange={handleMultiFileUpload}
            />
          </label>

          <Button onClick={() => validateBatchText(batchText)}>
            <Layers className="h-4 w-4" />
            Validate &amp; Preview Batch
          </Button>
        </div>

        <textarea
          rows={8}
          value={batchText}
          onChange={(e) => setBatchText(e.target.value)}
          placeholder="Paste multi-project CSV, or separate multiple TXT/JSON scripts with a line containing ==="
          className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] p-3 font-mono text-xs text-[var(--text-primary)]"
        />
      </section>

      {/* Pre-generation Validation Preview */}
      {entries.length > 0 ? (
        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Batch Preview — {entries.length} Project(s) Detected ({validCount} Valid)
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Review detected projects and errors before confirming generation.
              </p>
            </div>
            <Button disabled={busy || validCount === 0} onClick={() => void handleConfirmGenerate()}>
              <Sparkles className="h-4 w-4" />
              Confirm &amp; Generate {validCount} Project(s)
            </Button>
          </div>

          <div className="space-y-2">
            {entries.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] px-4 py-3 text-xs"
              >
                <div className="flex items-center gap-2.5">
                  {item.errors.length === 0 ? (
                    <CheckCircle2 className="h-4 w-4 text-[var(--success-color)]" />
                  ) : (
                    <AlertCircle className="h-4 w-4 text-[var(--danger-color)]" />
                  )}
                  <div>
                    <p className="font-semibold text-[var(--text-primary)]">{item.sourceName}</p>
                    {item.errors.length > 0 ? (
                      <p className="text-[var(--danger-color)]">{item.errors.join(' | ')}</p>
                    ) : (
                      <p className="text-[var(--text-secondary)]">
                        {item.payload?.slides.length} slides • {item.payload?.project.aspectRatio}
                      </p>
                    )}
                  </div>
                </div>
                <Badge tone={item.errors.length === 0 ? 'success' : 'danger'}>
                  {item.errors.length === 0 ? 'Ready' : 'Error'}
                </Badge>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Generated Projects + Batch Export */}
      {generatedProjects.length > 0 ? (
        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Generated {generatedProjects.length} Carousel Project(s)
              </h2>
              {exportStatus ? (
                <p className="text-xs text-[var(--accent-color)]">{exportStatus}</p>
              ) : null}
            </div>
            <Button disabled={busy} onClick={() => void handleExportBatchZip()}>
              <Download className="h-4 w-4" />
              Export All as Single ZIP
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {generatedProjects.map((proj) => (
              <div
                key={proj.id}
                className="flex items-center justify-between rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-3.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[var(--text-primary)]">{proj.title}</p>
                  <p className="text-xs text-[var(--text-secondary)]">{proj.slides.length} slides</p>
                </div>
                <Button size="xs" onClick={() => navigate(`/editor/${proj.id}`)}>
                  Edit
                </Button>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
