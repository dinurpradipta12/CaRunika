import { useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, Cpu, Layers, MessageSquare, PieChart, TrendingUp, Users } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import type {
  AdminDailySeriesPoint,
  AdminPlatformAnalytics,
  AdminUsageStats,
} from '@/services/admin/adminService';
import { cn } from '@/utils/cn';

function formatNum(n: number): string {
  return new Intl.NumberFormat('id-ID').format(Math.round(n));
}

function formatDayShort(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  });
}

function toUtcDayKey(value?: string | null): string | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

/**
 * Uses server-side 14-day series when available (SQL 020), or derives a real
 * 14-day timeline directly from `platformAnalytics.users`, `totals`, and `localStats`.
 */
function buildSeriesPoints(
  platformAnalytics: AdminPlatformAnalytics | null,
  localStats: AdminUsageStats | null
): { points: AdminDailySeriesPoint[]; isDerivedFallback: boolean } {
  if (platformAnalytics?.dailySeries && platformAnalytics.dailySeries.length > 0) {
    return { points: platformAnalytics.dailySeries, isDerivedFallback: false };
  }

  const users = platformAnalytics?.users ?? [];
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);

  const dayKeys: string[] = [];
  for (let offset = 13; offset >= 0; offset -= 1) {
    const d = new Date(today);
    d.setUTCDate(today.getUTCDate() - offset);
    dayKeys.push(d.toISOString().slice(0, 10));
  }

  const todayKey = dayKeys[dayKeys.length - 1];
  const chatsToday =
    platformAnalytics?.source === 'cloud'
      ? platformAnalytics.totals.chatSessions24h
      : localStats?.activeChatSessions24h ?? 0;

  const projectsTotal =
    platformAnalytics?.source === 'cloud'
      ? platformAnalytics.totals.projects
      : localStats?.totalProjects ?? 0;

  let hasExplicitUserDates = false;
  const points: AdminDailySeriesPoint[] = dayKeys.map((dayKey) => {
    const dayEndMs = Date.parse(`${dayKey}T23:59:59.999Z`);
    let newUsers = 0;
    let cumulativeUsers = 0;
    let activeChats = dayKey === todayKey ? chatsToday : 0;
    let projectsCreated = 0;

    for (const u of users) {
      const createdDay = toUtcDayKey(u.createdAt);
      if (createdDay) {
        hasExplicitUserDates = true;
        if (createdDay === dayKey) newUsers += 1;
        if (Date.parse(u.createdAt!) <= dayEndMs) cumulativeUsers += 1;
      }
      const lastProjDay = toUtcDayKey(u.lastProjectAt);
      if (lastProjDay === dayKey) {
        projectsCreated += Math.max(1, Math.min(u.projectsCount, 2));
      }
      const lastSignDay = toUtcDayKey(u.lastSignInAt);
      if (lastSignDay === dayKey && dayKey !== todayKey) {
        activeChats += 1;
      }
    }

    return {
      date: dayKey,
      newUsers,
      cumulativeUsers,
      activeChats,
      projectsCreated,
      contentItems: dayKey === todayKey && projectsCreated === 0 ? projectsTotal : projectsCreated,
    };
  });

  if (!hasExplicitUserDates && platformAnalytics?.source === 'cloud') {
    const lastIdx = points.length - 1;
    points[lastIdx].cumulativeUsers = platformAnalytics.totals.users;
    points[lastIdx].newUsers = platformAnalytics.totals.users;
  }

  return { points, isDerivedFallback: true };
}

type TrendMetricKey = 'cumulativeUsers' | 'activeChats' | 'contentActivity';

const TREND_SERIES_META: Array<{
  key: TrendMetricKey;
  label: string;
  color: string;
}> = [
  { key: 'cumulativeUsers', label: 'Total User', color: '#4F7B70' },
  { key: 'activeChats', label: 'Chat Aktif', color: '#2563EB' },
  { key: 'contentActivity', label: 'Decks & Konten', color: '#D97706' },
];

