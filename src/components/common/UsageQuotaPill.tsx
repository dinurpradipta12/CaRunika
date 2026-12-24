import { useEffect, useState } from 'react';
import { Clock, Crown, Gauge, Sparkles } from 'lucide-react';
import {
  fetchMyUsageStatus,
  formatResetCountdown,
  subscribeUsageUpdates,
} from '@/services/ai/managedAiProxyClient';
import { useMonetizationStore } from '@/stores/useMonetizationStore';
import type { UserUsageStatus } from '@/types/managedAi';
import { cn } from '@/utils/cn';

/**
 * Displays ONLY percentage usage bar, plan tier, carousel count (for Free),
 * and 5-hour reset countdown. NEVER displays raw credit counts or AI model names.
 */
export function UsageQuotaPill({
  usage: externalUsage,
  variant = 'pill',
  className,
}: {
  usage?: UserUsageStatus | null;
  variant?: 'pill' | 'icon';
  className?: string;
}) {
  const [internalUsage, setInternalUsage] = useState<UserUsageStatus | null>(externalUsage ?? null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (externalUsage) {
      setInternalUsage(externalUsage);
    }
  }, [externalUsage]);

  useEffect(() => {
    let alive = true;
    void fetchMyUsageStatus().then((status) => {
      if (alive) setInternalUsage(status);
    });
    const unsub = subscribeUsageUpdates((next) => setInternalUsage(next));
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => {
      alive = false;
      unsub();
      window.clearInterval(timer);
    };
  }, []);

  const usage = externalUsage ?? internalUsage;
  if (!usage) return null;

  const isPremium = usage.plan === 'premium';
  const pct = Math.min(100, Math.max(0, Math.round(usage.usagePct)));
  const resetLabel = formatResetCountdown(usage.resetAt, nowMs);
  const isCritical = pct > 80;
  const isWarning = pct > 50 && pct <= 80;
  const iconColor = isCritical
    ? 'text-red-600 dark:text-red-400'
    : isWarning
      ? 'text-amber-500 dark:text-amber-400'
      : 'text-[var(--editorial-highlight)]';
  const barColor = isCritical
    ? 'bg-red-500'
    : isWarning
      ? 'bg-amber-500'
      : 'bg-[var(--editorial-highlight)]';
  const ringStroke = isCritical
    ? 'var(--danger-color)'
    : isWarning
      ? 'var(--warning-color)'
      : 'var(--editorial-highlight)';
  const radius = 15.5;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - pct / 100);

  if (variant === 'icon') {
    return (
      <div className={cn('group relative inline-flex items-center', className)}>
        <button
          type="button"
          aria-label={`Info pemakaian ${pct}% & waktu reset`}
          className="relative inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface-primary)] text-[var(--text-primary)] transition hover:bg-[var(--surface-elevated)] cs-focus cursor-pointer"
        >
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
            viewBox="0 0 36 36"
          >
            <circle
              cx="18"
              cy="18"
              r={radius}
              stroke="var(--border-color)"
              strokeWidth="2.5"
              fill="none"
            />
            <circle
              cx="18"
              cy="18"
              r={radius}
              stroke={ringStroke}
              strokeWidth="2.5"
              strokeLinecap="round"
              fill="none"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              className="transition-all duration-300"
            />
          </svg>
          <Gauge className={cn('relative z-10 h-4 w-4 transition-colors', iconColor)} />
        </button>

        <div
          role="tooltip"
          className="pointer-events-none absolute bottom-full right-0 z-40 mb-2 w-56 translate-y-1 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-3 text-left text-[11px] text-[var(--text-primary)] opacity-0 shadow-xl transition-all duration-150 group-hover:pointer-events-auto group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:translate-y-0 group-focus-within:opacity-100"
        >
          <div className="flex items-center justify-between gap-2">
            {isPremium ? (
              <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
                <Crown className="h-3 w-3" />
                Premium
              </span>
            ) : (
              <span className="font-semibold text-[var(--text-secondary)]">Free</span>
            )}
            <span className={cn('font-bold', iconColor)}>Usage {pct}%</span>
          </div>

          <div
            className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-elevated)]"
            role="progressbar"
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Persentase pemakaian 5 jam"
          >
            <div
              className={cn('h-full rounded-full transition-all duration-300', barColor)}
              style={{ width: `${pct}%` }}
            />
          </div>

          {!isPremium && usage.carouselsLimit !== null ? (
            <p className="mt-1.5 text-[10.5px] text-[var(--text-secondary)]">
              {usage.carouselsUsed}/{usage.carouselsLimit} Carousel terpakai
            </p>
          ) : null}

          <div className="mt-2 flex items-center gap-1 text-[10.5px] text-[var(--text-secondary)]">
            <Clock className="h-3 w-3 shrink-0" />
            <span>
              Reset dalam <strong className="text-[var(--text-primary)]">{resetLabel}</strong>
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'inline-flex flex-wrap items-center gap-2 rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] px-3 py-1 text-[11px] font-medium text-[var(--text-primary)] shadow-2xs',
        className
      )}
    >
      {isPremium ? (
        <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
          <Crown className="h-3 w-3" />
          Premium
        </span>
      ) : (
        <span className="inline-flex items-center gap-1 font-semibold text-[var(--text-secondary)]">
          Free
        </span>
      )}

      <span className="h-3 w-px bg-[var(--border-color)]" aria-hidden="true" />

      <div className="flex items-center gap-1.5">
        <span>Usage {pct}%</span>
        <div
          className="h-1.5 w-14 overflow-hidden rounded-full bg-[var(--surface-elevated)]"
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Persentase pemakaian 5 jam"
        >
          <div
            className={cn('h-full rounded-full transition-all duration-300', barColor)}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {!isPremium && usage.carouselsLimit !== null ? (
        <>
          <span className="h-3 w-px bg-[var(--border-color)]" aria-hidden="true" />
          <span className="text-[var(--text-secondary)]">
            {usage.carouselsUsed}/{usage.carouselsLimit} Carousel
          </span>
        </>
      ) : null}

      <span className="h-3 w-px bg-[var(--border-color)]" aria-hidden="true" />
      <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
        <Clock className="h-3 w-3" />
        Reset {resetLabel}
      </span>
    </div>
  );
}

export function QuotaExceededBanner({
  reason,
  usage,
  onDismiss,
}: {
  reason: string;
  usage: UserUsageStatus;
  onDismiss?: () => void;
}) {
  const openUpgradeModal = useMonetizationStore((s) => s.openUpgradeModal);
  const resetLabel = formatResetCountdown(usage.resetAt);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--warning-color)]/35 bg-[var(--warning-soft)] px-4 py-3 text-xs text-[var(--text-primary)]">
      <div className="space-y-0.5">
        <p className="font-semibold text-[var(--warning-color)]">
          Batas Pemakaian Sementara Tercapai ({usage.usagePct}%)
        </p>
        <p className="text-[var(--text-secondary)]">
          {reason} Reset otomatis dalam <strong>{resetLabel}</strong>.
        </p>
      </div>
      <div className="flex items-center gap-2">
        {usage.plan === 'free' ? (
          <button
            type="button"
            onClick={() => openUpgradeModal()}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-color)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-foreground)] transition-opacity hover:opacity-90 cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Upgrade Premium
          </button>
        ) : null}
        {onDismiss ? (
          <button
            type="button"
            onClick={onDismiss}
            className="rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            Tutup
          </button>
        ) : null}
      </div>
    </div>
  );
}
