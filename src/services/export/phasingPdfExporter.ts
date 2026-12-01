import { jsPDF } from 'jspdf';
import { drawCozelPdfLogo } from '@/services/export/pdfBrandLogo';
import { DAY_SHORT_LABELS_ID } from '@/services/ideation/phasingEngine';
import type { ContentPhasingTimelinePlan, ScheduledContentItem } from '@/types/phasing';

const VALUE_HEX = [
  { fill: [196, 195, 227] as const, border: [157, 155, 201] as const, text: [34, 32, 58] as const }, // #C4C3E3
  { fill: [205, 216, 162] as const, border: [163, 181, 101] as const, text: [34, 43, 16] as const }, // #CDD8A2 (#A3B565)
  { fill: [252, 221, 157] as const, border: [229, 188, 105] as const, text: [59, 34, 11] as const }, // #FCDD9D
  { fill: [253, 248, 226] as const, border: [223, 214, 175] as const, text: [43, 40, 30] as const }, // #FDF8E2
];

function getValueColor(idx: number) {
  return VALUE_HEX[Math.abs(idx) % VALUE_HEX.length];
}

function truncateToLines(
  doc: jsPDF,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const lines = doc.splitTextToSize(text, maxWidth) as string[];
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  const last = kept[maxLines - 1];
  kept[maxLines - 1] = last.length > 3 ? `${last.slice(0, last.length - 2)}…` : `${last}…`;
  return kept;
}

/**
 * Render Content Phasing (Week 1-5) + Content Timeline Calendar Grid (Week 1-5 x Senin-Minggu)
 * into a single crisp high-definition vector PDF page.
 */
