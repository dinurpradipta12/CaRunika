import type { Project, ShapeSlideElement, Slide, SlideElement, TextSlideElement } from '@/types/project';
import { blendHexOverBackground, getContrastRatio } from '@/utils/color';

export type QualitySeverity = 'Good' | 'Needs Attention' | 'Critical Issue';
export type QualityCategory = 'Text Quality' | 'Design Quality' | 'Carousel Quality';

export interface QualityIssue {
  id: string;
  category: QualityCategory;
  severity: 'Needs Attention' | 'Critical Issue';
  slideIndex: number;
  slideId: string;
  elementId?: string;
  title: string;
  description: string;
  suggestion: string;
  fixType?: 'trim-whitespace' | 'bring-into-bounds' | 'improve-contrast' | 'increase-font-size' | 'add-cta-slide';
}

export interface QualityReport {
  status: QualitySeverity;
  score: number;
  issues: QualityIssue[];
  checkedSlides: number;
}

function isTextEl(el: SlideElement): el is TextSlideElement {
  return el.type === 'text' || el.type === 'heading' || el.type === 'paragraph';
}

export function resolveEffectiveTextBackground(txt: TextSlideElement, slide: Slide): string {
  if (txt.backgroundColor) return txt.backgroundColor;

  const centerX = txt.x + txt.width / 2;
  const centerY = txt.y + txt.height / 2;
  let currentBg = slide.background || '#FFFFFF';

  const coveringShapes = slide.elements
    .filter(
      (el): el is ShapeSlideElement =>
        !el.hidden &&
        (el.type === 'rect' || el.type === 'circle') &&
        el.zIndex < txt.zIndex &&
        Boolean(el.fill && el.fill !== 'transparent')
    )
    .sort((a, b) => a.zIndex - b.zIndex);

  for (const sh of coveringShapes) {
    const coversCenter =
      centerX >= sh.x &&
      centerX <= sh.x + sh.width &&
      centerY >= sh.y &&
      centerY <= sh.y + sh.height;
    if (coversCenter) {
      currentBg = blendHexOverBackground(sh.fill, currentBg, sh.opacity ?? 1);
    }
  }

  return currentBg;
}

