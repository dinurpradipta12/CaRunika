import { create } from 'zustand';
import { globalIdempotencyGuard } from '@/lib/infra';
import { db } from '@/services/storage/db';
import { localPrefs } from '@/services/storage/localPrefs';
import { ensureStarterSeedData } from '@/services/storage/seedData';
import {
  ensureAnonymousSession,
  getSupabaseClient,
  isSupabaseConfigured,
} from '@/services/supabase/client';
import type { Brand } from '@/types/domain';
import { createId } from '@/utils/id';

const ACTIVE_BRAND_KEY_PREFIX = 'cozel_active_brand_v1_';
const STARTER_BRAND_ID = 'brand-arune-editorial';
const STARTER_BRAND_UPDATED_AT = '2026-01-01T00:00:00.000Z';

function readStoredActiveBrandId(ownerId: string): string | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const val = window.localStorage.getItem(`${ACTIVE_BRAND_KEY_PREFIX}${ownerId}`);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

function writeStoredActiveBrandId(ownerId: string, brandId: string | null): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const key = `${ACTIVE_BRAND_KEY_PREFIX}${ownerId}`;
    if (brandId) {
      window.localStorage.setItem(key, brandId);
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage quota issues
  }
}

function isOwnedOrSharedBrand(brand: Brand, activeOwnerId: string): boolean {
  return !brand.ownerId || brand.ownerId === activeOwnerId;
}

interface CloudBrandRow {
  id: string;
  name: string;
  description: string | null;
  colors: { primary?: string; secondary?: string; accent?: string } | null;
  typography: { headingFont?: string; bodyFont?: string } | null;
  brand_voice: {
    toneOfVoice?: string;
    targetAudience?: string;
    visualGuidelines?: string;
    handle?: string;
    niche?: string;
    products?: string[];
    forbiddenWords?: string[];
    contentPillars?: string[];
    defaultTemplateId?: string;
    footerText?: string;
    customWritingStyle?: string;
  } | null;
  created_at: string;
  updated_at: string;
}

/** Synchronizes brand metadata & voice vault as lightweight JSON (excludes base64 logo image). */
async function pushBrandToCloud(brand: Brand): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  try {
    const client = getSupabaseClient();
    const { user } = await ensureAnonymousSession();
    if (!client || !user) return false;

    const { error } = await client.from('brands').upsert(
      {
        id: brand.id,
        owner_id: user.id,
        name: brand.name,
        description: brand.description || '',
        logo_path: null,
        colors: {
          primary: brand.primaryColor,
          secondary: brand.secondaryColor,
          accent: brand.accentColor,
        },
        typography: {
          headingFont: brand.headingFont,
          bodyFont: brand.bodyFont,
        },
        brand_voice: {
          toneOfVoice: brand.toneOfVoice,
          targetAudience: brand.targetAudience,
          visualGuidelines: brand.visualGuidelines,
          handle: brand.handle || '',
          niche: brand.niche || '',
          products: brand.products || [],
          forbiddenWords: brand.forbiddenWords || [],
          contentPillars: brand.contentPillars || [],
          defaultTemplateId: brand.defaultTemplateId || '',
          footerText: brand.footerText || '',
          customWritingStyle: brand.customWritingStyle || '',
        },
        created_at: brand.createdAt,
        updated_at: brand.updatedAt,
      },
      { onConflict: 'id' }
    );
    if (error) {
      if (import.meta.env.DEV) {
        console.warn('[useBrandsStore] pushBrandToCloud error:', error.message);
      }
      return false;
    }
    return true;
  } catch (err) {
    if (import.meta.env.DEV) {
      console.warn('[useBrandsStore] pushBrandToCloud exception:', err);
    }
    return false;
  }
}

interface BrandsState {
  brands: Brand[];
  activeBrandId: string | null;
  loading: boolean;
  loadBrands: () => Promise<void>;
  setActiveBrandId: (id: string | null) => void;
  getActiveBrand: () => Brand | null;
  createBrand: (input: Omit<Brand, 'id' | 'createdAt' | 'updatedAt'>) => Promise<Brand>;
  updateBrand: (id: string, patch: Partial<Brand>) => Promise<void>;
  duplicateBrand: (id: string) => Promise<Brand | null>;
  deleteBrand: (id: string) => Promise<void>;
  getBrandById: (id: string | null | undefined) => Brand | undefined;
}

