import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkCheck,
  BookmarkPlus,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Loader2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { CanonicalCarouselPayload, CanonicalSlideInput } from '@/types/ai';
import { cn } from '@/utils/cn';
import { createId } from '@/utils/id';

interface AutoGrowTextareaProps {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  className?: string;
  minRows?: number;
  ariaLabel?: string;
}

const AutoGrowTextarea: React.FC<AutoGrowTextareaProps> = ({
  value,
  onChange,
  placeholder,
  className,
  minRows = 1,
  ariaLabel,
}) => {
  const ref = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(el.scrollHeight, minRows * 22)}px`;
  }, [value, minRows]);

  return (
    <textarea
      ref={ref}
      aria-label={ariaLabel}
      value={value}
      rows={minRows}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={cn(
        'w-full resize-none overflow-hidden bg-transparent focus:outline-none',
        className
      )}
    />
  );
};

function payloadToNotionMarkdown(payload: CanonicalCarouselPayload): string {
  const lines: string[] = [`# ${payload.project.title || 'Script Konten'}`, ''];
  payload.slides.forEach((s, idx) => {
    const roleLabel =
      idx === 0 ? 'Cover / Hook' : idx === payload.slides.length - 1 ? 'CTA / Penutup' : `Bagian ${idx + 1}`;
    lines.push(`## ${String(idx + 1).padStart(2, '0')} · ${roleLabel}`);
    if (s.headline.trim()) lines.push(`**${s.headline.trim()}**`);
    if (s.supportingText.trim()) lines.push(`_${s.supportingText.trim()}_`);
    if (s.body.trim()) lines.push('', s.body.trim());
    if (s.visualDirection.trim()) lines.push('', `> Visual: ${s.visualDirection.trim()}`);
    lines.push('');
  });
  return lines.join('\n').trim();
}

function payloadToPlainText(payload: CanonicalCarouselPayload): string {
  const lines: string[] = [
    (payload.project.title || 'Script Konten').toUpperCase(),
    '='.repeat(Math.min(48, (payload.project.title || 'Script Konten').length)),
    '',
  ];
  payload.slides.forEach((s, idx) => {
    const roleLabel =
      idx === 0 ? 'Cover / Hook' : idx === payload.slides.length - 1 ? 'CTA / Penutup' : `Bagian ${idx + 1}`;
    lines.push(`${String(idx + 1).padStart(2, '0')}. ${roleLabel}`);
    if (s.headline.trim()) lines.push(s.headline.trim());
    if (s.supportingText.trim()) lines.push(s.supportingText.trim());
    if (s.body.trim()) lines.push('', s.body.trim());
    if (s.visualDirection.trim()) lines.push('', `[Visual] ${s.visualDirection.trim()}`);
    lines.push('', '-'.repeat(32), '');
  });
  return lines.join('\n').trim();
}

function toSafeFilename(title: string): string {
  return (title || 'script')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'script';
}

function triggerTextDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface NotionScriptPreviewProps {
  payload: CanonicalCarouselPayload | null;
  defaultTopicLabel?: string;
  onChangePayload: (next: CanonicalCarouselPayload) => void;
  onSaveScript?: () => void;
  savingScript?: boolean;
  savedScriptId?: string | null;
  saveLabel?: string;
  isDirty?: boolean;
  onClose?: () => void;
  onOpenTextEditor?: (id: string) => void;
}

