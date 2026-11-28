import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { BrandLogo } from '@/components/common/BrandLogo';
import { Button } from '@/components/common/Button';
import { useSettingsStore } from '@/stores/useSettingsStore';

let supportsDisplayTransition: boolean | undefined;

function canTransitionDisplay(): boolean {
  if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
  if (typeof window === 'undefined' || !window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
    return false;
  }
  const probe = document.createElement('div');
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = 'none';
  supportsDisplayTransition = getComputedStyle(probe).display === 'block';
  probe.remove();
  return supportsDisplayTransition;
}

function supportsTopLayerExit(): boolean {
  return typeof window !== 'undefined' && Boolean(window.CSS?.supports?.('overlay', 'auto')) && canTransitionDisplay();
}

async function closeTopLayerWithSlideUp(dialog: HTMLDialogElement): Promise<void> {
  if (!supportsTopLayerExit() && typeof dialog.getAnimations === 'function') {
    dialog.setAttribute('data-closing', '');
    const animations = dialog.getAnimations({ subtree: true });
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise<void>((r) => setTimeout(r, 400)),
      ]);
    }
    dialog.removeAttribute('data-closing');
  }

  try {
    if (dialog.open || dialog.hasAttribute('open')) {
      dialog.close();
    }
  } catch {
    dialog.removeAttribute('open');
  }
  dialog.returnValue = '';
}

export function WelcomeModal() {
  const settings = useSettingsStore((s) => s.settings);
  const hydrated = useSettingsStore((s) => s.hydrated);
  const completeOnboarding = useSettingsStore((s) => s.completeOnboarding);

  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const descId = useId();

  const [name, setName] = useState(settings.displayName || '');
  const [dontShowAgain, setDontShowAgain] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const shouldOpen =
    hydrated && (!settings.onboardingCompleted || !settings.hideWelcomeModal) && !settings.displayName;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (shouldOpen) {
      if (!dialog.open && !dialog.hasAttribute('open')) {
        try {
          dialog.showModal();
        } catch {
          dialog.setAttribute('open', '');
        }
      }
    } else if (!submitting && (dialog.open || dialog.hasAttribute('open'))) {
      try {
        dialog.close();
      } catch {
        dialog.removeAttribute('open');
      }
    }
  }, [shouldOpen, submitting]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleCancel = (e: Event) => {
      e.preventDefault();
    };
    const handleClose = () => {
      dialog.returnValue = '';
    };
    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('close', handleClose);
    };
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);

    const dialog = dialogRef.current;
    if (dialog) {
      await closeTopLayerWithSlideUp(dialog);
    }
    await completeOnboarding(name.trim() || 'Creator', dontShowAgain);
    setSubmitting(false);
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descId}
      {...({ closedby: 'none' } as Record<string, string>)}
      className="cs-welcome-dialog"
    >
      <div className="flex items-start gap-2.5 border-b border-[var(--border-color)] px-4 py-3">
        <BrandLogo className="mt-0.5 h-7 w-7 shrink-0" />
        <div className="min-w-0">
          <h1 id={titleId} className="text-sm font-semibold text-[var(--text-primary)] leading-tight">
            Welcome to Cozel - Content System Management
          </h1>
          <p id={descId} className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Let's create something meaningful today.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3 px-4 py-3.5">
        <div>
          <label
            htmlFor="welcome-display-name"
            className="block text-xs font-medium text-[var(--text-primary)]"
          >
            What should we call you?
          </label>
          <input
            id="welcome-display-name"
            type="text"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Enter your name..."
            className="mt-1.5 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] cs-focus"
          />
        </div>

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={dontShowAgain}
              onChange={(e) => setDontShowAgain(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-[var(--border-color)]"
            />
            <span>Don&apos;t show again</span>
          </label>

          <Button type="submit" size="sm" disabled={submitting}>
            Get Started
          </Button>
        </div>
      </form>
    </dialog>
  );
}
