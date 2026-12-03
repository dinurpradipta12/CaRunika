import type { Project, Slide, TextSlideElement } from '@/types/project';

function esc(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function applyTextTransform(text: string, mode: TextSlideElement['textTransform']): string {
  if (mode === 'uppercase') return text.toUpperCase();
  if (mode === 'lowercase') return text.toLowerCase();
  if (mode === 'capitalize') {
    return text.replace(/\b\w/g, (ch) => ch.toUpperCase());
  }
  return text;
}

function wrapTextLines(text: string, widthPx: number, fontSizePx: number, letterSpacing: number): string[] {
  const effectiveAdvance = fontSizePx * 0.55 + (letterSpacing / 1000) * fontSizePx;
  const maxChars = Math.max(6, Math.floor(widthPx / Math.max(2, effectiveAdvance)));
  const out: string[] = [];

  for (const para of text.split(/\r?\n/)) {
    const trimmed = para.trim();
    if (!trimmed) {
      out.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (candidate.length <= maxChars) {
        line = candidate;
      } else {
        if (line) out.push(line);
        if (word.length > maxChars) {
          out.push(word.slice(0, maxChars));
          line = word.slice(maxChars);
        } else {
          line = word;
        }
      }
    }
    if (line) out.push(line);
  }
  return out;
}

export function generateSlideThumbnailSvg(
  slide: Slide,
  width: number,
  height: number,
  previewWidth = 360
): string {
  const thumbW = Math.max(160, Math.round(previewWidth));
  const thumbH = Math.round((height / Math.max(width, 1)) * thumbW);
  const scale = thumbW / Math.max(width, 1);

  const visible = [...slide.elements]
    .filter((el) => !el.hidden)
    .sort((a, b) => a.zIndex - b.zIndex);

  const defs: string[] = [];
  const bg = slide.background || '#FFFFFF';
  let bgFill = esc(bg);

  if (slide.backgroundGradientStops && slide.backgroundGradientStops.length >= 2) {
    const stopsMarkup = slide.backgroundGradientStops
      .map((s) => `<stop offset="${Math.round(s.offset * 100)}%" stop-color="${esc(s.color)}" />`)
      .join('');
    defs.push(
      `<linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">${stopsMarkup}</linearGradient>`
    );
    bgFill = 'url(#bgGrad)';
  } else if (slide.backgroundGradientTo) {
    defs.push(
      `<linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${esc(bg)}" /><stop offset="100%" stop-color="${esc(slide.backgroundGradientTo)}" /></linearGradient>`
    );
    bgFill = 'url(#bgGrad)';
  }

  let clipCounter = 0;

  const pieces = visible
    .map((el) => {
      const x = Math.round(el.x * scale);
      const y = Math.round(el.y * scale);
      const w = Math.max(2, Math.round(el.width * scale));
      const h = Math.max(2, Math.round(el.height * scale));
      const opacity = el.opacity ?? 1;

      if (el.type === 'rect') {
        const r = Math.min(Math.round((el.borderRadius || 0) * scale), Math.floor(Math.min(w, h) / 2));
        const fillAttr = el.fill === 'transparent' ? 'none' : esc(el.fill);
        const strokeAttr =
          el.strokeWidth > 0 && el.stroke !== 'transparent'
            ? ` stroke="${esc(el.stroke)}" stroke-width="${Math.max(1, el.strokeWidth * scale).toFixed(2)}"`
            : '';
        return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fillAttr}" opacity="${opacity}"${strokeAttr} />`;
      }

      if (el.type === 'circle') {
        const fillAttr = el.fill === 'transparent' ? 'none' : esc(el.fill);
        const strokeAttr =
          el.strokeWidth > 0 && el.stroke !== 'transparent'
            ? ` stroke="${esc(el.stroke)}" stroke-width="${Math.max(1, el.strokeWidth * scale).toFixed(2)}"`
            : '';
        return `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}" fill="${fillAttr}" opacity="${opacity}"${strokeAttr} />`;
      }

      if (el.type === 'line' || el.type === 'divider') {
        return `<rect x="${x}" y="${y}" width="${w}" height="${Math.max(1, h)}" fill="${esc(el.fill)}" opacity="${opacity}" />`;
      }

      if (el.type === 'image' || el.type === 'logo') {
        if (el.src.startsWith('data:image/')) {
          const r = Math.min(Math.round((el.borderRadius || 0) * scale), Math.floor(Math.min(w, h) / 2));
          let clipAttr = '';
          if (r > 0) {
            const clipId = `clip_${++clipCounter}`;
            defs.push(`<clipPath id="${clipId}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" /></clipPath>`);
            clipAttr = ` clip-path="url(#${clipId})"`;
          }
          const aspect = el.fit === 'contain' ? 'xMidYMid meet' : 'xMidYMid slice';
          return `<image href="${esc(el.src)}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="${aspect}" opacity="${opacity}"${clipAttr} />`;
        }
        return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="#CBD5E1" opacity="0.6" />`;
      }

      if (el.type === 'text' || el.type === 'heading' || el.type === 'paragraph') {
        const txt = el as TextSlideElement;
        const fontSize = Math.max(6, txt.fontSize * scale);
        const lineHeight = txt.lineHeight || 1.35;
        const transformed = applyTextTransform(txt.text || '', txt.textTransform);
        const allLines = wrapTextLines(transformed, w, fontSize, txt.letterSpacing || 0);
        const maxVisibleLines = Math.max(1, Math.floor(h / Math.max(fontSize * lineHeight * 0.9, 1)) + 1);
        const lines = allLines.slice(0, maxVisibleLines);
        if (allLines.length > maxVisibleLines && lines.length > 0) {
          lines[lines.length - 1] = `${lines[lines.length - 1].slice(0, -1)}…`;
        }

        const anchor = txt.textAlign === 'center' ? 'middle' : txt.textAlign === 'right' ? 'end' : 'start';
        const tx = txt.textAlign === 'center' ? x + w / 2 : txt.textAlign === 'right' ? x + w : x;
        const stepY = fontSize * lineHeight;
        const letterSpAttr =
          txt.letterSpacing && txt.letterSpacing !== 0
            ? ` letter-spacing="${((txt.letterSpacing / 1000) * fontSize).toFixed(2)}px"`
            : '';
        const italicAttr = txt.italic ? ' font-style="italic"' : '';
        const underlineAttr = txt.underline ? ' text-decoration="underline"' : '';
        const fillColor = txt.color === 'transparent' ? 'none' : esc(txt.color);
        const strokeAttr =
          txt.strokeWidth && txt.strokeWidth > 0
            ? ` stroke="${esc(txt.strokeColor || '#FFFFFF')}" stroke-width="${Math.max(0.8, txt.strokeWidth * scale).toFixed(2)}" paint-order="stroke"`
            : '';

        const tspans = lines
          .map((line, i) => {
            const dy = i === 0 ? fontSize * 0.92 : stepY;
            return `<tspan x="${tx}" dy="${dy.toFixed(2)}">${esc(line)}</tspan>`;
          })
          .join('');
        return `<text x="${tx}" y="${y}" text-anchor="${anchor}" font-family="${esc(txt.fontFamily)}, sans-serif" font-size="${fontSize.toFixed(2)}" font-weight="${txt.fontWeight}" fill="${fillColor}" opacity="${opacity}"${italicAttr}${underlineAttr}${letterSpAttr}${strokeAttr}>${tspans}</text>`;
      }

      if (el.type === 'svg' && el.svgContent) {
        const inner = el.svgContent
          .replace(/^[\s\S]*?<svg[^>]*>/i, '')
          .replace(/<\/svg>[\s\S]*$/i, '');
        const viewBoxMatch = el.svgContent.match(/viewBox=["']([^"']+)["']/i);
        const vb = viewBoxMatch ? ` viewBox="${esc(viewBoxMatch[1])}"` : '';
        return `<svg x="${x}" y="${y}" width="${w}" height="${h}"${vb} opacity="${opacity}">${inner}</svg>`;
      }

      return '';
    })
    .join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${thumbW}" height="${thumbH}" viewBox="0 0 ${thumbW} ${thumbH}">
    ${defs.length > 0 ? `<defs>${defs.join('')}</defs>` : ''}
    <rect width="${thumbW}" height="${thumbH}" fill="${bgFill}" />
    ${pieces}
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function generateProjectThumbnail(project: Project): string | undefined {
  const firstSlide = project.slides[0];
  if (!firstSlide) return undefined;
  return generateSlideThumbnailSvg(firstSlide, project.width, project.height, 420);
}
