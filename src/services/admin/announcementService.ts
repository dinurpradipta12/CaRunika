import { loadAdminSession } from '@/services/admin/adminService';
import {
  ensureAnonymousSession,
  getSupabaseClient,
  isSupabaseConfigured,
} from '@/services/supabase/client';
import { createId } from '@/utils/id';

export type AnnouncementCategory = 'feature' | 'update' | 'announcement' | 'event';
export type AnnouncementDisplayMode = 'always_while_active' | 'once_per_broadcast';

export interface AnnouncementItem {
  id: string;
  category: AnnouncementCategory;
  title: string;
  description: string;
  imageUrl?: string;
  imageStoragePath?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  /** When false, item stays saved in Admin draft/history but is hidden from user Broadcast modal. */
  visible?: boolean;
}

export interface WhatsNewBroadcastConfig {
  isActive: boolean;
  broadcastId: string;
  title: string;
  subtitle: string;
  versionTag: string;
  displayMode: AnnouncementDisplayMode;
  items: AnnouncementItem[];
  updatedAt: string;
}

const LOCAL_ANNOUNCEMENT_KEY = 'cozel_whats_new_broadcast_v1';
const SEEN_BROADCAST_KEY = 'cozel_seen_whats_new_id_v1';
const SESSION_DISMISSED_KEY = 'cozel_session_dismissed_whats_new_v1';
const MUTED_BROADCAST_KEY = 'cozel_muted_whats_new_ids_v1';
export const ANNOUNCEMENT_BUCKET = 'announcement-assets';
export const WHATS_NEW_PREVIEW_EVENT = 'cozel:preview-whats-new';
export const WHATS_NEW_UPDATED_EVENT = 'cozel:whats-new-updated';

export const ANNOUNCEMENT_CATEGORY_META: Record<
  AnnouncementCategory,
  { label: string; bg: string; border: string; color: string }
> = {
  feature: {
    label: 'Fitur Baru',
    bg: '#ECEAF8',
    border: '#C4C3E3',
    color: '#504E76',
  },
  update: {
    label: 'Update App',
    bg: '#E5F2FC',
    border: '#B5D7F2',
    color: '#1F4B73',
  },
  announcement: {
    label: 'Pengumuman',
    bg: '#FDF1D2',
    border: '#EBD192',
    color: '#61410A',
  },
  event: {
    label: 'Info & Event',
    bg: '#E1F2E3',
    border: '#B3D9B7',
    color: '#1F5327',
  },
};

export function createEmptyAnnouncementItem(): AnnouncementItem {
  return {
    id: createId('wn'),
    category: 'feature',
    title: '',
    description: '',
    imageUrl: '',
    imageStoragePath: '',
    ctaLabel: '',
    ctaUrl: '',
    visible: true,
  };
}

export function getVisibleAnnouncementItems(items: AnnouncementItem[]): AnnouncementItem[] {
  return items.filter(
    (it) =>
      it.visible !== false &&
      Boolean(it.title.trim() || it.description.trim() || it.imageUrl?.trim())
  );
}

export function getDefaultAnnouncementConfig(): WhatsNewBroadcastConfig {
  return {
    isActive: false,
    broadcastId: '',
    title: "What's New in Cozel",
    subtitle: 'Pembaruan fitur dan pengumuman penting dari tim Cozel - Content System Management.',
    versionTag: '',
    displayMode: 'once_per_broadcast',
    items: [
      {
        id: 'wn-default-1',
        category: 'feature',
        title: 'Content Ideation + Phasing & Timeline',
        description:
          'Bangun bagan 100+ ide konten per pillar hingga jadwalkan ke kalender Week 1–5 dan export ke PDF HD 1 halaman.',
        imageUrl: '',
        imageStoragePath: '',
        ctaLabel: 'Coba Sekarang',
        ctaUrl: '/?mode=ideation',
      },
    ],
    updatedAt: new Date().toISOString(),
  };
}

