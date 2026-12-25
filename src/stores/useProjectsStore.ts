import { create } from 'zustand';
import { resolveCanvasDimensions } from '@/constants/dimensions';
import { projectMutationQueue } from '@/lib/infra';
import { applyTemplateToCanonicalSlides, resolveThemeSlideAppearance } from '@/constants/templates';
import { buildLayoutElements, buildPaletteFromBrand, buildSlidesFromCanonical } from '@/features/templates/layoutEngine';
import { ensureGoogleFontLoaded } from '@/services/fonts/fontService';
import { db } from '@/services/storage/db';
import { localPrefs } from '@/services/storage/localPrefs';
import { getCurrentPermanentUser, isSupabaseConfigured } from '@/services/supabase/client';
import {
  deleteProjectFromCloud,
  deleteProjectsFromCloud,
  pullProjectsFromCloud,
  syncProjectToCloud,
} from '@/services/sync/syncEngine';
import { useSettingsStore } from '@/stores/useSettingsStore';
import type { CanonicalCarouselPayload } from '@/types/ai';
import type { Brand, CarouselTemplate } from '@/types/domain';
import type { PipelineStage } from '@/types/pipeline';
import type {
  AspectRatioKey,
  CarouselThemeStyle,
  DeckBrandingConfig,
  Project,
  ProjectStatus,
  ProjectVersion,
  Slide,
} from '@/types/project';
import { createId } from '@/utils/id';
import { generateProjectThumbnail } from '@/utils/thumbnail';

export type SaveIndicatorStatus = 'idle' | 'saving' | 'saved-local' | 'syncing' | 'synced' | 'sync-failed';

interface ProjectsState {
  projects: Project[];
  loading: boolean;
  saveStatus: SaveIndicatorStatus;
  lastSavedAt: string | null;
  loadProjects: () => Promise<void>;
  createBlankProject: (options?: {
    title?: string;
    platform?: string;
    aspectRatio?: AspectRatioKey;
    width?: number;
    height?: number;
    brand?: Brand | null;
    slideCount?: number;
    fonts?: { heading: string; body: string };
    themeStyle?: CarouselThemeStyle;
  }) => Promise<Project>;
  createFromTemplate: (template: CarouselTemplate, brand?: Brand | null, customTitle?: string) => Promise<Project>;
  createFromCanonical: (
    payload: CanonicalCarouselPayload,
    options?: {
      brand?: Brand | null;
      template?: CarouselTemplate | null;
      width?: number;
      height?: number;
      fonts?: { heading: string; body: string };
      applyThemePalette?: boolean;
      deckBranding?: DeckBrandingConfig;
    }
  ) => Promise<Project>;
  saveProject: (project: Project, options?: { silent?: boolean }) => Promise<Project>;
  renameProject: (id: string, title: string) => Promise<void>;
  updateProjectStatus: (id: string, status: ProjectStatus) => Promise<void>;
  updateProjectPipeline: (
    id: string,
    patch: {
      pipelineStage?: PipelineStage;
      scheduledDate?: string;
      clientName?: string;
      reviewShareToken?: string;
    }
  ) => Promise<Project | null>;
  moveProjectToBrand: (id: string, brand: Brand | null) => Promise<Project | null>;
  duplicateProject: (id: string) => Promise<Project | null>;
  archiveProject: (id: string) => Promise<void>;
  restoreProject: (id: string) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  deleteProjectsBulk: (ids: string[]) => Promise<number>;
  getProjectById: (id: string) => Promise<Project | undefined>;
  createVersionSnapshot: (project: Project, label?: string) => Promise<ProjectVersion>;
  getVersions: (projectId: string) => Promise<ProjectVersion[]>;
  restoreVersion: (versionId: string) => Promise<Project | null>;
  setSaveStatus: (status: SaveIndicatorStatus) => void;
}

