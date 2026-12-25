import { BUILT_IN_FONTS } from '@/constants/fonts';
import { db } from '@/services/storage/db';
import type { FontFormat, FontRecord } from '@/types/domain';
import { createId } from '@/utils/id';

const injectedFontFamilies = new Set<string>();
const loadedFontSignatures = new Map<string, string>();
const fontBlobUrlCache = new Map<string, string>();
let hydrateInFlight: Promise<FontRecord[]> | null = null;

function dataUrlToObjectUrl(sig: string, dataUrl: string): string {
  const cached = fontBlobUrlCache.get(sig);
  if (cached) return cached;
  if (!dataUrl.startsWith('data:') || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return dataUrl;
  }
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx < 0) return dataUrl;
    const meta = dataUrl.slice(5, commaIdx);
    const mimeMatch = meta.match(/^([^;]+)/);
    const mime = mimeMatch ? mimeMatch[1] : 'font/ttf';
    const isBase64 = /;base64/i.test(meta);
    const raw = dataUrl.slice(commaIdx + 1);
    const bytes = isBase64 ? atob(raw) : decodeURIComponent(raw);
    const buf = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i++) {
      buf[i] = bytes.charCodeAt(i);
    }
    const objUrl = URL.createObjectURL(new Blob([buf], { type: mime }));
    fontBlobUrlCache.set(sig, objUrl);
    return objUrl;
  } catch {
    return dataUrl;
  }
}
const dynamicGoogleFonts = new Map<string, FontRecord>();

const FONT_SIMILARITY_MAP: Record<
  string,
  { family: string; category: 'Google Sans' | 'Google Editorial' }