function normalizeItems(raw: unknown): AnnouncementItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
    .map((rec, idx) => {
      const cat = String(rec.category || 'feature') as AnnouncementCategory;
      const validCat: AnnouncementCategory =
        cat === 'update' || cat === 'announcement' || cat === 'event' ? cat : 'feature';
      return {
        id: typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : `wn-${idx + 1}`,
        category: validCat,
        title: typeof rec.title === 'string' ? rec.title : '',
        description: typeof rec.description === 'string' ? rec.description : '',
        imageUrl: typeof rec.imageUrl === 'string' ? rec.imageUrl : '',
        imageStoragePath:
          typeof rec.imageStoragePath === 'string' ? rec.imageStoragePath : '',
        ctaLabel: typeof rec.ctaLabel === 'string' ? rec.ctaLabel : '',
        ctaUrl: typeof rec.ctaUrl === 'string' ? rec.ctaUrl : '',
        visible: rec.visible !== false,
      };
    });
}

function normalizeRemotePayload(raw: unknown): WhatsNewBroadcastConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const mode = rec.display_mode === 'once_per_broadcast' ? 'once_per_broadcast' : 'always_while_active';
  return {
    isActive: Boolean(rec.is_active),
    broadcastId: typeof rec.broadcast_id === 'string' ? rec.broadcast_id : '',
    title:
      typeof rec.title === 'string' && rec.title.trim()
        ? rec.title
        : "What's New in Cozel",
    subtitle: typeof rec.subtitle === 'string' ? rec.subtitle : '',
    versionTag: typeof rec.version_tag === 'string' ? rec.version_tag : '',
    displayMode: mode,
    items: normalizeItems(rec.items),
    updatedAt:
      typeof rec.updated_at === 'string' && rec.updated_at
        ? rec.updated_at
        : new Date().toISOString(),
  };
}

export function loadLocalAnnouncementConfig(): WhatsNewBroadcastConfig {
  try {
    const raw = localStorage.getItem(LOCAL_ANNOUNCEMENT_KEY);
    if (!raw) return getDefaultAnnouncementConfig();
    const parsed = JSON.parse(raw) as Partial<WhatsNewBroadcastConfig>;
    return {
      ...getDefaultAnnouncementConfig(),
      ...parsed,
      items: normalizeItems(parsed.items),
    };
  } catch {
    return getDefaultAnnouncementConfig();
  }
}