export function AdminDashboardCharts({
  platformAnalytics,
  localStats,
}: {
  platformAnalytics: AdminPlatformAnalytics | null;
  localStats: AdminUsageStats | null;
}) {
  const isCloud = platformAnalytics?.source === 'cloud';
  const [visibleSeries, setVisibleSeries] = useState<Record<TrendMetricKey, boolean>>({
    cumulativeUsers: true,
    activeChats: true,
    contentActivity: true,
  });
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [hoveredSliceKey, setHoveredSliceKey] = useState<string | null>(null);
  const chartWrapRef = useRef<HTMLDivElement | null>(null);
  const [chartWidth, setChartWidth] = useState(920);

  useEffect(() => {
    const el = chartWrapRef.current;
    if (!el) return;
    const syncWidth = () => {
      if (el.clientWidth > 0) {
        setChartWidth(Math.max(360, Math.round(el.clientWidth)));
      }
    };
    syncWidth();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(syncWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const { points: seriesPoints, isDerivedFallback } = useMemo(
    () => buildSeriesPoints(platformAnalytics, localStats),
    [platformAnalytics, localStats]
  );

  // Compute SVG line/area geometry matching container pixel width edge-to-edge
  const chartGeom = useMemo(() => {
    const width = chartWidth;
    const height = 240;
    const padL = 34;
    const padR = 18;
    const padT = 18;
    const padB = 28;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;

    const getVal = (p: AdminDailySeriesPoint, key: TrendMetricKey) => {
      if (key === 'cumulativeUsers') return p.cumulativeUsers;
      if (key === 'activeChats') return p.activeChats;
      return p.projectsCreated + p.contentItems;
    };

    let rawMax = 1;
    for (const p of seriesPoints) {
      for (const s of TREND_SERIES_META) {
        if (visibleSeries[s.key]) {
          rawMax = Math.max(rawMax, getVal(p, s.key));
        }
      }
    }
    const maxY = Math.max(4, Math.ceil(rawMax * 1.15));
    const count = Math.max(1, seriesPoints.length);
    const xAt = (idx: number) =>
      count === 1 ? padL + plotW / 2 : padL + (idx / (count - 1)) * plotW;
    const yAt = (val: number) => padT + plotH - (Math.max(0, val) / maxY) * plotH;

    const lines = TREND_SERIES_META.filter((s) => visibleSeries[s.key]).map((s) => {
      const coords = seriesPoints.map((p, i) => ({
        x: xAt(i),
        y: yAt(getVal(p, s.key)),
        v: getVal(p, s.key),
      }));
      const linePath = coords
        .map((c, idx) => `${idx === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
        .join(' ');
      const areaPath =
        coords.length > 0
          ? `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${(padT + plotH).toFixed(1)} L${coords[0].x.toFixed(1)},${(padT + plotH).toFixed(1)} Z`
          : '';
      return { ...s, coords, linePath, areaPath };
    });

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => ({
      value: Math.round(maxY * ratio),
      y: padT + plotH - ratio * plotH,
    }));

    return { width, height, padL, padR, padT, padB, plotW, plotH, maxY, xAt, yAt, lines, yTicks };
  }, [chartWidth, seriesPoints, visibleSeries]);

  const activeHoverIdx =
    hoveredIdx !== null && hoveredIdx >= 0 && hoveredIdx < seriesPoints.length
      ? hoveredIdx
      : seriesPoints.length - 1;
  const activePoint = seriesPoints[activeHoverIdx];

  // Feature Distribution Donut Segments
  const featureSegments = useMemo(() => {
    const t = platformAnalytics?.totals;
    const items = [
      {
        key: 'decks',
        label: 'Total Decks',
        value: isCloud ? t?.projects ?? 0 : localStats?.totalProjects ?? 0,
        color: '#4F7B70',
      },
      {
        key: 'chats',
        label: 'Chat Aktif (24j)',
        value: isCloud ? t?.chatSessions24h ?? 0 : localStats?.activeChatSessions24h ?? 0,
        color: '#2563EB',
      },
      {
        key: 'ideations',
        label: 'Ideation Boards',
        value: isCloud ? t?.ideationBoards ?? 0 : 0,
        color: '#8B5CF6',
      },
      {
        key: 'scripts',
        label: 'Reels Scripts',
        value: isCloud ? t?.videoScripts ?? 0 : 0,
        color: '#D97706',
      },
      {
        key: 'reviews',
        label: 'Review Links',
        value: isCloud ? t?.clientReviewLinks ?? 0 : 0,
        color: '#EC4899',
      },
      {
        key: 'brands',
        label: 'Brand Vault',
        value: isCloud ? t?.brands ?? 0 : 0,
        color: '#0D9488',
      },
    ];
    const total = items.reduce((acc, it) => acc + it.value, 0);
    const radius = 58;
    const circumference = 2 * Math.PI * radius;
    let cumulativeFraction = 0;

    const slices = items.map((it) => {
      const fraction = total > 0 ? it.value / total : 0;
      const strokeLength = fraction * circumference;
      const strokeOffset = -cumulativeFraction * circumference;
      cumulativeFraction += fraction;
      return {
        ...it,
        percent: total > 0 ? Math.round((it.value / total) * 100) : 0,
        strokeLength,
        strokeOffset,
        circumference,
        radius,
      };
    });

    return { items: slices, total };
  }, [isCloud, localStats, platformAnalytics]);

  const focusedSlice =
    featureSegments.items.find((s) => s.key === hoveredSliceKey) ?? null;

  // Per-User Content Activity Ranking (Top 7)
  const userRankings = useMemo(() => {
    const users = platformAnalytics?.users ?? [];
    return [...users]
      .map((u) => {
        const total =
          u.projectsCount +
          u.brandsCount +
          u.ideationsCount +
          u.scriptsCount +
          u.reviewLinksCount;
        return { ...u, totalActivity: total };
      })
      .sort((a, b) => b.totalActivity - a.totalActivity || b.projectsCount - a.projectsCount)
      .slice(0, 7);
  }, [platformAnalytics]);

  const maxUserActivity = Math.max(
    1,
    ...userRankings.map((u) => u.totalActivity)
  );

  // Local engagement & media metrics bar data
  const engagementBars = useMemo(() => {
    const items = [
      {
        label: 'Chat Aktif (24j)',
        value: isCloud
          ? platformAnalytics?.totals.chatSessions24h ?? 0
          : localStats?.activeChatSessions24h ?? 0,
        color: '#2563EB',
      },
      {
        label: 'Total Pesan Chat Lokal',
        value: localStats?.totalChatMessages ?? 0,
        color: '#4F7B70',
      },
      {
        label: 'Total Slide Dibuat',
        value: localStats?.totalSlides ?? 0,
        color: '#0D9488',
      },
      {
        label: 'Riwayat Export',
        value: localStats?.exportCount ?? 0,
        color: '#D97706',
      },
      {
        label: 'Custom Fonts & Media',
        value: (localStats?.uploadedFonts ?? 0) + (localStats?.storedAssets ?? 0),
        color: '#8B5CF6',
      },
    ];
    const maxVal = Math.max(1, ...items.map((i) => i.value));
    return items.map((i) => ({
      ...i,
      pct: Math.round((i.value / maxVal) * 100),
    }));
  }, [isCloud, localStats, platformAnalytics]);

  const maxProviderTokens = Math.max(
    1,
    ...(localStats?.providerBreakdowns.map((p) => p.tokensUsed) ?? [0])
  );

  const toggleSeries = (key: TrendMetricKey) => {
    setVisibleSeries((prev) => {
      const enabledCount = Object.values(prev).filter(Boolean).length;
      if (prev[key] && enabledCount <= 1) return prev;
      return { ...prev, [key]: !prev[key] };
    });
  };

  return (
    <section aria-label="Grafik Analitik Dashboard" className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      {/* CHART 1: 14-Day Multi-Series Trend (Total User, Chat Aktif, Konten) */}
      <div className="flex flex-col justify-between rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-5 xl:col-span-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <TrendingUp className="h-4 w-4 text-[var(--editorial-highlight)]" />
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Tren Total User, Chat Aktif &amp; Konten (14 Hari)
              </h3>
              <Badge tone={isDerivedFallback ? 'neutral' : 'success'}>
                {isDerivedFallback ? 'Snapshot Cloud' : 'Time-Series 14 Hari'}
              </Badge>
            </div>
            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
              Arahkan kursor pada grafik untuk melihat rincian harian pertumbuhan user dan chat aktif.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {TREND_SERIES_META.map((s) => {
              const active = visibleSeries[s.key];
              return (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => toggleSeries(s.key)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer',
                    active
                      ? 'border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-primary)]'
                      : 'border-transparent bg-transparent text-[var(--text-muted)] opacity-55'
                  )}
                >
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: s.color }}
                  />
                  <span>{s.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Interactive Readout Bar */}
        {activePoint ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-color)]/80 bg-[var(--surface-secondary)]/70 px-3 py-2 text-[11px]">
            <span className="font-semibold text-[var(--text-primary)]">
              {formatDayShort(activePoint.date)} ({activePoint.date})
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                <span className="h-2 w-2 rounded-full bg-[#4F7B70]" />
                Total User: <strong className="text-[var(--text-primary)]">{formatNum(activePoint.cumulativeUsers)}</strong>
                {activePoint.newUsers > 0 ? ` (+${activePoint.newUsers})` : ''}
              </span>
              <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                <span className="h-2 w-2 rounded-full bg-[#2563EB]" />
                Chat Aktif: <strong className="text-[var(--text-primary)]">{formatNum(activePoint.activeChats)}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                <span className="h-2 w-2 rounded-full bg-[#D97706]" />
                Decks &amp; Konten:{' '}
                <strong className="text-[var(--text-primary)]">
                  {formatNum(activePoint.projectsCreated + activePoint.contentItems)}
                </strong>
              </span>
            </div>
          </div>
        ) : null}

        {/* SVG Chart */}
        <div ref={chartWrapRef} className="mt-3 w-full overflow-hidden">
          <svg
            viewBox={`0 0 ${chartGeom.width} ${chartGeom.height}`}
            role="img"
            aria-label="Grafik Tren Total User dan Chat Aktif 14 Hari"
            className="block h-[240px] w-full select-none"
            onMouseLeave={() => setHoveredIdx(null)}
          >
            <defs>
              {chartGeom.lines.map((line) => (
                <linearGradient
                  key={`grad-${line.key}`}
                  id={`admin-grad-${line.key}`}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="0%" stopColor={line.color} stopOpacity="0.22" />
                  <stop offset="100%" stopColor={line.color} stopOpacity="0.01" />
                </linearGradient>
              ))}
            </defs>

            {/* Horizontal Grid Lines & Y Labels */}
            {chartGeom.yTicks.map((tick, idx) => (
              <g key={`ytick-${idx}`}>
                <line
                  x1={chartGeom.padL}
                  x2={chartGeom.width - chartGeom.padR}
                  y1={tick.y}
                  y2={tick.y}
                  stroke="currentColor"
                  strokeOpacity={idx === 0 ? 0.16 : 0.08}
                  strokeDasharray={idx === 0 ? undefined : '3 3'}
                />
                <text
                  x={chartGeom.padL - 8}
                  y={tick.y + 3}
                  textAnchor="end"
                  fontSize="10"
                  fill="currentColor"
                  fillOpacity="0.55"
                >
                  {tick.value}
                </text>
              </g>
            ))}

            {/* Hover Vertical Guide */}
            <line
              x1={chartGeom.xAt(activeHoverIdx)}
              x2={chartGeom.xAt(activeHoverIdx)}
              y1={chartGeom.padT}
              y2={chartGeom.padT + chartGeom.plotH}
              stroke="var(--editorial-highlight)"
              strokeOpacity="0.35"
              strokeWidth="1.2"
              strokeDasharray="3 3"
            />

            {/* Area & Line Series */}
            {chartGeom.lines.map((line) => (
              <g key={line.key}>
                {line.areaPath ? (
                  <path d={line.areaPath} fill={`url(#admin-grad-${line.key})`} />
                ) : null}
                {line.linePath ? (
                  <path
                    d={line.linePath}
                    fill="none"
                    stroke={line.color}
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ) : null}
                {line.coords.map((pt, idx) => (
                  <circle
                    key={`${line.key}-pt-${idx}`}
                    cx={pt.x}
                    cy={pt.y}
                    r={idx === activeHoverIdx ? 4.5 : 2.3}
                    fill={idx === activeHoverIdx ? '#ffffff' : line.color}
                    stroke={line.color}
                    strokeWidth={idx === activeHoverIdx ? 2.2 : 0}
                  />
                ))}
              </g>
            ))}

            {/* X-Axis Dates (adapts density to container width) */}
            {seriesPoints.map((pt, idx) => {
              const step = chartGeom.width >= 760 ? 2 : 3;
              const show = idx === 0 || idx === seriesPoints.length - 1 || idx % step === 0;
              if (!show) return null;
              return (
                <text
                  key={`xlabel-${pt.date}`}
                  x={chartGeom.xAt(idx)}
                  y={chartGeom.height - 6}
                  textAnchor="middle"
                  fontSize="10"
                  fill="currentColor"
                  fillOpacity={idx === activeHoverIdx ? 0.9 : 0.55}
                  fontWeight={idx === activeHoverIdx ? 600 : 400}
                >
                  {formatDayShort(pt.date)}
                </text>
              );
            })}

            {/* Invisible Hover Hit Columns */}
            {seriesPoints.map((pt, idx) => {
              const colW = chartGeom.plotW / Math.max(1, seriesPoints.length);
              const xStart = chartGeom.xAt(idx) - colW / 2;
              return (
                <rect
                  key={`hit-${pt.date}`}
                  x={Math.max(chartGeom.padL, xStart)}
                  y={chartGeom.padT}
                  width={colW}
                  height={chartGeom.plotH + 16}
                  fill="transparent"
                  className="cursor-crosshair"
                  onMouseEnter={() => setHoveredIdx(idx)}
                />
              );
            })}
          </svg>
        </div>
      </div>

      {/* CHART 2: Donut Chart — Distribusi Fitur & Konten Platform */}
      <div className="flex flex-col justify-between rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-5 xl:col-span-5">
        <div>
          <div className="flex items-center gap-2">
            <PieChart className="h-4 w-4 text-[var(--editorial-highlight)]" />
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Distribusi Fitur &amp; Konten Platform
            </h3>
          </div>
          <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
            Proporsi pemakaian modul Decks, Chat 24j, Ideation, Reels, Review Links, &amp; Brand.
          </p>
        </div>

        <div className="my-4 grid grid-cols-1 items-center gap-4 sm:grid-cols-12">
          <div className="relative flex items-center justify-center sm:col-span-5">
            <svg viewBox="0 0 156 156" className="h-40 w-40 -rotate-90">
              <circle
                cx="78"
                cy="78"
                r="58"
                fill="none"
                stroke="var(--border-color)"
                strokeOpacity="0.45"
                strokeWidth="18"
              />
              {featureSegments.total > 0
                ? featureSegments.items.map((seg) =>
                    seg.strokeLength > 0 ? (
                      <circle
                        key={seg.key}
                        cx="78"
                        cy="78"
                        r={seg.radius}
                        fill="none"
                        stroke={seg.color}
                        strokeWidth={hoveredSliceKey === seg.key ? 21 : 18}
                        strokeDasharray={`${seg.strokeLength} ${seg.circumference}`}
                        strokeDashoffset={seg.strokeOffset}
                        className="transition-all duration-200 cursor-pointer"
                        onMouseEnter={() => setHoveredSliceKey(seg.key)}
                        onMouseLeave={() => setHoveredSliceKey(null)}
                      />
                    ) : null
                  )
                : null}
            </svg>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-2xl font-bold text-[var(--text-primary)]">
                {focusedSlice ? formatNum(focusedSlice.value) : formatNum(featureSegments.total)}
              </span>
              <span className="max-w-[92px] truncate text-[10px] font-medium text-[var(--text-muted)]">
                {focusedSlice ? `${focusedSlice.label} (${focusedSlice.percent}%)` : 'Total Item Aktif'}
              </span>
            </div>
          </div>

          <div className="space-y-1.5 sm:col-span-7">
            {featureSegments.items.map((seg) => (
              <div
                key={seg.key}
                onMouseEnter={() => setHoveredSliceKey(seg.key)}
                onMouseLeave={() => setHoveredSliceKey(null)}
                className={cn(
                  'flex items-center justify-between rounded-xl px-2.5 py-1.5 text-xs transition-colors',
                  hoveredSliceKey === seg.key ? 'bg-[var(--surface-secondary)]' : ''
                )}
              >
                <span className="flex items-center gap-2 text-[var(--text-secondary)]">
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: seg.color }}
                  />
                  <span>{seg.label}</span>
                </span>
                <span className="font-mono font-semibold text-[var(--text-primary)]">
                  {formatNum(seg.value)}{' '}
                  <span className="font-normal text-[10.5px] text-[var(--text-muted)]">
                    ({seg.percent}%)
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* CHART 3: Stacked Horizontal Bar Chart — Aktivitas Konten per User */}
      <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-5 xl:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[var(--editorial-highlight)]" />
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Aktivitas Konten per User
              </h3>
            </div>
            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
              Perbandingan kontribusi Decks, Brand, Ideation, Reels Script, &amp; Review Links tiap akun terdaftar.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 text-[10.5px] text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-[#4F7B70]" />Decks</span>
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-[#0D9488]" />Brands</span>
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-[#8B5CF6]" />Ideation</span>
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-[#D97706]" />Scripts</span>
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-[#EC4899]" />Review</span>
          </div>
        </div>

        {userRankings.length === 0 ? (
          <div className="mt-4 flex h-44 items-center justify-center rounded-xl border border-dashed border-[var(--border-color)] p-4 text-center text-xs text-[var(--text-muted)]">
            <div className="space-y-1">
              <Layers className="mx-auto h-5 w-5 opacity-60" />
              <p>Data per user akan tampil otomatis setelah koneksi Analitik Cloud aktif.</p>
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {userRankings.map((u) => {
              const barPct = (count: number) =>
                count > 0 ? `${Math.max(4, (count / maxUserActivity) * 100)}%` : '0%';
              return (
                <div key={u.id} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex min-w-0 items-center gap-2">
                      {u.avatarUrl ? (
                        <img
                          src={u.avatarUrl}
                          alt={u.displayName}
                          referrerPolicy="no-referrer"
                          className="h-5 w-5 shrink-0 rounded-full object-cover"
                        />
                      ) : (
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent-color)] text-[10px] font-bold text-[var(--accent-foreground)]">
                          {u.displayName.charAt(0).toUpperCase()}
                        </span>
                      )}
                      <span className="truncate font-semibold text-[var(--text-primary)]">
                        {u.displayName}
                      </span>
                      <span className="hidden truncate text-[11px] text-[var(--text-muted)] sm:inline">
                        {u.email}
                      </span>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] font-semibold text-[var(--text-primary)]">
                      {formatNum(u.totalActivity)} item
                    </span>
                  </div>

                  <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface-secondary)]">
                    {u.projectsCount > 0 ? (
                      <div
                        title={`Decks: ${u.projectsCount}`}
                        style={{ width: barPct(u.projectsCount) }}
                        className="bg-[#4F7B70] transition-all"
                      />
                    ) : null}
                    {u.brandsCount > 0 ? (
                      <div
                        title={`Brands: ${u.brandsCount}`}
                        style={{ width: barPct(u.brandsCount) }}
                        className="bg-[#0D9488] transition-all"
                      />
                    ) : null}
                    {u.ideationsCount > 0 ? (
                      <div
                        title={`Ideation: ${u.ideationsCount}`}
                        style={{ width: barPct(u.ideationsCount) }}
                        className="bg-[#8B5CF6] transition-all"
                      />
                    ) : null}
                    {u.scriptsCount > 0 ? (
                      <div
                        title={`Reels Scripts: ${u.scriptsCount}`}
                        style={{ width: barPct(u.scriptsCount) }}
                        className="bg-[#D97706] transition-all"
                      />
                    ) : null}
                    {u.reviewLinksCount > 0 ? (
                      <div
                        title={`Review Links: ${u.reviewLinksCount}`}
                        style={{ width: barPct(u.reviewLinksCount) }}
                        className="bg-[#EC4899] transition-all"
                      />
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* CHART 4: Engagement Chat Aktif, Media & Token AI */}
      <div className="flex flex-col justify-between rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-5 xl:col-span-5">
        <div className="space-y-4">
          <div>
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[var(--editorial-highlight)]" />
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Chat Aktif, Media &amp; Token AI
              </h3>
            </div>
            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
              Rasio sesi chat aktif 24 jam, produktivitas slide, export, aset, serta konsumsi token AI.
            </p>
          </div>

          <div className="space-y-2.5">
            {engagementBars.map((bar) => (
              <div key={bar.label} className="space-y-1">
                <div className="flex items-center justify-between text-[11.5px]">
                  <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                    <MessageSquare className="h-3 w-3 opacity-60" />
                    <span>{bar.label}</span>
                  </span>
                  <span className="font-mono font-semibold text-[var(--text-primary)]">
                    {formatNum(bar.value)}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-secondary)]">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.max(bar.value > 0 ? 6 : 0, bar.pct)}%`,
                      backgroundColor: bar.color,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* AI Provider Token Usage Bar Breakdown */}
        <div className="mt-5 space-y-2 border-t border-[var(--border-color)] pt-3.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              <Cpu className="h-3.5 w-3.5 text-[var(--editorial-highlight)]" />
              Pemakaian Token AI Sesi
            </span>
            <span className="font-mono text-xs font-bold text-[var(--text-primary)]">
              {formatNum(localStats?.totalSessionTokens ?? 0)} token
            </span>
          </div>

          {!localStats || localStats.providerBreakdowns.length === 0 ? (
            <p className="text-[11px] text-[var(--text-muted)]">
              Belum ada provider AI aktif yang mencatat pemakaian token di perangkat ini.
            </p>
          ) : (
            <div className="space-y-2">
              {localStats.providerBreakdowns.map((prov) => {
                const widthPct = Math.round((prov.tokensUsed / maxProviderTokens) * 100);
                return (
                  <div key={prov.id} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-[var(--text-primary)]">{prov.name}</span>
                      <span className="font-mono text-[var(--text-secondary)]">
                        {formatNum(prov.tokensUsed)} token
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-secondary)]">
                      <div
                        className="h-full rounded-full bg-[var(--editorial-highlight)]"
                        style={{ width: `${Math.max(prov.tokensUsed > 0 ? 6 : 0, widthPct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
