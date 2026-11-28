import {
  inferSmartSlideTypeAndLayout,
  normalizeHexColor,
  normalizeLayoutId,
  normalizeSlideType,
  validateCanonicalCarousel,
  type ValidatedCanonicalCarousel,
  type ValidationDiagnostic,
} from '@/schemas/carouselSchema';
import { extractFencedBlock } from '@/services/import/formatDetector';
import type { AspectRatioKey } from '@/types/project';

function normalizeAspectRatio(raw?: string): AspectRatioKey {
  const clean = (raw || '').trim();
  if (clean === '1:1' || clean === '9:16' || clean === '4:5') return clean;
  return '4:5';
}

export function importTxtScript(rawText: string): {
  data?: ValidatedCanonicalCarousel;
  errors: ValidationDiagnostic[];
} {
  let clean = rawText.replace(/^\uFEFF/, '').trim();
  if (!clean) {
    return { errors: [{ path: 'txt', message: 'Text script is empty.' }] };
  }

  const fenced = extractFencedBlock(clean);
  if (fenced && fenced.body.trim()) {
    clean = fenced.body.trim();
  }

  // Legacy v1 block support: "--- [layout: ...]" + "#title:" / "#body:"
  if (/^---\s*\[layout:/im.test(clean)) {
    const blocks = clean
      .split(/(?=^---\s*\[layout:)/m)
      .map((b) => b.trim())
      .filter(Boolean);

    const slides = blocks.map((block, idx) => {
      const lines = block.split(/\r?\n/);
      const layoutMatch = lines[0]?.match(/^---\s*\[layout:\s*([a-z0-9-]+)\s*\]/i);
      const fields: Record<string, string> = {};
      let currentKey = '';
      for (let i = 1; i < lines.length; i++) {
        const tag = lines[i].match(/^#(header|kicker|title|lead|body|caption):\s*(.*)$/i);
        if (tag) {
          currentKey = tag[1].toLowerCase();
          fields[currentKey] = tag[2];
        } else if (currentKey && lines[i].trim()) {
          fields[currentKey] = `${fields[currentKey] || ''}\n${lines[i]}`.trim();
        }
      }
      const type = normalizeSlideType(idx === 0 ? 'cover' : idx === blocks.length - 1 ? 'cta' : 'content');
      return {
        id: `slide-${String(idx + 1).padStart(3, '0')}`,
        type,
        headline: (fields.title || fields.header || `Slide ${idx + 1}`).trim(),
        body: [fields.lead, fields.body].filter(Boolean).join('\n\n').trim(),
        supportingText: (fields.caption || fields.kicker || '').trim(),
        visualDirection: layoutMatch?.[1] || 'Editorial layout',
        imagePrompt: '',
        layout: normalizeLayoutId(layoutMatch?.[1], type),
        background: '#FFFFFF',
      };
    });

    return validateCanonicalCarousel({
      project: {
        title: slides[0]?.headline || 'Imported Script',
        platform: 'Instagram',
        aspectRatio: '4:5',
        brandId: null,
        totalSlides: slides.length,
      },
      slides,
    });
  }

  // Standard structured TXT format: PROJECT / PLATFORM / ASPECT RATIO / SLIDE N
  const lines = clean.split(/\r?\n/);
  let title = '';
  let platform = 'Instagram';
  let aspectRatio: AspectRatioKey = '4:5';

  interface DraftSlide {
    slideLabel: string;
    type?: string;
    headline: string;
    body: string;
    supportingText: string;
    visualDirection: string;
    imagePrompt: string;
    layout?: string;
    background?: string;
  }

  const drafts: DraftSlide[] = [];
  let current: DraftSlide | null = null;
  let activeField: keyof Omit<DraftSlide, 'slideLabel'> | null = null;

  const pushCurrent = () => {
    if (current) drafts.push(current);
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const strippedLine = line.replace(/^#{1,6}\s*/, '').replace(/^\*\*|\*\*$/g, '').trim();

    if (/^SLIDE\s+\d+\b/i.test(strippedLine)) {
      pushCurrent();
      current = {
        slideLabel: strippedLine,
        headline: '',
        body: '',
        supportingText: '',
        visualDirection: '',
        imagePrompt: '',
      };
      activeField = null;
      continue;
    }

    if (!current) {
      const projMatch = strippedLine.match(/^PROJECT\s*:\s*(.+)$/i);
      if (projMatch) {
        title = projMatch[1].trim();
        continue;
      }
      const platMatch = strippedLine.match(/^PLATFORM\s*:\s*(.+)$/i);
      if (platMatch) {
        platform = platMatch[1].trim();
        continue;
      }
      const ratioMatch = strippedLine.match(/^ASPECT\s*RATIO\s*:\s*(.+)$/i);
      if (ratioMatch) {
        aspectRatio = normalizeAspectRatio(ratioMatch[1]);
        continue;
      }
      // Fallback: if user pasted paragraphs without SLIDE headers, create slide on the fly
      if (!/^(PROJECT|PLATFORM|ASPECT\s*RATIO)\s*:/i.test(strippedLine)) {
        current = {
          slideLabel: 'SLIDE 1',
          headline: strippedLine,
          body: '',
          supportingText: '',
          visualDirection: '',
          imagePrompt: '',
        };
        activeField = 'body';
      }
      continue;
    }

    const kv = line.match(
      /^(?:\*{1,2})?(TYPE|HOOK|HEADLINE|TITLE|BODY|CONTENT|SUPPORTING(?:\s+TEXT)?|SUB[\s-]*HEADLINE|CTA|VISUAL(?:\s+DIRECTION)?|IMAGE\s+PROMPT|LAYOUT|BACKGROUND)(?:\*{1,2})?\s*:\s*(.*)$/i
    );
    if (kv) {
      const key = kv[1].toUpperCase().replace(/[\s-]+/g, ' ').trim();
      const val = kv[2].replace(/\\n/g, '\n').trim();
      if (key === 'TYPE') {
        current.type = val;
        activeField = 'type';
      } else if (key === 'HEADLINE' || key === 'HOOK' || key === 'TITLE') {
        current.headline = val;
        activeField = 'headline';
      } else if (key === 'BODY' || key === 'CONTENT') {
        current.body = val;
        activeField = 'body';
      } else if (key.startsWith('SUPPORTING') || key === 'SUBHEADLINE' || key === 'SUB HEADLINE' || key === 'CTA') {
        current.supportingText = val;
        activeField = 'supportingText';
      } else if (key.startsWith('VISUAL')) {
        current.visualDirection = val;
        activeField = 'visualDirection';
      } else if (key === 'IMAGE PROMPT') {
        current.imagePrompt = val;
        activeField = 'imagePrompt';
      } else if (key === 'LAYOUT') {
        current.layout = val;
        activeField = 'layout';
      } else if (key === 'BACKGROUND') {
        current.background = val;
        activeField = 'background';
      }
    } else if (activeField && activeField !== 'type' && activeField !== 'layout' && activeField !== 'background') {
      current[activeField] = [current[activeField], line].filter(Boolean).join('\n');
    }
  }

  pushCurrent();

  if (drafts.length === 0) {
    return {
      errors: [
        {
          path: 'txt',
          message: 'Could not detect any SLIDE blocks. Use "Slide 1", "Hook :", "Headline :", and "Body :" lines.',
        },
      ],
    };
  }

  const errors: ValidationDiagnostic[] = [];
  const slides = drafts.map((d, idx) => {
    if (!d.headline.trim()) {
      errors.push({
        path: `${d.slideLabel}.headline`,
        message: `${d.slideLabel} is missing a Hook/Headline.`,
      });
    }
    const smart = inferSmartSlideTypeAndLayout(
      idx,
      drafts.length,
      d.headline.trim(),
      d.supportingText.trim(),
      d.body.trim()
    );
    const hasRawType = Boolean(d.type?.trim());
    const hasRawLayout = Boolean(d.layout?.trim());
    const type = hasRawType ? normalizeSlideType(d.type) : smart.type;
    const layout = hasRawLayout
      ? normalizeLayoutId(d.layout, type)
      : hasRawType
        ? normalizeLayoutId(undefined, type)
        : smart.layout;
    return {
      id: `slide-${String(idx + 1).padStart(3, '0')}`,
      type,
      headline: d.headline.trim() || `Slide ${idx + 1}`,
      body: d.body.trim(),
      supportingText: d.supportingText.trim(),
      visualDirection: d.visualDirection.trim() || 'Clean editorial hierarchy',
      imagePrompt: d.imagePrompt.trim(),
      layout,
      background: normalizeHexColor(d.background, layout === 'cta-closing' ? '#1F2933' : '#FFFFFF'),
    };
  });

  if (errors.length > 0) {
    return { errors };
  }

  return validateCanonicalCarousel({
    project: {
      title: title || slides[0]?.headline || 'Imported Carousel',
      platform,
      aspectRatio,
      brandId: null,
      totalSlides: slides.length,
    },
    slides,
  });
}
