import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Calendar,
  CalendarDays,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  GitBranch,
  Layers,
  LayoutGrid,
  ListChecks,
  Sparkles,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { SlideCanvasPreviewImg } from '@/components/common/SlideCanvasPreviewImg';
import {
  buildContentScriptPdfInputFromPlainText,
  buildContentScriptPdfInputFromProject,
  exportContentScriptToPdf,
} from '@/services/export/contentScriptPdfExporter';
import { loadCozelPdfLogoDataUrl } from '@/services/export/pdfBrandLogo';
import { exportPhasingTimelineToPdf } from '@/services/export/phasingPdfExporter';
import { exportVideoScriptToPdf } from '@/services/export/videoScriptPdfExporter';
import { DAY_SHORT_LABELS_ID, PHASING_STRATEGY_META } from '@/services/ideation/phasingEngine';
import {
  exportPhasingPlanToContentPlan,
  listPlannedContentItems,
} from '@/services/pipeline/contentPlanService';
import { useBrandsStore } from '@/stores/useBrandsStore';
import { useProjectsStore } from '@/stores/useProjectsStore';
import { useToastStore } from '@/stores/useToastStore';
import type { ContentIdeationTree } from '@/types/ideation';
import type {
  ContentPhasingTimelinePlan,
  PhasingStrategyId,
  ScheduledContentItem,
} from '@/types/phasing';
import type { Project } from '@/types/project';
import type { VideoScriptRecord } from '@/types/videoScript';
import { cn } from '@/utils/cn';
import { classifyDeckChannel } from '@/utils/socialTextFormatter';
import { generateSlideThumbnailSvg } from '@/utils/thumbnail';

export interface PhasingItemContentDetail {
  project?: Project;
  videoScript?: VideoScriptRecord;
  scriptText?: string;
  statusLabel?: string;
  onOpenEditor?: () => void;
}

const VALUE_STYLE_PALETTE = [
  { bg: '#C4C3E3', pillBg: '#EAEAF6', border: '#9D9BC9', text: '#22203A', sub: '#504E76' },
  { bg: '#CDD8A2', pillBg: '#EBF0D6', border: '#A3B565', text: '#222B10', sub: '#48591C' },
  { bg: '#FCDD9D', pillBg: '#FEF2D8', border: '#E5BC69', text: '#3B220B', sub: '#B84317' },
  { bg: '#FDF8E2', pillBg: '#FEFBF0', border: '#DFD6AF', text: '#2B281E', sub: '#6B613E' },
];

const FUNNEL_BADGE_STYLE: Record<ScheduledContentItem['funnel'], CSSProperties> = {
  TOFU: { backgroundColor: '#E5F2FC', borderColor: '#B5D7F2', color: '#1F4B73' },
  MOFU: { backgroundColor: '#FDF1D2', borderColor: '#EBD192', color: '#61410A' },
  BOFU: { backgroundColor: '#E1F2E3', borderColor: '#B3D9B7', color: '#1F5327' },
  Retention: { backgroundColor: '#ECEAF8', borderColor: '#C4C3E3', color: '#504E76' },
};

function getValStyle(colorIndex: number) {
  return VALUE_STYLE_PALETTE[Math.abs(colorIndex) % VALUE_STYLE_PALETTE.length];
}

function extractProjectScriptText(project: Project): string {
  return project.slides
    .map((s, idx) => {
      const parts = [s.headline?.trim(), s.body?.trim()].filter(Boolean);
      return parts.length > 0 ? `Slide ${idx + 1}\n${parts.join('\n')}` : '';
    })
    .filter(Boolean)
    .join('\n\n');
}

