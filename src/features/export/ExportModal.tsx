import { useMemo, useState } from 'react';
import { CheckCircle2, Download, Loader2, RotateCcw, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/common/Button';
import { ModalDialog } from '@/components/modals/ModalDialog';
import { executeExport, type ExportFormat } from '@/services/export/exportEngine';
import { useEditorStore } from '@/stores/useEditorStore';
import { useMonetizationStore } from '@/stores/useMonetizationStore';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { useToastStore } from '@/stores/useToastStore';
import { generateSlideThumbnailSvg } from '@/utils/thumbnail';

type SizePreset = '1080x1350' | '1080x1080' | '1080x1920' | 'custom';

export function ExportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const project = useEditorStore((s) => s.project);
  const activeSlideIndex = useEditorStore((s) => s.activeSlideIndex);
  const selectedSlideIds = useEditorStore((s) => s.selectedSlideIds);
  const defaults = useSettingsStore((s) => s.settings.exportDefaults);
  const pushToast = useToastStore((s) => s.pushToast);

  const [format, setFormat] = useState<ExportFormat>(defaults.format || 'png');
  const [scope, setScope] = useState<'all' | 'current' | 'selected'>('all');
  const [sizePreset, setSizePreset] = useState<SizePreset>('1080x1350');
  const [customWidth, setCustomWidth] = useState(1080);
  const [customHeight, setCustomHeight] = useState(1350);
  const [jpgQuality, setJpgQuality] = useState(defaults.jpgQuality || 92);
  const [zipImageFormat, setZipImageFormat] = useState<'png' | 'jpg'>('png');
  const [includeJson, setIncludeJson] = useState(defaults.includeProjectJsonInZip ?? true);
  const [filenamePrefix, setFilenamePrefix] = useState('');

  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState<{
    current: number;
    total: number;
    message: string;
    completedIndices: number[];
    failedSlides: Array<{ slideIndex: number; error: string }>;
  } | null>(null);

  const resolvedDims = useMemo(() => {
    if (sizePreset === '1080x1350') return { width: 1080, height: 1350 };
    if (sizePreset === '1080x1080') return { width: 1080, height: 1080 };
    if (sizePreset === '1080x1920') return { width: 1080, height: 1920 };
    return {
      width: Math.max(320, Math.min(4096, customWidth)),
      height: Math.max(320, Math.min(4096, customHeight)),
    };
  }, [sizePreset, customWidth, customHeight]);

  if (!project) return null;

  const selectedIndices = project.slides
    .map((s, idx) => (selectedSlideIds.includes(s.id) ? idx : -1))
    .filter((i) => i >= 0);

  const targetIndices =
    scope === 'current'
      ? [activeSlideIndex]
      : scope === 'selected' && selectedIndices.length > 0
        ? selectedIndices
        : project.slides.map((_, idx) => idx);

  const previewSlide = project.slides[targetIndices[0] ?? activeSlideIndex] || project.slides[0];

  const runExport = async (overrideIndices?: number[]) => {
    setIsExporting(true);
    try {
      const res = await executeExport({
        project,
        slideIndices: overrideIndices || targetIndices,
        format,
        targetWidth: resolvedDims.width,
        targetHeight: resolvedDims.height,
        jpgQuality: jpgQuality / 100,
        zipImageFormat,
        includeProjectJsonInZip: includeJson,
        filenamePrefix: filenamePrefix.trim() || project.title,
        onProgress: setProgress,
      });

      if (res.success) {
        pushToast({
          title: 'Export completed',
          description: `Generated ${res.outputFilename || 'carousel export'} at ${resolvedDims.width}×${resolvedDims.height}px.`,
          variant: 'success',
        });
      } else {
        pushToast({
          title: 'Some slides failed to export',
          description: 'Use Retry Failed Exports below.',
          variant: 'warning',
        });
      }
    } catch (err) {
      pushToast({
        title: 'Export failed',
        description: err instanceof Error ? err.message : 'Unable to complete export.',
        variant: 'error',
      });
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={() => !isExporting && onClose()}
      title="Advanced Export Center"
      description="Render slides at native high resolution directly from the Fabric.js pipeline."
      maxWidthClass="w-full max-w-3xl"
      footer={
        <>
          <Button variant="secondary" disabled={isExporting} onClick={onClose}>
            Close
          </Button>
          <Button disabled={isExporting || targetIndices.length === 0} onClick={() => void runExport()}>
            {isExporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Export {targetIndices.length} Slide{targetIndices.length > 1 ? 's' : ''}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-6 md:grid-cols-5">
        <div className="space-y-4 md:col-span-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Target Dimensions
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {(
                [
                  ['1080x1350', 'Instagram Portrait (1080×1350)'],
                  ['1080x1080', 'Instagram Square (1080×1080)'],
                  ['1080x1920', 'Story (1080×1920)'],
                  ['custom', 'Custom Dimensions'],
                ] as const
              ).map(([preset, label]) => (
                <Button
                  key={preset}
                  size="sm"
                  variant={sizePreset === preset ? 'primary' : 'outline'}
                  onClick={() => setSizePreset(preset)}
                  className="justify-start text-xs"
                >
                  {label}
                </Button>
              ))}
            </div>

            {sizePreset === 'custom' ? (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <label className="text-xs text-[var(--text-secondary)]">
                  Width (px)
                  <input
                    type="number"
                    min={320}
                    max={4096}
                    value={customWidth}
                    onChange={(e) => setCustomWidth(Number(e.target.value) || 1080)}
                    className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs"
                  />
                </label>
                <label className="text-xs text-[var(--text-secondary)]">
                  Height (px)
                  <input
                    type="number"
                    min={320}
                    max={4096}
                    value={customHeight}
                    onChange={(e) => setCustomHeight(Number(e.target.value) || 1350)}
                    className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs"
                  />
                </label>
              </div>
            ) : null}
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Export Format
            </p>
            <div className="mt-2 grid grid-cols-5 gap-2">
              {(['png', 'jpg', 'pdf', 'zip', 'pptx'] as const).map((fmt) => {
                const pptxLocked =
                  fmt === 'pptx' && useMonetizationStore.getState().isFreeRestricted();
                return (
                  <Button
                    key={fmt}
                    size="sm"
                    variant={format === fmt ? 'primary' : 'outline'}
                    onClick={() => {
                      if (
                        fmt === 'pptx' &&
                        !useMonetizationStore.getState().guardProFeature('carousel_canva_ppt_export')
                      ) {
                        return;
                      }
                      setFormat(fmt);
                    }}
                    className="uppercase"
                  >
                    {fmt === 'pptx' ? (pptxLocked ? 'PPTX 🔒' : 'PPTX') : fmt}
                  </Button>
                );
              })}
            </div>
            {format === 'pptx' ? (
              <p className="mt-2 rounded-xl border border-[var(--editorial-highlight)]/30 bg-[var(--accent-soft)]/40 px-3 py-2 text-[11px] text-[var(--text-secondary)]">
                Format <strong>PPTX Editable</strong> — semua teks, font, warna &amp; shape tetap terpisah dan siap diunggah langsung ke Canva untuk diedit ulang.
              </p>
            ) : null}
          </div>

          {format === 'jpg' || (format === 'zip' && zipImageFormat === 'jpg') ? (
            <label className="block text-xs text-[var(--text-secondary)]">
              JPG Quality ({jpgQuality}%)
              <input
                type="range"
                min={50}
                max={100}
                value={jpgQuality}
                onChange={(e) => setJpgQuality(Number(e.target.value))}
                className="mt-1 w-full"
              />
            </label>
          ) : null}

          {format === 'zip' ? (
            <div className="space-y-2 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-3 text-xs">
              <div className="flex items-center justify-between">
                <span>Slide image format in ZIP</span>
                <div className="flex gap-1">
                  <Button
                    size="xs"
                    variant={zipImageFormat === 'png' ? 'primary' : 'outline'}
                    onClick={() => setZipImageFormat('png')}
                  >
                    PNG
                  </Button>
                  <Button
                    size="xs"
                    variant={zipImageFormat === 'jpg' ? 'primary' : 'outline'}
                    onClick={() => setZipImageFormat('jpg')}
                  >
                    JPG
                  </Button>
                </div>
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeJson}
                  onChange={(e) => setIncludeJson(e.target.checked)}
                />
                <span>Include canonical project JSON inside ZIP</span>
              </label>
            </div>
          ) : null}

          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Slide Selection
            </p>
            <div className="mt-2 grid grid-cols-3 gap-2">
              <Button
                size="sm"
                variant={scope === 'current' ? 'primary' : 'outline'}
                onClick={() => setScope('current')}
              >
                Current (#{activeSlideIndex + 1})
              </Button>
              <Button
                size="sm"
                variant={scope === 'selected' ? 'primary' : 'outline'}
                disabled={selectedIndices.length === 0}
                onClick={() => setScope('selected')}
              >
                Selected ({selectedIndices.length})
              </Button>
              <Button
                size="sm"
                variant={scope === 'all' ? 'primary' : 'outline'}
                onClick={() => setScope('all')}
              >
                All ({project.slides.length})
              </Button>
            </div>
          </div>

          <label className="block text-xs text-[var(--text-secondary)]">
            Filename Prefix
            <input
              type="text"
              value={filenamePrefix}
              onChange={(e) => setFilenamePrefix(e.target.value)}
              placeholder={project.title}
              className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
            />
          </label>

          {progress ? (
            <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between font-medium text-[var(--text-primary)]">
                <span>{progress.message}</span>
                <span>
                  {progress.completedIndices.length}/{progress.total}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--border-color)]">
                <div
                  className="h-full bg-[var(--accent-color)] transition-all"
                  style={{
                    width: `${Math.round((progress.current / Math.max(progress.total, 1)) * 100)}%`,
                  }}
                />
              </div>
              {progress.failedSlides.length > 0 ? (
                <div className="space-y-1.5 pt-1 text-[var(--danger-color)]">
                  <p className="flex items-center gap-1 font-semibold">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {progress.failedSlides.length} slide(s) failed
                  </p>
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => void runExport(progress.failedSlides.map((f) => f.slideIndex))}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Retry Failed Exports
                  </Button>
                </div>
              ) : !isExporting && progress.completedIndices.length > 0 ? (
                <p className="flex items-center gap-1 text-[var(--success-color)] font-medium">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Completed ({progress.completedIndices.length} slide{progress.completedIndices.length > 1 ? 's' : ''})
                </p>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="md:col-span-2 flex flex-col items-center justify-start rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-4">
          <p className="mb-2 text-xs font-semibold text-[var(--text-primary)]">
            Output Preview ({resolvedDims.width} × {resolvedDims.height} px)
          </p>
          {previewSlide ? (
            <div className="overflow-hidden rounded-xl border border-[var(--border-color)] bg-white shadow-sm max-w-[220px]">
              <img
                src={generateSlideThumbnailSvg(previewSlide, project.width, project.height)}
                alt="Export preview"
                className="w-full h-auto block"
              />
            </div>
          ) : null}
          <p className="mt-3 text-center text-[11px] text-[var(--text-muted)]">
            Renders uploaded fonts, vectors, images, shadows, and backgrounds at native resolution.
          </p>
        </div>
      </div>
    </ModalDialog>
  );
}