async function triggerProjectCloudSync(
  project: Project,
  set: (
    partial:
      | Partial<ProjectsState>
      | ((state: ProjectsState) => Partial<ProjectsState>)
  ) => void
): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const user = await getCurrentPermanentUser();
  if (!user) return;

  const res = await syncProjectToCloud(project);
  if (res.status === 'synced' && res.updatedProject) {
    const synced = res.updatedProject;
    set((s) => ({
      projects: s.projects.map((p) => (p.id === synced.id ? synced : p)),
      saveStatus: 'synced',
    }));
  } else if (res.status === 'failed') {
    set({ saveStatus: 'sync-failed' });
  }
}

async function persistProjectUnlocked(
  project: Project,
  options: { silent?: boolean },
  set: (
    partial:
      | Partial<ProjectsState>
      | ((state: ProjectsState) => Partial<ProjectsState>)
  ) => void
): Promise<Project> {
  if (!options.silent) set({ saveStatus: 'saving' });
  const now = new Date().toISOString();
  const activeOwnerId = localPrefs.ensureWorkspaceUserId();
  const nextProject: Project = {
    ...project,
    ownerId: project.ownerId || activeOwnerId,
    updatedAt: now,
    thumbnailDataUrl: generateProjectThumbnail(project),
    syncStatus: project.syncStatus === 'synced' ? 'pending' : project.syncStatus,
  };

  await db.projects.put(nextProject);
  localPrefs.setLastProjectId(nextProject.id);

  set((s) => {
    const exists = s.projects.some((p) => p.id === nextProject.id);
    const nextList = exists
      ? s.projects.map((p) => (p.id === nextProject.id ? nextProject : p))
      : [nextProject, ...s.projects];
    nextList.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    return {
      projects: nextList,
      saveStatus: 'saved-local',
      lastSavedAt: now,
    };
  });
  void triggerProjectCloudSync(nextProject, set);
  return nextProject;
}