> = {
  // Commercial / Apple / System Sans -> Google Sans closest match
  'sf pro': { family: 'Inter', category: 'Google Sans' },
  'sf pro display': { family: 'Inter', category: 'Google Sans' },
  'sf pro text': { family: 'Inter', category: 'Google Sans' },
  'sf compact': { family: 'Inter', category: 'Google Sans' },
  'san francisco': { family: 'Inter', category: 'Google Sans' },
  'helvetica': { family: 'Inter', category: 'Google Sans' },
  'helvetica neue': { family: 'Inter', category: 'Google Sans' },
  'neue haas grotesk': { family: 'Inter', category: 'Google Sans' },
  'arial': { family: 'Inter', category: 'Google Sans' },
  'segoe ui': { family: 'Inter', category: 'Google Sans' },
  'roboto': { family: 'Roboto', category: 'Google Sans' },
  'proxima nova': { family: 'Montserrat', category: 'Google Sans' },
  'gotham': { family: 'Montserrat', category: 'Google Sans' },
  'gotham rounded': { family: 'Quicksand', category: 'Google Sans' },
  'futura': { family: 'Jost', category: 'Google Sans' },
  'futura pt': { family: 'Jost', category: 'Google Sans' },
  'avenir': { family: 'Nunito Sans', category: 'Google Sans' },
  'avenir next': { family: 'Nunito Sans', category: 'Google Sans' },
  'circular': { family: 'Plus Jakarta Sans', category: 'Google Sans' },
  'circular std': { family: 'Plus Jakarta Sans', category: 'Google Sans' },
  'gilroy': { family: 'Plus Jakarta Sans', category: 'Google Sans' },
  'satoshi': { family: 'Plus Jakarta Sans', category: 'Google Sans' },
  'aeonik': { family: 'Plus Jakarta Sans', category: 'Google Sans' },
  'sohne': { family: 'DM Sans', category: 'Google Sans' },
  'söhne': { family: 'DM Sans', category: 'Google Sans' },
  'graphik': { family: 'DM Sans', category: 'Google Sans' },
  'gt america': { family: 'DM Sans', category: 'Google Sans' },
  'aktiv grotesk': { family: 'DM Sans', category: 'Google Sans' },
  'suisse intl': { family: 'Inter', category: 'Google Sans' },
  'cabinet grotesk': { family: 'Space Grotesk', category: 'Google Sans' },
  'clash display': { family: 'Syne', category: 'Google Sans' },
  'monument extended': { family: 'Syne', category: 'Google Sans' },
  'druk': { family: 'Anton', category: 'Google Sans' },
  'impact': { family: 'Anton', category: 'Google Sans' },
  'din': { family: 'Barlow Condensed', category: 'Google Sans' },
  'din condensed': { family: 'Barlow Condensed', category: 'Google Sans' },
  'bebas': { family: 'Bebas Neue', category: 'Google Sans' },
  'trebuchet ms': { family: 'Outfit', category: 'Google Sans' },
  'verdana': { family: 'Open Sans', category: 'Google Sans' },
  'courier new': { family: 'Space Mono', category: 'Google Sans' },
  'monaco': { family: 'JetBrains Mono', category: 'Google Sans' },
  // Commercial / System Serif -> Google Editorial closest match
  'garamond': { family: 'EB Garamond', category: 'Google Editorial' },
  'adobe garamond': { family: 'EB Garamond', category: 'Google Editorial' },
  'didot': { family: 'Bodoni Moda', category: 'Google Editorial' },
  'bodoni': { family: 'Bodoni Moda', category: 'Google Editorial' },
  'bodoni 72': { family: 'Bodoni Moda', category: 'Google Editorial' },
  'times new roman': { family: 'Libre Baskerville', category: 'Google Editorial' },
  'georgia': { family: 'Libre Baskerville', category: 'Google Editorial' },
  'baskerville': { family: 'Libre Baskerville', category: 'Google Editorial' },
  'palatino': { family: 'Lora', category: 'Google Editorial' },
  'canela': { family: 'Cormorant Garamond', category: 'Google Editorial' },
  'editorial new': { family: 'Cormorant Garamond', category: 'Google Editorial' },
  'pp editorial new': { family: 'Cormorant Garamond', category: 'Google Editorial' },
  'caslon': { family: 'Cormorant Garamond', category: 'Google Editorial' },
  'recoleta': { family: 'Fraunces', category: 'Google Editorial' },
  'cooper black': { family: 'Fraunces', category: 'Google Editorial' },
  // Direct popular Google Fonts (case-normalized)
  'manrope': { family: 'Manrope', category: 'Google Sans' },
  'plus jakarta sans': { family: 'Plus Jakarta Sans', category: 'Google Sans' },
  'inter': { family: 'Inter', category: 'Google Sans' },
  'dm sans': { family: 'DM Sans', category: 'Google Sans' },
  'montserrat': { family: 'Montserrat', category: 'Google Sans' },
  'league spartan': { family: 'League Spartan', category: 'Google Sans' },
  'quicksand': { family: 'Quicksand', category: 'Google Sans' },
  'bebas neue': { family: 'Bebas Neue', category: 'Google Sans' },
  'space mono': { family: 'Space Mono', category: 'Google Sans' },
  'space grotesk': { family: 'Space Grotesk', category: 'Google Sans' },
  'syne': { family: 'Syne', category: 'Google Sans' },
  'outfit': { family: 'Outfit', category: 'Google Sans' },
  'sora': { family: 'Sora', category: 'Google Sans' },
  'poppins': { family: 'Poppins', category: 'Google Sans' },
  'jost': { family: 'Jost', category: 'Google Sans' },
  'nunito sans': { family: 'Nunito Sans', category: 'Google Sans' },
  'open sans': { family: 'Open Sans', category: 'Google Sans' },
  'bricolage grotesque': { family: 'Bricolage Grotesque', category: 'Google Sans' },
  'oswald': { family: 'Oswald', category: 'Google Sans' },
  'anton': { family: 'Anton', category: 'Google Sans' },
  'archivo': { family: 'Archivo', category: 'Google Sans' },
  'barlow condensed': { family: 'Barlow Condensed', category: 'Google Sans' },
  'jetbrains mono': { family: 'JetBrains Mono', category: 'Google Sans' },
  'playfair display': { family: 'Playfair Display', category: 'Google Editorial' },
  'cormorant garamond': { family: 'Cormorant Garamond', category: 'Google Editorial' },
  'eb garamond': { family: 'EB Garamond', category: 'Google Editorial' },
  'instrument serif': { family: 'Instrument Serif', category: 'Google Editorial' },
  'fraunces': { family: 'Fraunces', category: 'Google Editorial' },
  'bodoni moda': { family: 'Bodoni Moda', category: 'Google Editorial' },
  'abril fatface': { family: 'Abril Fatface', category: 'Google Editorial' },
  'lora': { family: 'Lora', category: 'Google Editorial' },
  'merriweather': { family: 'Merriweather', category: 'Google Editorial' },
  'dm serif display': { family: 'DM Serif Display', category: 'Google Editorial' },
  'libre baskerville': { family: 'Libre Baskerville', category: 'Google Editorial' },
  'shantell sans': { family: 'Shantell Sans', category: 'Google Sans' },
  'caveat': { family: 'Caveat', category: 'Google Editorial' },
  'kalam': { family: 'Kalam', category: 'Google Sans' },
  'patrick hand': { family: 'Patrick Hand', category: 'Google Sans' },
};

