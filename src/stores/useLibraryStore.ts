import { create } from 'zustand';
import { db } from '@/services/storage/db';
import { ensureStarterSeedData } from '@/services/storage/seedData';
import type { ContentLibraryCategory, ContentLibraryItem } from '@/types/domain';
import { createId } from '@/utils/id';

interface LibraryState {
  items: ContentLibraryItem[];
  loading: boolean;
  loadItems: () => Promise<void>;
  addItem: (input: {
    category: ContentLibraryCategory;
    title: string;
    content: string;
    tags?: string[];
    platform?: string;
  }) => Promise<ContentLibraryItem>;
  updateItem: (id: string, patch: Partial<ContentLibraryItem>) => Promise<void>;
  deleteItem: (id: string) => Promise<void>;
}

export const useLibraryStore = create<LibraryState>((set, get) => ({
  items: [],
  loading: false,

  loadItems: async () => {
    set({ loading: true });
    await ensureStarterSeedData();
    const rows = await db.contentLibrary.orderBy('updatedAt').reverse().toArray();
    set({ items: rows, loading: false });
  },

  addItem: async (input) => {
    const now = new Date().toISOString();
    const item: ContentLibraryItem = {
      id: createId('lib'),
      category: input.category,
      title: input.title.trim() || 'Untitled Entry',
      content: input.content.trim(),
      tags: input.tags || [],
      platform: input.platform,
      createdAt: now,
      updatedAt: now,
    };
    await db.contentLibrary.put(item);
    set((s) => ({ items: [item, ...s.items] }));
    return item;
  },

  updateItem: async (id, patch) => {
    const existing = get().items.find((i) => i.id === id) || (await db.contentLibrary.get(id));
    if (!existing) return;
    const updated: ContentLibraryItem = {
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    await db.contentLibrary.put(updated);
    set((s) => ({
      items: s.items.map((i) => (i.id === id ? updated : i)),
    }));
  },

  deleteItem: async (id) => {
    await db.contentLibrary.delete(id);
    set((s) => ({ items: s.items.filter((i) => i.id !== id) }));
  },
}));
