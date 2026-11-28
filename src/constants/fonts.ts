import type { FontRecord } from '@/types/domain';
import type { KeyboardShortcutMap } from '@/types/settings';

export const BUILT_IN_FONTS: Omit<FontRecord, 'createdAt'>[] = [
  { id: 'gf-manrope', name: 'Manrope', family: 'Manrope', category: 'Google Sans', format: 'google' },
  { id: 'gf-plus-jakarta', name: 'Plus Jakarta Sans', family: 'Plus Jakarta Sans', category: 'Google Sans', format: 'google' },
  { id: 'gf-inter', name: 'Inter', family: 'Inter', category: 'Google Sans', format: 'google' },
  { id: 'gf-dm-sans', name: 'DM Sans', family: 'DM Sans', category: 'Google Sans', format: 'google' },
  { id: 'gf-montserrat', name: 'Montserrat', family: 'Montserrat', category: 'Google Sans', format: 'google' },
  { id: 'gf-league-spartan', name: 'League Spartan', family: 'League Spartan', category: 'Google Sans', format: 'google' },
  { id: 'gf-quicksand', name: 'Quicksand', family: 'Quicksand', category: 'Google Sans', format: 'google' },
  { id: 'gf-bebas-neue', name: 'Bebas Neue', family: 'Bebas Neue', category: 'Google Sans', format: 'google' },
  { id: 'gf-space-mono', name: 'Space Mono', family: 'Space Mono', category: 'Google Sans', format: 'google' },
  { id: 'gf-playfair', name: 'Playfair Display', family: 'Playfair Display', category: 'Google Editorial', format: 'google' },
  { id: 'gf-cormorant', name: 'Cormorant Garamond', family: 'Cormorant Garamond', category: 'Google Editorial', format: 'google' },
  { id: 'gf-eb-garamond', name: 'EB Garamond', family: 'EB Garamond', category: 'Google Editorial', format: 'google' },
  { id: 'gf-instrument', name: 'Instrument Serif', family: 'Instrument Serif', category: 'Google Editorial', format: 'google' },
  { id: 'gf-fraunces', name: 'Fraunces', family: 'Fraunces', category: 'Google Editorial', format: 'google' },
  { id: 'gf-bodoni', name: 'Bodoni Moda', family: 'Bodoni Moda', category: 'Google Editorial', format: 'google' },
  { id: 'gf-abril', name: 'Abril Fatface', family: 'Abril Fatface', category: 'Google Editorial', format: 'google' },
];

export interface FontPairingPreset {
  id: string;
  name: string;
  headingFont: string;
  bodyFont: string;
  vibe: string;
}

export const FONT_PAIRING_PRESETS: FontPairingPreset[] = [
  { id: 'pair-minimalis-manrope', name: 'Minimalis Manrope', headingFont: 'Manrope', bodyFont: 'Manrope', vibe: 'Clean architectural Scandi deck' },
  { id: 'pair-editorial-calm', name: 'Editorial Calm', headingFont: 'Playfair Display', bodyFont: 'Plus Jakarta Sans', vibe: 'Refined magazine clarity' },
  { id: 'pair-swiss-studio', name: 'Swiss Studio', headingFont: 'Plus Jakarta Sans', bodyFont: 'Inter', vibe: 'Minimal modern SaaS & product' },
  { id: 'pair-literary', name: 'Literary Essay', headingFont: 'Cormorant Garamond', bodyFont: 'DM Sans', vibe: 'Soft storytelling & essays' },
  { id: 'pair-bold-headline', name: 'Bold Impact', headingFont: 'League Spartan', bodyFont: 'Inter', vibe: 'Sharp educational & listicles' },
  { id: 'pair-retro-warm', name: 'Warm Narrative', headingFont: 'Fraunces', bodyFont: 'Plus Jakarta Sans', vibe: 'Humanist brand voice' },
  { id: 'pair-tech-data', name: 'Data & Tech', headingFont: 'Space Mono', bodyFont: 'Inter', vibe: 'Analytical metrics & insights' },
];

export const DEFAULT_SHORTCUTS: KeyboardShortcutMap = {
  undo: 'Mod+Z',
  redo: 'Mod+Shift+Z',
  copy: 'Mod+C',
  paste: 'Mod+V',
  duplicate: 'Mod+D',
  delete: 'Backspace',
  save: 'Mod+S',
};
