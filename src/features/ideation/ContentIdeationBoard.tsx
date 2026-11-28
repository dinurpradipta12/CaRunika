import { useMemo, useRef, useState } from 'react';
import { saveAs } from 'file-saver';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileJson,
  GitBranch,
  Maximize2,
  Pencil,
  Search,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import {
  computeIdeationAudit,
  exportIdeationTreeToCsv,
  exportIdeationTreeToJson,
  resolveLineageForIdea,
} from '@/services/ai/ideationEngine';
import { useToastStore } from '@/stores/useToastStore';
import type {
  ContentIdeationTree,
  IdeationFunnelStage,
  IdeationLineage,
  IdeationSpecificIdea,
} from '@/types/ideation';
import { cn } from '@/utils/cn';

const FUNNEL_BADGE_TONE: Record<IdeationFunnelStage, string> = {
  TOFU: 'border-sky-500/35 bg-sky-500/12 text-sky-700 dark:text-sky-300',
  MOFU: 'border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300',
  BOFU: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
  Retention: 'border-purple-500/35 bg-purple-500/12 text-purple-700 dark:text-purple-300',
};

const NODE_PILL_BASE =
  'rounded-xl border px-3 py-2 text-left text-xs shadow-xs transition-all';

function FlowArrowRight({ active = false }: { active?: boolean }) {
  return (
    <div aria-hidden="true" className="flex shrink-0 items-center self-center px-1">
      <div
        className={cn(
          'h-[1.5px] w-5 transition-colors',
          active ? 'bg-amber-500' : 'bg-[var(--border-color)]'
        )}
      />
      <ChevronRight
        className={cn(
          '-ml-1.5 h-3.5 w-3.5 shrink-0',
          active ? 'text-amber-500' : 'text-[var(--text-muted)]'
        )}
      />
    </div>
  );
}

function FlowArrowUp({ active = false }: { active?: boolean }) {
  return (
    <div aria-hidden="true" className="flex flex-col items-center py-0.5">
      <div className="h-0 w-0 border-x-[4px] border-b-[6px] border-x-transparent border-b-amber-500/80" />
      <div className={cn('h-4 w-[1.5px]', active ? 'bg-amber-500' : 'bg-[var(--border-color)]')} />
    </div>
  );
}