export function runQualityCheck(project: Project, targetSlideIndex?: number): QualityReport {
  const issues: QualityIssue[] = [];
  const slideIndices =
    typeof targetSlideIndex === 'number'
      ? [targetSlideIndex].filter((i) => i >= 0 && i < project.slides.length)
      : project.slides.map((_, i) => i);

  const allFonts = new Set<string>();
  const coverHeadlines = new Set<string>();

  for (const sIdx of slideIndices) {
    const slide: Slide = project.slides[sIdx];
    const visibleEls = slide.elements.filter((e) => !e.hidden);

    // 1. Text Quality checks
    visibleEls.filter(isTextEl).forEach((txt) => {
      allFonts.add(txt.fontFamily);
      const wordCount = txt.text.trim().split(/\s+/).filter(Boolean).length;

      if (txt.role === 'headline' && wordCount > 14) {
        issues.push({
          id: `q-headline-long-${slide.id}-${txt.id}`,
          category: 'Text Quality',
          severity: 'Needs Attention',
          slideIndex: sIdx,
          slideId: slide.id,
          elementId: txt.id,
          title: `Headline on Slide ${sIdx + 1} is too long (${wordCount} words)`,
          description: 'Long headlines wrap excessively on mobile feeds and reduce immediate scannability.',
          suggestion: 'Keep headlines under 10–12 words or move secondary detail into the body block.',
        });
      }

      if (txt.role === 'body' && wordCount > 55) {
        issues.push({
          id: `q-body-long-${slide.id}-${txt.id}`,
          category: 'Text Quality',
          severity: 'Needs Attention',
          slideIndex: sIdx,
          slideId: slide.id,
          elementId: txt.id,
          title: `Body copy on Slide ${sIdx + 1} is dense (${wordCount} words)`,
          description: 'Overly dense paragraphs tire readers and risk clipping inside fixed boxes.',
          suggestion: 'Use AI Slide Shortener or split into two focused slides.',
        });
      }

      if (txt.fontSize < 18 && txt.role !== 'brand' && txt.role !== 'badge') {
        issues.push({
          id: `q-text-small-${slide.id}-${txt.id}`,
          category: 'Text Quality',
          severity: 'Critical Issue',
          slideIndex: sIdx,
          slideId: slide.id,
          elementId: txt.id,
          title: `Text too small on Slide ${sIdx + 1} (${txt.fontSize}px)`,
          description: 'Text smaller than 18px on a 1080px canvas is hard to read on mobile phones.',
          suggestion: 'Increase font size to at least 24px for body text.',
          fixType: 'increase-font-size',
        });
      }

      // Overflow estimate: approximate lines * lineHeight * fontSize vs box height
      const charsPerLine = Math.max(8, Math.floor(txt.width / (txt.fontSize * 0.52)));
      const approxLines = txt.text
        .split(/\r?\n/)
        .reduce((acc, line) => acc + Math.max(1, Math.ceil(line.length / charsPerLine)), 0);
      const estimatedHeight = approxLines * txt.fontSize * txt.lineHeight;
      if (estimatedHeight > txt.height * 1.25 && txt.height > 40) {
        issues.push({
          id: `q-overflow-${slide.id}-${txt.id}`,
          category: 'Design Quality',
          severity: 'Needs Attention',
          slideIndex: sIdx,
          slideId: slide.id,
          elementId: txt.id,
          title: `Potential text overflow in "${txt.name}" on Slide ${sIdx + 1}`,
          description: 'Estimated text height exceeds the container height and may clip or collide below.',
          suggestion: 'Shorten text, lower font size slightly, or expand element height.',
        });
      }

      // Contrast against resolved visual background (compositing covering scrims/cards)
      const effectiveBg = resolveEffectiveTextBackground(txt, slide);
      const effectiveTextColor =
        txt.color === 'transparent' && txt.strokeColor ? txt.strokeColor : txt.color;
      const ratio = getContrastRatio(effectiveTextColor, effectiveBg);
      if (ratio < 3.0) {
        issues.push({
          id: `q-contrast-${slide.id}-${txt.id}`,
          category: 'Design Quality',
          severity: 'Critical Issue',
          slideIndex: sIdx,
          slideId: slide.id,
          elementId: txt.id,
          title: `Low contrast on Slide ${sIdx + 1} (${ratio.toFixed(1)}:1)`,
          description: `"${txt.name}" blends into the background and fails mobile readability contrast.`,
          suggestion: 'Adjust text color to high-contrast dark charcoal or pure white.',
          fixType: 'improve-contrast',
        });
      }
    });

    // 2. Design bounds & spacing checks
    visibleEls.forEach((el) => {
      if (
        el.role !== 'media' &&
        el.type !== 'image' &&
        (el.x < -10 || el.y < -10 || el.x + el.width > project.width + 10 || el.y + el.height > project.height + 10)
      ) {
        issues.push({
          id: `q-oob-${slide.id}-${el.id}`,
          category: 'Design Quality',
          severity: 'Critical Issue',
          slideIndex: sIdx,
          slideId: slide.id,
          elementId: el.id,
          title: `"${el.name}" extends outside Slide ${sIdx + 1} bounds`,
          description: 'Elements outside canvas bounds will be cropped during export.',
          suggestion: 'Move or resize the element inside safe canvas boundaries.',
          fixType: 'bring-into-bounds',
        });
      }
    });

    // Duplicate headline check across slides
    const normalizedHeadline = slide.headline.trim().toLowerCase();
    if (normalizedHeadline && coverHeadlines.has(normalizedHeadline)) {
      issues.push({
        id: `q-redundant-${slide.id}`,
        category: 'Text Quality',
        severity: 'Needs Attention',
        slideIndex: sIdx,
        slideId: slide.id,
        title: `Repeated headline on Slide ${sIdx + 1}`,
        description: 'Duplicate headlines reduce storyline momentum across slides.',
        suggestion: 'Differentiate this slide headline to clarify its unique point.',
      });
    }
    if (normalizedHeadline) coverHeadlines.add(normalizedHeadline);
  }

  // 3. Carousel-wide checks (when checking full project)
  if (typeof targetSlideIndex !== 'number') {
    if (allFonts.size > 3) {
      issues.push({
        id: 'q-font-inconsistency',
        category: 'Design Quality',
        severity: 'Needs Attention',
        slideIndex: 0,
        slideId: project.slides[0]?.id || '',
        title: `${allFonts.size} font families used across slides`,
        description: 'Using more than 3 font families weakens visual cohesion.',
        suggestion: 'Standardize on 1 heading font and 1 body font from your Brand Kit.',
      });
    }

    if (project.slides.length < 3) {
      issues.push({
        id: 'q-slide-count-low',
        category: 'Carousel Quality',
        severity: 'Needs Attention',
        slideIndex: 0,
        slideId: project.slides[0]?.id || '',
        title: `Short carousel (${project.slides.length} slides)`,
        description: 'Most high-performing educational carousels need at least 4–8 slides for cover, narrative, and CTA.',
        suggestion: 'Add middle explanation slides or a dedicated closing CTA slide.',
      });
    }

    const first = project.slides[0];
    if (first && (!first.headline || first.headline.trim().length < 5)) {
      issues.push({
        id: 'q-cover-clarity',
        category: 'Carousel Quality',
        severity: 'Critical Issue',
        slideIndex: 0,
        slideId: first.id,
        title: 'Cover slide needs a clear hook headline',
        description: 'Slide 1 determines whether readers swipe into the rest of your carousel.',
        suggestion: 'Write a specific, curiosity-building headline on Slide 1.',
      });
    }

    const last = project.slides[project.slides.length - 1];
    const hasCta =
      last &&
      (last.type === 'cta' ||
        last.layout === 'cta-closing' ||
        /save|simpan|share|bagikan|follow|comment|komen|download/i.test(`${last.headline} ${last.body} ${last.supportingText}`));

    if (last && !hasCta) {
      issues.push({
        id: 'q-missing-cta',
        category: 'Carousel Quality',
        severity: 'Needs Attention',
        slideIndex: project.slides.length - 1,
        slideId: last.id,
        title: 'Closing slide is missing an explicit CTA',
        description: 'Readers finish strong carousels ready to act when given a clear prompt.',
        suggestion: 'Switch the final slide to CTA / Closing layout or add a Save & Share prompt.',
        fixType: 'add-cta-slide',
      });
    }
  }

  const criticalCount = issues.filter((i) => i.severity === 'Critical Issue').length;
  const warningCount = issues.filter((i) => i.severity === 'Needs Attention').length;
  const status: QualitySeverity =
    criticalCount > 0 ? 'Critical Issue' : warningCount > 0 ? 'Needs Attention' : 'Good';

  const score = Math.max(0, Math.min(100, 100 - criticalCount * 16 - warningCount * 6));

  return {
    status,
    score,
    issues,
    checkedSlides: slideIndices.length,
  };
}
