import { jsPDF } from 'jspdf';
import { drawCozelPdfLogo } from '@/services/export/pdfBrandLogo';
import { VIDEO_STYLE_LABELS } from '@/services/video/videoScriptEngine';
import { PIPELINE_STAGES } from '@/types/pipeline';
import type { VideoPlatform, VideoScenePhase, VideoScriptRecord } from '@/types/videoScript';

const PLATFORM_LABELS: Record<VideoPlatform, string> = {
  reels: 'Instagram Reels',
  tiktok: 'TikTok',
  shorts: 'YouTube Shorts',
};

const PHASE_COLORS: Record<
  VideoScenePhase,
  { fill: readonly [number, number, number]; text: readonly [number, number, number] }
> = {
  hook: { fill: [252, 231, 243], text: [157, 23, 77] },
  problem: { fill: [254, 243, 199], text: [146, 64, 14] },
  value: { fill: [224, 242, 254], text: [7, 89, 133] },
  proof: { fill: [237, 233, 254], text: [91, 33, 182] },
  cta: { fill: [209, 250, 229], text: [6, 95, 70] },
};

/**
 * Replace Unicode characters unsupported by Helvetica WinAnsi encoding
 * with clean ASCII equivalents so exported PDFs never contain broken glyphs.
 */
export function sanitizePdfText(input: string): string {
  return String(input || '')
    .replace(/\r\n/g, '\n')
    .replace(/→|➔|➜/g, '->')
    .replace(/←/g, '<-')
    .replace(/—|–/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/…/g, '...')
    .replace(/•/g, '|')
    .replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/[^\t\n\x20-\x7E\xA0-\xFF]/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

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

/**
 * Exports a Reels / TikTok / YouTube Shorts script into a clean, structured A4 vector PDF
 * ready to share with clients, talent, and production crews.
 */
export function exportVideoScriptToPdf(
  script: VideoScriptRecord,
  options?: { save?: boolean; logoDataUrl?: string | null }
): jsPDF {
  const pageWidth = 595.28; // A4 portrait width (pt)
  const pageHeight = 841.89; // A4 portrait height (pt)
  const margin = 36;
  const contentWidth = pageWidth - margin * 2; // 523.28pt
  const footerLimitY = pageHeight - 40;

  // Storyboard 3-column table widths
  const col1Width = 82; // Scene & Timecode
  const col2Width = 275; // Spoken Audio / Voice Over
  const col3Width = contentWidth - col1Width - col2Width; // 166.28pt (Production Notes)

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
    compress: true,
  });

  const stageLabel =
    PIPELINE_STAGES.find((st) => st.id === script.pipelineStage)?.label || script.pipelineStage;
  const platformLabel = PLATFORM_LABELS[script.platform] || script.platform.toUpperCase();
  const styleLabel = VIDEO_STYLE_LABELS[script.style] || script.style;
  const shortHeaderTitle = sanitizePdfText(script.title || 'Script Video').slice(0, 56);

  let y = margin;

  // --- 1. HEADER & METADATA SUMMARY CARD ---
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  const titleLines = doc.splitTextToSize(
    sanitizePdfText(script.title || 'Script Video Pendek'),
    contentWidth - 82
  ) as string[];
  const titleBlockH = titleLines.length * 19;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const halfColW = (contentWidth - 40) / 2;
  const metaRows: Array<[string[], string[]]> = [
    [
      buildMetaLine(doc, 'Platform', platformLabel, halfColW),
      buildMetaLine(doc, 'Gaya Penyajian', styleLabel, halfColW),
    ],
    [
      buildMetaLine(
        doc,
        'Durasi & Kata',
        `~${script.estimatedDurationSec} dtk (Target ${script.durationTarget}) | ${script.estimatedWords} kata | ${script.scenes.length} scene`,
        halfColW
      ),
      buildMetaLine(
        doc,
        'Tahap & Jadwal',
        `${stageLabel} | ${formatScheduledDateLabel(script.scheduledDate)}`,
        halfColW
      ),
    ],
  ];

  if (script.objective?.trim() || script.targetAudience?.trim()) {
    metaRows.push([
      buildMetaLine(doc, 'Objective', script.objective || '-', halfColW),
      buildMetaLine(doc, 'Target Audiens', script.targetAudience || '-', halfColW),
    ]);
  }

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
  const eyebrowParts = ['COZEL STUDIO', 'SHORT-FORM VIDEO SCRIPT'];
  if (script.brandName?.trim()) {
    eyebrowParts.push(`BRAND: ${sanitizePdfText(script.brandName).toUpperCase()}`);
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

  // --- 2. 3 VARIASI HOOK CALLOUT CARD ---
  const hooks = (script.hookVariations || []).map((h) => sanitizePdfText(h)).filter(Boolean);
  if (hooks.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const wrappedHooks = hooks.map((h, i) =>
      doc.splitTextToSize(`Hook ${i + 1}: ${h}`, contentWidth - 28) as string[]
    );
    const hooksInnerH = wrappedHooks.reduce((acc, lines) => acc + lines.length * 11.5 + 3, 0);
    const hooksBoxH = 26 + hooksInnerH + 6;

    doc.setFillColor(248, 250, 249);
    doc.setDrawColor(216, 224, 220);
    doc.roundedRect(margin, y, contentWidth, hooksBoxH, 6, 6, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(79, 123, 112);
    doc.text('3 VARIASI HOOK (A/B TEST 3 DETIK PERTAMA)', margin + 14, y + 16);

    let hy = y + 30;
    wrappedHooks.forEach((lines) => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(31, 41, 55);
      doc.text(lines, margin + 14, hy);
      hy += lines.length * 11.5 + 3;
    });

    y += hooksBoxH + 14;
  }

  // --- 3. SCENE-BY-SCENE STORYBOARD TABLE ---
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(24, 36, 33);
  doc.text(`Naskah & Keterangan Produksi (${script.scenes.length} Scene)`, margin, y);
  y += 8;

  const drawContinuationHeader = (startY: number): number => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(79, 123, 112);
    doc.text(`COZEL VIDEO SCRIPT  |  ${shortHeaderTitle}`, margin, startY + 9);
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
    doc.text('SCENE & WAKTU', margin + 8, startY + 15);
    doc.text('NASKAH SPOKEN AUDIO / VOICE OVER', margin + col1Width + 10, startY + 15);
    doc.text('KETERANGAN PRODUKSI', margin + col1Width + col2Width + 10, startY + 15);
    return startY + th;
  };

  y = drawTableHeader(y);

  const cellPadX = 9;
  const cellPadY = 10;

  script.scenes.forEach((scene, idx) => {
    // Prepare Column 2 lines (9.5pt prominent script)
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    const spokenClean = sanitizePdfText(scene.spokenAudio || '(Tanpa dialog — visual shot)');
    const spokenLines = doc.splitTextToSize(spokenClean, col2Width - cellPadX * 2) as string[];
    const col2Height = spokenLines.length * 13.2 + cellPadY * 2;

    // Prepare Column 3 compact small-print notes (7.5pt)
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    const noteItems: Array<{ label: string; lines: string[] }> = [];
    if (scene.visualShot?.trim()) {
      noteItems.push({
        label: 'Visual:',
        lines: doc.splitTextToSize(
          `Visual: ${sanitizePdfText(scene.visualShot)}`,
          col3Width - cellPadX * 2
        ) as string[],
      });
    }
    if (scene.onScreenText?.trim()) {
      noteItems.push({
        label: 'Teks Layar:',
        lines: doc.splitTextToSize(
          `Teks Layar: ${sanitizePdfText(scene.onScreenText)}`,
          col3Width - cellPadX * 2
        ) as string[],
      });
    }
    if (scene.sfxNote?.trim()) {
      noteItems.push({
        label: 'SFX / Transisi:',
        lines: doc.splitTextToSize(
          `SFX / Transisi: ${sanitizePdfText(scene.sfxNote)}`,
          col3Width - cellPadX * 2
        ) as string[],
      });
    }
    const notesLineCount = noteItems.reduce((sum, n) => sum + n.lines.length, 0);
    const col3Height =
      notesLineCount > 0 ? notesLineCount * 10.2 + Math.max(0, noteItems.length - 1) * 3.5 + cellPadY * 2 : 36;

    const col1MinHeight = 56;
    const rowHeight = Math.max(col1MinHeight, col2Height, col3Height);

    // Page break if row won't fit comfortably
    if (y + rowHeight > footerLimitY) {
      doc.addPage();
      y = drawContinuationHeader(margin);
      y = drawTableHeader(y);
    }

    // Alternating row background & borders
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 249);
    } else {
      doc.setFillColor(255, 255, 255);
    }
    doc.setDrawColor(216, 224, 220);
    doc.rect(margin, y, contentWidth, rowHeight, 'FD');

    // Vertical column dividers
    doc.line(margin + col1Width, y, margin + col1Width, y + rowHeight);
    doc.line(
      margin + col1Width + col2Width,
      y,
      margin + col1Width + col2Width,
      y + rowHeight
    );

    // Column 1: Scene number + Phase pill + Timecode + Duration
    const phaseStyle = PHASE_COLORS[scene.phase] || PHASE_COLORS.value;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(24, 36, 33);
    doc.text(`Scene ${scene.sceneNumber || idx + 1}`, margin + cellPadX, y + 17);

    const phaseText = String(scene.phase || 'value').toUpperCase();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    const pillW = Math.min(col1Width - 16, doc.getTextWidth(phaseText) + 10);
    doc.setFillColor(phaseStyle.fill[0], phaseStyle.fill[1], phaseStyle.fill[2]);
    doc.roundedRect(margin + cellPadX, y + 22, pillW, 13, 3, 3, 'F');
    doc.setTextColor(phaseStyle.text[0], phaseStyle.text[1], phaseStyle.text[2]);
    doc.text(phaseText, margin + cellPadX + 5, y + 31);

    doc.setFont('courier', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(75, 85, 99);
    doc.text(sanitizePdfText(scene.timeRange || '00:00'), margin + cellPadX, y + 46);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(107, 114, 128);
    doc.text(`(${scene.durationSec || 0} detik)`, margin + cellPadX, y + 57);

    // Column 2: Prominent Spoken Audio / Voice Over
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(17, 24, 39);
    doc.text(spokenLines, margin + col1Width + cellPadX, y + 18, { lineHeightFactor: 1.38 });

    // Column 3: Compact Small-Print Production Notes
    let ny = y + 16;
    noteItems.forEach((note) => {
      note.lines.forEach((lineStr, lIdx) => {
        if (lIdx === 0 && lineStr.startsWith(note.label)) {
          const rest = lineStr.slice(note.label.length).trimStart();
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(7.5);
          doc.setTextColor(79, 123, 112);
          doc.text(note.label, margin + col1Width + col2Width + cellPadX, ny);
          const labelW = doc.getTextWidth(note.label);
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(75, 85, 99);
          doc.text(rest, margin + col1Width + col2Width + cellPadX + labelW + 2.5, ny);
        } else {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7.5);
          doc.setTextColor(75, 85, 99);
          doc.text(lineStr, margin + col1Width + col2Width + cellPadX, ny);
        }
        ny += 10.2;
      });
      ny += 3.5;
    });

    y += rowHeight;
  });

  y += 16;

  // --- 4. B-ROLL CHECKLIST & CAPTION / HASHTAGS ---
  const brollItems = (script.brollChecklist || []).map((b) => sanitizePdfText(b)).filter(Boolean);
  const captionClean = sanitizePdfText(script.caption || '');
  const hashtagsClean = sanitizePdfText((script.hashtags || []).join(' '));

  if (brollItems.length > 0 || captionClean || hashtagsClean) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const wrappedBroll = brollItems.map(
      (item) => doc.splitTextToSize(item, contentWidth - 42) as string[]
    );
    const brollBoxH =
      brollItems.length > 0
        ? 26 + wrappedBroll.reduce((acc, ls) => acc + ls.length * 11.5 + 4, 0) + 6
        : 0;

    const wrappedCaption = captionClean
      ? (doc.splitTextToSize(captionClean, contentWidth - 28) as string[])
      : [];
    const wrappedTags = hashtagsClean
      ? (doc.splitTextToSize(hashtagsClean, contentWidth - 28) as string[])
      : [];
    const captionBoxH =
      wrappedCaption.length > 0 || wrappedTags.length > 0
        ? 26 + wrappedCaption.length * 11.5 + (wrappedTags.length > 0 ? wrappedTags.length * 11 + 6 : 0) + 8
        : 0;

    const neededFooterSectionH = brollBoxH + captionBoxH + (brollBoxH > 0 && captionBoxH > 0 ? 10 : 0);
    if (y + neededFooterSectionH > footerLimitY) {
      doc.addPage();
      y = drawContinuationHeader(margin);
    }

    if (brollItems.length > 0) {
      doc.setFillColor(248, 250, 249);
      doc.setDrawColor(216, 224, 220);
      doc.roundedRect(margin, y, contentWidth, brollBoxH, 6, 6, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(79, 123, 112);
      doc.text('CHECKLIST PENGAMBILAN B-ROLL', margin + 14, y + 17);

      let by = y + 31;
      wrappedBroll.forEach((lines) => {
        doc.setDrawColor(148, 163, 184);
        doc.rect(margin + 14, by - 7, 8, 8, 'D');
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(31, 41, 55);
        doc.text(lines, margin + 28, by);
        by += lines.length * 11.5 + 4;
      });
      y += brollBoxH + 10;
    }

    if (wrappedCaption.length > 0 || wrappedTags.length > 0) {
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
  }

  // --- 5. PAGE FOOTERS ACROSS ALL PAGES ---
  const totalPages = doc.getNumberOfPages();
  const shortFooterTitle = sanitizePdfText(script.title || 'Script Video').slice(0, 64);
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(229, 234, 231);
    doc.line(margin, pageHeight - 30, pageWidth - margin, pageHeight - 30);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(120, 128, 125);
    doc.text(`Cozel Video Script - ${shortFooterTitle}`, margin, pageHeight - 18);
    doc.text(`Halaman ${p} / ${totalPages}`, pageWidth - margin, pageHeight - 18, {
      align: 'right',
    });
  }

  if (options?.save !== false) {
    const slug = (script.title || 'video-script')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    doc.save(`${slug || 'video-script'}-script.pdf`);
  }

  return doc;
}