export function ContentIdeationBoard({
  tree,
  expanding = false,
  onStartIdeationInChat,
  onSelectIdeaForAngles,
  onSelectIdeaDirectScript,
  onToggleIdeaStatus,
}: {
  tree: ContentIdeationTree | null;
  expanding?: boolean;
  onStartIdeationInChat: () => void;
  onSelectIdeaForAngles: (lineage: IdeationLineage, platform: string) => void;
  onSelectIdeaDirectScript: (lineage: IdeationLineage, platform: string) => void;
  onToggleIdeaStatus: (ideaId: string) => void;
}) {
  const pushToast = useToastStore((s) => s.pushToast);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const panStartRef = useRef<{ x: number; y: number; left: number; top: number } | null>(null);

  const [zoom, setZoom] = useState<number>(0.92);
  const [isPanning, setIsPanning] = useState(false);
  const [activeValueFilter, setActiveValueFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedPillars, setCollapsedPillars] = useState<Record<string, boolean>>({});
  const [collapsedGenerics, setCollapsedGenerics] = useState<Record<string, boolean>>({});
  const [selectedIdeaId, setSelectedIdeaId] = useState<string | null>(null);
  const [selectedPlatform, setSelectedPlatform] = useState<string>('Instagram');

  const audit = useMemo(() => (tree ? computeIdeationAudit(tree) : null), [tree]);

  const activeLineage = useMemo(() => {
    if (!tree || !selectedIdeaId) return null;
    return resolveLineageForIdea(tree, selectedIdeaId);
  }, [tree, selectedIdeaId]);

  const filteredValues = useMemo(() => {
    if (!tree) return [];
    const q = searchQuery.trim().toLowerCase();
    return tree.values
      .filter((v) => activeValueFilter === 'all' || v.id === activeValueFilter)
      .map((v) => {
        if (!q) return v;
        const pillars = v.pillars
          .map((p) => {
            const generics = p.generics
              .map((g) => {
                const matchingIdeas = g.specificIdeas.filter(
                  (s) =>
                    s.title.toLowerCase().includes(q) ||
                    s.specificQuestion.toLowerCase().includes(q) ||
                    s.id.toLowerCase().includes(q) ||
                    g.name.toLowerCase().includes(q) ||
                    p.name.toLowerCase().includes(q)
                );
                return matchingIdeas.length > 0 ? { ...g, specificIdeas: matchingIdeas } : null;
              })
              .filter((x): x is NonNullable<typeof x> => x !== null);
            return generics.length > 0 ? { ...p, generics } : null;
          })
          .filter((x): x is NonNullable<typeof x> => x !== null);
        return { ...v, pillars };
      })
      .filter((v) => v.pillars.length > 0);
  }, [tree, activeValueFilter, searchQuery]);

  if (!tree || !audit) {
    const previewSteps = [
      'Niche Utama',
      'Produk 1–3',
      'Niche Spesifik ↔ Brand Objective',
      'Content Value ↔ Objective Funnel',
      'Content Pillar (3–5)',
      'Generic Content (3–5)',
      'Specific Content (100+ Ide)',
    ];
    return (
      <div className="flex flex-1 min-h-0 flex-col items-center justify-center gap-4 overflow-y-auto rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--surface-secondary)]/55 p-6 text-center">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-amber-500/35 bg-amber-500/15 text-amber-600 dark:text-amber-400">
          <GitBranch className="h-5 w-5" />
        </div>
        <div className="max-w-md space-y-1.5">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Bagan Content Ideation (100+ Ide Terstruktur)
          </h3>
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            Petakan strategi dari Niche Utama, minimal 3 Produk nyata, Niche Spesifik, Brand Objective,
            Content Value × Funnel hingga 100+ ide spesifik siap klik jadi script.
          </p>
        </div>

        <div className="flex max-w-xl flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-3 shadow-2xs">
          {previewSteps.map((step, idx) => (
            <div key={step} className="flex items-center gap-1.5">
              <span className="rounded-lg border border-amber-500/40 bg-amber-500/12 px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)]">
                {step}
              </span>
              {idx < previewSteps.length - 1 ? (
                <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              ) : null}
            </div>
          ))}
        </div>

        <Button size="md" onClick={onStartIdeationInChat}>
          <Sparkles className="h-4 w-4" />
          <span>Mulai Content Ideation di Chat</span>
        </Button>
      </div>
    );
  }

  const handleWheelZoom = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.08 : -0.08;
    setZoom((prev) => Math.min(1.4, Math.max(0.35, Math.round((prev + delta) * 100) / 100)));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, select, a')) return;
    const vp = viewportRef.current;
    if (!vp) return;
    panStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      left: vp.scrollLeft,
      top: vp.scrollTop,
    };
    setIsPanning(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPanning || !panStartRef.current || !viewportRef.current) return;
    viewportRef.current.scrollLeft = panStartRef.current.left - (e.clientX - panStartRef.current.x);
    viewportRef.current.scrollTop = panStartRef.current.top - (e.clientY - panStartRef.current.y);
  };

  const handlePointerEnd = () => {
    panStartRef.current = null;
    setIsPanning(false);
  };

  const handleExportCsv = () => {
    const csv = exportIdeationTreeToCsv(tree);
    saveAs(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${tree.planId.toLowerCase()}-ideas.csv`);
    pushToast({ title: `${audit.specificsCount} ide diekspor ke CSV`, variant: 'success' });
  };

  const handleExportJson = () => {
    const json = exportIdeationTreeToJson(tree);
    saveAs(new Blob([json], { type: 'application/json;charset=utf-8' }), `${tree.planId.toLowerCase()}-ideation.json`);
    pushToast({ title: 'JSON Bank Ide diekspor', variant: 'success' });
  };

  const handleCopyLineage = async (lineage: IdeationLineage) => {
    const text = [
      `[${lineage.idea.id}] ${lineage.idea.title}`,
      `Alur: ${lineage.tree.mainNiche} -> ${lineage.value.name} (${lineage.idea.primaryFunnel}) -> ${lineage.pillar.name} -> ${lineage.generic.name}`,
      lineage.idea.specificQuestion ? `Pertanyaan: ${lineage.idea.specificQuestion}` : '',
      lineage.idea.keyMessage ? `Pesan Inti: ${lineage.idea.keyMessage}` : '',
      `CTA: ${lineage.idea.cta}`,
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      pushToast({ title: `Ide ${lineage.idea.id} disalin`, variant: 'success' });
    } catch {
      pushToast({ title: 'Gagal menyalin ke clipboard', variant: 'warning' });
    }
  };

  const toggleAllExpandCollapse = () => {
    const hasCollapsed =
      Object.values(collapsedPillars).some(Boolean) || Object.values(collapsedGenerics).some(Boolean);
    if (hasCollapsed) {
      setCollapsedPillars({});
      setCollapsedGenerics({});
      return;
    }
    const nextGen: Record<string, boolean> = {};
    for (const v of tree.values) {
      for (const p of v.pillars) {
        for (const g of p.generics) {
          nextGen[g.id] = true;
        }
      }
    }
    setCollapsedGenerics(nextGen);
  };

  return (
    <div className="relative flex flex-1 min-h-0 flex-col gap-2 overflow-hidden">
      {/* Top Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2.5 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => setActiveValueFilter('all')}
            className={cn(
              'rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer',
              activeValueFilter === 'all'
                ? 'bg-[var(--surface-primary)] font-semibold text-[var(--text-primary)] shadow-2xs'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            )}
          >
            Semua ({audit.specificsCount})
          </button>
          {tree.values.map((v) => {
            const count = v.pillars.reduce(
              (acc, p) => acc + p.generics.reduce((gAcc, g) => gAcc + g.specificIdeas.length, 0),
              0
            );
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => setActiveValueFilter(v.id)}
                className={cn(
                  'rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                  activeValueFilter === v.id
                    ? 'bg-[var(--surface-primary)] font-semibold text-[var(--text-primary)] shadow-2xs'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                )}
              >
                {v.name} {v.percentage}% ({count})
              </button>
            );
          })}
          {expanding ? <Badge tone="warning">Melengkapi 100+ ide...</Badge> : null}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari ide..."
              aria-label="Cari ide di bagan"
              className="w-36 rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] py-1 pl-6 pr-2 text-[11px] text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
            />
          </div>

          <div className="inline-flex items-center rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] p-0.5 text-[11px]">
            <button
              type="button"
              aria-label="Zoom out bagan"
              onClick={() => setZoom((z) => Math.max(0.35, Math.round((z - 0.1) * 100) / 100))}
              className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[42px] text-center font-mono text-[10px] font-semibold">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              aria-label="Zoom in bagan"
              onClick={() => setZoom((z) => Math.min(1.4, Math.round((z + 0.1) * 100) / 100))}
              className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Reset zoom bagan"
              onClick={() => setZoom(0.9)}
              className="rounded px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
            >
              <Maximize2 className="h-3 w-3" />
            </button>
          </div>

          <Button size="xs" variant="outline" onClick={toggleAllExpandCollapse}>
            <span>Lipat / Buka</span>
          </Button>
          <Button size="xs" variant="outline" onClick={handleExportCsv}>
            <Download className="h-3 w-3" />
            <span>CSV</span>
          </Button>
          <Button size="xs" variant="outline" onClick={handleExportJson}>
            <FileJson className="h-3 w-3" />
            <span>JSON</span>
          </Button>
        </div>
      </div>

      {/* Interactive Dotted Grid Flowchart Canvas */}
      <div
        ref={viewportRef}
        onWheel={handleWheelZoom}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        style={{
          backgroundImage:
            'radial-gradient(color-mix(in srgb, var(--text-muted) 26%, transparent) 1px, transparent 1px)',
          backgroundSize: '18px 18px',
        }}
        className={cn(
          'cs-scroller relative flex-1 min-h-0 overflow-auto rounded-2xl border border-[var(--border-color)] bg-[var(--app-background)] p-5',
          isPanning ? 'cursor-grabbing select-none' : 'cursor-grab'
        )}
      >
        <div
          style={{
            transform: `scale(${zoom})`,
            transformOrigin: 'top left',
          }}
          className="inline-flex min-w-max items-start gap-2 pb-16 pr-16"
        >
          {/* Column 1: Niche Utama */}
          <div className="flex flex-col items-center self-center">
            <div
              className={cn(
                NODE_PILL_BASE,
                'w-44 border-amber-500/60 bg-amber-400/20 text-[var(--text-primary)]'
              )}
            >
              <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                Niche Utama
              </p>
              <p className="mt-0.5 font-semibold leading-snug">{tree.mainNiche}</p>
            </div>
          </div>

          <FlowArrowRight active={Boolean(activeLineage)} />

          {/* Column 2: Produk 1..3+ */}
          <div className="flex flex-col justify-center gap-2 self-center">
            {tree.products.map((prod, idx) => {
              const isLinked = activeLineage?.linkedProducts.some((lp) => lp.id === prod.id);
              return (
                <div
                  key={prod.id}
                  className={cn(
                    NODE_PILL_BASE,
                    'w-48',
                    isLinked
                      ? 'border-amber-500 bg-amber-500/20 ring-2 ring-amber-500/25'
                      : 'border-amber-500/45 bg-[var(--surface-primary)]'
                  )}
                >
                  <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                    Produk {idx + 1} • {prod.id}
                  </p>
                  <p className="mt-0.5 font-semibold leading-snug text-[var(--text-primary)]">{prod.name}</p>
                </div>
              );
            })}
          </div>

          <FlowArrowRight active={Boolean(activeLineage)} />

          {/* Column 3: Brand Objective (top) + Niche Spesifik (bottom) */}
          <div className="flex flex-col items-center self-center">
            <div
              className={cn(
                NODE_PILL_BASE,
                'w-56 border-amber-500/55 bg-amber-400/15 text-[var(--text-primary)]'
              )}
            >
              <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                Brand Objective
              </p>
              <p className="mt-0.5 font-semibold leading-snug">{tree.brandObjective}</p>
            </div>
            <FlowArrowUp active={Boolean(activeLineage)} />
            <div
              className={cn(
                NODE_PILL_BASE,
                'w-56 border-amber-500/60 bg-[var(--surface-primary)] text-[var(--text-primary)]'
              )}
            >
              <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                Niche Spesifik
              </p>
              <p className="mt-0.5 text-[11px] font-medium leading-snug">{tree.specificNiche}</p>
              <p className="mt-1 text-[10px] text-[var(--text-muted)]">Audiens: {tree.audience}</p>
            </div>
          </div>

          <FlowArrowRight active={Boolean(activeLineage)} />

          {/* Columns 4-7: Per Content Value -> Objective Funnel -> Pillar -> Generic -> Specific */}
          <div className="flex flex-col gap-5">
            {filteredValues.map((value) => {
              const isValueActive = activeLineage?.value.id === value.id;
              const funnelSummary = Object.entries(value.funnelSplit || {})
                .filter(([, pct]) => typeof pct === 'number' && pct > 0)
                .map(([stage, pct]) => `${stage} ${pct}%`)
                .join(' • ');

              return (
                <div key={value.id} className="flex items-start gap-2 rounded-2xl border border-[var(--border-color)]/70 bg-[var(--surface-primary)]/45 p-3">
                  {/* Column 4: Objective Funnel (top) + Content Value */}
                  <div className="flex flex-col items-center pt-1">
                    <div
                      className={cn(
                        NODE_PILL_BASE,
                        'w-52 border-amber-500/45 bg-[var(--surface-primary)] text-[var(--text-primary)]'
                      )}
                    >
                      <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                        Objective Funnel
                      </p>
                      <p className="mt-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                        {funnelSummary || 'TOFU • MOFU • BOFU'}
                      </p>
                    </div>
                    <FlowArrowUp active={isValueActive} />
                    <div
                      className={cn(
                        NODE_PILL_BASE,
                        'w-52',
                        isValueActive
                          ? 'border-amber-500 bg-amber-500/20 ring-2 ring-amber-500/25'
                          : 'border-amber-500/60 bg-amber-400/18'
                      )}
                    >
                      <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                        Content Value • {value.id}
                      </p>
                      <p className="mt-0.5 text-xs font-bold text-[var(--text-primary)]">
                        {value.name} ({value.percentage}%)
                      </p>
                      {value.rationale ? (
                        <p className="mt-1 text-[10px] leading-snug text-[var(--text-secondary)]">
                          {value.rationale}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <FlowArrowRight active={isValueActive} />

                  {/* Column 5: Content Pillars (3-5) */}
                  <div className="flex flex-col gap-3">
                    {value.pillars.map((pillar) => {
                      const isPillarCollapsed = Boolean(collapsedPillars[pillar.id]);
                      const isPillarActive = activeLineage?.pillar.id === pillar.id;
                      const pillarIdeasCount = pillar.generics.reduce(
                        (sum, g) => sum + g.specificIdeas.length,
                        0
                      );

                      return (
                        <div key={pillar.id} className="flex items-start gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedPillars((prev) => ({ ...prev, [pillar.id]: !prev[pillar.id] }))
                            }
                            className={cn(
                              NODE_PILL_BASE,
                              'w-52 cursor-pointer hover:border-amber-500',
                              isPillarActive
                                ? 'border-amber-500 bg-amber-500/20 ring-2 ring-amber-500/25'
                                : 'border-amber-500/50 bg-[var(--surface-primary)]'
                            )}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                                Pillar • {pillar.id}
                              </span>
                              <span className="inline-flex items-center gap-0.5 text-[10px] text-[var(--text-muted)]">
                                {pillarIdeasCount} ide
                                {isPillarCollapsed ? (
                                  <ChevronRight className="h-3 w-3" />
                                ) : (
                                  <ChevronDown className="h-3 w-3" />
                                )}
                              </span>
                            </div>
                            <p className="mt-0.5 font-semibold leading-snug text-[var(--text-primary)]">
                              {pillar.name}
                            </p>
                          </button>

                          {!isPillarCollapsed ? (
                            <>
                              <FlowArrowRight active={isPillarActive} />

                              {/* Column 6: Generic Content (3-5) */}
                              <div className="flex flex-col gap-2.5">
                                {pillar.generics.map((gen) => {
                                  const isGenCollapsed = Boolean(collapsedGenerics[gen.id]);
                                  const isGenActive = activeLineage?.generic.id === gen.id;
                                  return (
                                    <div key={gen.id} className="flex items-start gap-2">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setCollapsedGenerics((prev) => ({
                                            ...prev,
                                            [gen.id]: !prev[gen.id],
                                          }))
                                        }
                                        className={cn(
                                          NODE_PILL_BASE,
                                          'w-52 cursor-pointer hover:border-amber-500',
                                          isGenActive
                                            ? 'border-amber-500 bg-amber-500/20 ring-2 ring-amber-500/25'
                                            : 'border-amber-500/45 bg-[var(--surface-primary)]'
                                        )}
                                      >
                                        <div className="flex items-center justify-between gap-1">
                                          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                                            Generic • {gen.id}
                                          </span>
                                          <span className="inline-flex items-center gap-0.5 text-[10px] text-[var(--text-muted)]">
                                            {gen.specificIdeas.length}
                                            {isGenCollapsed ? (
                                              <ChevronRight className="h-3 w-3" />
                                            ) : (
                                              <ChevronDown className="h-3 w-3" />
                                            )}
                                          </span>
                                        </div>
                                        <p className="mt-0.5 font-medium leading-snug text-[var(--text-primary)]">
                                          {gen.name}
                                        </p>
                                      </button>

                                      {!isGenCollapsed ? (
                                        <>
                                          <FlowArrowRight active={isGenActive} />

                                          {/* Column 7: Specific Content Clickable Pills (3-5) */}
                                          <div className="flex flex-col gap-1.5">
                                            {gen.specificIdeas.map((idea: IdeationSpecificIdea) => {
                                              const isSelected = selectedIdeaId === idea.id;
                                              const isScripted = idea.status === 'scripted';
                                              return (
                                                <button
                                                  key={idea.id}
                                                  type="button"
                                                  onClick={() => setSelectedIdeaId(idea.id)}
                                                  className={cn(
                                                    NODE_PILL_BASE,
                                                    'w-72 cursor-pointer hover:border-[var(--editorial-highlight)]',
                                                    isSelected
                                                      ? 'border-[var(--editorial-highlight)] bg-[var(--accent-soft)] ring-2 ring-[var(--editorial-highlight)]/30'
                                                      : isScripted
                                                        ? 'border-[var(--success-color)]/45 bg-[var(--success-soft)]/50'
                                                        : 'border-amber-500/40 bg-[var(--surface-primary)]'
                                                  )}
                                                >
                                                  <div className="flex items-center justify-between gap-1.5">
                                                    <span className="font-mono text-[10px] font-semibold text-[var(--text-muted)]">
                                                      {idea.id}
                                                    </span>
                                                    <div className="flex items-center gap-1">
                                                      <span
                                                        className={cn(
                                                          'rounded border px-1.5 py-0.2 text-[9px] font-semibold',
                                                          FUNNEL_BADGE_TONE[idea.primaryFunnel]
                                                        )}
                                                      >
                                                        {idea.primaryFunnel}
                                                      </span>
                                                      {isScripted ? (
                                                        <span className="inline-flex items-center gap-0.5 rounded bg-[var(--success-soft)] px-1.5 py-0.5 text-[9px] font-semibold text-[var(--success-color)]">
                                                          <Check className="h-2.5 w-2.5" />
                                                          Scripted
                                                        </span>
                                                      ) : null}
                                                    </div>
                                                  </div>
                                                  <p className="mt-1 text-[11px] font-semibold leading-snug text-[var(--text-primary)]">
                                                    {idea.title}
                                                  </p>
                                                </button>
                                              );
                                            })}
                                          </div>
                                        </>
                                      ) : null}
                                    </div>
                                  );
                                })}
                              </div>
                            </>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Action Popup when a Specific Content Pill is clicked */}
      {activeLineage ? (
        <div
          role="dialog"
          aria-label="Detail Ide & Aksi Script"
          className="cs-panel-stack-in absolute inset-x-3 bottom-3 z-30 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 shadow-2xl"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="font-mono font-semibold text-[var(--editorial-highlight)]">
                  {activeLineage.idea.id}
                </span>
                <span
                  className={cn(
                    'rounded border px-1.5 py-0.5 text-[10px] font-semibold',
                    FUNNEL_BADGE_TONE[activeLineage.idea.primaryFunnel]
                  )}
                >
                  {activeLineage.idea.primaryFunnel}
                </span>
                <span className="truncate text-[var(--text-muted)]">
                  {activeLineage.value.name} → {activeLineage.pillar.name} → {activeLineage.generic.name}
                </span>
              </div>
              <h4 className="text-sm font-bold text-[var(--text-primary)]">{activeLineage.idea.title}</h4>
              {activeLineage.idea.specificQuestion ? (
                <p className="text-xs text-[var(--text-secondary)]">
                  <strong>Fokus:</strong> {activeLineage.idea.specificQuestion}
                </p>
              ) : null}
              <p className="text-[11px] text-[var(--text-muted)]">
                Produk terkait:{' '}
                {activeLineage.linkedProducts.map((p) => p.name).join(', ') || tree.mainNiche} • CTA:{' '}
                {activeLineage.idea.cta}
              </p>
            </div>

            <button
              type="button"
              aria-label="Tutup detail ide"
              onClick={() => setSelectedIdeaId(null)}
              className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-color)] pt-3">
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-[var(--text-muted)]">Platform:</span>
              {(['Instagram', 'Threads', 'LinkedIn', 'TikTok'] as const).map((plat) => (
                <button
                  key={plat}
                  type="button"
                  onClick={() => setSelectedPlatform(plat)}
                  className={cn(
                    'rounded-lg px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                    selectedPlatform === plat
                      ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                      : 'border border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  )}
                >
                  {plat}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                size="xs"
                variant="outline"
                onClick={() => void handleCopyLineage(activeLineage)}
              >
                <Copy className="h-3 w-3" />
                <span>Salin Ide</span>
              </Button>
              <Button
                size="xs"
                variant="outline"
                onClick={() => onToggleIdeaStatus(activeLineage.idea.id)}
              >
                <Check className="h-3 w-3" />
                <span>
                  {activeLineage.idea.status === 'scripted' ? 'Batalkan Tandai' : 'Tandai Diproduksi'}
                </span>
              </Button>
              <Button
                size="xs"
                variant="secondary"
                onClick={() => {
                  const lineage = activeLineage;
                  setSelectedIdeaId(null);
                  onSelectIdeaDirectScript(lineage, selectedPlatform);
                }}
              >
                <Pencil className="h-3 w-3" />
                <span>Langsung Buat Script</span>
              </Button>
              <Button
                size="xs"
                variant="primary"
                onClick={() => {
                  const lineage = activeLineage;
                  setSelectedIdeaId(null);
                  onSelectIdeaForAngles(lineage, selectedPlatform);
                }}
              >
                <Sparkles className="h-3 w-3" />
                <span>Jadikan Topik Script (Pilih Angle)</span>
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
