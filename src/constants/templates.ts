import type { CanonicalSlideInput } from '@/types/ai';
import type { CarouselTemplate } from '@/types/domain';
import type { CarouselThemeStyle, GradientColorStop, LayoutId } from '@/types/project';

export interface ThemePaletteLike {
  background: string;
  surface: string;
  textPrimary: string;
  textSecondary: string;
  accent: string;
  ctaBackground: string;
  ctaText: string;
}

export interface ResolvedSlideAppearance {
  background: string;
  backgroundGradientTo?: string;
  backgroundGradientStops?: GradientColorStop[];
}

const AURA_GRADIENT_VARIANTS: GradientColorStop[][] = [
  [
    { offset: 0, color: '#FDF6EE' },
    { offset: 0.38, color: '#F5D0DC' },
    { offset: 0.72, color: '#FCE082' },
    { offset: 1, color: '#F6BC98' },
  ],
  [
    { offset: 0, color: '#F9ECEC' },
    { offset: 0.34, color: '#FCE082' },
    { offset: 0.68, color: '#F5D0DC' },
    { offset: 1, color: '#F6BC98' },
  ],
  [
    { offset: 0, color: '#FDF6EE' },
    { offset: 0.32, color: '#F6BC98' },
    { offset: 0.66, color: '#F5D0DC' },
    { offset: 1, color: '#FCE082' },
  ],
];

export function resolveThemeSlideAppearance(
  themeStyle: CarouselThemeStyle,
  layout: LayoutId,
  slideIndex: number,
  palette?: Partial<ThemePaletteLike>,
  customOptions?: {
    customPaletteOverride?: boolean;
    gradientStops?: GradientColorStop[];
  }
): ResolvedSlideAppearance {
  if (customOptions?.customPaletteOverride) {
    if (layout === 'cta-closing' && palette?.ctaBackground) {
      return {
        background: palette.ctaBackground,
        backgroundGradientTo: undefined,
        backgroundGradientStops: undefined,
      };
    }
    if (layout === 'quote' && palette?.surface) {
      return {
        background: palette.surface,
        backgroundGradientTo: undefined,
        backgroundGradientStops: undefined,
      };
    }
    if (customOptions.gradientStops && customOptions.gradientStops.length >= 2) {
      const stops = customOptions.gradientStops.map((s) => ({ ...s }));
      return {
        background: stops[0].color,
        backgroundGradientTo: stops[stops.length - 1].color,
        backgroundGradientStops: stops,
      };
    }
    return {
      background: palette?.background || '#F7F7F5',
      backgroundGradientTo: undefined,
      backgroundGradientStops: undefined,
    };
  }

  switch (themeStyle) {
    case 'minimalis-manrope': {
      let background = '#F7F7F5';
      if (layout === 'quote') {
        background = '#202020';
      } else if (layout === 'cta-closing') {
        background = '#2B4EFF';
      }
      return {
        background,
        backgroundGradientTo: undefined,
        backgroundGradientStops: undefined,
      };
    }
    case 'soft-card-editorial':
      return {
        background: '#F5F3FA',
        backgroundGradientTo: undefined,
        backgroundGradientStops: undefined,
      };
    case 'monochrome-ink': {
      let background = palette?.background || '#F7F7F5';
      if (layout === 'editorial-cover' || layout === 'cta-closing') {
        background = '#F7F7F5';
      } else if (layout === 'big-typography' || layout === 'quote') {
        background = '#141414';
      } else if (slideIndex === 3 || slideIndex === 7) {
        background = '#141414';
      }
      return {
        background,
        backgroundGradientTo: undefined,
        backgroundGradientStops: undefined,
      };
    }
    case 'obsidian-swiss':
      return {
        background: '#08080A',
        backgroundGradientTo: undefined,
        backgroundGradientStops: undefined,
      };
    case 'aura-gradient': {
      const stops = AURA_GRADIENT_VARIANTS[Math.abs(slideIndex) % AURA_GRADIENT_VARIANTS.length];
      return {
        background: stops[0].color,
        backgroundGradientTo: stops[stops.length - 1].color,
        backgroundGradientStops: stops.map((s) => ({ ...s })),
      };
    }
    case 'espresso-highlight':
      return {
        background: '#1E1B18',
        backgroundGradientTo: undefined,
        backgroundGradientStops: undefined,
      };
    case 'editorial-ivory':
      return {
        background: '#F6F2EA',
        backgroundGradientTo: undefined,
        backgroundGradientStops: undefined,
      };
    case 'cobalt-blueprint':
      return {
        background: slideIndex % 2 === 0 ? '#0E2460' : '#133182',
        backgroundGradientTo: undefined,
        backgroundGradientStops: undefined,
      };
    case 'terracotta-warm':
      return {
        background: slideIndex === 3 ? '#B84A27' : '#F4ECE4',
        backgroundGradientTo: undefined,
        backgroundGradientStops: undefined,
      };
    case 'sage-minimal':
      return {
        background: '#EEF2EE',
        backgroundGradientTo: undefined,
        backgroundGradientStops: undefined,
      };
    case 'midnight-neon':
      return {
        background: '#0B0F19',
        backgroundGradientTo: undefined,
        backgroundGradientStops: undefined,
      };
    case 'crimson-press':
      return {
        background: slideIndex === 0 || layout === 'cta-closing' ? '#FAF9F7' : slideIndex % 3 === 0 ? '#161618' : '#FAF9F7',
        backgroundGradientTo: undefined,
        backgroundGradientStops: undefined,
      };
    default:
      return {
        background: palette?.background || '#F7F7F5',
        backgroundGradientTo: undefined,
        backgroundGradientStops: undefined,
      };
  }
}

export function resolveThemeSlideBackground(
  themeStyle: CarouselThemeStyle,
  layout: LayoutId,
  slideIndex: number,
  palette?: Partial<ThemePaletteLike>
): string {
  return resolveThemeSlideAppearance(themeStyle, layout, slideIndex, palette).background;
}

