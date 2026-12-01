import { useEffect, useState, type ChangeEvent, type ReactNode } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bold,
  ChevronRight,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Italic,
  Layers,
  Lock,
  Move,
  Palette,
  Shapes,
  Sliders,
  Smartphone,
  Sparkles,
  Trash2,
  Type,
  Underline,
  Unlock,
  Upload,
} from 'lucide-react';
import { Button } from '@/components/common/Button';
import { InstagramPreviewPanel } from '@/features/carousel-editor/properties/InstagramPreviewPanel';
import { LAYOUT_DEFINITIONS } from '@/features/templates/layoutEngine';
import { findMissingFonts, getAllAvailableFonts } from '@/services/fonts/fontService';
import { useEditorStore } from '@/stores/useEditorStore';
import { useToastStore } from '@/stores/useToastStore';
import type { FontRecord } from '@/types/domain';
import type {
  AspectRatioKey,
  BrandLogoPlacement,
  FooterBrandingAlign,
  ImageSlideElement,
  LayoutId,
  ShapeSlideElement,
  SlideElement,
  SlideType,
  TextSlideElement,
} from '@/types/project';
import { cn } from '@/utils/cn';
import { compressImageFile } from '@/utils/imageUtils';

type RightTab = 'inspector' | 'preview-ig';
type SlideModuleId = 'slide' | 'branding' | 'dimensions';
type ElementModuleId = 'typography' | 'shape' | 'image' | 'transform' | 'align' | 'effects';

const QUICK_BG_COLORS = ['#FFFFFF', '#F8F7F4', '#F4EFE6', '#111111', '#1F2933', '#2F5D50', '#B85D3B'];

function InspectorModalCard({
  title,
  subtitle,
  icon: Icon,
  collapsed,
  onToggleCollapse,
  onMoveUp,
  onMoveDown,
  isFirst,
  isLast,
  children,
}: {
  title: string;
  subtitle?: string;
  icon: typeof Sliders;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  isFirst: boolean;
  isLast: boolean;
  children: ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/55">
      <div
        onClick={onToggleCollapse}
        className="flex items-center justify-between gap-1.5 px-3 py-2 cursor-pointer hover:bg-[var(--surface-elevated)]/60 transition-colors"
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--editorial-highlight)]" />
          <span className="truncate text-[11px] font-semibold uppercase tracking-wider text-[var(--text-primary)]">
            {title}
          </span>
          {subtitle ? (
            <span className="shrink-0 rounded-full bg-[var(--accent-soft)] px-1.5 py-0.5 text-[9px] font-medium text-[var(--accent-color)]">
              {subtitle}
            </span>
          ) : null}
        </div>
        <div onClick={(e) => e.stopPropagation()} className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            disabled={isFirst}
            onClick={onMoveUp}
            title="Geser ke atas"
            className="rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-25 cursor-pointer"
          >
            <ArrowUp className="h-3 w-3" />
          </button>
          <button
            type="button"
            disabled={isLast}
            onClick={onMoveDown}
            title="Geser ke bawah"
            className="rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-25 cursor-pointer"
          >
            <ArrowDown className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={onToggleCollapse}
            title={collapsed ? 'Buka panel' : 'Lipat panel'}
            className="rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <ChevronRight className={cn('h-3.5 w-3.5 transition-transform', !collapsed && 'rotate-90')} />
          </button>
        </div>
      </div>

      {!collapsed ? (
        <div className="border-t border-[var(--border-color)]/70 p-3 space-y-2.5">{children}</div>
      ) : null}
    </div>
  );
}

function reorderIds<T extends string>(list: T[], id: T, dir: -1 | 1): T[] {
  const idx = list.indexOf(id);
  const nextIdx = idx + dir;
  if (idx < 0 || nextIdx < 0 || nextIdx >= list.length) return list;
  const copy = [...list];
  [copy[idx], copy[nextIdx]] = [copy[nextIdx], copy[idx]];
  return copy;
}

