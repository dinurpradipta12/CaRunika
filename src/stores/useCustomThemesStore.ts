import { create } from 'zustand';
import { BUILT_IN_TEMPLATES } from '@/constants/templates';
import {
  deletePrivateCustomTheme,
  listPrivateCustomThemes,
  savePrivateCustomTheme,
} from '@/services/themes/customThemeService';
import type { CarouselTemplate } from '@/types/domain';

interface CustomThemesStoreState {
  customThemes: CarouselTemplate[];
  loading: boolean;
  hydrated: boolean;
  loadCustomThemes: () => Promise<void>;
  saveCustomTheme: (template: CarouselTemplate) => Promise<{
    template: CarouselTemplate;
    cloudSynced: boolean;
    compactBytes: number;
    cloudError?: string;
  }>;
  deleteCustomTheme: (id: string) => Promise<void>;
}

export const useCustomThemesStore = create<CustomThemesStoreState>((set) => ({
  customThemes: [],
  loading: false,
  hydrated: false,

  loadCustomThemes: async () => {
    set({ loading: true });
    try {
      const list = await listPrivateCustomThemes();
      set({ customThemes: list, loading: false, hydrated: true });
    } catch {
      set({ loading: false, hydrated: true });
    }
  },

  saveCustomTheme: async (template) => {
    const res = await savePrivateCustomTheme(template);
    set((s) => ({
      customThemes: [
        res.template,
        ...s.customThemes.filter((t) => t.id !== res.template.id),
      ],
      hydrated: true,
    }));
    return res;
  },

  deleteCustomTheme: async (id) => {
    await deletePrivateCustomTheme(id);
    set((s) => ({
      customThemes: s.customThemes.filter((t) => t.id !== id),
    }));
  },
}));

export function findAnyTemplateById(id?: string | null): CarouselTemplate | undefined {
  if (!id) return undefined;
  return (
    useCustomThemesStore.getState().customThemes.find((t) => t.id === id) ||
    BUILT_IN_TEMPLATES.find((t) => t.id === id)
  );
}