/**
 * Resolves the canonical slide layout dictated by a template storyboard for position `slideIndex`,
 * respecting explicit per-slide locks (`layoutLocked`) or manual photo placements.
 */
export function resolveTemplateSlideLayout(
  template: CarouselTemplate,
  slideIndex: number,
  totalSlides: number,
  options?: {
    currentLayout?: LayoutId;
    layoutLocked?: boolean;
    hasMedia?: boolean;
  }
): LayoutId {
  if (options?.layoutLocked && options.currentLayout) {
    return options.currentLayout;
  }
  if (options?.hasMedia && (options.currentLayout === 'image-text' || options.currentLayout === 'full-image')) {
    return options.currentLayout;
  }
  if (slideIndex === 0) {
    return template.slides[0]?.layout || 'editorial-cover';
  }
  if (totalSlides > 1 && slideIndex === totalSlides - 1) {
    return template.slides[template.slides.length - 1]?.layout || 'cta-closing';
  }
  const middleLayouts = template.slides.slice(1, -1).map((s) => s.layout);
  if (middleLayouts.length === 0) {
    return 'editorial-content';
  }
  return middleLayouts[(slideIndex - 1) % middleLayouts.length];
}

/**
 * Synchronizes both slide layout rhythm and theme palette appearance across canonical slides
 * so Live Preview, generated Decks, and Templates & Fonts previews stay 100% consistent.
 */
export function applyTemplateToCanonicalSlides(
  slides: CanonicalSlideInput[],
  template: CarouselTemplate,
  options?: {
    applyThemePalette?: boolean;
    forceTemplateLayouts?: boolean;
  }
): CanonicalSlideInput[] {
  const applyPalette = options?.applyThemePalette !== false;
  const forceLayouts = Boolean(options?.forceTemplateLayouts);

  return slides.map((slide, idx) => {
    const layout = resolveTemplateSlideLayout(template, idx, slides.length, {
      currentLayout: slide.layout,
      layoutLocked: forceLayouts ? false : slide.layoutLocked,
    });
    const isCustom = !template.isBuiltIn || Boolean(template.customPaletteOverride);
    const appearance = applyPalette
      ? resolveThemeSlideAppearance(template.themeStyle, layout, idx, template.palette, {
          customPaletteOverride: isCustom,
          gradientStops: template.gradientStops,
        })
      : {};
    return {
      ...slide,
      layout,
      ...appearance,
    };
  });
}