export function resolveMatchingGoogleFont(rawFamily: string): {
  family: string;
  matchedFrom?: string;
  category: 'Google Sans' | 'Google Editorial';
} {
  const cleaned = rawFamily.replace(/['"]/g, '').split(',')[0].trim();
  if (!cleaned) {
    return { family: 'Plus Jakarta Sans', category: 'Google Sans' };
  }
  const key = cleaned.toLowerCase();
  const mapped = FONT_SIMILARITY_MAP[key];
  if (mapped) {
    return {
      family: mapped.family,
      matchedFrom:
        mapped.family.toLowerCase() !== key ? cleaned : undefined,
      category: mapped.category,
    };
  }

  // Fallback heuristics for unknown proprietary font names
  if (/(serif|garamond|bodoni|didot|caslon|baskerville|editorial|times)/i.test(cleaned)) {
    return {
      family: 'Playfair Display',
      matchedFrom: cleaned,
      category: 'Google Editorial',
    };
  }
  if (/(mono|code|console|typewriter)/i.test(cleaned)) {
    return {
      family: 'Space Mono',
      matchedFrom: cleaned,
      category: 'Google Sans',
    };
  }
  if (/(condensed|display|poster|black|heavy|grotesk|grotesque)/i.test(cleaned)) {
    return {
      family: 'Space Grotesk',
      matchedFrom: cleaned,
      category: 'Google Sans',
    };
  }

  // Assume valid Google Font name in Title Case and load dynamically
  return {
    family: cleaned,
    category: 'Google Sans',
  };
}

export async function ensureGoogleFontLoaded(rawFamily: string): Promise<string> {
  const cleanRaw = rawFamily.replace(/['"]/g, '').split(',')[0].trim();
  if (!cleanRaw) return 'Plus Jakarta Sans';

  // Keep user-uploaded @font-face font as-is if already registered
  if (injectedFontFamilies.has(cleanRaw.toLowerCase())) {
    return cleanRaw;
  }

  const resolved = resolveMatchingGoogleFont(cleanRaw);
  const family = resolved.family;
  const key = family.toLowerCase();

  if (!dynamicGoogleFonts.has(key)) {
    dynamicGoogleFonts.set(key, {
      id: `gf-dyn-${key.replace(/[^a-z0-9]+/g, '-')}`,
      name: family,
      family,
      category: resolved.category,
      format: 'google',
      createdAt: '2026-01-01T00:00:00.000Z',
    });
  }

  if (typeof document === 'undefined') {
    return family;
  }

  const builtInSet = new Set(BUILT_IN_FONTS.map((f) => f.family.toLowerCase()));
  if (!builtInSet.has(key)) {
    const linkId = `cs-gf-${key.replace(/[^a-z0-9]+/g, '-')}`;
    if (!document.getElementById(linkId)) {
      const encoded = encodeURIComponent(family).replace(/%20/g, '+');
      const link = document.createElement('link');
      link.id = linkId;
      link.rel = 'stylesheet';
      link.href = `https://fonts.googleapis.com/css2?family=${encoded}:ital,wght@0,400;0,500;0,600;0,700;0,800;1,400&display=swap`;
      document.head.appendChild(link);
    }
  }

  if (document.fonts && typeof document.fonts.load === 'function') {
    try {
      await Promise.race([
        document.fonts.load(`600 32px "${family}"`),
        new Promise<void>((resolve) => setTimeout(resolve, 1200)),
      ]);
    } catch {
      // Ignore network/font readiness timeouts
    }
  }

  return family;
}

const CANDIDATE_SYSTEM_FONTS = [
  'Didot',
  'Baskerville',
  'Bodoni 72',
  'Georgia',
  'Garamond',
  'Palatino',
  'Helvetica Neue',
  'Helvetica',
  'Avenir Next',
  'Futura',
  'Gill Sans',
  'Optima',
  'SF Pro Display',
  'Arial',
  'Verdana',
  'Courier New',
];

export function injectCustomFontStyle(record: FontRecord): Promise<void> {
  if (typeof document === 'undefined' || !record.dataUrl) return Promise.resolve();
  const key = record.family.toLowerCase();
  const styleId = `cs-font-${key.replace(/[^a-z0-9]+/g, '-')}`;
  const sig = `${record.id}:${record.dataUrl.length}:${record.dataUrl.slice(0, 48)}`;

  if (loadedFontSignatures.get(key) === sig && document.getElementById(styleId)) {
    return Promise.resolve();
  }

  const existing = document.getElementById(styleId);
  if (existing) existing.remove();

  const formatHint =
    record.format === 'ttf'
      ? 'truetype'
      : record.format === 'otf'
        ? 'opentype'
        : record.format === 'woff2'
          ? 'woff2'
          : 'woff';

  const safeFamily = record.family.replace(/'/g, "\\'");
  const fontSrc = dataUrlToObjectUrl(sig, record.dataUrl);

  const style = document.createElement('style');
  style.id = styleId;
  style.textContent = `
    @font-face {
      font-family: '${safeFamily}';
      src: url('${fontSrc}') format('${formatHint}');
      font-weight: 100 900;
      font-style: normal;
      font-display: block;
    }
    @font-face {
      font-family: '${safeFamily}';
      src: url('${fontSrc}') format('${formatHint}');
      font-weight: 400;
      font-style: normal;
      font-display: block;
    }
    @font-face {
      font-family: '${safeFamily}';
      src: url('${fontSrc}') format('${formatHint}');
      font-weight: 700;
      font-style: normal;
      font-display: block;
    }
    @font-face {
      font-family: '${safeFamily}';
      src: url('${fontSrc}') format('${formatHint}');
      font-weight: 800;
      font-style: normal;
      font-display: block;
    }
  `;
  document.head.appendChild(style);
  injectedFontFamilies.add(key);
  loadedFontSignatures.set(key, sig);

  if (typeof FontFace !== 'undefined') {
    const loadWeight = (weight: string) => {
      const face = new FontFace(record.family, `url("${fontSrc}")`, {
        weight,
        style: 'normal',
      });
      return face.load().then((loaded) => {
        document.fonts.add(loaded);
      });
    };
    try {
      return loadWeight('100 900').catch(() =>
        Promise.allSettled([loadWeight('400'), loadWeight('700'), loadWeight('800')]).then(
          () => undefined
        )
      );
    } catch {
      // CSS @font-face style tag remains active fallback
    }
  }
  return Promise.resolve();
}

export function isSystemFontAvailable(fontFamily: string): boolean {
  if (typeof document === 'undefined') return false;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  const sample = 'mmmmmmmmmmlliWW1234567890';
  const bases = ['monospace', 'sans-serif', 'serif'];
  const baseWidths = bases.map((b) => {
    ctx.font = `72px ${b}`;
    return ctx.measureText(sample).width;
  });

  return bases.some((b, i) => {
    ctx.font = `72px "${fontFamily}", ${b}`;
    return ctx.measureText(sample).width !== baseWidths[i];
  });
}

export async function detectLocalComputerFonts(): Promise<FontRecord[]> {
  const found: string[] = [];

  if (typeof window !== 'undefined') {
    const win = window as unknown as {
      queryLocalFonts?: () => Promise<Array<{ family?: string }>>;
    };
    if (typeof win.queryLocalFonts === 'function') {
      try {
        const list = await win.queryLocalFonts();
        list.forEach((entry) => {
          if (entry.family) found.push(entry.family.trim());
        });
      } catch {
        // permission denied or unsupported — fall back to probe
      }
    }
  }

  for (const fam of CANDIDATE_SYSTEM_FONTS) {
    if (isSystemFontAvailable(fam)) {
      found.push(fam);
    }
  }

  const unique = Array.from(new Set(found)).sort((a, b) => a.localeCompare(b));
  return unique.map((family) => ({
    id: `sys-${family.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    name: family,
    family,
    category: 'Local System',
    format: 'system',
    createdAt: new Date().toISOString(),
  }));
}

export async function hydrateUploadedFonts(): Promise<FontRecord[]> {
  if (hydrateInFlight) return hydrateInFlight;
  hydrateInFlight = (async () => {
    const records = await db.fonts.toArray();
    const loadPromises = records
      .filter((rec) => Boolean(rec.dataUrl))
      .map((rec) => injectCustomFontStyle(rec));
    if (loadPromises.length > 0) {
      await Promise.allSettled(loadPromises);
    }
    return records;
  })().finally(() => {
    hydrateInFlight = null;
  });
  return hydrateInFlight;
}

export async function getAllAvailableFonts(includeSystemProbe = false): Promise<FontRecord[]> {
  const uploaded = await hydrateUploadedFonts();
  const builtIn: FontRecord[] = BUILT_IN_FONTS.map((f) => ({
    ...f,
    createdAt: '2026-01-01T00:00:00.000Z',
  }));
  const system = includeSystemProbe ? await detectLocalComputerFonts() : [];

  const byFamily = new Map<string, FontRecord>();
  for (const font of [...uploaded, ...builtIn, ...Array.from(dynamicGoogleFonts.values()), ...system]) {
    const key = font.family.toLowerCase();
    if (!byFamily.has(key)) {
      byFamily.set(key, font);
    }
  }
  return Array.from(byFamily.values());
}

export async function uploadCustomFontFile(
  file: File,
  customName?: string,
  licenseNote?: string
): Promise<FontRecord> {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (!['ttf', 'otf', 'woff', 'woff2'].includes(ext)) {
    throw new Error('Unsupported font format. Please upload TTF, OTF, WOFF, or WOFF2.');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not read font file.'));
    };
    reader.onerror = () => reject(new Error('Failed to read font file.'));
    reader.readAsDataURL(file);
  });

  const cleanFamily = (customName || file.name.replace(/\.(ttf|otf|woff2?)$/i, ''))
    .replace(/[-_]+/g, ' ')
    .trim();

  const record: FontRecord = {
    id: createId('font'),
    name: cleanFamily || 'Custom Font',
    family: cleanFamily || 'Custom Font',
    category: 'Uploaded',
    format: ext as FontFormat,
    dataUrl,
    licenseNote: licenseNote?.trim() || 'User-provided font — respect font license terms.',
    createdAt: new Date().toISOString(),
  };

  await db.fonts.put(record);
  await injectCustomFontStyle(record);
  return record;
}

export async function renameCustomFont(id: string, nextName: string): Promise<FontRecord | null> {
  const existing = await db.fonts.get(id);
  if (!existing) return null;
  const clean = nextName.trim();
  if (!clean) return existing;
  const updated: FontRecord = {
    ...existing,
    name: clean,
    family: clean,
  };
  await db.fonts.put(updated);
  await injectCustomFontStyle(updated);
  return updated;
}

export async function deleteCustomFont(id: string): Promise<void> {
  const existing = await db.fonts.get(id);
  if (existing?.family) {
    const key = existing.family.toLowerCase();
    loadedFontSignatures.delete(key);
    injectedFontFamilies.delete(key);
    const styleEl =
      typeof document !== 'undefined'
        ? document.getElementById(`cs-font-${key.replace(/[^a-z0-9]+/g, '-')}`)
        : null;
    if (styleEl) styleEl.remove();
  }
  await db.fonts.delete(id);
}

export function findMissingFonts(usedFamilies: string[], availableFonts: FontRecord[]): string[] {
  const known = new Set(availableFonts.map((f) => f.family.toLowerCase()));
  const builtInSet = new Set(BUILT_IN_FONTS.map((f) => f.family.toLowerCase()));
  const missing: string[] = [];

  for (const raw of usedFamilies) {
    const clean = raw.replace(/['"]/g, '').split(',')[0].trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (
      !known.has(key) &&
      !builtInSet.has(key) &&
      !dynamicGoogleFonts.has(key) &&
      !injectedFontFamilies.has(key) &&
      !isSystemFontAvailable(clean)
    ) {
      if (!missing.includes(clean)) missing.push(clean);
    }
  }
  return missing;
}
