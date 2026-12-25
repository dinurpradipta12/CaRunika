import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ChangeEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Bold,
  ChevronDown,
  Copy,
  Download,
  Eye,
  EyeOff,
  Film,
  Grid3X3,
  Image as ImageIcon,
  Italic,
  Layers,
  Loader2,
  Lock,
  Palette,
  Plus,
  Redo2,
  RefreshCw,
  RotateCcw,
  Send,
  Trash2,
  Type,
  Underline,
  Undo2,
  Unlock,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { QuotaExceededBanner, UsageQuotaPill } from '@/components/common/UsageQuotaPill';
import { ShadowSlideCanvas } from '@/features/carousel-studio/components/ShadowSlideCanvas';
import { isAdminAuthenticated } from '@/services/admin/adminService';
import { ManagedAiQuotaExceededError } from '@/services/ai/managedAiProxyClient';
import {
  blobToDataUrl,
  ensureDefaultVaultFolders,
  listVaultItems,
} from '@/services/assets/assetVaultService';
import { useCreateScriptLibrary, type ScriptContent } from '@/services/studio/createScripts';
import { hydrateUploadedFonts, injectCustomFontStyle } from '@/services/fonts/fontService';
import { db } from '@/services/storage/db';
import {
  addTextLayerToSlide,
  analyzeReferenceStyle,
  applyStudioPreset,
  deleteSlideLayer,
  deleteStudioDeck,
  duplicateSlideLayer,
  duplicateStudioDeck,
  generateCarouselWithAi,
  listSlideLayers,
  listStudioDecks,
  listStudioPresets,
  loadStudioBrandKit,
  nudgeSlideElement,
  readSlideElementProps,
  rebuildSlideHtmlFromFields,
  refineSingleSlideWithAi,
  reorderSlideLayer,
  resetSlideElementTransform,
  saveStudioBrandKit,
  saveStudioDeck,
  saveStudioPreset,
  toggleSlideLayerLock,
  toggleSlideLayerVisibility,
  updateSlideElementStyle,
  upgradeLegacyOrnamentLayers,
  type StudioBrandKit,
  type StudioSavedPreset,
} from '@/services/studio/carouselStudioEngine';
import {
  exportAllStudioSlidesZip,
  exportStudioSlideToPng,
  exportStudioSlideToVideo,
} from '@/services/studio/studioExporter';
import { useAuthStore } from '@/stores/useAuthStore';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { useToastStore } from '@/stores/useToastStore';
import type { AssetVaultFolder, AssetVaultItem } from '@/types/assetVault';
import {
  type DeckWatermarkConfig,
  type ReferenceStyleToken,
  type StudioAspectRatio,
  type StudioDeck,
  type StudioSlide,
  type TitleAnimationType,
  type WatermarkPosition,
} from '@/types/carouselStudio';
import type { FontRecord } from '@/types/domain';
import type { UserUsageStatus } from '@/types/managedAi';
import { cn } from '@/utils/cn';
import { createId } from '@/utils/id';

type InspectorTab = 'design' | 'foto' | 'teks' | 'export';

const HERO_PHRASES: Array<{
  prefix: string;
  highlight: string;
  suffix: string;
  colorClass: string;
  darkBgColorClass: string;
}> = [
  {
    prefix: 'Mau bikin ',
    highlight: 'carousel',
    suffix: ' apa hari ini?',
    colorClass: 'text-emerald-700',
    darkBgColorClass: 'text-emerald-300',
  },
  {
    prefix: 'Mau bikin ',
    highlight: 'Threads',
    suffix: ' apa hari ini?',
    colorClass: 'text-violet-700',
    darkBgColorClass: 'text-violet-300',
  },
  {
    prefix: 'Mau eksekusi ',
    highlight: 'ide',
    suffix: ' apa hari ini?',
    colorClass: 'text-amber-600',
    darkBgColorClass: 'text-amber-300',
  },
];

type TimeOfDayPeriod = 'morning' | 'noon' | 'afternoon' | 'night';

const NIGHT_HOME_THEME_VARS: CSSProperties & Record<string, string> = {
  '--app-background': '#0b1224',
};

const TIME_HEADER_BY_PERIOD: Record<TimeOfDayPeriod, { greeting: string; imageSrc: string }> = {
  morning: { greeting: 'Selamat pagi', imageSrc: '/headers/sky-morning.jpg' },
  noon: { greeting: 'Selamat siang', imageSrc: '/headers/sky-noon.jpg' },
  afternoon: { greeting: 'Selamat sore', imageSrc: '/headers/sky-afternoon.jpg' },
  night: { greeting: 'Selamat malam', imageSrc: '/headers/sky-night.jpg' },
};

function getTimeOfDayHeader(date: Date): {
  period: TimeOfDayPeriod;
  greeting: string;
  imageSrc: string;
} {
  const h = date.getHours();
  const m = date.getMinutes();
  if (h >= 5 && h < 11) {
    return { period: 'morning', ...TIME_HEADER_BY_PERIOD.morning };
  }
  if (h >= 11 && h < 15) {
    return { period: 'noon', ...TIME_HEADER_BY_PERIOD.noon };
  }
  if ((h >= 15 && h < 18) || (h === 18 && m < 30)) {
    return { period: 'afternoon', ...TIME_HEADER_BY_PERIOD.afternoon };
  }
  return { period: 'night', ...TIME_HEADER_BY_PERIOD.night };
}

function getSkyAtmosphere(period: TimeOfDayPeriod, isDarkTheme: boolean): {
  useLightHeroText: boolean;
  objectPositionClass: string;
  imageFilter: string;
  topScrim: string;
  bottomGradient: string;
  blurHeightClass: string;
} {
  if (period === 'night') {
    return {
      useLightHeroText: true,
      objectPositionClass: 'object-center',
      imageFilter: isDarkTheme ? 'brightness(0.95) saturate(1.06)' : 'brightness(0.92) saturate(1.08)',
      topScrim: 'linear-gradient(to bottom, rgba(6,11,28,0.28) 0%, rgba(6,11,28,0.08) 55%, transparent 100%)',
      bottomGradient:
        'linear-gradient(to bottom, transparent 0%, transparent 56%, color-mix(in srgb, var(--app-background) 42%, transparent) 80%, var(--app-background) 100%)',
      blurHeightClass: 'h-24 sm:h-32',
    };
  }
  if (period === 'afternoon') {
    return {
      useLightHeroText: true,
      objectPositionClass: 'object-bottom',
      imageFilter: isDarkTheme ? 'brightness(0.76) contrast(1.04)' : 'brightness(0.92) saturate(1.06)',
      topScrim: 'linear-gradient(to bottom, rgba(20,14,28,0.28) 0%, rgba(20,14,28,0.14) 55%, transparent 100%)',
      bottomGradient:
        'linear-gradient(to bottom, transparent 0%, transparent 58%, color-mix(in srgb, var(--app-background) 48%, transparent) 82%, var(--app-background) 100%)',
      blurHeightClass: 'h-24 sm:h-32',
    };
  }
  if (period === 'noon') {
    return {
      useLightHeroText: isDarkTheme,
      objectPositionClass: 'object-center',
      imageFilter: isDarkTheme ? 'brightness(0.5) saturate(0.85)' : 'brightness(1.02)',
      topScrim: isDarkTheme
        ? 'linear-gradient(to bottom, rgba(8,14,28,0.34) 0%, rgba(8,14,28,0.12) 60%, transparent 100%)'
        : 'none',
      bottomGradient: isDarkTheme
        ? 'linear-gradient(to bottom, transparent 0%, transparent 28%, color-mix(in srgb, var(--app-background) 62%, transparent) 72%, var(--app-background) 100%)'
        : 'linear-gradient(to bottom, transparent 0%, transparent 42%, color-mix(in srgb, var(--app-background) 60%, transparent) 76%, var(--app-background) 100%)',
      blurHeightClass: 'h-28 sm:h-36',
    };
  }
  // morning
  return {
    useLightHeroText: isDarkTheme,
    objectPositionClass: 'object-bottom',
    imageFilter: isDarkTheme ? 'brightness(0.56) saturate(0.92)' : 'brightness(1.02)',
    topScrim: isDarkTheme
      ? 'linear-gradient(to bottom, rgba(8,14,28,0.32) 0%, rgba(8,14,28,0.12) 60%, transparent 100%)'
      : 'none',
    bottomGradient: isDarkTheme
      ? 'linear-gradient(to bottom, transparent 0%, transparent 30%, color-mix(in srgb, var(--app-background) 60%, transparent) 74%, var(--app-background) 100%)'
      : 'linear-gradient(to bottom, transparent 0%, transparent 48%, color-mix(in srgb, var(--app-background) 58%, transparent) 78%, var(--app-background) 100%)',
    blurHeightClass: 'h-28 sm:h-36',
  };
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file font.'));
    reader.readAsDataURL(file);
  });
}

function isEditableKeyboardTarget(e: KeyboardEvent): boolean {
  const candidates: EventTarget[] = [];
  if (typeof e.composedPath === 'function') {
    candidates.push(...e.composedPath());
  }
  if (e.target) candidates.push(e.target);
  const active = document.activeElement;
  if (active) {
    candidates.push(active);
    if (active.shadowRoot?.activeElement) {
      candidates.push(active.shadowRoot.activeElement);
    }
  }
  for (const node of candidates) {
    if (!(node instanceof HTMLElement)) continue;
    const tag = node.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (node.isContentEditable) return true;
    if (node.getAttribute('contenteditable') === 'true') return true;
    if (node.closest?.('[contenteditable="true"]')) return true;
  }
  return false;
}

