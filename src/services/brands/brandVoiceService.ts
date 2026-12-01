import type { BrandSnapshot, DeckBrandingConfig } from '@/types/project';

/**
 * Checks whether an item's `brandId` belongs strictly to the active workspace:
 * - When `activeBrandId` is a non-empty brand ID: only items with matching `brandId` match.
 * - When `activeBrandId` is `null` / empty (Personal Workspace): only items without `brandId` match.
 */
export function matchesActiveBrandScope(
  itemBrandId: string | null | undefined,
  activeBrandId: string | null | undefined
): boolean {
  const normItem = itemBrandId && itemBrandId.trim() ? itemBrandId.trim() : null;
  const normActive = activeBrandId && activeBrandId.trim() ? activeBrandId.trim() : null;
  return normItem === normActive;
}

/**
 * Prevents style leakage between Personal Workspace and separate Brand Workspaces:
 * - When a Brand is active: ONLY uses that Brand's `customWritingStyle` (never Personal global rules).
 * - When in Personal Workspace (`activeBrand === null`): uses Personal `personalWritingStyle`.
 */
export function resolveEffectiveWritingStyle(
  activeBrand: BrandSnapshot | null | undefined,
  personalWritingStyle: string
): string {
  if (activeBrand) {
    return activeBrand.customWritingStyle?.trim() || '';
  }
  return personalWritingStyle;
}

/**
 * Formats an active brand's full identity, real product catalog, tone of voice,
 * custom instructions, and forbidden-words constraints into a concise AI system instruction block.
 */
export function buildBrandVoiceSystemDirective(brand: BrandSnapshot | null | undefined): string {
  if (!brand) return '';

  const productsLine =
    brand.products && brand.products.length > 0
      ? brand.products.join(', ')
      : '';
  const pillarsLine =
    brand.contentPillars && brand.contentPillars.length > 0
      ? brand.contentPillars.join(', ')
      : '';
  const forbiddenLine =
    brand.forbiddenWords && brand.forbiddenWords.length > 0
      ? brand.forbiddenWords.join(', ')
      : '';

  return [
    `BRAND VOICE VAULT AKTIF (ISOLASI PENUH — PATUHI HANYA IDENTITAS & GAYA BRAND INI):`,
    `- Nama Brand / Akun: ${brand.name}${brand.handle?.trim() ? ` (${brand.handle.trim()})` : ''}`,
    brand.niche?.trim() ? `- Niche Utama: ${brand.niche.trim()}` : '',
    brand.targetAudience?.trim() ? `- Target Audiens: ${brand.targetAudience.trim()}` : '',
    brand.toneOfVoice?.trim() ? `- Tone of Voice: ${brand.toneOfVoice.trim()}` : '',
    brand.customWritingStyle?.trim()
      ? `- Aturan & Gaya Penulisan Khusus Brand: ${brand.customWritingStyle.trim()}`
      : '',
    productsLine
      ? `- Produk / Layanan Nyata: ${productsLine} (hanya tawarkan produk nyata ini, jangan mengarang produk fiktif)`
      : '',
    pillarsLine ? `- Content Pillar Prioritas: ${pillarsLine}` : '',
    brand.description?.trim() ? `- Deskripsi Brand: ${brand.description.trim()}` : '',
    brand.visualGuidelines?.trim() ? `- Panduan Visual / Editorial: ${brand.visualGuidelines.trim()}` : '',
    forbiddenLine
      ? `- KATA PANTANGAN (DILARANG KERAS dipakai di headline, body, maupun CTA): ${forbiddenLine}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Derives default slide footer text & optional logo placement from an active brand.
 */
export function buildDeckBrandingFromBrand(
  brand: BrandSnapshot | null | undefined
): DeckBrandingConfig | undefined {
  if (!brand) return undefined;
  const footerText =
    brand.footerText?.trim() || brand.handle?.trim() || brand.name.trim();

  return {
    footerText,
    footerAlign: 'left',
    showLogo: false,
    ...(brand.logoDataUrl
      ? {
          logoDataUrl: brand.logoDataUrl,
          logoPlacement: 'top-right' as const,
        }
      : {}),
  };
}
