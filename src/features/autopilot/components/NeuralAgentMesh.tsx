import { useRef, useState, type PointerEvent, type WheelEvent } from 'react';
import { RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import type { AutoPilotAgentId, AutoPilotNodeStatus } from '@/types/autopilot';
import { cn } from '@/utils/cn';

const AGENT_NODES: Array<{
  id: AutoPilotAgentId;
  label: string;
  subtitle: string;
  x: number;
  y: number;
}> = [
  { id: 'orchestrator', label: 'Orchestrator', subtitle: 'Pusat Validasi', x: 320, y: 185 },
  { id: 'researcher', label: 'Researcher', subtitle: 'Analisa Referensi', x: 115, y: 80 },
  { id: 'strategist', label: 'Strategist', subtitle: 'Pecah Sub-Topik', x: 525, y: 80 },
  { id: 'scriptwriter', label: 'Scriptwriter', subtitle: 'Naskah & Hook', x: 115, y: 290 },
  { id: 'designer', label: 'Designer', subtitle: 'Style Clone & Slide', x: 525, y: 290 },
];

const EDGES: Array<{ from: AutoPilotAgentId; to: AutoPilotAgentId }> = [
  { from: 'orchestrator', to: 'researcher' },
  { from: 'orchestrator', to: 'strategist' },
  { from: 'orchestrator', to: 'scriptwriter' },
  { from: 'orchestrator', to: 'designer' },
  { from: 'researcher', to: 'strategist' },
  { from: 'scriptwriter', to: 'designer' },
];

export function NeuralAgentMesh({
  statuses,
  activePulse,
}: {
  statuses: Record<AutoPilotAgentId, AutoPilotNodeStatus>;
  activePulse: { from: AutoPilotAgentId; to: AutoPilotAgentId } | null;
}) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; baseX: number; baseY: number } | null>(null);

  const nodeMap = Object.fromEntries(AGENT_NODES.map((n) => [n.id, n])) as Record<
    AutoPilotAgentId,
    (typeof AGENT_NODES)[number]
  >;

  const handleWheel = (e: WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    setZoom((z) => Math.min(1.9, Math.max(0.6, Number((z + (e.deltaY < 0 ? 0.1 : -0.1)).toFixed(2)))));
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

  return (
    <div
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      className="relative h-[380px] w-full select-none overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--canvas-stage-bg)] cursor-grab active:cursor-grabbing"
      style={{
        backgroundImage: 'radial-gradient(var(--canvas-dot-color) 1px, transparent 1px)',
        backgroundSize: '20px 20px',
      }}
    >
      {/* Zoom controls */}
      <div className="absolute right-3 top-3 z-10 flex items-center gap-1 rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] p-1 shadow-xs">
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(1.9, z + 0.15))}
          className="rounded-full p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
          title="Zoom in"
        >
          <ZoomIn className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(0.6, z - 0.15))}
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
        viewBox="0 0 640 370"
        className="h-full w-full"
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transformOrigin: 'center center',
        }}
      >
        <defs>
          <filter id="pulseGlow">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Edges */}
        {EDGES.map((edge) => {
          const a = nodeMap[edge.from];
          const b = nodeMap[edge.to];
          const isPulse =
            activePulse &&
            ((activePulse.from === edge.from && activePulse.to === edge.to) ||
              (activePulse.from === edge.to && activePulse.to === edge.from));
          return (
            <g key={`${edge.from}-${edge.to}`}>
              <line
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke={isPulse ? 'var(--editorial-highlight)' : 'var(--border-color)'}
                strokeWidth={isPulse ? 3.2 : 1.8}
                strokeDasharray={isPulse ? '8 6' : undefined}
              />
              {isPulse ? (
                <circle r={6} fill="var(--editorial-highlight)" filter="url(#pulseGlow)">
                  <animateMotion
                    dur="0.65s"
                    repeatCount="indefinite"
                    path={`M ${nodeMap[activePulse.from].x} ${nodeMap[activePulse.from].y} L ${nodeMap[activePulse.to].x} ${nodeMap[activePulse.to].y}`}
                  />
                </circle>
              ) : null}
            </g>
          );
        })}

        {/* Nodes */}
        {AGENT_NODES.map((node) => {
          const status = statuses[node.id];
          const isCenter = node.id === 'orchestrator';
          const w = isCenter ? 156 : 138;
          const h = isCenter ? 68 : 58;
          return (
            <g key={node.id} transform={`translate(${node.x - w / 2}, ${node.y - h / 2})`}>
              <rect
                width={w}
                height={h}
                rx={16}
                fill="var(--surface-primary)"
                stroke={
                  status === 'working' || status === 'reviewing'
                    ? 'var(--editorial-highlight)'
                    : status === 'done'
                      ? 'var(--success-color)'
                      : status === 'error'
                        ? 'var(--danger-color)'
                        : 'var(--border-color)'
                }
                strokeWidth={status === 'working' || status === 'reviewing' || isCenter ? 2.5 : 1.5}
              />
              <text
                x={w / 2}
                y={isCenter ? 28 : 25}
                textAnchor="middle"
                fill="var(--text-primary)"
                fontSize={isCenter ? 13 : 12}
                fontWeight={700}
                className={cn(status === 'working' && 'animate-pulse')}
              >
                {node.label}
              </text>
              <text
                x={w / 2}
                y={isCenter ? 46 : 42}
                textAnchor="middle"
                fill="var(--text-muted)"
                fontSize={10}
              >
                {status === 'working'
                  ? 'Bekerja...'
                  : status === 'reviewing'
                    ? 'Review...'
                    : status === 'done'
                      ? 'Selesai ✓'
                      : status === 'error'
                        ? 'Kendala'
                        : node.subtitle}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