export default function CarouselStudioPage() {
  const pushToast = useToastStore((s) => s.pushToast);
  const authDisplayName = useAuthStore((s) => s.user?.displayName || '');
  const settingsDisplayName = useSettingsStore((s) => s.settings.displayName || '');
  const isDarkTheme = useSettingsStore((s) => s.settings.themeId === 'dark');
  const firstName = useMemo(() => {
    const raw = (authDisplayName || settingsDisplayName).trim();
    if (!raw) return '';
    const first = raw.split(/\s+/)[0] || '';
    return first.toLowerCase() === 'creator' ? '' : first;
  }, [authDisplayName, settingsDisplayName]);
  const [searchParams] = useSearchParams();
  const requestedDeckId = searchParams.get('deckId');
  const skyOverride = searchParams.get('sky') as TimeOfDayPeriod | null;
  const refImageInputRef = useRef<HTMLInputElement | null>(null);
  const fontInputRef = useRef<HTMLInputElement | null>(null);
  const watermarkInputRef = useRef<HTMLInputElement | null>(null);
  const assetPanelRef = useRef<HTMLDivElement | null>(null);

  const [view, setView] = useState<'home' | 'editor'>('home');
  const [assetPanelOpen, setAssetPanelOpen] = useState(false);
  const [phraseIdx, setPhraseIdx] = useState(0);
  const [typedLen, setTypedLen] = useState(
    HERO_PHRASES[0].prefix.length + HERO_PHRASES[0].highlight.length + HERO_PHRASES[0].suffix.length
  );
  const [isDeletingPhrase, setIsDeletingPhrase] = useState(false);
  const [timeHeader, setTimeHeader] = useState(() => getTimeOfDayHeader(new Date()));
  const effectiveTimeHeader = useMemo(() => {
    if (skyOverride && skyOverride in TIME_HEADER_BY_PERIOD) {
      return { period: skyOverride, ...TIME_HEADER_BY_PERIOD[skyOverride] };
    }
    return timeHeader;
  }, [skyOverride, timeHeader]);
  const skyAtmosphere = useMemo(
    () => getSkyAtmosphere(effectiveTimeHeader.period, isDarkTheme),
    [effectiveTimeHeader.period, isDarkTheme]
  );
  const isNightLightBackdrop = view === 'home' && effectiveTimeHeader.period === 'night' && !isDarkTheme;
  const [decks, setDecks] = useState<StudioDeck[]>([]);
  const [activeDeck, setActiveDeck] = useState<StudioDeck | null>(null);
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [selectedElId, setSelectedElId] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('design');
  const [showGrid, setShowGrid] = useState(true);

  // Undo / Redo history for active deck edits
  const [undoStack, setUndoStack] = useState<StudioDeck[]>([]);
  const [redoStack, setRedoStack] = useState<StudioDeck[]>([]);

  // Home generator form state
  const { scripts, error: scriptsError } = useCreateScriptLibrary();
  const [scriptId, setScriptId] = useState('');
  const selectedScript = scripts.find((item) => item.id === scriptId);
  const [topicInput, setTopicInput] = useState('');
  const [slideCount, setSlideCount] = useState(5);
  const [aspectRatio, setAspectRatio] = useState<StudioAspectRatio>('4:5');
  const [selectedPhotoIds, setSelectedPhotoIds] = useState<string[]>([]);
  const [refImages, setRefImages] = useState<string[]>([]);
  const [refStyleToken, setRefStyleToken] = useState<ReferenceStyleToken | null>(null);
  const [homeHeadingFont, setHomeHeadingFont] = useState('Instrument Serif');
  const [homeBodyFont, setHomeBodyFont] = useState('Plus Jakarta Sans');
  const [homeCustomFontId, setHomeCustomFontId] = useState<string | null>(null);
  const [homeWatermark, setHomeWatermark] = useState<DeckWatermarkConfig | null>(null);
  const [homeBrandHandle, setHomeBrandHandle] = useState('');
  const [homeBrandNotes, setHomeBrandNotes] = useState('');
  const [kitHydrated, setKitHydrated] = useState(false);
  const [analyzingRef, setAnalyzingRef] = useState(false);
  const [savedPresets, setSavedPresets] = useState<StudioSavedPreset[]>([]);
  const [activePresetId, setActivePresetId] = useState('');
  const [newPresetName, setNewPresetName] = useState('');
  const [savingPreset, setSavingPreset] = useState(false);

  // Asset vault + fonts
  const [vaultItems, setVaultItems] = useState<AssetVaultItem[]>([]);
  const [vaultFolders, setVaultFolders] = useState<AssetVaultFolder[]>([]);
  const [fotoFolderFilter, setFotoFolderFilter] = useState<string>('ALL');
  const [customFonts, setCustomFonts] = useState<FontRecord[]>([]);
  const [customFontCss, setCustomFontCss] = useState('');

  // Loading & quota states
  const [generating, setGenerating] = useState(false);
  const [refining, setRefining] = useState(false);
  const [refineInput, setRefineInput] = useState('');
  const [exporting, setExporting] = useState(false);
  const [proxyWarning, setProxyWarning] = useState<string | null>(null);
  const [quotaError, setQuotaError] = useState<{ reason: string; usage: UserUsageStatus } | null>(null);

  const imageVaultItems = useMemo(
    () => vaultItems.filter((i) => i.kind === 'image'),
    [vaultItems]
  );

  const loadWorkspaceData = useCallback(async () => {
    const [savedDecks, media, dirs, fonts, savedKit, presetRows] = await Promise.all([
      listStudioDecks(),
      listVaultItems(),
      ensureDefaultVaultFolders(),
      hydrateUploadedFonts(),
      loadStudioBrandKit(),
      listStudioPresets(),
    ]);
    setDecks(savedDecks);
    setVaultItems(media);
    setVaultFolders(dirs);
    setCustomFonts(fonts.filter((f) => Boolean(f.dataUrl)));
    setSavedPresets(presetRows);

    if (!kitHydrated) {
      setRefImages(savedKit.refImages);
      setRefStyleToken(savedKit.refStyleToken);
      setHomeHeadingFont(savedKit.headingFontFamily);
      setHomeBodyFont(savedKit.bodyFontFamily);
      setHomeCustomFontId(savedKit.customFontId);
      setHomeWatermark(savedKit.watermark);
      setHomeBrandHandle(savedKit.brandHandle);
      setHomeBrandNotes(savedKit.brandNotes);
      setKitHydrated(true);
    }

    const cssBlocks: string[] = [];
    for (const f of fonts) {
      if (!f.dataUrl) continue;
      const fmt = f.format === 'woff2' ? 'woff2' : f.format === 'otf' ? 'opentype' : 'truetype';
      cssBlocks.push(
        `@font-face { font-family: '${f.family}'; src: url('${f.dataUrl}') format('${fmt}'); font-weight: 100 900; font-display: swap; }`
      );
    }
    setCustomFontCss(cssBlocks.join('\n'));

    if (requestedDeckId) {
      const target = savedDecks.find((d) => d.id === requestedDeckId);
      if (target) {
        const upgradedSlides = target.slides.map((s) => ({
          ...s,
          html: upgradeLegacyOrnamentLayers(s.html),
        }));
        setActiveDeck({ ...target, slides: upgradedSlides });
        setActiveSlideIndex(0);
        setUndoStack([]);
        setRedoStack([]);
        setView('editor');
      }
    }
  }, [requestedDeckId, kitHydrated]);

  useEffect(() => {
    if (!kitHydrated) return;
    const kit: StudioBrandKit = {
      refImages,
      refStyleToken,
      headingFontFamily: homeHeadingFont,
      bodyFontFamily: homeBodyFont,
      customFontId: homeCustomFontId,
      watermark: homeWatermark,
      brandHandle: homeBrandHandle,
      brandNotes: homeBrandNotes,
      updatedAt: new Date().toISOString(),
    };
    void saveStudioBrandKit(kit);
  }, [
    kitHydrated,
    refImages,
    refStyleToken,
    homeHeadingFont,
    homeBodyFont,
    homeCustomFontId,
    homeWatermark,
    homeBrandHandle,
    homeBrandNotes,
  ]);

  const handleApplyPreset = async (presetId: string) => {
    setActivePresetId(presetId);
    const preset = savedPresets.find((p) => p.id === presetId);
    if (!preset) return;
    const kit = await applyStudioPreset(preset);
    setRefImages(kit.refImages);
    setRefStyleToken(kit.refStyleToken);
    setHomeHeadingFont(kit.headingFontFamily);
    setHomeBodyFont(kit.bodyFontFamily);
    setHomeCustomFontId(kit.customFontId);
    setHomeWatermark(kit.watermark);
    setHomeBrandHandle(kit.brandHandle);
    setHomeBrandNotes(kit.brandNotes);
    pushToast({
      title: `Preset "${preset.name}" diterapkan`,
      description: 'Referensi, font, logo, dan handle sudah terganti otomatis.',
      variant: 'success',
    });
  };

  const handleSaveCurrentAsPreset = async () => {
    const label =
      newPresetName.trim() ||
      refStyleToken?.styleName ||
      homeBrandHandle.trim() ||
      `Preset ${savedPresets.length + 1}`;
    setSavingPreset(true);
    try {
      const kit: StudioBrandKit = {
        refImages,
        refStyleToken,
        headingFontFamily: homeHeadingFont,
        bodyFontFamily: homeBodyFont,
        customFontId: homeCustomFontId,
        watermark: homeWatermark,
        brandHandle: homeBrandHandle,
        brandNotes: homeBrandNotes,
        updatedAt: new Date().toISOString(),
      };
      const created = await saveStudioPreset({ name: label, kit });
      setSavedPresets((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
      setActivePresetId(created.id);
      setNewPresetName('');
      pushToast({
        title: `Preset "${created.name}" disimpan`,
        description: 'Bisa langsung dipilih kapan saja tanpa analisa ulang.',
        variant: 'success',
      });
    } finally {
      setSavingPreset(false);
    }
  };

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  // Refresh dynamic sky header greeting & image every minute
  useEffect(() => {
    const timer = window.setInterval(() => {
      setTimeHeader(getTimeOfDayHeader(new Date()));
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  // Smooth typewriter headline animation on Home view
  useEffect(() => {
    if (view !== 'home') return;
    const phrase = HERO_PHRASES[phraseIdx];
    const fullLen = phrase.prefix.length + phrase.highlight.length + phrase.suffix.length;
    let delay = 55;
    if (!isDeletingPhrase && typedLen === fullLen) {
      delay = 2200;
    } else if (isDeletingPhrase && typedLen === 0) {
      delay = 280;
    } else if (isDeletingPhrase) {
      delay = 32;
    }

    const timer = window.setTimeout(() => {
      if (!isDeletingPhrase) {
        if (typedLen < fullLen) {
          setTypedLen((prev) => prev + 1);
        } else {
          setIsDeletingPhrase(true);
        }
      } else {
        if (typedLen > 0) {
          setTypedLen((prev) => prev - 1);
        } else {
          setIsDeletingPhrase(false);
          setPhraseIdx((prev) => (prev + 1) % HERO_PHRASES.length);
        }
      }
    }, delay);

    return () => window.clearTimeout(timer);
  }, [view, phraseIdx, typedLen, isDeletingPhrase]);

  const activeSlide = activeDeck?.slides[activeSlideIndex] || null;
  const selectedElProps = useMemo(() => {
    if (!activeSlide || !selectedElId) return null;
    return readSlideElementProps(activeSlide.html, selectedElId);
  }, [activeSlide, selectedElId]);

  const slideLayers = useMemo(() => {
    if (!activeSlide) return [];
    return listSlideLayers(activeSlide.html);
  }, [activeSlide]);

  const persistActiveDeck = useCallback(
    async (next: StudioDeck, recordUndo = true) => {
      if (recordUndo && activeDeck) {
        setUndoStack((prev) => [...prev.slice(-24), activeDeck]);
        setRedoStack([]);
      }
      setActiveDeck(next);
      setDecks((prev) => [next, ...prev.filter((d) => d.id !== next.id)]);
      await saveStudioDeck(next);
    },
    [activeDeck]
  );

  const handleUndo = useCallback(async () => {
    if (undoStack.length === 0 || !activeDeck) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev.slice(-24), activeDeck]);
    setActiveDeck(previous);
    setDecks((prev) => [previous, ...prev.filter((d) => d.id !== previous.id)]);
    await saveStudioDeck(previous);
  }, [undoStack, activeDeck]);

  const handleRedo = useCallback(async () => {
    if (redoStack.length === 0 || !activeDeck) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev.slice(-24), activeDeck]);
    setActiveDeck(next);
    setDecks((prev) => [next, ...prev.filter((d) => d.id !== next.id)]);
    await saveStudioDeck(next);
  }, [redoStack, activeDeck]);

  const handleDuplicateLayer = useCallback(
    async (elId: string) => {
      if (!activeDeck || !activeSlide) return;
      const { html, newElId } = duplicateSlideLayer(activeSlide.html, elId);
      if (!newElId) return;
      const nextSlides = activeDeck.slides.map((s, i) =>
        i === activeSlideIndex ? { ...s, html } : s
      );
      setSelectedElId(newElId);
      await persistActiveDeck({ ...activeDeck, slides: nextSlides });
    },
    [activeDeck, activeSlide, activeSlideIndex, persistActiveDeck]
  );

  const handleDeleteLayer = useCallback(
    async (elId: string) => {
      if (!activeDeck || !activeSlide) return;
      const nextHtml = deleteSlideLayer(activeSlide.html, elId);
      const nextSlides = activeDeck.slides.map((s, i) =>
        i === activeSlideIndex ? { ...s, html: nextHtml } : s
      );
      if (selectedElId === elId) setSelectedElId(null);
      await persistActiveDeck({ ...activeDeck, slides: nextSlides });
    },
    [activeDeck, activeSlide, activeSlideIndex, selectedElId, persistActiveDeck]
  );

  const handleToggleLockLayer = useCallback(
    async (elId: string) => {
      if (!activeDeck || !activeSlide) return;
      const nextHtml = toggleSlideLayerLock(activeSlide.html, elId);
      const nextSlides = activeDeck.slides.map((s, i) =>
        i === activeSlideIndex ? { ...s, html: nextHtml } : s
      );
      await persistActiveDeck({ ...activeDeck, slides: nextSlides });
    },
    [activeDeck, activeSlide, activeSlideIndex, persistActiveDeck]
  );

  const handleReorderLayer = useCallback(
    async (elId: string, dir: 'up' | 'down') => {
      if (!activeDeck || !activeSlide) return;
      const nextHtml = reorderSlideLayer(activeSlide.html, elId, dir);
      const nextSlides = activeDeck.slides.map((s, i) =>
        i === activeSlideIndex ? { ...s, html: nextHtml } : s
      );
      await persistActiveDeck({ ...activeDeck, slides: nextSlides });
    },
    [activeDeck, activeSlide, activeSlideIndex, persistActiveDeck]
  );

  const handleResetLayerTransform = useCallback(
    async (elId: string) => {
      if (!activeDeck || !activeSlide) return;
      const nextHtml = resetSlideElementTransform(activeSlide.html, elId);
      const nextSlides = activeDeck.slides.map((s, i) =>
        i === activeSlideIndex ? { ...s, html: nextHtml } : s
      );
      await persistActiveDeck({ ...activeDeck, slides: nextSlides });
    },
    [activeDeck, activeSlide, activeSlideIndex, persistActiveDeck]
  );

  // Editor keyboard shortcuts
  useEffect(() => {
    if (view !== 'editor' || !activeDeck || !activeSlide) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableKeyboardTarget(e)) return;
      const isMod = e.metaKey || e.ctrlKey;
      if (e.key === 'Escape') {
        setSelectedElId(null);
        return;
      }
      if (isMod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          void handleRedo();
        } else {
          void handleUndo();
        }
        return;
      }
      if (isMod && e.key.toLowerCase() === 'd' && selectedElId) {
        e.preventDefault();
        void handleDuplicateLayer(selectedElId);
        return;
      }
      if (!selectedElId || selectedElProps?.locked) return;
      const step = e.shiftKey ? 16 : 4;
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        const nextHtml = nudgeSlideElement(activeSlide.html, selectedElId, dx, dy);
        const nextSlides = activeDeck.slides.map((s, i) =>
          i === activeSlideIndex ? { ...s, html: nextHtml } : s
        );
        void persistActiveDeck({ ...activeDeck, slides: nextSlides });
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        void handleDeleteLayer(selectedElId);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    view,
    activeDeck,
    activeSlide,
    activeSlideIndex,
    selectedElId,
    selectedElProps?.locked,
    handleUndo,
    handleRedo,
    handleDuplicateLayer,
    handleDeleteLayer,
    persistActiveDeck,
  ]);

  const openAssetPanel = () => {
    setAssetPanelOpen(true);
    window.setTimeout(() => {
      assetPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  const openDeckInEditor = (deck: StudioDeck) => {
    const upgradedSlides = deck.slides.map((s) => ({
      ...s,
      html: upgradeLegacyOrnamentLayers(s.html),
    }));
    const upgradedDeck = { ...deck, slides: upgradedSlides };
    setActiveDeck(upgradedDeck);
    setActiveSlideIndex(0);
    setSelectedElId(null);
    setUndoStack([]);
    setRedoStack([]);
    setView('editor');
  };

  const handleRefImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    const urls: string[] = [];
    for (const file of files.slice(0, 5)) {
      if (!file.type.startsWith('image/')) continue;
      urls.push(await blobToDataUrl(file));
    }
    if (urls.length > 0) {
      setRefImages((prev) => [...prev, ...urls].slice(0, 5));
    }
  };

  const handleAnalyzeReference = async () => {
    if (refImages.length === 0) return;
    setAnalyzingRef(true);
    setQuotaError(null);
    setProxyWarning(null);
    try {
      const { token, usedLocalFallback, proxyError } = await analyzeReferenceStyle(refImages, topicInput);
      setRefStyleToken(token);
      if (usedLocalFallback) {
        const msg = isAdminAuthenticated()
          ? proxyError || 'Edge Function ai-carousel-proxy belum terdeploy — deploy dulu agar AI Vision menganalisis gambar asli.'
          : 'Layanan AI Vision sedang dalam mode cadangan sementara.';
        setProxyWarning(msg);
        pushToast({ title: 'Mode cadangan aktif', description: msg, variant: 'error' });
      } else {
        pushToast({
          title: 'Style Clone berhasil diekstrak AI',
          description: `${token.styleName} (${token.bgColor} / ${token.accentColor})`,
          variant: 'success',
        });
      }
    } catch (err) {
      if (err instanceof ManagedAiQuotaExceededError) {
        setQuotaError({ reason: err.reason, usage: err.usage });
      }
    } finally {
      setAnalyzingRef(false);
    }
  };

  const runGenerateDeck = async (sourceTopic: string, opts?: { savedScript?: ScriptContent; replaceDeckId?: string; countOverride?: number; ratioOverride?: StudioAspectRatio }) => {
    const cleanTopic = sourceTopic.trim();
    if (!cleanTopic) return;
    const targetCount = opts?.savedScript?.slides.length ?? opts?.countOverride ?? slideCount;
    const targetRatio = opts?.ratioOverride ?? aspectRatio;

    setGenerating(true);
    setQuotaError(null);
    setProxyWarning(null);

    if (!opts?.replaceDeckId) {
      const now = new Date().toISOString();
      const draftBg = refStyleToken?.bgColor || '#1A1A1A';
      const draftAccent = refStyleToken?.accentColor || '#E62E3D';
      const draftText = refStyleToken?.textColor || '#FFFFFF';
      const draftSlides: StudioSlide[] = Array.from({ length: targetCount }, (_, idx) => ({
        id: createId('draft_slide'),
        index: idx,
        role: idx === 0 ? 'cover' : idx === targetCount - 1 ? 'cta' : 'content',
        html: `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:${draftBg};color:${draftText};font-family:'${homeBodyFont || 'Plus Jakarta Sans'}',sans-serif;font-size:34px;opacity:0.7;">Menyusun slide...</div>`,
        css: '',
        headline: idx === 0 ? 'Menyusun cover...' : `Menyusun slide #${idx + 1}...`,
        subheadline: '',
        body: '',
        tag: '',
        caption: '',
        assetIds: [],
        aiGenerated: false,
        titleAnimation: 'none',
        video: null,
      }));
      const draftDeck: StudioDeck = {
        id: createId('draft_deck'),
        ownerId: 'local',
        workspaceId: 'local',
        title: cleanTopic.slice(0, 60) || 'Menyusun carousel...',
        topic: cleanTopic,
        aspectRatio: targetRatio,
        presetId: 'editorial',
        headingFontFamily: homeHeadingFont || refStyleToken?.headingFontHint || 'Instrument Serif',
        bodyFontFamily: homeBodyFont || refStyleToken?.bodyFontHint || 'Plus Jakarta Sans',
        customFontId: homeCustomFontId,
        bgColor: draftBg,
        accentColor: draftAccent,
        textColor: draftText,
        referenceStyle: refStyleToken,
        watermark: homeWatermark,
        slides: draftSlides,
        caption: '',
        createdAt: now,
        updatedAt: now,
      };
      setActiveDeck(draftDeck);
      setActiveSlideIndex(0);
      setSelectedElId(null);
      setUndoStack([]);
      setRedoStack([]);
      setView('editor');
    }

    try {
      const { deck, usedLocalFallback, proxyError } = await generateCarouselWithAi({
        topicOrScript: cleanTopic,
        savedScript: opts?.savedScript,
        slideCount: targetCount,
        aspectRatio: targetRatio,
        presetId: 'editorial',
        headingFontFamily: homeHeadingFont || refStyleToken?.headingFontHint,
        bodyFontFamily: homeBodyFont || refStyleToken?.bodyFontHint,
        customFontId: homeCustomFontId,
        referenceStyle: refStyleToken,
        watermark: homeWatermark,
        brandHandle: homeBrandHandle,
        brandNotes: homeBrandNotes,
        vaultItems,
        selectedAssetIds: selectedPhotoIds,
      });
      if (usedLocalFallback) {
        const msg = isAdminAuthenticated()
          ? proxyError || 'Edge Function ai-carousel-proxy belum terdeploy — hasil memakai template cadangan lokal.'
          : 'Layanan AI sedang dalam mode cadangan sementara.';
        setProxyWarning(msg);
        pushToast({ title: 'Generate memakai mode cadangan', description: msg, variant: 'error' });
      }
      setActiveDeck(deck);
      setActiveSlideIndex(0);
      setSelectedElId(null);
      setDecks((prev) => [deck, ...prev.filter((d) => d.id !== deck.id)]);
    } catch (err) {
      if (!opts?.replaceDeckId) {
        setView('home');
        setActiveDeck(null);
      }
      if (err instanceof ManagedAiQuotaExceededError) {
        setQuotaError({ reason: err.reason, usage: err.usage });
      } else {
        pushToast({
          title: 'Gagal membuat carousel',
          description: err instanceof Error ? err.message : 'Terjadi kendala saat memproses desain.',
          variant: 'error',
        });
      }
    } finally {
      setGenerating(false);
    }
  };

  const handleGenerateDeck = async () => {
    await runGenerateDeck(selectedScript ? selectedScript.title.trim() || 'Naskah tanpa judul' : topicInput, { savedScript: selectedScript });
  };

  const handleRegenerateAllSlides = async () => {
    if (!activeDeck) return;
    const promptTopic = activeDeck.topic || activeDeck.title;
    await runGenerateDeck(promptTopic, {
      replaceDeckId: activeDeck.id,
      countOverride: activeDeck.slides.length,
      ratioOverride: activeDeck.aspectRatio,
    });
  };

  const handleRefineSlide = async () => {
    if (!activeDeck || !refineInput.trim()) return;
    setRefining(true);
    setQuotaError(null);
    try {
      const { updatedSlide } = await refineSingleSlideWithAi(activeDeck, activeSlideIndex, refineInput);
      const nextSlides = activeDeck.slides.map((s, idx) => (idx === activeSlideIndex ? updatedSlide : s));
      await persistActiveDeck({ ...activeDeck, slides: nextSlides });
      setRefineInput('');
    } catch (err) {
      if (err instanceof ManagedAiQuotaExceededError) {
        setQuotaError({ reason: err.reason, usage: err.usage });
      }
    } finally {
      setRefining(false);
    }
  };

  const handleUploadCustomFont = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase() || 'ttf';
    const format = ext === 'woff2' ? 'woff2' : ext === 'otf' ? 'otf' : 'ttf';
    const family = file.name.replace(/\.(ttf|otf|woff2?)$/i, '').replace(/[_-]+/g, ' ').trim() || 'Custom Font';
    const dataUrl = await fileToDataUrl(file);
    const record: FontRecord = {
      id: createId('font'),
      name: family,
      family,
      format,
      category: 'Uploaded',
      dataUrl,
      createdAt: new Date().toISOString(),
    };
    await db.fonts.put(record);
    await injectCustomFontStyle(record);
    setHomeHeadingFont(family);
    setHomeCustomFontId(record.id);
    await loadWorkspaceData();
    if (activeDeck) {
      const updated = {
        ...activeDeck,
        headingFontFamily: family,
        customFontId: record.id,
        slides: activeDeck.slides.map((s) =>
          rebuildSlideHtmlFromFields({ ...activeDeck, headingFontFamily: family }, s)
        ),
      };
      await persistActiveDeck(updated);
    }
  };

  const handleUploadWatermark = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const dataUrl = await blobToDataUrl(file);
    const nextWm: DeckWatermarkConfig = {
      enabled: true,
      imageDataUrl: dataUrl,
      position:
        homeWatermark?.position ||
        activeDeck?.watermark?.position ||
        (refStyleToken?.headerPosition === 'top-center' ? 'top-center' : 'bottom-left'),
      sizePx: homeWatermark?.sizePx || activeDeck?.watermark?.sizePx || 120,
      opacity: homeWatermark?.opacity ?? activeDeck?.watermark?.opacity ?? 0.9,
    };
    setHomeWatermark(nextWm);
    if (activeDeck) {
      await persistActiveDeck({
        ...activeDeck,
        watermark: nextWm,
      });
    }
  };

  const handleSlideAction = async (action: 'add' | 'duplicate' | 'up' | 'down' | 'delete', idx: number) => {
    if (!activeDeck) return;
    const slides = [...activeDeck.slides];
    if (action === 'add') {
      const newSlide = rebuildSlideHtmlFromFields(activeDeck, {
        id: createId('sslide'),
        index: slides.length,
        role: 'content',
        html: '',
        css: '',
        headline: 'Judul Slide Baru',
        subheadline: '',
        body: 'Tambahkan poin utama atau contoh konkret di slide ini.',
        tag: 'Insight',
        caption: '',
        assetIds: [],
        aiGenerated: false,
        titleAnimation: 'none',
        video: null,
      });
      slides.push(newSlide);
      setActiveSlideIndex(slides.length - 1);
    } else if (action === 'duplicate') {
      const src = slides[idx];
      if (!src) return;
      slides.splice(idx + 1, 0, { ...src, id: createId('sslide') });
      setActiveSlideIndex(idx + 1);
    } else if (action === 'up' && idx > 0) {
      [slides[idx - 1], slides[idx]] = [slides[idx], slides[idx - 1]];
      setActiveSlideIndex(idx - 1);
    } else if (action === 'down' && idx < slides.length - 1) {
      [slides[idx + 1], slides[idx]] = [slides[idx], slides[idx + 1]];
      setActiveSlideIndex(idx + 1);
    } else if (action === 'delete' && slides.length > 1) {
      slides.splice(idx, 1);
      setActiveSlideIndex(Math.max(0, Math.min(idx, slides.length - 1)));
    }
    const reindexed = slides.map((s, i) => ({ ...s, index: i }));
    await persistActiveDeck({ ...activeDeck, slides: reindexed });
  };

  const updateSelectedElement = async (patch: Parameters<typeof updateSlideElementStyle>[2]) => {
    if (!activeDeck || !activeSlide || !selectedElId) return;
    const nextHtml = updateSlideElementStyle(activeSlide.html, selectedElId, patch);
    const nextSlides = activeDeck.slides.map((s, i) =>
      i === activeSlideIndex ? { ...s, html: nextHtml } : s
    );
    await persistActiveDeck({ ...activeDeck, slides: nextSlides });
  };

  const handleAddTextLayer = async () => {
    if (!activeDeck || !activeSlide) return;
    const { html, elId } = addTextLayerToSlide(activeSlide.html);
    const nextSlides = activeDeck.slides.map((s, i) =>
      i === activeSlideIndex ? { ...s, html } : s
    );
    setSelectedElId(elId);
    await persistActiveDeck({ ...activeDeck, slides: nextSlides });
  };

  const handleApplyVaultPhotoToSlide = async (item: AssetVaultItem) => {
    if (!activeDeck || !activeSlide) return;
    const nextSlide: StudioSlide =
      item.kind === 'video'
        ? {
            ...activeSlide,
            video: { assetId: item.id, mode: activeSlide.video?.mode || 'floating', muted: true, loop: true },
          }
        : rebuildSlideHtmlFromFields(activeDeck, {
            ...activeSlide,
            assetIds: [item.id],
          });
    const nextSlides = activeDeck.slides.map((s, i) => (i === activeSlideIndex ? nextSlide : s));
    await persistActiveDeck({ ...activeDeck, slides: nextSlides });
  };

  const activePhotoCount = selectedPhotoIds.length || imageVaultItems.length;

  return (
    <div
      className="flex min-h-[calc(100dvh-56px)] flex-col bg-[var(--app-background)] text-[var(--text-primary)]"
      style={isNightLightBackdrop ? NIGHT_HOME_THEME_VARS : undefined}
    >
      {/* Shared Hidden Inputs */}
      <input ref={fontInputRef} type="file" accept=".ttf,.otf,.woff2" className="hidden" onChange={(e) => void handleUploadCustomFont(e)} />
      <input ref={watermarkInputRef} type="file" accept="image/png,image/webp,image/svg+xml" className="hidden" onChange={(e) => void handleUploadWatermark(e)} />
      <input ref={refImageInputRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => void handleRefImageUpload(e)} />

      {quotaError ? (
        <div className="px-4 pt-3 sm:px-6">
          <QuotaExceededBanner
            reason={quotaError.reason}
            usage={quotaError.usage}
            onDismiss={() => setQuotaError(null)}
          />
        </div>
      ) : null}

      {proxyWarning ? (
        <div className="px-4 pt-3 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--warning-color)]/40 bg-[var(--warning-soft)] px-4 py-2.5 text-xs text-[var(--text-primary)]">
            <span className="leading-relaxed">
              <strong>Peringatan AI Proxy:</strong> {proxyWarning}
            </span>
            <button
              type="button"
              onClick={() => setProxyWarning(null)}
              className="rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] px-2.5 py-1 text-[10px] font-medium cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      ) : null}

      {view === 'home' ? (
        /* REDESIGNED HOME VIEW WITH FULL-WIDTH DYNAMIC SKY HEADER */
        <div className="w-full">
          {/* Full-Width Tall Dreamy Sky Banner (Pagi / Siang / Sore / Malam) */}
          <div className="relative h-72 w-full select-none overflow-hidden sm:h-80 lg:h-[26rem]">
            <img
              src={effectiveTimeHeader.imageSrc}
              alt=""
              aria-hidden="true"
              loading="eager"
              decoding="async"
              style={{ filter: skyAtmosphere.imageFilter }}
              className={cn(
                'absolute inset-0 h-full w-full object-cover transition-all duration-500',
                skyAtmosphere.objectPositionClass
              )}
            />
            {skyAtmosphere.topScrim !== 'none' ? (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{ background: skyAtmosphere.topScrim }}
              />
            ) : null}
            {/* Progressive Blur confined to lower edge */}
            <div
              aria-hidden="true"
              className={cn('pointer-events-none absolute inset-x-0 bottom-0 backdrop-blur-[8px]', skyAtmosphere.blurHeightClass)}
              style={{
                maskImage: 'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.4) 55%, black 100%)',
                WebkitMaskImage:
                  'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.4) 55%, black 100%)',
              }}
            />
            {/* Theme-Adaptive Gradient Fade into --app-background */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{ background: skyAtmosphere.bottomGradient }}
            />
          </div>

          <div
            className={cn(
              'relative z-10 mx-auto w-full max-w-[1380px] space-y-6 px-4 pb-8 sm:px-6',
              skyAtmosphere.useLightHeroText ? '-mt-48 sm:-mt-56 lg:-mt-64' : '-mt-24 sm:-mt-28 lg:-mt-32'
            )}
          >
            {/* Hero Greeting + Animated Headline + Subtitle */}
            <div className="flex flex-col items-center gap-2 text-center">
              <p
                className={cn(
                  'text-sm font-semibold sm:text-base',
                  skyAtmosphere.useLightHeroText
                    ? 'text-white/90 drop-shadow-[0_1px_6px_rgba(0,0,0,0.4)]'
                    : 'text-[var(--text-secondary)]'
                )}
              >
                {effectiveTimeHeader.greeting}
                {firstName ? ` ${firstName},` : ','}
              </p>

              <h1
                className={cn(
                  'min-h-[1.35em] text-3xl font-bold tracking-tight sm:text-5xl',
                  skyAtmosphere.useLightHeroText
                    ? 'text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.45)]'
                    : 'text-[var(--text-primary)]'
                )}
                style={{ fontFamily: "'Quicksand', 'Plus Jakarta Sans', sans-serif" }}
              >
                {(() => {
                  const phrase = HERO_PHRASES[phraseIdx];
                  const prefixPart = phrase.prefix.slice(0, typedLen);
                  const highlightPart =
                    typedLen > phrase.prefix.length
                      ? phrase.highlight.slice(0, typedLen - phrase.prefix.length)
                      : '';
                  const suffixPart =
                    typedLen > phrase.prefix.length + phrase.highlight.length
                      ? phrase.suffix.slice(0, typedLen - phrase.prefix.length - phrase.highlight.length)
                      : '';
                  return (
                    <>
                      <span>{prefixPart}</span>
                      <span
                        className={cn(
                          'font-extrabold',
                          skyAtmosphere.useLightHeroText ? phrase.darkBgColorClass : phrase.colorClass
                        )}
                      >
                        {highlightPart}
                      </span>
                      <span>{suffixPart}</span>
                    </>
                  );
                })()}
                <span
                  aria-hidden="true"
                  className={cn(
                    'ml-1 inline-block h-[0.95em] w-[3px] animate-pulse rounded-full align-middle',
                    skyAtmosphere.useLightHeroText ? 'bg-white/90' : 'bg-[var(--editorial-highlight)]'
                  )}
                />
              </h1>

              <p
                className={cn(
                  'mx-auto max-w-xl text-center text-xs leading-relaxed sm:text-sm',
                  skyAtmosphere.useLightHeroText
                    ? 'text-white/85 drop-shadow-[0_1px_8px_rgba(0,0,0,0.42)]'
                    : 'text-[var(--text-secondary)]'
                )}
              >
                Eksplorasi ide mentahmu hingga jadi konten yang benar-benar memahami audiensmu.
              </p>
            </div>

            {/* Prompt Box Card */}
            <section className="rounded-3xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 shadow-lg sm:p-5">
              {/* Integrated Prompt Box */}
              <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--input-background)] p-3.5 transition-colors focus-within:border-[var(--editorial-highlight)]">
              <textarea
                rows={3}
                readOnly={Boolean(selectedScript)}
                aria-label="Sumber konten carousel"
                value={selectedScript ? selectedScript.slides.map(s => [s.headline, s.body].filter(Boolean).join('\n')).join('\n\n') : topicInput}
                onChange={(e) => setTopicInput(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !generating && (selectedScript || topicInput.trim())) {
                    void handleGenerateDeck();
                  }
                }}
                placeholder="Bahas tentang bagaimana cara membuat sistem konten yang baik sebagai seorang social media specialist..."
                className="w-full resize-none bg-transparent text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              />

              {/* Inline Pill Toolbar */}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-color)]/70 pt-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={openAssetPanel}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--editorial-highlight)]/40 bg-[var(--accent-soft)] px-3 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] transition hover:opacity-90 cursor-pointer"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--editorial-highlight)]" />
                    <span>{homeBrandHandle.trim() || 'Atur Brand'}</span>
                  </button>

                  <select
                    aria-label="Pilih Preset"
                    value={activePresetId}
                    onChange={(e) => void handleApplyPreset(e.target.value)}
                    className="max-w-[160px] rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] px-3 py-1.5 text-[11px] font-medium text-[var(--text-primary)] outline-none cursor-pointer"
                  >
                    <option value="">
                      {savedPresets.length > 0 ? 'Pilih Preset' : 'Belum ada Preset'}
                    </option>
                    {savedPresets.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Jumlah slide"
                    disabled={Boolean(selectedScript)}
                    value={selectedScript?.slides.length ?? slideCount}
                    onChange={(e) => setSlideCount(Number(e.target.value))}
                    className="rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] px-3 py-1.5 text-[11px] font-medium text-[var(--text-primary)] outline-none cursor-pointer"
                  >
                    {(selectedScript ? [selectedScript.slides.length] : [3, 4, 5, 6, 7, 8, 9, 10]).map((n) => (
                      <option key={n} value={n}>
                        {n} Slide
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Rasio kanvas"
                    value={aspectRatio}
                    onChange={(e) => setAspectRatio(e.target.value as StudioAspectRatio)}
                    className="rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] px-3 py-1.5 text-[11px] font-medium text-[var(--text-primary)] outline-none cursor-pointer"
                  >
                    <option value="4:5">4:5 Portrait</option>
                    <option value="1:1">1:1 Square</option>
                  </select>

                  <button
                    type="button"
                    onClick={openAssetPanel}
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] px-3 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] transition hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <ImageIcon className="h-3 w-3" />
                    <span>{activePhotoCount} foto dipilih</span>
                  </button>

                  <button
                    type="button"
                    onClick={openAssetPanel}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] px-3 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] transition hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    {refStyleToken ? (
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    ) : null}
                    <span>Ref: {refImages.length} screenshot</span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <UsageQuotaPill variant="icon" />
                  <Button
                    size="sm"
                    variant="primary"
                    className="rounded-full px-5"
                    disabled={generating || (!selectedScript && !topicInput.trim())}
                    onClick={() => void handleGenerateDeck()}
                  >
                    {generating ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Memproses...
                      </>
                    ) : (
                      selectedScript ? 'Susun slide' : 'Buat carousel'
                    )}
                  </Button>
                </div>
              </div>
              </div>
            </section>

          {/* Collapsible Accordion: Panel Aset & Referensi */}
          <section
            ref={assetPanelRef}
            className="overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)]"
          >
            <button
              type="button"
              aria-expanded={assetPanelOpen}
              onClick={() => setAssetPanelOpen((v) => !v)}
              className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left transition hover:bg-[var(--surface-secondary)]/50 cursor-pointer"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  Panel Aset &amp; Referensi
                </span>
                <span className="text-xs text-[var(--text-muted)]">
                  {imageVaultItems.length} foto · {refImages.length} ref · {customFonts.length} font
                </span>
                {refStyleToken ? <Badge tone="success">Style Clone Siap</Badge> : null}
              </div>
              <ChevronDown
                className={cn(
                  'h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform duration-200',
                  assetPanelOpen && 'rotate-180'
                )}
              />
            </button>

            {assetPanelOpen ? (
              <div className="grid grid-cols-1 gap-5 border-t border-[var(--border-color)] p-5 lg:grid-cols-2">
                <label className="grid gap-2 border-b border-[var(--border-color)] pb-4 lg:col-span-2">
                  <span className="text-sm font-semibold">Naskah dari Create</span>
                  <select value={selectedScript?.id ?? ''} onChange={e => setScriptId(e.target.value)}
                    className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-2 text-sm">
                    <option value="">Tulis dari topik di Studio</option>
                    {scripts.map(s => <option key={s.id} value={s.id}>{s.title || 'Tanpa judul'} · {s.slides.length} bagian</option>)}
                  </select>
                  <span className="text-xs text-[var(--text-secondary)]">{scriptsError ? 'Daftar naskah belum bisa dimuat.' : scripts.length ? 'Pilih naskah untuk memakai teks dan urutannya langsung sebagai slide.' : 'Naskah yang kamu selesaikan di Create akan muncul di sini.'}</span>
                </label>
                <div className="flex flex-col gap-2 border-b border-[var(--border-color)] pb-4 sm:flex-row sm:items-center sm:justify-between lg:col-span-2">
                  <div className="flex flex-1 flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      Simpan jadi Preset:
                    </span>
                    <input
                      type="text"
                      value={newPresetName}
                      onChange={(e) => setNewPresetName(e.target.value)}
                      placeholder="Nama preset (mis. Dark Edukasi)"
                      className="min-w-[180px] flex-1 max-w-xs rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
                    />
                    <Button
                      size="xs"
                      variant="primary"
                      disabled={savingPreset}
                      onClick={() => void handleSaveCurrentAsPreset()}
                    >
                      <Plus className="h-3 w-3" />
                      {savingPreset ? 'Menyimpan...' : 'Simpan Preset'}
                    </Button>
                  </div>
                  <Link
                    to="/presets"
                    className="text-xs font-semibold text-[var(--editorial-highlight)] hover:underline whitespace-nowrap"
                  >
                    Kelola Presets ({savedPresets.length}) &rarr;
                  </Link>
                </div>

                {/* Left: Reference Screenshots & Style Clone */}
                <div className="space-y-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                          Analisa Referensi &amp; Copy Style 99%
                        </h3>
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Unggah 1–5 screenshot desain yang ingin ditiru.
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {refImages.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => {
                            setRefImages([]);
                            setRefStyleToken(null);
                          }}
                          className="rounded-full border border-[var(--border-color)] px-2.5 py-1 text-[10px] font-medium text-[var(--text-muted)] hover:text-[var(--danger-color)] cursor-pointer"
                        >
                          Bersihkan
                        </button>
                      ) : null}
                      <Button size="xs" variant="outline" onClick={() => refImageInputRef.current?.click()}>
                        <Upload className="h-3 w-3" /> Referensi
                      </Button>
                    </div>
                  </div>

                  {refImages.length > 0 ? (
                    <div className="space-y-3">
                      <div className="flex flex-wrap gap-2">
                        {refImages.map((src, i) => (
                          <div key={i} className="relative h-16 w-14 overflow-hidden rounded-lg border border-[var(--border-color)]">
                            <img src={src} alt={`Ref ${i + 1}`} className="h-full w-full object-cover" />
                            <button
                              type="button"
                              onClick={() => setRefImages((prev) => prev.filter((_, idx) => idx !== i))}
                              className="absolute right-0.5 top-0.5 rounded-full bg-black/70 px-1 text-[9px] text-white cursor-pointer"
                            >
                              ×
                            </button>
                          </div>
                        ))}
                      </div>
                      <Button
                        size="xs"
                        variant="primary"
                        disabled={analyzingRef}
                        onClick={() => void handleAnalyzeReference()}
                      >
                        {analyzingRef ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wand2 className="h-3 w-3" />}
                        {analyzingRef ? 'Menganalisis referensi...' : 'Analisa & Copy Style 99%'}
                      </Button>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-[var(--border-color)] p-4 text-center text-[11px] text-[var(--text-muted)]">
                      Belum ada gambar referensi (opsional). Upload 1–5 screenshot desain yang ingin ditiru.
                    </div>
                  )}

                  {refStyleToken ? (
                    <div className="space-y-2 rounded-xl border border-[var(--editorial-highlight)]/40 bg-[var(--accent-soft)]/50 p-3 text-[11px]">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[var(--text-primary)]">{refStyleToken.styleName}</span>
                        <Badge tone="success">Aktif</Badge>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {[refStyleToken.bgColor, refStyleToken.surfaceColor, refStyleToken.accentColor, refStyleToken.textColor].map((c, i) => (
                          <span
                            key={i}
                            title={c}
                            className="h-5 w-5 rounded-md border border-[var(--border-color)]"
                            style={{ backgroundColor: c }}
                          />
                        ))}
                        <span className="ml-1 text-[10px] text-[var(--text-secondary)]">
                          {refStyleToken.headingFontHint} / {refStyleToken.bodyFontHint}
                        </span>
                      </div>
                      <p className="text-[10.5px] leading-relaxed text-[var(--text-secondary)]">
                        {refStyleToken.rawSummary}
                      </p>
                    </div>
                  ) : null}
                </div>

                {/* Right: Brand Kit (Font, Logo, Handle) + Vault Picker */}
                <div className="space-y-3.5">
                  <p className="text-xs font-semibold text-[var(--text-secondary)]">
                    Acuan Brand (Font, Logo &amp; Identitas)
                  </p>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
                    <label className="space-y-1 text-[11px]">
                      <span className="text-[var(--text-muted)]">Font Heading / Utama</span>
                      <select
                        value={homeHeadingFont}
                        onChange={(e) => {
                          const fam = e.target.value;
                          const matched = customFonts.find((f) => f.family === fam);
                          setHomeHeadingFont(fam);
                          setHomeCustomFontId(matched?.id ?? null);
                        }}
                        className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none"
                      >
                        <option value="Instrument Serif">Instrument Serif</option>
                        <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                        <option value="Playfair Display">Playfair Display</option>
                        <option value="Montserrat">Montserrat</option>
                        <option value="Poppins">Poppins</option>
                        <option value="Inter">Inter</option>
                        {customFonts.map((f) => (
                          <option key={f.id} value={f.family}>
                            {f.family} (Custom)
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="flex items-end">
                      <Button size="xs" variant="outline" onClick={() => fontInputRef.current?.click()}>
                        <Type className="h-3 w-3" /> Upload Font
                      </Button>
                    </div>
                  </div>

                  {/* Logo / Watermark */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/40 p-2.5 text-[11px]">
                    <div className="flex min-w-0 items-center gap-2">
                      {homeWatermark?.imageDataUrl ? (
                        <img
                          src={homeWatermark.imageDataUrl}
                          alt="Logo Brand"
                          className="h-8 w-8 rounded-md border border-[var(--border-color)] bg-[var(--surface-primary)] object-contain p-0.5"
                        />
                      ) : (
                        <div className="flex h-8 w-8 items-center justify-center rounded-md border border-dashed border-[var(--border-color)] text-[var(--text-muted)]">
                          <ImageIcon className="h-3.5 w-3.5" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="font-medium text-[var(--text-primary)]">
                          {homeWatermark?.imageDataUrl ? 'Logo Brand Aktif' : 'Logo / Watermark'}
                        </p>
                        <p className="text-[10px] text-[var(--text-muted)]">PNG / WebP / SVG transparan</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {homeWatermark?.imageDataUrl ? (
                        <>
                          <select
                            value={homeWatermark.position}
                            onChange={(e) =>
                              setHomeWatermark({
                                ...homeWatermark,
                                position: e.target.value as WatermarkPosition,
                              })
                            }
                            className="rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] px-2 py-1 text-[10px] text-[var(--text-primary)]"
                          >
                            <option value="top-left">Kiri Atas</option>
                            <option value="top-center">Tengah Atas</option>
                            <option value="top-right">Kanan Atas</option>
                            <option value="bottom-left">Kiri Bawah</option>
                            <option value="bottom-right">Kanan Bawah</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => setHomeWatermark(null)}
                            className="rounded-lg border border-[var(--border-color)] p-1 text-[var(--danger-color)] hover:bg-[var(--danger-soft)] cursor-pointer"
                            title="Hapus logo"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </>
                      ) : null}
                      <Button size="xs" variant="outline" onClick={() => watermarkInputRef.current?.click()}>
                        <Upload className="h-3 w-3" /> {homeWatermark?.imageDataUrl ? 'Ganti' : 'Upload Logo'}
                      </Button>
                    </div>
                  </div>

                  {/* Handle + Catatan Gaya */}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      value={homeBrandHandle}
                      onChange={(e) => setHomeBrandHandle(e.target.value)}
                      placeholder="Handle brand (mis. @dinurpradipta)"
                      className="rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-[11px] text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
                    />
                    <input
                      type="text"
                      value={homeBrandNotes}
                      onChange={(e) => setHomeBrandNotes(e.target.value)}
                      placeholder="Catatan acuan (mis. tegas, warna hangat)"
                      className="rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-[11px] text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
                    />
                  </div>

                  {/* Quick Asset Vault Picker */}
                  <div className="space-y-2 border-t border-[var(--border-color)] pt-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[var(--text-secondary)]">
                        Foto dari Asset Vault ({selectedPhotoIds.length || 'auto'})
                      </span>
                      <span className="text-[10px] text-[var(--text-muted)]">
                        {imageVaultItems.length} tersedia
                      </span>
                    </div>
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {imageVaultItems.slice(0, 14).map((item) => {
                        const checked = selectedPhotoIds.includes(item.id);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() =>
                              setSelectedPhotoIds((prev) =>
                                prev.includes(item.id) ? prev.filter((x) => x !== item.id) : [...prev, item.id]
                              )
                            }
                            className={cn(
                              'relative h-14 w-12 shrink-0 overflow-hidden rounded-lg border-2 cursor-pointer',
                              checked ? 'border-[var(--editorial-highlight)]' : 'border-transparent'
                            )}
                          >
                            <img src={item.aiThumbDataUrl} alt={item.name} className="h-full w-full object-cover" />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
          </section>

          {/* Saved Decks Grid (5 columns on desktop) */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2
                className={cn(
                  'text-sm font-semibold',
                  isNightLightBackdrop ? 'text-white' : 'text-[var(--text-primary)]'
                )}
              >
                Carousel Tersimpan ({decks.length})
              </h2>
              <span
                className={cn(
                  'text-xs',
                  isNightLightBackdrop ? 'text-white/70' : 'text-[var(--text-muted)]'
                )}
              >
                Klik untuk melanjutkan edit
              </span>
            </div>

            {decks.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--surface-primary)]/60 py-12 text-center text-xs text-[var(--text-muted)]">
                Belum ada carousel tersimpan.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-5">
                {decks.map((deck) => (
                  <div
                    key={deck.id}
                    className="group flex flex-col overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-2 transition hover:border-[var(--editorial-highlight)]/60 hover:shadow-sm"
                  >
                    {deck.slides[0] ? (
                      <button
                        type="button"
                        onClick={() => openDeckInEditor(deck)}
                        className="relative aspect-[4/5] w-full overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--canvas-stage-bg)] text-left cursor-pointer"
                        title={`Buka ${deck.title}`}
                      >
                        <ShadowSlideCanvas
                          deck={deck}
                          slide={deck.slides[0]}
                          vaultItems={vaultItems}
                          customFontCss={customFontCss}
                          interactive={false}
                          compact
                        />
                        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/25">
                          <span className="rounded-full bg-[var(--surface-primary)]/95 px-3 py-1 text-[11px] font-semibold text-[var(--text-primary)] opacity-0 shadow-sm transition-opacity group-hover:opacity-100">
                            Edit Deck
                          </span>
                        </div>
                      </button>
                    ) : null}

                    <div className="mt-2 space-y-1 px-1 pb-0.5">
                      <button
                        type="button"
                        onClick={() => openDeckInEditor(deck)}
                        className="block w-full truncate text-left text-xs font-semibold text-[var(--text-primary)] hover:text-[var(--editorial-highlight)] cursor-pointer"
                      >
                        {deck.title}
                      </button>
                      <div className="flex items-center justify-between gap-2 text-[10.5px] text-[var(--text-muted)]">
                        <span className="truncate">
                          {deck.slides.length} slide · {deck.aspectRatio}
                        </span>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              void duplicateStudioDeck(deck).then((copy) => setDecks((p) => [copy, ...p]))
                            }
                            title="Duplikat"
                            className="hover:text-[var(--text-primary)] cursor-pointer"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void deleteStudioDeck(deck.id).then(() =>
                                setDecks((p) => p.filter((x) => x.id !== deck.id))
                              )
                            }
                            className="font-medium text-[var(--danger-color)] hover:opacity-80 cursor-pointer"
                          >
                            Hapus
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
          </div>
        </div>
      ) : activeDeck && activeSlide ? (
        /* REDESIGNED 3-COLUMN VISUAL EDITOR */
        <div className="flex min-h-[calc(100dvh-56px)] flex-1 flex-col">
          {/* Compact Editor Top Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] bg-[var(--surface-primary)] px-3 py-2 sm:px-4">
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setView('home')}
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-elevated)] cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Home</span>
              </button>
              <h2 className="truncate text-xs font-semibold text-[var(--text-primary)] sm:text-sm">
                {activeDeck.title}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                size="xs"
                variant="outline"
                disabled={exporting}
                onClick={() => {
                  setExporting(true);
                  void exportStudioSlideToPng(activeSlide, activeDeck, { customFontCss, vaultItems }).finally(() =>
                    setExporting(false)
                  );
                }}
              >
                PNG Slide
              </Button>
              <Button
                size="xs"
                variant="primary"
                disabled={exporting}
                onClick={() => {
                  setExporting(true);
                  void exportAllStudioSlidesZip(activeDeck, { customFontCss, vaultItems }).finally(() =>
                    setExporting(false)
                  );
                }}
              >
                {exporting ? <Loader2 className="h-3 w-3 animate-spin" /> : <Download className="h-3 w-3" />}
                Semua PNG
              </Button>
            </div>
          </div>

          <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[248px_1fr_320px]">
            {/* Column 1: Slide List with Mini Thumbnails */}
            <aside className="flex flex-col border-b border-[var(--border-color)] bg-[var(--surface-primary)] lg:h-[calc(100dvh-108px)] lg:border-b-0 lg:border-r">
              <div className="flex items-center justify-between border-b border-[var(--border-color)] px-3 py-2.5">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  Slides ({activeDeck.slides.length})
                </span>
                <Button size="xs" variant="outline" onClick={() => void handleSlideAction('add', activeSlideIndex)}>
                  <Plus className="h-3 w-3" /> Slide
                </Button>
              </div>

              <div className="flex flex-1 gap-2 overflow-x-auto p-2.5 lg:flex-col lg:overflow-y-auto">
                {activeDeck.slides.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setActiveSlideIndex(idx);
                      setSelectedElId(null);
                    }}
                    className={cn(
                      'flex min-w-[180px] items-center gap-2.5 rounded-xl border p-1.5 text-left transition-colors lg:min-w-0 cursor-pointer',
                      idx === activeSlideIndex
                        ? 'border-[var(--editorial-highlight)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border-color)] bg-[var(--surface-secondary)]/40 hover:bg-[var(--surface-secondary)]'
                    )}
                  >
                    <div className="aspect-[4/5] w-11 shrink-0 overflow-hidden rounded-md border border-[var(--border-color)] bg-[var(--canvas-stage-bg)]">
                      <ShadowSlideCanvas
                        deck={activeDeck}
                        slide={s}
                        vaultItems={vaultItems}
                        customFontCss={customFontCss}
                        interactive={false}
                        compact
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1 text-[10px] font-semibold">
                        <span className="truncate text-[var(--text-secondary)]">
                          {idx + 1}. {s.role === 'cover' ? 'Cover' : s.role === 'cta' ? 'CTA' : 'Isi'}
                        </span>
                        {s.aiGenerated ? <Badge tone="success">AI</Badge> : null}
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-[11px] font-medium leading-snug text-[var(--text-primary)]">
                        {s.headline}
                      </p>
                      {s.video || s.titleAnimation !== 'none' ? (
                        <div className="mt-1 flex items-center gap-1">
                          {s.video ? <Badge tone="warning">VID</Badge> : null}
                          {s.titleAnimation !== 'none' ? <Badge tone="accent">ANIM</Badge> : null}
                        </div>
                      ) : null}
                    </div>
                  </button>
                ))}
              </div>

              {/* Sticky Footer Actions */}
              <div className="flex items-center justify-between gap-1 border-t border-[var(--border-color)] bg-[var(--surface-secondary)]/40 px-2.5 py-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => void handleSlideAction('duplicate', activeSlideIndex)}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <Copy className="h-3 w-3" /> Duplikat
                </button>
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => void handleSlideAction('up', activeSlideIndex)}
                    title="Pindah ke atas"
                    className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSlideAction('down', activeSlideIndex)}
                    title="Pindah ke bawah"
                    className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSlideAction('delete', activeSlideIndex)}
                    title="Hapus slide"
                    className="rounded-lg px-2 py-1 font-medium text-[var(--danger-color)] hover:bg-[var(--danger-soft)] cursor-pointer"
                  >
                    Hapus
                  </button>
                </div>
              </div>
            </aside>

            {/* Column 2: Live Shadow DOM Canvas + Full-Width Refine Bar */}
            <main
              className="flex min-h-[520px] flex-col justify-between gap-2.5 bg-[var(--canvas-stage-bg)] p-3 lg:h-[calc(100dvh-108px)]"
              style={
                showGrid
                  ? {
                      backgroundImage: 'radial-gradient(var(--canvas-dot-color) 1px, transparent 1px)',
                      backgroundSize: '20px 20px',
                    }
                  : undefined
              }
            >
              <div className="min-h-0 flex-1">
                <ShadowSlideCanvas
                  deck={activeDeck}
                  slide={activeSlide}
                  vaultItems={vaultItems}
                  customFontCss={customFontCss}
                  selectedElId={selectedElId}
                  onSelectEl={setSelectedElId}
                  onDuplicateEl={(id) => void handleDuplicateLayer(id)}
                  onDeleteEl={(id) => void handleDeleteLayer(id)}
                  onToggleLockEl={(id) => void handleToggleLockLayer(id)}
                  onReorderEl={(id, dir) => void handleReorderLayer(id, dir)}
                  onChangeSlideHtml={(nextHtml) => {
                    const nextSlides = activeDeck.slides.map((s, i) =>
                      i === activeSlideIndex ? { ...s, html: nextHtml } : s
                    );
                    void persistActiveDeck({ ...activeDeck, slides: nextSlides });
                  }}
                  loading={refining || generating}
                  loadingLabel={refining ? 'Menyesuaikan desain slide...' : 'Memproses desain slide...'}
                />
              </div>

              {/* Full-Width Bottom 1-Slide Refine Bar */}
              <div className="flex w-full items-center gap-2 rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] px-3.5 py-1.5 shadow-sm">
                <Wand2 className="h-4 w-4 shrink-0 text-[var(--editorial-highlight)]" />
                <input
                  type="text"
                  value={refineInput}
                  onChange={(e) => setRefineInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleRefineSlide();
                  }}
                  placeholder={`Minta revisi slide ini... (cth. "buat background lebih soft / ubah jadi kolase foto")`}
                  className="flex-1 bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
                />
                <Button
                  size="xs"
                  variant="primary"
                  className="rounded-full px-4"
                  disabled={refining || !refineInput.trim()}
                  onClick={() => void handleRefineSlide()}
                >
                  {refining ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
                  Terapkan
                </Button>
              </div>
            </main>

            {/* Column 3: Redesigned 4-Tab Inspector */}
            <aside className="flex flex-col border-t border-[var(--border-color)] bg-[var(--surface-primary)] lg:h-[calc(100dvh-108px)] lg:border-l lg:border-t-0">
              <div className="grid grid-cols-4 gap-1 border-b border-[var(--border-color)] p-2 text-[11px] font-medium">
                {([
                  { id: 'design', label: 'Design', icon: Palette },
                  { id: 'foto', label: `Foto (${vaultItems.length})`, icon: ImageIcon },
                  { id: 'teks', label: 'Teks', icon: Type },
                  { id: 'export', label: 'Export', icon: Download },
                ] as Array<{ id: InspectorTab; label: string; icon: typeof Palette }>).map((tab) => {
                  const Icon = tab.icon;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setInspectorTab(tab.id)}
                      className={cn(
                        'flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 transition-colors cursor-pointer',
                        inspectorTab === tab.id
                          ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)] font-semibold'
                          : 'text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]'
                      )}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span className="truncate text-[10px]">{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex-1 space-y-3.5 overflow-y-auto p-3 text-xs">
                {inspectorTab === 'design' ? (
                  <>
                    {/* Quick Action Row: + Teks, Undo, Redo, Grid */}
                    <div className="flex items-center gap-1.5">
                      <Button size="xs" variant="primary" className="flex-1 rounded-full" onClick={() => void handleAddTextLayer()}>
                        <Plus className="h-3 w-3" /> Teks
                      </Button>
                      <button
                        type="button"
                        disabled={undoStack.length === 0}
                        onClick={() => void handleUndo()}
                        title="Undo (⌘Z)"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-primary)] disabled:opacity-40 cursor-pointer"
                      >
                        <Undo2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={redoStack.length === 0}
                        onClick={() => void handleRedo()}
                        title="Redo (⇧⌘Z)"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-primary)] disabled:opacity-40 cursor-pointer"
                      >
                        <Redo2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowGrid((g) => !g)}
                        title="Toggle Grid Kanvas"
                        className={cn(
                          'inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[10.5px] font-semibold cursor-pointer',
                          showGrid
                            ? 'border-[var(--editorial-highlight)]/40 bg-[var(--accent-soft)] text-[var(--text-primary)]'
                            : 'border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-muted)]'
                        )}
                      >
                        <Grid3X3 className="h-3 w-3" />
                        <span>{showGrid ? 'On' : 'Off'}</span>
                      </button>
                    </div>

                    {/* Layers Panel */}
                    <div className="space-y-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/35 p-2.5">
                      <div className="flex items-center justify-between px-0.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                          Layers ({slideLayers.length})
                        </span>
                      </div>
                      <div className="max-h-44 space-y-1 overflow-y-auto pr-0.5">
                        {slideLayers.length === 0 ? (
                          <p className="py-2 text-center text-[10.5px] text-[var(--text-muted)]">
                            Belum ada layer editable.
                          </p>
                        ) : (
                          slideLayers.map((layer) => {
                            const selected = layer.id === selectedElId;
                            return (
                              <div
                                key={layer.id}
                                onClick={() => setSelectedElId(layer.id)}
                                className={cn(
                                  'flex items-center justify-between gap-1 rounded-lg border px-2 py-1 text-[10.5px] transition-colors cursor-pointer',
                                  selected
                                    ? 'border-[var(--editorial-highlight)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                                    : 'border-transparent bg-[var(--surface-primary)]/70 text-[var(--text-secondary)] hover:bg-[var(--surface-primary)]',
                                  layer.hidden && 'opacity-50'
                                )}
                              >
                                <div className="flex min-w-0 items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      const nextHtml = toggleSlideLayerVisibility(activeSlide.html, layer.id);
                                      const nextSlides = activeDeck.slides.map((s, i) =>
                                        i === activeSlideIndex ? { ...s, html: nextHtml } : s
                                      );
                                      void persistActiveDeck({ ...activeDeck, slides: nextSlides });
                                    }}
                                    title={layer.hidden ? 'Tampilkan layer' : 'Sembunyikan layer'}
                                    className="shrink-0 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                                  >
                                    {layer.hidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                                  </button>
                                  <span className="truncate font-medium">{layer.label}</span>
                                </div>
                                <div className="flex shrink-0 items-center gap-0.5">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handleToggleLockLayer(layer.id);
                                    }}
                                    title={layer.locked ? 'Buka kunci' : 'Kunci layer'}
                                    className="rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
                                  >
                                    {layer.locked ? <Unlock className="h-2.5 w-2.5 text-amber-500" /> : <Lock className="h-2.5 w-2.5" />}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handleReorderLayer(layer.id, 'up');
                                    }}
                                    className="rounded p-0.5 hover:bg-[var(--surface-elevated)] cursor-pointer"
                                  >
                                    <ArrowUp className="h-2.5 w-2.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handleReorderLayer(layer.id, 'down');
                                    }}
                                    className="rounded p-0.5 hover:bg-[var(--surface-elevated)] cursor-pointer"
                                  >
                                    <ArrowDown className="h-2.5 w-2.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handleDeleteLayer(layer.id);
                                    }}
                                    className="rounded p-0.5 text-[var(--danger-color)] hover:bg-[var(--danger-soft)] cursor-pointer"
                                  >
                                    <X className="h-2.5 w-2.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>

                    {/* Selected Element Inspector (Full Typography + Transform + Actions) */}
                    {selectedElProps && selectedElId ? (
                      <div className="space-y-3 rounded-xl border border-[var(--editorial-highlight)]/45 bg-[var(--accent-soft)]/45 p-2.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-semibold text-[var(--text-primary)]">
                            Elemen Terpilih ({selectedElProps.tagName})
                          </span>
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => void handleDuplicateLayer(selectedElId)}
                              title="Duplikat (⌘D)"
                              className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-primary)] hover:text-[var(--text-primary)] cursor-pointer"
                            >
                              <Copy className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleToggleLockLayer(selectedElId)}
                              title={selectedElProps.locked ? 'Buka kunci' : 'Kunci layer'}
                              className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-primary)] hover:text-[var(--text-primary)] cursor-pointer"
                            >
                              {selectedElProps.locked ? <Unlock className="h-3 w-3 text-amber-500" /> : <Lock className="h-3 w-3" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleResetLayerTransform(selectedElId)}
                              title="Reset posisi, rotasi & skala"
                              className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-primary)] hover:text-[var(--text-primary)] cursor-pointer"
                            >
                              <RotateCcw className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              disabled={selectedElProps.locked}
                              onClick={() => void handleDeleteLayer(selectedElId)}
                              title="Hapus layer (Del)"
                              className="rounded-md p-1 text-[var(--danger-color)] hover:bg-[var(--danger-soft)] disabled:opacity-40 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>

                        {!selectedElProps.isImage && !selectedElProps.isOrnament ? (
                          <>
                            {/* Direct Text Content Editor */}
                            <label className="block space-y-1 text-[10.5px]">
                              <span className="font-medium text-[var(--text-secondary)]">Isi Teks</span>
                              <textarea
                                rows={2}
                                value={selectedElProps.text}
                                onChange={(e) => void updateSelectedElement({ text: e.target.value })}
                                className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1.5 text-[11px] text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
                              />
                            </label>

                            {/* Font Family */}
                            <label className="block space-y-1 text-[10.5px]">
                              <span className="font-medium text-[var(--text-secondary)]">Font</span>
                              <select
                                value={selectedElProps.fontFamily || activeDeck.headingFontFamily}
                                onChange={(e) => void updateSelectedElement({ fontFamily: `'${e.target.value}', sans-serif` })}
                                className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1.5 text-[11px] text-[var(--text-primary)]"
                              >
                                <option value="Instrument Serif">Instrument Serif</option>
                                <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                                <option value="Quicksand">Quicksand</option>
                                <option value="Playfair Display">Playfair Display</option>
                                <option value="Montserrat">Montserrat</option>
                                <option value="Poppins">Poppins</option>
                                <option value="Inter">Inter</option>
                                {customFonts.map((f) => (
                                  <option key={f.id} value={f.family}>
                                    {f.family} (Custom)
                                  </option>
                                ))}
                              </select>
                            </label>

                            {/* Size Slider */}
                            <label className="block space-y-1 text-[10.5px]">
                              <span className="text-[var(--text-secondary)]">Ukuran Font ({selectedElProps.fontSize}px)</span>
                              <input
                                type="range"
                                min={14}
                                max={160}
                                value={selectedElProps.fontSize}
                                onChange={(e) => void updateSelectedElement({ fontSize: `${e.target.value}px` })}
                                className="w-full"
                              />
                            </label>

                            {/* Bold / Italic / Underline / Uppercase */}
                            <div className="grid grid-cols-4 gap-1">
                              <button
                                type="button"
                                title="Tebal"
                                onClick={() =>
                                  void updateSelectedElement({
                                    fontWeight: selectedElProps.fontWeight === '700' || selectedElProps.fontWeight === 'bold' ? '400' : '700',
                                  })
                                }
                                className={cn(
                                  'flex items-center justify-center rounded-lg border py-1 cursor-pointer',
                                  selectedElProps.fontWeight === '700' || selectedElProps.fontWeight === 'bold'
                                    ? 'border-[var(--editorial-highlight)] bg-[var(--surface-primary)] text-[var(--text-primary)]'
                                    : 'border-[var(--border-color)] text-[var(--text-secondary)]'
                                )}
                              >
                                <Bold className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                title="Miring"
                                onClick={() =>
                                  void updateSelectedElement({
                                    fontStyle: selectedElProps.fontStyle === 'italic' ? 'normal' : 'italic',
                                  })
                                }
                                className={cn(
                                  'flex items-center justify-center rounded-lg border py-1 cursor-pointer',
                                  selectedElProps.fontStyle === 'italic'
                                    ? 'border-[var(--editorial-highlight)] bg-[var(--surface-primary)] text-[var(--text-primary)]'
                                    : 'border-[var(--border-color)] text-[var(--text-secondary)]'
                                )}
                              >
                                <Italic className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                title="Garis bawah"
                                onClick={() =>
                                  void updateSelectedElement({
                                    textDecoration: selectedElProps.textDecoration.includes('underline') ? 'none' : 'underline',
                                  })
                                }
                                className={cn(
                                  'flex items-center justify-center rounded-lg border py-1 cursor-pointer',
                                  selectedElProps.textDecoration.includes('underline')
                                    ? 'border-[var(--editorial-highlight)] bg-[var(--surface-primary)] text-[var(--text-primary)]'
                                    : 'border-[var(--border-color)] text-[var(--text-secondary)]'
                                )}
                              >
                                <Underline className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                title="Huruf kapital"
                                onClick={() =>
                                  void updateSelectedElement({
                                    textTransform: selectedElProps.textTransform === 'uppercase' ? 'none' : 'uppercase',
                                  })
                                }
                                className={cn(
                                  'flex items-center justify-center rounded-lg border py-1 text-[10px] font-bold cursor-pointer',
                                  selectedElProps.textTransform === 'uppercase'
                                    ? 'border-[var(--editorial-highlight)] bg-[var(--surface-primary)] text-[var(--text-primary)]'
                                    : 'border-[var(--border-color)] text-[var(--text-secondary)]'
                                )}
                              >
                                TT
                              </button>
                            </div>

                            {/* Alignment: Left / Center / Right / Justify */}
                            <div className="grid grid-cols-4 gap-1">
                              {([
                                { id: 'left', icon: AlignLeft },
                                { id: 'center', icon: AlignCenter },
                                { id: 'right', icon: AlignRight },
                                { id: 'justify', icon: AlignJustify },
                              ] as const).map(({ id, icon: Icon }) => (
                                <button
                                  key={id}
                                  type="button"
                                  title={`Rata ${id}`}
                                  onClick={() => void updateSelectedElement({ textAlign: id })}
                                  className={cn(
                                    'flex items-center justify-center rounded-lg border py-1 cursor-pointer',
                                    selectedElProps.textAlign === id
                                      ? 'border-[var(--editorial-highlight)] bg-[var(--surface-primary)] text-[var(--text-primary)]'
                                      : 'border-[var(--border-color)] text-[var(--text-secondary)]'
                                  )}
                                >
                                  <Icon className="h-3 w-3" />
                                </button>
                              ))}
                            </div>

                            {/* Line Height & Letter Spacing */}
                            <div className="grid grid-cols-2 gap-2">
                              <label className="block space-y-1 text-[10px]">
                                <span className="text-[var(--text-secondary)]">Line ({selectedElProps.lineHeight.toFixed(2)})</span>
                                <input
                                  type="range"
                                  min={0.9}
                                  max={2.2}
                                  step={0.05}
                                  value={selectedElProps.lineHeight}
                                  onChange={(e) => void updateSelectedElement({ lineHeight: e.target.value })}
                                  className="w-full"
                                />
                              </label>
                              <label className="block space-y-1 text-[10px]">
                                <span className="text-[var(--text-secondary)]">Spasi ({selectedElProps.letterSpacing}px)</span>
                                <input
                                  type="range"
                                  min={-4}
                                  max={16}
                                  step={0.5}
                                  value={selectedElProps.letterSpacing}
                                  onChange={(e) => void updateSelectedElement({ letterSpacing: `${e.target.value}px` })}
                                  className="w-full"
                                />
                              </label>
                            </div>

                            {/* Text Color & Background Color */}
                            <div className="grid grid-cols-2 gap-2">
                              <label className="flex items-center justify-between gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-[10px] text-[var(--text-secondary)]">
                                <span>Teks</span>
                                <input
                                  type="color"
                                  value={selectedElProps.color || activeDeck.textColor}
                                  onChange={(e) => void updateSelectedElement({ color: e.target.value })}
                                  className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
                                />
                              </label>
                              <div className="flex items-center justify-between gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-[10px] text-[var(--text-secondary)]">
                                <span>Latar</span>
                                <div className="flex items-center gap-1">
                                  <input
                                    type="color"
                                    value={selectedElProps.backgroundColor || '#000000'}
                                    onChange={(e) => void updateSelectedElement({ backgroundColor: e.target.value })}
                                    className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
                                  />
                                  {selectedElProps.backgroundColor ? (
                                    <button
                                      type="button"
                                      onClick={() => void updateSelectedElement({ backgroundColor: '' })}
                                      title="Hapus latar"
                                      className="text-[var(--text-muted)] hover:text-[var(--danger-color)] cursor-pointer"
                                    >
                                      <X className="h-2.5 w-2.5" />
                                    </button>
                                  ) : null}
                                </div>
                              </div>
                            </div>

                            {/* Text Shadow */}
                            <div className="grid grid-cols-3 gap-1">
                              {([
                                { id: 'none', label: 'Tanpa Shadow', val: 'none' },
                                { id: 'soft', label: 'Soft', val: '0 4px 16px rgba(0,0,0,0.45)' },
                                { id: 'bold', label: 'Tegas', val: '0 6px 26px rgba(0,0,0,0.78)' },
                              ] as const).map((sh) => (
                                <button
                                  key={sh.id}
                                  type="button"
                                  onClick={() => void updateSelectedElement({ textShadow: sh.val })}
                                  className={cn(
                                    'rounded-lg border py-1 text-[9.5px] font-medium cursor-pointer',
                                    selectedElProps.textShadow === sh.val
                                      ? 'border-[var(--editorial-highlight)] bg-[var(--surface-primary)] text-[var(--text-primary)]'
                                      : 'border-[var(--border-color)] text-[var(--text-secondary)]'
                                  )}
                                >
                                  {sh.label}
                                </button>
                              ))}
                            </div>
                          </>
                        ) : selectedElProps.isOrnament ? (
                          <label className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-[11px] text-[var(--text-secondary)]">
                            <span className="font-medium">Warna Ornamen</span>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="color"
                                value={selectedElProps.color || activeDeck.accentColor}
                                onChange={(e) => void updateSelectedElement({ color: e.target.value })}
                                className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
                              />
                              <span className="font-mono text-[10px] text-[var(--text-primary)]">
                                {selectedElProps.color || activeDeck.accentColor}
                              </span>
                            </div>
                          </label>
                        ) : (
                          <label className="block space-y-1 text-[10.5px]">
                            <span>Radius ({selectedElProps.borderRadius}px)</span>
                            <input
                              type="range"
                              min={0}
                              max={64}
                              value={selectedElProps.borderRadius}
                              onChange={(e) => void updateSelectedElement({ borderRadius: `${e.target.value}px` })}
                              className="w-full"
                            />
                          </label>
                        )}

                        {/* Transform Controls: X, Y, Rotate, Scale, Opacity */}
                        <div className="space-y-2 border-t border-[var(--border-color)]/70 pt-2">
                          <div className="grid grid-cols-2 gap-2">
                            <label className="space-y-0.5 text-[10px] text-[var(--text-secondary)]">
                              <span>Posisi X (px)</span>
                              <input
                                type="number"
                                value={Math.round(selectedElProps.x)}
                                onChange={(e) => void updateSelectedElement({ x: Number(e.target.value) || 0 })}
                                className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-[11px] text-[var(--text-primary)]"
                              />
                            </label>
                            <label className="space-y-0.5 text-[10px] text-[var(--text-secondary)]">
                              <span>Posisi Y (px)</span>
                              <input
                                type="number"
                                value={Math.round(selectedElProps.y)}
                                onChange={(e) => void updateSelectedElement({ y: Number(e.target.value) || 0 })}
                                className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-[11px] text-[var(--text-primary)]"
                              />
                            </label>
                          </div>

                          <label className="block space-y-0.5 text-[10px]">
                            <span className="text-[var(--text-secondary)]">Rotasi ({Math.round(selectedElProps.rotate)}°)</span>
                            <input
                              type="range"
                              min={-180}
                              max={180}
                              value={Math.round(selectedElProps.rotate)}
                              onChange={(e) => void updateSelectedElement({ rotate: Number(e.target.value) })}
                              className="w-full"
                            />
                          </label>

                          <div className="grid grid-cols-2 gap-2">
                            <label className="block space-y-0.5 text-[10px]">
                              <span className="text-[var(--text-secondary)]">Skala ({Math.round(selectedElProps.scale * 100)}%)</span>
                              <input
                                type="range"
                                min={30}
                                max={250}
                                value={Math.round(selectedElProps.scale * 100)}
                                onChange={(e) => void updateSelectedElement({ scale: Number(e.target.value) / 100 })}
                                className="w-full"
                              />
                            </label>
                            <label className="block space-y-0.5 text-[10px]">
                              <span className="text-[var(--text-secondary)]">Opacity ({Math.round(selectedElProps.opacity * 100)}%)</span>
                              <input
                                type="range"
                                min={10}
                                max={100}
                                value={Math.round(selectedElProps.opacity * 100)}
                                onChange={(e) => void updateSelectedElement({ opacity: String(Number(e.target.value) / 100) })}
                                className="w-full"
                              />
                            </label>
                          </div>
                        </div>
                      </div>
                    ) : (
                      /* Shortcut Cheat-Sheet */
                      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/35 p-2.5 text-[10px] text-[var(--text-secondary)]">
                        <p className="mb-1.5 font-semibold text-[var(--text-primary)]">
                          Pilih layer atau klik elemen di kanvas
                        </p>
                        <div className="grid grid-cols-2 gap-1.5">
                          <div className="flex items-center gap-1">
                            <kbd className="rounded border border-[var(--border-color)] bg-[var(--surface-primary)] px-1 py-0.5 font-mono text-[9px]">⌘Z</kbd>
                            <span>Undo</span>
                          </div>
                          <div className="flex items-center gap-1">
                            <kbd className="rounded border border-[var(--border-color)] bg-[var(--surface-primary)] px-1 py-0.5 font-mono text-[9px]">⇧⌘Z</kbd>
                            <span>Redo</span>
                          </div>
                          <div className="flex items-center gap-1">
                            <kbd className="rounded border border-[var(--border-color)] bg-[var(--surface-primary)] px-1 py-0.5 font-mono text-[9px]">↑↓←→</kbd>
                            <span>Geser 4px</span>
                          </div>
                          <div className="flex items-center gap-1">
                            <kbd className="rounded border border-[var(--border-color)] bg-[var(--surface-primary)] px-1 py-0.5 font-mono text-[9px]">⇧+↑↓</kbd>
                            <span>Geser 16px</span>
                          </div>
                          <div className="flex items-center gap-1">
                            <kbd className="rounded border border-[var(--border-color)] bg-[var(--surface-primary)] px-1 py-0.5 font-mono text-[9px]">Del</kbd>
                            <span>Hapus</span>
                          </div>
                          <div className="flex items-center gap-1">
                            <kbd className="rounded border border-[var(--border-color)] bg-[var(--surface-primary)] px-1 py-0.5 font-mono text-[9px]">2× Klik</kbd>
                            <span>Edit teks</span>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* 2-Column Deck Controls */}
                    <div className="grid grid-cols-2 gap-2">
                      <label className="space-y-1 text-[10.5px] text-[var(--text-secondary)]">
                        <span className="block font-medium">Background</span>
                        <div className="flex items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1">
                          <input
                            type="color"
                            value={activeDeck.bgColor}
                            onChange={(e) => {
                              const nextDeck = { ...activeDeck, bgColor: e.target.value };
                              nextDeck.slides = nextDeck.slides.map((s) => rebuildSlideHtmlFromFields(nextDeck, s));
                              void persistActiveDeck(nextDeck);
                            }}
                            className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
                          />
                          <span className="truncate font-mono text-[10px]">{activeDeck.bgColor}</span>
                        </div>
                      </label>

                      <label className="space-y-1 text-[10.5px] text-[var(--text-secondary)]">
                        <span className="block font-medium">Aksen</span>
                        <div className="flex items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1">
                          <input
                            type="color"
                            value={activeDeck.accentColor}
                            onChange={(e) => {
                              const nextDeck = { ...activeDeck, accentColor: e.target.value };
                              nextDeck.slides = nextDeck.slides.map((s) => rebuildSlideHtmlFromFields(nextDeck, s));
                              void persistActiveDeck(nextDeck);
                            }}
                            className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
                          />
                          <span className="truncate font-mono text-[10px]">{activeDeck.accentColor}</span>
                        </div>
                      </label>

                      <label className="space-y-1 text-[10.5px] text-[var(--text-secondary)]">
                        <span className="block font-medium">Tipografi</span>
                        <select
                          value={activeDeck.headingFontFamily}
                          onChange={(e) => {
                            const fam = e.target.value;
                            const nextDeck = { ...activeDeck, headingFontFamily: fam };
                            nextDeck.slides = nextDeck.slides.map((s) => rebuildSlideHtmlFromFields(nextDeck, s));
                            void persistActiveDeck(nextDeck);
                          }}
                          className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1.5 text-[11px] text-[var(--text-primary)]"
                        >
                          <option value="Instrument Serif">Instrument Serif</option>
                          <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                          <option value="Playfair Display">Playfair Display</option>
                          <option value="Montserrat">Montserrat</option>
                          {customFonts.map((f) => (
                            <option key={f.id} value={f.family}>
                              {f.family}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="space-y-1 text-[10.5px] text-[var(--text-secondary)]">
                        <span className="block font-medium">Format</span>
                        <select
                          value={activeDeck.aspectRatio}
                          onChange={(e) =>
                            void persistActiveDeck({
                              ...activeDeck,
                              aspectRatio: e.target.value as StudioAspectRatio,
                            })
                          }
                          className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1.5 text-[11px] text-[var(--text-primary)]"
                        >
                          <option value="4:5">4:5 Portrait</option>
                          <option value="1:1">1:1 Square</option>
                        </select>
                      </label>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <label className="flex-1 space-y-1 text-[10.5px] text-[var(--text-secondary)]">
                        <span className="block font-medium">Brand Handle</span>
                        <input
                          type="text"
                          value={homeBrandHandle}
                          onChange={(e) => setHomeBrandHandle(e.target.value)}
                          placeholder="@handle"
                          className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-[11px] text-[var(--text-primary)] outline-none"
                        />
                      </label>
                      <div className="pt-4">
                        <Button size="xs" variant="outline" onClick={() => fontInputRef.current?.click()} title="Upload font .ttf/.otf/.woff2">
                          <Upload className="h-3 w-3" /> Font
                        </Button>
                      </div>
                    </div>

                    {/* Watermark / Logo Brand */}
                    <div className="space-y-2 border-t border-[var(--border-color)] pt-2.5">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[var(--text-primary)]">Watermark / Logo</span>
                        <Button size="xs" variant="outline" onClick={() => watermarkInputRef.current?.click()}>
                          Upload PNG
                        </Button>
                      </div>
                      {activeDeck.watermark?.imageDataUrl ? (
                        <div className="space-y-2 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/40 p-2.5">
                          <label className="flex items-center gap-2 text-[11px]">
                            <input
                              type="checkbox"
                              checked={activeDeck.watermark.enabled}
                              onChange={(e) =>
                                void persistActiveDeck({
                                  ...activeDeck,
                                  watermark: { ...activeDeck.watermark!, enabled: e.target.checked },
                                })
                              }
                            />
                            Tampilkan di semua slide
                          </label>
                          <select
                            value={activeDeck.watermark.position}
                            onChange={(e) =>
                              void persistActiveDeck({
                                ...activeDeck,
                                watermark: { ...activeDeck.watermark!, position: e.target.value as WatermarkPosition },
                              })
                            }
                            className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-[11px] text-[var(--text-primary)]"
                          >
                            <option value="top-left">Kiri Atas</option>
                            <option value="top-center">Tengah Atas</option>
                            <option value="top-right">Kanan Atas</option>
                            <option value="bottom-left">Kiri Bawah</option>
                            <option value="bottom-right">Kanan Bawah</option>
                          </select>
                          <label className="block text-[10px]">
                            Ukuran ({activeDeck.watermark.sizePx}px)
                            <input
                              type="range"
                              min={48}
                              max={260}
                              value={activeDeck.watermark.sizePx}
                              onChange={(e) =>
                                void persistActiveDeck({
                                  ...activeDeck,
                                  watermark: { ...activeDeck.watermark!, sizePx: Number(e.target.value) },
                                })
                              }
                              className="w-full"
                            />
                          </label>
                          <label className="block text-[10px]">
                            Opacity ({Math.round(activeDeck.watermark.opacity * 100)}%)
                            <input
                              type="range"
                              min={10}
                              max={100}
                              value={Math.round(activeDeck.watermark.opacity * 100)}
                              onChange={(e) =>
                                void persistActiveDeck({
                                  ...activeDeck,
                                  watermark: { ...activeDeck.watermark!, opacity: Number(e.target.value) / 100 },
                                })
                              }
                              className="w-full"
                            />
                          </label>
                        </div>
                      ) : null}
                    </div>

                    {/* Title Animation & Video Mode */}
                    <div className="space-y-2 border-t border-[var(--border-color)] pt-2.5">
                      <span className="block font-semibold text-[var(--text-primary)]">Animasi &amp; Video Slide</span>
                      <select
                        value={activeSlide.titleAnimation}
                        onChange={(e) => {
                          const nextSlides = activeDeck.slides.map((s, i) =>
                            i === activeSlideIndex ? { ...s, titleAnimation: e.target.value as TitleAnimationType } : s
                          );
                          void persistActiveDeck({ ...activeDeck, slides: nextSlides });
                        }}
                        className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                      >
                        <option value="none">Statis (PNG)</option>
                        <option value="typewriter">Typewriter</option>
                        <option value="highlightSweep">Highlight Sweep</option>
                        <option value="popIn">Pop In</option>
                      </select>

                      {activeSlide.video ? (
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <select
                            value={activeSlide.video.mode}
                            onChange={(e) => {
                              const nextSlides = activeDeck.slides.map((s, i) =>
                                i === activeSlideIndex && s.video
                                  ? { ...s, video: { ...s.video, mode: e.target.value as 'full' | 'floating' } }
                                  : s
                              );
                              void persistActiveDeck({ ...activeDeck, slides: nextSlides });
                            }}
                            className="flex-1 rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-[11px] text-[var(--text-primary)]"
                          >
                            <option value="full">Video Background Full</option>
                            <option value="floating">Video Floating Card</option>
                          </select>
                          <Button
                            size="xs"
                            variant="outline"
                            onClick={() => {
                              const nextSlides = activeDeck.slides.map((s, i) =>
                                i === activeSlideIndex ? { ...s, video: null } : s
                              );
                              void persistActiveDeck({ ...activeDeck, slides: nextSlides });
                            }}
                          >
                            Lepas
                          </Button>
                        </div>
                      ) : null}
                    </div>

                    {/* Regenerate All Slides */}
                    <div className="border-t border-[var(--border-color)] pt-3">
                      <Button
                        size="sm"
                        variant="outline"
                        className="w-full rounded-full"
                        disabled={generating}
                        onClick={() => void handleRegenerateAllSlides()}
                      >
                        {generating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                        Generate Ulang Semua Slide
                      </Button>
                    </div>
                  </>
                ) : inspectorTab === 'foto' ? (
                  <div className="space-y-3">
                    <select
                      value={fotoFolderFilter}
                      onChange={(e) => setFotoFolderFilter(e.target.value)}
                      className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                    >
                      <option value="ALL">Semua Folder ({vaultItems.length})</option>
                      {vaultFolders.map((f) => (
                        <option key={f.id} value={f.name}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                    <div className="grid grid-cols-2 gap-2">
                      {vaultItems
                        .filter((i) => fotoFolderFilter === 'ALL' || i.folderName === fotoFolderFilter)
                        .map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => void handleApplyVaultPhotoToSlide(item)}
                            className="group relative aspect-[4/5] overflow-hidden rounded-xl border border-[var(--border-color)] hover:border-[var(--editorial-highlight)] cursor-pointer"
                          >
                            <img src={item.aiThumbDataUrl} alt={item.name} className="h-full w-full object-cover" />
                            {item.kind === 'video' ? (
                              <span className="absolute right-1 top-1 rounded bg-black/70 px-1.5 py-0.5 text-[9px] text-white">
                                <Film className="inline h-2.5 w-2.5" /> VID
                              </span>
                            ) : null}
                          </button>
                        ))}
                    </div>
                  </div>
                ) : inspectorTab === 'teks' ? (
                  <div className="space-y-3">
                    {([
                      { key: 'tag', label: 'Badge / Tag' },
                      { key: 'headline', label: 'Headline' },
                      { key: 'subheadline', label: 'Subheadline' },
                      { key: 'body', label: 'Body Copy' },
                    ] as const).map((field) => (
                      <label key={field.key} className="block space-y-1 text-[11px]">
                        <span className="font-semibold text-[var(--text-secondary)]">{field.label}</span>
                        {field.key === 'body' ? (
                          <textarea
                            rows={4}
                            value={activeSlide[field.key]}
                            onChange={(e) => {
                              const updated = rebuildSlideHtmlFromFields(activeDeck, {
                                ...activeSlide,
                                [field.key]: e.target.value,
                              });
                              const nextSlides = activeDeck.slides.map((s, i) => (i === activeSlideIndex ? updated : s));
                              void persistActiveDeck({ ...activeDeck, slides: nextSlides });
                            }}
                            className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] p-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                          />
                        ) : (
                          <input
                            type="text"
                            value={activeSlide[field.key]}
                            onChange={(e) => {
                              const updated = rebuildSlideHtmlFromFields(activeDeck, {
                                ...activeSlide,
                                [field.key]: e.target.value,
                              });
                              const nextSlides = activeDeck.slides.map((s, i) => (i === activeSlideIndex ? updated : s));
                              void persistActiveDeck({ ...activeDeck, slides: nextSlides });
                            }}
                            className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                          />
                        )}
                      </label>
                    ))}
                    <label className="block space-y-1 border-t border-[var(--border-color)] pt-3 text-[11px]">
                      <span className="font-semibold text-[var(--text-secondary)]">Caption Deck</span>
                      <textarea
                        rows={4}
                        value={activeDeck.caption}
                        onChange={(e) => void persistActiveDeck({ ...activeDeck, caption: e.target.value })}
                        className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] p-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                      />
                    </label>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <Button
                      size="sm"
                      variant="primary"
                      className="w-full"
                      disabled={exporting}
                      onClick={() => {
                        setExporting(true);
                        void exportStudioSlideToPng(activeSlide, activeDeck, { customFontCss, vaultItems }).finally(() =>
                          setExporting(false)
                        );
                      }}
                    >
                      {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                      Export Slide #{activeSlideIndex + 1} (PNG Full-Res)
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full"
                      disabled={exporting}
                      onClick={() => {
                        setExporting(true);
                        void exportAllStudioSlidesZip(activeDeck, { customFontCss, vaultItems }).finally(() =>
                          setExporting(false)
                        );
                      }}
                    >
                      <Layers className="h-3.5 w-3.5" />
                      Export Semua Slide (ZIP PNG)
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full"
                      disabled={exporting}
                      onClick={() => {
                        setExporting(true);
                        void exportStudioSlideToVideo(activeSlide, activeDeck, { vaultItems }).finally(() =>
                          setExporting(false)
                        );
                      }}
                    >
                      <Film className="h-3.5 w-3.5" />
                      Export Slide Animasi / Video (.webm/.mp4)
                    </Button>
                  </div>
                )}
              </div>
            </aside>
          </div>
        </div>
      ) : null}
    </div>
  );
}
