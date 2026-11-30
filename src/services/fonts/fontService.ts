import { BUILT_IN_FONTS } from '@/constants/fonts';
import { db } from '@/services/storage/db';
import type { FontFormat, FontRecord } from '@/types/domain';
import { createId } from '@/utils/id';

const injectedFontFamilies = new Set<string>();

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

  const style = document.createElement('style');
  style.id = styleId;
  style.textContent = `
    @font-face {
      font-family: '${record.family.replace(/'/g, "\\'")}';
      src: url('${record.dataUrl}') format('${formatHint}');
      font-weight: 100 900;
      font-style: normal;
      font-display: swap;
    }
  `;
  document.head.appendChild(style);
  injectedFontFamilies.add(key);

  if (typeof FontFace !== 'undefined') {
    try {
      const face = new FontFace(record.family, `url(${record.dataUrl})`, {
        weight: '100 900',
      });
      return face
        .load()
        .then((loaded) => {
          document.fonts.add(loaded);
        })
        .catch(() => {
          // CSS @font-face style tag remains active fallback
        });
    } catch {
      // ignore invalid FontFace environments like jsdom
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
  const records = await db.fonts.toArray();
  const loadPromises = records
    .filter((rec) => Boolean(rec.dataUrl))
    .map((rec) => injectCustomFontStyle(rec));
  if (loadPromises.length > 0) {
    await Promise.allSettled(loadPromises);
  }
  return records;
}

export async function getAllAvailableFonts(includeSystemProbe = false): Promise<FontRecord[]> {
  const uploaded = await hydrateUploadedFonts();
  const builtIn: FontRecord[] = BUILT_IN_FONTS.map((f) => ({
    ...f,
    createdAt: '2026-01-01T00:00:00.000Z',
  }));
  const system = includeSystemProbe ? await detectLocalComputerFonts() : [];

  const byFamily = new Map<string, FontRecord>();
  for (const font of [...uploaded, ...builtIn, ...system]) {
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
      !injectedFontFamilies.has(key) &&
      !isSystemFontAvailable(clean)
    ) {
      if (!missing.includes(clean)) missing.push(clean);
    }
  }
  return missing;
}