export const useProjectsStore = create<ProjectsState>((set, get) => ({
  projects: [],
  loading: false,
  saveStatus: 'idle',
  lastSavedAt: null,

  setSaveStatus: (saveStatus) => set({ saveStatus }),

  loadProjects: async () => {
    set({ loading: true });
    const filterOwned = (rows: Project[], activeOwnerId: string) =>
      rows.filter((p) => (activeOwnerId ? !p.ownerId || p.ownerId === activeOwnerId : !p.ownerId));

    const activeOwnerId = localPrefs.getWorkspaceUserId();
    const rows = await db.projects.orderBy('updatedAt').reverse().toArray();
    set({ projects: filterOwned(rows, activeOwnerId), loading: false });

    if (isSupabaseConfigured()) {
      const user = await getCurrentPermanentUser();
      if (user) {
        const pulled = await pullProjectsFromCloud();
        if (pulled.pulledCount > 0) {
          const nextOwnerId = localPrefs.getWorkspaceUserId() || `sb_${user.id}`;
          const nextRows = await db.projects.orderBy('updatedAt').reverse().toArray();
          set({ projects: filterOwned(nextRows, nextOwnerId) });
        }
      }
    }
  },

  createBlankProject: async (options = {}) => {
    const aspectRatio = options.aspectRatio || '4:5';
    const dims = resolveCanvasDimensions(aspectRatio, options.width, options.height);
    const palette = buildPaletteFromBrand(options.brand);
    const typographyDefaults = useSettingsStore.getState().settings.typography;
    const headingFont =
      options.fonts?.heading ||
      options.brand?.headingFont ||
      typographyDefaults.defaultHeadingFont ||
      'Playfair Display';
    const bodyFont =
      options.fonts?.body ||
      options.brand?.bodyFont ||
      typographyDefaults.defaultBodyFont ||
      'Plus Jakarta Sans';
    const count = Math.max(1, Math.min(20, options.slideCount || 5));
    const authorName = useSettingsStore.getState().settings.displayName || 'Creator';
    const themeStyle: CarouselThemeStyle = options.themeStyle || 'monochrome-ink';
    const projectTitle = options.title?.trim() || 'Untitled Carousel';

    const slides: Slide[] = Array.from({ length: count }).map((_, idx) => {
      const isCover = idx === 0;
      const isCta = idx === count - 1 && count > 1;
      const layout = isCover ? 'editorial-cover' : isCta ? 'cta-closing' : 'editorial-content';
      const appearance = resolveThemeSlideAppearance(themeStyle, layout, idx, palette);
      const base: Slide = {
        id: createId('slide'),
        type: isCover ? 'cover' : isCta ? 'cta' : 'content',
        headline: isCover
          ? options.title || 'Untitled Editorial Carousel'
          : isCta
            ? 'Save & Share This Carousel'
            : `Slide ${idx + 1} Key Insight`,
        body: isCover
          ? 'Start editing directly on canvas or customize layout & typography in the right panel.'
          : isCta
            ? 'Add a clear call to action so readers know what to do next.'
            : 'Explain one concise idea per slide with generous whitespace.',
        supportingText: isCover ? 'NEW CAROUSEL' : isCta ? 'Save for Later' : '',
        visualDirection: 'Clean editorial composition',
        imagePrompt: '',
        layout,
        ...appearance,
        elements: [],
      };
      base.elements = buildLayoutElements(base, {
        width: dims.width,
        height: dims.height,
        slideIndex: idx,
        totalSlides: count,
        palette,
        headingFont,
        bodyFont,
        themeStyle,
        brandName: options.brand?.name,
        authorName,
        projectTitle,
      });
      return base;
    });

    const now = new Date().toISOString();
    const activeOwnerId = localPrefs.ensureWorkspaceUserId(authorName);
    const project: Project = {
      id: createId('proj'),
      ownerId: activeOwnerId,
      title: projectTitle,
      platform: options.platform || 'Instagram',
      aspectRatio,
      width: dims.width,
      height: dims.height,
      brandId: options.brand?.id ?? null,
      brandSnapshot: options.brand ? { ...options.brand } : null,
      themeStyle,
      status: 'draft',
      slides,
      exportPreferences: {
        format: 'png',
        jpgQuality: 92,
        includeProjectJsonInZip: true,
        filenamePrefix: 'carousel',
      },
      createdAt: now,
      updatedAt: now,
      syncStatus: 'local-only',
    };
    project.thumbnailDataUrl = generateProjectThumbnail(project);

    await db.projects.put(project);
    localPrefs.setLastProjectId(project.id);
    set((s) => ({
      projects: [project, ...s.projects],
      saveStatus: 'saved-local',
      lastSavedAt: now,
    }));
    await get().createVersionSnapshot(project, 'Initial version');
    void triggerProjectCloudSync(project, set);
    return project;
  },

  createFromTemplate: async (template, brand, customTitle) => {
    const dims = resolveCanvasDimensions(template.aspectRatio);
    const palette = { ...template.palette };

    const headingFont = template.fonts.heading || brand?.headingFont || 'Montserrat';
    const bodyFont = template.fonts.body || brand?.bodyFont || 'Plus Jakarta Sans';
    void ensureGoogleFontLoaded(headingFont);
    void ensureGoogleFontLoaded(bodyFont);
    const authorName = useSettingsStore.getState().settings.displayName || 'Creator';
    const projectTitle = customTitle?.trim() || `${template.name}`;
    const isCustomTheme = !template.isBuiltIn || Boolean(template.customPaletteOverride);

    const slides: Slide[] = template.slides.map((bp, idx) => {
      const appearance =
        bp.backgroundGradientStops || bp.backgroundGradientTo
          ? {
              background: bp.background,
              backgroundGradientTo: bp.backgroundGradientTo,
              backgroundGradientStops: bp.backgroundGradientStops,
            }
          : resolveThemeSlideAppearance(template.themeStyle, bp.layout, idx, palette, {
              customPaletteOverride: isCustomTheme,
              gradientStops: template.gradientStops,
            });
      const base: Slide = {
        id: createId('slide'),
        type: bp.type,
        headline: bp.headline,
        body: bp.body,
        supportingText: bp.supportingText,
        visualDirection: bp.visualDirection,
        imagePrompt: '',
        layout: bp.layout,
        ...appearance,
        background: bp.background || appearance.background,
        elements: [],
      };
      base.elements = buildLayoutElements(base, {
        width: dims.width,
        height: dims.height,
        slideIndex: idx,
        totalSlides: template.slides.length,
        palette,
        headingFont,
        bodyFont,
        themeStyle: template.themeStyle,
        customPaletteOverride: isCustomTheme,
        customVisualStyle: template.visualStyle,
        brandName: brand?.name,
        authorName,
        projectTitle,
      });
      return base;
    });

    const now = new Date().toISOString();
    const activeOwnerId = localPrefs.ensureWorkspaceUserId(authorName);
    const project: Project = {
      id: createId('proj'),
      ownerId: activeOwnerId,
      title: projectTitle,
      platform: template.aspectRatio === '9:16' ? 'Instagram Story' : 'Instagram',
      aspectRatio: template.aspectRatio,
      width: dims.width,
      height: dims.height,
      brandId: brand?.id ?? null,
      brandSnapshot: brand ? { ...brand } : null,
      templateId: template.id,
      themeStyle: template.themeStyle,
      status: 'in-progress',
      slides,
      exportPreferences: {
        format: 'png',
        jpgQuality: 92,
        includeProjectJsonInZip: true,
        filenamePrefix: 'carousel',
      },
      createdAt: now,
      updatedAt: now,
      syncStatus: 'local-only',
    };
    project.thumbnailDataUrl = generateProjectThumbnail(project);

    await db.projects.put(project);
    localPrefs.setLastProjectId(project.id);
    set((s) => ({
      projects: [project, ...s.projects],
      saveStatus: 'saved-local',
      lastSavedAt: now,
    }));
    await get().createVersionSnapshot(project, `Created from ${template.name}`);
    void triggerProjectCloudSync(project, set);
    return project;
  },

  createFromCanonical: async (payload, options = {}) => {
    const dims = resolveCanvasDimensions(payload.project.aspectRatio, options.width, options.height);
    const useThemePalette = options.applyThemePalette !== false;
    const palette = options.template
      ? useThemePalette
        ? { ...options.template.palette }
        : {
            ...options.template.palette,
            ...(options.brand
              ? {
                  accent: options.brand.accentColor || options.template.palette.accent,
                  textPrimary: options.brand.primaryColor || options.template.palette.textPrimary,
                }
              : {}),
          }
      : buildPaletteFromBrand(options.brand);

    const settings = useSettingsStore.getState().settings;
    const typographyDefaults = settings.typography;
    const headingFont =
      options.fonts?.heading ||
      options.template?.fonts.heading ||
      options.brand?.headingFont ||
      typographyDefaults.defaultHeadingFont ||
      'Montserrat';
    const bodyFont =
      options.fonts?.body ||
      options.template?.fonts.body ||
      options.brand?.bodyFont ||
      typographyDefaults.defaultBodyFont ||
      'Plus Jakarta Sans';
    const themeStyle: CarouselThemeStyle = options.template?.themeStyle || 'monochrome-ink';
    const authorName = settings.displayName || 'Creator';

    const inputSlides = options.template
      ? applyTemplateToCanonicalSlides(payload.slides, options.template, {
          applyThemePalette: useThemePalette,
        })
      : payload.slides;

    const slides = buildSlidesFromCanonical(inputSlides, {
      width: dims.width,
      height: dims.height,
      palette,
      headingFont,
      bodyFont,
      themeStyle,
      customPaletteOverride: Boolean(
        options.template && (!options.template.isBuiltIn || options.template.customPaletteOverride)
      ),
      customVisualStyle: options.template?.visualStyle,
      brandName: options.brand?.name,
      authorName,
      projectTitle: payload.project.title,
      deckBranding: options.deckBranding,
    });

    const now = new Date().toISOString();
    const activeOwnerId = localPrefs.ensureWorkspaceUserId(authorName);
    const project: Project = {
      id: createId('proj'),
      ownerId: activeOwnerId,
      title: payload.project.title,
      platform: payload.project.platform || 'Instagram',
      aspectRatio: payload.project.aspectRatio,
      width: dims.width,
      height: dims.height,
      brandId: options.brand?.id ?? payload.project.brandId ?? null,
      brandSnapshot: options.brand ? { ...options.brand } : null,
      templateId: options.template?.id ?? null,
      themeStyle,
      deckBranding: options.deckBranding,
      status: 'in-progress',
      slides,
      exportPreferences: {
        format: 'png',
        jpgQuality: 92,
        includeProjectJsonInZip: true,
        filenamePrefix: 'carousel',
      },
      createdAt: now,
      updatedAt: now,
      syncStatus: 'local-only',
    };
    project.thumbnailDataUrl = generateProjectThumbnail(project);

    await db.projects.put(project);
    localPrefs.setLastProjectId(project.id);
    set((s) => ({
      projects: [project, ...s.projects],
      saveStatus: 'saved-local',
      lastSavedAt: now,
    }));
    await get().createVersionSnapshot(project, 'Imported / AI Generated');
    void triggerProjectCloudSync(project, set);
    return project;
  },

  saveProject: async (project, options = {}) => {
    return projectMutationQueue.enqueue(project.id, () =>
      persistProjectUnlocked(project, options, set)
    );
  },

  renameProject: async (id, title) => {
    await projectMutationQueue.enqueue(id, async () => {
      const existing = get().projects.find((p) => p.id === id) || (await db.projects.get(id));
      if (!existing) return;
      await persistProjectUnlocked(
        {
          ...existing,
          title: title.trim() || existing.title,
        },
        {},
        set
      );
    });
  },

  updateProjectStatus: async (id, status) => {
    await projectMutationQueue.enqueue(id, async () => {
      const existing = get().projects.find((p) => p.id === id) || (await db.projects.get(id));
      if (!existing) return;
      await persistProjectUnlocked({ ...existing, status }, {}, set);
    });
  },

  updateProjectPipeline: async (id, patch) => {
    return projectMutationQueue.enqueue(id, async () => {
      const existing = get().projects.find((p) => p.id === id) || (await db.projects.get(id));
      if (!existing) return null;
      const nextStatus: ProjectStatus =
        patch.pipelineStage === 'approved' ||
        patch.pipelineStage === 'scheduled' ||
        patch.pipelineStage === 'published'
          ? 'ready'
          : existing.status === 'archived'
            ? 'archived'
            : 'in-progress';
      return await persistProjectUnlocked(
        {
          ...existing,
          ...patch,
          status: nextStatus,
        },
        { silent: true },
        set
      );
    });
  },

  moveProjectToBrand: async (id, brand) => {
    return projectMutationQueue.enqueue(id, async () => {
      const existing = get().projects.find((p) => p.id === id) || (await db.projects.get(id));
      if (!existing) return null;

      const updated = await persistProjectUnlocked(
        {
          ...existing,
          brandId: brand ? brand.id : null,
          brandSnapshot: brand ? { ...brand } : null,
        },
        { silent: true },
        set
      );

      // Keep any matching Client Review Links aligned to the new brand scope (batch N+1-free update)
      const links = await db.clientReviewLinks.where('projectId').equals(id).toArray();
      if (links.length > 0) {
        await db.clientReviewLinks.bulkPut(
          links.map((link) => ({
            ...link,
            brandId: brand ? brand.id : null,
            brandName: brand?.name,
            updatedAt: updated.updatedAt,
          }))
        );
      }

      return updated;
    });
  },

  duplicateProject: async (id) => {
    const existing = get().projects.find((p) => p.id === id) || (await db.projects.get(id));
    if (!existing) return null;
    const now = new Date().toISOString();
    const activeOwnerId = localPrefs.ensureWorkspaceUserId();
    const copy: Project = {
      ...structuredClone(existing),
      id: createId('proj'),
      ownerId: activeOwnerId,
      title: `${existing.title} (Copy)`,
      createdAt: now,
      updatedAt: now,
      cloudUpdatedAt: undefined,
      syncStatus: 'local-only',
    };
    await db.projects.put(copy);
    set((s) => ({ projects: [copy, ...s.projects] }));
    void triggerProjectCloudSync(copy, set);
    return copy;
  },

  archiveProject: async (id) => {
    await get().updateProjectStatus(id, 'archived');
  },

  restoreProject: async (id) => {
    await get().updateProjectStatus(id, 'in-progress');
  },

  deleteProject: async (id) => {
    await projectMutationQueue.enqueue(id, async () => {
      const activeOwnerId = localPrefs.getWorkspaceUserId();
      const existing = get().projects.find((p) => p.id === id) || (await db.projects.get(id));
      if (existing?.ownerId && existing.ownerId !== activeOwnerId) return;

      await db.transaction('rw', [db.projects, db.projectVersions, db.referenceImages], async () => {
        await db.projects.delete(id);
        await db.projectVersions.where('projectId').equals(id).delete();
        await db.referenceImages.where('projectId').equals(id).delete();
      });
      if (localPrefs.getLastProjectId() === id) {
        localPrefs.setLastProjectId(null);
      }
      set((s) => ({ projects: s.projects.filter((p) => p.id !== id) }));
      await deleteProjectFromCloud(id);
    });
  },

  deleteProjectsBulk: async (ids) => {
    const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
    if (uniqueIds.length === 0) return 0;

    const activeOwnerId = localPrefs.getWorkspaceUserId();
    const removableIds: string[] = [];
    for (const id of uniqueIds) {
      const existing = get().projects.find((p) => p.id === id) || (await db.projects.get(id));
      if (existing?.ownerId && existing.ownerId !== activeOwnerId) continue;
      removableIds.push(id);
    }
    if (removableIds.length === 0) return 0;

    const idSet = new Set(removableIds);
    await db.transaction('rw', [db.projects, db.projectVersions, db.referenceImages], async () => {
      await db.projects.bulkDelete(removableIds);
      await db.projectVersions.where('projectId').anyOf(removableIds).delete();
      await db.referenceImages.where('projectId').anyOf(removableIds).delete();
    });

    const lastProjectId = localPrefs.getLastProjectId();
    if (lastProjectId && idSet.has(lastProjectId)) {
      localPrefs.setLastProjectId(null);
    }

    set((s) => ({ projects: s.projects.filter((p) => !idSet.has(p.id)) }));
    await deleteProjectsFromCloud(removableIds);
    return removableIds.length;
  },

  getProjectById: async (id) => {
    const activeOwnerId = localPrefs.getWorkspaceUserId();
    const inMem = get().projects.find((p) => p.id === id);
    if (inMem) return inMem;
    const row = await db.projects.get(id);
    if (row?.ownerId && row.ownerId !== activeOwnerId) return undefined;
    return row;
  },

  createVersionSnapshot: async (project, label = 'Saved snapshot') => {
    return db.transaction('rw', db.projectVersions, async () => {
      const existing = await db.projectVersions.where('projectId').equals(project.id).toArray();
      const maxVersion = existing.reduce((max, item) => Math.max(max, item.versionNumber), 0);
      const snapshot: ProjectVersion = {
        id: createId('ver'),
        projectId: project.id,
        versionNumber: maxVersion + 1,
        label,
        projectSnapshot: structuredClone(project),
        createdAt: new Date().toISOString(),
      };
      await db.projectVersions.put(snapshot);
      return snapshot;
    });
  },

  getVersions: async (projectId) => {
    const rows = await db.projectVersions.where('projectId').equals(projectId).toArray();
    return rows.sort((a, b) => b.versionNumber - a.versionNumber);
  },

  restoreVersion: async (versionId) => {
    const version = await db.projectVersions.get(versionId);
    if (!version) return null;
    const restored = await get().saveProject({
      ...structuredClone(version.projectSnapshot),
      updatedAt: new Date().toISOString(),
    });
    return restored;
  },
}));
