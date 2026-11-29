import type { CanonicalCarouselPayload, CanonicalSlideInput } from '@/types/ai';
import type { Project, Slide } from '@/types/project';

export type LivePreviewMode = 'carousel' | 'threads' | 'linkedin';

export const THREADS_SAFE_LIMIT = 450;
export const THREADS_HARD_LIMIT = 500;
export const LINKEDIN_CHAR_LIMIT = 3000;
export const LINKEDIN_FOLD_CHAR_LIMIT = 210;

export interface ThreadsPostItem {
  id: string;
  slideIndex: number;
  text: string;
  charCount: number;
  isNearLimit: boolean;
  isOverLimit: boolean;
}

export interface LinkedInPostSummary {
  fullText: string;
  previewFoldText: string;
  hasFold: boolean;
  wordCount: number;
  charCount: number;
}

/**
 * Determine the default Live Preview mode from a payload/idea platform label.
 */
export function detectPreviewModeFromPlatform(platform?: string | null): LivePreviewMode {
  const clean = (platform || '').trim();
  if (/threads/i.test(clean)) return 'threads';
  if (/linkedin/i.test(clean)) return 'linkedin';
  return 'carousel';
}

function stripLeadingIndexPrefix(text: string): string {
  return text
    .replace(/^(?:slide|post|thread)\s*\d+\s*[:.-]\s*/i, '')
    .trim();
}

/**
 * Convert a single CanonicalSlideInput into natural flowing text without robotic labels.
 */
export function slideToNaturalText(slide: CanonicalSlideInput): string {
  const headline = stripLeadingIndexPrefix(slide.headline || '');
  const supporting = stripLeadingIndexPrefix(slide.supportingText || '');
  const body = (slide.body || '').trim();

  const parts: string[] = [];
  if (headline) {
    parts.push(headline);
  }
  if (
    supporting &&
    supporting.toLowerCase() !== headline.toLowerCase() &&
    supporting.toLowerCase() !== body.toLowerCase()
  ) {
    parts.push(supporting);
  }
  if (body && body.toLowerCase() !== headline.toLowerCase()) {
    parts.push(body);
  }

  return parts.join('\n\n').trim();
}

/**
 * Map a CanonicalCarouselPayload into editable Threads post items with char-limit flags.
 */
export function payloadToThreadsPosts(payload: CanonicalCarouselPayload | null): ThreadsPostItem[] {
  if (!payload || !Array.isArray(payload.slides)) return [];

  return payload.slides.map((slide, idx) => {
    const text = slideToNaturalText(slide);
    const charCount = text.length;
    return {
      id: slide.id || `thread-post-${idx + 1}`,
      slideIndex: idx,
      text,
      charCount,
      isNearLimit: charCount > THREADS_SAFE_LIMIT && charCount <= THREADS_HARD_LIMIT,
      isOverLimit: charCount > THREADS_HARD_LIMIT,
    };
  });
}

/**
 * Map a CanonicalCarouselPayload into a single cohesive LinkedIn post with fold preview metadata.
 */
export function payloadToLinkedInText(
  payload: CanonicalCarouselPayload | null
): LinkedInPostSummary {
  if (!payload || !Array.isArray(payload.slides) || payload.slides.length === 0) {
    return {
      fullText: '',
      previewFoldText: '',
      hasFold: false,
      wordCount: 0,
      charCount: 0,
    };
  }

  const sections = payload.slides
    .map((slide) => slideToNaturalText(slide))
    .filter((block) => block.length > 0);

  const fullText = sections.join('\n\n').trim();
  const charCount = fullText.length;
  const wordCount = fullText ? fullText.split(/\s+/).filter(Boolean).length : 0;

  const lines = fullText.split('\n');
  let foldCandidate = lines.slice(0, 3).join('\n').trim();
  let hasFold = lines.length > 3;

  if (foldCandidate.length > LINKEDIN_FOLD_CHAR_LIMIT) {
    const truncated = foldCandidate.slice(0, LINKEDIN_FOLD_CHAR_LIMIT);
    const lastSpace = truncated.lastIndexOf(' ');
    foldCandidate = (lastSpace > 120 ? truncated.slice(0, lastSpace) : truncated).trim();
    hasFold = true;
  } else if (fullText.length > foldCandidate.length) {
    hasFold = true;
  }

  return {
    fullText,
    previewFoldText: foldCandidate,
    hasFold,
    wordCount,
    charCount,
  };
}

/**
 * Write an edited Threads post back into the underlying CanonicalSlideInput without duplicating lines.
 */
