import { useEffect, useState, type ChangeEvent } from 'react';
import {
  Circle,
  ImagePlus,
  Layers,
  Minus,
  Plus,
  Search,
  Shapes,
  Sparkles,
  Square,
  Type,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { Button } from '@/components/common/Button';
import { ThemeBadgeSwatch } from '@/components/common/ThemeSwatch';
import { BUILT_IN_TEMPLATES } from '@/constants/templates';
import { FREE_TIER_LIMITS } from '@/services/monetization/monetizationService';
import { extractCustomThemeFromProject } from '@/services/themes/customThemeService';
import { useCustomThemesStore } from '@/stores/useCustomThemesStore';
import { useMonetizationStore } from '@/stores/useMonetizationStore';
import { EditorAssistantPanel } from '@/features/carousel-editor/EditorAssistantPanel';
import {
  buildEngagementSticker,
  buildShapeElement,
  ENGAGEMENT_STICKERS,
  SHAPE_PRESETS,
} from '@/features/carousel-editor/elementPresets';
import { FontCombinationsPanel } from '@/features/carousel-editor/FontCombinationsPanel';
import { ReferenceImagesPanel } from '@/features/carousel-editor/elements/ReferenceImagesPanel';
import { LayersPanel } from '@/features/carousel-editor/layers/LayersPanel';
import { LAYOUT_DEFINITIONS } from '@/features/templates/layoutEngine';
import { db } from '@/services/storage/db';
import { useEditorStore, type LeftEditorTab } from '@/stores/useEditorStore';
import { useToastStore } from '@/stores/useToastStore';
import type { StoredAsset } from '@/types/domain';
import type { LayoutId } from '@/types/project';
import { cn } from '@/utils/cn';
import { createId } from '@/utils/id';
import { compressImageFile } from '@/utils/imageUtils';

function LayoutMiniPreview({
  layoutId,
  bg,
  accent,
}: {
  layoutId: LayoutId;
  bg: string;
  accent: string;
}) {
  const isDark =
    /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(bg) &&
    parseInt(bg.slice(1, 3), 16) * 0.299 +
      parseInt(bg.slice(3, 5), 16) * 0.587 +
      parseInt(bg.slice(5, 7), 16) * 0.114 <
      128;
  const ink = isDark ? '#F3F4F6' : '#18181B';
  const mute = isDark ? 'rgba(243,244,246,0.45)' : 'rgba(24,24,27,0.35)';
  const cardBg = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)';

  return (
    <div
      aria-hidden="true"
      className="relative flex h-14 w-11 shrink-0 flex-col justify-between overflow-hidden rounded-lg border border-black/15 p-1.5 shadow-2xs"
      style={{ backgroundColor: bg || '#F7F7F5' }}
    >
      {layoutId === 'editorial-cover' && (
        <>
          <span className="h-1 w-4 rounded-full" style={{ backgroundColor: accent }} />
          <div className="space-y-0.5">
            <div className="h-1.5 w-full rounded-xs" style={{ backgroundColor: ink }} />
            <div className="h-1.5 w-4/5 rounded-xs" style={{ backgroundColor: ink }} />
            <div className="h-1 w-full rounded-xs" style={{ backgroundColor: mute }} />
          </div>
          <span className="h-0.5 w-5 rounded-full" style={{ backgroundColor: mute }} />
        </>
      )}
      {layoutId === 'editorial-content' && (
        <>
          <span className="h-1 w-3.5 rounded-full" style={{ backgroundColor: accent }} />
          <div className="h-1.5 w-4/5 rounded-xs" style={{ backgroundColor: ink }} />
          <div className="space-y-0.5 rounded-xs p-1" style={{ backgroundColor: cardBg }}>
            <div className="h-1 w-full rounded-xs" style={{ backgroundColor: mute }} />
            <div className="h-1 w-5/6 rounded-xs" style={{ backgroundColor: mute }} />
            <div className="h-1 w-2/3 rounded-xs" style={{ backgroundColor: mute }} />
          </div>
        </>
      )}
      {layoutId === 'big-typography' && (
        <div className="my-auto space-y-1">
          <div className="h-2 w-full rounded-xs" style={{ backgroundColor: ink }} />
          <div className="h-2 w-11/12 rounded-xs" style={{ backgroundColor: ink }} />
          <div className="h-2 w-3/4 rounded-xs" style={{ backgroundColor: accent }} />
        </div>
      )}
      {layoutId === 'numbered-list' && (
        <div className="my-auto space-y-1">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-1">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: accent }} />
              <span className="h-1 flex-1 rounded-xs" style={{ backgroundColor: ink }} />
            </div>
          ))}
        </div>
      )}
      {layoutId === 'quote' && (
        <div className="my-auto flex flex-col items-center gap-1 rounded-xs p-1" style={{ backgroundColor: cardBg }}>
          <span className="text-[8px] font-bold leading-none" style={{ color: accent }}>
            “
          </span>
          <div className="h-1 w-full rounded-xs" style={{ backgroundColor: ink }} />
          <div className="h-1 w-3/4 rounded-xs" style={{ backgroundColor: ink }} />
          <div className="h-0.5 w-1/2 rounded-xs" style={{ backgroundColor: mute }} />
        </div>
      )}
      {layoutId === 'comparison' && (
        <div className="my-auto space-y-1">
          <div className="h-1 w-3/4 rounded-xs" style={{ backgroundColor: ink }} />
          <div className="grid grid-cols-2 gap-1">
            <div className="h-6 rounded-xs p-0.5" style={{ backgroundColor: cardBg }}>
              <div className="h-0.5 w-full rounded-xs" style={{ backgroundColor: mute }} />
            </div>
            <div className="h-6 rounded-xs border p-0.5" style={{ backgroundColor: cardBg, borderColor: accent }}>
              <div className="h-0.5 w-full rounded-xs" style={{ backgroundColor: ink }} />
            </div>
          </div>
        </div>
      )}
      {layoutId === 'statistics' && (
        <div className="my-auto space-y-1 text-center">
          <span className="block text-[9px] font-extrabold leading-none" style={{ color: accent }}>
            87%
          </span>
          <div className="mx-auto h-1 w-4/5 rounded-xs" style={{ backgroundColor: ink }} />
          <div className="mx-auto h-0.5 w-3/5 rounded-xs" style={{ backgroundColor: mute }} />
        </div>
      )}
      {layoutId === 'image-text' && (
        <>
          <div className="h-5 w-full rounded-xs" style={{ backgroundColor: accent, opacity: 0.28 }} />
          <div className="space-y-0.5">
            <div className="h-1 w-4/5 rounded-xs" style={{ backgroundColor: ink }} />
            <div className="h-1 w-full rounded-xs" style={{ backgroundColor: mute }} />
          </div>
        </>
      )}
      {layoutId === 'full-image' && (
        <div
          className="flex h-full w-full flex-col justify-end rounded-xs p-1"
          style={{ backgroundColor: accent, opacity: 0.28 }}
        >
          <div className="h-1.5 w-full rounded-xs" style={{ backgroundColor: ink }} />
          <div className="mt-0.5 h-1 w-2/3 rounded-xs" style={{ backgroundColor: ink }} />
        </div>
      )}
      {layoutId === 'cta-closing' && (
        <div className="my-auto flex flex-col items-center gap-1">
          <div className="h-1.5 w-full rounded-xs" style={{ backgroundColor: ink }} />
          <div className="h-1 w-4/5 rounded-xs" style={{ backgroundColor: mute }} />
          <span className="mt-0.5 h-2 w-6 rounded-full" style={{ backgroundColor: accent }} />
        </div>
      )}
    </div>
  );
}

