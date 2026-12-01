import { jsPDF } from 'jspdf';
import { drawCozelPdfLogo } from '@/services/export/pdfBrandLogo';
import { sanitizePdfText } from '@/services/export/videoScriptPdfExporter';
import { PIPELINE_STAGES, type PipelineStage } from '@/types/pipeline';
import type { Project } from '@/types/project';
import { classifyDeckChannel } from '@/utils/socialTextFormatter';

export interface ContentScriptSection {
  label: string;
  badge?: string;
  headline?: string;
  body: string;
  notes?: string;
}

export interface ContentScriptPdfInput {
  title: string;
  platform: string; // e.g. 'Instagram Carousel' | 'Threads' | 'LinkedIn' | 'Carousel'
  pillar?: string;
  funnel?: string;
  brandName?: string;
  scheduledDate?: string;
  stage?: PipelineStage | string;
  sections: ContentScriptSection[];
  caption?: string;
  hashtags?: string[];
}

const ROLE_COLORS: Record<
  string,
  { fill: readonly [number, number, number]; text: readonly [number, number, number] }
> = {
  COVER: { fill: [252, 231, 243], text: [157, 23, 77] },
  HOOK: { fill: [252, 231, 243], text: [157, 23, 77] },
  PROBLEM: { fill: [254, 243, 199], text: [146, 64, 14] },
  KONTEN: { fill: [224, 242, 254], text: [7, 89, 133] },
  VALUE: { fill: [224, 242, 254], text: [7, 89, 133] },
  PROOF: { fill: [237, 233, 254], text: [91, 33, 182] },
  CTA: { fill: [209, 250, 229], text: [6, 95, 70] },
  CLOSING: { fill: [209, 250, 229], text: [6, 95, 70] },
};

function formatScheduledDateLabel(isoDate?: string): string {
  if (!isoDate) return 'Belum dijadwalkan';
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return sanitizePdfText(isoDate);
  return parsed.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function buildMetaLine(doc: jsPDF, label: string, value: string, maxWidth: number): string[] {
  return doc.splitTextToSize(sanitizePdfText(`${label}: ${value || '-'}`), maxWidth) as string[];
}

function resolveBadgeColor(badge?: string) {
  const key = (badge || '').toUpperCase();
  for (const [k, v] of Object.entries(ROLE_COLORS)) {
    if (key.includes(k)) return v;
  }
  return { fill: [236, 241, 239] as const, text: [55, 84, 76] as const };
}

/**
 * Build a ContentScriptPdfInput from any Carousel / Threads / LinkedIn Project.
 */
export function buildContentScriptPdfInputFromProject(
  project: Project,
  extra?: { pillar?: string; funnel?: string }
): ContentScriptPdfInput {
  const channel = classifyDeckChannel(project.platform);
  const platformLabel =
    channel === 'threads'
      ? 'Threads'
      : channel === 'linkedin'
        ? 'LinkedIn'
        : project.platform || 'Instagram Carousel';

  const totalSlides = project.slides.length;
  const sections: ContentScriptSection[] = project.slides.map((slide, idx) => {
    const isFirst = idx === 0;
    const isLast = idx === totalSlides - 1 && totalSlides > 1;
    const badge =
      channel === 'threads'
        ? isFirst
          ? 'HOOK'
          : isLast
            ? 'CTA'
            : 'POST'
        : channel === 'linkedin'
          ? isFirst
            ? 'HOOK'
            : isLast
              ? 'CLOSING'
              : 'BODY'
          : isFirst
            ? 'COVER'
            : isLast
              ? 'CTA'
              : 'KONTEN';

    const notesParts: string[] = [];
    if (slide.supportingText?.trim()) {
      notesParts.push(`Sub/Badge: ${slide.supportingText.trim()}`);
    }
    if (channel === 'carousel' && slide.layout) {
      notesParts.push(`Layout: ${slide.layout}`);
    }

    return {
      label:
        channel === 'threads'
          ? `Post ${idx + 1}`
          : channel === 'linkedin'
            ? `Bagian ${idx + 1}`
            : `Slide ${String(idx + 1).padStart(2, '0')}`,
      badge,
      headline: slide.headline?.trim() || undefined,
      body: slide.body?.trim() || '',
      notes: notesParts.join('\n') || undefined,
    };
  });

  return {
    title: project.title,
    platform: platformLabel,
    pillar: extra?.pillar || project.brandSnapshot?.name || undefined,
    funnel: extra?.funnel,
    brandName: project.brandSnapshot?.name,
    scheduledDate: project.scheduledDate,
    stage: project.pipelineStage || project.status,
    sections,
    caption: project.caption,
    hashtags: project.hashtags,
  };
}

/**
 * Parse a plain multi-line script string (e.g. from Content Plan notes) into structured sections.
 */
export function buildContentScriptPdfInputFromPlainText(params: {
  title: string;
  platform: string;
  scriptText: string;
  pillar?: string;
  funnel?: string;
  brandName?: string;
  scheduledDate?: string;
  stage?: string;
}): ContentScriptPdfInput {
  const raw = (params.scriptText || '').trim();
  const blocks = raw
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  const sections: ContentScriptSection[] =
    blocks.length > 0
      ? blocks.map((block, idx) => {
          const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
          const first = lines[0] || '';
          const slideMatch = first.match(/^(?:Slide|Post|Scene|Bagian)\s*(\d+)[:.\-\s]*(.*)$/i);
          if (slideMatch) {
            const label = first.split(':')[0].trim().slice(0, 18);
            const restFirst = slideMatch[2]?.trim() || '';
            const restLines = lines.slice(1);
            return {
              label,
              badge: idx === 0 ? 'HOOK' : idx === blocks.length - 1 && blocks.length > 1 ? 'CTA' : 'KONTEN',
              headline: restFirst || undefined,
              body: restLines.join('\n') || restFirst,
            };
          }
          const bracketMatch = first.match(/^\[([^\]]+)\]\s*(.*)$/);
          if (bracketMatch) {
            return {
              label: `Bagian ${idx + 1}`,
              badge: bracketMatch[1].toUpperCase().slice(0, 12),
              headline: bracketMatch[2] || undefined,
              body: lines.slice(1).join('\n') || bracketMatch[2] || '',
            };
          }
          return {
            label: `Bagian ${idx + 1}`,
            badge: idx === 0 ? 'HOOK' : idx === blocks.length - 1 && blocks.length > 1 ? 'CTA' : 'KONTEN',
            headline: lines.length > 1 ? lines[0] : undefined,
            body: lines.length > 1 ? lines.slice(1).join('\n') : block,
          };
        })
      : [
          {
            label: 'Bagian 1',
            badge: 'KONTEN',
            body: raw || 'Belum ada isi script.',
          },
        ];

  return {
    title: params.title,
    platform: params.platform || 'Carousel',
    pillar: params.pillar,
    funnel: params.funnel,
    brandName: params.brandName,
    scheduledDate: params.scheduledDate,
    stage: params.stage,
    sections,
  };
}