export const useBrandsStore = create<BrandsState>((set, get) => ({
  brands: [],
  activeBrandId: null,
  loading: false,

  loadBrands: async () => {
    return globalIdempotencyGuard.dedupeInFlight('brands:load', async () => {
      set({ loading: true });
      await ensureStarterSeedData();
      const activeOwnerId = localPrefs.ensureWorkspaceUserId(localPrefs.getDisplayName() || 'Creator');
      const storedActiveId = readStoredActiveBrandId(activeOwnerId);

      const localRows = await db.brands.orderBy('updatedAt').reverse().toArray();
      const scopedLocal = localRows.filter((b) => isOwnedOrSharedBrand(b, activeOwnerId));
      const mergedMap = new Map<string, Brand>(scopedLocal.map((b) => [b.id, b]));
      let nextStoredActiveId = storedActiveId;

      if (isSupabaseConfigured()) {
        try {
          const client = getSupabaseClient();
          const { user } = await ensureAnonymousSession();
          if (client && user) {
            const { data, error } = await client
              .from('brands')
              .select('id, name, description, colors, typography, brand_voice, created_at, updated_at')
              .eq('owner_id', user.id)
              .order('updated_at', { ascending: false });

            if (!error && Array.isArray(data)) {
              const cloudIds = new Set<string>();
              const brandsToPut: Brand[] = [];
              for (const row of data as CloudBrandRow[]) {
                cloudIds.add(row.id);
                const local = mergedMap.get(row.id);
                if (!local || new Date(row.updated_at).getTime() >= new Date(local.updatedAt).getTime()) {
                  const bv = row.brand_voice || {};
                  const brand: Brand = {
                    id: row.id,
                    ownerId: activeOwnerId,
                    name: row.name,
                    description: row.description || '',
                    logoDataUrl: local?.logoDataUrl,
                    primaryColor: row.colors?.primary || '#1F2933',
                    secondaryColor: row.colors?.secondary || '#F8F7F4',
                    accentColor: row.colors?.accent || '#2F5D50',
                    headingFont: row.typography?.headingFont || 'Playfair Display',
                    bodyFont: row.typography?.bodyFont || 'Plus Jakarta Sans',
                    toneOfVoice: bv.toneOfVoice || 'Calm, confident, educational',
                    targetAudience: bv.targetAudience || 'Founders, marketers, and creators',
                    visualGuidelines: bv.visualGuidelines || '',
                    handle: bv.handle || undefined,
                    niche: bv.niche || undefined,
                    products: Array.isArray(bv.products) ? bv.products : undefined,
                    forbiddenWords: Array.isArray(bv.forbiddenWords) ? bv.forbiddenWords : undefined,
                    contentPillars: Array.isArray(bv.contentPillars) ? bv.contentPillars : undefined,
                    defaultTemplateId: bv.defaultTemplateId || undefined,
                    footerText: bv.footerText || undefined,
                    customWritingStyle: bv.customWritingStyle || undefined,
                    createdAt: row.created_at,
                    updatedAt: row.updated_at,
                  };
                  mergedMap.set(brand.id, brand);
                  brandsToPut.push(brand);
                }
              }
              if (brandsToPut.length > 0) {
                await db.brands.bulkPut(brandsToPut);
              }

              // Migrate edited starter brand to a unique user-owned ID and back up unsynced local brands
              for (const local of scopedLocal) {
                if (cloudIds.has(local.id)) continue;
                if (local.id === STARTER_BRAND_ID) {
                  if (local.updatedAt !== STARTER_BRAND_UPDATED_AT) {
                    const newId = createId('brand');
                    const migrated: Brand = {
                      ...local,
                      id: newId,
                      ownerId: activeOwnerId,
                    };
                    await db.brands.delete(STARTER_BRAND_ID);
                    await db.brands.put(migrated);
                    mergedMap.delete(STARTER_BRAND_ID);
                    mergedMap.set(newId, migrated);
                    if (nextStoredActiveId === STARTER_BRAND_ID) {
                      nextStoredActiveId = newId;
                      writeStoredActiveBrandId(activeOwnerId, newId);
                    }
                    void pushBrandToCloud(migrated);
                  } else if (cloudIds.size > 0) {
                    mergedMap.delete(STARTER_BRAND_ID);
                  }
                } else {
                  void pushBrandToCloud(local);
                }
              }
            }
          }
        } catch {
          // Fallback cleanly to local list
        }
      }

      const list = Array.from(mergedMap.values()).sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );
      const validActiveId =
        nextStoredActiveId && list.some((b) => b.id === nextStoredActiveId) ? nextStoredActiveId : null;
      if (nextStoredActiveId && !validActiveId) {
        writeStoredActiveBrandId(activeOwnerId, null);
      }
      set({ brands: list, activeBrandId: validActiveId, loading: false });
    });
  },

  setActiveBrandId: (id) => {
    const activeOwnerId = localPrefs.ensureWorkspaceUserId(localPrefs.getDisplayName() || 'Creator');
    const cleanId = id && get().brands.some((b) => b.id === id) ? id : null;
    writeStoredActiveBrandId(activeOwnerId, cleanId);
    set({ activeBrandId: cleanId });
  },

  getActiveBrand: () => {
    const { brands, activeBrandId } = get();
    if (!activeBrandId) return null;
    return brands.find((b) => b.id === activeBrandId) || null;
  },

  createBrand: async (input) => {
    const activeOwnerId = localPrefs.ensureWorkspaceUserId(localPrefs.getDisplayName() || 'Creator');
    const now = new Date().toISOString();
    const brand: Brand = {
      ...input,
      ownerId: activeOwnerId,
      id: createId('brand'),
      createdAt: now,
      updatedAt: now,
    };
    await db.brands.put(brand);
    set((s) => ({ brands: [brand, ...s.brands] }));
    void pushBrandToCloud(brand);
    return brand;
  },

  updateBrand: async (id, patch) => {
    const existing = get().brands.find((b) => b.id === id) || (await db.brands.get(id));
    if (!existing) return;
    const activeOwnerId = localPrefs.ensureWorkspaceUserId(localPrefs.getDisplayName() || 'Creator');
    const now = new Date().toISOString();

    if (id === STARTER_BRAND_ID) {
      const newId = createId('brand');
      const updated: Brand = {
        ...existing,
        ...patch,
        id: newId,
        ownerId: activeOwnerId,
        updatedAt: now,
      };
      await db.brands.delete(STARTER_BRAND_ID);
      await db.brands.put(updated);
      set((s) => {
        const nextActive = s.activeBrandId === STARTER_BRAND_ID ? newId : s.activeBrandId;
        if (s.activeBrandId === STARTER_BRAND_ID) {
          writeStoredActiveBrandId(activeOwnerId, newId);
        }
        return {
          brands: s.brands.map((b) => (b.id === STARTER_BRAND_ID ? updated : b)),
          activeBrandId: nextActive,
        };
      });
      void pushBrandToCloud(updated);
      return;
    }

    const updated: Brand = {
      ...existing,
      ...patch,
      ownerId: existing.ownerId || activeOwnerId,
      updatedAt: now,
    };
    await db.brands.put(updated);
    set((s) => ({
      brands: s.brands.map((b) => (b.id === id ? updated : b)),
    }));
    void pushBrandToCloud(updated);
  },

  duplicateBrand: async (id) => {
    const existing = get().brands.find((b) => b.id === id) || (await db.brands.get(id));
    if (!existing) return null;
    const activeOwnerId = localPrefs.ensureWorkspaceUserId(localPrefs.getDisplayName() || 'Creator');
    const now = new Date().toISOString();
    const copy: Brand = {
      ...existing,
      ownerId: activeOwnerId,
      id: createId('brand'),
      name: `${existing.name} (Copy)`,
      createdAt: now,
      updatedAt: now,
    };
    await db.brands.put(copy);
    set((s) => ({ brands: [copy, ...s.brands] }));
    void pushBrandToCloud(copy);
    return copy;
  },

  deleteBrand: async (id) => {
    const activeOwnerId = localPrefs.ensureWorkspaceUserId(localPrefs.getDisplayName() || 'Creator');
    await db.brands.delete(id);
    set((s) => {
      const nextActive = s.activeBrandId === id ? null : s.activeBrandId;
      if (s.activeBrandId === id) {
        writeStoredActiveBrandId(activeOwnerId, null);
      }
      return {
        brands: s.brands.filter((b) => b.id !== id),
        activeBrandId: nextActive,
      };
    });

    if (isSupabaseConfigured()) {
      try {
        const client = getSupabaseClient();
        const { user } = await ensureAnonymousSession();
        if (client && user) {
          await client.from('brands').delete().eq('id', id).eq('owner_id', user.id);
        }
      } catch {
        // Ignore cloud delete error
      }
    }
  },

  getBrandById: (id) => {
    if (!id) return undefined;
    return get().brands.find((b) => b.id === id);
  },
}));