export function saveLocalAnnouncementConfig(config: WhatsNewBroadcastConfig): WhatsNewBroadcastConfig {
  const next: WhatsNewBroadcastConfig = {
    ...config,
    updatedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(LOCAL_ANNOUNCEMENT_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors cleanly
  }
  return next;
}

export function collectRemovedStoragePaths(
  previousItems: AnnouncementItem[],
  nextItems: AnnouncementItem[]
): string[] {
  const nextSet = new Set(
    nextItems.map((it) => it.imageStoragePath?.trim()).filter((p): p is string => Boolean(p))
  );
  return previousItems
    .map((it) => it.imageStoragePath?.trim())
    .filter((p): p is string => Boolean(p))
    .filter((p) => !nextSet.has(p));
}

export function isBroadcastMuted(broadcastId: string): boolean {
  if (!broadcastId) return false;
  try {
    const raw = localStorage.getItem(MUTED_BROADCAST_KEY);
    if (!raw) return false;
    const ids = JSON.parse(raw) as unknown;
    return Array.isArray(ids) && ids.includes(broadcastId);
  } catch {
    return false;
  }
}

export function muteBroadcastPermanently(broadcastId: string): void {
  if (!broadcastId) return;
  try {
    const raw = localStorage.getItem(MUTED_BROADCAST_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    const list = Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string')
      : [];
    if (!list.includes(broadcastId)) {
      list.push(broadcastId);
      localStorage.setItem(MUTED_BROADCAST_KEY, JSON.stringify(list.slice(-30)));
    }
    localStorage.setItem(SEEN_BROADCAST_KEY, broadcastId);
  } catch {
    // ignore storage failures
  }
}

export function isBroadcastDismissedInSession(broadcastId: string): boolean {
  if (!broadcastId) return false;
  try {
    return sessionStorage.getItem(SESSION_DISMISSED_KEY) === broadcastId;
  } catch {
    return false;
  }
}

export function markBroadcastDismissedForSession(broadcastId: string): void {
  if (!broadcastId) return;
  try {
    sessionStorage.setItem(SESSION_DISMISSED_KEY, broadcastId);
  } catch {
    // ignore
  }
}

export function shouldShowAnnouncementToUser(config: WhatsNewBroadcastConfig | null): boolean {
  if (!config || !config.isActive || getVisibleAnnouncementItems(config.items).length === 0) {
    return false;
  }
  const bid = config.broadcastId?.trim();
  if (bid) {
    if (isBroadcastMuted(bid)) return false;
    if (isBroadcastDismissedInSession(bid)) return false;
    if (config.displayMode === 'once_per_broadcast') {
      try {
        const seenId = localStorage.getItem(SEEN_BROADCAST_KEY);
        if (seenId && seenId === bid) return false;
      } catch {
        // ignore
      }
    }
  }
  return true;
}

export function markBroadcastSeen(broadcastId: string): void {
  if (!broadcastId) return;
  try {
    localStorage.setItem(SEEN_BROADCAST_KEY, broadcastId);
  } catch {
    // ignore
  }
  markBroadcastDismissedForSession(broadcastId);
}

/**
 * Generate a ready-to-broadcast summary draft highlighting Cozel's latest shipped capabilities.
 */
export function generateLatestReleaseAnnouncementDraft(
  existing?: WhatsNewBroadcastConfig
): WhatsNewBroadcastConfig {
  const nowIso = new Date().toISOString();
  return {
    isActive: existing?.isActive ?? false,
    broadcastId: existing?.broadcastId || '',
    title: "What's New in Cozel",
    subtitle:
      'Ringkasan pembaruan fitur & penyempurnaan terbaru di Cozel - Content System Management.',
    versionTag: 'v2.8 • Update Terbaru',
    displayMode: existing?.displayMode || 'once_per_broadcast',
    updatedAt: nowIso,
    items: [
      {
        id: createId('wn'),
        category: 'feature',
        title: 'Login Google & Sinkronisasi Cloud Lintas Browser',
        description:
          'Masuk dengan akun Google agar seluruh deck, brand voice, papan ide, dan riwayat chat tersimpan privat serta otomatis sinkron antar laptop, tablet, dan browser.',
        imageUrl: '',
        imageStoragePath: '',
        ctaLabel: 'Kelola Workspace',
        ctaUrl: '/',
        visible: true,
      },
      {
        id: createId('wn'),
        category: 'feature',
        title: 'Live Preview 3 Mode: Carousel, Threads & LinkedIn',
        description:
          'Bisa langsung menulis, mengedit teks per kartu, memantau batas 500 karakter Threads, simulasi lipatan "...selengkapnya" LinkedIn, hingga salin siap tempel.',
        imageUrl: '',
        imageStoragePath: '',
        ctaLabel: 'Coba di Create Hub',
        ctaUrl: '/',
        visible: true,
      },
      {
        id: createId('wn'),
        category: 'feature',
        title: 'Konversi 1-Klik ke Threads, LinkedIn & Carousel',
        description:
          'Di bawah setiap hasil script Assistant, tekan tombol Generate ke Threads atau LinkedIn untuk merombak materi secara native sesuai karakter masing-masing platform.',
        imageUrl: '',
        imageStoragePath: '',
        ctaLabel: 'Buka Assistant',
        ctaUrl: '/',
        visible: true,
      },
      {
        id: createId('wn'),
        category: 'feature',
        title: 'Content Ideation 100+ Ide + Phasing & Timeline PDF HD',
        description:
          'Bangun bagan ide per Value/Pillar, pecah topik lebih spesifik, lalu susun jadwal mingguan Week 1–5 beserta export PDF HD 1 halaman.',
        imageUrl: '',
        imageStoragePath: '',
        ctaLabel: 'Lihat Content Ideation',
        ctaUrl: '/?mode=ideation',
        visible: true,
      },
      {
        id: createId('wn'),
        category: 'feature',
        title: 'Multi-Brand Switcher & Brand Voice Vault',
        description:
          'Pisahkan karakter suara AI, tone, produk, dan palet warna tiap brand atau klien — tinggal ganti dari dropdown Workspace di kiri atas.',
        imageUrl: '',
        imageStoragePath: '',
        ctaLabel: 'Kelola Brand',
        ctaUrl: '/brands',
        visible: true,
      },
      {
        id: createId('wn'),
        category: 'feature',
        title: 'Content Pipeline & Link Review Klien',
        description:
          'Pantau progres konten dari Idea hingga Published dan kirim link review interaktif ke klien lengkap dengan komentar revisi per slide.',
        imageUrl: '',
        imageStoragePath: '',
        ctaLabel: 'Buka Pipeline',
        ctaUrl: '/pipeline',
        visible: true,
      },
      {
        id: createId('wn'),
        category: 'feature',
        title: 'Reels Script Studio (Hook, Shot List & Teleprompter)',
        description:
          'Ubah materi atau topik menjadi skrip video pendek (Reels/TikTok/Shorts) dengan timing, visual cue, dan transisi antar adegan.',
        imageUrl: '',
        imageStoragePath: '',
        ctaLabel: 'Buka Reels Studio',
        ctaUrl: '/reels',
        visible: true,
      },
      {
        id: createId('wn'),
        category: 'update',
        title: 'Notifikasi Update Aplikasi Realtime Cloudflare',
        description:
          'Setiap kali Cozel merilis versi baru ke server, tombol Update Tersedia otomatis muncul di kanan atas agar tinggal 1 klik untuk memuat ulang.',
        imageUrl: '',
        imageStoragePath: '',
        ctaLabel: '',
        ctaUrl: '',
        visible: true,
      },
    ],
  };
}

/**
 * Dynamically expose Cozel's latest feature list so onboarding stays synced with product updates.
 */
export function getLatestCozelFeatureHighlights(): AnnouncementItem[] {
  return generateLatestReleaseAnnouncementDraft().items;
}

export async function fetchPublicActiveAnnouncement(): Promise<WhatsNewBroadcastConfig | null> {
  if (isSupabaseConfigured()) {
    try {
      const client = getSupabaseClient();
      if (client) {
        const { data, error } = await client.rpc('get_active_announcement');
        if (!error && data) {
          const normalized = normalizeRemotePayload(data);
          if (normalized) {
            if (!normalized.isActive) {
              // Keep local active flag synchronized with stop command from Admin
              const local = loadLocalAnnouncementConfig();
              if (local.isActive) {
                saveLocalAnnouncementConfig({ ...local, isActive: false });
              }
              return null;
            }
            return normalized;
          }
        }
      }
    } catch {
      // Fall back to local config in offline / dev environment
    }
  }

  const local = loadLocalAnnouncementConfig();
  return local.isActive ? local : null;
}

export async function fetchAdminAnnouncementConfig(): Promise<WhatsNewBroadcastConfig> {
  const session = loadAdminSession();
  if (session?.token && isSupabaseConfigured()) {
    try {
      const client = getSupabaseClient();
      if (client) {
        const { data, error } = await client.rpc('admin_get_announcement', {
          p_token: session.token,
        });
        if (!error && data) {
          const parsed = normalizeRemotePayload(data);
          if (parsed) {
            saveLocalAnnouncementConfig(parsed);
            return parsed;
          }
        }
      }
    } catch {
      // Fallback to local
    }
  }
  return loadLocalAnnouncementConfig();
}

export async function deleteAnnouncementImage(storagePath?: string): Promise<void> {
  const clean = storagePath?.trim();
  if (!clean || !isSupabaseConfigured()) return;

  const client = getSupabaseClient();
  if (!client) return;

  try {
    await ensureAnonymousSession();
    await client.storage.from(ANNOUNCEMENT_BUCKET).remove([clean]);
  } catch {
    // Non-fatal
  }
}

async function compressAnnouncementImage(
  file: File
): Promise<{ blob: Blob; ext: string; mime: string; dataUrl: string }> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return { blob: file, ext: 'png', mime: file.type || 'image/png', dataUrl: rawDataUrl };
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Gambar tidak valid.'));
      image.src = rawDataUrl;
    });

    const maxWidth = 1100;
    const scale = img.width > maxWidth ? maxWidth / img.width : 1;
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { blob: file, ext: 'png', mime: file.type || 'image/png', dataUrl: rawDataUrl };
    }
    ctx.drawImage(img, 0, 0, width, height);

    const mime = 'image/webp';
    const ext = 'webp';
    const blob = await new Promise<Blob>((resolve) => {
      canvas.toBlob((b) => resolve(b || file), mime, 0.82);
    });
    const finalDataUrl = canvas.toDataURL(mime, 0.82);
    return { blob, ext, mime, dataUrl: finalDataUrl };
  } catch {
    return { blob: file, ext: 'png', mime: file.type || 'image/png', dataUrl: rawDataUrl };
  }
}