export const BUILT_IN_TEMPLATES: CarouselTemplate[] = [
  {
    id: 'tpl-monochrome-ink',
    name: 'Monochrome Ink',
    themeStyle: 'monochrome-ink',
    category: 'Editorial Minimalist',
    description:
      'High-contrast B&W microblog deck with uppercase Montserrat titles, tight inverted pill strips, alternating left/right/center poses, and engagement footer.',
    aspectRatio: '4:5',
    isBuiltIn: true,
    palette: {
      background: '#F7F7F5',
      surface: '#FFFFFF',
      textPrimary: '#111111',
      textSecondary: '#4A4A4A',
      accent: '#111111',
      ctaBackground: '#F7F7F5',
      ctaText: '#111111',
    },
    fonts: { heading: 'Montserrat', body: 'Plus Jakarta Sans' },
    layoutsIncluded: [
      'editorial-cover',
      'editorial-content',
      'big-typography',
      'numbered-list',
      'cta-closing',
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    slides: [
      {
        type: 'cover',
        layout: 'editorial-cover',
        headline: 'Write Your Bold Title Here',
        body: 'Start with a tension your reader immediately recognizes on their feed.',
        supportingText: 'And your subtitle here',
        visualDirection: 'Monochrome B&W cover with inverted black subtitle strip',
        background: '#F7F7F5',
      },
      {
        type: 'content',
        layout: 'editorial-content',
        headline: 'This Is The Start',
        body: 'Explain your point cleanly in plain language. Keep paragraphs scannable with generous open space on the right.',
        supportingText: 'Slide 02 pacing',
        visualDirection: 'Left-aligned crisp black uppercase hierarchy',
        background: '#F7F7F5',
      },
      {
        type: 'content',
        layout: 'big-typography',
        headline: 'Some Variation Needed',
        body: 'Flip into an off-black canvas mid-deck so readers feel the rhythm shift before fatigue hits.',
        supportingText: 'Contrast shift',
        visualDirection: 'Stark white centered statement on matte black canvas',
        background: '#141414',
      },
      {
        type: 'list',
        layout: 'numbered-list',
        headline: 'Recap',
        body: 'Lead with bold tension on cover.\nSwitch into dark black contrast on key turns.\nKeep bullets tight and direct.\nEnd with an explicit conversation prompt.',
        supportingText: 'Save this recap',
        visualDirection: 'Clean bulleted microblog recap',
        background: '#F7F7F5',
      },
      {
        type: 'cta',
        layout: 'cta-closing',
        headline: 'What Do You Think?',
        body: 'Save this framework for your next deck or share it with a creator refining their voice.',
        supportingText: 'This is CTA slide',
        visualDirection: 'Centered monochrome CTA with engagement strip',
        background: '#F7F7F5',
      },
    ],
  },
  {
    id: 'tpl-obsidian-swiss',
    name: 'Obsidian Swiss',
    themeStyle: 'obsidian-swiss',
    category: 'Typography Focus',
    description:
      'Pitch-black Swiss minimalist grid featuring hollow outlined numerals, underlined statements, Pros/Cons splits, and electric violet comparison bars.',
    aspectRatio: '4:5',
    isBuiltIn: true,
    palette: {
      background: '#08080A',
      surface: '#141418',
      textPrimary: '#FFFFFF',
      textSecondary: '#B8B8C0',
      accent: '#7C5CFC',
      ctaBackground: '#08080A',
      ctaText: '#FFFFFF',
    },
    fonts: { heading: 'League Spartan', body: 'Inter' },
    layoutsIncluded: [
      'editorial-cover',
      'editorial-content',
      'comparison',
      'statistics',
      'cta-closing',
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    slides: [
      {
        type: 'cover',
        layout: 'editorial-cover',
        headline: 'Add Your Title Here',
        body: 'Clean Swiss typography on deep obsidian black stops fast-scrolling thumbs without noise.',
        supportingText: 'SYSTEM PLAYBOOK',
        visualDirection: 'Stacked oversized white display title on #08080A',
        background: '#08080A',
      },
      {
        type: 'content',
        layout: 'editorial-content',
        headline: 'Sub-Head Text Here',
        body: 'Anchor each key argument under a hollow outlined numeral and a fine divider rule.',
        supportingText: 'Principle 02',
        visualDirection: 'Hollow outlined numeral above uppercase sub-head',
        background: '#08080A',
      },
      {
        type: 'comparison',
        layout: 'comparison',
        headline: 'Structured vs. Scattered',
        body: 'Visual consistency and tight bulleting keep swipe retention steady across all 8 slides.\nWalls of text without clear focal cues trigger instant drop-off.',
        supportingText: 'Pros vs Cons',
        visualDirection: 'Vertical Pros and Cons breakdown under hollow numeral',
        background: '#08080A',
      },
      {
        type: 'stats',
        layout: 'statistics',
        headline: 'Sub-Head Text Here',
        body: 'Pair compact side commentary beside three crisp violet-and-white comparison bars for instant proof.',
        supportingText: 'DATA BENCHMARK',
        visualDirection: 'Side-by-side violet/white horizontal data bars',
        background: '#08080A',
      },
      {
        type: 'cta',
        layout: 'cta-closing',
        headline: 'Follow for More Systems',
        body: 'Save this Swiss framework and follow along for weekly carousel architecture tips.',
        supportingText: 'Follow',
        visualDirection: 'Monogram badge connected via hairline rule to violet CTA pill',
        background: '#08080A',
      },
    ],
  },
  {
    id: 'tpl-aura-gradient',
    name: 'Aura Gradient Serif',
    themeStyle: 'aura-gradient',
    category: 'Pastel Modern',
    description:
      'Luminous multi-stop pastel rose-peach-gold canvas paired with editorial Playfair Display typography, asymmetric columns, and outlined stadium pills.',
    aspectRatio: '4:5',
    isBuiltIn: true,
    palette: {
      background: '#FDF6EE',
      surface: '#FFFFFF',
      textPrimary: '#1A1715',
      textSecondary: '#4A423C',
      accent: '#1A1715',
      ctaBackground: '#FDF6EE',
      ctaText: '#1A1715',
    },
    fonts: { heading: 'Playfair Display', body: 'DM Sans' },
    layoutsIncluded: [
      'editorial-cover',
      'editorial-content',
      'quote',
      'numbered-list',
      'cta-closing',
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    slides: [
      {
        type: 'cover',
        layout: 'editorial-cover',
        headline: 'Content Pillars for Social Media Strategy',
        body: 'Build a warm visual cadence readers recognize before seeing your handle.',
        supportingText: 'swipe to learn',
        visualDirection: 'Pastel rose-peach-gold gradient with Playfair serif title & stadium pill',
        background: AURA_GRADIENT_VARIANTS[0][0].color,
        backgroundGradientTo: AURA_GRADIENT_VARIANTS[0][3].color,
        backgroundGradientStops: AURA_GRADIENT_VARIANTS[0],
      },
      {
        type: 'content',
        layout: 'editorial-content',
        headline: 'Let Quiet Pacing Hold Attention',
        body: 'Offset body columns with delicate vertical ink rules let calm storytelling breathe across slides.',
        supportingText: 'swipe to learn',
        visualDirection: 'Asymmetric magazine spread with vertical rule',
        background: AURA_GRADIENT_VARIANTS[1][0].color,
        backgroundGradientTo: AURA_GRADIENT_VARIANTS[1][3].color,
        backgroundGradientStops: AURA_GRADIENT_VARIANTS[1],
      },
      {
        type: 'quote',
        layout: 'quote',
        headline: 'Good visual tone is felt long before a reader notices any individual font.',
        body: 'Keep lines poised, unhurried, and human.',
        supportingText: 'editorial note',
        visualDirection: 'Centered serene italic serif pull-quote',
        background: AURA_GRADIENT_VARIANTS[2][0].color,
        backgroundGradientTo: AURA_GRADIENT_VARIANTS[2][3].color,
        backgroundGradientStops: AURA_GRADIENT_VARIANTS[2],
      },
      {
        type: 'list',
        layout: 'numbered-list',
        headline: 'Four Pillars to Rotate Weekly',
        body: 'Educational deep dives that answer core pains.\nQuiet reflections anchored in real experience.\nContrarian perspectives with nuance.\nActionable checklists worth bookmarking.',
        supportingText: 'save & revisit',
        visualDirection: '2x2 outlined editorial grid cards over pastel gradient',
        background: AURA_GRADIENT_VARIANTS[0][0].color,
        backgroundGradientTo: AURA_GRADIENT_VARIANTS[0][3].color,
        backgroundGradientStops: AURA_GRADIENT_VARIANTS[0],
      },
      {
        type: 'cta',
        layout: 'cta-closing',
        headline: 'Save These Pillars for Your Next Week',
        body: 'Come back whenever you need a calm, high-trust storyline for your next post.',
        supportingText: 'save & share',
        visualDirection: 'Centered serif CTA with outlined stadium pill',
        background: AURA_GRADIENT_VARIANTS[1][0].color,
        backgroundGradientTo: AURA_GRADIENT_VARIANTS[1][3].color,
        backgroundGradientStops: AURA_GRADIENT_VARIANTS[1],
      },
    ],
  },
  {
    id: 'tpl-espresso-highlight',
    name: 'Espresso Highlight',
    themeStyle: 'espresso-highlight',
    category: 'Corporate',
    description:
      'Centered warm espresso canvas with caramel eyebrow labels, highlighted headline phrase pills, bordered insight cards, and solid caramel CTA buttons.',
    aspectRatio: '4:5',
    isBuiltIn: true,
    palette: {
      background: '#1E1B18',
      surface: '#28231F',
      textPrimary: '#F8F6F2',
      textSecondary: '#C6BDB3',
      accent: '#C89B6E',
      ctaBackground: '#1E1B18',
      ctaText: '#F8F6F2',
    },
    fonts: { heading: 'Plus Jakarta Sans', body: 'Inter' },
    layoutsIncluded: [
      'editorial-cover',
      'editorial-content',
      'comparison',
      'numbered-list',
      'cta-closing',
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    slides: [
      {
        type: 'cover',
        layout: 'editorial-cover',
        headline: 'Scale Your Business with Proven Frameworks',
        body: 'Discover the strategies top teams use to achieve lasting, sustainable growth.',
        supportingText: 'Business Strategy',
        visualDirection: 'Centered espresso canvas with caramel phrase highlight pill',
        background: '#1E1B18',
      },
      {
        type: 'content',
        layout: 'editorial-content',
        headline: 'Anchor Every Idea in Clear Outcomes',
        body: 'Frame the core shift inside a warm surface panel so every takeaway feels structured and repeatable.',
        supportingText: 'Step 02 • Clarity',
        visualDirection: 'Centered pill headline above warm caramel-bordered panel',
        background: '#1E1B18',
      },
      {
        type: 'comparison',
        layout: 'comparison',
        headline: 'Random Posting vs. Intentional Systems',
        body: 'Chasing daily trends drains creative focus without compounding authority.\nStructured storytelling builds steady trust week after week.',
        supportingText: 'Key Distinction',
        visualDirection: 'Side-by-side espresso surface cards with caramel highlight frame',
        background: '#1E1B18',
      },
      {
        type: 'list',
        layout: 'numbered-list',
        headline: 'Three Moves to Execute Today',
        body: 'Define one clear problem per deck.\nHighlight the signature phrase readers must remember.\nClose with a direct next step.',
        supportingText: 'Action Checklist',
        visualDirection: 'Stacked espresso cards with solid caramel step badges',
        background: '#1E1B18',
      },
      {
        type: 'cta',
        layout: 'cta-closing',
        headline: 'Ready to Apply This Framework Today?',
        body: 'Bookmark this playbook and share it with a partner building alongside you.',
        supportingText: 'Swipe Right & Save ›',
        visualDirection: 'Centered espresso CTA with wide warm caramel button',
        background: '#1E1B18',
      },
    ],
  },
  {
    id: 'tpl-editorial-ivory',
    name: 'Editorial Ivory',
    themeStyle: 'editorial-ivory',
    category: 'Editorial Minimalist',
    description:
      'Magazine-grade warm ivory canvas (#F6F2EA) pairing Playfair Display serif headlines with vermilion red-orange accent kickers, top/bottom hairline rules, and DM Sans clarity.',
    aspectRatio: '4:5',
    isBuiltIn: true,
    palette: {
      background: '#F6F2EA',
      surface: '#FFFFFF',
      textPrimary: '#1A1918',
      textSecondary: '#4E4B47',
      accent: '#E24A33',
      ctaBackground: '#E24A33',
      ctaText: '#FFFFFF',
    },
    fonts: { heading: 'Playfair Display', body: 'DM Sans' },
    layoutsIncluded: ['editorial-cover', 'editorial-content', 'quote', 'numbered-list', 'cta-closing'],
    createdAt: '2026-01-01T00:00:00.000Z',
    slides: [
      {
        type: 'cover',
        layout: 'editorial-cover',
        headline: 'Quiet Authority Wins Long-Term Attention',
        body: 'Why calm typographic pacing outperforms loud templates on social feeds.',
        supportingText: 'EDITORIAL NOTE',
        visualDirection: 'Centered ivory canvas with forest green kicker pill & rule',
        background: '#F6F2EA',
      },
      {
        type: 'content',
        layout: 'editorial-content',
        headline: 'Lead With One Unmistakable Thesis',
        body: 'Every slide earns attention when the eye knows exactly where to land first.',
        supportingText: 'Principle 01',
        visualDirection: 'Centered serif headline above structured ivory card',
        background: '#F6F2EA',
      },
      {
        type: 'quote',
        layout: 'quote',
        headline: 'Clarity is generosity toward the reader’s time and mental energy.',
        body: 'Refine copy until nothing extra remains.',
        supportingText: 'Design Principle',
        visualDirection: 'Centered editorial quote flanked by thin horizontal rules',
        background: '#F6F2EA',
      },
      {
        type: 'list',
        layout: 'numbered-list',
        headline: 'Three Habits of Calm Carousels',
        body: 'Give display titles generous breathing room.\nAlign list markers cleanly along a single axis.\nKeep body copy crisp at 14–22 words per slide.',
        supportingText: 'Checklist',
        visualDirection: 'Symmetrical aligned list rows inside warm cards',
        background: '#F6F2EA',
      },
      {
        type: 'cta',
        layout: 'cta-closing',
        headline: 'Save This Layout for Your Next Essay',
        body: 'Share with a writer or strategist building timeless visual decks.',
        supportingText: 'Save & Revisit',
        visualDirection: 'Centered ivory CTA card with forest green button',
        background: '#F6F2EA',
      },
    ],
  },
  {
    id: 'tpl-cobalt-blueprint',
    name: 'Cobalt Blueprint',
    themeStyle: 'cobalt-blueprint',
    category: 'Data & Statistics',
    description:
      'Architectural cobalt-blue system canvas featuring technical Space Mono indices, sky-blue accent bars, left-anchored precision grids, and high-legibility white type.',
    aspectRatio: '4:5',
    isBuiltIn: true,
    palette: {
      background: '#0E2460',
      surface: '#16358A',
      textPrimary: '#F8FAFC',
      textSecondary: '#CBD5E1',
      accent: '#38BDF8',
      ctaBackground: '#0E2460',
      ctaText: '#F8FAFC',
    },
    fonts: { heading: 'Space Mono', body: 'Inter' },
    layoutsIncluded: ['editorial-cover', 'editorial-content', 'statistics', 'numbered-list', 'cta-closing'],
    createdAt: '2026-01-01T00:00:00.000Z',
    slides: [
      {
        type: 'cover',
        layout: 'editorial-cover',
        headline: 'DESIGN SYSTEMS THAT SCALE WITH SPEED',
        body: 'Blueprint principles for consistent creator output every single week.',
        supportingText: 'SYS // 01',
        visualDirection: 'Technical blueprint blue cover with cyan accent bar',
        background: '#0E2460',
      },
      {
        type: 'content',
        layout: 'editorial-content',
        headline: 'LOCK THE CORE GRID FIRST',
        body: 'Keep focal elements centered across 1:1, 4:5, and 9:16 exports without manual re-tuning.',
        supportingText: 'GRID SPEC',
        visualDirection: 'Monospace index badge + crisp cyan accent bar',
        background: '#133182',
      },
      {
        type: 'stats',
        layout: 'statistics',
        headline: '3X FASTER DECK PRODUCTION',
        body: 'Standardized modular tokens eliminate per-slide layout guesswork for solo teams.',
        supportingText: 'BENCHMARK',
        visualDirection: 'Technical metric callout card on cobalt surface',
        background: '#0E2460',
      },
      {
        type: 'list',
        layout: 'numbered-list',
        headline: 'BLUEPRINT EXECUTION CHECKLIST',
        body: 'Define display vs body scale ratio (>= 1.6x).\nEnforce aligned index badges.\nVerify WCAG text contrast on every card.',
        supportingText: 'CHECKLIST',
        visualDirection: 'Aligned monospace step rows with cyan accent bars',
        background: '#133182',
      },
      {
        type: 'cta',
        layout: 'cta-closing',
        headline: 'DEPLOY THIS SYSTEM TODAY',
        body: 'Bookmark this blueprint and test it on your next technical carousel.',
        supportingText: 'Save Blueprint',
        visualDirection: 'Cobalt closing frame with bright cyan CTA pill',
        background: '#0E2460',
      },
    ],
  },
  {
    id: 'tpl-terracotta-warm',
    name: 'Terracotta Warm',
    themeStyle: 'terracotta-warm',
    category: 'Storytelling',
    description:
      'Sunlit warm clay palette with expressive Fraunces display headings, burnt terracotta badges, soft cream surfaces, and grounded human storytelling rhythm.',
    aspectRatio: '4:5',
    isBuiltIn: true,
    palette: {
      background: '#F4ECE4',
      surface: '#FCF8F4',
      textPrimary: '#261C17',
      textSecondary: '#614E43',
      accent: '#B84A27',
      ctaBackground: '#B84A27',
      ctaText: '#FCF8F4',
    },
    fonts: { heading: 'Fraunces', body: 'DM Sans' },
    layoutsIncluded: ['editorial-cover', 'editorial-content', 'quote', 'numbered-list', 'cta-closing'],
    createdAt: '2026-01-01T00:00:00.000Z',
    slides: [
      {
        type: 'cover',
        layout: 'editorial-cover',
        headline: 'Stories Stick Longer Than Tips',
        body: 'Turn everyday reflections into structured narratives readers save and share.',
        supportingText: 'Human Storytelling',
        visualDirection: 'Warm clay background with terracotta badge and Fraunces display',
        background: '#F4ECE4',
      },
      {
        type: 'content',
        layout: 'editorial-content',
        headline: 'Start From Honest Tension',
        body: 'Speak directly to a real moment your audience felt this week before offering frameworks.',
        supportingText: 'Chapter 02',
        visualDirection: 'Centered terracotta accent border card',
        background: '#F4ECE4',
      },
      {
        type: 'quote',
        layout: 'quote',
        headline: 'People share words that put language to feelings they could not explain.',
        body: 'Lead with empathy, close with clarity.',
        supportingText: 'Reflection',
        visualDirection: 'Warm editorial pull quote inside soft cream panel',
        background: '#F4ECE4',
      },
      {
        type: 'list',
        layout: 'numbered-list',
        headline: 'Narrative Flow Across Slides',
        body: 'Open with relatable tension.\nDevelop one honest insight per slide.\nBridge emotion into practical action.',
        supportingText: 'Story Arc',
        visualDirection: 'Aligned terracotta numbered steps with cream cards',
        background: '#B84A27',
      },
      {
        type: 'cta',
        layout: 'cta-closing',
        headline: 'Kirim ke Teman yang Butuh Ini',
        body: 'Save untuk referensi tulisan berikutnya atau bagikan ke circle terdekatmu.',
        supportingText: 'Save & Share',
        visualDirection: 'Warm clay closing CTA with terracotta button',
        background: '#F4ECE4',
      },
    ],
  },
  {
    id: 'tpl-sage-minimal',
    name: 'Sage Minimalist',
    themeStyle: 'sage-minimal',
    category: 'Editorial Minimalist',
    description:
      'Calm botanical sage surface with deep pine DM Sans typography, pill tags, ultra-clean horizontal dividers, and airy symmetrical spacing.',
    aspectRatio: '4:5',
    isBuiltIn: true,
    palette: {
      background: '#EEF2EE',
      surface: '#FFFFFF',
      textPrimary: '#1E352F',
      textSecondary: '#4B635C',
      accent: '#2D6A4F',
      ctaBackground: '#1E352F',
      ctaText: '#FFFFFF',
    },
    fonts: { heading: 'DM Sans', body: 'Inter' },
    layoutsIncluded: ['editorial-cover', 'editorial-content', 'comparison', 'numbered-list', 'cta-closing'],
    createdAt: '2026-01-01T00:00:00.000Z',
    slides: [
      {
        type: 'cover',
        layout: 'editorial-cover',
        headline: 'Design Breathing Room Into Every Slide',
        body: 'White space is active structure that makes complex ideas effortless to read.',
        supportingText: 'Calm Playbook',
        visualDirection: 'Soft botanical sage cover with deep pine accents',
        background: '#EEF2EE',
      },
      {
        type: 'content',
        layout: 'editorial-content',
        headline: 'Respect Visual Hierarchy',
        body: 'One headline anchor, generous line-height, and zero visual clutter around margins.',
        supportingText: 'Clarity Rule',
        visualDirection: 'Crisp white card centered on botanical sage canvas',
        background: '#EEF2EE',
      },
      {
        type: 'comparison',
        layout: 'comparison',
        headline: 'Crowded vs. Intentional',
        body: 'Packing 80 words per slide forces readers to skip.\nFocused 20-word insights guide readers through the final CTA.',
        supportingText: 'Contrast',
        visualDirection: 'Stacked clean white comparison cards with sage border',
        background: '#EEF2EE',
      },
      {
        type: 'list',
        layout: 'numbered-list',
        headline: 'Clean Layout Checklist',
        body: 'Use consistent 8% side margins.\nCenter focal content evenly.\nKeep line height relaxed around 1.45.',
        supportingText: 'Save Guide',
        visualDirection: 'Aligned botanical number pills with clean horizontal dividers',
        background: '#EEF2EE',
      },
      {
        type: 'cta',
        layout: 'cta-closing',
        headline: 'Save This Guide for Cleaner Decks',
        body: 'Return to this template whenever your feed needs calm clarity.',
        supportingText: 'Save Carousel',
        visualDirection: 'Centered botanical closing card with deep pine button',
        background: '#EEF2EE',
      },
    ],
  },
  {
    id: 'tpl-midnight-neon',
    name: 'Midnight Neon',
    themeStyle: 'midnight-neon',
    category: 'Typography Focus',
    description:
      'High-energy midnight slate canvas with tall Bebas Neue uppercase headlines, electric lime pill badges, and punchy modern contrast for creator hooks.',
    aspectRatio: '4:5',
    isBuiltIn: true,
    palette: {
      background: '#0B0F19',
      surface: '#131A2A',
      textPrimary: '#F8FAFC',
      textSecondary: '#A8B3CF',
      accent: '#C8FF3D',
      ctaBackground: '#0B0F19',
      ctaText: '#0B0F19',
    },
    fonts: { heading: 'Bebas Neue', body: 'Plus Jakarta Sans' },
    layoutsIncluded: ['editorial-cover', 'big-typography', 'numbered-list', 'statistics', 'cta-closing'],
    createdAt: '2026-01-01T00:00:00.000Z',
    slides: [
      {
        type: 'cover',
        layout: 'editorial-cover',
        headline: 'STOP SCROLLING. FIX YOUR HOOK FIRST.',
        body: 'Strong display contrast + sharp subheadlines double slide-two swipe rate.',
        supportingText: 'CREATOR LAB',
        visualDirection: 'Midnight navy background with electric lime pill & Bebas Neue',
        background: '#0B0F19',
      },
      {
        type: 'content',
        layout: 'editorial-content',
        headline: 'EVERY PIXEL NEEDS PURPOSE',
        body: 'High-impact creator decks pair bold condensed titles with readable sans body copy.',
        supportingText: 'RULE 02',
        visualDirection: 'Midnight card with lime left accent stripe',
        background: '#0B0F19',
      },
      {
        type: 'stats',
        layout: 'statistics',
        headline: '80% READ ONLY THE FIRST 2 LINES',
        body: 'Front-load clarity in your headline before asking readers to commit to body paragraphs.',
        supportingText: 'RETENTION DATA',
        visualDirection: 'Electric lime metric highlight on dark slate card',
        background: '#0B0F19',
      },
      {
        type: 'list',
        layout: 'numbered-list',
        headline: 'HIGH-RETENTION FORMULA',
        body: 'Lead with a sharp curiosity gap.\nDeliver 1 clear insight per slide.\nLock aligned bullets for fast scanning.',
        supportingText: 'PLAYBOOK',
        visualDirection: 'Aligned lime square badges on dark navy surface rows',
        background: '#0B0F19',
      },
      {
        type: 'cta',
        layout: 'cta-closing',
        headline: 'SAVE & REMIX THIS FRAMEWORK',
        body: 'Follow for weekly teardown breakdowns and ready-to-use carousel layouts.',
        supportingText: 'Save Framework',
        visualDirection: 'High-contrast electric lime CTA button on midnight dark',
        background: '#0B0F19',
      },
    ],
  },
  {
    id: 'tpl-crimson-press',
    name: 'Crimson Press',
    themeStyle: 'crimson-press',
    category: 'Editorial Minimalist',
    description:
      'Classic broadsheet press aesthetic combining Bodoni Moda serif headlines, double editorial rules, deep crimson accents, and crisp off-white contrast.',
    aspectRatio: '4:5',
    isBuiltIn: true,
    palette: {
      background: '#FAF9F7',
      surface: '#FFFFFF',
      textPrimary: '#161618',
      textSecondary: '#4A4A52',
      accent: '#9B1B30',
      ctaBackground: '#FAF9F7',
      ctaText: '#FFFFFF',
    },
    fonts: { heading: 'Bodoni Moda', body: 'Inter' },
    layoutsIncluded: ['editorial-cover', 'editorial-content', 'quote', 'numbered-list', 'cta-closing'],
    createdAt: '2026-01-01T00:00:00.000Z',
    slides: [
      {
        type: 'cover',
        layout: 'editorial-cover',
        headline: 'The Anatomy of Memorable Writing',
        body: 'Editorial rhythm, sharp verbs, and typographic restraint across every slide.',
        supportingText: 'PRESS EDITION',
        visualDirection: 'Broadsheet white canvas with crimson rule & Bodoni Moda',
        background: '#FAF9F7',
      },
      {
        type: 'content',
        layout: 'editorial-content',
        headline: 'Edit Until Every Word Pulls Weight',
        body: 'Trim filler transitions so your headline and body carry effortless authority.',
        supportingText: 'Issue No. 02',
        visualDirection: 'Double-ruled press headline with centered body block',
        background: '#FAF9F7',
      },
      {
        type: 'quote',
        layout: 'quote',
        headline: 'Elegance in design is measured by what you dare to leave out.',
        body: 'Keep negative space deliberate and symmetrical.',
        supportingText: 'Press Note',
        visualDirection: 'Dark contrast editorial quote card with crimson accent',
        background: '#161618',
      },
      {
        type: 'list',
        layout: 'numbered-list',
        headline: 'Three Rules of Editorial Hierarchy',
        body: 'Set clear primary, secondary, and caption scales.\nMaintain clean baseline alignment.\nUse accent crimson sparingly for emphasis.',
        supportingText: 'Editorial Spec',
        visualDirection: 'Aligned crimson index badges with fine hairline dividers',
        background: '#FAF9F7',
      },
      {
        type: 'cta',
        layout: 'cta-closing',
        headline: 'Archive This Edition for Reference',
        body: 'Bookmark and share with editors and founders shaping thoughtful content.',
        supportingText: 'Save Edition',
        visualDirection: 'Centered crimson CTA button framed by fine press rules',
        background: '#FAF9F7',
      },
    ],
  },
  {
    id: 'tpl-minimalis-manrope',
    name: 'Minimalis Manrope',
    themeStyle: 'minimalis-manrope',
    category: 'Editorial Minimalist',
    description:
      'Scandinavian minimalist 10-slide system built on tight Manrope typography (#F7F7F5 paper, #202020 dark quote turn, hairline rows/columns, bottom progress bar, and #2B4EFF electric cobalt CTA).',
    aspectRatio: '4:5',
    isBuiltIn: true,
    palette: {
      background: '#F7F7F5',
      surface: '#FFFFFF',
      textPrimary: '#202020',
      textSecondary: '#85857F',
      accent: '#2B4EFF',
      ctaBackground: '#2B4EFF',
      ctaText: '#FFFFFF',
    },
    fonts: { heading: 'Manrope', body: 'Manrope' },
    layoutsIncluded: [
      'editorial-cover',
      'big-typography',
      'editorial-content',
      'numbered-list',
      'quote',
      'statistics',
      'comparison',
      'cta-closing',
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    slides: [
      {
        type: 'cover',
        layout: 'editorial-cover',
        headline: 'Judul Utama Carousel Kamu',
        body: 'Satu kalimat yang menjelaskan apa yang akan dipelajari pembaca.',
        supportingText: 'Geser',
        visualDirection: 'Warm stone paper #F7F7F5 with tight Manrope 800 headline & bottom progress rule',
        background: '#F7F7F5',
      },
      {
        type: 'content',
        layout: 'big-typography',
        headline: 'Tulis masalah atau pernyataan utama di sini.',
        body: 'Satu ide besar yang berdiri sendiri dengan ruang napas luas.',
        supportingText: 'Pernyataan',
        visualDirection: 'Centered high-weight Manrope display statement',
        background: '#F7F7F5',
      },
      {
        type: 'content',
        layout: 'editorial-content',
        headline: 'Judul poin pertama yang singkat dan jelas',
        body: 'Jelaskan poin ini dalam dua sampai tiga kalimat. Gunakan bahasa sederhana dan langsung ke inti agar mudah dibaca sekilas.',
        supportingText: 'Konteks',
        visualDirection: 'Minimalist left-aligned kicker + Manrope headline + clean prose',
        background: '#F7F7F5',
      },
      {
        type: 'list',
        layout: 'numbered-list',
        headline: 'Tiga hal yang perlu kamu tahu',
        body: 'Poin pertama — Keterangan singkat satu baris.\nPoin kedua — Keterangan singkat satu baris.\nPoin ketiga — Keterangan singkat satu baris.',
        supportingText: 'Daftar Poin',
        visualDirection: 'Hairline-separated horizontal checklist rows (#DCDCD7)',
        background: '#F7F7F5',
      },
      {
        type: 'quote',
        layout: 'quote',
        headline: 'Tulis kutipan atau kalimat kunci yang ingin diingat pembaca.',
        body: 'Nama sumber',
        supportingText: 'Kutipan',
        visualDirection: 'Inverted matte #202020 canvas with light-weight Manrope 300 quote',
        background: '#202020',
      },
      {
        type: 'stats',
        layout: 'statistics',
        headline: '87% Pembaca Berhenti di Slide Pertama Jika Terlalu Padat',
        body: 'Jelaskan arti angka ini dan dari mana datanya secara ringkas.',
        supportingText: 'Data',
        visualDirection: 'Oversized 87% Manrope 800 stat numeral above brief commentary',
        background: '#F7F7F5',
      },
      {
        type: 'comparison',
        layout: 'comparison',
        headline: 'Sebelum dan sesudah',
        body: 'Sebelum: Kondisi atau cara lama yang masih menyulitkan pembaca.\nSesudah: Kondisi atau struktur baru yang jauh lebih ringkas dan jelas.',
        supportingText: 'Perbandingan',
        visualDirection: '2-column architectural grid separated by crisp #DCDCD7 divider rules',
        background: '#F7F7F5',
      },
      {
        type: 'cta',
        layout: 'cta-closing',
        headline: 'Ajakan bertindak di sini',
        body: 'Beri tahu pembaca apa yang harus dilakukan selanjutnya.',
        supportingText: 'Ikuti @handle',
        visualDirection: 'Full #2B4EFF electric cobalt canvas with stark white pill CTA',
        background: '#2B4EFF',
      },
    ],
  },
  {
    id: 'tpl-soft-plum-story',
    name: 'Soft Plum Story',
    themeStyle: 'soft-card-editorial',
    category: 'Storytelling',
    description:
      'Editorial storytelling 9-slide card system on calm lavender mist (#F5F3FA) with elevated white story cards, #5B3FD3 deep indigo-plum emphasis banners, zero-padded counters, and Plus Jakarta Sans pacing from Cover to CTA.',
    aspectRatio: '4:5',
    isBuiltIn: true,
    palette: {
      background: '#F5F3FA',
      surface: '#FFFFFF',
      textPrimary: '#181626',
      textSecondary: '#524E66',
      accent: '#5B3FD3',
      ctaBackground: '#F5F3FA',
      ctaText: '#181626',
    },
    fonts: { heading: 'Plus Jakarta Sans', body: 'Plus Jakarta Sans' },
    layoutsIncluded: [
      'editorial-cover',
      'editorial-content',
      'comparison',
      'image-text',
      'big-typography',
      'statistics',
      'numbered-list',
      'quote',
      'cta-closing',
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    slides: [
      {
        type: 'cover',
        layout: 'editorial-cover',
        headline: 'Ritme Berkarya Terbaik adalah...',
        body: 'Bukan memaksa diri hadir di semua tempat setiap hari.',
        supportingText: 'Geser',
        visualDirection: 'Soft lavender mist #F5F3FA with upper white circle emblem, lower oversized headline & quiet lead',
        background: '#F5F3FA',
      },
      {
        type: 'content',
        layout: 'editorial-content',
        headline: 'Kehabisan tenaga bukan karena kurang ide, tapi terlalu banyak arah',
        body: 'Saat semua tren dicoba bersamaan, fokus cepat terkuras. Pilih satu topik utama minggu ini, jalankan perlahan, dan biarkan konsistensi kecil bekerja.',
        supportingText: 'Pernah gak sih...',
        visualDirection: 'Kicker lead, pill tags strip, and elevated white insight card with accent closing line',
        background: '#F5F3FA',
      },
      {
        type: 'comparison',
        layout: 'comparison',
        headline: 'Konsistensi bukan proses yang instan.',
        body: 'dari mengejar angka sesaat dan buru-buru mengejar tren\nmenjadi kreator yang membangun sistem berkarya yang tenang dan berkelanjutan',
        supportingText: 'Pelan-pelan mulai berpindah...',
        visualDirection: 'White before-pill, downward plum arrow, and solid #5B3FD3 after-banner above punchline',
        background: '#F5F3FA',
      },
      {
        type: 'content',
        layout: 'image-text',
        headline: 'Energi kreatif sering habis sebelum karya sempat selesai.',
        body: 'Saat mencoba menyederhanakan jadwal mingguan, ternyata masalah utamanya bukan kurang waktu, melainkan terlalu banyak rencana setengah jadi yang dibiarkan menumpuk.',
        supportingText: 'CATATAN PROSES',
        visualDirection: 'Top narrative lead above elevated white story card and bold plum takeaway',
        background: '#F5F3FA',
      },
      {
        type: 'content',
        layout: 'big-typography',
        headline: 'Sistem yang sederhana selalu mengalahkan motivasi yang meledak sesaat.',
        body: 'Motivasi bisa naik turun setiap pekan, tapi alur kerja yang ringan membuat kamu tetap bergerak meski waktu terbatas.',
        supportingText: 'Satu hal yang sering terlewat...',
        visualDirection: 'Solid #5B3FD3 deep plum quote banner card with explanatory copy and bottom white callout card',
        background: '#F5F3FA',
      },
      {
        type: 'stats',
        layout: 'statistics',
        headline: '3x Lebih Ringan Saat Fokus pada Satu Pesan Inti',
        body: 'Banyak kreator mengira harus membahas segalanya dalam satu unggahan. Padahal satu sudut pandang yang jernih jauh lebih mudah diingat pembaca.',
        supportingText: 'Dari situ kita belajar...',
        visualDirection: 'White feature card with circular #5B3FD3 metric badge and narrative arrow teaser below',
        background: '#F5F3FA',
      },
      {
        type: 'list',
        layout: 'numbered-list',
        headline: 'Tiga langkah membangun ritme tenang...',
        body: '1. Catat satu masalah nyata audiens\n2. Susun alur cerita dari awal sampai penutup\n3. Terbitkan secara berkala tanpa menunggu sempurna',
        supportingText: 'Bukan tentang bekerja lebih keras tanpa arah.',
        visualDirection: 'Stacked rounded cards where steps 1-2 stay white and final step highlights in solid #5B3FD3',
        background: '#F5F3FA',
      },
      {
        type: 'quote',
        layout: 'quote',
        headline: 'Karya yang bertumbuh pelan tapi jujur akan selalu menemukan pembacanya sendiri.',
        body: 'Beri ruang untuk berproses, evaluasi secukupnya, lalu lanjutkan langkah berikutnya.',
        supportingText: 'REFLEKSI',
        visualDirection: 'Large pure white rounded reflection card with tracked uppercase label and plum closing thought',
        background: '#F5F3FA',
      },
      {
        type: 'cta',
        layout: 'cta-closing',
        headline: 'keputusan untuk menjaga fokus dan terus bertumbuh tanpa kehilangan tenang.',
        body: 'Simpan catatan ini untuk dibuka lagi saat jadwal mulai terasa padat.',
        supportingText: 'Karena pada akhirnya, berkarya adalah',
        visualDirection: 'Solid #5B3FD3 closing thesis banner, transition message, fine divider rule, and creator sign-off',
        background: '#F5F3FA',
      },
    ],
  },
];