export const NotionScriptPreview: React.FC<NotionScriptPreviewProps> = ({
  payload,
  defaultTopicLabel = 'Konten Strategis',
  onChangePayload,
  onSaveScript,
  savingScript = false,
  savedScriptId = null,
  saveLabel,
  isDirty = false,
  onClose,
  onOpenTextEditor,
}) => {
  const [copied, setCopied] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [expandedVisuals, setExpandedVisuals] = useState<Record<string, boolean>>({});
  const exportWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!exportOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (exportWrapRef.current && !exportWrapRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [exportOpen]);

  const wordCount = useMemo(() => {
    if (!payload) return 0;
    const text = payload.slides
      .map((s) => `${s.headline} ${s.supportingText} ${s.body}`)
      .join(' ')
      .trim();
    return text ? text.split(/\s+/).length : 0;
  }, [payload]);

  const handleCopyMarkdown = async () => {
    if (!payload) return;
    try {
      await navigator.clipboard.writeText(payloadToNotionMarkdown(payload));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  if (!payload) {
    return (
      <div className="flex flex-1 min-h-0 flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--surface-secondary)]/40 p-6 text-center">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-muted)] shadow-2xs">
          <FileText className="h-5 w-5" />
        </div>
        <div className="max-w-xs space-y-1">
          <p className="text-xs font-semibold text-[var(--text-primary)]">
            Script Document Belum Aktif
          </p>
          <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
            Minta Cozel Assistant membuatkan script di chat, atau pilih ide dari{' '}
            <strong className="text-[var(--text-secondary)]">Content Ideation</strong> untuk langsung
            muncul di halaman dokumen bergaya Notion ini.
          </p>
        </div>
      </div>
    );
  }

  const updateSlide = (idx: number, patch: Partial<CanonicalSlideInput>) => {
    const nextSlides = payload.slides.map((s, i) => (i === idx ? { ...s, ...patch } : s));
    onChangePayload({
      ...payload,
      project: { ...payload.project, totalSlides: nextSlides.length },
      slides: nextSlides,
    });
  };

  const moveSlide = (idx: number, direction: -1 | 1) => {
    const target = idx + direction;
    if (target < 0 || target >= payload.slides.length) return;
    const nextSlides = [...payload.slides];
    const [moved] = nextSlides.splice(idx, 1);
    nextSlides.splice(target, 0, moved);
    onChangePayload({
      ...payload,
      project: { ...payload.project, totalSlides: nextSlides.length },
      slides: nextSlides,
    });
  };

  const removeSlide = (idx: number) => {
    if (payload.slides.length <= 1) return;
    const nextSlides = payload.slides.filter((_, i) => i !== idx);
    onChangePayload({
      ...payload,
      project: { ...payload.project, totalSlides: nextSlides.length },
      slides: nextSlides,
    });
  };

  const addSlide = () => {
    const nextSlide: CanonicalSlideInput = {
      id: createId('sec'),
      type: 'content',
      headline: '',
      supportingText: '',
      body: '',
      visualDirection: '',
      imagePrompt: '',
      layout: 'editorial-content',
      background: '#FFFFFF',
    };
    const nextSlides = [...payload.slides, nextSlide];
    onChangePayload({
      ...payload,
      project: { ...payload.project, totalSlides: nextSlides.length },
      slides: nextSlides,
    });
  };

  return (
    <div className="flex flex-1 min-h-0 flex-col overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)]">
      {/* Sticky Notion-style Document Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)]/80 bg-[var(--surface-primary)] px-3.5 py-2">
        <div className="flex min-w-0 items-center gap-2 text-[11px]">
          <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--editorial-highlight)]" />
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold',
              isDirty
                ? 'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                : savedScriptId
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-secondary)]'
            )}
          >
            {isDirty
              ? 'Perubahan belum disimpan'
              : savedScriptId
                ? 'Tersimpan di Your Space'
                : 'Draft belum disimpan'}
          </span>
          <span className="hidden truncate text-[var(--text-muted)] sm:inline">
            {payload.slides.length} bagian · {wordCount} kata
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleCopyMarkdown()}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2.5 text-[11px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-elevated)] cursor-pointer"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
            <span>{copied ? 'Tersalin' : 'Salin'}</span>
          </button>

          <div ref={exportWrapRef} className="relative">
            <button
              type="button"
              onClick={() => setExportOpen((v) => !v)}
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2.5 text-[11px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-elevated)] cursor-pointer"
            >
              <Download className="h-3 w-3" />
              <span>Export</span>
            </button>
            {exportOpen ? (
              <div className="absolute right-0 top-full z-30 mt-1.5 w-44 rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-1 text-xs shadow-xl">
                <button
                  type="button"
                  onClick={() => {
                    triggerTextDownload(
                      `${toSafeFilename(payload.project.title)}.md`,
                      payloadToNotionMarkdown(payload),
                      'text/markdown;charset=utf-8'
                    );
                    setExportOpen(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
                >
                  <FileText className="h-3.5 w-3.5 text-[var(--editorial-highlight)]" />
                  <span>Markdown (.md)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    triggerTextDownload(
                      `${toSafeFilename(payload.project.title)}.txt`,
                      payloadToPlainText(payload),
                      'text/plain;charset=utf-8'
                    );
                    setExportOpen(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
                >
                  <FileText className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  <span>Plain Text (.txt)</span>
                </button>
              </div>
            ) : null}
          </div>

          {onSaveScript ? (
            <button
              type="button"
              disabled={savingScript}
              onClick={onSaveScript}
              className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-[var(--accent-color)] px-3 text-[11px] font-semibold text-[var(--accent-foreground)] transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {savingScript ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : savedScriptId ? (
                <BookmarkCheck className="h-3 w-3" />
              ) : (
                <BookmarkPlus className="h-3 w-3" />
              )}
              <span>{saveLabel || (savedScriptId ? 'Update Simpan' : 'Simpan Script')}</span>
            </button>
          ) : null}

          {savedScriptId && onOpenTextEditor ? (
            <button
              type="button"
              onClick={() => onOpenTextEditor(savedScriptId)}
              title="Buka di Text Editor"
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] px-2 text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <ExternalLink className="h-3 w-3" />
              <span className="hidden sm:inline">Editor</span>
            </button>
          ) : null}

          {onClose ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup modal script"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      </div>

      {/* Scrollable Notion Page Canvas */}
      <div className="cs-scroller flex-1 min-h-0 overflow-y-auto px-5 py-6 sm:px-8">
        <div className="mx-auto w-full max-w-2xl space-y-6">
          {/* Notion Page Title (H1) */}
          <div className="space-y-3">
            <input
              type="text"
              aria-label="Judul script"
              value={payload.project.title}
              onChange={(e) =>
                onChangePayload({
                  ...payload,
                  project: { ...payload.project, title: e.target.value },
                })
              }
              placeholder="Judul Script Tanpa Nama..."
              className="w-full bg-transparent text-xl font-bold tracking-tight text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none sm:text-2xl"
            />

            {/* Notion Properties Table */}
            <div className="grid grid-cols-[100px_1fr] gap-y-1.5 border-y border-[var(--border-color)]/70 py-2.5 text-xs">
              <span className="text-[var(--text-muted)]">Format</span>
              <span className="font-medium text-[var(--text-primary)]">
                {payload.project.platform || 'Script Konten'}
              </span>

              <span className="text-[var(--text-muted)]">Topik</span>
              <span className="truncate font-medium text-[var(--text-primary)]">
                {defaultTopicLabel}
              </span>

              <span className="text-[var(--text-muted)]">Struktur</span>
              <span className="text-[var(--text-secondary)]">
                {payload.slides.length} bagian · {wordCount} kata
              </span>

              <span className="text-[var(--text-muted)]">Status</span>
              <span className="text-[var(--text-secondary)]">
                {savedScriptId ? 'Tersimpan & siap dilanjutkan' : 'Draft aktif (edit bebas di sini)'}
              </span>
            </div>
          </div>

          {/* Notion Content Blocks */}
          <div className="space-y-5">
            {payload.slides.map((slide, idx) => {
              const roleLabel =
                idx === 0
                  ? 'Cover / Hook'
                  : idx === payload.slides.length - 1
                    ? 'CTA / Penutup'
                    : 'Isi';
              const showVisual =
                Boolean(slide.visualDirection?.trim()) || Boolean(expandedVisuals[slide.id]);

              return (
                <section
                  key={slide.id || idx}
                  className="group space-y-2 rounded-2xl border border-transparent px-3 py-2.5 -mx-3 transition-colors hover:border-[var(--border-color)]/70 hover:bg-[var(--surface-secondary)]/30"
                >
                  {/* Block Meta Row */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      <span className="rounded bg-[var(--surface-secondary)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--editorial-highlight)]">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span>{roleLabel}</span>
                    </span>

                    <div className="flex items-center gap-0.5 opacity-60 transition-opacity group-hover:opacity-100">
                      <button
                        type="button"
                        aria-label={`Pindah bagian ${idx + 1} ke atas`}
                        disabled={idx === 0}
                        onClick={() => moveSlide(idx, -1)}
                        className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] disabled:opacity-30 cursor-pointer"
                      >
                        <ChevronUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Pindah bagian ${idx + 1} ke bawah`}
                        disabled={idx === payload.slides.length - 1}
                        onClick={() => moveSlide(idx, 1)}
                        className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] disabled:opacity-30 cursor-pointer"
                      >
                        <ChevronDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Hapus bagian ${idx + 1}`}
                        disabled={payload.slides.length <= 1}
                        onClick={() => removeSlide(idx)}
                        className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--danger-color)] disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Block Headline */}
                  <AutoGrowTextarea
                    ariaLabel={`Headline bagian ${idx + 1}`}
                    value={slide.headline}
                    onChange={(val) => updateSlide(idx, { headline: val })}
                    placeholder="Tulis headline / hook utama..."
                    className="text-[15px] font-bold leading-snug text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/70"
                    minRows={1}
                  />

                  {/* Block Subheadline / Kicker */}
                  <AutoGrowTextarea
                    ariaLabel={`Subheadline bagian ${idx + 1}`}
                    value={slide.supportingText}
                    onChange={(val) => updateSlide(idx, { supportingText: val })}
                    placeholder="Subheadline atau penegas konteks (opsional)..."
                    className="text-xs font-medium italic leading-relaxed text-[var(--text-secondary)] placeholder:text-[var(--text-muted)]/60"
                    minRows={1}
                  />

                  {/* Block Body */}
                  <AutoGrowTextarea
                    ariaLabel={`Isi bagian ${idx + 1}`}
                    value={slide.body}
                    onChange={(val) => updateSlide(idx, { body: val })}
                    placeholder="Tulis isi atau poin penjelasan di sini..."
                    className="text-[13px] leading-relaxed text-[var(--text-primary)]/90 placeholder:text-[var(--text-muted)]/60"
                    minRows={2}
                  />

                  {/* Notion Callout for Visual Direction */}
                  {showVisual ? (
                    <div className="flex items-start gap-2 rounded-xl border border-[var(--border-color)]/70 bg-[var(--surface-secondary)]/65 px-3 py-2 text-xs">
                      <ImageIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--editorial-highlight)]" />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                          Catatan Visual
                        </span>
                        <AutoGrowTextarea
                          ariaLabel={`Catatan visual bagian ${idx + 1}`}
                          value={slide.visualDirection}
                          onChange={(val) => updateSlide(idx, { visualDirection: val })}
                          placeholder="Tambahkan arahan visual atau referensi foto..."
                          className="text-xs leading-relaxed text-[var(--text-secondary)] placeholder:text-[var(--text-muted)]/60"
                          minRows={1}
                        />
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedVisuals((prev) => ({ ...prev, [slide.id]: true }))
                      }
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10.5px] font-medium text-[var(--text-muted)] opacity-0 transition-opacity hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] group-hover:opacity-100 cursor-pointer"
                    >
                      <ImageIcon className="h-3 w-3" />
                      <span>+ Catatan visual</span>
                    </button>
                  )}
                </section>
              );
            })}
          </div>

          {/* Add Section Button */}
          <button
            type="button"
            onClick={addSlide}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--surface-secondary)]/30 py-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--editorial-highlight)] hover:bg-[var(--surface-secondary)]/70 hover:text-[var(--text-primary)] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Tambah Bagian</span>
          </button>
        </div>
      </div>
    </div>
  );
};
