import { loadAdminSession } from '@/services/admin/adminService';
import {
  deleteAnnouncementImage,
  uploadAnnouncementImage,
} from '@/services/admin/announcementService';
import { getSupabaseClient, isSupabaseConfigured } from '@/services/supabase/client';
import { createId } from '@/utils/id';

export type LoginShowcaseMode = 'single' | 'slideshow';

export interface LoginShowcaseSlide {
  id: string;
  imageUrl: string;
  imageStoragePath?: string;
  caption?: string;
}

export interface LoginModalShowcaseConfig {
  mode: LoginShowcaseMode;
  intervalSeconds: number;
  headline: string;
  subtitle: string;
  badgeTitle: string;
  badgeSubtitle: string;
  slides: LoginShowcaseSlide[];
  updatedAt: string;
}

const LOCAL_LOGIN_MODAL_KEY = 'cozel_login_modal_showcase_v1';
export const LOGIN_MODAL_CONFIG_UPDATED_EVENT = 'cozel:login-modal-config-updated';

export function getDefaultLoginModalConfig(): LoginModalShowcaseConfig {
  return {
    mode: 'single',
    intervalSeconds: 4,
    headline: 'Bangun sistem kontenmu, satu ide setiap hari',
    subtitle:
      'Seluruh deck carousel, brand voice, pipeline, dan ide konten tersimpan aman dan tersinkron lintas browser.',
    badgeTitle: 'Cozel Content System',
    badgeSubtitle: 'AI Studio • Multi-Brand • Client Review & Reels',
    slides: [],
    updatedAt: new Date().toISOString(),
  };
}

function normalizeSlides(raw: unknown): LoginShowcaseSlide[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((rec, idx) => ({
      id: typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : `lslide-${idx + 1}`,
      imageUrl: typeof rec.imageUrl === 'string' ? rec.imageUrl.trim() : '',
      imageStoragePath:
        typeof rec.imageStoragePath === 'string' ? rec.imageStoragePath.trim() : '',
      caption: typeof rec.caption === 'string' ? rec.caption : '',
    }))
    .filter((slide) => Boolean(slide.imageUrl));
}

export function normalizeLoginModalConfig(raw: unknown): LoginModalShowcaseConfig {
  const defaults = getDefaultLoginModalConfig();
  if (!raw || typeof raw !== 'object') return defaults;
  const rec = raw as Record<string, unknown>;
  const rawMode = rec.mode === 'slideshow' ? 'slideshow' : 'single';
  const rawInterval = Number(rec.intervalSeconds ?? rec.interval_seconds ?? defaults.intervalSeconds);
  const intervalSeconds = Number.isFinite(rawInterval)
    ? Math.max(2, Math.min(30, Math.round(rawInterval)))
    : defaults.intervalSeconds;

  const headlineRaw = typeof rec.headline === 'string' ? rec.headline : '';
  const subtitleRaw = typeof rec.subtitle === 'string' ? rec.subtitle : '';
  const badgeTitleRaw =
    typeof rec.badgeTitle === 'string'
      ? rec.badgeTitle
      : typeof rec.badge_title === 'string'
        ? rec.badge_title
        : '';
  const badgeSubtitleRaw =
    typeof rec.badgeSubtitle === 'string'
      ? rec.badgeSubtitle
      : typeof rec.badge_subtitle === 'string'
        ? rec.badge_subtitle
        : '';

  return {
    mode: rawMode,
    intervalSeconds,
    headline: headlineRaw.trim() ? headlineRaw : defaults.headline,
    subtitle: subtitleRaw.trim() ? subtitleRaw : defaults.subtitle,
    badgeTitle: badgeTitleRaw.trim() ? badgeTitleRaw : defaults.badgeTitle,
    badgeSubtitle: badgeSubtitleRaw.trim() ? badgeSubtitleRaw : defaults.badgeSubtitle,
    slides: normalizeSlides(rec.slides),
    updatedAt:
      typeof rec.updatedAt === 'string' && rec.updatedAt
        ? rec.updatedAt
        : typeof rec.updated_at === 'string' && rec.updated_at
          ? rec.updated_at
          : defaults.updatedAt,
  };
}