/**
 * Exports any Content Script (Carousel, Threads, LinkedIn, or Content Plan Script)
 * into a clean, structured A4 vector PDF matching Cozel's Reels Script PDF layout.
 */
export function exportContentScriptToPdf(
  input: ContentScriptPdfInput,
  options?: { save?: boolean; logoDataUrl?: string | null }
): jsPDF {
  const pageWidth = 595.28; // A4 portrait width (pt)
  const pageHeight = 841.89; // A4 portrait height (pt)
  const margin = 36;
  const contentWidth = pageWidth - margin * 2; // 523.28pt
  const footerLimitY = pageHeight - 40;

  // 3-column structured script table widths (matching Reels Script PDF)
  const col1Width = 82; // Slide / Bagian & Role
  const col2Width = 285; // Headline & Isi Naskah
  const col3Width = contentWidth - col1Width - col2Width; // 156.28pt (Visual / Catatan / CTA)

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
    compress: true,
  });

  const stageLabel =
    PIPELINE_STAGES.find((st) => st.id === input.stage)?.label ||
    (input.stage ? sanitizePdfText(String(input.stage)) : 'Drafting');
  const shortHeaderTitle = sanitizePdfText(input.title || 'Script Konten').slice(0, 56);
  const totalWords = input.sections.reduce((acc, s) => {
    const text = `${s.headline || ''} ${s.body || ''}`.trim();
    return acc + (text ? text.split(/\s+/).length : 0);
  }, 0);

  let y = margin;

  // --- 1. HEADER & METADATA SUMMARY CARD ---
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  const titleLines = doc.splitTextToSize(
    sanitizePdfText(input.title || 'Script Konten'),
    contentWidth - 82
  ) as string[];
  const titleBlockH = titleLines.length * 19;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const halfColW = (contentWidth - 40) / 2;
  const metaRows: Array<[string[], string[]]> = [
    [
      buildMetaLine(doc, 'Platform / Format', input.platform || 'Carousel', halfColW),
      buildMetaLine(
        doc,
        'Pillar & Funnel',
        [input.pillar || '-', input.funnel].filter(Boolean).join(' | '),
        halfColW
      ),
    ],
    [
      buildMetaLine(
        doc,
        'Struktur & Kata',
        `${input.sections.length} bagian | ~${totalWords} kata`,
        halfColW
      ),
      buildMetaLine(
        doc,
        'Tahap & Jadwal',
        `${stageLabel} | ${formatScheduledDateLabel(input.scheduledDate)}`,
        halfColW
      ),
    ],
  ];

  const metaHeights = metaRows.map(
    ([leftLines, rightLines]) => Math.max(leftLines.length, rightLines.length) * 12 + 4
  );
  const metaTotalH = metaHeights.reduce((a, b) => a + b, 0) + 12;
  const headerTopH = 26 + titleBlockH + 8;
  const headerTotalH = headerTopH + metaTotalH + 10;

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(216, 224, 220);
  doc.roundedRect(margin, y, contentWidth, headerTotalH, 8, 8, 'FD');

  // Top accent bar (#4F7B70)
  doc.setFillColor(79, 123, 112);
  doc.rect(margin, y, contentWidth, 5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(79, 123, 112);
  const eyebrowParts = ['COZEL STUDIO', 'CONTENT SCRIPT'];
  if (input.brandName?.trim()) {
    eyebrowParts.push(`BRAND: ${sanitizePdfText(input.brandName).toUpperCase()}`);
  }
  doc.text(eyebrowParts.join('  |  '), margin + 16, y + 21);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(24, 36, 33);
  doc.text(titleLines, margin + 16, y + 40);

  // Cozel Brand Logo at top-right of Header Card
  drawCozelPdfLogo(doc, {
    x: margin + contentWidth - 16 - 32,
    y: y + 12,
    size: 32,
    logoDataUrl: options?.logoDataUrl,
  });

  // Subtle gray-mint metadata box inside header
  const metaBoxY = y + headerTopH;
  doc.setFillColor(246, 248, 247);
  doc.setDrawColor(229, 234, 231);
  doc.roundedRect(margin + 12, metaBoxY, contentWidth - 24, metaTotalH, 5, 5, 'FD');

  let curMetaY = metaBoxY + 15;
  metaRows.forEach(([leftLines, rightLines], rIdx) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(55, 65, 81);
    doc.text(leftLines, margin + 20, curMetaY);
    doc.text(rightLines, margin + 24 + halfColW, curMetaY);
    curMetaY += metaHeights[rIdx];
  });

  y += headerTotalH + 14;

  // --- 2. SECTION-BY-SECTION SCRIPT TABLE ---
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(24, 36, 33);
  doc.text(`Susunan Naskah Konten (${input.sections.length} Bagian)`, margin, y);
  y += 8;

  const drawContinuationHeader = (startY: number): number => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(79, 123, 112);
    doc.text(`COZEL CONTENT SCRIPT  |  ${shortHeaderTitle}`, margin, startY + 9);
    drawCozelPdfLogo(doc, {
      x: margin + contentWidth - 16,
      y: startY - 2,
      size: 16,
      logoDataUrl: options?.logoDataUrl,
    });
    return startY + 20;
  };

  const drawTableHeader = (startY: number): number => {
    const th = 24;
    doc.setFillColor(79, 123, 112);
    doc.rect(margin, startY, contentWidth, th, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);
    doc.text('SLIDE / BAGIAN', margin + 8, startY + 15);
    doc.text('HEADLINE & ISI NASKAH', margin + col1Width + 10, startY + 15);
    doc.text('CATATAN & VISUAL', margin + col1Width + col2Width + 10, startY + 15);
    return startY + th;
  };

  y = drawTableHeader(y);

  const lineH = 11.5;
  const cellPadY = 9;

  input.sections.forEach((sec, idx) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    const headlineLines = sec.headline
      ? (doc.splitTextToSize(sanitizePdfText(sec.headline), col2Width - 20) as string[])
      : [];

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const bodyLines = sec.body
      ? (doc.splitTextToSize(sanitizePdfText(sec.body), col2Width - 20) as string[])
      : [];

    const notesLines = sec.notes
      ? (doc.splitTextToSize(sanitizePdfText(sec.notes), col3Width - 18) as string[])
      : ['-'];

    const col1H = 38;
    const col2H =
      (headlineLines.length > 0 ? headlineLines.length * 12 + 4 : 0) +
      Math.max(1, bodyLines.length) * lineH;
    const col3H = Math.max(1, notesLines.length) * lineH;
    const rowH = Math.max(46, Math.max(col1H, col2H, col3H) + cellPadY * 2);

    if (y + rowH > footerLimitY) {
      doc.addPage();
      y = drawContinuationHeader(margin);
      y = drawTableHeader(y);
    }

    // Zebra background
    if (idx % 2 === 1) {
      doc.setFillColor(249, 251, 250);
    } else {
      doc.setFillColor(255, 255, 255);
    }
    doc.setDrawColor(225, 231, 228);
    doc.rect(margin, y, contentWidth, rowH, 'FD');

    // Vertical column dividers
    doc.setDrawColor(232, 237, 235);
    doc.line(margin + col1Width, y, margin + col1Width, y + rowH);
    doc.line(margin + col1Width + col2Width, y, margin + col1Width + col2Width, y + rowH);

    // Col 1: Label & Role Badge
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(24, 36, 33);
    doc.text(sanitizePdfText(sec.label), margin + 8, y + cellPadY + 9);

    if (sec.badge) {
      const badgeColor = resolveBadgeColor(sec.badge);
      const badgeText = sanitizePdfText(sec.badge).toUpperCase().slice(0, 12);
      doc.setFillColor(badgeColor.fill[0], badgeColor.fill[1], badgeColor.fill[2]);
      doc.roundedRect(margin + 8, y + cellPadY + 15, col1Width - 16, 14, 3, 3, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(badgeColor.text[0], badgeColor.text[1], badgeColor.text[2]);
      doc.text(badgeText, margin + 12, y + cellPadY + 24.5);
    }

    // Col 2: Headline + Body
    let textY = y + cellPadY + 9;
    if (headlineLines.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(24, 36, 33);
      doc.text(headlineLines, margin + col1Width + 10, textY);
      textY += headlineLines.length * 12 + 4;
    }
    if (bodyLines.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(55, 65, 81);
      doc.text(bodyLines, margin + col1Width + 10, textY);
    }

    // Col 3: Notes / Visual
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(75, 85, 99);
    doc.text(notesLines, margin + col1Width + col2Width + 10, y + cellPadY + 9);

    y += rowH;
  });

  // --- 3. CAPTION & HASHTAGS CARD ---
  const cleanCaption = sanitizePdfText(input.caption || '');
  const cleanTags = (input.hashtags || []).map((t) => sanitizePdfText(t)).filter(Boolean);
  if (cleanCaption || cleanTags.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const wrappedCaption = cleanCaption
      ? (doc.splitTextToSize(cleanCaption, contentWidth - 28) as string[])
      : [];
    const wrappedTags =
      cleanTags.length > 0
        ? (doc.splitTextToSize(cleanTags.join(' '), contentWidth - 28) as string[])
        : [];
    const captionBoxH =
      28 +
      (wrappedCaption.length > 0 ? wrappedCaption.length * 11.5 + 8 : 0) +
      (wrappedTags.length > 0 ? wrappedTags.length * 11.5 + 6 : 0);

    y += 14;
    if (y + captionBoxH > footerLimitY) {
      doc.addPage();
      y = drawContinuationHeader(margin);
    }

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(216, 224, 220);
    doc.roundedRect(margin, y, contentWidth, captionBoxH, 6, 6, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(79, 123, 112);
    doc.text('CAPTION & HASHTAGS SIAP POSTING', margin + 14, y + 17);

    let cy = y + 31;
    if (wrappedCaption.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(31, 41, 55);
      doc.text(wrappedCaption, margin + 14, cy);
      cy += wrappedCaption.length * 11.5 + 6;
    }
    if (wrappedTags.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(79, 123, 112);
      doc.text(wrappedTags, margin + 14, cy);
    }
  }

  // --- 4. PAGE FOOTERS ACROSS ALL PAGES ---
  const totalPages = doc.getNumberOfPages();
  const shortFooterTitle = sanitizePdfText(input.title || 'Script Konten').slice(0, 64);
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(229, 234, 231);
    doc.line(margin, pageHeight - 30, pageWidth - margin, pageHeight - 30);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(120, 128, 125);
    doc.text(`Cozel Content Script - ${shortFooterTitle}`, margin, pageHeight - 18);
    doc.text(`Halaman ${p} / ${totalPages}`, pageWidth - margin, pageHeight - 18, {
      align: 'right',
    });
  }

  if (options?.save !== false) {
    const slug = (input.title || 'content-script')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    doc.save(`${slug || 'content-script'}-script.pdf`);
  }

  return doc;
}
