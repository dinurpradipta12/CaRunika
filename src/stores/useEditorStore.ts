import { create } from 'zustand';
import { resolveCanvasDimensions } from '@/constants/dimensions';
import {
  resolveTemplateSlideLayout,
  resolveThemeSlideAppearance,
} from '@/constants/templates';
import {
  createEmptyHistory,
  pushHistorySnapshot,
  stepRedo,
  stepUndo,
  type HistoryStack,
} from '@/features/carousel-editor/history/historyManager';
import { applyLayoutToSlide, buildLayoutElements, buildPaletteFromBrand } from '@/features/templates/layoutEngine';
import { ensureGoogleFontLoaded } from '@/services/fonts/fontService';
import { findAnyTemplateById } from '@/stores/useCustomThemesStore';
import { useProjectsStore } from '@/stores/useProjectsStore';
import { useSettingsStore } from '@/stores/useSettingsStore';
import type { Brand, CarouselTemplate } from '@/types/domain';
import type {
  AdjustmentSlideElement,
  AspectRatioKey,
  BrandSnapshot,
  CarouselThemeStyle,
  DeckBrandingConfig,
  GradientColorStop,
  ImageSlideElement,
  LayoutId,
  Project,
  ShapeSlideElement,
  Slide,
  SlideElement,
  SvgSlideElement,
  TextSlideElement,
} from '@/types/project';
import { createId } from '@/utils/id';

export type NewSlideElementInput = (
  | Omit<TextSlideElement, 'id' | 'zIndex'>
  | Omit<ShapeSlideElement, 'id' | 'zIndex'>
  | Omit<ImageSlideElement, 'id' | 'zIndex'>
  | Omit<SvgSlideElement, 'id' | 'zIndex'>
  | Omit<AdjustmentSlideElement, 'id' | 'zIndex'>
) & { id?: string; zIndex?: number };

export type LeftEditorTab = 'slides' | 'elements' | 'fonts' | 'layers' | 'templates' | 'uploads' | 'brand' | 'library' | 'ai';

interface CopiedSlideStyle {
  background: string;
  backgroundGradientTo?: string;
  backgroundGradientStops?: GradientColorStop[];
  backgroundAngle?: number;
  layout: LayoutId;
}

interface EditorState {
  project: Project | null;
  activeSlideIndex: number;
  selectedSlideIds: string[];
  selectedElementIds: string[];
  clipboardElements: SlideElement[];
  clipboardSlide: Slide | null;
  copiedSlideStyle: CopiedSlideStyle | null;
  history: HistoryStack;
  zoom: number | 'fit';
  showSafeZone: boolean;
  snapToGuides: boolean;
  activeLeftTab: LeftEditorTab;
  hasUnsavedChanges: boolean;

  setProjectSession: (project: Project) => void;
  clearEditorSession: () => void;
  setActiveLeftTab: (tab: LeftEditorTab) => void;
  setZoom: (zoom: number | 'fit') => void;
  toggleSafeZone: () => void;
  toggleSnapToGuides: () => void;

  setActiveSlideIndex: (index: number) => void;
  toggleSlideSelected: (slideId: string) => void;
  clearSelectedSlides: () => void;
  setSelectedElementIds: (ids: string[]) => void;

  // Mutating actions with Undo/Redo history
  updateProjectTitle: (title: string) => void;
  updateProjectDimensions: (width: number, height: number) => void;
  switchProjectBrand: (brand: Brand | null) => void;
  updateSlideProperties: (slideIndex: number, patch: Partial<Slide>, recordHistory?: boolean) => void;
  addSlide: (afterIndex?: number) => void;
  duplicateSlide: (index: number) => void;
  deleteSlide: (index: number) => void;
  reorderSlides: (fromIndex: number, toIndex: number) => void;
  copySlide: (index: number) => void;
  pasteSlide: () => void;
  copySlideStyle: (index: number) => void;
  pasteSlideStyle: (targetIndices?: number[]) => void;

  addElement: (element: NewSlideElementInput) => SlideElement | null;
  updateElementsBatch: (updates: Array<{ id: string; patch: Partial<SlideElement> }>, recordHistory?: boolean) => void;
  updateElement: (id: string, patch: Partial<SlideElement>, recordHistory?: boolean) => void;
  deleteSelectedElements: () => void;
  duplicateSelectedElements: () => void;
  copySelectedElements: () => void;
  pasteElements: () => void;
  toggleLockElement: (id: string) => void;
  toggleHideElement: (id: string) => void;
  renameElement: (id: string, name: string) => void;
  reorderElementLayer: (id: string, direction: 'up' | 'down' | 'front' | 'back') => void;
  moveElementToIndex: (id: string, targetVisualIndex: number, targetGroupId?: string | null) => void;
  toggleClippingMask: (id: string) => void;
  groupSelectedElements: () => void;
  ungroupSelectedElements: () => void;
  renameGroup: (groupId: string, name: string) => void;
  toggleHideGroup: (groupId: string) => void;
  toggleLockGroup: (groupId: string) => void;
  alignSelectedElements: (alignment: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom') => void;
  distributeSelectedElements: (axis: 'horizontal' | 'vertical') => void;

  applyLayoutToSlides: (
    layoutId: LayoutId,
    scope: 'current' | 'selected' | 'all',
    template?: CarouselTemplate
  ) => void;
  applyBrandPaletteToSlide: (brand: BrandSnapshot) => void;
  applyTemplateStyleToDeck: (template: CarouselTemplate) => void;
  applyFontPairingToDeck: (headingFont: string, bodyFont: string) => void;
  changeDeckAspectRatio: (ratio: AspectRatioKey) => void;
  updateDeckBranding: (patch: Partial<DeckBrandingConfig>, options?: { recordHistory?: boolean }) => void;
  updateSlideCopyAndRelayout: (
    slideIndex: number,
    patch: {
      headline?: string;
      body?: string;
      supportingText?: string;
      layout?: LayoutId;
      background?: string;
      imageSrc?: string;
      removeImage?: boolean;
    }
  ) => void;

  undo: () => void;
  redo: () => void;
  flushSave: () => Promise<void>;
}

let autosaveTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleAutosave(flushFn: () => Promise<void>) {
  if (autosaveTimer) clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => {
    void flushFn();
  }, 600);
}