export function loadLocalLoginModalConfig(): LoginModalShowcaseConfig {
  const defaults = getDefaultLoginModalConfig();
  if (typeof window === 'undefined' || !window.localStorage) return defaults;
  try {
    const raw = window.localStorage.getItem(LOCAL_LOGIN_MODAL_KEY);
    if (!raw) return defaults;
    return normalizeLoginModalConfig(JSON.parse(raw));
  } catch {
    return defaults;
  }
}

function saveLocalLoginModalConfig(config: LoginModalShowcaseConfig): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(LOCAL_LOGIN_MODAL_KEY, JSON.stringify(config));
    window.dispatchEvent(new CustomEvent(LOGIN_MODAL_CONFIG_UPDATED_EVENT, { detail: config }));
  } catch {
    // Ignore storage quota issues
  }
}

export async function fetchPublicLoginModalConfig(): Promise<LoginModalShowcaseConfig> {
  const local = loadLocalLoginModalConfig();
  if (!isSupabaseConfigured()) return local;

  try {
    const client = getSupabaseClient();
    if (!client) return local;
    const { data, error } = await client.rpc('get_login_modal_config');
    if (error || !data || typeof data !== 'object') return local;

    const normalized = normalizeLoginModalConfig(data);
    saveLocalLoginModalConfig(normalized);
    return normalized;
  } catch {
    return local;
  }
}

export async function uploadLoginShowcaseImage(
  file: File,
  previousStoragePath?: string
): Promise<LoginShowcaseSlide> {
  const uploaded = await uploadAnnouncementImage(file, previousStoragePath);
  return {
    id: createId('lslide'),
    imageUrl: uploaded.imageUrl,
    imageStoragePath: uploaded.imageStoragePath,
    caption: '',
  };
}

export async function deleteLoginShowcaseImage(storagePath?: string): Promise<void> {
  if (!storagePath?.trim()) return;
  await deleteAnnouncementImage(storagePath);
}

export async function saveLoginModalConfig(
  config: LoginModalShowcaseConfig
): Promise<{
  config: LoginModalShowcaseConfig;
  cloudSynced: boolean;
  cloudError?: string;
}> {
  const prev = loadLocalLoginModalConfig();
  const nextSlides = normalizeSlides(config.slides);
  const nextPaths = new Set(
    nextSlides.map((s) => s.imageStoragePath).filter((p): p is string => Boolean(p))
  );
  const removedPaths = prev.slides
    .map((s) => s.imageStoragePath)
    .filter((p): p is string => Boolean(p))
    .filter((p) => !nextPaths.has(p));

  if (removedPaths.length > 0) {
    await Promise.allSettled(removedPaths.map((p) => deleteAnnouncementImage(p)));
  }

  const normalized = normalizeLoginModalConfig({
    ...config,
    slides: nextSlides,
    updatedAt: new Date().toISOString(),
  });
  saveLocalLoginModalConfig(normalized);

  const session = loadAdminSession();
  if (!isSupabaseConfigured() || !session?.serverVerified) {
    return {
      config: normalized,
      cloudSynced: false,
      cloudError: isSupabaseConfigured()
        ? 'Sesi admin belum Server Verified — tampilan disimpan lokal saja.'
        : undefined,
    };
  }

  try {
    const client = getSupabaseClient();
    if (!client) {
      return { config: normalized, cloudSynced: false };
    }
    const { error } = await client.rpc('admin_save_login_modal_config', {
      p_token: session.token,
      p_mode: normalized.mode,
      p_interval_seconds: normalized.intervalSeconds,
      p_headline: normalized.headline,
      p_subtitle: normalized.subtitle,
      p_badge_title: normalized.badgeTitle,
      p_badge_subtitle: normalized.badgeSubtitle,
      p_slides: normalized.slides,
    });
    if (error) {
      return { config: normalized, cloudSynced: false, cloudError: error.message };
    }
    return { config: normalized, cloudSynced: true };
  } catch (err) {
    return {
      config: normalized,
      cloudSynced: false,
      cloudError: err instanceof Error ? err.message : 'Gagal menyimpan tampilan modal ke cloud.',
    };
  }
}