const SVG_PRESETS = [
  {
    name: 'Arrow Right',
    svg: '<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><path d="M8 32h44M38 18l14 14-14 14" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  },
  {
    name: 'Sparkle Star',
    svg: '<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><path d="M32 4l6.8 21.2L60 32l-21.2 6.8L32 60l-6.8-21.2L4 32l21.2-6.8z" fill="currentColor"/></svg>',
  },
  {
    name: 'Check Badge',
    svg: '<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><circle cx="32" cy="32" r="28" fill="currentColor"/><path d="M20 33l8 8 16-18" fill="none" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  },
  {
    name: 'Quote Mark',
    svg: '<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><path d="M12 36c0-11 7-20 17-24l4 7c-6 3-9 7-10 12h7v18H12V36zm26 0c0-11 7-20 17-24l4 7c-6 3-9 7-10 12h7v18H38V36z" fill="currentColor"/></svg>',
  },
];

const DESIGN_SUB_TABS: Array<{ id: LeftEditorTab; label: string; icon: typeof Layers }> = [
  { id: 'elements', label: 'Elements', icon: Shapes },
  { id: 'fonts', label: 'Fonts', icon: Type },
  { id: 'templates', label: 'Themes', icon: Wand2 },
  { id: 'uploads', label: 'Uploads', icon: Upload },
];

export function LeftPanel({ compact = false }: { compact?: boolean }) {
  const project = useEditorStore((s) => s.project);
  const activeSlideIndex = useEditorStore((s) => s.activeSlideIndex);
  const activeLeftTab = useEditorStore((s) => s.activeLeftTab);
  const setActiveLeftTab = useEditorStore((s) => s.setActiveLeftTab);
  const addElement = useEditorStore((s) => s.addElement);
  const updateSlideProperties = useEditorStore((s) => s.updateSlideProperties);
  const applyLayoutToSlides = useEditorStore((s) => s.applyLayoutToSlides);
  const applyTemplateStyleToDeck = useEditorStore((s) => s.applyTemplateStyleToDeck);
  const customThemes = useCustomThemesStore((s) => s.customThemes);
  const saveCustomTheme = useCustomThemesStore((s) => s.saveCustomTheme);
  const loadCustomThemes = useCustomThemesStore((s) => s.loadCustomThemes);
  const isFreeRestricted = useMonetizationStore((s) => s.isFreeRestricted());

  const pushToast = useToastStore((s) => s.pushToast);

  const [assets, setAssets] = useState<StoredAsset[]>([]);
  const [templateScope, setTemplateScope] = useState<'current' | 'selected' | 'all'>('current');
  const [uploadsSubTab, setUploadsSubTab] = useState<'media' | 'references'>('media');
  const [elementQuery, setElementQuery] = useState('');
  const [elementCategory, setElementCategory] = useState<'all' | 'text' | 'shapes' | 'stickers'>('all');
  const [savingThemeOpen, setSavingThemeOpen] = useState(false);
  const [customThemeNameDraft, setCustomThemeNameDraft] = useState('');
  const [savingCustomTheme, setSavingCustomTheme] = useState(false);

  useEffect(() => {
    void db.assets.orderBy('createdAt').reverse().toArray().then(setAssets);
    void loadCustomThemes();
  }, [loadCustomThemes]);

  if (!project) return null;
  const slide = project.slides[activeSlideIndex];
  if (!slide) return null;

  const handleSaveCurrentDeckAsTheme = async () => {
    if (!useMonetizationStore.getState().guardProFeature('custom_themes')) return;
    setSavingCustomTheme(true);
    try {
      const extracted = extractCustomThemeFromProject(project, {
        name: customThemeNameDraft.trim() || `${project.title || 'Custom'} Theme`,
      });
      const res = await saveCustomTheme(extracted);
      setSavingThemeOpen(false);
      setCustomThemeNameDraft('');
      pushToast({
        title: `Tema "${res.template.name}" tersimpan di My Themes`,
        description: res.cloudSynced
          ? `Privat per akun & sync cloud (${res.compactBytes} bytes).`
          : `Tersimpan lokal (${res.compactBytes} bytes).`,
        variant: 'success',
      });
    } finally {
      setSavingCustomTheme(false);
    }
  };

  const activeBrand = project.brandSnapshot;
  const isDesignTab =
    activeLeftTab === 'elements' ||
    activeLeftTab === 'fonts' ||
    activeLeftTab === 'templates' ||
    activeLeftTab === 'uploads';
  const isLayersTab = activeLeftTab === 'layers' || activeLeftTab === 'slides';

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
      setAssets((prev) => [record, ...prev]);

      addElement({
        type: 'image',
        name: file.name,
        src: compressed.dataUrl,
        assetId: record.id,
        x: 120,
        y: 160,
        width: Math.min(720, project.width - 240),
        height: Math.round(
          (compressed.height / Math.max(compressed.width, 1)) * Math.min(720, project.width - 240)
        ),
        rotation: 0,
        opacity: 1,
        locked: false,
        hidden: false,
        fit: 'cover',
        borderRadius: 16,
      });
      pushToast({ title: 'Image uploaded & added to slide', variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Image upload failed',
        description: err instanceof Error ? err.message : 'Invalid file',
        variant: 'error',
      });
    } finally {
      e.target.value = '';
    }
  };

  return (
    <aside
      aria-label="Left studio sidebar"
      className={cn(
        'flex shrink-0 flex-col border-r border-[var(--border-color)] bg-[var(--surface-primary)] transition-[width] duration-200',
        activeLeftTab === 'ai'
          ? compact
            ? 'w-72'
            : 'w-80'
          : compact
            ? 'w-60'
            : 'w-72'
      )}
    >
      {/* Top Segmented Pill Tabs — Clean 1-row 3-tab header */}
      <div className="border-b border-[var(--border-color)] bg-[var(--sidebar-background)]/65 p-2 space-y-1.5">
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--surface-secondary)] p-1">
          <button
            type="button"
            onClick={() => setActiveLeftTab('layers')}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-medium transition-colors cursor-pointer cs-focus',
              isLayersTab
                ? 'bg-[var(--surface-primary)] text-[var(--text-primary)] shadow-2xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            <Layers className="h-3.5 w-3.5 shrink-0" />
            <span>Layers</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!isDesignTab) setActiveLeftTab('elements');
            }}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-medium transition-colors cursor-pointer cs-focus',
              isDesignTab
                ? 'bg-[var(--surface-primary)] text-[var(--text-primary)] shadow-2xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            <Shapes className="h-3.5 w-3.5 shrink-0" />
            <span>Design</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveLeftTab('ai')}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer cs-focus',
              activeLeftTab === 'ai'
                ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)] shadow-2xs'
                : 'text-[var(--accent-color)] hover:bg-[var(--accent-soft)]/70'
            )}
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>Cozel AI</span>
          </button>
        </div>

        {isDesignTab ? (
          <div className="grid grid-cols-4 gap-1 rounded-lg bg-[var(--surface-secondary)]/60 p-0.5">
            {DESIGN_SUB_TABS.map((sub) => {
              const Icon = sub.icon;
              const active = activeLeftTab === sub.id;
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setActiveLeftTab(sub.id)}
                  className={cn(
                    'inline-flex flex-col items-center justify-center gap-0.5 rounded-md py-1 text-[10px] font-medium transition-colors cursor-pointer',
                    active
                      ? 'bg-[var(--surface-primary)] text-[var(--text-primary)] shadow-2xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  )}
                >
                  <Icon className="h-3 w-3 shrink-0" />
                  <span>{sub.label}</span>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      {/* Left Drawer Content */}
      <div className="cs-scroller flex-1 min-h-0 overflow-y-auto p-3 space-y-4">
        {isLayersTab ? <LayersPanel /> : null}

        {activeLeftTab === 'elements' ? (
          <div className="space-y-3.5">
            {/* Search & Category Filter */}
            <div className="space-y-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={elementQuery}
                  onChange={(e) => setElementQuery(e.target.value)}
                  placeholder="Cari elemen, bentuk, stiker..."
                  className="h-8 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] pl-8 pr-7 text-[11.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-color)] focus:outline-none"
                />
                {elementQuery ? (
                  <button
                    type="button"
                    onClick={() => setElementQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                ) : null}
              </div>

              <div className="grid grid-cols-4 gap-1 rounded-xl bg-[var(--surface-secondary)] p-1">
                {(
                  [
                    ['all', 'Semua'],
                    ['text', 'Teks'],
                    ['shapes', 'Bentuk'],
                    ['stickers', 'Stiker'],
                  ] as const
                ).map(([cat, label]) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setElementCategory(cat)}
                    className={cn(
                      'rounded-lg py-1 text-[10.5px] font-medium transition-colors cursor-pointer',
                      elementCategory === cat
                        ? 'bg-[var(--surface-primary)] text-[var(--text-primary)] shadow-xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Typography — Compact 3-Card Visual Strip */}
            {(elementCategory === 'all' || elementCategory === 'text') &&
            (!elementQuery.trim() ||
              /teks|text|heading|headline|body|paragraf|paragraph|label|kicker/i.test(elementQuery)) ? (
              <div className="space-y-1.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Tipografi
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      addElement({
                        type: 'heading',
                        name: 'Heading',
                        text: 'Bold Editorial Headline',
                        x: 84,
                        y: 160,
                        width: project.width - 168,
                        height: 120,
                        rotation: 0,
                        opacity: 1,
                        locked: false,
                        hidden: false,
                        fontFamily: activeBrand?.headingFont || 'Playfair Display',
                        fontSize: 64,
                        fontWeight: 700,
                        italic: false,
                        underline: false,
                        textAlign: 'left',
                        lineHeight: 1.15,
                        letterSpacing: 0,
                        color: activeBrand?.primaryColor || '#1F2933',
                        textTransform: 'none',
                      })
                    }
                    className="flex flex-col items-center justify-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/55 py-2.5 px-1.5 hover:border-[var(--accent-color)] hover:bg-[var(--surface-primary)] transition-colors cursor-pointer"
                  >
                    <span className="text-base font-bold leading-none text-[var(--text-primary)]">
                      Aa
                    </span>
                    <span className="text-[10px] font-medium text-[var(--text-secondary)]">
                      Heading
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      addElement({
                        type: 'paragraph',
                        name: 'Paragraph',
                        text: 'Add clear supporting copy here so readers understand the core takeaway quickly.',
                        x: 84,
                        y: 340,
                        width: project.width - 168,
                        height: 160,
                        rotation: 0,
                        opacity: 1,
                        locked: false,
                        hidden: false,
                        fontFamily: activeBrand?.bodyFont || 'Plus Jakarta Sans',
                        fontSize: 32,
                        fontWeight: 400,
                        italic: false,
                        underline: false,
                        textAlign: 'left',
                        lineHeight: 1.45,
                        letterSpacing: 0,
                        color: '#52606D',
                        textTransform: 'none',
                      })
                    }
                    className="flex flex-col items-center justify-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/55 py-2.5 px-1.5 hover:border-[var(--accent-color)] hover:bg-[var(--surface-primary)] transition-colors cursor-pointer"
                  >
                    <Type className="h-4 w-4 text-[var(--text-primary)]" />
                    <span className="text-[10px] font-medium text-[var(--text-secondary)]">
                      Body
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      addElement({
                        type: 'text',
                        name: 'Text Label',
                        text: 'KICKER OR TAG',
                        x: 84,
                        y: 100,
                        width: 360,
                        height: 44,
                        rotation: 0,
                        opacity: 1,
                        locked: false,
                        hidden: false,
                        fontFamily: activeBrand?.bodyFont || 'Plus Jakarta Sans',
                        fontSize: 22,
                        fontWeight: 700,
                        italic: false,
                        underline: false,
                        textAlign: 'left',
                        lineHeight: 1.2,
                        letterSpacing: 140,
                        color: activeBrand?.accentColor || '#2F5D50',
                        textTransform: 'uppercase',
                      })
                    }
                    className="flex flex-col items-center justify-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/55 py-2.5 px-1.5 hover:border-[var(--accent-color)] hover:bg-[var(--surface-primary)] transition-colors cursor-pointer"
                  >
                    <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-[var(--accent-color)]">
                      TAG
                    </span>
                    <span className="text-[10px] font-medium text-[var(--text-secondary)]">
                      Label
                    </span>
                  </button>
                </div>
              </div>
            ) : null}

            {/* Shapes & SVG — Visual 4-Column Tile Grid */}
            {elementCategory === 'all' || elementCategory === 'shapes' ? (
              <div className="space-y-1.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Bentuk &amp; Ikon
                </p>
                <div className="grid grid-cols-4 gap-1.5">
                  {(!elementQuery.trim() || /kotak|rect|square/i.test(elementQuery)) ? (
                    <button
                      type="button"
                      title="Rectangle"
                      onClick={() =>
                        addElement({
                          type: 'rect',
                          name: 'Rectangle',
                          x: 160,
                          y: 260,
                          width: 360,
                          height: 200,
                          rotation: 0,
                          opacity: 1,
                          locked: false,
                          hidden: false,
                          fill: activeBrand?.accentColor || '#2F5D50',
                          stroke: 'transparent',
                          strokeWidth: 0,
                          borderRadius: 20,
                        })
                      }
                      className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/55 p-1 hover:border-[var(--accent-color)] hover:bg-[var(--surface-primary)] transition-colors cursor-pointer"
                    >
                      <Square className="h-4 w-4 text-[var(--text-primary)]" />
                      <span className="max-w-full truncate text-[9px] text-[var(--text-secondary)]">
                        Kotak
                      </span>
                    </button>
                  ) : null}

                  {(!elementQuery.trim() || /lingkaran|circle|bulat/i.test(elementQuery)) ? (
                    <button
                      type="button"
                      title="Circle"
                      onClick={() =>
                        addElement({
                          type: 'circle',
                          name: 'Circle',
                          x: 240,
                          y: 280,
                          width: 180,
                          height: 180,
                          rotation: 0,
                          opacity: 1,
                          locked: false,
                          hidden: false,
                          fill: activeBrand?.accentColor || '#2F5D50',
                          stroke: 'transparent',
                          strokeWidth: 0,
                          borderRadius: 999,
                        })
                      }
                      className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/55 p-1 hover:border-[var(--accent-color)] hover:bg-[var(--surface-primary)] transition-colors cursor-pointer"
                    >
                      <Circle className="h-4 w-4 text-[var(--text-primary)]" />
                      <span className="max-w-full truncate text-[9px] text-[var(--text-secondary)]">
                        Bulat
                      </span>
                    </button>
                  ) : null}

                  {(!elementQuery.trim() || /garis|line/i.test(elementQuery)) ? (
                    <button
                      type="button"
                      title="Line"
                      onClick={() =>
                        addElement({
                          type: 'line',
                          name: 'Line',
                          x: 100,
                          y: 480,
                          width: 480,
                          height: 4,
                          rotation: 0,
                          opacity: 1,
                          locked: false,
                          hidden: false,
                          fill: activeBrand?.primaryColor || '#1F2933',
                          stroke: 'transparent',
                          strokeWidth: 4,
                          borderRadius: 0,
                        })
                      }
                      className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/55 p-1 hover:border-[var(--accent-color)] hover:bg-[var(--surface-primary)] transition-colors cursor-pointer"
                    >
                      <Minus className="h-4 w-4 text-[var(--text-primary)]" />
                      <span className="max-w-full truncate text-[9px] text-[var(--text-secondary)]">
                        Garis
                      </span>
                    </button>
                  ) : null}

                  {(!elementQuery.trim() || /divider|pemisah/i.test(elementQuery)) ? (
                    <button
                      type="button"
                      title="Divider"
                      onClick={() =>
                        addElement({
                          type: 'divider',
                          name: 'Divider',
                          x: 84,
                          y: 560,
                          width: project.width - 168,
                          height: 3,
                          rotation: 0,
                          opacity: 0.4,
                          locked: false,
                          hidden: false,
                          fill: activeBrand?.accentColor || '#2F5D50',
                          stroke: 'transparent',
                          strokeWidth: 3,
                          borderRadius: 0,
                        })
                      }
                      className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/55 p-1 hover:border-[var(--accent-color)] hover:bg-[var(--surface-primary)] transition-colors cursor-pointer"
                    >
                      <Minus className="h-4 w-4 opacity-50 text-[var(--text-primary)]" />
                      <span className="max-w-full truncate text-[9px] text-[var(--text-secondary)]">
                        Divider
                      </span>
                    </button>
                  ) : null}

                  {SHAPE_PRESETS.filter(
                    (p) =>
                      p.svg &&
                      (!elementQuery.trim() ||
                        p.label.toLowerCase().includes(elementQuery.toLowerCase()))
                  ).map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      title={preset.label}
                      onClick={() =>
                        addElement(
                          buildShapeElement(project, preset.id, {
                            fill: activeBrand?.accentColor || '#2F5D50',
                          })
                        )
                      }
                      className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/55 p-1 text-[var(--text-primary)] hover:border-[var(--accent-color)] hover:bg-[var(--surface-primary)] transition-colors cursor-pointer"
                    >
                      <span
                        className="h-4 w-4 [&>svg]:h-full [&>svg]:w-full"
                        dangerouslySetInnerHTML={{ __html: preset.svg! }}
                      />
                      <span className="max-w-full truncate text-[9px] text-[var(--text-secondary)]">
                        {preset.label}
                      </span>
                    </button>
                  ))}

                  {SVG_PRESETS.filter(
                    (s) =>
                      !elementQuery.trim() ||
                      s.name.toLowerCase().includes(elementQuery.toLowerCase())
                  ).map((svg) => (
                    <button
                      key={svg.name}
                      type="button"
                      title={svg.name}
                      onClick={() =>
                        addElement({
                          type: 'svg',
                          name: svg.name,
                          svgContent: svg.svg,
                          fill: activeBrand?.accentColor || '#2F5D50',
                          x: 200,
                          y: 260,
                          width: 96,
                          height: 96,
                          rotation: 0,
                          opacity: 1,
                          locked: false,
                          hidden: false,
                        })
                      }
                      className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/55 p-1 text-[var(--text-primary)] hover:border-[var(--accent-color)] hover:bg-[var(--surface-primary)] transition-colors cursor-pointer"
                    >
                      <span
                        className="h-4 w-4 [&>svg]:h-full [&>svg]:w-full"
                        dangerouslySetInnerHTML={{ __html: svg.svg }}
                      />
                      <span className="max-w-full truncate text-[9px] text-[var(--text-secondary)]">
                        {svg.name.split(' ')[0]}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {/* Stiker Swipe & CTA — Compact 2-Column Pill Grid */}
            {elementCategory === 'all' || elementCategory === 'stickers' ? (
              <div className="space-y-1.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Stiker Swipe &amp; CTA
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {ENGAGEMENT_STICKERS.filter(
                    (st) =>
                      !elementQuery.trim() ||
                      st.label.toLowerCase().includes(elementQuery.toLowerCase()) ||
                      st.hint.toLowerCase().includes(elementQuery.toLowerCase())
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      title={st.hint}
                      onClick={() => {
                        const pieces = buildEngagementSticker(
                          project,
                          st.id,
                          {
                            accent: activeBrand?.accentColor || '#2F5D50',
                            ink: activeBrand?.primaryColor || '#1F2933',
                            surface: '#F8F7F4',
                          },
                          project.deckBranding?.footerText || '@brand'
                        );
                        pieces.forEach((piece) => addElement(piece));
                      }}
                      className="flex flex-col items-start gap-0.5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/55 px-2.5 py-2 text-left hover:border-[var(--accent-color)] hover:bg-[var(--surface-primary)] transition-colors cursor-pointer"
                    >
                      <span className="w-full truncate text-[11px] font-semibold text-[var(--text-primary)]">
                        {st.label}
                      </span>
                      <span className="w-full truncate text-[9.5px] text-[var(--text-muted)]">
                        {st.hint}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {/* Media & Brand */}
            {elementCategory === 'all' ? (
              <div className="space-y-1.5 pt-0.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Media &amp; Brand
                </p>
                <div className="grid grid-cols-1 gap-1.5">
                  <label className="inline-flex h-8 items-center justify-center gap-1.5 rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--surface-secondary)]/40 px-3 text-[11.5px] font-medium text-[var(--text-primary)] hover:border-[var(--accent-color)] hover:bg-[var(--surface-primary)] transition-colors cursor-pointer">
                    <ImagePlus className="h-3.5 w-3.5 text-[var(--accent-color)]" />
                    <span>Upload &amp; Sisipkan Gambar</span>
                    <input type="file" accept="image/*" className="sr-only" onChange={handleUploadImage} />
                  </label>
                  {activeBrand?.logoDataUrl ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        addElement({
                          type: 'logo',
                          name: `${activeBrand.name} Logo`,
                          src: activeBrand.logoDataUrl!,
                          x: 84,
                          y: 64,
                          width: 140,
                          height: 60,
                          rotation: 0,
                          opacity: 1,
                          locked: false,
                          hidden: false,
                          fit: 'contain',
                          borderRadius: 0,
                        })
                      }
                    >
                      Insert Brand Logo
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {activeLeftTab === 'fonts' ? <FontCombinationsPanel /> : null}

        {activeLeftTab === 'templates' ? (
          <div className="space-y-4">
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
                Apply Scope
              </h2>
              <div className="mt-2 grid grid-cols-3 gap-1">
                {(['current', 'selected', 'all'] as const).map((sc) => (
                  <Button
                    key={sc}
                    size="xs"
                    variant={templateScope === sc ? 'primary' : 'outline'}
                    onClick={() => setTemplateScope(sc)}
                    className="capitalize"
                  >
                    {sc}
                  </Button>
                ))}
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
                10 Slide Layouts
              </h3>
              <div className="mt-2 space-y-1.5">
                {LAYOUT_DEFINITIONS.map((layout) => (
                  <button
                    key={layout.id}
                    type="button"
                    onClick={() => applyLayoutToSlides(layout.id as LayoutId, templateScope)}
                    className={cn(
                      'flex w-full items-center gap-2.5 rounded-xl border p-2 text-left transition-colors cursor-pointer cs-focus',
                      slide.layout === layout.id
                        ? 'border-[var(--accent-color)] bg-[var(--accent-soft)]/50'
                        : 'border-[var(--border-color)] bg-[var(--surface-secondary)] hover:bg-[var(--surface-elevated)]'
                    )}
                  >
                    <LayoutMiniPreview
                      layoutId={layout.id}
                      bg={slide.background || activeBrand?.secondaryColor || '#F7F7F5'}
                      accent={activeBrand?.accentColor || '#2B4EFF'}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-[var(--text-primary)]">{layout.name}</p>
                      <p className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-[var(--text-secondary)]">
                        {layout.description}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[var(--text-primary)]">
                  Simpan Gaya Deck Ini
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (!useMonetizationStore.getState().guardProFeature('custom_themes')) return;
                    setCustomThemeNameDraft(`${project.title || 'My'} Theme`);
                    setSavingThemeOpen((v) => !v);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-color)] px-2 py-1 text-[10px] font-semibold text-[var(--accent-foreground)] cursor-pointer hover:opacity-90"
                >
                  <Plus className="h-3 w-3" />
                  <span>My Themes {isFreeRestricted ? '🔒' : ''}</span>
                </button>
              </div>
              {savingThemeOpen ? (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={customThemeNameDraft}
                    onChange={(e) => setCustomThemeNameDraft(e.target.value)}
                    placeholder="Nama tema privat..."
                    className="min-w-0 flex-1 rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-[11px]"
                  />
                  <Button
                    size="sm"
                    disabled={savingCustomTheme}
                    onClick={() => void handleSaveCurrentDeckAsTheme()}
                  >
                    Simpan
                  </Button>
                </div>
              ) : null}
            </div>

            {!isFreeRestricted && customThemes.length > 0 ? (
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--editorial-highlight)]">
                  My Themes (Privat)
                </h3>
                <div className="mt-2 space-y-1.5">
                  {customThemes.map((tpl) => {
                    const active = project.templateId === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => {
                          if (templateScope === 'all') {
                            applyTemplateStyleToDeck(tpl);
                          } else {
                            applyLayoutToSlides(slide.layout, templateScope, tpl);
                          }
                        }}
                        className={cn(
                          'flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition-colors cursor-pointer',
                          active
                            ? 'border-[var(--accent-color)] bg-[var(--accent-soft)]/50'
                            : 'border-[var(--border-color)] bg-[var(--surface-secondary)] hover:bg-[var(--surface-elevated)]'
                        )}
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-[var(--text-primary)] truncate">
                            {tpl.name}
                          </p>
                          <p className="text-[10px] text-[var(--text-muted)]">
                            {tpl.fonts.heading} • Privat
                          </p>
                        </div>
                        <ThemeBadgeSwatch template={tpl} />
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
                Reference Themes
              </h3>
              <div className="mt-2 space-y-1.5">
                {BUILT_IN_TEMPLATES.map((tpl, tplIdx) => {
                  const active =
                    project.themeStyle ? project.themeStyle === tpl.themeStyle : project.templateId === tpl.id;
                  const lockedTheme =
                    tplIdx >= FREE_TIER_LIMITS.maxCarouselThemes &&
                    useMonetizationStore.getState().isFreeRestricted();
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        if (lockedTheme) {
                          useMonetizationStore.getState().guardProFeature('carousel_themes');
                          return;
                        }
                        if (templateScope === 'all') {
                          applyTemplateStyleToDeck(tpl);
                        } else {
                          applyLayoutToSlides(slide.layout, templateScope, tpl);
                        }
                      }}
                      className={cn(
                        'flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition-colors cursor-pointer',
                        lockedTheme && 'opacity-65',
                        active
                          ? 'border-[var(--accent-color)] bg-[var(--accent-soft)]/50'
                          : 'border-[var(--border-color)] bg-[var(--surface-secondary)] hover:bg-[var(--surface-elevated)]'
                      )}
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-[var(--text-primary)] truncate">
                          {tpl.name} {lockedTheme ? '🔒' : ''}
                        </p>
                        <p className="text-[10px] text-[var(--text-muted)]">
                          {tpl.fonts.heading} • {tpl.category}
                        </p>
                      </div>
                      <ThemeBadgeSwatch template={tpl} />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : null}

        {activeLeftTab === 'uploads' ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--surface-secondary)] p-1">
              <button
                type="button"
                onClick={() => setUploadsSubTab('media')}
                className={cn(
                  'rounded-md py-1 text-xs font-medium cursor-pointer',
                  uploadsSubTab === 'media'
                    ? 'bg-[var(--surface-primary)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)]'
                )}
              >
                Images ({assets.length})
              </button>
              <button
                type="button"
                onClick={() => setUploadsSubTab('references')}
                className={cn(
                  'rounded-md py-1 text-xs font-medium cursor-pointer',
                  uploadsSubTab === 'references'
                    ? 'bg-[var(--surface-primary)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)]'
                )}
              >
                References
              </button>
            </div>

            {uploadsSubTab === 'media' ? (
              <div className="space-y-3">
                <label className="flex h-20 flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--surface-secondary)] text-xs text-[var(--text-secondary)] hover:border-[var(--accent-color)] cursor-pointer">
                  <Upload className="mb-1 h-4 w-4 text-[var(--accent-color)]" />
                  <span>Upload Image (Auto-Compressed)</span>
                  <input type="file" accept="image/*" className="sr-only" onChange={handleUploadImage} />
                </label>

                <div className="grid grid-cols-2 gap-2">
                  {assets.map((asset) => (
                    <button
                      key={asset.id}
                      type="button"
                      onClick={() =>
                        addElement({
                          type: 'image',
                          name: asset.name,
                          src: asset.dataUrl,
                          assetId: asset.id,
                          x: 100,
                          y: 160,
                          width: 480,
                          height: 360,
                          rotation: 0,
                          opacity: 1,
                          locked: false,
                          hidden: false,
                          fit: 'cover',
                          borderRadius: 16,
                        })
                      }
                      className="overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] text-left hover:border-[var(--accent-color)] cursor-pointer"
                    >
                      <img src={asset.dataUrl} alt={asset.name} className="h-20 w-full object-cover" />
                      <p className="truncate px-2 py-1 text-[10px] text-[var(--text-secondary)]">{asset.name}</p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <ReferenceImagesPanel projectId={project.id} />
            )}
          </div>
        ) : null}

        {activeLeftTab === 'ai' ? <EditorAssistantPanel /> : null}
      </div>
    </aside>
  );
}
