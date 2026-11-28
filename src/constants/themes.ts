import type { AppThemeId, CustomThemeTokens } from '@/types/settings';

export interface AppThemePreset {
  id: Exclude<AppThemeId, 'custom'>;
  name: string;
  description: string;
  preview: {
    bg: string;
    surface: string;
    accent: string;
    text: string;
  };
}

export const APP_THEME_PRESETS: AppThemePreset[] = [
  {
    id: 'light',
    name: 'Light',
    description: 'Crisp high-contrast studio white with clean slate typography.',
    preview: { bg: '#FFFFFF', surface: '#F6F7F9', accent: '#1F2937', text: '#111827' },
  },
  {
    id: 'dark',
    name: 'Dark',
    description: 'Focused low-glare studio navy dark mode with soft blue accents.',
    preview: { bg: '#0D131D', surface: '#141C2B', accent: '#A9C6FF', text: '#F3F6FA' },
  },
  {
    id: 'soft-white',
    name: 'Soft White',
    description: 'Editorial Paper Studio: warm alabaster paper with ink-black contrast.',
    preview: { bg: '#FAF8F4', surface: '#FFFFFF', accent: '#18181B', text: '#18181B' },
  },
  {
    id: 'pastel-white',
    name: 'Pastel White',
    description: 'Airy mint-tinted white workspace inspired by calm productivity tools.',
    preview: { bg: '#F6F8F7', surface: '#FFFFFF', accent: '#4F7B70', text: '#253633' },
  },
  {
    id: 'pastel-purple',
    name: 'Pastel Purple',
    description: 'Soft lavender studio surfaces with refined plum accents.',
    preview: { bg: '#F7F4FB', surface: '#FFFFFF', accent: '#6B4FA2', text: '#2C243B' },
  },
];

export const DEFAULT_CUSTOM_THEME: CustomThemeTokens = {
  appBackground: '#F7F6F2',
  surfacePrimary: '#FFFFFF',
  surfaceSecondary: '#EFECE6',
  textPrimary: '#1E242B',
  textSecondary: '#55606E',
  borderColor: '#E1DDD3',
  accentColor: '#3B665A',
  inputBackground: '#FFFFFF',
  sidebarBackground: '#F3F1EC',
};
