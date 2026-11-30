import { useEffect, useRef, useState } from 'react';
import { FlipHorizontal2, Pause, Play, RotateCcw, X } from 'lucide-react';
import { Button } from '@/components/common/Button';
import type { VideoScriptRecord } from '@/types/videoScript';

export function TeleprompterModal({
  script,
  open,
  onClose,
}: {
  script: VideoScriptRecord | null;
  open: boolean;
  onClose: () => void;
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [fontSize, setFontSize] = useState(34);
  const [mirrored, setMirrored] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!open) {
      setPlaying(false);
      setElapsedSec(0);
    }
  }, [open]);

  useEffect(() => {
    if (!open || !playing) return;
    let rafId = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = (now - lastTime) / 1000;
      lastTime = now;
      if (scrollRef.current) {
        scrollRef.current.scrollTop += 42 * speed * dt;
      }
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);

    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearInterval(timer);
    };
  }, [open, playing, speed]);

  if (!open || !script) return null;

  const handleReset = () => {
    setPlaying(false);
    setElapsedSec(0);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  };

  const mins = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
  const secs = String(elapsedSec % 60).padStart(2, '0');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Teleprompter Mode"
      className="fixed inset-0 z-50 flex flex-col bg-[#0A0B0E] text-white"
    >
      {/* Top Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#12141A] px-4 py-3">
        <div className="flex items-center gap-3">
          <span className="rounded-full bg-white/10 px-2.5 py-1 text-xs font-mono font-semibold text-emerald-300">
            {mins}:{secs} / ~{script.estimatedDurationSec}s
          </span>
          <p className="max-w-xs truncate text-xs font-medium text-white/75">{script.title}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="flex items-center gap-1.5 text-white/80">
            <span>Speed {speed.toFixed(1)}x</span>
            <input
              type="range"
              min="0.5"
              max="2.5"
              step="0.1"
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              className="w-20 accent-emerald-400"
            />
          </label>

          <label className="flex items-center gap-1.5 text-white/80">
            <span>Font {fontSize}px</span>
            <input
              type="range"
              min="22"
              max="56"
              step="2"
              value={fontSize}
              onChange={(e) => setFontSize(Number(e.target.value))}
              className="w-20 accent-emerald-400"
            />
          </label>

          <button
            type="button"
            onClick={() => setMirrored((m) => !m)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium cursor-pointer ${
              mirrored
                ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                : 'border-white/15 bg-white/5 text-white/80'
            }`}
          >
            <FlipHorizontal2 className="h-3.5 w-3.5" />
            Mirror
          </button>

          <Button size="sm" variant="secondary" onClick={handleReset}>
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </Button>

          <Button
            size="sm"
            onClick={() => setPlaying((p) => !p)}
            className="bg-emerald-500 text-black hover:bg-emerald-400"
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {playing ? 'Pause' : 'Start Scroll'}
          </Button>

          <button
            type="button"
            aria-label="Tutup Teleprompter"
            onClick={onClose}
            className="rounded-lg p-1.5 text-white/70 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Reading Guide Marker */}
      <div className="pointer-events-none relative">
        <div className="absolute left-0 right-0 top-24 z-10 h-0.5 bg-emerald-400/35" />
      </div>

      {/* Scrolling Script Body */}
      <div
        ref={scrollRef}
        className={`flex-1 overflow-y-auto px-3 py-20 sm:px-6 lg:px-8 ${
          mirrored ? '-scale-x-100' : ''
        }`}
      >
        <div className="mx-auto w-full max-w-[1440px] space-y-10 pb-64">
          {script.scenes.map((scene) => (
            <div key={scene.id} className="space-y-2 border-l-2 border-white/15 pl-4">
              <p className="text-xs font-mono uppercase tracking-widest text-emerald-400">
                Scene {scene.sceneNumber} • {scene.timeRange} • {scene.phase}
              </p>
              <p
                style={{ fontSize: `${fontSize}px`, lineHeight: 1.45 }}
                className="font-semibold tracking-tight text-white"
              >
                {scene.spokenAudio}
              </p>
              <p className="text-xs text-white/45">
                On-Screen: {scene.onScreenText}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
