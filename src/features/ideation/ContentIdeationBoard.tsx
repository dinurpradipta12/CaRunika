import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { saveAs } from 'file-saver';
import {
  Bot,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileJson,
  GitBranch,
  Link2,
  Loader2,
  Maximize2,
  Pencil,
  Save,
  Search,
  Sparkles,
  Split,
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
import { createOrRefreshIdeationShareLink } from '@/services/ideation/ideationShareService';
import { useBrandsStore } from '@/stores/useBrandsStore';
import { useMonetizationStore } from '@/stores/useMonetizationStore';
import { useToastStore } from '@/stores/useToastStore';
import type {
  ContentIdeationTree,
  IdeationFunnelStage,
  IdeationLineage,
  IdeationSpecificIdea,
} from '@/types/ideation';
import { cn } from '@/utils/cn';

/** Explicit high-contrast pastel funnel badges (immune to OS dark-mode class leaks) */
const FUNNEL_BADGE_STYLE: Record<IdeationFunnelStage, CSSProperties> = {
  TOFU: { backgroundColor: '#E5F2FC', borderColor: '#B5D7F2', color: '#1F4B73' },
  MOFU: { backgroundColor: '#FDF1D2', borderColor: '#EBD192', color: '#61410A' },
  BOFU: { backgroundColor: '#E1F2E3', borderColor: '#B3D9B7', color: '#1F5327' },
  Retention: { backgroundColor: '#ECEAF8', borderColor: '#C4C3E3', color: '#504E76' },
};

interface ValuePastelPalette {
  dot: string;
  valueBg: string;
  valueBorder: string;
  pillarBg: string;
  pillarBorder: string;
  genericBg: string;
  genericBorder: string;
  specificBg: string;
  specificBorder: string;
  funnelBg: string;
  funnelBorder: string;
  titleColor: string;
  labelColor: string;
  subColor: string;
  line: string;
  lineActive: string;
}

/**
 * Color families directly derived from the user's reference palette
 * (#C4C3E3, #504E76, #FDF8E2, #A3B565, #FCDD9D, #F1642E), grouped per Content Value
 * so each Value and every Pillar/Generic/Specific beneath it remain visually distinct & legible.
 */
const VALUE_PALETTES: ValuePastelPalette[] = [
  {
    // Value 1: Lavender & Deep Violet (#C4C3E3 / #504E76)
    dot: '#504E76',
    valueBg: '#C4C3E3',
    valueBorder: '#9D9BC9',
    pillarBg: '#DCDCF0',
    pillarBorder: '#B3B2D9',
    genericBg: '#EAEAF6',
    genericBorder: '#C7C6E3',
    specificBg: '#F6F6FC',
    specificBorder: '#D2D1EA',
    funnelBg: '#FFFFFF',
    funnelBorder: '#C4C3E3',
    titleColor: '#22203A',
    labelColor: '#504E76',
    subColor: '#3D3B5C',
    line: '#B8B7DA',
    lineActive: '#504E76',
  },
  {
    // Value 2: Calm Sage Green (#A3B565)
    dot: '#6A7B30',
    valueBg: '#CDD8A2',
    valueBorder: '#A3B565',
    pillarBg: '#DFE7BE',
    pillarBorder: '#B3C37D',
    genericBg: '#EBF0D6',
    genericBorder: '#C6D39A',
    specificBg: '#F6F8EE',
    specificBorder: '#D5DFB4',
    funnelBg: '#FFFFFF',
    funnelBorder: '#B3C37D',
    titleColor: '#222B10',
    labelColor: '#48591C',
    subColor: '#3B481B',
    line: '#B6C586',
    lineActive: '#6A7B30',
  },
  {
    // Value 3: Warm Apricot & Soft Terracotta (#FCDD9D / #F1642E)
    dot: '#F1642E',
    valueBg: '#FCDD9D',
    valueBorder: '#E5BC69',
    pillarBg: '#FDE8BE',
    pillarBorder: '#ECC880',
    genericBg: '#FEF2D8',
    genericBorder: '#F2D79F',
    specificBg: '#FFF9EC',
    specificBorder: '#F5E0B4',
    funnelBg: '#FFFFFF',
    funnelBorder: '#ECC880',
    titleColor: '#3B220B',
    labelColor: '#B84317',
    subColor: '#5C3716',
    line: '#E6C687',
    lineActive: '#F1642E',
  },
  {
    // Value 4 fallback: Warm Light Beige (#FDF8E2)
    dot: '#7B6F46',
    valueBg: '#FDF8E2',
    valueBorder: '#DFD6AF',
    pillarBg: '#FDF9E8',
    pillarBorder: '#E4DCC0',
    genericBg: '#FEFBF0',
    genericBorder: '#EAE3CB',
    specificBg: '#FFFFFF',
    specificBorder: '#ECE7D5',
    funnelBg: '#FFFFFF',
    funnelBorder: '#DFD6AF',
    titleColor: '#2B281E',
    labelColor: '#6B613E',
    subColor: '#4F482F',
    line: '#CFC8A8',
    lineActive: '#7B6F46',
  },
];

const UPSTREAM_COLORS = {
  highlightBg: '#FDF8E2',
  highlightBorder: '#DFD7B6',
  cardBg: '#FFFFFF',
  cardBorder: '#DFDAC9',
  title: '#242329',
  label: '#6B6550',
  sub: '#575343',
  line: '#CFCAC0',
  lineActive: '#504E76',
};

const NODE_PILL_BASE = 'rounded-xl border px-3.5 py-2.5 text-left text-xs transition-colors';

interface ConnectorPath {
  id: string;
  d: string;
  stroke: string;
  strokeWidth: number;
}

const POPOVER_WIDTH = 304;
const POPOVER_ESTIMATED_HEIGHT = 330;

export function ContentIdeationBoard({
  tree,
  readOnly = false,
  expanding = false,
  savingBoard = false,
  isBoardSaved = false,
  selectedForTimelineIds = [],
  onToggleSelectForTimeline,
  onClearTimelineSelection,
  onOpenCreatePhasingModal,
  onSaveBoard,
  onStartIdeationInChat,
  onSelectIdeaForAngles,
  onSelectIdeaDirectScript,
  onDrillDownIdea,
  onToggleIdeaStatus,
}: {
  tree: ContentIdeationTree | null;
  readOnly?: boolean;
  expanding?: boolean;
  savingBoard?: boolean;
  isBoardSaved?: boolean;
  selectedForTimelineIds?: string[];
  onToggleSelectForTimeline?: (ideaId: string) => void;
  onClearTimelineSelection?: () => void;
  onOpenCreatePhasingModal?: () => void;
  onSaveBoard?: () => void;
  onStartIdeationInChat?: () => void;
  onSelectIdeaForAngles?: (lineage: IdeationLineage, platform: string) => void;
  onSelectIdeaDirectScript?: (lineage: IdeationLineage, platform: string) => void;
  onDrillDownIdea?: (lineage: IdeationLineage) => void;
  onToggleIdeaStatus?: (ideaId: string) => void;
}) {
  const pushToast = useToastStore((s) => s.pushToast);
  const navigate = useNavigate();
  const activeBrandId = useBrandsStore((s) => s.activeBrandId);
  const brands = useBrandsStore((s) => s.brands);
  const activeBrand = brands.find((b) => b.id === activeBrandId) || null;
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const canvasContentRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const panStartRef = useRef<{ x: number; y: number; left: number; top: number } | null>(null);

  const [zoom, setZoom] = useState<number>(0.88);
  const [isPanning, setIsPanning] = useState(false);
  const [activeValueFilter, setActiveValueFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedPillars, setCollapsedPillars] = useState<Record<string, boolean>>({});
  const [collapsedGenerics, setCollapsedGenerics] = useState<Record<string, boolean>>({});
  const [selectedIdeaId, setSelectedIdeaId] = useState<string | null>(null);
  const [popoverCoords, setPopoverCoords] = useState<{ top: number; left: number } | null>(null);
  const [selectedPlatform, setSelectedPlatform] = useState<string>('Instagram');
  const [sharingPublicLink, setSharingPublicLink] = useState(false);
  const [publicShareUrl, setPublicShareUrl] = useState<string | null>(null);
  const [connectorData, setConnectorData] = useState<{
    width: number;
    height: number;
    paths: ConnectorPath[];
  }>({ width: 0, height: 0, paths: [] });

  const audit = useMemo(() => (tree ? computeIdeationAudit(tree) : null), [tree]);

  const activeLineage = useMemo(() => {
    if (!tree || !selectedIdeaId) return null;
    return resolveLineageForIdea(tree, selectedIdeaId);
  }, [tree, selectedIdeaId]);

  const valuePaletteMap = useMemo(() => {
    const map = new Map<string, ValuePastelPalette>();
    if (!tree) return map;
    tree.values.forEach((v, idx) => {
      map.set(v.id, VALUE_PALETTES[idx % VALUE_PALETTES.length]);
    });
    return map;
  }, [tree]);

  const filteredValues = useMemo(() => {
    if (!tree) return [];
    const q = searchQuery.trim().toLowerCase();
    const filterIdeaTree = (idea: IdeationSpecificIdea): IdeationSpecificIdea | null => {
      const selfMatches =
        idea.title.toLowerCase().includes(q) ||
        idea.specificQuestion.toLowerCase().includes(q) ||
        idea.id.toLowerCase().includes(q);
      const matchedSubs = (idea.subIdeas || [])
        .map(filterIdeaTree)
        .filter((x): x is IdeationSpecificIdea => x !== null);
      if (selfMatches) return idea;
      if (matchedSubs.length > 0) return { ...idea, subIdeas: matchedSubs };
      return null;
    };

    return tree.values
      .filter((v) => activeValueFilter === 'all' || v.id === activeValueFilter)
      .map((v) => {
        if (!q) return v;
        const pillars = v.pillars
          .map((p) => {
            const pMatches = p.name.toLowerCase().includes(q);
            const generics = p.generics
              .map((g) => {
                if (pMatches || g.name.toLowerCase().includes(q)) return g;
                const matchingIdeas = g.specificIdeas
                  .map(filterIdeaTree)
                  .filter((x): x is IdeationSpecificIdea => x !== null);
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

  // Close floating pill popover on Escape or outside click
  useEffect(() => {
    if (!selectedIdeaId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedIdeaId(null);
        setPopoverCoords(null);
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (popoverRef.current?.contains(target)) return;
      if (target?.closest('[data-node-id^="idea:"]')) return;
      setSelectedIdeaId(null);
      setPopoverCoords(null);
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [selectedIdeaId]);

  const computePopoverPosition = (rect: DOMRect) => {
    const margin = 12;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

    let left = rect.right + 10;
    if (left + POPOVER_WIDTH > vw - margin) {
      left = Math.max(margin, rect.left - POPOVER_WIDTH - 10);
    }
    if (left + POPOVER_WIDTH > vw - margin) {
      left = Math.max(margin, vw - POPOVER_WIDTH - margin);
    }

    let top = rect.top - 16;
    if (top + POPOVER_ESTIMATED_HEIGHT > vh - margin) {
      top = vh - POPOVER_ESTIMATED_HEIGHT - margin;
    }
    top = Math.max(margin, top);
    return { top, left };
  };

  // Measure every pill in canvasContentRef and draw exact SVG Bezier & straight connectors
  useLayoutEffect(() => {
    const root = canvasContentRef.current;
    if (!root || !tree) {
      setConnectorData({ width: 0, height: 0, paths: [] });
      return;
    }

    const computeConnectors = () => {
      const safeZoom = zoom > 0.05 ? zoom : 1;
      const rootRect = root.getBoundingClientRect();
      const boxes = new Map<string, { x: number; y: number; w: number; h: number }>();

      root.querySelectorAll<HTMLElement>('[data-node-id]').forEach((el) => {
        const nodeId = el.dataset.nodeId;
        if (!nodeId) return;
        const rect = el.getBoundingClientRect();
        boxes.set(nodeId, {
          x: (rect.left - rootRect.left) / safeZoom,
          y: (rect.top - rootRect.top) / safeZoom,
          w: rect.width / safeZoom,
          h: rect.height / safeZoom,
        });
      });

      const paths: ConnectorPath[] = [];

      const pushHorizontal = (
        fromId: string,
        toId: string,
        stroke: string,
        isHighlighted = false
      ) => {
        const a = boxes.get(fromId);
        const b = boxes.get(toId);
        if (!a || !b) return;
        const x1 = a.x + a.w;
        const y1 = a.y + a.h / 2;
        const x2 = b.x;
        const y2 = b.y + b.h / 2;
        const midX = x1 + (x2 - x1) * 0.5;
        paths.push({
          id: `${fromId}->${toId}`,
          d: `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${midX.toFixed(1)} ${y1.toFixed(1)}, ${midX.toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`,
          stroke,
          strokeWidth: isHighlighted ? 2.2 : 1.5,
        });
      };

      const pushVertical = (
        topId: string,
        bottomId: string,
        stroke: string,
        isHighlighted = false
      ) => {
        const topBox = boxes.get(topId);
        const bottomBox = boxes.get(bottomId);
        if (!topBox || !bottomBox) return;
        const x = topBox.x + topBox.w / 2;
        const y1 = topBox.y + topBox.h;
        const y2 = bottomBox.y;
        paths.push({
          id: `${topId}|${bottomId}`,
          d: `M ${x.toFixed(1)} ${y1.toFixed(1)} L ${x.toFixed(1)} ${y2.toFixed(1)}`,
          stroke,
          strokeWidth: isHighlighted ? 2.2 : 1.5,
        });
      };

      const connectSubIdeas = (
        parent: IdeationSpecificIdea,
        pal: ValuePastelPalette
      ) => {
        if (!parent.subIdeas || parent.subIdeas.length === 0) return;
        parent.subIdeas.forEach((sub) => {
          const isSubActive = selectedIdeaId === sub.id || selectedIdeaId === parent.id;
          pushHorizontal(
            `idea:${parent.id}`,
            `idea:${sub.id}`,
            isSubActive ? pal.lineActive : pal.line,
            isSubActive
          );
          connectSubIdeas(sub, pal);
        });
      };

      // Upstream links
      tree.products.forEach((prod) => {
        const isLinked = Boolean(activeLineage?.linkedProducts.some((lp) => lp.id === prod.id));
        const stroke = isLinked ? UPSTREAM_COLORS.lineActive : UPSTREAM_COLORS.line;
        pushHorizontal('main-niche', `prod:${prod.id}`, stroke, isLinked);
        pushHorizontal(`prod:${prod.id}`, 'specific-niche', stroke, isLinked);
      });

      pushVertical(
        'brand-objective',
        'specific-niche',
        activeLineage ? UPSTREAM_COLORS.lineActive : UPSTREAM_COLORS.line,
        Boolean(activeLineage)
      );

      // Downstream per-Content Value links
      filteredValues.forEach((val) => {
        const pal = valuePaletteMap.get(val.id) || VALUE_PALETTES[0];
        const isValActive = activeLineage?.value.id === val.id;

        pushHorizontal(
          'specific-niche',
          `val:${val.id}`,
          isValActive ? pal.lineActive : pal.line,
          isValActive
        );
        pushVertical(
          `funnel:${val.id}`,
          `val:${val.id}`,
          isValActive ? pal.lineActive : pal.line,
          isValActive
        );

        val.pillars.forEach((pil) => {
          const isPilActive = activeLineage?.pillar.id === pil.id;
          pushHorizontal(
            `val:${val.id}`,
            `pil:${pil.id}`,
            isPilActive ? pal.lineActive : pal.line,
            isPilActive
          );

          if (!collapsedPillars[pil.id]) {
            pil.generics.forEach((gen) => {
              const isGenActive = activeLineage?.generic.id === gen.id;
              pushHorizontal(
                `pil:${pil.id}`,
                `gen:${gen.id}`,
                isGenActive ? pal.lineActive : pal.line,
                isGenActive
              );

              if (!collapsedGenerics[gen.id]) {
                gen.specificIdeas.forEach((idea) => {
                  const isIdeaActive = selectedIdeaId === idea.id;
                  pushHorizontal(
                    `gen:${gen.id}`,
                    `idea:${idea.id}`,
                    isIdeaActive ? pal.lineActive : pal.line,
                    isIdeaActive
                  );
                  connectSubIdeas(idea, pal);
                });
              }
            });
          }
        });
      });

      setConnectorData({
        width: root.scrollWidth,
        height: root.scrollHeight,
        paths,
      });
    };

    computeConnectors();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => computeConnectors());
      ro.observe(root);
      return () => ro.disconnect();
    }
    return undefined;
  }, [tree, filteredValues, collapsedPillars, collapsedGenerics, selectedIdeaId, zoom, activeLineage, valuePaletteMap]);

  if (!tree || !audit) {
    return (
      <div className="flex flex-1 min-h-0 flex-col items-center justify-center gap-4 overflow-y-auto rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--surface-secondary)]/55 p-6 text-center">
        <div
          style={{ backgroundColor: '#FDF8E2', borderColor: '#DFD6AF', color: '#504E76' }}
          className="flex h-11 w-11 items-center justify-center rounded-2xl border"
        >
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
    if (!useMonetizationStore.getState().guardProFeature('ideation_csv_export')) return;
    const csv = exportIdeationTreeToCsv(tree);
    saveAs(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${tree.planId.toLowerCase()}-ideas.csv`);
    pushToast({ title: `${audit.specificsCount} ide diekspor ke CSV`, variant: 'success' });
  };

  const handleExportJson = () => {
    const json = exportIdeationTreeToJson(tree);
    saveAs(new Blob([json], { type: 'application/json;charset=utf-8' }), `${tree.planId.toLowerCase()}-ideation.json`);
    pushToast({ title: 'JSON Bank Ide diekspor', variant: 'success' });
  };

  const handleCreatePublicShareLink = async () => {
    setSharingPublicLink(true);
    try {
      const res = await createOrRefreshIdeationShareLink(tree, {
        brandId: activeBrandId,
        brandName: activeBrand?.name,
      });
      setPublicShareUrl(res.shareUrl);
      try {
        await navigator.clipboard?.writeText(res.shareUrl);
      } catch {
        // ignore clipboard error
      }
      pushToast({
        title: res.cloudSynced
          ? 'Link Preview Publik Ideation disalin'
          : 'Link Preview Lokal dibuat',
        description: res.cloudSynced
          ? 'Siapa pun dapat melihat whiteboard ini dalam mode view-only.'
          : res.cloudError || 'Tersimpan lokal di browser ini.',
        variant: res.cloudSynced ? 'success' : 'warning',
      });
    } finally {
      setSharingPublicLink(false);
    }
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

  const renderSpecificIdeaBranch = (
    idea: IdeationSpecificIdea,
    pal: ValuePastelPalette,
    isSubNode = false
  ) => {
    const isSelected = selectedIdeaId === idea.id;
    const isCheckedForTimeline = selectedForTimelineIds.includes(idea.id);
    const isScripted = idea.status === 'scripted';
    const subCount = idea.subIdeas?.length || 0;

    return (
      <div key={idea.id} className="flex items-center gap-12">
        <div
          role="button"
          tabIndex={0}
          data-node-id={`idea:${idea.id}`}
          style={{
            backgroundColor: isSelected
              ? pal.valueBg
              : isCheckedForTimeline
                ? pal.pillarBg
                : isSubNode
                  ? '#FFFFFF'
                  : pal.specificBg,
            borderColor: isSelected || isCheckedForTimeline
              ? pal.lineActive
              : isScripted
                ? '#55A668'
                : pal.specificBorder,
            color: pal.titleColor,
          }}
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            setSelectedIdeaId(idea.id);
            setPopoverCoords(computePopoverPosition(rect));
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              const rect = e.currentTarget.getBoundingClientRect();
              setSelectedIdeaId(idea.id);
              setPopoverCoords(computePopoverPosition(rect));
            }
          }}
          className={cn(
            NODE_PILL_BASE,
            isSubNode ? 'w-64' : 'w-72',
            'shrink-0 cursor-pointer hover:brightness-[0.98]',
            isCheckedForTimeline && 'ring-1 ring-offset-0'
          )}
        >
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5">
              {onToggleSelectForTimeline ? (
                <button
                  type="button"
                  aria-label={`Tandai ${idea.id} untuk Phasing & Timeline`}
                  aria-pressed={isCheckedForTimeline}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleSelectForTimeline(idea.id);
                  }}
                  style={{
                    backgroundColor: isCheckedForTimeline ? '#504E76' : '#FFFFFF',
                    borderColor: isCheckedForTimeline ? '#504E76' : '#B8B4A8',
                    color: '#FFFFFF',
                  }}
                  className="flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors cursor-pointer"
                >
                  {isCheckedForTimeline ? <Check className="h-2.5 w-2.5 stroke-[3]" /> : null}
                </button>
              ) : null}
              <span style={{ color: pal.labelColor }} className="font-mono text-[10px] font-semibold">
                {idea.id}
              </span>
            </div>
            <div className="flex items-center gap-1">
              {subCount > 0 ? (
                <span
                  style={{ backgroundColor: pal.pillarBg, color: pal.labelColor }}
                  className="rounded px-1.5 py-0.5 text-[9px] font-semibold leading-none"
                >
                  +{subCount} cabang
                </span>
              ) : null}
              <span
                style={FUNNEL_BADGE_STYLE[idea.primaryFunnel]}
                className="rounded border px-1.5 py-0.5 text-[9px] font-semibold leading-none"
              >
                {idea.primaryFunnel}
              </span>
              {isScripted ? (
                <span
                  style={{ backgroundColor: '#E1F2E3', color: '#1F5327' }}
                  className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[9px] font-semibold"
                >
                  <Check className="h-2.5 w-2.5" />
                  Scripted
                </span>
              ) : null}
            </div>
          </div>
          <p className="mt-1 text-[11px] font-semibold leading-snug">{idea.title}</p>
        </div>

        {subCount > 0 ? (
          <div className="flex flex-col gap-2">
            {idea.subIdeas!.map((sub) => renderSpecificIdeaBranch(sub, pal, true))}
          </div>
        ) : null}
      </div>
    );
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
                ? 'bg-[var(--surface-primary)] font-semibold text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            )}
          >
            Semua ({audit.specificsCount})
          </button>
          {tree.values.map((v) => {
            const pal = valuePaletteMap.get(v.id) || VALUE_PALETTES[0];
            const countSub = (list: IdeationSpecificIdea[]): number =>
              list.reduce((sum, s) => sum + 1 + (s.subIdeas ? countSub(s.subIdeas) : 0), 0);
            const count = v.pillars.reduce(
              (acc, p) => acc + p.generics.reduce((gAcc, g) => gAcc + countSub(g.specificIdeas), 0),
              0
            );
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => setActiveValueFilter(v.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                  activeValueFilter === v.id
                    ? 'bg-[var(--surface-primary)] font-semibold text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                )}
              >
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: pal.dot }}
                  className="h-2 w-2 rounded-full"
                />
                <span>
                  {v.name} {v.percentage}% ({count})
                </span>
              </button>
            );
          })}
          {expanding ? <Badge tone="warning">Memproses cabang ide...</Badge> : null}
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
              onClick={() => setZoom(0.88)}
              className="rounded px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
            >
              <Maximize2 className="h-3 w-3" />
            </button>
          </div>

          <Button size="xs" variant="outline" onClick={toggleAllExpandCollapse}>
            <span>Lipat / Buka</span>
          </Button>
          {!readOnly ? (
            <>
              <Button size="xs" variant="outline" onClick={handleExportCsv}>
                <Download className="h-3 w-3" />
                <span>CSV</span>
              </Button>
              <Button size="xs" variant="outline" onClick={handleExportJson}>
                <FileJson className="h-3 w-3" />
                <span>JSON</span>
              </Button>
              <Button
                size="xs"
                variant="outline"
                disabled={sharingPublicLink}
                onClick={() => void handleCreatePublicShareLink()}
              >
                {sharingPublicLink ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Link2 className="h-3 w-3" />
                )}
                <span>Link Publik</span>
              </Button>
              {onSaveBoard ? (
                <Button
                  size="xs"
                  variant={isBoardSaved ? 'secondary' : 'primary'}
                  disabled={savingBoard}
                  onClick={onSaveBoard}
                >
                  {savingBoard ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : isBoardSaved ? (
                    <Check className="h-3 w-3" />
                  ) : (
                    <Save className="h-3 w-3" />
                  )}
                  <span>{isBoardSaved ? 'Tersimpan' : 'Simpan'}</span>
                </Button>
              ) : null}
            </>
          ) : (
            <Badge tone="neutral" className="gap-1">
              <Eye className="h-3 w-3" />
              <span>View-Only</span>
            </Badge>
          )}
        </div>
      </div>

      {/* Shareable Public Link Strip */}
      {!readOnly && publicShareUrl ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Link2 className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
            <span className="font-semibold text-emerald-900">Link Preview Whiteboard:</span>
            <input
              type="text"
              readOnly
              value={publicShareUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="min-w-0 flex-1 rounded-lg border border-emerald-500/25 bg-white/85 px-2 py-1 font-mono text-[11px] text-[var(--text-primary)] outline-none"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              size="xs"
              variant="secondary"
              onClick={() => {
                void navigator.clipboard?.writeText(publicShareUrl);
                pushToast({ title: 'Link disalin', variant: 'success' });
              }}
            >
              <Copy className="h-3 w-3" />
              <span>Salin</span>
            </Button>
            <a
              href={publicShareUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-color)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-foreground)] hover:opacity-90"
            >
              <span>Buka</span>
              <ExternalLink className="h-3 w-3" />
            </a>
            <button
              type="button"
              aria-label="Tutup banner link publik"
              onClick={() => setPublicShareUrl(null)}
              className="rounded-lg p-1 text-emerald-800 hover:bg-emerald-500/15 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ) : null}

      {/* Interactive Dotted Grid Flowchart Canvas */}
      <div
        ref={viewportRef}
        onWheel={handleWheelZoom}
        onScroll={() => {
          if (selectedIdeaId) {
            setSelectedIdeaId(null);
            setPopoverCoords(null);
          }
        }}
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
          'cs-scroller relative flex-1 min-h-0 overflow-auto rounded-2xl border border-[var(--border-color)] bg-[var(--app-background)] p-6',
          isPanning ? 'cursor-grabbing select-none' : 'cursor-grab'
        )}
      >
        <div
          ref={canvasContentRef}
          style={{
            transform: `scale(${zoom})`,
            transformOrigin: 'top left',
          }}
          className="relative inline-flex min-w-max items-center gap-12 pb-20 pr-20"
        >
          {/* SVG Connector Overlay connecting exact pill centers */}
          {connectorData.width > 0 && connectorData.height > 0 ? (
            <svg
              aria-hidden="true"
              width={connectorData.width}
              height={connectorData.height}
              className="pointer-events-none absolute left-0 top-0 z-0 overflow-visible"
            >
              {connectorData.paths.map((p) => (
                <path
                  key={p.id}
                  d={p.d}
                  fill="none"
                  stroke={p.stroke}
                  strokeWidth={p.strokeWidth}
                  strokeLinecap="round"
                />
              ))}
            </svg>
          ) : null}

          {/* Column 1: Niche Utama */}
          <div className="relative z-10 flex shrink-0 flex-col items-center self-center">
            <div
              data-node-id="main-niche"
              style={{
                backgroundColor: UPSTREAM_COLORS.highlightBg,
                borderColor: UPSTREAM_COLORS.highlightBorder,
                color: UPSTREAM_COLORS.title,
              }}
              className={cn(NODE_PILL_BASE, 'w-48')}
            >
              <p
                style={{ color: UPSTREAM_COLORS.label }}
                className="text-[10px] font-bold uppercase tracking-wider"
              >
                Niche Utama
              </p>
              <p className="mt-0.5 font-semibold leading-snug">{tree.mainNiche}</p>
            </div>
          </div>

          {/* Column 2: Produk 1..3+ */}
          <div className="relative z-10 flex shrink-0 flex-col justify-center gap-3 self-center">
            {tree.products.map((prod, idx) => {
              const isLinked = Boolean(activeLineage?.linkedProducts.some((lp) => lp.id === prod.id));
              return (
                <div
                  key={prod.id}
                  data-node-id={`prod:${prod.id}`}
                  style={{
                    backgroundColor: isLinked ? '#EAEAF6' : UPSTREAM_COLORS.cardBg,
                    borderColor: isLinked ? '#504E76' : UPSTREAM_COLORS.cardBorder,
                    color: UPSTREAM_COLORS.title,
                  }}
                  className={cn(NODE_PILL_BASE, 'w-52')}
                >
                  <p
                    style={{ color: isLinked ? '#504E76' : UPSTREAM_COLORS.label }}
                    className="text-[10px] font-bold uppercase tracking-wider"
                  >
                    Produk {idx + 1} • {prod.id}
                  </p>
                  <p className="mt-0.5 font-semibold leading-snug">{prod.name}</p>
                </div>
              );
            })}
          </div>

          {/* Column 3: Brand Objective (top) + Niche Spesifik (bottom) */}
          <div className="relative z-10 flex shrink-0 flex-col items-center gap-6 self-center">
            <div
              data-node-id="brand-objective"
              style={{
                backgroundColor: UPSTREAM_COLORS.highlightBg,
                borderColor: UPSTREAM_COLORS.highlightBorder,
                color: UPSTREAM_COLORS.title,
              }}
              className={cn(NODE_PILL_BASE, 'w-60')}
            >
              <p
                style={{ color: UPSTREAM_COLORS.label }}
                className="text-[10px] font-bold uppercase tracking-wider"
              >
                Brand Objective
              </p>
              <p className="mt-0.5 font-semibold leading-snug">{tree.brandObjective}</p>
            </div>

            <div
              data-node-id="specific-niche"
              style={{
                backgroundColor: UPSTREAM_COLORS.cardBg,
                borderColor: UPSTREAM_COLORS.cardBorder,
                color: UPSTREAM_COLORS.title,
              }}
              className={cn(NODE_PILL_BASE, 'w-60')}
            >
              <p
                style={{ color: UPSTREAM_COLORS.label }}
                className="text-[10px] font-bold uppercase tracking-wider"
              >
                Niche Spesifik
              </p>
              <p className="mt-0.5 text-[11px] font-medium leading-snug">{tree.specificNiche}</p>
              <p style={{ color: UPSTREAM_COLORS.sub }} className="mt-1 text-[10px]">
                Audiens: {tree.audience}
              </p>
            </div>
          </div>

          {/* Columns 4-7+: Per Content Value -> Objective Funnel -> Pillar -> Generic -> Specific (-> Sub-branches) */}
          <div className="relative z-10 flex flex-col gap-10">
            {filteredValues.map((value) => {
              const pal = valuePaletteMap.get(value.id) || VALUE_PALETTES[0];
              const funnelSummary = Object.entries(value.funnelSplit || {})
                .filter(([, pct]) => typeof pct === 'number' && pct > 0)
                .map(([stage, pct]) => `${stage} ${pct}%`)
                .join(' • ');

              return (
                <div key={value.id} className="flex items-center gap-12">
                  {/* Column 4: Objective Funnel (top) + Content Value */}
                  <div className="flex shrink-0 flex-col items-center gap-5 self-center">
                    <div
                      data-node-id={`funnel:${value.id}`}
                      style={{
                        backgroundColor: pal.funnelBg,
                        borderColor: pal.funnelBorder,
                        color: pal.titleColor,
                      }}
                      className={cn(NODE_PILL_BASE, 'w-56')}
                    >
                      <p
                        style={{ color: pal.labelColor }}
                        className="text-[10px] font-bold uppercase tracking-wider"
                      >
                        Objective Funnel
                      </p>
                      <p style={{ color: pal.subColor }} className="mt-0.5 text-[11px] font-medium">
                        {funnelSummary || 'TOFU • MOFU • BOFU'}
                      </p>
                    </div>

                    <div
                      data-node-id={`val:${value.id}`}
                      style={{
                        backgroundColor: pal.valueBg,
                        borderColor: pal.valueBorder,
                        color: pal.titleColor,
                      }}
                      className={cn(NODE_PILL_BASE, 'w-56')}
                    >
                      <p
                        style={{ color: pal.labelColor }}
                        className="text-[10px] font-bold uppercase tracking-wider"
                      >
                        Content Value • {value.id}
                      </p>
                      <p className="mt-0.5 text-xs font-bold">
                        {value.name} ({value.percentage}%)
                      </p>
                      {value.rationale ? (
                        <p style={{ color: pal.subColor }} className="mt-1 text-[10px] leading-snug">
                          {value.rationale}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  {/* Column 5: Content Pillars (3-5) */}
                  <div className="flex flex-col gap-5">
                    {value.pillars.map((pillar) => {
                      const isPillarCollapsed = Boolean(collapsedPillars[pillar.id]);
                      const isPillarActive = activeLineage?.pillar.id === pillar.id;
                      const pillarIdeasCount = pillar.generics.reduce(
                        (sum, g) => sum + g.specificIdeas.length,
                        0
                      );

                      return (
                        <div key={pillar.id} className="flex items-center gap-12">
                          <button
                            type="button"
                            data-node-id={`pil:${pillar.id}`}
                            style={{
                              backgroundColor: pal.pillarBg,
                              borderColor: isPillarActive ? pal.lineActive : pal.pillarBorder,
                              color: pal.titleColor,
                            }}
                            onClick={() =>
                              setCollapsedPillars((prev) => ({
                                ...prev,
                                [pillar.id]: !prev[pillar.id],
                              }))
                            }
                            className={cn(
                              NODE_PILL_BASE,
                              'w-56 shrink-0 cursor-pointer hover:brightness-[0.98]'
                            )}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span
                                style={{ color: pal.labelColor }}
                                className="text-[10px] font-bold uppercase tracking-wider"
                              >
                                Pillar • {pillar.id}
                              </span>
                              <span
                                style={{ color: pal.subColor }}
                                className="inline-flex items-center gap-0.5 text-[10px] font-medium"
                              >
                                {pillarIdeasCount} ide
                                {isPillarCollapsed ? (
                                  <ChevronRight className="h-3 w-3" />
                                ) : (
                                  <ChevronDown className="h-3 w-3" />
                                )}
                              </span>
                            </div>
                            <p className="mt-0.5 font-semibold leading-snug">{pillar.name}</p>
                          </button>

                          {/* Column 6: Generic Content (3-5) */}
                          {!isPillarCollapsed && pillar.generics.length > 0 ? (
                            <div className="flex flex-col gap-3.5">
                              {pillar.generics.map((gen) => {
                                const isGenCollapsed = Boolean(collapsedGenerics[gen.id]);
                                const isGenActive = activeLineage?.generic.id === gen.id;
                                return (
                                  <div key={gen.id} className="flex items-center gap-12">
                                    <button
                                      type="button"
                                      data-node-id={`gen:${gen.id}`}
                                      style={{
                                        backgroundColor: pal.genericBg,
                                        borderColor: isGenActive ? pal.lineActive : pal.genericBorder,
                                        color: pal.titleColor,
                                      }}
                                      onClick={() =>
                                        setCollapsedGenerics((prev) => ({
                                          ...prev,
                                          [gen.id]: !prev[gen.id],
                                        }))
                                      }
                                      className="w-56 shrink-0 cursor-pointer rounded-xl border px-3.5 py-2.5 text-left text-xs transition-colors hover:brightness-[0.98]"
                                    >
                                      <div className="flex items-center justify-between gap-1">
                                        <span
                                          style={{ color: pal.labelColor }}
                                          className="text-[10px] font-bold uppercase tracking-wider"
                                        >
                                          Generic • {gen.id}
                                        </span>
                                        <span
                                          style={{ color: pal.subColor }}
                                          className="inline-flex items-center gap-0.5 text-[10px] font-medium"
                                        >
                                          {gen.specificIdeas.length}
                                          {isGenCollapsed ? (
                                            <ChevronRight className="h-3 w-3" />
                                          ) : (
                                            <ChevronDown className="h-3 w-3" />
                                          )}
                                        </span>
                                      </div>
                                      <p className="mt-0.5 font-medium leading-snug">{gen.name}</p>
                                    </button>

                                    {/* Column 7+: Specific Content Clickable Pills + Sub-branches */}
                                    {!isGenCollapsed && gen.specificIdeas.length > 0 ? (
                                      <div className="flex flex-col gap-2">
                                        {gen.specificIdeas.map((idea) =>
                                          renderSpecificIdeaBranch(idea, pal)
                                        )}
                                      </div>
                                    ) : null}
                                  </div>
                                );
                              })}
                            </div>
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

      {/* Bottom Selection Action Bar for Content Phasing & Timeline */}
      {!readOnly && selectedForTimelineIds.length > 0 && onOpenCreatePhasingModal ? (
        <div className="cs-panel-stack-in flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] px-3.5 py-2.5 text-xs shadow-xs">
          <div className="flex items-center gap-2">
            <Badge tone="accent">{selectedForTimelineIds.length} konten dipilih</Badge>
            <span className="text-[11px] text-[var(--text-secondary)]">
              Siap dijadwalkan ke minggu 1–5 Content Phasing &amp; Timeline.
            </span>
          </div>

          <div className="flex items-center gap-2">
            {onClearTimelineSelection ? (
              <Button size="xs" variant="outline" onClick={onClearTimelineSelection}>
                Bersihkan Pilihan
              </Button>
            ) : null}
            <Button size="sm" variant="primary" onClick={onOpenCreatePhasingModal}>
              <CalendarDays className="h-3.5 w-3.5" />
              <span>Buat Content Phasing &amp; Timeline</span>
            </Button>
          </div>
        </div>
      ) : null}

      {/* Compact Floating Action Popover rendered in Top-Layer Portal next to clicked pill */}
      {activeLineage && popoverCoords && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={popoverRef}
              role="dialog"
              aria-label="Aksi Ide Konten"
              style={{
                top: popoverCoords.top,
                left: popoverCoords.left,
                width: POPOVER_WIDTH,
              }}
              className="cs-panel-stack-in fixed z-[9999] rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-3 text-xs shadow-2xl"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span className="font-mono font-semibold text-[var(--editorial-highlight)]">
                      {activeLineage.idea.id}
                    </span>
                    <span
                      style={FUNNEL_BADGE_STYLE[activeLineage.idea.primaryFunnel]}
                      className="rounded border px-1.5 py-0.5 text-[9px] font-semibold leading-none"
                    >
                      {activeLineage.idea.primaryFunnel}
                    </span>
                    <span className="truncate text-[var(--text-muted)]">
                      {activeLineage.pillar.name}
                    </span>
                  </div>
                  <h4 className="line-clamp-2 text-xs font-bold leading-snug text-[var(--text-primary)]">
                    {activeLineage.idea.title}
                  </h4>
                  <p className="truncate text-[10px] text-[var(--text-muted)]">
                    {activeLineage.value.name} → {activeLineage.generic.name}
                  </p>
                </div>

                <button
                  type="button"
                  aria-label="Tutup popup ide"
                  onClick={() => {
                    setSelectedIdeaId(null);
                    setPopoverCoords(null);
                  }}
                  className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {readOnly ? (
                <div className="mt-2.5 space-y-2 border-t border-[var(--border-color)] pt-2.5 text-[11px]">
                  {activeLineage.idea.specificQuestion ? (
                    <div className="rounded-lg bg-[var(--surface-secondary)]/70 p-2">
                      <p className="text-[9.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Pertanyaan / Hook
                      </p>
                      <p className="mt-0.5 leading-snug text-[var(--text-primary)]">
                        {activeLineage.idea.specificQuestion}
                      </p>
                    </div>
                  ) : null}
                  {activeLineage.idea.keyMessage ? (
                    <div className="rounded-lg bg-[var(--surface-secondary)]/70 p-2">
                      <p className="text-[9.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Pesan Inti
                      </p>
                      <p className="mt-0.5 leading-snug text-[var(--text-primary)]">
                        {activeLineage.idea.keyMessage}
                      </p>
                    </div>
                  ) : null}
                  {activeLineage.idea.cta ? (
                    <div className="rounded-lg bg-[var(--surface-secondary)]/70 p-2">
                      <p className="text-[9.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Call to Action (CTA)
                      </p>
                      <p className="mt-0.5 leading-snug text-[var(--text-primary)]">
                        {activeLineage.idea.cta}
                      </p>
                    </div>
                  ) : null}
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="inline-flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
                      <Eye className="h-3 w-3" />
                      Mode View-Only
                    </span>
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => void handleCopyLineage(activeLineage)}
                    >
                      <Copy className="h-3 w-3" />
                      <span>Salin Ide</span>
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Compact Platform Switcher */}
                  <div className="mt-2.5 flex items-center gap-1 border-t border-[var(--border-color)] pt-2">
                    {(['Instagram', 'Threads', 'LinkedIn', 'TikTok'] as const).map((plat) => {
                      const platLocked =
                        plat !== 'Instagram' && useMonetizationStore.getState().isFreeRestricted();
                      return (
                        <button
                          key={plat}
                          type="button"
                          onClick={() => {
                            if (platLocked) {
                              useMonetizationStore
                                .getState()
                                .guardProFeature('ideation_multi_platform');
                              return;
                            }
                            setSelectedPlatform(plat);
                          }}
                          className={cn(
                            'flex-1 rounded-lg px-1.5 py-1 text-[10px] font-medium transition-colors cursor-pointer',
                            platLocked && 'opacity-60',
                            selectedPlatform === plat
                              ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                              : 'border border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          )}
                        >
                          {plat}
                          {platLocked ? ' 🔒' : ''}
                        </button>
                      );
                    })}
                  </div>

                  {/* Action Stack */}
                  <div className="mt-2 flex flex-col gap-1.5">
                    {onSelectIdeaForAngles ? (
                      <Button
                        size="xs"
                        variant="primary"
                        className="w-full justify-start"
                        onClick={() => {
                          const lineage = activeLineage;
                          setSelectedIdeaId(null);
                          setPopoverCoords(null);
                          onSelectIdeaForAngles(lineage, selectedPlatform);
                        }}
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>Jadikan Topik Script (Pilih Angle)</span>
                      </Button>
                    ) : null}

                    {onSelectIdeaDirectScript ? (
                      <Button
                        size="xs"
                        variant="secondary"
                        className="w-full justify-start"
                        onClick={() => {
                          const lineage = activeLineage;
                          setSelectedIdeaId(null);
                          setPopoverCoords(null);
                          onSelectIdeaDirectScript(lineage, selectedPlatform);
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Langsung Buat Script</span>
                      </Button>
                    ) : null}

                    {!readOnly ? (
                      <Button
                        size="xs"
                        variant="outline"
                        className="w-full justify-start"
                        onClick={() => {
                          const lineage = activeLineage;
                          const refLines = [
                            lineage.idea.angle ? `Angle: ${lineage.idea.angle}` : '',
                            lineage.idea.keyMessage ? `Pesan Utama: ${lineage.idea.keyMessage}` : '',
                            lineage.idea.specificQuestion ? `Pertanyaan Audiens: ${lineage.idea.specificQuestion}` : '',
                            lineage.idea.cta ? `CTA: ${lineage.idea.cta}` : '',
                            ...(lineage.idea.subIdeas || []).map((sub, i) => `${i + 1}. ${sub.title}`),
                          ]
                            .filter(Boolean)
                            .join('\n');
                          setSelectedIdeaId(null);
                          setPopoverCoords(null);
                          navigate('/autopilot', {
                            state: {
                              fromIdeation: {
                                topic: lineage.idea.title,
                                pillar: `${lineage.value.name} — ${lineage.pillar.name}`,
                                objective: tree.brandObjective || lineage.idea.primaryFunnel,
                                referenceText: refLines,
                              },
                            },
                          });
                        }}
                      >
                        <Bot className="h-3.5 w-3.5 text-[var(--editorial-highlight)]" />
                        <span>Kirim ke Carousel Agent (Batch Carousel)</span>
                      </Button>
                    ) : null}

                    {onDrillDownIdea ? (
                      <Button
                        size="xs"
                        variant="outline"
                        className="w-full justify-start"
                        onClick={() => {
                          const lineage = activeLineage;
                          void useMonetizationStore
                            .getState()
                            .consumeIdeationDrilldownQuota(tree.planId)
                            .then((quota) => {
                              if (!quota.allowed) return;
                              setSelectedIdeaId(null);
                              setPopoverCoords(null);
                              onDrillDownIdea(lineage);
                            });
                        }}
                      >
                        <Split className="h-3.5 w-3.5 text-[var(--editorial-highlight)]" />
                        <span>Spesifikkan Lagi (Tambah Cabang)</span>
                      </Button>
                    ) : null}

                    {onToggleSelectForTimeline ? (
                      <Button
                        size="xs"
                        variant={
                          selectedForTimelineIds.includes(activeLineage.idea.id)
                            ? 'secondary'
                            : 'outline'
                        }
                        className="w-full justify-start"
                        onClick={() => {
                          if (
                            !useMonetizationStore
                              .getState()
                              .guardProFeature('ideation_phasing_timeline')
                          ) {
                            return;
                          }
                          onToggleSelectForTimeline(activeLineage.idea.id);
                        }}
                      >
                        <CalendarDays className="h-3.5 w-3.5 text-[var(--editorial-highlight)]" />
                        <span>
                          {selectedForTimelineIds.includes(activeLineage.idea.id)
                            ? 'Batalkan Tandai Timeline'
                            : 'Tandai untuk Timeline'}
                        </span>
                      </Button>
                    ) : null}
                  </div>

                  <div className="mt-2 grid grid-cols-2 gap-1.5 border-t border-[var(--border-color)] pt-2">
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => void handleCopyLineage(activeLineage)}
                    >
                      <Copy className="h-3 w-3" />
                      <span>Salin Ide</span>
                    </Button>
                    {onToggleIdeaStatus ? (
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => onToggleIdeaStatus(activeLineage.idea.id)}
                      >
                        <Check className="h-3 w-3" />
                        <span>
                          {activeLineage.idea.status === 'scripted' ? 'Batalkan' : 'Diproduksi'}
                        </span>
                      </Button>
                    ) : null}
                  </div>
                </>
              )}
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
