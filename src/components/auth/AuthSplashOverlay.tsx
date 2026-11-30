import { BrandLogo } from '@/components/common/BrandLogo';
import { useAuthStore } from '@/stores/useAuthStore';

export function AuthSplashOverlay() {
  const splashPhase = useAuthStore((s) => s.splashPhase);

  if (splashPhase === 'idle') return null;

  const subMessage =
    splashPhase === 'redirecting'
      ? 'Mengarahkan ke akun Google kamu...'
      : 'Menyinkronkan workspace & brand kamu...';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Menyiapkan pengalaman ngonten terbaik kamu"
      className="fixed inset-0 z-[70] flex flex-col items-center justify-center bg-[var(--app-background)]/95 px-6 backdrop-blur-lg"
    >
      <div className="relative flex flex-col items-center text-center">
        {/* Breathing halo glow around pure spinning Cozel PNG */}
        <div className="relative mb-7 flex h-28 w-28 items-center justify-center sm:h-32 sm:w-32">
          <span
            aria-hidden="true"
            className="absolute h-28 w-28 animate-ping rounded-full bg-[var(--accent-color)]/15 [animation-duration:2.2s]"
          />
          <BrandLogo className="cs-thinking-pulse relative h-20 w-20 sm:h-24 sm:w-24" />
        </div>

        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--editorial-highlight)]">
          Cozel Content System
        </p>
        <h2 className="mt-2 max-w-md text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
          Menyiapkan pengalaman ngonten terbaik kamu
        </h2>
        <p className="mt-2 text-xs text-[var(--text-secondary)]">{subMessage}</p>

        {/* Animated progress track */}
        <div className="mt-6 h-1.5 w-52 overflow-hidden rounded-full bg-[var(--surface-secondary)]">
          <div className="h-full w-1/2 animate-pulse rounded-full bg-[var(--accent-color)]" />
        </div>
      </div>
    </div>
  );
}
