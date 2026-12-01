import { Crown, Lock } from 'lucide-react';
import { Button } from '@/components/common/Button';
import {
  PRO_FEATURE_DESCRIPTIONS,
  type ProFeatureKey,
} from '@/services/monetization/monetizationService';
import { useMonetizationStore } from '@/stores/useMonetizationStore';
import { cn } from '@/utils/cn';

export function ProFeatureLockCard({
  feature,
  title,
  description,
  compact = false,
  className,
}: {
  feature: ProFeatureKey;
  title?: string;
  description?: string;
  compact?: boolean;
  className?: string;
}) {
  const openUpgradeModal = useMonetizationStore((s) => s.openUpgradeModal);
  const meta = PRO_FEATURE_DESCRIPTIONS[feature];

  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--surface-primary)] text-center',
        compact ? 'gap-2.5 px-4 py-6' : 'gap-3 px-6 py-12',
        className
      )}
    >
      <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-amber-500/30 bg-amber-500/10 text-amber-700">
        <Lock className="h-5 w-5" />
      </div>
      <div className="max-w-md space-y-1">
        <p className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-800">
          <Crown className="h-3 w-3" />
          Fitur Paket Pro
        </p>
        <h3 className={cn('font-bold text-[var(--text-primary)]', compact ? 'text-xs' : 'text-base')}>
          {title || meta.title}
        </h3>
        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
          {description || meta.summary}
        </p>
      </div>
      <Button size={compact ? 'xs' : 'sm'} onClick={() => openUpgradeModal(feature)}>
        <Crown className="h-3.5 w-3.5" />
        <span>Upgrade ke Pro via QRIS</span>
      </Button>
    </div>
  );
}
