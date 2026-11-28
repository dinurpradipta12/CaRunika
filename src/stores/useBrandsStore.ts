import { create } from 'zustand';
import { db } from '@/services/storage/db';
import { ensureStarterSeedData } from '@/services/storage/seedData';
import type { Brand } from '@/types/domain';
import { createId } from '@/utils/id';

interface BrandsState {
  brands: Brand[];
  loading: boolean;
  loadBrands: () => Promise<void>;
  createBrand: (input: Omit<Brand, 'id' | 'createdAt' | 'updatedAt'>) => Promise<Brand>;
  updateBrand: (id: string, patch: Partial<Brand>) => Promise<void>;
  duplicateBrand: (id: string) => Promise<Brand | null>;
  deleteBrand: (id: string) => Promise<void>;
  getBrandById: (id: string | null | undefined) => Brand | undefined;
}

export const useBrandsStore = create<BrandsState>((set, get) => ({
  brands: [],
  loading: false,

  loadBrands: async () => {
    set({ loading: true });
    await ensureStarterSeedData();
    const list = await db.brands.orderBy('updatedAt').reverse().toArray();
    set({ brands: list, loading: false });
  },

  createBrand: async (input) => {
    const now = new Date().toISOString();
    const brand: Brand = {
      ...input,
      id: createId('brand'),
      createdAt: now,
      updatedAt: now,
    };
    await db.brands.put(brand);
    set((s) => ({ brands: [brand, ...s.brands] }));
    return brand;
  },

  updateBrand: async (id, patch) => {
    const existing = get().brands.find((b) => b.id === id) || (await db.brands.get(id));
    if (!existing) return;
    const updated: Brand = {
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    await db.brands.put(updated);
    set((s) => ({
      brands: s.brands.map((b) => (b.id === id ? updated : b)),
    }));
  },

  duplicateBrand: async (id) => {
    const existing = get().brands.find((b) => b.id === id) || (await db.brands.get(id));
    if (!existing) return null;
    const now = new Date().toISOString();
    const copy: Brand = {
      ...existing,
      id: createId('brand'),
      name: `${existing.name} (Copy)`,
      createdAt: now,
      updatedAt: now,
    };
    await db.brands.put(copy);
    set((s) => ({ brands: [copy, ...s.brands] }));
    return copy;
  },

  deleteBrand: async (id) => {
    await db.brands.delete(id);
    set((s) => ({ brands: s.brands.filter((b) => b.id !== id) }));
  },

  getBrandById: (id) => {
    if (!id) return undefined;
    return get().brands.find((b) => b.id === id);
  },
}));
