import { useState } from 'react';
import { Cloud, FolderLock, Layers, Sparkles, X } from 'lucide-react';
import { BrandLogo } from '@/components/common/BrandLogo';
import { useAuthStore } from '@/stores/useAuthStore';

interface GoogleAuthCardProps {
  title?: string;
  reason?: string;
  redirectPath?: string;
  onClose?: () => void;
  onBackToCreate?: () => void;
}

export function GoogleAuthCard({
  title = 'Masuk ke Akun Cozel Anda',
  reason,
  redirectPath,
  onClose,
  onBackToCreate,
}: GoogleAuthCardProps) {
  const loginWithGoogle = useAuthStore((s) => s.loginWithGoogle);
  const authError = useAuthStore((s) => s.authError);
  const [submitting, setSubmitting] = useState(false);

  const handleLogin = async () => {
    setSubmitting(true);
    try {
      await loginWithGoogle(redirectPath);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="relative w-full max-w-md rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-6 shadow-xl sm:p-7"
      role="region"
      aria-label={title}
    >
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup modal login"
          className="absolute right-4 top-4 rounded-lg p-1.5 text-[var(--text-muted)] transition hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      )}

      <div className="mb-4 flex items-center gap-3">
        <BrandLogo className="h-9 w-9" />
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">
            CozeL Cloud Account
          </p>
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">{title}</h2>
        </div>
      </div>

      {reason && (
        <div className="mb-4 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-[var(--text-primary)]">
          {reason}
        </div>
      )}

      <p className="mb-4 text-sm leading-relaxed text-[var(--text-secondary)]">
        Di <strong>Mode Tamu</strong>, Anda bebas mencoba AI di halaman Create tanpa batas, namun
        hasilnya tidak disimpan. Masuk dengan Google agar seluruh deck, brand, pipeline, ide, dan
        riwayat chat tersimpan aman di browser mana pun.
      </p>

      <ul className="mb-5 space-y-2.5 text-xs text-[var(--text-secondary)]">
        <li className="flex items-start gap-2.5">
          <Cloud className="mt-0.5 h-4 w-4 shrink-0 text-[var(--editorial-highlight)]" />
          <span>Sinkronisasi otomatis antar laptop, tablet, dan browser berbeda.</span>
        </li>
        <li className="flex items-start gap-2.5">
          <Layers className="mt-0.5 h-4 w-4 shrink-0 text-[var(--editorial-highlight)]" />
          <span>Akses penuh Decks, Content Pipeline, Reels Studio, Ideation, Analytics &amp; Brands.</span>
        </li>
        <li className="flex items-start gap-2.5">
          <FolderLock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--editorial-highlight)]" />
          <span>Setiap akun dan Brand Workspace terisolasi penuh — data tidak bercampur.</span>
        </li>
      </ul>

      {authError && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-300"
        >
          {authError}
        </div>
      )}

      <button
        type="button"
        onClick={() => void handleLogin()}
        disabled={submitting}
        className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-[var(--accent-color)] px-4 py-3 text-sm font-semibold text-[var(--accent-foreground)] shadow-sm transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
      >
        <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
          />
          <path
            fill="#FBBC05"
            d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
          />
          <path
            fill="#EA4335"
            d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
          />
        </svg>
        <span>{submitting ? 'Mengarahkan ke Google...' : 'Masuk dengan Google'}</span>
      </button>

      {onBackToCreate && (
        <button
          type="button"
          onClick={onBackToCreate}
          className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-color)] px-4 py-2.5 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Coba dulu di Create (Mode Tamu)</span>
        </button>
      )}
    </div>
  );
}