export function exportPhasingTimelineToPdf(
  plan: ContentPhasingTimelinePlan,
  options?: { save?: boolean; logoDataUrl?: string | null }
): jsPDF {
  const pageWidth = 1280;
  const margin = 36;
  const contentWidth = pageWidth - margin * 2;
  const colCount = 7;
  const weekColWidth = 92;
  const dayColWidth = (contentWidth - weekColWidth) / colCount;

  // Pre-calculate per-week height so everything fits comfortably on 1 HD page
  const itemCardHeight = 44;
  const itemGap = 5;
  const weekHeights = plan.weeks.map((week) => {
    let maxInDay = 0;
    week.days.slice(0, 7).forEach((day) => {
      const count = plan.items.filter((it) => it.dateIso === day.isoDate).length;
      if (count > maxInDay) maxInDay = count;
    });
    const needed = 30 + maxInDay * (itemCardHeight + itemGap) + 12;
    return Math.max(92, needed);
  });

  const headerHeight = 104;
  const phasingSectionHeight = 148;
  const calendarHeaderHeight = 28;
  const totalCalendarHeight = calendarHeaderHeight + weekHeights.reduce((a, b) => a + b, 0);
  const footerHeight = 30;
  const pageHeight = Math.max(
    780,
    margin * 2 + headerHeight + phasingSectionHeight + 28 + totalCalendarHeight + footerHeight
  );

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'pt',
    format: [pageWidth, pageHeight],
    compress: true,
  });

  // Canvas background (#FAF9F6)
  doc.setFillColor(250, 249, 246);
  doc.rect(0, 0, pageWidth, pageHeight, 'F');

  let y = margin;

  // Header Banner
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(223, 218, 201);
  doc.roundedRect(margin, y, contentWidth, headerHeight, 10, 10, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(80, 78, 118); // #504E76
  doc.text('COZEL - CONTENT SYSTEM MANAGEMENT • CONTENT PHASING & TIMELINE', margin + 16, y + 20);

  doc.setFontSize(17);
  doc.setTextColor(34, 32, 58);
  doc.text(`${plan.title} — ${plan.monthLabel}`, margin + 16, y + 43);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(90, 86, 75);
  doc.text(
    `Objective: ${plan.brandObjective}  •  Strategi: ${plan.strategyLabel}  •  Total Terjadwal: ${plan.items.length} konten`,
    margin + 16,
    y + 60
  );

  // Proportion summary badges inside header
  let pillX = margin + 16;
  const pillY = y + 72;
  plan.valueProportions.forEach((vp) => {
    const c = getValueColor(vp.colorIndex);
    const label = `${vp.valueName}: ${vp.actualCount} (${vp.actualPct}% / target ${vp.targetPct}%)`;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    const w = doc.getTextWidth(label) + 16;
    doc.setFillColor(c.fill[0], c.fill[1], c.fill[2]);
    doc.setDrawColor(c.border[0], c.border[1], c.border[2]);
    doc.roundedRect(pillX, pillY, w, 20, 6, 6, 'FD');
    doc.setTextColor(c.text[0], c.text[1], c.text[2]);
    doc.text(label, pillX + 8, pillY + 13);
    pillX += w + 8;
  });

  // Cozel Brand Logo & wordmark at top-right of Header Banner
  const logoSize = 42;
  const logoX = margin + contentWidth - 18 - logoSize;
  const logoY = y + 18;
  drawCozelPdfLogo(doc, {
    x: logoX,
    y: logoY,
    size: logoSize,
    logoDataUrl: options?.logoDataUrl,
  });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(34, 32, 58);
  doc.text('Cozel', logoX - 10, logoY + 19, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(90, 86, 75);
  doc.text('Content System', logoX - 10, logoY + 31, { align: 'right' });

  y += headerHeight + 16;

  // Section 1: Content Phasing (Week 1..5 Multi-Value Summary Cards)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(34, 32, 58);
  doc.text('1. Content Phasing (Pengelompokan Content Value per Minggu • Week 1–5)', margin, y);
  y += 10;

  const phaseGap = 10;
  const phaseCardWidth = (contentWidth - phaseGap * 4) / 5;
  const phaseCardHeight = phasingSectionHeight - 24;

  plan.weeks.forEach((week, idx) => {
    const px = margin + idx * (phaseCardWidth + phaseGap);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(223, 218, 201);
    doc.roundedRect(px, y, phaseCardWidth, phaseCardHeight, 8, 8, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(34, 32, 58);
    doc.text(`${week.label} (${week.dateRangeLabel})`, px + 10, y + 18);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(107, 101, 80);
    const focusLines = truncateToLines(doc, week.focusNote, phaseCardWidth - 20, 2);
    doc.text(focusLines, px + 10, y + 32);

    let chipY = y + 54;
    if (week.valueCounts.length === 0) {
      doc.setFontSize(8);
      doc.setTextColor(150, 146, 136);
      doc.text('Belum ada konten terjadwal', px + 10, chipY + 10);
    } else {
      week.valueCounts.slice(0, 3).forEach((vc) => {
        const c = getValueColor(vc.colorIndex);
        doc.setFillColor(c.fill[0], c.fill[1], c.fill[2]);
        doc.setDrawColor(c.border[0], c.border[1], c.border[2]);
        doc.roundedRect(px + 10, chipY, phaseCardWidth - 20, 18, 5, 5, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.8);
        doc.setTextColor(c.text[0], c.text[1], c.text[2]);
        const chipText = truncateToLines(
          doc,
          `${vc.valueName} • ${vc.count} konten`,
          phaseCardWidth - 30,
          1
        )[0];
        doc.text(chipText, px + 16, chipY + 12);
        chipY += 22;
      });
    }
  });

  y += phaseCardHeight + 22;

  // Section 2: Content Timeline Calendar (Week 1-5 x Senin-Minggu)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(34, 32, 58);
  doc.text(`2. Content Timeline Kalender (${plan.monthLabel} • Senin–Minggu)`, margin, y);
  y += 10;

  // Calendar Column Headers
  doc.setFillColor(240, 238, 230);
  doc.setDrawColor(215, 210, 195);
  doc.rect(margin, y, weekColWidth, calendarHeaderHeight, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(80, 78, 118);
  doc.text('MINGGU', margin + 12, y + 18);

  DAY_SHORT_LABELS_ID.forEach((dayLabel, dIdx) => {
    const dx = margin + weekColWidth + dIdx * dayColWidth;
    doc.setFillColor(240, 238, 230);
    doc.setDrawColor(215, 210, 195);
    doc.rect(dx, y, dayColWidth, calendarHeaderHeight, 'FD');
    doc.setTextColor(36, 35, 41);
    doc.text(dayLabel.toUpperCase(), dx + 10, y + 18);
  });

  y += calendarHeaderHeight;

  // Group items by dateIso
  const itemsByDate = new Map<string, ScheduledContentItem[]>();
  plan.items.forEach((it) => {
    const list = itemsByDate.get(it.dateIso) || [];
    list.push(it);
    itemsByDate.set(it.dateIso, list);
  });

  // Week 1..5 rows
  plan.weeks.forEach((week, wIdx) => {
    const rowH = weekHeights[wIdx];

    // Week label cell
    doc.setFillColor(253, 248, 226); // #FDF8E2
    doc.setDrawColor(215, 210, 195);
    doc.rect(margin, y, weekColWidth, rowH, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(36, 35, 41);
    doc.text(week.label, margin + 10, y + 20);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(107, 101, 80);
    doc.text(week.dateRangeLabel, margin + 10, y + 33);
    doc.text(`${week.totalItems} konten`, margin + 10, y + 46);

    // Day cells (Mon..Sun)
    week.days.slice(0, 7).forEach((day, dIdx) => {
      const dx = margin + weekColWidth + dIdx * dayColWidth;
      doc.setFillColor(day.inMonth ? 255 : 246, day.inMonth ? 255 : 245, day.inMonth ? 255 : 240);
      doc.setDrawColor(220, 215, 200);
      doc.rect(dx, y, dayColWidth, rowH, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      if (day.inMonth) {
        doc.setTextColor(36, 35, 41);
      } else {
        doc.setTextColor(175, 170, 160);
      }
      doc.text(String(day.dayOfMonth), dx + 7, y + 15);

      const dayItems = itemsByDate.get(day.isoDate) || [];
      let cardY = y + 23;
      dayItems.forEach((it) => {
        const c = getValueColor(it.valueColorIndex);
        const cardW = dayColWidth - 10;
        doc.setFillColor(c.fill[0], c.fill[1], c.fill[2]);
        doc.setDrawColor(c.border[0], c.border[1], c.border[2]);
        doc.roundedRect(dx + 5, cardY, cardW, itemCardHeight, 5, 5, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.8);
        doc.setTextColor(c.text[0], c.text[1], c.text[2]);
        const valueLabel = it.valueName || it.pillarName || 'Konten';
        const headerLines = truncateToLines(doc, `${valueLabel} • ${it.funnel}`, cardW - 10, 1);
        doc.text(headerLines[0] || `${valueLabel} • ${it.funnel}`, dx + 10, cardY + 11);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.2);
        const titleLines = truncateToLines(doc, it.title, cardW - 10, 2);
        doc.text(titleLines, dx + 10, cardY + 21);

        cardY += itemCardHeight + itemGap;
      });
    });

    y += rowH;
  });

  // Footer
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(125, 120, 110);
  doc.text(
    `Generated by Cozel - Content System Management • ${plan.recommendationNote}`,
    margin,
    y + 18
  );

  if (options?.save !== false) {
    const slug = plan.mainNiche
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    doc.save(
      `cozel-phasing-timeline-${slug || 'plan'}-${plan.year}-${String(plan.month).padStart(2, '0')}.pdf`
    );
  }

  return doc;
}
