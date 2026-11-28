import type { Brand, ContentLibraryItem } from '@/types/domain';
import { db } from './db';

export const DEFAULT_STARTER_BRANDS: Brand[] = [
  {
    id: 'brand-arune-editorial',
    name: 'Editorial Studio',
    primaryColor: '#1F2933',
    secondaryColor: '#F4F1EA',
    accentColor: '#2F5D50',
    headingFont: 'Playfair Display',
    bodyFont: 'Plus Jakarta Sans',
    toneOfVoice: 'Calm, authoritative, crisp, and practical',
    targetAudience: 'Founders, marketers, creators, and knowledge workers',
    description: 'Clean magazine-inspired visual identity with generous whitespace and disciplined serif/sans pairing.',
    visualGuidelines: 'Use light paper backgrounds (#F8F7F4 or #FFFFFF), dark charcoal typography (#1F2933), and sage forest accent (#2F5D50) sparingly for emphasis.',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

export const DEFAULT_STARTER_LIBRARY: ContentLibraryItem[] = [
  {
    id: 'lib-hook-1',
    category: 'Hooks',
    title: 'Reporting Bukan Sekadar Angka',
    content: 'Reporting bukan sekadar screenshot dashboard—ini cara membacanya agar tim paham arah berikutnya.',
    tags: ['marketing', 'reporting', 'curiosity'],
    platform: 'Instagram',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'lib-hook-2',
    category: 'Hooks',
    title: 'Contrarian Design Hook',
    content: 'Carousel yang terlalu rapi kadang justru lebih sulit dibaca. Ini 3 hal yang sebenarnya membuat orang berhenti scroll.',
    tags: ['design', 'contrarian', 'carousel'],
    platform: 'Instagram',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'lib-cta-1',
    category: 'CTAs',
    title: 'Save & Apply CTA',
    content: 'Simpan carousel ini sebagai checklist sebelum menyusun konten atau laporan berikutnya, lalu bagikan ke tim Anda.',
    tags: ['save', 'share', 'educational'],
    platform: 'Instagram',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'lib-storyline-1',
    category: 'Storylines',
    title: '8-Slide Educational Framework',
    content: '1. Cover Hook\n2. Problem Statement\n3. Why It Matters\n4. Core Pillar #1\n5. Core Pillar #2\n6. Real Example\n7. Actionable Checklist\n8. Closing CTA',
    tags: ['framework', 'educational'],
    platform: 'LinkedIn',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'lib-quote-1',
    category: 'Quotes',
    title: 'Clarity Over Complexity',
    content: 'Kejelasan mengalahkan kerumitan. Satu ide kuat per slide selalu lebih diingat daripada sepuluh paragraf padat.',
    tags: ['writing', 'clarity'],
    platform: 'Instagram',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

let seededOnce = false;

export async function ensureStarterSeedData(): Promise<void> {
  if (seededOnce) return;
  seededOnce = true;
  try {
    const brandCount = await db.brands.count();
    if (brandCount === 0) {
      await db.brands.bulkPut(DEFAULT_STARTER_BRANDS);
    }
    const libCount = await db.contentLibrary.count();
    if (libCount === 0) {
      await db.contentLibrary.bulkPut(DEFAULT_STARTER_LIBRARY);
    }
  } catch (err) {
    if (import.meta.env.DEV) {
      console.warn('Starter seed check skipped:', err);
    }
  }
}
