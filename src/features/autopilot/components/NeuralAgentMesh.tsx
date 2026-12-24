import { useMemo, useRef, useState, type PointerEvent, type WheelEvent } from 'react';
import {
  Cpu,
  GitBranch,
  Palette,
  PenTool,
  RotateCcw,
  Search,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { AutoPilotAgentId, AutoPilotNodeStatus } from '@/types/autopilot';
import { cn } from '@/utils/cn';

const CX = 340;
const CY = 228;

const AGENT_NODES: Array<{
  id: AutoPilotAgentId;
  label: string;
  subtitle: string;
  x: number;
  y: number;
  tint: string;
}> = [
  { id: 'orchestrator', label: 'Orchestrator', subtitle: 'Pusat Kontrol', x: CX, y: CY, tint: '#245245' },
  { id: 'researcher', label: 'Researcher', subtitle: 'Analisa Referensi', x: 198, y: 122, tint: '#0284c7' },
  { id: 'strategist', label: 'Strategist', subtitle: 'Pecah Sub-Topik', x: 482, y: 122, tint: '#7c3aed' },
  { id: 'scriptwriter', label: 'Scriptwriter', subtitle: 'Naskah & Hook', x: 198, y: 334, tint: '#d97706' },
  { id: 'designer', label: 'Designer', subtitle: 'Style Clone & Slide', x: 482, y: 334, tint: '#e11d48' },
];

const OUTER_SUBNODES: Array<{
  id: string;
  label: string;
  parent: AutoPilotAgentId;
  x: number;
  y: number;
}> = [
  { id: 'ref-text', label: 'Referensi Teks', parent: 'researcher', x: 88, y: 58 },
  { id: 'brand-voice', label: 'Brand Voice', parent: 'researcher', x: 64, y: 152 },
  { id: 'subtopics', label: 'Sub-Topik', parent: 'strategist', x: 592, y: 58 },
  { id: 'schedule', label: 'Jadwal Tayang', parent: 'strategist', x: 616, y: 152 },
  { id: 'hook-check', label: 'Cek Hook', parent: 'scriptwriter', x: 64, y: 304 },
  { id: 'anti-slop', label: 'Anti Klise', parent: 'scriptwriter', x: 88, y: 398 },
  { id: 'style-clone', label: 'Style Clone', parent: 'designer', x: 616, y: 304 },
  { id: 'asset-vault', label: 'Asset Vault', parent: 'designer', x: 592, y: 398 },
  { id: 'quota-guard', label: 'Monitor Hook & Alur', parent: 'orchestrator', x: 340, y: 40 },
  { id: 'queue-out', label: 'Antrian Review', parent: 'orchestrator', x: 340, y: 414 },
];

const CORE_EDGES: Array<{ from: AutoPilotAgentId; to: AutoPilotAgentId }> = [
  { from: 'orchestrator', to: 'researcher' },
  { from: 'orchestrator', to: 'strategist' },
  { from: 'orchestrator', to: 'scriptwriter' },
  { from: 'orchestrator', to: 'designer' },
];

function renderAgentIcon(id: AutoPilotAgentId, color: string) {
  const props = { size: 22, strokeWidth: 2, color };
  switch (id) {
    case 'researcher':
      return <Search {...props} />;
    case 'strategist':
      return <GitBranch {...props} />;
    case 'scriptwriter':
      return <PenTool {...props} />;
    case 'designer':
      return <Palette {...props} />;
    default:
      return <Cpu size={24} strokeWidth={2} color={color} />;
  }
}

export function NeuralAgentMesh({
  statuses,
  activePulse,
  eventCounts,
}: {
  statuses: Record<AutoPilotAgentId, AutoPilotNodeStatus>;
  activePulse: { from: AutoPilotAgentId; to: AutoPilotAgentId } | null;
  eventCounts?: Partial<Record<AutoPilotAgentId, number>>;
}) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; baseX: number; baseY: number } | null>(null);

  const nodeMap = useMemo(
    () =>
      Object.fromEntries(AGENT_NODES.map((n) => [n.id, n])) as Record<
        AutoPilotAgentId,
        (typeof AGENT_NODES)[number]
      >,
    []
  );

  const handleWheel = (e: WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    setZoom((z) => Math.min(1.85, Math.max(0.65, Number((z + (e.deltaY < 0 ? 0.1 : -0.1)).toFixed(2)))));
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    dragRef.current = { startX: e.clientX, startY: e.clientY, baseX: pan.x, baseY: pan.y };
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    setPan({
      x: dragRef.current.baseX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.baseY + (e.clientY - dragRef.current.startY),
    });
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const centerStatus = statuses.orchestrator;
  const anyActive = Object.values(statuses).some((s) => s === 'working' || s === 'reviewing');

  const getStatusStroke = (s: AutoPilotNodeStatus, fallback: string) =>
    s === 'working' || s === 'reviewing'
      ? 'var(--editorial-highlight)'
      : s === 'done'
        ? 'var(--success-color)'
        : s === 'error'
          ? 'var(--danger-color)'
          : fallback;

  return (
    <div
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      className="relative h-[460px] w-full select-none overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--canvas-stage-bg)] cursor-grab active:cursor-grabbing lg:h-[520px]"
      style={{
        backgroundImage:
          'radial-gradient(circle at 50% 50%, color-mix(in srgb, var(--editorial-highlight) 7%, transparent) 0%, transparent 65%), radial-gradient(var(--canvas-dot-color) 1px, transparent 1px)',
        backgroundSize: '100% 100%, 20px 20px',
      }}
    >
      {/* Top-left mini status indicator */}
      <div className="pointer-events-none absolute left-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)]/95 px-3 py-1 text-[10.5px] font-semibold text-[var(--text-primary)] shadow-xs backdrop-blur-xs">
        <span
          className={cn(
            'h-2 w-2 rounded-full',
            anyActive ? 'animate-pulse bg-[var(--editorial-highlight)]' : 'bg-[var(--success-color)]'
          )}
        />
        <span>{anyActive ? 'Jaringan Aktif' : 'Jaringan Siaga'}</span>
      </div>

      {/* Zoom controls */}
      <div className="absolute right-3 top-3 z-10 flex items-center gap-1 rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)]/95 p-1 shadow-xs backdrop-blur-xs">
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(1.85, z + 0.15))}
          className="rounded-full p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
          title="Zoom in"
        >
          <ZoomIn className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(0.65, z - 0.15))}
          className="rounded-full p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
          title="Zoom out"
        >
          <ZoomOut className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            setZoom(1);
            setPan({ x: 0, y: 0 });
          }}
          className="rounded-full p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
          title="Reset tampilan"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>

      <svg
        viewBox="0 0 680 455"
        className="h-full w-full"
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transformOrigin: 'center center',
        }}
      >
        <defs>
          <filter id="apCardShadow" x="-25%" y="-25%" width="150%" height="160%">
            <feDropShadow dx="0" dy="6" stdDeviation="7" floodColor="#000000" floodOpacity="0.1" />
          </filter>
          <filter id="apChipShadow" x="-20%" y="-25%" width="140%" height="160%">
            <feDropShadow dx="0" dy="3" stdDeviation="3.5" floodColor="#000000" floodOpacity="0.07" />
          </filter>
          <filter id="apPulseGlow" x="-35%" y="-35%" width="170%" height="170%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <radialGradient id="apCenterAura" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--editorial-highlight)" stopOpacity="0.22" />
            <stop offset="65%" stopColor="var(--editorial-highlight)" stopOpacity="0.07" />
            <stop offset="100%" stopColor="var(--editorial-highlight)" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Subtle hairline concentric orbital rings */}
        <circle
          cx={CX}
          cy={CY}
          r={118}
          fill="none"
          stroke="var(--border-color)"
          strokeOpacity={0.45}
          strokeWidth={0.75}
          strokeDasharray="3 7"
        />
        <circle
          cx={CX}
          cy={CY}
          r={206}
          fill="none"
          stroke="var(--border-color)"
          strokeOpacity={0.28}
          strokeWidth={0.75}
          strokeDasharray="2 9"
        />

        {/* Outer capability pill chips + hairline spokes + smooth round-trip pulses */}
        {OUTER_SUBNODES.map((sub, subIdx) => {
          const parentNode = nodeMap[sub.parent];
          const parentStatus = statuses[sub.parent];
          const isWorking = parentStatus === 'working' || parentStatus === 'reviewing';
          const isLit = isWorking || parentStatus === 'done';
          const pillW = Math.max(88, sub.label.length * 6.4 + 24);
          const pulseDur = `${(1.75 + (subIdx % 3) * 0.3).toFixed(2)}s`;
          const pulsePath = `M ${parentNode.x} ${parentNode.y} L ${sub.x} ${sub.y} L ${parentNode.x} ${parentNode.y}`;
          return (
            <g key={`edge-${sub.id}`}>
              <line
                x1={parentNode.x}
                y1={parentNode.y}
                x2={sub.x}
                y2={sub.y}
                stroke={isLit ? 'var(--editorial-highlight)' : 'var(--border-color)'}
                strokeOpacity={isWorking ? 0.58 : isLit ? 0.36 : 0.6}
                strokeWidth={isLit ? 0.95 : 0.7}
                strokeDasharray={isLit ? undefined : '2 5'}
              />
              {isWorking ? (
                <>
                  <circle r={6.5} fill="var(--editorial-highlight)" opacity={0.24}>
                    <animateMotion
                      dur={pulseDur}
                      repeatCount="indefinite"
                      calcMode="spline"
                      keyTimes="0;1"
                      keySplines="0.4 0 0.2 1"
                      path={pulsePath}
                    />
                  </circle>
                  <circle r={2.8} fill="var(--editorial-highlight)" filter="url(#apPulseGlow)">
                    <animateMotion
                      dur={pulseDur}
                      repeatCount="indefinite"
                      calcMode="spline"
                      keyTimes="0;1"
                      keySplines="0.4 0 0.2 1"
                      path={pulsePath}
                    />
                  </circle>
                </>
              ) : null}
              <g transform={`translate(${sub.x}, ${sub.y})`} filter="url(#apChipShadow)">
                <rect
                  x={-pillW / 2}
                  y={-13}
                  width={pillW}
                  height={26}
                  rx={13}
                  fill="var(--surface-primary)"
                  stroke={isLit ? 'var(--editorial-highlight)' : 'var(--border-color)'}
                  strokeWidth={isWorking ? 1.1 : 0.75}
                />
                <circle
                  cx={-pillW / 2 + 12}
                  cy={0}
                  r={2.8}
                  fill={isLit ? 'var(--editorial-highlight)' : 'var(--text-muted)'}
                  opacity={isLit ? 1 : 0.55}
                >
                  {isWorking ? (
                    <animate
                      attributeName="opacity"
                      values="0.35;1;0.35"
                      dur="1.4s"
                      repeatCount="indefinite"
                    />
                  ) : null}
                </circle>
                <text
                  x={4}
                  y={3.5}
                  textAnchor="middle"
                  fill="var(--text-secondary)"
                  fontSize={9.5}
                  fontWeight={600}
                >
                  {sub.label}
                </text>
              </g>
            </g>
          );
        })}

        {/* Core hairline spoke edges between Orchestrator & 4 main agents */}
        {CORE_EDGES.map((edge) => {
          const a = nodeMap[edge.from];
          const b = nodeMap[edge.to];
          const targetStatus = statuses[edge.to];
          const isExplicitPulse = Boolean(
            activePulse &&
              ((activePulse.from === edge.from && activePulse.to === edge.to) ||
                (activePulse.from === edge.to && activePulse.to === edge.from))
          );
          const isWorkingDelegation = !isExplicitPulse && targetStatus === 'working';
          const showPulse = isExplicitPulse || isWorkingDelegation;
          const isDoneOrActive = showPulse || targetStatus === 'working' || targetStatus === 'done';
          const pulsePath = isExplicitPulse && activePulse
            ? `M ${nodeMap[activePulse.from].x} ${nodeMap[activePulse.from].y} L ${nodeMap[activePulse.to].x} ${nodeMap[activePulse.to].y}`
            : `M ${a.x} ${a.y} L ${b.x} ${b.y}`;
          return (
            <g key={`${edge.from}-${edge.to}`}>
              <line
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke={isDoneOrActive ? 'var(--editorial-highlight)' : 'var(--border-color)'}
                strokeOpacity={showPulse ? 0.85 : targetStatus === 'done' ? 0.42 : 0.65}
                strokeWidth={showPulse ? 1.4 : 0.95}
              />
              {showPulse ? (
                <>
                  <circle r={7} fill="var(--editorial-highlight)" opacity={0.28}>
                    <animateMotion
                      dur="1.15s"
                      repeatCount="indefinite"
                      calcMode="spline"
                      keyTimes="0;1"
                      keySplines="0.4 0 0.2 1"
                      path={pulsePath}
                    />
                  </circle>
                  <circle r={3.5} fill="var(--editorial-highlight)" filter="url(#apPulseGlow)">
                    <animateMotion
                      dur="1.15s"
                      repeatCount="indefinite"
                      calcMode="spline"
                      keyTimes="0;1"
                      keySplines="0.4 0 0.2 1"
                      path={pulsePath}
                    />
                  </circle>
                </>
              ) : null}
            </g>
          );
        })}

        {/* 4 Inner Agent Cards with Crisp Icons */}
        {AGENT_NODES.filter((n) => n.id !== 'orchestrator').map((node) => {
          const status = statuses[node.id];
          const isActive = status === 'working' || status === 'reviewing';
          const stroke = getStatusStroke(status, 'var(--border-color)');
          const count = eventCounts?.[node.id] ?? 0;

          return (
            <g key={node.id} transform={`translate(${node.x}, ${node.y})`}>
              {isActive ? (
                <rect
                  x={-35}
                  y={-35}
                  width={70}
                  height={70}
                  rx={20}
                  fill="none"
                  stroke="var(--editorial-highlight)"
                  strokeOpacity={0.32}
                  strokeWidth={1.6}
                >
                  <animate attributeName="stroke-opacity" values="0.18;0.65;0.18" dur="1.6s" repeatCount="indefinite" />
                  <animate attributeName="x" values="-34;-39;-34" dur="1.6s" repeatCount="indefinite" />
                  <animate attributeName="y" values="-34;-39;-34" dur="1.6s" repeatCount="indefinite" />
                  <animate attributeName="width" values="68;78;68" dur="1.6s" repeatCount="indefinite" />
                  <animate attributeName="height" values="68;78;68" dur="1.6s" repeatCount="indefinite" />
                </rect>
              ) : null}

              {/* Elevated rounded card */}
              <rect
                x={-30}
                y={-30}
                width={60}
                height={60}
                rx={16}
                fill="var(--surface-primary)"
                stroke={stroke}
                strokeWidth={isActive ? 2.4 : 1.3}
                filter="url(#apCardShadow)"
              />

              {/* Subtle tinted inner icon well */}
              <rect
                x={-21}
                y={-21}
                width={42}
                height={42}
                rx={11}
                fill={node.tint}
                fillOpacity={0.12}
              />

              {/* Vector Icon centered via foreignObject */}
              <foreignObject x={-14} y={-14} width={28} height={28}>
                <div className="flex h-full w-full items-center justify-center">
                  {renderAgentIcon(node.id, isActive ? 'var(--editorial-highlight)' : node.tint)}
                </div>
              </foreignObject>

              {/* Top-right event count badge */}
              <g transform="translate(24, -24)">
                <rect
                  x={-11}
                  y={-9}
                  width={22}
                  height={18}
                  rx={9}
                  fill={count > 0 || isActive ? 'var(--accent-color)' : 'var(--surface-secondary)'}
                  stroke="var(--surface-primary)"
                  strokeWidth={1.8}
                />
                <text
                  x={0}
                  y={3}
                  textAnchor="middle"
                  fill={count > 0 || isActive ? 'var(--accent-foreground)' : 'var(--text-secondary)'}
                  fontSize={9}
                  fontWeight={700}
                >
                  {count}
                </text>
              </g>

              {/* Label pill below node */}
              <text
                x={0}
                y={46}
                textAnchor="middle"
                fill="var(--text-primary)"
                fontSize={11.5}
                fontWeight={700}
              >
                {node.label}
              </text>
              <text
                x={0}
                y={60}
                textAnchor="middle"
                fill={
                  isActive
                    ? 'var(--editorial-highlight)'
                    : status === 'done'
                      ? 'var(--success-color)'
                      : 'var(--text-muted)'
                }
                fontSize={9.5}
                fontWeight={500}
              >
                {status === 'working'
                  ? 'Sedang bekerja...'
                  : status === 'reviewing'
                    ? 'Mereview...'
                    : status === 'done'
                      ? 'Selesai ✓'
                      : status === 'error'
                        ? 'Kendala'
                        : node.subtitle}
              </text>
            </g>
          );
        })}

        {/* Central Glowing Circular Orchestrator Hub */}
        <g transform={`translate(${CX}, ${CY})`}>
          <circle cx={0} cy={0} r={96} fill="url(#apCenterAura)" />
          <circle
            cx={0}
            cy={0}
            r={58}
            fill="var(--surface-primary)"
            stroke={getStatusStroke(centerStatus, 'var(--editorial-highlight)')}
            strokeWidth={centerStatus === 'working' || centerStatus === 'reviewing' ? 3.2 : 2}
            filter="url(#apCardShadow)"
          />
          <circle
            cx={0}
            cy={0}
            r={50}
            fill="var(--editorial-highlight)"
            fillOpacity={0.07}
            stroke="var(--editorial-highlight)"
            strokeOpacity={0.25}
            strokeWidth={1}
          />
          <foreignObject x={-14} y={-32} width={28} height={28}>
            <div className="flex h-full w-full items-center justify-center">
              {renderAgentIcon('orchestrator', 'var(--editorial-highlight)')}
            </div>
          </foreignObject>
          <text
            x={0}
            y={12}
            textAnchor="middle"
            fill="var(--text-primary)"
            fontSize={12}
            fontWeight={800}
          >
            Orchestrator
          </text>
          <text
            x={0}
            y={27}
            textAnchor="middle"
            fill={
              centerStatus === 'working' || centerStatus === 'reviewing'
                ? 'var(--editorial-highlight)'
                : centerStatus === 'done'
                  ? 'var(--success-color)'
                  : 'var(--text-muted)'
            }
            fontSize={9.5}
            fontWeight={600}
          >
            {centerStatus === 'working'
              ? 'Koordinasi...'
              : centerStatus === 'reviewing'
                ? 'Validasi...'
                : centerStatus === 'done'
                  ? 'Batch Selesai'
                  : 'Pusat Kontrol'}
          </text>
        </g>
      </svg>
    </div>
  );
}