export function ContentPhasingTimelineBoard({
  plan,
  hideExportToPlan = false,
  resolveItemDetail,
  onGoToIdeation,
  onChangeMonth,
  onChangeStrategy,
  onMoveItemDate,
  onRemoveItem,
  onCreateScriptFromItem,
}: {
  tree?: ContentIdeationTree | null;
  plan: ContentPhasingTimelinePlan | null;
  hideExportToPlan?: boolean;
  resolveItemDetail?: (item: ScheduledContentItem) => PhasingItemContentDetail | null;
  onGoToIdeation: () => void;
  onChangeMonth: (year: number, month: number) => void;
  onChangeStrategy: (strategy: PhasingStrategyId) => void;
  onMoveItemDate: (itemId: string, targetDateIso: string) => void;
  onRemoveItem: (itemId: string) => void;
  onCreateScriptFromItem: (item: ScheduledContentItem) => void;
}) {
  const navigate = useNavigate();
  const activeBrandId = useBrandsStore((s) => s.activeBrandId);
  const projects = useProjectsStore((s) => s.projects);
  const pushToast = useToastStore((s) => s.pushToast);
  const [viewMode, setViewMode] = useState<'both' | 'calendar' | 'timeline'>('both');
  const [activeItemId, setActiveItemId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'preview' | 'script'>('preview');
  const [exportingPdf, setExportingPdf] = useState(false);

  const plannedItemsSnapshot = useMemo(
    () => listPlannedContentItems(activeBrandId),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeBrandId, plan?.updatedAt, projects.length]
  );

  const getItemDetail = useMemo(() => {
    const activeProjects = projects.filter((p) => p.status !== 'archived');
    return (it: ScheduledContentItem): PhasingItemContentDetail | null => {
      if (resolveItemDetail) {
        const custom = resolveItemDetail(it);
        if (custom) return custom;
      }

      const normTitle = it.title.trim().toLowerCase();
      const matchedPlan = plannedItemsSnapshot.find(
        (p) =>
          p.phasingItemId === it.id ||
          p.id === it.id ||
          (normTitle.length > 0 && p.title.trim().toLowerCase() === normTitle)
      );

      let matchedProject: Project | undefined;
      if (matchedPlan?.linkedProjectId) {
        matchedProject = activeProjects.find((p) => p.id === matchedPlan.linkedProjectId);
      }
      if (!matchedProject && normTitle.length > 0) {
        matchedProject = activeProjects.find((p) => p.title.trim().toLowerCase() === normTitle);
      }

      if (matchedProject) {
        const ch = classifyDeckChannel(matchedProject.platform);
        const scriptText = extractProjectScriptText(matchedProject) || matchedPlan?.notes || '';
        return {
          project: matchedProject,
          scriptText,
          statusLabel: ch === 'carousel' ? 'Desain Carousel Jadi' : 'Script Konten Jadi',
          onOpenEditor: () =>
            navigate(
              ch === 'carousel'
                ? `/deck/${matchedProject!.id}`
                : `/text-editor/${matchedProject!.id}`
            ),
        };
      }

      if (matchedPlan?.notes?.trim()) {
        return {
          scriptText: matchedPlan.notes.trim(),
          statusLabel: 'Script Jadi',
        };
      }

      return null;
    };
  }, [resolveItemDetail, projects, plannedItemsSnapshot, navigate]);

  const itemsByDate = useMemo(() => {
    const map = new Map<string, ScheduledContentItem[]>();
    if (!plan) return map;
    for (const item of plan.items) {
      const list = map.get(item.dateIso) || [];
      list.push(item);
      map.set(item.dateIso, list);
    }
    return map;
  }, [plan]);

  const inMonthDates = useMemo(() => {
    if (!plan) return [];
    return plan.weeks.flatMap((w) =>
      w.days.filter((d) => d.inMonth).map((d) => ({
        isoDate: d.isoDate,
        label: `${d.dayLabel}, ${d.dayOfMonth} ${plan.monthLabel}`,
      }))
    );
  }, [plan]);

  const activeItem = useMemo(
    () => (plan && activeItemId ? plan.items.find((it) => it.id === activeItemId) || null : null),
    [plan, activeItemId]
  );

  const activeDetail = useMemo(
    () => (activeItem ? getItemDetail(activeItem) : null),
    [activeItem, getItemDetail]
  );

  const activeHasCarouselPreview = Boolean(
    activeDetail?.project &&
      classifyDeckChannel(activeDetail.project.platform) === 'carousel' &&
      activeDetail.project.slides.length > 0
  );

  useEffect(() => {
    setDetailTab(activeHasCarouselPreview ? 'preview' : 'script');
  }, [activeItemId, activeHasCarouselPreview]);

  if (!plan) {
    return (
      <div className="flex flex-1 min-h-0 flex-col items-center justify-center gap-4 overflow-y-auto rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--surface-secondary)]/55 p-6 text-center">
        <div
          style={{ backgroundColor: '#FDF8E2', borderColor: '#DFD6AF', color: '#504E76' }}
          className="flex h-11 w-11 items-center justify-center rounded-2xl border"
        >
          <CalendarDays className="h-5 w-5" />
        </div>
        <div className="max-w-md space-y-1.5">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Content Phasing &amp; Timeline Belum Dibuat
          </h3>
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            Buka tab <strong>Content Ideation</strong>, centang beberapa topik <strong>Specific Content</strong> yang siap diproduksi, lalu klik tombol <strong>&ldquo;Buat Content Phasing &amp; Timeline&rdquo;</strong> di bagian bawah.
          </p>
        </div>

        <Button size="md" onClick={onGoToIdeation}>
          <GitBranch className="h-4 w-4" />
          <span>Pilih Ide di Tab Content Ideation</span>
        </Button>
      </div>
    );
  }

  const monthInputValue = `${plan.year}-${String(plan.month).padStart(2, '0')}`;

  const handleExportPdf = async () => {
    setExportingPdf(true);
    try {
      const logoDataUrl = await loadCozelPdfLogoDataUrl();
      exportPhasingTimelineToPdf(plan, { save: true, logoDataUrl });
      pushToast({
        title: 'PDF HD (1 Halaman) berhasil diunduh',
        description: `${plan.monthLabel} • ${plan.items.length} konten terjadwal`,
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Gagal export PDF',
        description: err instanceof Error ? err.message : 'Coba ulangi beberapa saat lagi.',
        variant: 'error',
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportActiveDetailPdf = async () => {
    if (!activeItem || !activeDetail) return;
    try {
      const logoDataUrl = await loadCozelPdfLogoDataUrl();
      if (activeDetail.videoScript) {
        exportVideoScriptToPdf(activeDetail.videoScript, { save: true, logoDataUrl });
      } else if (activeDetail.project) {
        exportContentScriptToPdf(
          buildContentScriptPdfInputFromProject(activeDetail.project, {
            pillar: activeItem.valueName || activeItem.pillarName,
            funnel: activeItem.funnel,
          }),
          { save: true, logoDataUrl }
        );
      } else if (activeDetail.scriptText) {
        exportContentScriptToPdf(
          buildContentScriptPdfInputFromPlainText({
            title: activeItem.title,
            platform: activeItem.platform || 'Carousel',
            scriptText: activeDetail.scriptText,
            pillar: activeItem.valueName || activeItem.pillarName,
            funnel: activeItem.funnel,
            scheduledDate: activeItem.dateIso,
          }),
          { save: true, logoDataUrl }
        );
      }
      pushToast({
        title: 'Script PDF berhasil diunduh',
        description: activeItem.title,
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Gagal export Script PDF',
        description: err instanceof Error ? err.message : 'Coba ulangi beberapa saat lagi.',
        variant: 'error',
      });
    }
  };

  return (
    <div className="relative flex flex-1 min-h-0 flex-col gap-2.5 overflow-hidden">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)] px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)]">
            <Calendar className="h-3.5 w-3.5 text-[var(--editorial-highlight)]" />
            <input
              type="month"
              aria-label="Pilih bulan kalender"
              value={monthInputValue}
              onChange={(e) => {
                const [yStr, mStr] = e.target.value.split('-');
                const y = Number(yStr);
                const m = Number(mStr);
                if (Number.isFinite(y) && Number.isFinite(m) && m >= 1 && m <= 12) {
                  onChangeMonth(y, m);
                }
              }}
              className="bg-transparent text-[11px] font-semibold outline-none"
            />
          </label>

          <select
            aria-label="Strategi phasing konten"
            value={plan.strategy}
            onChange={(e) => onChangeStrategy(e.target.value as PhasingStrategyId)}
            className="rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] outline-none"
          >
            {(Object.keys(PHASING_STRATEGY_META) as PhasingStrategyId[]).map((sid) => (
              <option key={sid} value={sid}>
                {PHASING_STRATEGY_META[sid].label}
              </option>
            ))}
          </select>

          <Badge tone="accent">{plan.items.length} konten</Badge>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex items-center rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] p-0.5 text-[11px]">
            {(
              [
                ['both', 'Semua'],
                ['calendar', 'Kalender'],
                ['timeline', 'Timeline'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setViewMode(key)}
                className={cn(
                  'rounded-md px-2 py-1 font-medium transition-colors cursor-pointer',
                  viewMode === key
                    ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {!hideExportToPlan ? (
            <Button
              size="xs"
              variant="outline"
              disabled={plan.items.length === 0}
              onClick={() => {
                const res = exportPhasingPlanToContentPlan(plan, activeBrandId);
                pushToast({
                  title: `${res.totalExported} konten dikirim ke Content Plan`,
                  description: `${res.addedCount} baru, ${res.updatedCount} diperbarui. Membuka Content Plan...`,
                  variant: 'success',
                });
                navigate('/pipeline?tab=plan');
              }}
            >
              <Table2 className="h-3.5 w-3.5" />
              <span>Export ke Content Plan</span>
            </Button>
          ) : null}

          <Button size="xs" variant="primary" disabled={exportingPdf} onClick={() => void handleExportPdf()}>
            <Download className="h-3.5 w-3.5" />
            <span>{exportingPdf ? 'Membuat PDF...' : 'Export PDF HD (1 Hal)'}</span>
          </Button>
        </div>
      </div>

      {/* Main Scrollable Phasing & Timeline Workspace Canvas */}
      <div className="cs-scroller flex-1 min-h-0 space-y-4 overflow-y-auto rounded-2xl border border-[var(--border-color)] bg-[var(--app-background)] p-4">
        {/* Strategic Recommendation + Proportion Summary Strip */}
        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-3.5 text-xs">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--editorial-highlight)]">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Proporsi &amp; Rekomendasi Penempatan Konten</span>
              </div>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                {plan.recommendationNote}
              </p>
            </div>
          </div>

          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {plan.valueProportions.map((vp) => {
              const vs = getValStyle(vp.colorIndex);
              return (
                <span
                  key={vp.valueId}
                  style={{ backgroundColor: vs.bg, borderColor: vs.border, color: vs.text }}
                  className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold"
                >
                  <span>{vp.valueName}:</span>
                  <span>
                    {vp.actualCount} ({vp.actualPct}%)
                  </span>
                  <span style={{ color: vs.sub }} className="font-normal">
                    / target {vp.targetPct}%
                  </span>
                </span>
              );
            })}
          </div>
        </section>

        {/* Section 1: Content Phasing (Week 1–5 Multi-Value Mix) */}
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
              <Layers className="h-4 w-4 text-[var(--editorial-highlight)]" />
              <span>Content Phasing (Week 1–5 • Multi-Value per Minggu)</span>
            </div>
            <span className="text-[11px] text-[var(--text-muted)]">{plan.monthLabel}</span>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            {plan.weeks.map((week) => (
              <div
                key={week.weekNumber}
                className="flex flex-col justify-between gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-3 text-xs"
              >
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-bold text-[var(--text-primary)]">{week.label}</span>
                    <span className="rounded bg-[var(--surface-secondary)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
                      {week.dateRangeLabel}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-snug text-[var(--text-secondary)]">
                    {week.focusNote}
                  </p>
                </div>

                <div className="space-y-1 border-t border-[var(--border-color)]/60 pt-2">
                  {week.valueCounts.length === 0 ? (
                    <p className="text-[10px] text-[var(--text-muted)]">Kosong</p>
                  ) : (
                    week.valueCounts.map((vc) => {
                      const vs = getValStyle(vc.colorIndex);
                      return (
                        <div
                          key={vc.valueId}
                          style={{
                            backgroundColor: vs.pillBg,
                            borderColor: vs.border,
                            color: vs.text,
                          }}
                          className="flex items-center justify-between gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold"
                        >
                          <span className="truncate">{vc.valueName}</span>
                          <span className="shrink-0">{vc.count}</span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Section 2A: Calendar View (Week 1-5 x Senin-Minggu) */}
        {viewMode === 'both' || viewMode === 'calendar' ? (
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                <CalendarDays className="h-4 w-4 text-[var(--editorial-highlight)]" />
                <span>Calendar View ({plan.monthLabel} • Senin–Minggu)</span>
              </div>
              <span className="text-[11px] text-[var(--text-muted)]">
                Klik item konten untuk lihat preview, pindah tanggal, atau buat script
              </span>
            </div>

            <div className="overflow-x-auto rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)]">
              <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-color)] bg-[var(--surface-secondary)] text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    <th className="w-24 border-r border-[var(--border-color)] px-2.5 py-2">
                      Minggu
                    </th>
                    {DAY_SHORT_LABELS_ID.map((dayName) => (
                      <th
                        key={dayName}
                        className="border-r border-[var(--border-color)] px-2.5 py-2 last:border-r-0"
                      >
                        {dayName}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {plan.weeks.map((week) => (
                    <tr
                      key={week.weekNumber}
                      className="border-b border-[var(--border-color)] align-top last:border-b-0"
                    >
                      <td
                        style={{ backgroundColor: '#FDF8E2', color: '#2B281E' }}
                        className="border-r border-[var(--border-color)] p-2.5"
                      >
                        <p className="text-[11px] font-bold">{week.label}</p>
                        <p className="text-[10px] opacity-80">{week.dateRangeLabel}</p>
                        <p className="mt-1 text-[10px] font-semibold">
                          {week.totalItems} konten
                        </p>
                      </td>

                      {week.days.slice(0, 7).map((day) => {
                        const dayItems = itemsByDate.get(day.isoDate) || [];
                        return (
                          <td
                            key={day.isoDate}
                            className={cn(
                              'min-h-[92px] border-r border-[var(--border-color)] p-1.5 last:border-r-0',
                              !day.inMonth && 'bg-[var(--surface-secondary)]/55 opacity-50'
                            )}
                          >
                            <div className="mb-1 flex items-center justify-between px-0.5">
                              <span className="text-[10px] font-bold text-[var(--text-secondary)]">
                                {day.dayOfMonth}
                              </span>
                            </div>

                            <div className="space-y-1">
                              {dayItems.map((it) => {
                                const vs = getValStyle(it.valueColorIndex);
                                const isActive = activeItemId === it.id;
                                const itemDetail = getItemDetail(it);
                                const hasReadyContent = Boolean(
                                  itemDetail?.project || itemDetail?.videoScript || itemDetail?.scriptText
                                );
                                const pillarLabel = it.valueName || it.pillarName || 'Konten';
                                return (
                                  <button
                                    key={it.id}
                                    type="button"
                                    onClick={() =>
                                      setActiveItemId(isActive ? null : it.id)
                                    }
                                    style={{
                                      backgroundColor: isActive ? vs.bg : vs.pillBg,
                                      borderColor: vs.border,
                                      color: vs.text,
                                    }}
                                    className="w-full cursor-pointer rounded-lg border px-2 py-1.5 text-left transition-all hover:brightness-[0.98]"
                                  >
                                    <div className="flex items-center justify-between gap-1">
                                      <span
                                        style={{ color: vs.sub }}
                                        className="min-w-0 truncate text-[9px] font-bold"
                                        title={pillarLabel}
                                      >
                                        {pillarLabel}
                                      </span>
                                      <div className="flex shrink-0 items-center gap-1">
                                        {hasReadyContent ? (
                                          <span
                                            className="h-1.5 w-1.5 rounded-full bg-emerald-600"
                                            title={itemDetail?.statusLabel || 'Konten sudah jadi'}
                                          />
                                        ) : null}
                                        <span
                                          style={FUNNEL_BADGE_STYLE[it.funnel]}
                                          className="rounded border px-1 py-0.2 text-[8px] font-bold leading-none"
                                        >
                                          {it.funnel}
                                        </span>
                                      </div>
                                    </div>
                                    <p className="mt-0.5 line-clamp-2 text-[10px] font-semibold leading-tight">
                                      {it.title}
                                    </p>
                                  </button>
                                );
                              })}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        {/* Section 2B: Chronological Timeline View */}
        {viewMode === 'both' || viewMode === 'timeline' ? (
          <section className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
              <ListChecks className="h-4 w-4 text-[var(--editorial-highlight)]" />
              <span>Timeline View (Urutan Eksekusi per Minggu)</span>
            </div>

            <div className="space-y-2.5">
              {plan.weeks.map((week) => {
                const weekItems = plan.items.filter((it) => it.weekNumber === week.weekNumber);
                return (
                  <div
                    key={week.weekNumber}
                    className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)]/60 pb-2">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-[var(--text-primary)]">
                          {week.label} ({week.dateRangeLabel})
                        </span>
                        <span className="text-[11px] text-[var(--text-muted)]">
                          — {week.focusNote}
                        </span>
                      </div>
                      <Badge tone="neutral">{weekItems.length} item</Badge>
                    </div>

                    {weekItems.length === 0 ? (
                      <p className="pt-2 text-[11px] text-[var(--text-muted)]">
                        Belum ada konten di minggu ini.
                      </p>
                    ) : (
                      <div className="mt-2 space-y-1.5">
                        {weekItems.map((it) => {
                          const vs = getValStyle(it.valueColorIndex);
                          const itemDetail = getItemDetail(it);
                          const hasReadyContent = Boolean(
                            itemDetail?.project || itemDetail?.videoScript || itemDetail?.scriptText
                          );
                          const valuePillarText =
                            it.pillarName && it.pillarName !== it.valueName
                              ? `${it.valueName} → ${it.pillarName}`
                              : it.valueName || it.pillarName;
                          return (
                            <div
                              key={it.id}
                              role="button"
                              tabIndex={0}
                              onClick={() => setActiveItemId(it.id)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  setActiveItemId(it.id);
                                }
                              }}
                              style={{
                                backgroundColor: vs.pillBg,
                                borderColor: vs.border,
                                color: vs.text,
                              }}
                              className="flex cursor-pointer flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 transition-all hover:brightness-[0.98]"
                            >
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                                  <span className="rounded bg-white/80 px-1.5 py-0.5 font-semibold text-[var(--text-primary)]">
                                    {DAY_SHORT_LABELS_ID[it.dayOfWeek]}, {it.dateIso}
                                  </span>
                                  <span style={{ color: vs.sub }} className="font-bold">
                                    {valuePillarText}
                                  </span>
                                  <span
                                    style={FUNNEL_BADGE_STYLE[it.funnel]}
                                    className="rounded border px-1.5 py-0.2 text-[9px] font-bold"
                                  >
                                    {it.funnel}
                                  </span>
                                  {hasReadyContent ? (
                                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-1.5 py-0.2 text-[9px] font-semibold text-emerald-800">
                                      <CheckCircle2 className="h-2.5 w-2.5" />
                                      {itemDetail?.statusLabel || 'Siap'}
                                    </span>
                                  ) : null}
                                </div>
                                <p className="text-xs font-semibold">{it.title}</p>
                              </div>

                              <div
                                className="flex items-center gap-1.5"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {hasReadyContent ? (
                                  <Button
                                    size="xs"
                                    variant="secondary"
                                    onClick={() => setActiveItemId(it.id)}
                                  >
                                    <LayoutGrid className="h-3 w-3" />
                                    <span>Lihat Preview</span>
                                  </Button>
                                ) : (
                                  <Button
                                    size="xs"
                                    variant="secondary"
                                    onClick={() => onCreateScriptFromItem(it)}
                                  >
                                    <Sparkles className="h-3 w-3" />
                                    <span>Buat Script</span>
                                  </Button>
                                )}
                                <button
                                  type="button"
                                  aria-label={`Edit jadwal ${it.title}`}
                                  onClick={() => setActiveItemId(it.id)}
                                  className="rounded-lg border border-black/15 bg-white/75 px-2 py-1 text-[10px] font-semibold hover:bg-white cursor-pointer"
                                >
                                  Detail
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}
      </div>

      {/* Content Detail & Preview Modal when user clicks any scheduled item in Calendar / Timeline */}
      {activeItem ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Detail Konten Terjadwal"
          onClick={() => setActiveItemId(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] text-xs shadow-2xl"
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border-color)] px-4 py-3.5">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                  {(() => {
                    const vs = getValStyle(activeItem.valueColorIndex);
                    return (
                      <span
                        style={{
                          backgroundColor: vs.pillBg,
                          borderColor: vs.border,
                          color: vs.text,
                        }}
                        className="rounded-full border px-2 py-0.5 font-bold"
                      >
                        {activeItem.valueName || activeItem.pillarName}
                      </span>
                    );
                  })()}
                  {activeItem.pillarName && activeItem.pillarName !== activeItem.valueName ? (
                    <span className="text-[var(--text-muted)]">• {activeItem.pillarName}</span>
                  ) : null}
                  <span
                    style={FUNNEL_BADGE_STYLE[activeItem.funnel]}
                    className="rounded border px-1.5 py-0.5 text-[10px] font-bold"
                  >
                    {activeItem.funnel}
                  </span>
                  <Badge tone="neutral">{activeItem.platform || 'Carousel'}</Badge>
                  {activeDetail?.statusLabel ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3 w-3" />
                      {activeDetail.statusLabel}
                    </span>
                  ) : null}
                </div>
                <h3 className="text-sm font-bold leading-snug text-[var(--text-primary)]">
                  {activeItem.title}
                </h3>
                {activeItem.genericName && activeItem.genericName !== activeItem.valueName ? (
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Topik: {activeItem.genericName}
                  </p>
                ) : null}
              </div>

              <button
                type="button"
                aria-label="Tutup detail konten"
                onClick={() => setActiveItemId(null)}
                className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Body: Carousel Preview / Script Preview / Empty State */}
            <div className="cs-scroller flex-1 space-y-3 overflow-y-auto p-4">
              {activeHasCarouselPreview && activeDetail?.project ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setDetailTab('preview')}
                        className={cn(
                          'inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium cursor-pointer',
                          detailTab === 'preview'
                            ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        )}
                      >
                        <LayoutGrid className="h-3 w-3" />
                        Preview Desain ({activeDetail.project.slides.length} slide)
                      </button>
                      <button
                        type="button"
                        onClick={() => setDetailTab('script')}
                        className={cn(
                          'inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium cursor-pointer',
                          detailTab === 'script'
                            ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        )}
                      >
                        <FileText className="h-3 w-3" />
                        Script Slide
                      </button>
                    </div>

                    {activeDetail.scriptText || activeDetail.project || activeDetail.videoScript ? (
                      <div className="flex items-center gap-1.5">
                        {activeDetail.scriptText ? (
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(activeDetail.scriptText || '');
                              pushToast({ title: 'Script disalin', variant: 'success' });
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:border-[var(--accent-color)] cursor-pointer"
                          >
                            <Copy className="h-3 w-3" />
                            Salin Script
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => void handleExportActiveDetailPdf()}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:border-[var(--accent-color)] cursor-pointer"
                        >
                          <Download className="h-3 w-3" />
                          Export PDF
                        </button>
                      </div>
                    ) : null}
                  </div>

                  {detailTab === 'preview' ? (
                    <div className="cs-scroller flex gap-2.5 overflow-x-auto pb-2">
                      {activeDetail.project.slides.map((slide, idx) => (
                        <div
                          key={slide.id}
                          className="w-[195px] shrink-0 overflow-hidden rounded-xl border border-[var(--border-color)] bg-white shadow-2xs"
                        >
                          <div className="relative">
                            <SlideCanvasPreviewImg
                              slide={slide}
                              logicalWidth={activeDetail.project!.width}
                              logicalHeight={activeDetail.project!.height}
                              fallbackSvgUrl={generateSlideThumbnailSvg(
                                slide,
                                activeDetail.project!.width,
                                activeDetail.project!.height
                              )}
                              previewWidth={420}
                              eager={idx < 4}
                              alt={`Slide ${idx + 1}: ${slide.headline}`}
                              className="block h-auto w-full select-none"
                              draggable={false}
                            />
                            <span className="pointer-events-none absolute left-2 top-2 rounded-full bg-black/75 px-2 py-0.5 text-[9.5px] font-semibold text-white">
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/55 p-3">
                      <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-[var(--text-primary)]">
                        {activeDetail.scriptText || 'Belum ada teks slide.'}
                      </pre>
                    </div>
                  )}
                </div>
              ) : activeDetail?.scriptText ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-primary)]">
                      <FileText className="h-3.5 w-3.5 text-[var(--editorial-highlight)]" />
                      Preview Script Konten
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(activeDetail.scriptText || '');
                          pushToast({ title: 'Script disalin', variant: 'success' });
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:border-[var(--accent-color)] cursor-pointer"
                      >
                        <Copy className="h-3 w-3" />
                        Salin Script
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleExportActiveDetailPdf()}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:border-[var(--accent-color)] cursor-pointer"
                      >
                        <Download className="h-3 w-3" />
                        Export PDF
                      </button>
                    </div>
                  </div>
                  <div className="max-h-[320px] overflow-y-auto rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/55 p-3">
                    <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-[var(--text-primary)]">
                      {activeDetail.scriptText}
                    </pre>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--surface-secondary)]/40 px-4 py-6 text-center">
                  <Sparkles className="mx-auto h-6 w-6 text-[var(--editorial-highlight)]" />
                  <p className="mt-2 text-xs font-semibold text-[var(--text-primary)]">
                    Desain / Script Belum Dibuat
                  </p>
                  <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                    Klik <strong>Buat Script di Chat</strong> untuk menyusun script atau desain carousel otomatis dari ide ini. Setelah selesai, preview-nya akan langsung muncul di sini.
                  </p>
                </div>
              )}
            </div>

            {/* Modal Footer Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-color)] bg-[var(--surface-secondary)]/45 px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                  <span>Tanggal:</span>
                  <select
                    aria-label="Pindah ke tanggal"
                    value={activeItem.dateIso}
                    onChange={(e) => onMoveItemDate(activeItem.id, e.target.value)}
                    className="rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-[11px] text-[var(--text-primary)]"
                  >
                    {inMonthDates.map((d) => (
                      <option key={d.isoDate} value={d.isoDate}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </label>

                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => {
                    const idToRemove = activeItem.id;
                    setActiveItemId(null);
                    onRemoveItem(idToRemove);
                  }}
                >
                  <Trash2 className="h-3 w-3 text-[var(--danger-color)]" />
                  <span>Hapus</span>
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeDetail?.onOpenEditor ? (
                  <>
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => {
                        const target = activeItem;
                        setActiveItemId(null);
                        onCreateScriptFromItem(target);
                      }}
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>Buat Ulang</span>
                    </Button>
                    <Button
                      size="xs"
                      variant="primary"
                      onClick={() => {
                        const openFn = activeDetail.onOpenEditor;
                        setActiveItemId(null);
                        openFn?.();
                      }}
                    >
                      <ExternalLink className="h-3 w-3" />
                      <span>Buka Editor</span>
                    </Button>
                  </>
                ) : (
                  <Button
                    size="xs"
                    variant="primary"
                    onClick={() => {
                      const target = activeItem;
                      setActiveItemId(null);
                      onCreateScriptFromItem(target);
                    }}
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>Buat Script di Chat</span>
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
