import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { saveAs } from 'file-saver';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  Eye,
  Hand,
  History,
  ImageDown,
  Loader2,
  Magnet,
  Maximize2,
  MousePointer2,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Presentation,
  Redo2,
  Save,
  ShieldCheck,
  Sparkles,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Button } from '@/components/common/Button';
import { buildQuickTextElement } from '@/features/carousel-editor/elementPresets';
import { runQualityCheck } from '@/features/quality-checker/qualityEngine';
import { renderSlideToImageDataUrl } from '@/services/export/exportEngine';
import { exportProjectToPptx } from '@/services/export/pptxExporter';
import { useEditorStore } from '@/stores/useEditorStore';
import { useProjectsStore } from '@/stores/useProjectsStore';
import { useToastStore } from '@/stores/useToastStore';
import { cn } from '@/utils/cn';

export function EditorToolbar({
  onOpenPreview,
  onOpenExport,
  onOpenQuality,
  onOpenHistory,
  embedded = false,
  onExitEmbedded,
  showLeftPanel = true,
  onToggleLeftPanel,
  showRightPanel = true,
  onToggleRightPanel,
  toolMode = 'select',
  onChangeToolMode,
  aiAssistActive = false,
  onOpenAiAssist,
  onOpenFullEditor,
}: {
  onOpenPreview: () => void;
  onOpenExport: () => void;
  onOpenQuality: () => void;
  onOpenHistory: () => void;
  embedded?: boolean;
  onExitEmbedded?: () => void;
  showLeftPanel?: boolean;
  onToggleLeftPanel?: () => void;
  showRightPanel?: boolean;
  onToggleRightPanel?: () => void;
  toolMode?: 'select' | 'hand';
  onChangeToolMode?: (mode: 'select' | 'hand') => void;
  aiAssistActive?: boolean;
  onOpenAiAssist?: () => void;
  onOpenFullEditor?: () => void;
}) {
  const navigate = useNavigate();
  const project = useEditorStore((s) => s.project);
  const activeSlideIndex = useEditorStore((s) => s.activeSlideIndex);
  const zoom = useEditorStore((s) => s.zoom);
  const history = useEditorStore((s) => s.history);
  const showSafeZone = useEditorStore((s) => s.showSafeZone);
  const snapToGuides = useEditorStore((s) => s.snapToGuides);
  const setZoom = useEditorStore((s) => s.setZoom);
  const toggleSafeZone = useEditorStore((s) => s.toggleSafeZone);
  const toggleSnapToGuides = useEditorStore((s) => s.toggleSnapToGuides);
  const addElement = useEditorStore((s) => s.addElement);
  const updateProjectTitle = useEditorStore((s) => s.updateProjectTitle);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const flushSave = useEditorStore((s) => s.flushSave);

  const saveStatus = useProjectsStore((s) => s.saveStatus);
  const createVersionSnapshot = useProjectsStore((s) => s.createVersionSnapshot);
  const pushToast = useToastStore((s) => s.pushToast);

  const [editingTitle, setEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [quickExporting, setQuickExporting] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [exportMenuOpen]);

  if (!project) return null;

  const qualitySummary = runQualityCheck(project);
  const issueCount = qualitySummary.issues.length;
  const activeSlide = project.slides[activeSlideIndex] || project.slides[0];

  const handleManualSave = async () => {
    await flushSave();
    const latest = useEditorStore.getState().project;
    if (latest) {
      await createVersionSnapshot(latest, 'Manual save');
    }
    pushToast({ title: 'Project saved', description: 'Saved locally to IndexedDB.', variant: 'success' });
  };

  const handleDownloadCurrentPng = async () => {
    if (!activeSlide) return;
    setQuickExporting(true);
    try {
      const dataUrl = await renderSlideToImageDataUrl(
        activeSlide,
        project.width,
        project.height,
        project.width,
        project.height,
        'png'
      );
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      saveAs(blob, `${project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'slide'}-${activeSlideIndex + 1}.png`);
      setExportMenuOpen(false);
      pushToast({ title: `Slide ${activeSlideIndex + 1} diunduh (PNG)`, variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Gagal export slide',
        description: err instanceof Error ? err.message : 'Error rendering PNG',
        variant: 'error',
      });
    } finally {
      setQuickExporting(false);
    }
  };

  const handleCopyCurrentPng = async () => {
    if (!activeSlide) return;
    setQuickExporting(true);
    try {
      const dataUrl = await renderSlideToImageDataUrl(
        activeSlide,
        project.width,
        project.height,
        project.width,
        project.height,
        'png'
      );
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        pushToast({ title: `Slide ${activeSlideIndex + 1} disalin ke clipboard`, variant: 'success' });
      } else {
        saveAs(blob, `slide-${activeSlideIndex + 1}.png`);
        pushToast({ title: 'Clipboard gambar tidak didukung; file PNG diunduh', variant: 'info' });
      }
      setExportMenuOpen(false);
    } catch {
      pushToast({ title: 'Gagal menyalin gambar ke clipboard', variant: 'error' });
    } finally {
      setQuickExporting(false);
    }
  };

  const handleQuickExportPptx = async () => {
    setQuickExporting(true);
    try {
      const res = await exportProjectToPptx(project);
      setExportMenuOpen(false);
      if (res.success) {
        pushToast({
          title: 'PPTX siap untuk Canva!',
          description: `File ${res.outputFilename || 'carousel.pptx'} terunduh. Upload ke Canva untuk langsung edit setiap layer.`,
          variant: 'success',
        });
      }
    } catch (err) {
      pushToast({
        title: 'Gagal export PPTX',
        description: err instanceof Error ? err.message : 'Error building PPTX',
        variant: 'error',
      });
    } finally {
      setQuickExporting(false);
    }
  };

  const ZOOM_STEPS = [0.25, 0.35, 0.5, 0.75, 1, 1.25, 1.5];

  const handleStepZoom = (direction: -1 | 1) => {
    const currentNumeric = typeof zoom === 'number' ? zoom : 0.45;
    if (direction > 0) {
      const next = ZOOM_STEPS.find((s) => s > currentNumeric + 0.01);
      setZoom(next ?? ZOOM_STEPS[ZOOM_STEPS.length - 1]);
    } else {
      const prev = [...ZOOM_STEPS].reverse().find((s) => s < currentNumeric - 0.01);
      setZoom(prev ?? ZOOM_STEPS[0]);
    }
  };

  return (
    <header
      className={cn(
        'relative z-30 flex shrink-0 items-center justify-between border-b border-[var(--border-color)] bg-[var(--surface-primary)]',
        embedded ? 'min-h-12 flex-wrap gap-1.5 px-2.5 py-1.5' : 'h-14 gap-3 px-3.5'
      )}
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <Button
          variant="ghost"
          size="xs"
          onClick={() => {
            void flushSave();
            if (embedded && onExitEmbedded) {
              onExitEmbedded();
            } else {
              navigate(`/deck/${project.id}`);
            }
          }}
          title={embedded ? 'Kembali ke Live Preview' : 'Back to Deck Stage'}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{embedded ? 'Live Preview' : 'Back to Deck'}</span>
        </Button>

        {onToggleLeftPanel ? (
          <Button
            variant={showLeftPanel ? 'secondary' : 'ghost'}
            size="xs"
            onClick={onToggleLeftPanel}
            title={showLeftPanel ? 'Sembunyikan Sidebar Kiri' : 'Tampilkan Sidebar Kiri'}
            aria-label="Toggle sidebar kiri"
          >
            {showLeftPanel ? <PanelLeftClose className="h-3.5 w-3.5" /> : <PanelLeftOpen className="h-3.5 w-3.5" />}
          </Button>
        ) : null}

        {onToggleRightPanel ? (
          <Button
            variant={showRightPanel ? 'secondary' : 'ghost'}
            size="xs"
            onClick={onToggleRightPanel}
            title={showRightPanel ? 'Sembunyikan Panel Kanan' : 'Tampilkan Panel Kanan'}
            aria-label="Toggle sidebar kanan"
          >
            {showRightPanel ? <PanelRightClose className="h-3.5 w-3.5" /> : <PanelRightOpen className="h-3.5 w-3.5" />}
          </Button>
        ) : null}

        <div className="h-5 w-px bg-[var(--border-color)]" />

        {editingTitle ? (
          <input
            type="text"
            autoFocus
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            onBlur={() => {
              updateProjectTitle(draftTitle.trim() || project.title);
              setEditingTitle(false);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                updateProjectTitle(draftTitle.trim() || project.title);
                setEditingTitle(false);
              } else if (e.key === 'Escape') {
                setEditingTitle(false);
              }
            }}
            className="w-48 rounded-lg border border-[var(--accent-color)] bg-[var(--input-background)] px-2.5 py-1 text-sm font-semibold text-[var(--text-primary)] cs-focus"
          />
        ) : (
          <button
            type="button"
            onClick={() => {
              setDraftTitle(project.title);
              setEditingTitle(true);
            }}
            className="truncate max-w-[160px] sm:max-w-[240px] rounded-lg px-2 py-1 text-left text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
            title="Click to rename project"
          >
            {project.title}
          </button>
        )}

        <span className="hidden xl:inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
          {saveStatus === 'saving' ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Saving...
            </>
          ) : saveStatus === 'syncing' ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent-color)]" />
              Syncing...
            </>
          ) : saveStatus === 'synced' ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5 text-[var(--success-color)]" />
              Synced
            </>
          ) : saveStatus === 'sync-failed' ? (
            <>
              <AlertCircle className="h-3.5 w-3.5 text-[var(--danger-color)]" />
              Sync failed
            </>
          ) : (
            <>
              <Check className="h-3.5 w-3.5 text-[var(--success-color)]" />
              Saved locally
            </>
          )}
        </span>
      </div>

      {/* Center: Unified Cozel Studio Tool Pill Bar */}
      <div className="hidden xl:flex items-center gap-1 rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)]/85 px-1.5 py-1">
        {onChangeToolMode ? (
          <>
            <button
              type="button"
              onClick={() => onChangeToolMode('select')}
              title="Select Tool (V)"
              className={cn(
                'inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-medium transition-colors cursor-pointer',
                toolMode === 'select'
                  ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)] shadow-2xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              <MousePointer2 className="h-3.5 w-3.5" />
              <span>Select</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeToolMode('hand')}
              title="Hand / Pan Tool (H)"
              className={cn(
                'inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-medium transition-colors cursor-pointer',
                toolMode === 'hand'
                  ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)] shadow-2xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              <Hand className="h-3.5 w-3.5" />
              <span>Pan</span>
            </button>
            <div className="mx-0.5 h-4 w-px bg-[var(--border-color)]" />
          </>
        ) : null}

        <button
          type="button"
          onClick={() => {
            addElement(buildQuickTextElement(project, project.brandSnapshot));
            onChangeToolMode?.('select');
          }}
          title="Tambah Teks Cepat"
          className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-primary)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <Type className="h-3.5 w-3.5" />
          <span>Teks</span>
        </button>

        <button
          type="button"
          onClick={toggleSafeZone}
          title="Tampilkan Batas Aman Platform"
          className={cn(
            'inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-medium transition-colors cursor-pointer',
            showSafeZone
              ? 'bg-[var(--surface-primary)] text-[var(--text-primary)] shadow-2xs'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          )}
        >
          <span>Safe Zone</span>
        </button>

        <button
          type="button"
          onClick={onOpenQuality}
          title="Carousel Quality Checker"
          className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-primary)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <ShieldCheck
            className={cn(
              'h-3.5 w-3.5',
              qualitySummary.status === 'Critical Issue'
                ? 'text-[var(--danger-color)]'
                : qualitySummary.status === 'Needs Attention'
                  ? 'text-[var(--warning-color)]'
                  : 'text-[var(--success-color)]'
            )}
          />
          <span>Quality</span>
          {issueCount > 0 ? (
            <span className="rounded-full bg-[var(--surface-primary)] px-1.5 text-[10px] font-semibold">
              {issueCount}
            </span>
          ) : null}
        </button>

        {onOpenAiAssist ? (
          <>
            <div className="mx-0.5 h-4 w-px bg-[var(--border-color)]" />
            <button
              type="button"
              onClick={onOpenAiAssist}
              title="Buka Cozel Editor Assistant"
              className={cn(
                'inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold transition-colors cursor-pointer',
                aiAssistActive
                  ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)] shadow-2xs'
                  : 'bg-[var(--accent-soft)]/80 text-[var(--accent-color)] hover:bg-[var(--accent-soft)]'
              )}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Cozel AI</span>
            </button>
          </>
        ) : null}
      </div>

      <div className="flex items-center gap-1.5">
        <Button
          variant="ghost"
          size="sm"
          disabled={history.past.length === 0}
          onClick={undo}
          title="Undo (Cmd/Ctrl+Z)"
          aria-label="Undo"
        >
          <Undo2 className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={history.future.length === 0}
          onClick={redo}
          title="Redo (Cmd/Ctrl+Shift+Z)"
          aria-label="Redo"
        >
          <Redo2 className="h-4 w-4" />
        </Button>

        <div className="flex items-center gap-0.5 rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] px-1 py-0.5">
          <button
            type="button"
            onClick={() => handleStepZoom(-1)}
            title="Zoom Out"
            aria-label="Zoom Out"
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-primary)] hover:text-[var(--text-primary)] cs-focus cursor-pointer"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <select
            aria-label="Canvas Zoom"
            value={String(zoom)}
            onChange={(e) => setZoom(e.target.value === 'fit' ? 'fit' : Number(e.target.value))}
            className="bg-transparent px-1 text-xs font-medium text-[var(--text-primary)] outline-none cursor-pointer"
          >
            <option value="fit">Fit</option>
            <option value="0.25">25%</option>
            <option value="0.35">35%</option>
            <option value="0.5">50%</option>
            <option value="0.75">75%</option>
            <option value="1">100%</option>
            <option value="1.25">125%</option>
            <option value="1.5">150%</option>
          </select>
          <button
            type="button"
            onClick={() => handleStepZoom(1)}
            title="Zoom In"
            aria-label="Zoom In"
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-primary)] hover:text-[var(--text-primary)] cs-focus cursor-pointer"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
        </div>

        <Button
          variant={snapToGuides ? 'secondary' : 'ghost'}
          size="sm"
          onClick={toggleSnapToGuides}
          title={snapToGuides ? 'Snap Guides Aktif' : 'Snap Guides Nonaktif'}
          aria-label="Toggle Snap Guides"
        >
          <Magnet className="h-3.5 w-3.5" />
        </Button>

        <Button
          variant={showSafeZone ? 'secondary' : 'ghost'}
          size="sm"
          onClick={toggleSafeZone}
          className="inline-flex"
          title="Tampilkan Batas Aman Platform (4:5, 1:1, 9:16)"
        >
          Safe Zone
        </Button>

        <Button variant="outline" size="sm" onClick={onOpenQuality} title="Carousel Quality Checker">
          <ShieldCheck
            className={cn(
              'h-4 w-4',
              qualitySummary.status === 'Critical Issue'
                ? 'text-[var(--danger-color)]'
                : qualitySummary.status === 'Needs Attention'
                  ? 'text-[var(--warning-color)]'
                  : 'text-[var(--success-color)]'
            )}
          />
          <span className="hidden lg:inline">Quality</span>
          {issueCount > 0 ? (
            <span className="rounded-full bg-[var(--surface-secondary)] px-1.5 text-[11px] font-semibold">
              {issueCount}
            </span>
          ) : null}
        </Button>

        <Button variant="outline" size="sm" onClick={onOpenPreview} title="Preview Swipe Carousel">
          <Eye className="h-4 w-4" />
          <span className="hidden lg:inline">Preview</span>
        </Button>

        <Button variant="ghost" size="sm" onClick={onOpenHistory} title="Version History" aria-label="Version History">
          <History className="h-4 w-4" />
        </Button>

        <Button variant="secondary" size="sm" onClick={handleManualSave} title="Save Snapshot (Cmd/Ctrl+S)">
          <Save className="h-4 w-4" />
          <span className="hidden md:inline">Save</span>
        </Button>

        {embedded && onOpenFullEditor ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void flushSave();
              onOpenFullEditor();
            }}
            title="Buka Editor Layar Penuh"
            aria-label="Buka Editor Layar Penuh"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </Button>
        ) : null}

        {/* Primary Export + Quick Export Menu */}
        <div ref={exportMenuRef} className="relative flex items-center">
          <Button
            variant="primary"
            size="sm"
            onClick={onOpenExport}
            className="rounded-r-none border-r border-white/20"
          >
            <Download className="h-4 w-4" />
            <span>Export</span>
          </Button>
          <Button
            variant="primary"
            size="sm"
            aria-label="Menu quick export"
            onClick={() => setExportMenuOpen((v) => !v)}
            className="rounded-l-none px-1.5"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </Button>

          {exportMenuOpen ? (
            <div className="absolute right-0 top-full mt-1.5 w-56 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-1.5 shadow-xl space-y-0.5 text-xs">
              <button
                type="button"
                disabled={quickExporting}
                onClick={() => void handleCopyCurrentPng()}
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-[var(--surface-secondary)] cursor-pointer disabled:opacity-50"
              >
                <Copy className="h-3.5 w-3.5 text-[var(--editorial-highlight)]" />
                <span>Salin Slide #{activeSlideIndex + 1} (PNG)</span>
              </button>
              <button
                type="button"
                disabled={quickExporting}
                onClick={() => void handleDownloadCurrentPng()}
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-[var(--surface-secondary)] cursor-pointer disabled:opacity-50"
              >
                <ImageDown className="h-3.5 w-3.5 text-[var(--editorial-highlight)]" />
                <span>Download Slide #{activeSlideIndex + 1} (PNG)</span>
              </button>
              <button
                type="button"
                disabled={quickExporting}
                onClick={() => void handleQuickExportPptx()}
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left font-medium text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer disabled:opacity-50"
              >
                <Presentation className="h-3.5 w-3.5 text-[var(--editorial-highlight)]" />
                <span>Export PPTX (Canva Editable)</span>
              </button>
              <div className="my-1 border-t border-[var(--border-color)]" />
              <button
                type="button"
                onClick={() => {
                  setExportMenuOpen(false);
                  onOpenExport();
                }}
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left font-medium text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Center (ZIP / PDF / JPG)</span>
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}
