/**
 * Curated Editorial Font Combinations (ported from Arune).
 * Original pairings: Adobe Fonts & Canva font pairing guides, remapped to the
 * Google Fonts already loaded in index.html so they render reliably in Fabric & exports.
 */

export interface FontCombinationItem {
  content: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: 300 | 400 | 500 | 600 | 700 | 800 | 900;
  italic: boolean;
  uppercase: boolean;
  lineHeight: number;
  /** Fabric charSpacing units (1/1000 em) */
  letterSpacing: number;
  width: number;
  height: number;
  /** Offset from slide center on a 1080px wide canvas */
  offsetY: number;
  color?: string;
}

export interface FontCombinationPreset {
  id: string;
  category: 'adobe-10' | 'canva';
  name: string;
  subtitle: string;
  pairingLabel: string;
  badge: string;
  headingFont: string;
  bodyFont: string;
  items: FontCombinationItem[];
}

const pair = (
  id: string,
  category: FontCombinationPreset['category'],
  badge: string,
  name: string,
  subtitle: string,
  headingFont: string,
  bodyFont: string,
  top: Partial<FontCombinationItem> & { content: string },
  bottom: Partial<FontCombinationItem> & { content: string }
): FontCombinationPreset => ({
  id,
  category,
  badge,
  name,
  subtitle,
  pairingLabel: `${headingFont} & ${bodyFont}`,
  headingFont,
  bodyFont,
  items: [
    {
      fontFamily: headingFont,
      fontSize: 120,
      fontWeight: 700,
      italic: false,
      uppercase: false,
      lineHeight: 1.05,
      letterSpacing: 0,
      width: 860,
      height: 150,
      offsetY: -70,
      color: '#111111',
      ...top,
    },
    {
      fontFamily: bodyFont,
      fontSize: 40,
      fontWeight: 500,
      italic: false,
      uppercase: false,
      lineHeight: 1.3,
      letterSpacing: 0,
      width: 760,
      height: 70,
      offsetY: 70,
      color: '#333333',
      ...bottom,
    },
  ],
});

export const FONT_COMBINATIONS: FontCombinationPreset[] = [
  pair('adobe-design-success', 'adobe-10', 'Adobe #1', 'Design Success', 'Serif tebal italic + script lembut',
    'Playfair Display', 'Instrument Serif',
    { content: 'DESIGN', fontWeight: 800, italic: true, uppercase: true, letterSpacing: 50 },
    { content: 'Success', fontSize: 72, italic: true, fontWeight: 400, height: 90, offsetY: 60 }),
  pair('adobe-pairing-styles', 'adobe-10', 'Adobe #2', 'Pairing Styles', 'Geometric sans ultra-bold + italic serif',
    'Montserrat', 'Cormorant Garamond',
    { content: 'PAIRING', fontWeight: 900, uppercase: true, letterSpacing: 40 },
    { content: 'Styles', fontSize: 76, italic: true, fontWeight: 500, height: 95, offsetY: 64 }),
  pair('adobe-beauty-design', 'adobe-10', 'Adobe #3', 'Beauty Design', 'Script elegan di atas Swiss sans',
    'Cormorant Garamond', 'Montserrat',
    { content: 'Beauty', italic: true, fontWeight: 600 },
    { content: 'DESIGN STUDIO', fontSize: 36, fontWeight: 800, uppercase: true, letterSpacing: 400 }),
  pair('adobe-editorial-news', 'adobe-10', 'Adobe #4', 'Editorial News', 'Didone kontras tinggi + sans bersih',
    'Bodoni Moda', 'Plus Jakarta Sans',
    { content: 'The Weekly', fontWeight: 700 },
    { content: 'Edisi khusus kreator konten', fontSize: 36 }),
  pair('adobe-bold-poster', 'adobe-10', 'Adobe #5', 'Bold Poster', 'Condensed display + mono teknikal',
    'Bebas Neue', 'Space Mono',
    { content: 'STOP SCROLLING', fontSize: 150, fontWeight: 400, letterSpacing: 20, height: 170 },
    { content: '// 05 tips yang wajib disimpan', fontSize: 30, fontWeight: 400 }),
  pair('adobe-classic-book', 'adobe-10', 'Adobe #6', 'Classic Book', 'Garamond klasik + sans humanis',
    'EB Garamond', 'DM Sans',
    { content: 'A Quiet Chapter', italic: true, fontWeight: 500, fontSize: 104 },
    { content: 'Cerita kecil tentang memulai lagi', fontSize: 36 }),
  pair('adobe-soft-modern', 'adobe-10', 'Adobe #7', 'Soft Modern', 'Serif optikal lembut + sans modern',
    'Fraunces', 'Manrope',
    { content: 'Slow Living', fontWeight: 600 },
    { content: 'PANDUAN HIDUP LEBIH TENANG', fontSize: 30, fontWeight: 700, uppercase: true, letterSpacing: 300 }),
  pair('adobe-vintage-display', 'adobe-10', 'Adobe #8', 'Vintage Display', 'Fat-face retro + sans geometris',
    'Abril Fatface', 'Quicksand',
    { content: 'Good Vibes', fontWeight: 400 },
    { content: 'koleksi musim ini', fontSize: 40, fontWeight: 600 }),
  pair('canva-astrid', 'canva', 'Canva', 'Astrid Smith', 'Nama personal brand serif + subjudul spasi lebar',
    'Playfair Display', 'Montserrat',
    { content: 'Astrid Smith', fontWeight: 600, italic: true },
    { content: 'CONTENT STRATEGIST', fontSize: 30, fontWeight: 600, uppercase: true, letterSpacing: 500 }),
  pair('canva-cold-smooth', 'canva', 'Canva', 'Cold Smooth & Tasty', 'Display kapital + script ringan',
    'League Spartan', 'Instrument Serif',
    { content: 'COLD BREW', fontWeight: 800, uppercase: true, letterSpacing: 30 },
    { content: 'smooth & tasty', fontSize: 64, italic: true, fontWeight: 400, height: 85, offsetY: 64 }),
  pair('canva-xocolat', 'canva', 'Canva', 'The Xocolat Atelier', 'Luxury serif + sans kecil berjarak',
    'Cormorant Garamond', 'DM Sans',
    { content: 'Xocolat', fontWeight: 700, fontSize: 130, height: 160 },
    { content: 'THE ATELIER • EST. 2026', fontSize: 28, fontWeight: 600, uppercase: true, letterSpacing: 400 }),
  pair('canva-refresco', 'canva', 'Canva', 'Refresco', 'Sans tebal playful + body ramah',
    'Plus Jakarta Sans', 'Quicksand',
    { content: 'Refresco!', fontWeight: 800 },
    { content: 'Minuman segar untuk harimu', fontSize: 40, fontWeight: 600 }),
];
