import type { ReactNode } from 'react';
import { cn } from '@/utils/cn';

type BadgeTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: 'bg-[var(--surface-secondary)] text-[var(--text-secondary)] border-[var(--border-color)]',
  accent: 'bg-[var(--accent-soft)] text-[var(--accent-color)] border-transparent',
  success: 'bg-[var(--success-soft)] text-[var(--success-color)] border-transparent',
  warning: 'bg-[var(--warning-soft)] text-[var(--warning-color)] border-transparent',
  danger: 'bg-[var(--danger-soft)] text-[var(--danger-color)] border-transparent',
};

export function Badge({
  tone = 'neutral',
  className,
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium leading-tight',
        TONE_CLASSES[tone],
        className
      )}
    >
      {children}
    </span>
  );
}
