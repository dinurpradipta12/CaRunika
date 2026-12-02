import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/utils/cn';

/**
 * Lightweight, zero-dependency Kurato-style sliding pill track.
 * Measures the active child (`[data-pill-active="true"]`) and glides an indicator
 * behind it using GPU `translate3d` + `--ease-expo-out`.
 */
export function SlidingPillTrack({
  activeKey,
  className,
  pillClassName,
  role,
  'aria-label': ariaLabel,
  children,
}: {
  activeKey: string;
  className?: string;
  pillClassName?: string;
  role?: string;
  'aria-label'?: string;
  children: ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [rect, setRect] = useState<{ left: number; width: number; height: number; top: number } | null>(
    null
  );
  const [ready, setReady] = useState(false);

  const measure = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const activeEl = container.querySelector<HTMLElement>('[data-pill-active="true"]');
    if (!activeEl) {
      setRect(null);
      return;
    }
    setRect({
      left: activeEl.offsetLeft,
      top: activeEl.offsetTop,
      width: activeEl.offsetWidth,
      height: activeEl.offsetHeight,
    });
  }, []);

  useLayoutEffect(() => {
    measure();
    if (!ready) {
      const id = requestAnimationFrame(() => setReady(true));
      return () => cancelAnimationFrame(id);
    }
  }, [activeKey, measure, ready]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(container);
    return () => ro.disconnect();
  }, [measure]);

  return (
    <div
      ref={containerRef}
      role={role}
      aria-label={ariaLabel}
      className={cn('relative', className)}
    >
      {rect ? (
        <span
          aria-hidden="true"
          style={{
            width: `${rect.width}px`,
            height: `${rect.height}px`,
            transform: `translate3d(${rect.left}px, ${rect.top}px, 0)`,
            transition: ready
              ? 'transform 320ms var(--ease-expo-out), width 320ms var(--ease-expo-out)'
              : 'none',
          }}
          className={cn('pointer-events-none absolute left-0 top-0 z-0', pillClassName)}
        />
      ) : null}
      {children}
    </div>
  );
}