/**
 * Compress & upload an announcement item image.
 * Immediately purges `previousStoragePath` from Supabase Storage so old replaced images never pile up in the database.
 */
export async function uploadAnnouncementImage(
  file: File,
  previousStoragePath?: string
): Promise<{ imageUrl: string; imageStoragePath: string }> {
  if (previousStoragePath?.trim()) {
    await deleteAnnouncementImage(previousStoragePath);
  }

  const compressed = await compressAnnouncementImage(file);

  if (isSupabaseConfigured()) {
    try {
      const client = getSupabaseClient();
      if (client) {
        await ensureAnonymousSession();
        const storagePath = `${Date.now()}-${createId('img')}.${compressed.ext}`;
        const { error: uploadErr } = await client.storage
          .from(ANNOUNCEMENT_BUCKET)
          .upload(storagePath, compressed.blob, {
            contentType: compressed.mime,
            cacheControl: '3600',
            upsert: false,
          });

        if (!uploadErr) {
          const { data } = client.storage.from(ANNOUNCEMENT_BUCKET).getPublicUrl(storagePath);
          if (data?.publicUrl) {
            return {
              imageUrl: data.publicUrl,
              imageStoragePath: storagePath,
            };
          }
        }
      }
    } catch {
      // Fallback to compressed dataUrl if Storage bucket unavailable
    }
  }

  return {
    imageUrl: compressed.dataUrl,
    imageStoragePath: '',
  };
}

