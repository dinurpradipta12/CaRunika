import { AlertCircle, CheckCircle2, Info, X, AlertTriangle } from 'lucide-react';
import { useToastStore, type ToastVariant } from '@/stores/useToastStore';
import { cn } from '@/utils/cn';

const ICON_MAP: Record<ToastVariant, typeof Info> = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  error: AlertCircle,
};

const BORDER_MAP: Record<ToastVariant, string> = {
  info: 'border-[var(--border-color)]',
  success: 'border-[var(--success-color)]/40',
  warning: 'border-[var(--warning-color)]/40',
  error: 'border-[var(--danger-color)]/40',
};

const TEXT_MAP: Record<ToastVariant, string> = {
  info: 'text-[var(--accent-color)]',
  success: 'text-[var(--success-color)]',
  warning: 'text-[var(--warning-color)]',
  error: 'text-[var(--danger-color)]',
};

export function ToastContainer() {
  const toasts = useToastStore((s) => s.toasts);
  const dismissToast = useToastStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2"
    >
      {toasts.map((toast) => {
        const Icon = ICON_MAP[toast.variant];
        return (
          <div
            key={toast.id}
            className={cn(
              'pointer-events-auto flex items-start gap-3 rounded-xl border bg-[var(--surface-primary)] p-3.5 shadow-lg',
              BORDER_MAP[toast.variant]
            )}
          >
            <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', TEXT_MAP[toast.variant])} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-[var(--text-primary)]">{toast.title}</p>
              {toast.description ? (
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{toast.description}</p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
