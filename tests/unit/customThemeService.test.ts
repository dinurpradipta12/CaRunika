import { describe, expect, it } from 'vitest';
import { resolveThemeSlideAppearance } from '@/constants/templates';
import { buildLayoutElements } from '@/features/templates/layoutEngine';
import { resolveMatchingGoogleFont } from '@/services/fonts/fontService';
import {
  buildCustomThemeAiExtractionPrompt,
  CUSTOM_THEME_CSV_SAMPLE,
  CUSTOM_THEME_JSON_SAMPLE,
  deflateTemplateToCompact,
  estimateCompactPayloadBytes,
  extractCustomThemeFromProject,
  inflateCompactToTemplate,
  parseCustomThemeFromCsv,
  parseCustomThemeFromJson,
} from '@/services/themes/customThemeService';
import type { Project } from '@/types/project';

describe('customThemeService', () => {
  it('auto-matches proprietary and system fonts to closest free Google Fonts', () => {
    expect(resolveMatchingGoogleFont('SF Pro Display').family).toBe('Inter');
    expect(resolveMatchingGoogleFont('SF Pro Display').matchedFrom).toBe('SF Pro Display');
    expect(resolveMatchingGoogleFont('Futura PT').family).toBe('Jost');
    expect(resolveMatchingGoogleFont('Canela').family).toBe('Cormorant Garamond');
    expect(resolveMatchingGoogleFont('Playfair Display').matchedFrom).toBeUndefined();
  });

  it('parses fenced AI JSON, auto-matches fonts, and compresses compact payload below 600 bytes', () => {
    const fenced = [
      'Berikut hasil ekstraksi tema:',
      '```json',
      CUSTOM_THEME_JSON_SAMPLE.replace('"Instrument Serif"', '"Canela"'),
      '```',
    ].join('\n');

    const res = parseCustomThemeFromJson(fenced);
    expect(res.template.name).toBe('Matcha Editorial');
    expect(res.template.isBuiltIn).toBe(false);
    expect(res.template.customPaletteOverride).toBe(true);
    expect(res.template.fonts.heading).toBe('Cormorant Garamond');
    expect(res.template.fontNotes?.headingMatchedFrom).toBe('Canela');
    expect(res.template.gradientStops).toHaveLength(2);
    expect(res.compactBytes).toBeLessThan(600);

    const compact = deflateTemplateToCompact(res.template);
    const inflated = inflateCompactToTemplate(
      {
        id: res.template.id,
        name: res.template.name,
        category: res.template.category,
        createdAt: res.template.createdAt,
      },
      compact
    );
    expect(inflated.palette).toEqual(res.template.palette);
    expect(inflated.fonts).toEqual(res.template.fonts);
    expect(inflated.gradientStops).toHaveLength(2);
    expect(inflated.slides).toHaveLength(10);
  });

  it('parses both header-row CSV and key-value CSV custom themes', () => {
    const rowRes = parseCustomThemeFromCsv(`\`\`\`csv\n${CUSTOM_THEME_CSV_SAMPLE}\n\`\`\``);
    expect(rowRes.template.name).toBe('Matcha Editorial');
    expect(rowRes.template.palette.accent).toBe('#2E6F40');
    expect(rowRes.compactBytes).toBeLessThan(600);

    const kvCsv = [
      'field,value',
      'name,Ocean Neon',
      'aspectRatio,1:1',
      'baseLayoutStyle,midnight-neon',
      'background,#081226',
      'accent,#22D3EE',
      'headingFont,Clash Display',
      'bodyFont,Satoshi',
    ].join('\n');
    const kvRes = parseCustomThemeFromCsv(kvCsv);
    expect(kvRes.template.name).toBe('Ocean Neon');
    expect(kvRes.template.aspectRatio).toBe('1:1');
    expect(kvRes.template.fonts.heading).toBe('Syne');
    expect(kvRes.template.fonts.body).toBe('Plus Jakarta Sans');
  });

  it('extracts custom theme cleanly from an existing Project and respects customPaletteOverride', () => {
    const fakeProject: Project = {
      id: 'proj_1',
      ownerId: 'u_1',
      title: 'Dark Fintech',
      platform: 'Instagram',
      aspectRatio: '4:5',
      width: 1080,
      height: 1350,
      brandId: null,
      brandSnapshot: null,
      themeStyle: 'obsidian-swiss',
      status: 'draft',
      slides: [
        {
          id: 's1',
          type: 'cover',
          layout: 'editorial-cover',
          headline: 'Cover Title',
          body: 'Cover body',
          supportingText: '',
          visualDirection: '',
          imagePrompt: '',
          background: '#121826',
          elements: [
            {
              id: 'e1',
              type: 'heading',
              name: 'Head',
              role: 'headline',
              text: 'Cover Title',
              x: 80,
              y: 100,
              width: 900,
              height: 120,
              rotation: 0,
              opacity: 1,
              zIndex: 10,
              locked: false,
              hidden: false,
              fontFamily: 'Space Grotesk',
              fontSize: 64,
              fontWeight: 700,
              italic: false,
              underline: false,
              textAlign: 'left',
              lineHeight: 1.2,
              letterSpacing: 0,
              color: '#F8FAFC',
            },
            {
              id: 'e2',
              type: 'rect',
              name: 'Bar',
              role: 'decor',
              x: 80,
              y: 80,
              width: 60,
              height: 6,
              rotation: 0,
              opacity: 1,
              zIndex: 5,
              locked: false,
              hidden: false,
              fill: '#10B981',
              stroke: 'transparent',
              strokeWidth: 0,
              borderRadius: 4,
            },
          ],
        },
        {
          id: 's2',
          type: 'cta',
          layout: 'cta-closing',
          headline: 'CTA',
          body: 'Follow',
          supportingText: '',
          visualDirection: '',
          imagePrompt: '',
          background: '#10B981',
          elements: [],
        },
      ],
      exportPreferences: {
        format: 'png',
        jpgQuality: 92,
        includeProjectJsonInZip: false,
        filenamePrefix: 'test',
      },
      createdAt: '2026-12-04T00:00:00Z',
      updatedAt: '2026-12-04T00:00:00Z',
      syncStatus: 'local-only',
    };

    const extracted = extractCustomThemeFromProject(fakeProject, { name: 'Fintech Emeralds' });
    expect(extracted.palette.background).toBe('#121826');
    expect(extracted.palette.accent).toBe('#10B981');
    expect(extracted.palette.ctaBackground).toBe('#10B981');
    expect(extracted.fonts.heading).toBe('Space Grotesk');
    expect(estimateCompactPayloadBytes(extracted)).toBeLessThan(600);

    const appearance = resolveThemeSlideAppearance(
      'minimalis-manrope',
      'editorial-content',
      1,
      extracted.palette,
      { customPaletteOverride: true }
    );
    expect(appearance.background).toBe('#121826');
  });

  it('builds actionable AI extraction prompts for both JSON and CSV formats', () => {
    const jsonPrompt = buildCustomThemeAiExtractionPrompt('json');
    expect(jsonPrompt).toContain('Google Fonts');
    expect(jsonPrompt).toContain('"baseLayoutStyle"');
    expect(jsonPrompt).toContain('"visualStyle"');

    const csvPrompt = buildCustomThemeAiExtractionPrompt('csv');
    expect(csvPrompt).toContain('baseLayoutStyle');
    expect(csvPrompt).toContain('headingFont,bodyFont');
  });

  it('infers circle & sparkles visualStyle and uses exact custom accent color instead of hardcoded brown', () => {
    const userJson = JSON.stringify({
      name: 'Dinur Espresso Crimson',
      category: 'Educational',
      aspectRatio: '4:5',
      baseLayoutStyle: 'espresso-highlight',
      description:
        'Desain carousel edukatif gelap dengan tipografi tulisan tangan kasual berwarna putih, serta aksen lingkaran merah terang untuk penekanan kata kunci.',
      palette: {
        background: '#161311',
        surface: '#26211D',
        textPrimary: '#FFFFFF',
        textSecondary: '#E2DFDC',
        accent: '#E62E3D',
        ctaBackground: '#E62E3D',
        ctaText: '#FFFFFF',
      },
      fonts: {
        heading: 'Shantell Sans',
        body: 'Poppins',
      },
    });

    const parsed = parseCustomThemeFromJson(userJson);
    expect(parsed.template.visualStyle?.alignment).toBe('center');
    expect(parsed.template.visualStyle?.accentStyle).toBe('circle');
    expect(parsed.template.visualStyle?.decoration).toBe('sparkles');
    expect(parsed.template.visualStyle?.headerBrand).toBe('top-center');
    expect(parsed.template.fonts.heading).toBe('Shantell Sans');
    expect(parsed.compactBytes).toBeLessThan(600);

    const compact = deflateTemplateToCompact(parsed.template);
    const inflated = inflateCompactToTemplate(
      {
        id: parsed.template.id,
        name: parsed.template.name,
        category: parsed.template.category,
        createdAt: parsed.template.createdAt,
      },
      compact
    );
    expect(inflated.visualStyle).toEqual(parsed.template.visualStyle);

    // Custom spotlight elements must contain red circle SVG & sparkles, NOT hardcoded #9E6D41
    const elements = buildLayoutElements(
      {
        headline: 'Sampai Rela Beli Followers',
        body: 'Padahal dampaknya bisa berkepanjangan.',
        supportingText: 'Hanya karena ingin membuka fitur,',
        layout: 'editorial-cover',
        background: parsed.template.palette.background,
        elements: [],
      },
      {
        width: 1080,
        height: 1350,
        slideIndex: 0,
        totalSlides: 5,
        palette: parsed.template.palette,
        headingFont: parsed.template.fonts.heading,
        bodyFont: parsed.template.fonts.body,
        themeStyle: 'espresso-highlight',
        customPaletteOverride: true,
        customVisualStyle: parsed.template.visualStyle,
        authorName: 'Dinur Pradipta',
      }
    );

    const circleSvg = elements.find(
      (el) => el.type === 'svg' && el.name.includes('Circle')
    );
    expect(circleSvg).toBeDefined();
    if (circleSvg && circleSvg.type === 'svg') {
      expect(circleSvg.stroke).toBe('#E62E3D');
    }

    const sparkles = elements.filter(
      (el) => el.type === 'svg' && el.name.includes('Sparkle')
    );
    expect(sparkles.length).toBeGreaterThanOrEqual(2);

    // Even standard espresso-highlight fallback without spotlight must use #E62E3D, not #9E6D41
    const espressoElements = buildLayoutElements(
      {
        headline: 'Sampai Rela Beli Followers',
        body: 'Penjelasan ringkas.',
        supportingText: 'Hanya karena fitur',
        layout: 'editorial-cover',
        background: parsed.template.palette.background,
        elements: [],
      },
      {
        width: 1080,
        height: 1350,
        slideIndex: 0,
        totalSlides: 5,
        palette: parsed.template.palette,
        headingFont: 'Shantell Sans',
        bodyFont: 'Poppins',
        themeStyle: 'espresso-highlight',
        customPaletteOverride: true,
      }
    );
    const hasBrownPill = espressoElements.some(
      (el) => el.type === 'rect' && (el.fill === '#9E6D41' || el.fill === '#C89B6E')
    );
    expect(hasBrownPill).toBe(false);
    const hasRedAccent = espressoElements.some(
      (el) => el.type === 'rect' && el.fill === '#E62E3D'
    );
    expect(hasRedAccent).toBe(true);
  });
});