export async function saveAndBroadcastAnnouncement(
  config: WhatsNewBroadcastConfig,
  options?: { isActive?: boolean; newBroadcastSession?: boolean }
): Promise<WhatsNewBroadcastConfig> {
  const prev = loadLocalAnnouncementConfig();
  const nextActive = options?.isActive ?? config.isActive;
  const nextBroadcastId =
    options?.newBroadcastSession || (nextActive && !config.broadcastId)
      ? createId('bc')
      : config.broadcastId;

  const cleanItems = config.items.filter(
    (it) => it.title.trim() || it.description.trim() || it.imageUrl?.trim()
  );

  // Immediately delete any orphaned images if removed locally
  const orphanPaths = collectRemovedStoragePaths(prev.items, cleanItems);
  await Promise.all(orphanPaths.map((p) => deleteAnnouncementImage(p)));

  const nextConfig: WhatsNewBroadcastConfig = {
    ...config,
    isActive: nextActive,
    broadcastId: nextBroadcastId,
    items: cleanItems,
    updatedAt: new Date().toISOString(),
  };

  saveLocalAnnouncementConfig(nextConfig);

  const session = loadAdminSession();
  if (session?.token && isSupabaseConfigured()) {
    const client = getSupabaseClient();
    if (client) {
      const { data, error } = await client.rpc('admin_save_announcement', {
        p_token: session.token,
        p_is_active: nextConfig.isActive,
        p_broadcast_id: nextConfig.broadcastId,
        p_title: nextConfig.title,
        p_subtitle: nextConfig.subtitle,
        p_version_tag: nextConfig.versionTag,
        p_display_mode: nextConfig.displayMode,
        p_items: nextConfig.items,
      });
      if (error) {
        const msg = String(error.message || '');
        if (/42501|insufficient_privilege|permission|storage\.objects|forbidden/i.test(msg)) {
          throw new Error(
            'Supabase menolak akses (403). Jalankan SQL migration 021_fix_admin_save_announcement_403.sql di Supabase SQL Editor lalu coba lagi.'
          );
        }
        throw new Error(msg || 'Gagal menyimpan broadcast ke Supabase.');
      }

      const returnedOrphans =
        data && typeof data === 'object' && Array.isArray((data as { orphan_paths?: unknown }).orphan_paths)
          ? ((data as { orphan_paths: unknown[] }).orphan_paths.filter(
              (p): p is string => typeof p === 'string' && p.trim().length > 0
            ))
          : [];
      if (returnedOrphans.length > 0) {
        try {
          await ensureAnonymousSession();
          await client.storage.from(ANNOUNCEMENT_BUCKET).remove(returnedOrphans);
        } catch {
          // Best-effort Storage cleanup; never fail broadcast save
        }
      }
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(WHATS_NEW_UPDATED_EVENT, { detail: nextConfig }));
  }
  return nextConfig;
}

export function previewAnnouncementLocally(config: WhatsNewBroadcastConfig): void {
  if (typeof window === 'undefined') return;
  const visibleItems = getVisibleAnnouncementItems(config.items);
  window.dispatchEvent(
    new CustomEvent(WHATS_NEW_PREVIEW_EVENT, {
      detail: {
        ...config,
        items: visibleItems,
        isActive: true,
        broadcastId: config.broadcastId || `preview-${Date.now()}`,
      },
    })
  );
}