export const useEditorStore = create<EditorState>((set, get) => {
  const commitMutation = (
    updater: (project: Project, slide: Slide) => Project,
    options: { recordHistory?: boolean; nextSelectedElementIds?: string[]; nextSlideIndex?: number } = {}
  ) => {
    const state = get();
    if (!state.project) return;
    const currentSlide = state.project.slides[state.activeSlideIndex] || state.project.slides[0];
    if (!currentSlide) return;

    const nextHistory =
      options.recordHistory !== false
        ? pushHistorySnapshot(state.history, {
            project: state.project,
            activeSlideIndex: state.activeSlideIndex,
            selectedElementIds: state.selectedElementIds,
          })
        : state.history;

    const updatedProject = updater(structuredClone(state.project), structuredClone(currentSlide));
    updatedProject.updatedAt = new Date().toISOString();

    set({
      project: updatedProject,
      history: nextHistory,
      hasUnsavedChanges: true,
      selectedElementIds: options.nextSelectedElementIds ?? state.selectedElementIds,
      activeSlideIndex: options.nextSlideIndex ?? state.activeSlideIndex,
    });

    scheduleAutosave(() => get().flushSave());
  };

  return {
    project: null,
    activeSlideIndex: 0,
    selectedSlideIds: [],
    selectedElementIds: [],
    clipboardElements: [],
    clipboardSlide: null,
    copiedSlideStyle: null,
    history: createEmptyHistory(),
    zoom: 'fit',
    showSafeZone: false,
    snapToGuides: true,
    activeLeftTab: 'layers',
    hasUnsavedChanges: false,

    setProjectSession: (project) => {
      if (autosaveTimer) clearTimeout(autosaveTimer);
      set({
        project: structuredClone(project),
        activeSlideIndex: 0,
        selectedSlideIds: project.slides[0] ? [project.slides[0].id] : [],
        selectedElementIds: [],
        history: createEmptyHistory(),
        hasUnsavedChanges: false,
      });
    },

    clearEditorSession: () => {
      if (autosaveTimer) clearTimeout(autosaveTimer);
      set({
        project: null,
        selectedElementIds: [],
        selectedSlideIds: [],
        history: createEmptyHistory(),
      });
    },

    setActiveLeftTab: (activeLeftTab) => set({ activeLeftTab }),
    setZoom: (zoom) => set({ zoom }),
    toggleSafeZone: () => set((s) => ({ showSafeZone: !s.showSafeZone })),
    toggleSnapToGuides: () => set((s) => ({ snapToGuides: !s.snapToGuides })),

    setActiveSlideIndex: (index) => {
      const proj = get().project;
      if (!proj) return;
      const clamped = Math.max(0, Math.min(proj.slides.length - 1, index));
      set({
        activeSlideIndex: clamped,
        selectedElementIds: [],
      });
    },

    toggleSlideSelected: (slideId) =>
      set((s) => {
        const exists = s.selectedSlideIds.includes(slideId);
        return {
          selectedSlideIds: exists
            ? s.selectedSlideIds.filter((id) => id !== slideId)
            : [...s.selectedSlideIds, slideId],
        };
      }),

    clearSelectedSlides: () => set({ selectedSlideIds: [] }),

    setSelectedElementIds: (ids) => set({ selectedElementIds: ids }),

    updateProjectTitle: (title) =>
      commitMutation((proj) => ({ ...proj, title: title || 'Untitled Carousel' })),

    updateProjectDimensions: (width, height) =>
      commitMutation((proj) => ({
        ...proj,
        aspectRatio: 'custom',
        width: Math.max(320, Math.min(4096, Math.round(width))),
        height: Math.max(320, Math.min(4096, Math.round(height))),
      })),

    switchProjectBrand: (brand) =>
      commitMutation((proj) => ({
        ...proj,
        brandId: brand?.id ?? null,
        brandSnapshot: brand ? { ...brand } : null,
      })),

    updateSlideProperties: (slideIndex, patch, recordHistory = true) =>
      commitMutation(
        (proj) => {
          if (proj.slides[slideIndex]) {
            proj.slides[slideIndex] = { ...proj.slides[slideIndex], ...patch };
          }
          return proj;
        },
        { recordHistory }
      ),

    addSlide: (afterIndex) => {
      const state = get();
      if (!state.project) return;
      const insertAt =
        typeof afterIndex === 'number'
          ? Math.min(state.project.slides.length, afterIndex + 1)
          : state.project.slides.length;
      const activeTpl = findAnyTemplateById(state.project.templateId);
      const isCustomTheme = Boolean(activeTpl && (!activeTpl.isBuiltIn || activeTpl.customPaletteOverride));
      const palette = activeTpl ? activeTpl.palette : buildPaletteFromBrand(state.project.brandSnapshot);
      const themeStyle: CarouselThemeStyle =
        state.project.themeStyle || activeTpl?.themeStyle || 'monochrome-ink';
      const authorName = useSettingsStore.getState().settings.displayName || 'Creator';
      const appearance = resolveThemeSlideAppearance(themeStyle, 'editorial-content', insertAt, palette, {
        customPaletteOverride: isCustomTheme,
        gradientStops: activeTpl?.gradientStops,
      });
      const newSlide: Slide = {
        id: createId('slide'),
        type: 'content',
        headline: `Slide ${insertAt + 1} Insight`,
        body: 'Write one crisp idea here.',
        supportingText: '',
        visualDirection: 'Clean editorial layout',
        imagePrompt: '',
        layout: 'editorial-content',
        ...appearance,
        elements: [],
      };
      const withElements = applyLayoutToSlide(newSlide, 'editorial-content', {
        width: state.project.width,
        height: state.project.height,
        slideIndex: insertAt,
        totalSlides: state.project.slides.length + 1,
        palette,
        headingFont: activeTpl?.fonts.heading || state.project.brandSnapshot?.headingFont || 'Montserrat',
        bodyFont: activeTpl?.fonts.body || state.project.brandSnapshot?.bodyFont || 'Plus Jakarta Sans',
        themeStyle,
        customPaletteOverride: isCustomTheme,
        customVisualStyle: activeTpl?.visualStyle,
        brandName: state.project.brandSnapshot?.name,
        authorName,
        projectTitle: state.project.title,
        deckBranding: state.project.deckBranding,
      });

      commitMutation(
        (proj) => {
          proj.slides.splice(insertAt, 0, withElements);
          return proj;
        },
        { nextSlideIndex: insertAt, nextSelectedElementIds: [] }
      );
    },

    duplicateSlide: (index) => {
      const state = get();
      if (!state.project || !state.project.slides[index]) return;
      const copy = structuredClone(state.project.slides[index]);
      copy.id = createId('slide');
      copy.elements = copy.elements.map((el) => ({ ...el, id: createId('el') }));

      commitMutation(
        (proj) => {
          proj.slides.splice(index + 1, 0, copy);
          return proj;
        },
        { nextSlideIndex: index + 1, nextSelectedElementIds: [] }
      );
    },

    deleteSlide: (index) => {
      const state = get();
      if (!state.project || state.project.slides.length <= 1) return;
      const nextIndex = Math.max(0, Math.min(state.project.slides.length - 2, index));
      commitMutation(
        (proj) => {
          proj.slides.splice(index, 1);
          return proj;
        },
        { nextSlideIndex: nextIndex, nextSelectedElementIds: [] }
      );
    },

    reorderSlides: (fromIndex, toIndex) => {
      const state = get();
      if (!state.project) return;
      if (
        fromIndex === toIndex ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= state.project.slides.length ||
        toIndex >= state.project.slides.length
      ) {
        return;
      }

      commitMutation(
        (proj) => {
          const [moved] = proj.slides.splice(fromIndex, 1);
          proj.slides.splice(toIndex, 0, moved);
          return proj;
        },
        { nextSlideIndex: toIndex }
      );
    },

    copySlide: (index) => {
      const slide = get().project?.slides[index];
      if (slide) set({ clipboardSlide: structuredClone(slide) });
    },

    pasteSlide: () => {
      const state = get();
      if (!state.project || !state.clipboardSlide) return;
      const copy = structuredClone(state.clipboardSlide);
      copy.id = createId('slide');
      copy.elements = copy.elements.map((el) => ({ ...el, id: createId('el') }));
      const insertAt = state.activeSlideIndex + 1;
      commitMutation(
        (proj) => {
          proj.slides.splice(insertAt, 0, copy);
          return proj;
        },
        { nextSlideIndex: insertAt, nextSelectedElementIds: [] }
      );
    },

    copySlideStyle: (index) => {
      const slide = get().project?.slides[index];
      if (!slide) return;
      set({
        copiedSlideStyle: {
          background: slide.background,
          backgroundGradientTo: slide.backgroundGradientTo,
          backgroundGradientStops: slide.backgroundGradientStops,
          backgroundAngle: slide.backgroundAngle,
          layout: slide.layout,
        },
      });
    },

    pasteSlideStyle: (targetIndices) => {
      const state = get();
      if (!state.project || !state.copiedSlideStyle) return;
      const style = state.copiedSlideStyle;
      const indices = targetIndices && targetIndices.length > 0 ? targetIndices : [state.activeSlideIndex];

      commitMutation((proj) => {
        for (const idx of indices) {
          if (proj.slides[idx]) {
            proj.slides[idx] = {
              ...proj.slides[idx],
              background: style.background,
              backgroundGradientTo: style.backgroundGradientTo,
              backgroundGradientStops: style.backgroundGradientStops,
              backgroundAngle: style.backgroundAngle,
            };
          }
        }
        return proj;
      });
    },

    addElement: (elementInput) => {
      const state = get();
      if (!state.project) return null;
      const slide = state.project.slides[state.activeSlideIndex];
      if (!slide) return null;
      const maxZ = slide.elements.reduce((m, e) => Math.max(m, e.zIndex), 0);
      const created = {
        ...elementInput,
        id: elementInput.id || createId('el'),
        zIndex: elementInput.zIndex ?? maxZ + 1,
      } as SlideElement;

      commitMutation(
        (proj) => {
          proj.slides[state.activeSlideIndex].elements.push(created);
          return proj;
        },
        { nextSelectedElementIds: [created.id] }
      );
      return created;
    },

    updateElementsBatch: (updates, recordHistory = true) =>
      commitMutation(
        (proj) => {
          const slide = proj.slides[get().activeSlideIndex];
          if (!slide) return proj;
          const map = new Map(updates.map((u) => [u.id, u.patch]));
          slide.elements = slide.elements.map((el) => {
            const patch = map.get(el.id);
            if (!patch) return el;
            const merged = { ...el, ...patch } as SlideElement;
            if (el.role === 'headline' && 'text' in patch && typeof patch.text === 'string') {
              slide.headline = patch.text;
            }
            if (el.role === 'body' && 'text' in patch && typeof patch.text === 'string') {
              slide.body = patch.text;
            }
            return merged;
          });
          return proj;
        },
        { recordHistory }
      ),

    updateElement: (id, patch, recordHistory = true) => {
      get().updateElementsBatch([{ id, patch }], recordHistory);
    },

    deleteSelectedElements: () => {
      const state = get();
      if (!state.project || state.selectedElementIds.length === 0) return;
      const removeSet = new Set(state.selectedElementIds);
      commitMutation(
        (proj) => {
          const slide = proj.slides[state.activeSlideIndex];
          slide.elements = slide.elements.filter((el) => !removeSet.has(el.id) || el.locked);
          return proj;
        },
        { nextSelectedElementIds: [] }
      );
    },

    duplicateSelectedElements: () => {
      const state = get();
      if (!state.project || state.selectedElementIds.length === 0) return;
      const slide = state.project.slides[state.activeSlideIndex];
      const maxZ = slide.elements.reduce((m, e) => Math.max(m, e.zIndex), 0);
      const targets = slide.elements.filter((el) => state.selectedElementIds.includes(el.id));
      if (targets.length === 0) return;
      const copies = targets.map((el, i) => ({
        ...structuredClone(el),
        id: createId('el'),
        name: `${el.name} (Copy)`,
        x: el.x + 28,
        y: el.y + 28,
        zIndex: maxZ + i + 1,
        locked: false,
      }));
      commitMutation(
        (proj) => {
          proj.slides[state.activeSlideIndex].elements.push(...copies);
          return proj;
        },
        { nextSelectedElementIds: copies.map((c) => c.id) }
      );
    },

    copySelectedElements: () => {
      const state = get();
      const slide = state.project?.slides[state.activeSlideIndex];
      if (!slide || state.selectedElementIds.length === 0) return;
      const selected = slide.elements.filter((el) => state.selectedElementIds.includes(el.id));
      set({ clipboardElements: structuredClone(selected) });
    },

    pasteElements: () => {
      const state = get();
      if (!state.project || state.clipboardElements.length === 0) return;
      const slide = state.project.slides[state.activeSlideIndex];
      const maxZ = slide.elements.reduce((m, e) => Math.max(m, e.zIndex), 0);
      const clones = state.clipboardElements.map((el, idx) => ({
        ...structuredClone(el),
        id: createId('el'),
        x: el.x + 24,
        y: el.y + 24,
        zIndex: maxZ + idx + 1,
      }));
      commitMutation(
        (proj) => {
          proj.slides[state.activeSlideIndex].elements.push(...clones);
          return proj;
        },
        { nextSelectedElementIds: clones.map((c) => c.id) }
      );
    },

    toggleLockElement: (id) =>
      commitMutation((proj) => {
        const slide = proj.slides[get().activeSlideIndex];
        slide.elements = slide.elements.map((el) =>
          el.id === id ? { ...el, locked: !el.locked } : el
        );
        return proj;
      }),

    toggleHideElement: (id) =>
      commitMutation((proj) => {
        const slide = proj.slides[get().activeSlideIndex];
        slide.elements = slide.elements.map((el) =>
          el.id === id ? { ...el, hidden: !el.hidden } : el
        );
        return proj;
      }),

    renameElement: (id, name) =>
      commitMutation((proj) => {
        const slide = proj.slides[get().activeSlideIndex];
        slide.elements = slide.elements.map((el) =>
          el.id === id ? { ...el, name: name.trim() || el.name } : el
        );
        return proj;
      }),

    reorderElementLayer: (id, direction) =>
      commitMutation((proj) => {
        const slide = proj.slides[get().activeSlideIndex];
        const sorted = [...slide.elements].sort((a, b) => a.zIndex - b.zIndex);
        const idx = sorted.findIndex((el) => el.id === id);
        if (idx === -1) return proj;

        if (direction === 'up' && idx < sorted.length - 1) {
          [sorted[idx], sorted[idx + 1]] = [sorted[idx + 1], sorted[idx]];
        } else if (direction === 'down' && idx > 0) {
          [sorted[idx], sorted[idx - 1]] = [sorted[idx - 1], sorted[idx]];
        } else if (direction === 'front') {
          const [item] = sorted.splice(idx, 1);
          sorted.push(item);
        } else if (direction === 'back') {
          const [item] = sorted.splice(idx, 1);
          sorted.unshift(item);
        }
        slide.elements = sorted.map((el, i) => ({ ...el, zIndex: i + 1 }));
        return proj;
      }),

    groupSelectedElements: () => {
      const state = get();
      if (state.selectedElementIds.length < 2) return;
      const groupId = createId('grp');
      commitMutation((proj) => {
        const slide = proj.slides[state.activeSlideIndex];
        const existingGroupCount = new Set(slide.elements.map((e) => e.groupId).filter(Boolean)).size;
        const groupName = `Group ${existingGroupCount + 1}`;
        slide.elements = slide.elements.map((el) =>
          state.selectedElementIds.includes(el.id) ? { ...el, groupId, groupName } : el
        );
        return proj;
      });
    },

    ungroupSelectedElements: () => {
      const state = get();
      if (state.selectedElementIds.length === 0) return;
      commitMutation((proj) => {
        const slide = proj.slides[state.activeSlideIndex];
        const groupIds = new Set(
          slide.elements
            .filter((el) => state.selectedElementIds.includes(el.id) && el.groupId)
            .map((el) => el.groupId as string)
        );
        slide.elements = slide.elements.map((el) =>
          el.groupId && groupIds.has(el.groupId)
            ? { ...el, groupId: undefined, groupName: undefined }
            : el
        );
        return proj;
      });
    },

    moveElementToIndex: (id, targetVisualIndex, targetGroupId) => {
      commitMutation((proj) => {
        const slide = proj.slides[get().activeSlideIndex];
        if (!slide) return proj;
        // Visual list is sorted top-to-bottom (highest zIndex first)
        const visual = [...slide.elements].sort((a, b) => b.zIndex - a.zIndex);
        const fromIdx = visual.findIndex((el) => el.id === id);
        if (fromIdx === -1) return proj;

        const [moved] = visual.splice(fromIdx, 1);
        if (targetGroupId !== undefined) {
          if (targetGroupId === null) {
            moved.groupId = undefined;
            moved.groupName = undefined;
          } else {
            const sibling = visual.find((el) => el.groupId === targetGroupId);
            moved.groupId = targetGroupId;
            moved.groupName = sibling?.groupName || 'Group';
          }
        }
        const clampedIdx = Math.max(0, Math.min(visual.length, targetVisualIndex));
        visual.splice(clampedIdx, 0, moved);

        const total = visual.length;
        slide.elements = visual.map((el, i) => ({ ...el, zIndex: total - i }));
        return proj;
      });
    },

    toggleClippingMask: (id) => {
      commitMutation((proj) => {
        const slide = proj.slides[get().activeSlideIndex];
        if (!slide) return proj;
        const target = slide.elements.find((el) => el.id === id);
        if (!target) return proj;

        if (target.clipToElementId) {
          slide.elements = slide.elements.map((el) =>
            el.id === id ? { ...el, clipToElementId: undefined } : el
          );
          return proj;
        }

        const sortedAsc = [...slide.elements].sort((a, b) => a.zIndex - b.zIndex);
        const idx = sortedAsc.findIndex((el) => el.id === id);
        if (idx <= 0) return proj;
        // Find nearest non-clipped layer directly below (or the base mask if stacked)
        let baseEl = sortedAsc[idx - 1];
        if (baseEl.clipToElementId) {
          const root = sortedAsc.find((e) => e.id === baseEl.clipToElementId);
          if (root) baseEl = root;
        }
        slide.elements = slide.elements.map((el) =>
          el.id === id ? { ...el, clipToElementId: baseEl.id } : el
        );
        return proj;
      });
    },

    renameGroup: (groupId, name) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      commitMutation((proj) => {
        const slide = proj.slides[get().activeSlideIndex];
        if (!slide) return proj;
        slide.elements = slide.elements.map((el) =>
          el.groupId === groupId ? { ...el, groupName: trimmed } : el
        );
        return proj;
      });
    },

    toggleHideGroup: (groupId) => {
      commitMutation((proj) => {
        const slide = proj.slides[get().activeSlideIndex];
        if (!slide) return proj;
        const groupEls = slide.elements.filter((el) => el.groupId === groupId);
        const shouldHide = groupEls.some((el) => !el.hidden);
        slide.elements = slide.elements.map((el) =>
          el.groupId === groupId ? { ...el, hidden: shouldHide } : el
        );
        return proj;
      });
    },

    toggleLockGroup: (groupId) => {
      commitMutation((proj) => {
        const slide = proj.slides[get().activeSlideIndex];
        if (!slide) return proj;
        const groupEls = slide.elements.filter((el) => el.groupId === groupId);
        const shouldLock = groupEls.some((el) => !el.locked);
        slide.elements = slide.elements.map((el) =>
          el.groupId === groupId ? { ...el, locked: shouldLock } : el
        );
        return proj;
      });
    },

    alignSelectedElements: (alignment) => {
      const state = get();
      if (!state.project || state.selectedElementIds.length === 0) return;
      const { width, height } = state.project;
      commitMutation((proj) => {
        const slide = proj.slides[state.activeSlideIndex];
        slide.elements = slide.elements.map((el) => {
          if (!state.selectedElementIds.includes(el.id) || el.locked) return el;
          switch (alignment) {
            case 'left':
              return { ...el, x: 84 };
            case 'center':
              return { ...el, x: Math.round((width - el.width) / 2) };
            case 'right':
              return { ...el, x: Math.round(width - 84 - el.width) };
            case 'top':
              return { ...el, y: 84 };
            case 'middle':
              return { ...el, y: Math.round((height - el.height) / 2) };
            case 'bottom':
              return { ...el, y: Math.round(height - 84 - el.height) };
          }
        });
        return proj;
      });
    },

    distributeSelectedElements: (axis) => {
      const state = get();
      if (!state.project || state.selectedElementIds.length < 3) return;
      commitMutation((proj) => {
        const slide = proj.slides[state.activeSlideIndex];
        const selected = slide.elements
          .filter((el) => state.selectedElementIds.includes(el.id))
          .sort((a, b) => (axis === 'horizontal' ? a.x - b.x : a.y - b.y));

        if (selected.length < 3) return proj;
        const first = selected[0];
        const last = selected[selected.length - 1];
        const startPos = axis === 'horizontal' ? first.x : first.y;
        const endPos = axis === 'horizontal' ? last.x : last.y;
        const step = (endPos - startPos) / (selected.length - 1);

        const posMap = new Map<string, number>();
        selected.forEach((el, idx) => {
          posMap.set(el.id, Math.round(startPos + step * idx));
        });

        slide.elements = slide.elements.map((el) => {
          const val = posMap.get(el.id);
          if (typeof val !== 'number' || el.locked) return el;
          return axis === 'horizontal' ? { ...el, x: val } : { ...el, y: val };
        });
        return proj;
      });
    },

    applyLayoutToSlides: (layoutId, scope, template) => {
      const state = get();
      if (!state.project) return;
      const activeTemplate =
        template || findAnyTemplateById(state.project.templateId);
      const isCustomTheme = Boolean(
        activeTemplate && (!activeTemplate.isBuiltIn || activeTemplate.customPaletteOverride)
      );
      const palette = activeTemplate
        ? activeTemplate.palette
        : buildPaletteFromBrand(state.project.brandSnapshot);
      const themeStyle: CarouselThemeStyle =
        template?.themeStyle ||
        state.project.themeStyle ||
        activeTemplate?.themeStyle ||
        'monochrome-ink';
      const authorName = useSettingsStore.getState().settings.displayName || 'Creator';
      const headingFont =
        template?.fonts.heading ||
        activeTemplate?.fonts.heading ||
        state.project.brandSnapshot?.headingFont ||
        'Montserrat';
      const bodyFont =
        template?.fonts.body ||
        activeTemplate?.fonts.body ||
        state.project.brandSnapshot?.bodyFont ||
        'Plus Jakarta Sans';

      if (template) {
        void ensureGoogleFontLoaded(headingFont);
        void ensureGoogleFontLoaded(bodyFont);
      }

      commitMutation((proj) => {
        if (template) {
          proj.templateId = template.id;
          proj.themeStyle = template.themeStyle;
        }
        proj.slides = proj.slides.map((slide, idx) => {
          const shouldApply =
            scope === 'all' ||
            (scope === 'current' && idx === state.activeSlideIndex) ||
            (scope === 'selected' && state.selectedSlideIds.includes(slide.id));

          if (!shouldApply) return slide;
          const nextSlideInput = template
            ? {
                ...slide,
                ...resolveThemeSlideAppearance(themeStyle, layoutId, idx, palette, {
                  customPaletteOverride: isCustomTheme,
                  gradientStops: template.gradientStops,
                }),
              }
            : slide;
          return applyLayoutToSlide(nextSlideInput, layoutId, {
            width: proj.width,
            height: proj.height,
            slideIndex: idx,
            totalSlides: proj.slides.length,
            palette,
            headingFont,
            bodyFont,
            themeStyle,
            customPaletteOverride: isCustomTheme,
            customVisualStyle: (template || activeTemplate)?.visualStyle,
            brandName: proj.brandSnapshot?.name,
            authorName,
            projectTitle: proj.title,
            deckBranding: proj.deckBranding,
          });
        });
        return proj;
      });
    },

    applyBrandPaletteToSlide: (brand) => {
      const state = get();
      if (!state.project) return;
      commitMutation((proj) => {
        proj.brandId = brand.id;
        proj.brandSnapshot = { ...brand };
        const slide = proj.slides[state.activeSlideIndex];
        slide.background = brand.secondaryColor || slide.background;
        slide.elements = slide.elements.map((el) => {
          if (el.type === 'heading') {
            return { ...(el as TextSlideElement), fontFamily: brand.headingFont, color: brand.primaryColor };
          }
          if (el.type === 'text' || el.type === 'paragraph') {
            return { ...(el as TextSlideElement), fontFamily: brand.bodyFont, color: brand.primaryColor };
          }
          if (el.role === 'decor' && (el.type === 'rect' || el.type === 'circle' || el.type === 'divider')) {
            return { ...el, fill: brand.accentColor };
          }
          return el;
        });
        return proj;
      });
    },

    applyTemplateStyleToDeck: (template) => {
      const state = get();
      if (!state.project) return;
      const authorName = useSettingsStore.getState().settings.displayName || 'Creator';
      const isCustomTheme = !template.isBuiltIn || Boolean(template.customPaletteOverride);
      void ensureGoogleFontLoaded(template.fonts.heading);
      void ensureGoogleFontLoaded(template.fonts.body);
      commitMutation((proj) => {
        proj.templateId = template.id;
        proj.themeStyle = template.themeStyle;
        proj.slides = proj.slides.map((slide, idx) => {
          const hasMedia = slide.elements.some(
            (el) => el.type === 'image' && el.role === 'media'
          );
          const nextLayout = resolveTemplateSlideLayout(template, idx, proj.slides.length, {
            currentLayout: slide.layout,
            hasMedia,
          });
          const appearance = resolveThemeSlideAppearance(
            template.themeStyle,
            nextLayout,
            idx,
            template.palette,
            {
              customPaletteOverride: isCustomTheme,
              gradientStops: template.gradientStops,
            }
          );
          const nextSlide: Slide = { ...slide, layout: nextLayout, ...appearance };
          nextSlide.elements = buildLayoutElements(nextSlide, {
            width: proj.width,
            height: proj.height,
            slideIndex: idx,
            totalSlides: proj.slides.length,
            palette: template.palette,
            headingFont: template.fonts.heading,
            bodyFont: template.fonts.body,
            themeStyle: template.themeStyle,
            customPaletteOverride: isCustomTheme,
            customVisualStyle: template.visualStyle,
            brandName: proj.brandSnapshot?.name,
            authorName,
            projectTitle: proj.title,
            deckBranding: proj.deckBranding,
          });
          return nextSlide;
        });
        return proj;
      });
    },

    updateDeckBranding: (patch, options = {}) => {
      const state = get();
      if (!state.project) return;
      const settings = useSettingsStore.getState().settings;
      commitMutation(
        (proj) => {
          const nextBranding: DeckBrandingConfig = {
            ...(proj.deckBranding || {}),
            ...patch,
          };
          if ('logoDataUrl' in patch && !patch.logoDataUrl) {
            delete nextBranding.logoDataUrl;
            delete nextBranding.logoWidth;
            delete nextBranding.logoHeight;
          }
          proj.deckBranding = nextBranding;

          const activeTemplate = findAnyTemplateById(proj.templateId);
          const isCustomTheme = Boolean(
            activeTemplate && (!activeTemplate.isBuiltIn || activeTemplate.customPaletteOverride)
          );
          const palette = activeTemplate
            ? activeTemplate.palette
            : buildPaletteFromBrand(proj.brandSnapshot);
          const themeStyle: CarouselThemeStyle =
            proj.themeStyle || activeTemplate?.themeStyle || 'monochrome-ink';
          const defaults = settings.typography;
          const sampleHead = proj.slides[0]?.elements.find(
            (e): e is TextSlideElement => e.role === 'headline'
          );
          const sampleBody = proj.slides[0]?.elements.find(
            (e): e is TextSlideElement => e.role === 'body'
          );
          const headingFont =
            sampleHead?.fontFamily ||
            activeTemplate?.fonts.heading ||
            defaults.defaultHeadingFont ||
            'Montserrat';
          const bodyFont =
            sampleBody?.fontFamily ||
            activeTemplate?.fonts.body ||
            defaults.defaultBodyFont ||
            'Plus Jakarta Sans';

          proj.slides = proj.slides.map((slide, idx) => {
            const nextSlide: Slide = { ...slide };
            nextSlide.elements = buildLayoutElements(nextSlide, {
              width: proj.width,
              height: proj.height,
              slideIndex: idx,
              totalSlides: proj.slides.length,
              palette,
              headingFont,
              bodyFont,
              themeStyle,
              customPaletteOverride: isCustomTheme,
              customVisualStyle: activeTemplate?.visualStyle,
              brandName: proj.brandSnapshot?.name,
              authorName: settings.displayName || 'Creator',
              projectTitle: proj.title,
              deckBranding: nextBranding,
            });
            return nextSlide;
          });
          return proj;
        },
        { recordHistory: options.recordHistory }
      );
    },

    applyFontPairingToDeck: (headingFont, bodyFont) => {
      const state = get();
      if (!state.project) return;
      const authorName = useSettingsStore.getState().settings.displayName || 'Creator';
      commitMutation((proj) => {
        const activeTemplate = findAnyTemplateById(proj.templateId);
        const isCustomTheme = Boolean(
          activeTemplate && (!activeTemplate.isBuiltIn || activeTemplate.customPaletteOverride)
        );
        const palette = activeTemplate
          ? activeTemplate.palette
          : buildPaletteFromBrand(proj.brandSnapshot);
        const themeStyle: CarouselThemeStyle =
          proj.themeStyle || activeTemplate?.themeStyle || 'monochrome-ink';

        proj.slides = proj.slides.map((slide, idx) => {
          const nextSlide: Slide = { ...slide };
          nextSlide.elements = buildLayoutElements(nextSlide, {
            width: proj.width,
            height: proj.height,
            slideIndex: idx,
            totalSlides: proj.slides.length,
            palette,
            headingFont,
            bodyFont,
            themeStyle,
            customPaletteOverride: isCustomTheme,
            customVisualStyle: activeTemplate?.visualStyle,
            brandName: proj.brandSnapshot?.name,
            authorName,
            projectTitle: proj.title,
            deckBranding: proj.deckBranding,
          });
          return nextSlide;
        });
        return proj;
      });
    },

    changeDeckAspectRatio: (ratio) => {
      const state = get();
      if (!state.project) return;
      const dims = resolveCanvasDimensions(ratio);
      const settings = useSettingsStore.getState().settings;
      commitMutation((proj) => {
        const activeTemplate = findAnyTemplateById(proj.templateId);
        const isCustomTheme = Boolean(
          activeTemplate && (!activeTemplate.isBuiltIn || activeTemplate.customPaletteOverride)
        );
        const palette = activeTemplate
          ? activeTemplate.palette
          : buildPaletteFromBrand(proj.brandSnapshot);
        const themeStyle: CarouselThemeStyle =
          proj.themeStyle || activeTemplate?.themeStyle || 'monochrome-ink';
        const defaults = settings.typography;
        const sampleHead = proj.slides[0]?.elements.find(
          (e): e is TextSlideElement => e.role === 'headline'
        );
        const sampleBody = proj.slides[0]?.elements.find(
          (e): e is TextSlideElement => e.role === 'body'
        );
        const headingFont =
          sampleHead?.fontFamily ||
          activeTemplate?.fonts.heading ||
          defaults.defaultHeadingFont ||
          'Montserrat';
        const bodyFont =
          sampleBody?.fontFamily ||
          activeTemplate?.fonts.body ||
          defaults.defaultBodyFont ||
          'Plus Jakarta Sans';

        proj.aspectRatio = ratio;
        proj.width = dims.width;
        proj.height = dims.height;
        proj.slides = proj.slides.map((slide, idx) => {
          const nextSlide: Slide = { ...slide };
          nextSlide.elements = buildLayoutElements(nextSlide, {
            width: dims.width,
            height: dims.height,
            slideIndex: idx,
            totalSlides: proj.slides.length,
            palette,
            headingFont,
            bodyFont,
            themeStyle,
            customPaletteOverride: isCustomTheme,
            customVisualStyle: activeTemplate?.visualStyle,
            brandName: proj.brandSnapshot?.name,
            authorName: settings.displayName || 'Creator',
            projectTitle: proj.title,
            deckBranding: proj.deckBranding,
          });
          return nextSlide;
        });
        return proj;
      });
    },

    updateSlideCopyAndRelayout: (slideIndex, patch) => {
      const state = get();
      if (!state.project || !state.project.slides[slideIndex]) return;
      const settings = useSettingsStore.getState().settings;
      commitMutation((proj) => {
        const target = proj.slides[slideIndex];
        const activeTemplate = findAnyTemplateById(proj.templateId);
        const isCustomTheme = Boolean(
          activeTemplate && (!activeTemplate.isBuiltIn || activeTemplate.customPaletteOverride)
        );
        const palette = activeTemplate
          ? activeTemplate.palette
          : buildPaletteFromBrand(proj.brandSnapshot);
        const themeStyle: CarouselThemeStyle =
          proj.themeStyle || activeTemplate?.themeStyle || 'monochrome-ink';
        const defaults = settings.typography;
        const targetHead = target.elements.find((e): e is TextSlideElement => e.role === 'headline');
        const targetBody = target.elements.find((e): e is TextSlideElement => e.role === 'body');
        const headingFont =
          targetHead?.fontFamily ||
          activeTemplate?.fonts.heading ||
          defaults.defaultHeadingFont ||
          'Montserrat';
        const bodyFont =
          targetBody?.fontFamily ||
          activeTemplate?.fonts.body ||
          defaults.defaultBodyFont ||
          'Plus Jakarta Sans';

        let updatedElements = target.elements;
        if (patch.removeImage) {
          updatedElements = target.elements.filter(
            (el) => !(el.type === 'image' && el.role === 'media')
          );
        } else if (patch.imageSrc) {
          const hasMediaImg = target.elements.some(
            (el) => el.type === 'image' && el.role === 'media'
          );
          if (hasMediaImg) {
            updatedElements = target.elements.map((el) =>
              el.type === 'image' && el.role === 'media'
                ? { ...(el as ImageSlideElement), src: patch.imageSrc! }
                : el
            );
          } else {
            updatedElements = [
              ...target.elements,
              {
                id: createId('el'),
                type: 'image',
                name: 'Featured Visual',
                role: 'media',
                src: patch.imageSrc,
                x: 84,
                y: 84,
                width: proj.width - 168,
                height: Math.round(proj.height * 0.4),
                rotation: 0,
                opacity: 1,
                zIndex: 6,
                locked: false,
                hidden: false,
                fit: 'cover',
                borderRadius: 16,
              },
            ];
          }
        }

        const resolvedLayout =
          patch.layout ??
          (patch.imageSrc && target.layout !== 'image-text' && target.layout !== 'full-image'
            ? 'image-text'
            : target.layout);
        const manualBgReset = patch.background
          ? { backgroundGradientTo: undefined, backgroundGradientStops: undefined }
          : {};

        const nextSlide: Slide = {
          ...target,
          ...manualBgReset,
          headline: patch.headline ?? target.headline,
          body: patch.body ?? target.body,
          supportingText: patch.supportingText ?? target.supportingText,
          layout: resolvedLayout,
          background: patch.background ?? target.background,
          elements: updatedElements,
        };

        nextSlide.elements = buildLayoutElements(nextSlide, {
          width: proj.width,
          height: proj.height,
          slideIndex,
          totalSlides: proj.slides.length,
          palette,
          headingFont,
          bodyFont,
          themeStyle,
          customPaletteOverride: isCustomTheme,
          customVisualStyle: activeTemplate?.visualStyle,
          brandName: proj.brandSnapshot?.name,
          authorName: settings.displayName || 'Creator',
          projectTitle: proj.title,
          deckBranding: proj.deckBranding,
        });

        proj.slides[slideIndex] = nextSlide;
        return proj;
      });
    },

    undo: () => {
      const state = get();
      if (!state.project) return;
      const { stack, restored } = stepUndo(state.history, {
        project: state.project,
        activeSlideIndex: state.activeSlideIndex,
        selectedElementIds: state.selectedElementIds,
      });
      if (!restored) return;
      set({
        project: restored.project,
        activeSlideIndex: Math.min(restored.activeSlideIndex, restored.project.slides.length - 1),
        selectedElementIds: restored.selectedElementIds,
        history: stack,
        hasUnsavedChanges: true,
      });
      scheduleAutosave(() => get().flushSave());
    },

    redo: () => {
      const state = get();
      if (!state.project) return;
      const { stack, restored } = stepRedo(state.history, {
        project: state.project,
        activeSlideIndex: state.activeSlideIndex,
        selectedElementIds: state.selectedElementIds,
      });
      if (!restored) return;
      set({
        project: restored.project,
        activeSlideIndex: Math.min(restored.activeSlideIndex, restored.project.slides.length - 1),
        selectedElementIds: restored.selectedElementIds,
        history: stack,
        hasUnsavedChanges: true,
      });
      scheduleAutosave(() => get().flushSave());
    },

    flushSave: async () => {
      if (autosaveTimer) {
        clearTimeout(autosaveTimer);
        autosaveTimer = null;
      }
      const proj = get().project;
      if (!proj) return;
      const saved = await useProjectsStore.getState().saveProject(proj);
      if (get().project === proj) {
        set({ project: saved, hasUnsavedChanges: false });
      } else if (get().project && get().hasUnsavedChanges) {
        scheduleAutosave(() => get().flushSave());
      }
    },
  };
});