export function updateSlideTextInPayload(
  payload: CanonicalCarouselPayload,
  slideIndex: number,
  nextText: string
): CanonicalCarouselPayload {
  const normalized = nextText.replace(/\r\n/g, '\n');
  const splitIdx = normalized.indexOf('\n\n');
  let headline = '';
  let body = '';

  if (splitIdx !== -1) {
    headline = normalized.slice(0, splitIdx).trim();
    body = normalized.slice(splitIdx + 2).trim();
  } else {
    headline = normalized.trim();
    body = '';
  }

  const slides = payload.slides.map((slide, idx) =>
    idx === slideIndex
      ? {
          ...slide,
          headline,
          supportingText: '',
          body,
        }
      : slide
  );

  return {
    ...payload,
    slides,
  };
}

/**
 * Write a full edited LinkedIn post back into the payload slides while preserving slide structure.
 */
export function updateLinkedInTextInPayload(
  payload: CanonicalCarouselPayload,
  nextFullText: string
): CanonicalCarouselPayload {
  const paragraphs = nextFullText
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (paragraphs.length === 0) {
    const first = payload.slides[0];
    return {
      ...payload,
      project: { ...payload.project, totalSlides: 1 },
      slides: [
        {
          id: first?.id || 'slide-1',
          type: first?.type || 'cover',
          headline: '',
          supportingText: '',
          body: '',
          visualDirection: first?.visualDirection || 'Clean social typography',
          imagePrompt: first?.imagePrompt || '',
          layout: first?.layout || 'editorial-cover',
          background: first?.background || '#FFFFFF',
        },
      ],
    };
  }

  const firstTemplate = payload.slides[0];
  const normalizedSlides: CanonicalSlideInput[] = paragraphs.map((p, idx) => {
    const existing = payload.slides[idx];
    const isFirst = idx === 0;
    const isLast = idx === paragraphs.length - 1 && paragraphs.length > 1;
    return {
      id: existing?.id || `slide-${idx + 1}-${Date.now()}`,
      type: existing?.type || (isFirst ? 'cover' : isLast ? 'cta' : 'content'),
      headline: p,
      supportingText: '',
      body: '',
      visualDirection: existing?.visualDirection || firstTemplate?.visualDirection || 'Editorial typography',
      imagePrompt: existing?.imagePrompt || '',
      layout: existing?.layout || (isFirst ? 'editorial-cover' : isLast ? 'cta-closing' : 'editorial-content'),
      background: existing?.background || firstTemplate?.background || '#FFFFFF',
    };
  });

  return {
    ...payload,
    project: {
      ...payload.project,
      totalSlides: normalizedSlides.length,
    },
    slides: normalizedSlides,
  };
}

/**
 * Append a new blank post branch to a Threads payload.
 */
export function appendEmptyThreadPost(payload: CanonicalCarouselPayload): CanonicalCarouselPayload {
  const lastSlide = payload.slides[payload.slides.length - 1];
  const nextIdx = payload.slides.length + 1;
  const newSlide: CanonicalSlideInput = {
    id: `thread-${nextIdx}-${Date.now()}`,
    type: 'content',
    headline: '',
    supportingText: '',
    body: '',
    visualDirection: lastSlide?.visualDirection || 'Minimal text post',
    imagePrompt: '',
    layout: 'editorial-content',
    background: lastSlide?.background || '#FFFFFF',
  };

  const slides = [...payload.slides, newSlide];
  return {
    ...payload,
    project: {
      ...payload.project,
      totalSlides: slides.length,
    },
    slides,
  };
}

/**
 * Remove a specific thread branch when more than 1 branch exists.
 */
export function removeThreadPost(
  payload: CanonicalCarouselPayload,
  slideIndex: number
): CanonicalCarouselPayload {
  if (payload.slides.length <= 1) return payload;
  const slides = payload.slides.filter((_, idx) => idx !== slideIndex);
  return {
    ...payload,
    project: {
      ...payload.project,
      totalSlides: slides.length,
    },
    slides,
  };
}

/**
 * Format all Threads posts into one clipboard-ready block.
 */
export function formatAllThreadsForCopy(
  posts: ThreadsPostItem[],
  includeNumbering: boolean
): string {
  const total = posts.length;
  return posts
    .map((p, idx) => {
      const body = p.text.trim();
      if (!includeNumbering || total <= 1) return body;
      return `${idx + 1}/${total}\n${body}`;
    })
    .filter(Boolean)
    .join('\n\n---\n\n');
}

/**
 * Build a channel-native repurpose instruction prompt from an existing Carousel/Threads/LinkedIn payload.
 */
