import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Blend,
  BookmarkCheck,
  Copy,
  Hand,
  ImagePlus,
  Lock,
  Magnet,
  MousePointer2,
  Palette,
  Redo2,
  Scaling,
  Shapes,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  Unlock,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { BUILT_IN_TEMPLATES } from '@/constants/templates';
import {
  buildEngagementSticker,
  buildQuickTextElement,
  buildShapeElement,
  ENGAGEMENT_STICKERS,
  RADIUS_CHIPS,
  SHAPE_PRESETS,
  type ShapePresetId,
} from '@/features/carousel-editor/elementPresets';
import { db } from '@/services/storage/db';
import { useEditorStore } from '@/stores/useEditorStore';
import { useToastStore } from '@/stores/useToastStore';
import type { StoredAsset } from '@/types/domain';
import type { AspectRatioKey } from '@/types/project';
import { cn } from '@/utils/cn';
import { createId } from '@/utils/id';
import { compressImageFile } from '@/utils/imageUtils';

export type CanvasToolMode = 'select' | 'hand';
type FlyoutId = 'shapes' | 'engagement' | 'opacity' | 'color' | 'resize' | null;

const QUICK_SWATCHES = [
  '#FFFFFF',
  '#F8F7F4',
  '#F4EFE6',
  '#111111',
  '#1F2933',
  '#2F5D50',
  '#B85D3B',
  '#1D4ED8',
  '#7C3AED',
  '#BE123C',
];