export function RightPropertiesPanel({ compact = false }: { compact?: boolean }) {
  const project = useEditorStore((s) => s.project);
  const activeSlideIndex = useEditorStore((s) => s.activeSlideIndex);
  const selectedElementIds = useEditorStore((s) => s.selectedElementIds);
  const clipboardElements = useEditorStore((s) => s.clipboardElements);

  const updateSlideProperties = useEditorStore((s) => s.updateSlideProperties);
  const updateProjectDimensions = useEditorStore((s) => s.updateProjectDimensions);
  const changeDeckAspectRatio = useEditorStore((s) => s.changeDeckAspectRatio);
  const updateDeckBranding = useEditorStore((s) => s.updateDeckBranding);
  const updateElement = useEditorStore((s) => s.updateElement);
  const alignSelectedElements = useEditorStore((s) => s.alignSelectedElements);
  const distributeSelectedElements = useEditorStore((s) => s.distributeSelectedElements);
  const reorderElementLayer = useEditorStore((s) => s.reorderElementLayer);
  const duplicateSelectedElements = useEditorStore((s) => s.duplicateSelectedElements);
  const copySelectedElements = useEditorStore((s) => s.copySelectedElements);
  const pasteElements = useEditorStore((s) => s.pasteElements);
  const toggleLockElement = useEditorStore((s) => s.toggleLockElement);
  const toggleHideElement = useEditorStore((s) => s.toggleHideElement);
  const deleteSelectedElements = useEditorStore((s) => s.deleteSelectedElements);
  const pushToast = useToastStore((s) => s.pushToast);

  const [fonts, setFonts] = useState<FontRecord[]>([]);
  const [rightTab, setRightTab] = useState<RightTab>('inspector');
  const [collapsedMap, setCollapsedMap] = useState<Record<string, boolean>>({});
  const [slideOrder, setSlideOrder] = useState<SlideModuleId[]>(['slide', 'branding', 'dimensions']);
  const [elOrder, setElOrder] = useState<ElementModuleId[]>([
    'typography',
    'shape',
    'image',
    'transform',
    'align',
    'effects',
  ]);

  useEffect(() => {
    void getAllAvailableFonts(false).then(setFonts);
  }, []);

  if (!project) return null;
  const slide = project.slides[activeSlideIndex];
  if (!slide) return null;

  const selectedElements = slide.elements.filter((el) => selectedElementIds.includes(el.id));
  const primary: SlideElement | undefined = selectedElements[0];

  const usedFamilies = slide.elements
    .filter((el): el is TextSlideElement => el.type === 'text' || el.type === 'heading' || el.type === 'paragraph')
    .map((el) => el.fontFamily);
  const missingFonts = findMissingFonts(usedFamilies, fonts);

  const isText =
    primary && (primary.type === 'text' || primary.type === 'heading' || primary.type === 'paragraph');
  const isShape =
    primary &&
    (primary.type === 'rect' ||
      primary.type === 'circle' ||
      primary.type === 'line' ||
      primary.type === 'divider' ||
      primary.type === 'svg');
  const isImage = primary && (primary.type === 'image' || primary.type === 'logo');

  const toggleCollapse = (id: string) =>
    setCollapsedMap((prev) => ({ ...prev, [id]: !prev[id] }));

  const handleReplaceImage = async (e: ChangeEvent<HTMLInputElement>) => {
    if (!primary || !isImage) return;
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 1600, 0.88);
      updateElement(primary.id, { src: compressed.dataUrl });
      pushToast({ title: 'Gambar berhasil diganti', variant: 'success' });
    } catch {
      pushToast({ title: 'Gagal mengganti gambar', variant: 'error' });
    } finally {
      e.target.value = '';
    }
  };

  const visibleElModules = elOrder.filter((id) => {
    if (id === 'typography') return Boolean(isText);
    if (id === 'shape') return Boolean(isShape);
    if (id === 'image') return Boolean(isImage);
    return true;
  });

  return (
    <aside
      aria-label="Contextual properties panel"
      className={cn(
        'cs-scroller shrink-0 overflow-y-auto border-l border-[var(--border-color)] bg-[var(--surface-primary)] space-y-3',
        compact ? 'w-56 p-2.5' : 'w-72 p-3.5'
      )}
    >
      {/* Top Tab Switcher (Inspector vs Preview IG) */}
      <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-1">
        <button
          type="button"
          onClick={() => setRightTab('inspector')}
          className={cn(
            'inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-semibold cursor-pointer transition-colors',
            rightTab === 'inspector'
              ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          )}
        >
          <Sliders className="h-3.5 w-3.5" />
          <span>Inspector</span>
        </button>
        <button
          type="button"
          onClick={() => setRightTab('preview-ig')}
          className={cn(
            'inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-semibold cursor-pointer transition-colors',
            rightTab === 'preview-ig'
              ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          )}
        >
          <Smartphone className="h-3.5 w-3.5" />
          <span>Preview IG</span>
        </button>
      </div>

      {missingFonts.length > 0 ? (
        <div className="flex items-start gap-2 rounded-xl border border-[var(--warning-color)]/40 bg-[var(--warning-soft)] p-2.5 text-xs text-[var(--warning-color)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">Missing font detected</p>
            <p className="mt-0.5 opacity-90">
              {missingFonts.join(', ')} is not installed or uploaded in Settings → Font Manager.
            </p>
          </div>
        </div>
      ) : null}

      {rightTab === 'preview-ig' ? (
        <InstagramPreviewPanel />
      ) : !primary ? (
        /* Slide-level Modular Inspector */
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
              Slide Properties
            </h2>
            <span className="text-[11px] text-[var(--text-muted)]">
              {project.width} × {project.height}
            </span>
          </div>

          {slideOrder.map((modId, idx) => {
            const isFirst = idx === 0;
            const isLast = idx === slideOrder.length - 1;
            const onUp = () => setSlideOrder((o) => reorderIds(o, modId, -1));
            const onDown = () => setSlideOrder((o) => reorderIds(o, modId, 1));

            if (modId === 'slide') {
              return (
                <InspectorModalCard
                  key="slide"
                  title="Background & Layout"
                  subtitle={slide.layout}
                  icon={Palette}
                  collapsed={Boolean(collapsedMap.slide)}
                  onToggleCollapse={() => toggleCollapse('slide')}
                  onMoveUp={onUp}
                  onMoveDown={onDown}
                  isFirst={isFirst}
                  isLast={isLast}
                >
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block text-xs text-[var(--text-secondary)]">
                      Primary Color
                      <div className="mt-1 flex items-center gap-1.5">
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
                          className="h-8 w-9 rounded border border-[var(--border-color)] cursor-pointer"
                        />
                        <input
                          type="text"
                          value={slide.background || '#FFFFFF'}
                          onChange={(e) =>
                            updateSlideProperties(activeSlideIndex, {
                              background: e.target.value,
                              backgroundGradientTo: undefined,
                              backgroundGradientStops: undefined,
                            })
                          }
                          className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-xs"
                        />
                      </div>
                    </label>
                    <label className="block text-xs text-[var(--text-secondary)]">
                      Gradient To
                      <div className="mt-1 flex items-center gap-1.5">
                        <input
                          type="color"
                          value={slide.backgroundGradientTo || slide.background || '#FFFFFF'}
                          onChange={(e) =>
                            updateSlideProperties(activeSlideIndex, {
                              backgroundGradientTo: e.target.value,
                              backgroundGradientStops: undefined,
                            })
                          }
                          className="h-8 w-9 rounded border border-[var(--border-color)] cursor-pointer"
                        />
                        {slide.backgroundGradientTo || slide.backgroundGradientStops ? (
                          <Button
                            variant="ghost"
                            size="xs"
                            onClick={() =>
                              updateSlideProperties(activeSlideIndex, {
                                backgroundGradientTo: undefined,
                                backgroundGradientStops: undefined,
                              })
                            }
                          >
                            Solid
                          </Button>
                        ) : null}
                      </div>
                    </label>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_BG_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`Set slide color ${hex}`}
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

                  <label className="block text-xs text-[var(--text-secondary)]">
                    Slide Type
                    <select
                      value={slide.type}
                      onChange={(e) => updateSlideProperties(activeSlideIndex, { type: e.target.value as SlideType })}
                      className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                    >
                      <option value="cover">Cover</option>
                      <option value="content">Content</option>
                      <option value="list">List</option>
                      <option value="quote">Quote</option>
                      <option value="comparison">Comparison</option>
                      <option value="stats">Statistics</option>
                      <option value="image-text">Image + Text</option>
                      <option value="full-image">Full Image</option>
                      <option value="cta">CTA / Closing</option>
                    </select>
                  </label>

                  <label className="block text-xs text-[var(--text-secondary)]">
                    Active Layout
                    <select
                      value={slide.layout}
                      onChange={(e) => updateSlideProperties(activeSlideIndex, { layout: e.target.value as LayoutId })}
                      className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                    >
                      {LAYOUT_DEFINITIONS.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </InspectorModalCard>
              );
            }

            if (modId === 'branding') {
              return (
                <InspectorModalCard
                  key="branding"
                  title="Branding & Footer"
                  icon={Sparkles}
                  collapsed={Boolean(collapsedMap.branding)}
                  onToggleCollapse={() => toggleCollapse('branding')}
                  onMoveUp={onUp}
                  onMoveDown={onDown}
                  isFirst={isFirst}
                  isLast={isLast}
                >
                  <label className="block text-xs text-[var(--text-secondary)]">
                    Teks Footer / Handle
                    <input
                      type="text"
                      value={project.deckBranding?.footerText || ''}
                      onChange={(e) => updateDeckBranding({ footerText: e.target.value })}
                      placeholder="@brand • Nama Anda"
                      className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                    />
                  </label>

                  <div className="space-y-1">
                    <span className="text-xs text-[var(--text-secondary)]">Posisi Teks Footer</span>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          ['left', 'Kiri'],
                          ['center', 'Tengah'],
                          ['right', 'Kanan'],
                        ] as Array<[FooterBrandingAlign, string]>
                      ).map(([val, label]) => (
                        <Button
                          key={val}
                          size="xs"
                          variant={(project.deckBranding?.footerAlign || 'left') === val ? 'primary' : 'outline'}
                          onClick={() => updateDeckBranding({ footerAlign: val })}
                        >
                          {label}
                        </Button>
                      ))}
                    </div>
                  </div>

                  <label className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)]/55 px-2.5 py-1.5 text-xs text-[var(--text-primary)] cursor-pointer">
                    <span>Sertakan Logo Brand</span>
                    <input
                      type="checkbox"
                      checked={Boolean(project.deckBranding?.showLogo && project.deckBranding?.logoDataUrl)}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        const fallbackLogo = project.deckBranding?.logoDataUrl || project.brandSnapshot?.logoDataUrl;
                        updateDeckBranding({
                          showLogo: checked,
                          ...(checked && fallbackLogo ? { logoDataUrl: fallbackLogo } : {}),
                        });
                      }}
                    />
                  </label>

                  {project.deckBranding?.showLogo && project.deckBranding?.logoDataUrl ? (
                    <div className="space-y-2 rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)]/35 p-2.5">
                      <label className="block text-xs text-[var(--text-secondary)]">
                        Posisi Logo Brand
                        <select
                          value={project.deckBranding?.logoPlacement || 'top-right'}
                          onChange={(e) =>
                            updateDeckBranding({ logoPlacement: e.target.value as BrandLogoPlacement })
                          }
                          className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                        >
                          <option value="top-right">Pojok Kanan Atas</option>
                          <option value="top-left">Pojok Kiri Atas</option>
                          <option value="top-center">Tengah Atas</option>
                          <option value="footer">Sejajar Footer Bawah</option>
                        </select>
                      </label>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                          <span>Ukuran Logo</span>
                          <span className="font-semibold text-[var(--text-primary)]">
                            {project.deckBranding?.logoWidth || 140}px
                          </span>
                        </div>
                        <input
                          type="range"
                          min={48}
                          max={280}
                          step={8}
                          value={project.deckBranding?.logoWidth || 140}
                          onChange={(e) => {
                            const w = Number(e.target.value);
                            const ratio =
                              project.deckBranding?.logoWidth && project.deckBranding?.logoHeight
                                ? project.deckBranding.logoHeight / project.deckBranding.logoWidth
                                : 0.35;
                            updateDeckBranding({
                              logoWidth: w,
                              logoHeight: Math.max(24, Math.round(w * ratio)),
                            });
                          }}
                          className="w-full"
                        />
                        <div className="grid grid-cols-3 gap-1">
                          {(
                            [
                              ['Kecil', 88],
                              ['Sedang', 144],
                              ['Besar', 216],
                            ] as const
                          ).map(([label, w]) => (
                            <Button
                              key={label}
                              size="xs"
                              variant={(project.deckBranding?.logoWidth || 140) === w ? 'primary' : 'outline'}
                              onClick={() => {
                                const ratio =
                                  project.deckBranding?.logoWidth && project.deckBranding?.logoHeight
                                    ? project.deckBranding.logoHeight / project.deckBranding.logoWidth
                                    : 0.35;
                                updateDeckBranding({
                                  logoWidth: w,
                                  logoHeight: Math.max(24, Math.round(w * ratio)),
                                });
                              }}
                            >
                              {label}
                            </Button>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : null}
                </InspectorModalCard>
              );
            }

            return (
              <InspectorModalCard
                key="dimensions"
                title="Dimensions & Notes"
                subtitle={project.aspectRatio}
                icon={Move}
                collapsed={Boolean(collapsedMap.dimensions)}
                onToggleCollapse={() => toggleCollapse('dimensions')}
                onMoveUp={onUp}
                onMoveDown={onDown}
                isFirst={isFirst}
                isLast={isLast}
              >
                <div className="grid grid-cols-3 gap-1">
                  {(['4:5', '1:1', '9:16'] as AspectRatioKey[]).map((ratio) => (
                    <Button
                      key={ratio}
                      size="xs"
                      variant={project.aspectRatio === ratio ? 'primary' : 'outline'}
                      onClick={() => changeDeckAspectRatio(ratio)}
                    >
                      {ratio}
                    </Button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-xs text-[var(--text-secondary)]">
                    Width (px)
                    <input
                      type="number"
                      min={320}
                      max={4096}
                      value={project.width}
                      onChange={(e) => updateProjectDimensions(Number(e.target.value) || 1080, project.height)}
                      className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-xs"
                    />
                  </label>
                  <label className="text-xs text-[var(--text-secondary)]">
                    Height (px)
                    <input
                      type="number"
                      min={320}
                      max={4096}
                      value={project.height}
                      onChange={(e) => updateProjectDimensions(project.width, Number(e.target.value) || 1350)}
                      className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-xs"
                    />
                  </label>
                </div>
                <textarea
                  rows={3}
                  value={slide.notes || ''}
                  onChange={(e) => updateSlideProperties(activeSlideIndex, { notes: e.target.value })}
                  placeholder="Speaker notes or design reminders..."
                  className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                />
              </InspectorModalCard>
            );
          })}
        </div>
      ) : (
        /* Element-level Modular Inspector */
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="truncate text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
                {primary.name}
              </h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                {selectedElements.length > 1 ? `${selectedElements.length} elements selected` : primary.type}
              </p>
            </div>
          </div>

          {/* Element Quick Action Bar */}
          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-1.5">
            <Button size="xs" variant="ghost" onClick={duplicateSelectedElements} title="Duplikat">
              <CopyPlus className="h-3.5 w-3.5" />
            </Button>
            <Button size="xs" variant="ghost" onClick={copySelectedElements} title="Copy">
              <Copy className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="xs"
              variant="ghost"
              disabled={clipboardElements.length === 0}
              onClick={pasteElements}
              title="Paste"
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
            </Button>
            <Button size="xs" variant="ghost" onClick={() => toggleLockElement(primary.id)} title="Lock/Unlock">
              {primary.locked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
            </Button>
            <Button size="xs" variant="ghost" onClick={() => toggleHideElement(primary.id)} title="Show/Hide">
              {primary.hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </Button>
            <Button size="xs" variant="ghost" onClick={deleteSelectedElements} title="Delete">
              <Trash2 className="h-3.5 w-3.5 text-[var(--danger-color)]" />
            </Button>
          </div>

          {visibleElModules.map((modId, idx) => {
            const isFirst = idx === 0;
            const isLast = idx === visibleElModules.length - 1;
            const onUp = () => setElOrder((o) => reorderIds(o, modId, -1));
            const onDown = () => setElOrder((o) => reorderIds(o, modId, 1));

            if (modId === 'typography' && isText) {
              const tEl = primary as TextSlideElement;
              return (
                <InspectorModalCard
                  key="typography"
                  title="Typography"
                  subtitle={`${tEl.fontSize}px`}
                  icon={Type}
                  collapsed={Boolean(collapsedMap.typography)}
                  onToggleCollapse={() => toggleCollapse('typography')}
                  onMoveUp={onUp}
                  onMoveDown={onDown}
                  isFirst={isFirst}
                  isLast={isLast}
                >
                  <textarea
                    aria-label="Text content"
                    rows={3}
                    value={tEl.text}
                    onChange={(e) => updateElement(primary.id, { text: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                  />

                  <label className="block text-xs text-[var(--text-secondary)]">
                    Font Family
                    <select
                      value={tEl.fontFamily}
                      onChange={(e) => updateElement(primary.id, { fontFamily: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1.5 text-xs"
                    >
                      {fonts.map((f) => (
                        <option key={f.id} value={f.family}>
                          {f.name} ({f.category})
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-xs text-[var(--text-secondary)]">
                      Size (px)
                      <input
                        type="number"
                        min={10}
                        max={240}
                        value={tEl.fontSize}
                        onChange={(e) => updateElement(primary.id, { fontSize: Number(e.target.value) || 24 })}
                        className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-xs"
                      />
                    </label>
                    <label className="text-xs text-[var(--text-secondary)]">
                      Weight
                      <select
                        value={tEl.fontWeight}
                        onChange={(e) => updateElement(primary.id, { fontWeight: Number(e.target.value) })}
                        className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-xs"
                      >
                        {[300, 400, 500, 600, 700, 800, 900].map((w) => (
                          <option key={w} value={w}>
                            {w}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    <Button
                      size="xs"
                      variant={tEl.fontWeight >= 700 ? 'primary' : 'outline'}
                      onClick={() => updateElement(primary.id, { fontWeight: tEl.fontWeight >= 700 ? 400 : 700 })}
                      aria-label="Toggle Bold"
                    >
                      <Bold className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="xs"
                      variant={tEl.italic ? 'primary' : 'outline'}
                      onClick={() => updateElement(primary.id, { italic: !tEl.italic })}
                      aria-label="Toggle Italic"
                    >
                      <Italic className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="xs"
                      variant={tEl.underline ? 'primary' : 'outline'}
                      onClick={() => updateElement(primary.id, { underline: !tEl.underline })}
                      aria-label="Toggle Underline"
                    >
                      <Underline className="h-3.5 w-3.5" />
                    </Button>
                    <div className="mx-1 h-4 w-px bg-[var(--border-color)]" />
                    {(
                      [
                        ['left', AlignLeft],
                        ['center', AlignCenter],
                        ['right', AlignRight],
                        ['justify', AlignJustify],
                      ] as const
                    ).map(([align, Icon]) => (
                      <Button
                        key={align}
                        size="xs"
                        variant={tEl.textAlign === align ? 'primary' : 'outline'}
                        onClick={() => updateElement(primary.id, { textAlign: align })}
                        aria-label={`Align ${align}`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </Button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-xs text-[var(--text-secondary)]">
                      Line Height
                      <input
                        type="number"
                        step={0.05}
                        min={0.8}
                        max={3}
                        value={tEl.lineHeight}
                        onChange={(e) => updateElement(primary.id, { lineHeight: Number(e.target.value) || 1.3 })}
                        className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-xs"
                      />
                    </label>
                    <label className="text-xs text-[var(--text-secondary)]">
                      Letter Spacing
                      <input
                        type="number"
                        step={10}
                        min={-100}
                        max={800}
                        value={tEl.letterSpacing}
                        onChange={(e) => updateElement(primary.id, { letterSpacing: Number(e.target.value) || 0 })}
                        className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-xs"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-xs text-[var(--text-secondary)]">
                      Text Transform
                      <select
                        value={tEl.textTransform}
                        onChange={(e) =>
                          updateElement(primary.id, {
                            textTransform: e.target.value as TextSlideElement['textTransform'],
                          })
                        }
                        className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-xs"
                      >
                        <option value="none">Normal</option>
                        <option value="uppercase">UPPERCASE</option>
                        <option value="lowercase">lowercase</option>
                        <option value="capitalize">Capitalize</option>
                      </select>
                    </label>

                    <label className="text-xs text-[var(--text-secondary)]">
                      Text Color
                      <div className="mt-1 flex items-center gap-1.5">
                        <input
                          type="color"
                          value={tEl.color}
                          onChange={(e) => updateElement(primary.id, { color: e.target.value })}
                          className="h-7 w-9 rounded border border-[var(--border-color)] cursor-pointer"
                        />
                        <input
                          type="text"
                          value={tEl.color}
                          onChange={(e) => updateElement(primary.id, { color: e.target.value })}
                          className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-xs"
                        />
                      </div>
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-xs text-[var(--text-secondary)]">
                      Stroke Color
                      <input
                        type="color"
                        value={tEl.strokeColor || '#000000'}
                        onChange={(e) => updateElement(primary.id, { strokeColor: e.target.value })}
                        className="mt-1 block h-7 w-full rounded border border-[var(--border-color)] cursor-pointer"
                      />
                    </label>
                    <label className="text-xs text-[var(--text-secondary)]">
                      Stroke Width
                      <input
                        type="number"
                        min={0}
                        max={20}
                        value={tEl.strokeWidth || 0}
                        onChange={(e) => updateElement(primary.id, { strokeWidth: Number(e.target.value) || 0 })}
                        className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-xs"
                      />
                    </label>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                    <span>Highlight Bg</span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        value={tEl.backgroundColor || '#FFFFFF'}
                        onChange={(e) => updateElement(primary.id, { backgroundColor: e.target.value })}
                        className="h-7 w-8 rounded border border-[var(--border-color)] cursor-pointer"
                      />
                      {tEl.backgroundColor ? (
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => updateElement(primary.id, { backgroundColor: undefined })}
                        >
                          Clear
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </InspectorModalCard>
              );
            }

            if (modId === 'shape' && isShape) {
              const sEl = primary as ShapeSlideElement;
              return (
                <InspectorModalCard
                  key="shape"
                  title="Shape & Stroke"
                  icon={Shapes}
                  collapsed={Boolean(collapsedMap.shape)}
                  onToggleCollapse={() => toggleCollapse('shape')}
                  onMoveUp={onUp}
                  onMoveDown={onDown}
                  isFirst={isFirst}
                  isLast={isLast}
                >
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-xs text-[var(--text-secondary)]">
                      Fill Color
                      <input
                        type="color"
                        value={sEl.fill || '#CBD5E1'}
                        onChange={(e) => updateElement(primary.id, { fill: e.target.value })}
                        className="mt-1 block h-8 w-full rounded border border-[var(--border-color)] cursor-pointer"
                      />
                    </label>
                    {primary.type !== 'svg' ? (
                      <label className="text-xs text-[var(--text-secondary)]">
                        Stroke Color
                        <input
                          type="color"
                          value={sEl.stroke === 'transparent' ? '#000000' : sEl.stroke || '#000000'}
                          onChange={(e) => updateElement(primary.id, { stroke: e.target.value })}
                          className="mt-1 block h-8 w-full rounded border border-[var(--border-color)] cursor-pointer"
                        />
                      </label>
                    ) : null}
                  </div>
                  {primary.type !== 'svg' ? (
                    <div className="grid grid-cols-2 gap-2">
                      <label className="text-xs text-[var(--text-secondary)]">
                        Stroke Width
                        <input
                          type="number"
                          min={0}
                          max={40}
                          value={sEl.strokeWidth || 0}
                          onChange={(e) => updateElement(primary.id, { strokeWidth: Number(e.target.value) || 0 })}
                          className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-xs"
                        />
                      </label>
                      {primary.type === 'rect' ? (
                        <label className="text-xs text-[var(--text-secondary)]">
                          Radius
                          <input
                            type="number"
                            min={0}
                            max={999}
                            value={sEl.borderRadius}
                            onChange={(e) => updateElement(primary.id, { borderRadius: Number(e.target.value) || 0 })}
                            className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-xs"
                          />
                        </label>
                      ) : null}
                    </div>
                  ) : null}
                  {primary.type === 'rect' ? (
                    <div className="flex flex-wrap gap-1">
                      {[0, 8, 16, 24, 50].map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => updateElement(primary.id, { borderRadius: r })}
                          className="rounded border border-[var(--border-color)] px-2 py-0.5 text-[10px] hover:bg-[var(--surface-primary)] cursor-pointer"
                        >
                          {r}px
                        </button>
                      ))}
                    </div>
                  ) : null}
                </InspectorModalCard>
              );
            }

            if (modId === 'image' && isImage) {
              const iEl = primary as ImageSlideElement;
              return (
                <InspectorModalCard
                  key="image"
                  title="Image Appearance"
                  icon={ImageIcon}
                  collapsed={Boolean(collapsedMap.image)}
                  onToggleCollapse={() => toggleCollapse('image')}
                  onMoveUp={onUp}
                  onMoveDown={onDown}
                  isFirst={isFirst}
                  isLast={isLast}
                >
                  <label className="block text-xs text-[var(--text-secondary)]">
                    Corner Radius ({iEl.borderRadius}px)
                    <input
                      type="range"
                      min={0}
                      max={160}
                      value={iEl.borderRadius}
                      onChange={(e) => updateElement(primary.id, { borderRadius: Number(e.target.value) })}
                      className="mt-1 w-full"
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-1">
                    {(['cover', 'contain'] as const).map((fit) => (
                      <Button
                        key={fit}
                        size="xs"
                        variant={iEl.fit === fit ? 'primary' : 'outline'}
                        onClick={() => updateElement(primary.id, { fit })}
                        className="capitalize"
                      >
                        {fit}
                      </Button>
                    ))}
                  </div>

                  <label className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border-color)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-primary)] cursor-pointer">
                    <Upload className="h-3.5 w-3.5" />
                    <span>Ganti Gambar</span>
                    <input type="file" accept="image/*" className="sr-only" onChange={handleReplaceImage} />
                  </label>
                </InspectorModalCard>
              );
            }

            if (modId === 'transform') {
              return (
                <InspectorModalCard
                  key="transform"
                  title="Layout & Transform"
                  subtitle={`${Math.round(primary.opacity * 100)}%`}
                  icon={Move}
                  collapsed={Boolean(collapsedMap.transform)}
                  onToggleCollapse={() => toggleCollapse('transform')}
                  onMoveUp={onUp}
                  onMoveDown={onDown}
                  isFirst={isFirst}
                  isLast={isLast}
                >
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-xs text-[var(--text-secondary)]">
                      X
                      <input
                        type="number"
                        value={primary.x}
                        onChange={(e) => updateElement(primary.id, { x: Number(e.target.value) || 0 })}
                        className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-xs"
                      />
                    </label>
                    <label className="text-xs text-[var(--text-secondary)]">
                      Y
                      <input
                        type="number"
                        value={primary.y}
                        onChange={(e) => updateElement(primary.id, { y: Number(e.target.value) || 0 })}
                        className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-xs"
                      />
                    </label>
                    <label className="text-xs text-[var(--text-secondary)]">
                      Width
                      <input
                        type="number"
                        min={10}
                        value={primary.width}
                        onChange={(e) => updateElement(primary.id, { width: Math.max(10, Number(e.target.value) || 100) })}
                        className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-xs"
                      />
                    </label>
                    <label className="text-xs text-[var(--text-secondary)]">
                      Height
                      <input
                        type="number"
                        min={2}
                        value={primary.height}
                        onChange={(e) => updateElement(primary.id, { height: Math.max(2, Number(e.target.value) || 40) })}
                        className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-xs"
                      />
                    </label>
                  </div>

                  <div className="flex items-end gap-2">
                    <label className="flex-1 text-xs text-[var(--text-secondary)]">
                      Rotation (°)
                      <input
                        type="number"
                        min={-360}
                        max={360}
                        value={primary.rotation}
                        onChange={(e) => updateElement(primary.id, { rotation: Number(e.target.value) || 0 })}
                        className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-xs"
                      />
                    </label>
                    <div className="flex gap-1">
                      {[-90, 0, 90].map((deg) => (
                        <Button
                          key={deg}
                          size="xs"
                          variant="outline"
                          onClick={() => updateElement(primary.id, { rotation: deg })}
                        >
                          {deg}°
                        </Button>
                      ))}
                    </div>
                  </div>

                  <label className="block text-xs text-[var(--text-secondary)]">
                    Opacity ({Math.round(primary.opacity * 100)}%)
                    <input
                      type="range"
                      min={0.05}
                      max={1}
                      step={0.05}
                      value={primary.opacity}
                      onChange={(e) => updateElement(primary.id, { opacity: Number(e.target.value) })}
                      className="mt-1 w-full"
                    />
                  </label>
                </InspectorModalCard>
              );
            }

            if (modId === 'align') {
              return (
                <InspectorModalCard
                  key="align"
                  title="Alignment & Order"
                  icon={Layers}
                  collapsed={Boolean(collapsedMap.align)}
                  onToggleCollapse={() => toggleCollapse('align')}
                  onMoveUp={onUp}
                  onMoveDown={onDown}
                  isFirst={isFirst}
                  isLast={isLast}
                >
                  <div className="grid grid-cols-3 gap-1">
                    {(['left', 'center', 'right', 'top', 'middle', 'bottom'] as const).map((pos) => (
                      <Button
                        key={pos}
                        size="xs"
                        variant="outline"
                        onClick={() => alignSelectedElements(pos)}
                        className="capitalize"
                      >
                        {pos}
                      </Button>
                    ))}
                  </div>
                  {selectedElements.length >= 3 ? (
                    <div className="grid grid-cols-2 gap-1 pt-1">
                      <Button size="xs" variant="secondary" onClick={() => distributeSelectedElements('horizontal')}>
                        Distribute H
                      </Button>
                      <Button size="xs" variant="secondary" onClick={() => distributeSelectedElements('vertical')}>
                        Distribute V
                      </Button>
                    </div>
                  ) : null}
                  <div className="grid grid-cols-2 gap-1 pt-1">
                    <Button size="xs" variant="outline" onClick={() => reorderElementLayer(primary.id, 'up')}>
                      Bring Forward
                    </Button>
                    <Button size="xs" variant="outline" onClick={() => reorderElementLayer(primary.id, 'down')}>
                      Send Backward
                    </Button>
                    <Button size="xs" variant="outline" onClick={() => reorderElementLayer(primary.id, 'front')}>
                      To Front
                    </Button>
                    <Button size="xs" variant="outline" onClick={() => reorderElementLayer(primary.id, 'back')}>
                      To Back
                    </Button>
                  </div>
                </InspectorModalCard>
              );
            }

            if (modId === 'effects') {
              return (
                <InspectorModalCard
                  key="effects"
                  title="Effects"
                  icon={Sparkles}
                  collapsed={Boolean(collapsedMap.effects)}
                  onToggleCollapse={() => toggleCollapse('effects')}
                  onMoveUp={onUp}
                  onMoveDown={onDown}
                  isFirst={isFirst}
                  isLast={isLast}
                >
                  <label className="flex items-center justify-between text-xs text-[var(--text-secondary)] cursor-pointer">
                    <span>Drop Shadow</span>
                    <input
                      type="checkbox"
                      checked={Boolean(primary.shadow?.enabled)}
                      onChange={(e) =>
                        updateElement(primary.id, {
                          shadow: {
                            enabled: e.target.checked,
                            color: primary.shadow?.color || 'rgba(15, 23, 42, 0.25)',
                            blur: primary.shadow?.blur ?? 14,
                            offsetX: primary.shadow?.offsetX ?? 0,
                            offsetY: primary.shadow?.offsetY ?? 6,
                          },
                        })
                      }
                    />
                  </label>
                  {primary.shadow?.enabled ? (
                    <div className="grid grid-cols-3 gap-1.5 pt-1">
                      <label className="text-[10px] text-[var(--text-secondary)]">
                        Blur
                        <input
                          type="number"
                          min={0}
                          max={60}
                          value={primary.shadow.blur}
                          onChange={(e) =>
                            updateElement(primary.id, {
                              shadow: { ...primary.shadow!, blur: Number(e.target.value) || 0 },
                            })
                          }
                          className="mt-0.5 w-full rounded border border-[var(--border-color)] bg-[var(--input-background)] px-1.5 py-1 text-xs"
                        />
                      </label>
                      <label className="text-[10px] text-[var(--text-secondary)]">
                        Offset X
                        <input
                          type="number"
                          min={-40}
                          max={40}
                          value={primary.shadow.offsetX}
                          onChange={(e) =>
                            updateElement(primary.id, {
                              shadow: { ...primary.shadow!, offsetX: Number(e.target.value) || 0 },
                            })
                          }
                          className="mt-0.5 w-full rounded border border-[var(--border-color)] bg-[var(--input-background)] px-1.5 py-1 text-xs"
                        />
                      </label>
                      <label className="text-[10px] text-[var(--text-secondary)]">
                        Offset Y
                        <input
                          type="number"
                          min={-40}
                          max={40}
                          value={primary.shadow.offsetY}
                          onChange={(e) =>
                            updateElement(primary.id, {
                              shadow: { ...primary.shadow!, offsetY: Number(e.target.value) || 0 },
                            })
                          }
                          className="mt-0.5 w-full rounded border border-[var(--border-color)] bg-[var(--input-background)] px-1.5 py-1 text-xs"
                        />
                      </label>
                    </div>
                  ) : null}
                </InspectorModalCard>
              );
            }

            return null;
          })}
        </div>
      )}
    </aside>
  );
}