export function buildRepurposePromptForPlatform(
  source: CanonicalCarouselPayload,
  targetPlatform: 'Threads' | 'LinkedIn' | 'Instagram'
): string {
  const pointsSummary = source.slides
    .map((slide, idx) => `${idx + 1}. ${slideToNaturalText(slide).replace(/\n+/g, ' ')}`)
    .filter(Boolean)
    .join('\n');

  if (targetPlatform === 'Threads') {
    return [
      `Ubah materi "${source.project.title}" di bawah menjadi konten **Threads** yang natural (BUKAN format judul slide carousel):`,
      ``,
      pointsSummary,
      ``,
      `ATURAN FORMAT THREADS:`,
      `- Pecah menjadi 3–5 cabang post berantai (masing-masing MAKSIMAL 450 karakter).`,
      `- Tulis dengan gaya obrolan conversational Indonesia (aku/kamu), hangat, lugas, langsung ke tension/akar masalah, tanpa label "Slide 1:" atau ajakan klise "setuju nggak?".`,
      `- Keluarkan di blok \`\`\`csv\`\`\` dengan kolom platform="Threads" (1 baris CSV = 1 post cabang, headline = pembuka post, subheadline="", body = lanjutan teks post).`,
    ].join('\n');
  }

  if (targetPlatform === 'LinkedIn') {
    return [
      `Ubah materi "${source.project.title}" di bawah menjadi SATU post **LinkedIn Perspective** yang matang dan natural (BUKAN format slide carousel):`,
      ``,
      pointsSummary,
      ``,
      `ATURAN FORMAT LINKEDIN:`,
      `- Susun alur Perspective praktisi: observasi/keyakinan umum -> konteks yang sering diabaikan -> argumen & contoh konkret -> 1 langkah/alat pikir yang bisa dicoba besok -> penutup diskusi substantif.`,
      `- Total panjang 180–300 kata, dibuka 1–2 kalimat tajam sebelum lipatan "...selengkapnya", paragraf pendek utuh, tanpa nada motivator klise atau klaim pengalaman fiktif.`,
      `- Keluarkan di blok \`\`\`csv\`\`\` dengan kolom platform="LinkedIn" agar tiap baris membentuk paragraf post LinkedIn utuh.`,
    ].join('\n');
  }

  return [
    `Adaptasikan materi "${source.project.title}" di bawah menjadi script **Carousel Instagram** 6–7 slide editorial yang rapi:`,
    ``,
    pointsSummary,
    ``,
    `ATURAN FORMAT CAROUSEL:`,
    `- Slide 1 = Hook tajam 4–10 kata + Subheadline singkat (body kosong "").`,
    `- Slide isi = 1 ide inti per slide dengan headline kuat + body 45–85 kata yang kontekstual.`,
    `- Keluarkan di blok \`\`\`csv\`\`\` dengan kolom platform="Instagram".`,
  ].join('\n');
}

/**
 * Classify a stored Deck/Project into one of the 3 Decks columns.
 */
export function classifyDeckChannel(platform?: string | null): LivePreviewMode {
  return detectPreviewModeFromPlatform(platform);
}

/**
 * Reorder a thread branch up or down.
 */
export function reorderThreadPost(
  payload: CanonicalCarouselPayload,
  fromIndex: number,
  toIndex: number
): CanonicalCarouselPayload {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= payload.slides.length ||
    toIndex >= payload.slides.length
  ) {
    return payload;
  }
  const next = [...payload.slides];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return {
    ...payload,
    slides: next,
  };
}

/**
 * Convert a stored Project into CanonicalCarouselPayload for text/social preview and editing.
 */
export function projectToCanonicalPayload(project: Project): CanonicalCarouselPayload {
  return {
    project: {
      title: project.title,
      platform: project.platform,
      aspectRatio: project.aspectRatio,
      brandId: project.brandId,
      totalSlides: project.slides.length,
    },
    slides: project.slides.map((s) => ({
      id: s.id,
      type: s.type,
      headline: s.headline,
      body: s.body,
      supportingText: s.supportingText,
      visualDirection: s.visualDirection,
      imagePrompt: s.imagePrompt,
      layout: s.layout,
      background: s.background,
      backgroundGradientTo: s.backgroundGradientTo,
      backgroundGradientStops: s.backgroundGradientStops,
    })),
  };
}

/**
 * Apply edited text payload back onto an existing Project for persistence.
 */
export function applyCanonicalPayloadToProject(
  project: Project,
  nextPayload: CanonicalCarouselPayload
): Project {
  const existingMap = new Map(project.slides.map((s) => [s.id, s]));
  const nextSlides: Slide[] = nextPayload.slides.map((s, idx) => {
    const prev = existingMap.get(s.id) || project.slides[idx];
    return {
      ...(prev || {
        elements: [],
        backgroundAngle: 135,
      }),
      id: s.id,
      type: s.type,
      headline: s.headline,
      body: s.body,
      supportingText: s.supportingText,
      visualDirection: s.visualDirection,
      imagePrompt: s.imagePrompt,
      layout: s.layout,
      background: s.background,
      backgroundGradientTo: s.backgroundGradientTo,
      backgroundGradientStops: s.backgroundGradientStops,
    };
  });

  return {
    ...project,
    title: nextPayload.project.title.trim() || project.title,
    platform: nextPayload.project.platform || project.platform,
    slides: nextSlides,
    updatedAt: new Date().toISOString(),
  };
}