export function DockedCanvasToolstrip({
  activeTool,
  setActiveTool,
  aiAssistActive = false,
  onOpenAiAssist,
}: {
  activeTool: CanvasToolMode;
  setActiveTool: (tool: CanvasToolMode) => void;
  aiAssistActive?: boolean;
  onOpenAiAssist?: () => void;
}) {
  const project = useEditorStore((s) => s.project);
  const activeSlideIndex = useEditorStore((s) => s.activeSlideIndex);
  const selectedElementIds = useEditorStore((s) => s.selectedElementIds);
  const zoom = useEditorStore((s) => s.zoom);
  const history = useEditorStore((s) => s.history);
  const showSafeZone = useEditorStore((s) => s.showSafeZone);
  const snapToGuides = useEditorStore((s) => s.snapToGuides);
  const setZoom = useEditorStore((s) => s.setZoom);
  const toggleSafeZone = useEditorStore((s) => s.toggleSafeZone);
  const toggleSnapToGuides = useEditorStore((s) => s.toggleSnapToGuides);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const addElement = useEditorStore((s) => s.addElement);
  const updateElement = useEditorStore((s) => s.updateElement);
  const updateSlideProperties = useEditorStore((s) => s.updateSlideProperties);
  const applyTemplateStyleToDeck = useEditorStore((s) => s.applyTemplateStyleToDeck);
  const changeDeckAspectRatio = useEditorStore((s) => s.changeDeckAspectRatio);
  const duplicateSelectedElements = useEditorStore((s) => s.duplicateSelectedElements);
  const toggleLockElement = useEditorStore((s) => s.toggleLockElement);
  const reorderElementLayer = useEditorStore((s) => s.reorderElementLayer);
  const deleteSelectedElements = useEditorStore((s) => s.deleteSelectedElements);
  const pushToast = useToastStore((s) => s.pushToast);

  const [flyout, setFlyout] = useState<FlyoutId>(null);
  const [shapeKind, setShapeKind] = useState<ShapePresetId>('rounded-rect');
  const [shapeRadius, setShapeRadius] = useState(16);
  const [shapeFill, setShapeFill] = useState('#2F5D50');

  const wrapRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!flyout) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setFlyout(null);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [flyout]);

  if (!project) return null;
  const slide = project.slides[activeSlideIndex] || project.slides[0];
  if (!slide) return null;

  const selectedEl = slide.elements.find((el) => selectedElementIds.includes(el.id));
  const accent = project.brandSnapshot?.accentColor || '#2F5D50';
  const ink = project.brandSnapshot?.primaryColor || '#1F2933';

  const toggle = (id: FlyoutId) => setFlyout((cur) => (cur === id ? null : id));

  const handleInsertShape = () => {
    addElement(
      buildShapeElement(project, shapeKind, {
        fill: shapeFill || accent,
        radius: shapeRadius,
      })
    );
    setFlyout(null);
    setActiveTool('select');
  };

  const handleUploadImage = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 1600, 0.88);
      const record: StoredAsset = {
        id: createId('asset'),
        projectId: project.id,
        type: 'image',
        name: file.name,
        mimeType: compressed.mimeType,
        dataUrl: compressed.dataUrl,
        width: compressed.width,
        height: compressed.height,
        createdAt: new Date().toISOString(),
      };
      await db.assets.put(record);
      const w = Math.min(720, Math.round(project.width * 0.68));
      addElement({
        type: 'image',
        name: file.name,
        src: compressed.dataUrl,
        assetId: record.id,
        x: Math.round((project.width - w) / 2),
        y: Math.round(project.height * 0.16),
        width: w,
        height: Math.round((compressed.height / Math.max(compressed.width, 1)) * w),
        rotation: 0,
        opacity: 1,
        locked: false,
        hidden: false,
        fit: 'cover',
        borderRadius: 16,
      });
      setActiveTool('select');
      pushToast({ title: 'Gambar ditambahkan ke slide', variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Gagal mengunggah gambar',
        description: err instanceof Error ? err.message : 'File tidak valid',
        variant: 'error',
      });
    } finally {
      e.target.value = '';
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

  const toolBtn = (active: boolean) =>
    cn(
      'inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-medium transition-colors cursor-pointer cs-focus',
      active
        ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)]'
        : 'text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]'
    );

  return (
    <div
      ref={wrapRef}
      role="toolbar"
      aria-label="Canvas quick tools"
      className="relative z-20 flex shrink-0 flex-wrap items-center justify-center gap-1.5 border-b border-[var(--border-color)] bg-[var(--surface-primary)]/95 px-3 py-1.5 backdrop-blur-xs"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={handleUploadImage}
      />

      {/* Left: Mode & Insert Tools */}
      <div className="flex flex-wrap items-center gap-1">
        <div className="flex items-center rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] p-0.5">
          <button
            type="button"
            onClick={() => setActiveTool('select')}
            title="Select Tool (V)"
            aria-label="Select Tool"
            className={toolBtn(activeTool === 'select')}
          >
            <MousePointer2 className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Select</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTool('hand')}
            title="Hand / Pan Tool (H)"
            aria-label="Pan Tool"
            className={toolBtn(activeTool === 'hand')}
          >
            <Hand className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Pan</span>
          </button>
        </div>

        <div className="mx-0.5 h-4 w-px bg-[var(--border-color)]" />

        <button
          type="button"
          onClick={() => {
            addElement(buildQuickTextElement(project, project.brandSnapshot));
            setActiveTool('select');
          }}
          className={toolBtn(false)}
          title="Tambah Teks Cepat"
        >
          <Type className="h-3.5 w-3.5" />
          <span>Teks</span>
        </button>

        {/* Shapes Flyout */}
        <div className="relative">
          <button
            type="button"
            onClick={() => toggle('shapes')}
            className={toolBtn(flyout === 'shapes')}
            title="Sisipkan Bentuk (Shape)"
          >
            <Shapes className="h-3.5 w-3.5" />
            <span>Shape</span>
          </button>
          {flyout === 'shapes' ? (
            <div className="absolute left-0 top-full mt-1.5 w-64 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-3 shadow-xl space-y-2.5">
              <p className="text-[11px] font-semibold text-[var(--text-primary)]">Pilih Bentuk</p>
              <div className="grid grid-cols-3 gap-1">
                {SHAPE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setShapeKind(preset.id);
                      setShapeRadius(preset.id === 'rounded-rect' ? 16 : 0);
                    }}
                    className={cn(
                      'rounded-lg border px-2 py-1 text-[10px] font-medium cursor-pointer',
                      shapeKind === preset.id
                        ? 'border-[var(--accent-color)] bg-[var(--accent-soft)] text-[var(--accent-color)]'
                        : 'border-[var(--border-color)] text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)]'
                    )}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              {shapeKind === 'rounded-rect' || shapeKind === 'rectangle' ? (
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-[10px] text-[var(--text-muted)] mr-1">Radius:</span>
                  {RADIUS_CHIPS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setShapeRadius(r)}
                      className={cn(
                        'rounded px-1.5 py-0.5 text-[10px] border cursor-pointer',
                        shapeRadius === r
                          ? 'border-[var(--accent-color)] bg-[var(--accent-soft)]'
                          : 'border-[var(--border-color)]'
                      )}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              ) : null}
              <div className="flex items-center justify-between gap-2 pt-1">
                <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                  <span>Warna</span>
                  <input
                    type="color"
                    value={shapeFill}
                    onChange={(e) => setShapeFill(e.target.value)}
                    className="h-6 w-8 rounded border border-[var(--border-color)] cursor-pointer"
                  />
                </label>
                <button
                  type="button"
                  onClick={handleInsertShape}
                  className="rounded-lg bg-[var(--accent-color)] px-3 py-1 text-[11px] font-semibold text-[var(--accent-foreground)] cursor-pointer"
                >
                  Sisipkan
                </button>
              </div>
            </div>
          ) : null}
        </div>

        {/* Engagement Stickers Flyout */}
        <div className="relative">
          <button
            type="button"
            onClick={() => toggle('engagement')}
            className={toolBtn(flyout === 'engagement')}
            title="Stiker Swipe & CTA"
          >
            <BookmarkCheck className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Stiker CTA</span>
          </button>
          {flyout === 'engagement' ? (
            <div className="absolute left-0 top-full mt-1.5 w-60 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-2 shadow-xl space-y-1">
              {ENGAGEMENT_STICKERS.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    const pieces = buildEngagementSticker(
                      project,
                      st.id,
                      { accent, ink, surface: '#F8F7F4' },
                      project.deckBranding?.footerText || '@brand'
                    );
                    pieces.forEach((p) => addElement(p));
                    setFlyout(null);
                    setActiveTool('select');
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-xs hover:bg-[var(--surface-secondary)] cursor-pointer"
                >
                  <span className="font-semibold text-[var(--text-primary)]">{st.label}</span>
                  <span className="text-[10px] text-[var(--text-muted)]">{st.hint}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className={toolBtn(false)}
          title="Unggah & Sisipkan Gambar"
        >
          <ImagePlus className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Gambar</span>
        </button>

        {/* Opacity Flyout */}
        {selectedEl ? (
          <div className="relative">
            <button
              type="button"
              onClick={() => toggle('opacity')}
              className={toolBtn(flyout === 'opacity')}
              title="Transparansi Elemen"
            >
              <Blend className="h-3.5 w-3.5" />
              <span>{Math.round(selectedEl.opacity * 100)}%</span>
            </button>
            {flyout === 'opacity' ? (
              <div className="absolute left-0 top-full mt-1.5 w-52 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-3 shadow-xl space-y-2">
                <div className="flex justify-between text-[11px] font-medium">
                  <span>Opasitas</span>
                  <span>{Math.round(selectedEl.opacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={selectedEl.opacity}
                  onChange={(e) => updateElement(selectedEl.id, { opacity: Number(e.target.value) })}
                  className="w-full"
                />
                <div className="grid grid-cols-4 gap-1">
                  {[0.25, 0.5, 0.75, 1].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => updateElement(selectedEl.id, { opacity: v })}
                      className="rounded border border-[var(--border-color)] py-0.5 text-[10px] hover:bg-[var(--surface-secondary)] cursor-pointer"
                    >
                      {Math.round(v * 100)}%
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Background & Theme Flyout */}
        <div className="relative">
          <button
            type="button"
            onClick={() => toggle('color')}
            className={toolBtn(flyout === 'color')}
            title="Warna Latar & Tema"
          >
            <Palette className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Warna</span>
          </button>
          {flyout === 'color' ? (
            <div className="absolute left-0 top-full mt-1.5 w-64 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-3 shadow-xl space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-semibold">
                <span>Background Slide</span>
                <input
                  type="color"
                  value={slide.background || '#FFFFFF'}
                  onChange={(e) =>
                    updateSlideProperties(activeSlideIndex, {
                      background: e.target.value,
                      backgroundGradientTo: undefined,
                      backgroundGradientStops: undefined,
                    })
                  }
                  className="h-6 w-8 rounded border border-[var(--border-color)] cursor-pointer"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Background ${hex}`}
                    onClick={() =>
                      updateSlideProperties(activeSlideIndex, {
                        background: hex,
                        backgroundGradientTo: undefined,
                        backgroundGradientStops: undefined,
                      })
                    }
                    className="h-5 w-5 rounded-full border border-black/15 cursor-pointer"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
              <div className="border-t border-[var(--border-color)] pt-2 space-y-1">
                <p className="text-[10px] font-semibold uppercase text-[var(--text-muted)]">
                  Ganti Tema Deck
                </p>
                <div className="grid grid-cols-2 gap-1 max-h-36 overflow-y-auto cs-scroller">
                  {BUILT_IN_TEMPLATES.slice(0, 8).map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        applyTemplateStyleToDeck(tpl);
                        setFlyout(null);
                      }}
                      className="flex items-center gap-1.5 rounded-lg border border-[var(--border-color)] px-2 py-1 text-left text-[10px] hover:bg-[var(--surface-secondary)] cursor-pointer truncate"
                    >
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/15"
                        style={{ backgroundColor: tpl.palette.accent }}
                      />
                      <span className="truncate">{tpl.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {/* Aspect Ratio Flyout */}
        <div className="relative">
          <button
            type="button"
            onClick={() => toggle('resize')}
            className={toolBtn(flyout === 'resize')}
            title="Ubah Rasio Kanvas"
          >
            <Scaling className="h-3.5 w-3.5" />
            <span>{project.aspectRatio}</span>
          </button>
          {flyout === 'resize' ? (
            <div className="absolute left-0 top-full mt-1.5 w-48 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-2 shadow-xl space-y-1">
              {(
                [
                  ['4:5', 'Portrait (1080×1350)'],
                  ['1:1', 'Square (1080×1080)'],
                  ['9:16', 'Story / Reels (1080×1920)'],
                ] as Array<[AspectRatioKey, string]>
              ).map(([ratio, desc]) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => {
                    changeDeckAspectRatio(ratio);
                    setFlyout(null);
                  }}
                  className={cn(
                    'flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-xs cursor-pointer',
                    project.aspectRatio === ratio
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-color)] font-semibold'
                      : 'hover:bg-[var(--surface-secondary)] text-[var(--text-primary)]'
                  )}
                >
                  <span>{ratio}</span>
                  <span className="text-[10px] text-[var(--text-muted)]">{desc.split(' ')[0]}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="mx-0.5 h-4 w-px bg-[var(--border-color)]" />

        {/* Undo, Redo, Zoom, Snap (Magnet), Safe Zone & Cozel AI */}
        <button
          type="button"
          disabled={history.past.length === 0}
          onClick={undo}
          title="Undo (Cmd/Ctrl+Z)"
          aria-label="Undo"
          className={cn(toolBtn(false), 'disabled:opacity-35')}
        >
          <Undo2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={history.future.length === 0}
          onClick={redo}
          title="Redo (Cmd/Ctrl+Shift+Z)"
          aria-label="Redo"
          className={cn(toolBtn(false), 'disabled:opacity-35')}
        >
          <Redo2 className="h-3.5 w-3.5" />
        </button>

        <div className="flex items-center gap-0.5 rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] px-1 py-0.5">
          <button
            type="button"
            onClick={() => handleStepZoom(-1)}
            title="Zoom Out"
            aria-label="Zoom Out"
            className="rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--surface-primary)] hover:text-[var(--text-primary)] cs-focus cursor-pointer"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <select
            aria-label="Canvas Zoom"
            value={String(zoom)}
            onChange={(e) => setZoom(e.target.value === 'fit' ? 'fit' : Number(e.target.value))}
            className="bg-transparent px-1 text-[11px] font-medium text-[var(--text-primary)] outline-none cursor-pointer"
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
            className="rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--surface-primary)] hover:text-[var(--text-primary)] cs-focus cursor-pointer"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={toggleSnapToGuides}
          title={snapToGuides ? 'Snap Guides Aktif' : 'Snap Guides Nonaktif'}
          aria-label="Toggle Snap Guides"
          className={toolBtn(snapToGuides)}
        >
          <Magnet className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={toggleSafeZone}
          title="Tampilkan Batas Aman Platform"
          className={toolBtn(showSafeZone)}
        >
          <span>Safe Zone</span>
        </button>

        {onOpenAiAssist ? (
          <button
            type="button"
            onClick={onOpenAiAssist}
            title="Buka Cozel Editor Assistant"
            className={cn(
              'inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold transition-colors cursor-pointer cs-focus',
              aiAssistActive
                ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                : 'bg-[var(--accent-soft)]/80 text-[var(--accent-color)] hover:bg-[var(--accent-soft)]'
            )}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Cozel AI</span>
          </button>
        ) : null}
      </div>

      {/* Right: Contextual Quick Actions when Element Selected */}
      {selectedEl ? (
        <div className="flex items-center gap-0.5 rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] px-1 py-0.5">
          <button
            type="button"
            onClick={duplicateSelectedElements}
            title="Duplikat (Cmd/Ctrl+D)"
            className={toolBtn(false)}
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => reorderElementLayer(selectedEl.id, 'up')}
            title="Maju 1 Layer"
            className={toolBtn(false)}
          >
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => reorderElementLayer(selectedEl.id, 'down')}
            title="Mundur 1 Layer"
            className={toolBtn(false)}
          >
            <ArrowDown className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => toggleLockElement(selectedEl.id)}
            title={selectedEl.locked ? 'Buka Kunci' : 'Kunci Elemen'}
            className={toolBtn(selectedEl.locked)}
          >
            {selectedEl.locked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={deleteSelectedElements}
            title="Hapus Elemen"
            className="inline-flex h-7 items-center rounded-lg px-2 text-[var(--danger-color)] hover:bg-[var(--danger-soft)] cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
