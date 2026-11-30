import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, KeyRound } from 'lucide-react';
import { BrandLogo } from '@/components/common/BrandLogo';
import { Button } from '@/components/common/Button';
import {
  checkVisitorAllowedAsync,
  clearEarlyAccessGrant,
  isAdminAuthenticated,
  isCurrentVisitorAllowed,
  loadEarlyAccessConfig,
  syncEarlyAccessFromCloud,
  validateAndConsumeEarlyAccessCodeAsync,
  type EarlyAccessConfig,
} from '@/services/admin/adminService';

const AdminLoginModal = lazy(() =>
  import('@/components/modals/AdminLoginModal').then((m) => ({ default: m.AdminLoginModal }))
);

/**
 * Early Access Gate: stays transparent unless Admin enables `gateEnabled`,
 * validates `?ea=CODE` via server RPC (when Supabase is configured), and allows
 * privileged unlock silently via "." without exposing DOM hints.
 */
export function EarlyAccessGate() {
  const [config, setConfig] = useState<EarlyAccessConfig>(() => loadEarlyAccessConfig());
  const [allowed, setAllowed] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && !isAdminAuthenticated()) {
      const params = new URLSearchParams(window.location.search);
      if (params.has('ea')) return false;
    }
    return isCurrentVisitorAllowed();
  });
  const [codeInput, setCodeInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blockedInviteError, setBlockedInviteError] = useState<string | null>(null);
  const [loginOpen, setLoginOpen] = useState(false);

  useEffect(() => {
    let active = true;

    const refreshAccess = async (latest = loadEarlyAccessConfig()) => {
      if (!active) return;
      setConfig(latest);
      const ok = await checkVisitorAllowedAsync(latest);
      if (!active) return;
      setAllowed(ok);
    };

    const bootstrapInviteCode = async () => {
      if (typeof window === 'undefined') return;
      const params = new URLSearchParams(window.location.search);
      const eaCode = params.get('ea');
      if (eaCode) {
        params.delete('ea');
        const nextQuery = params.toString();
        const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);

        if (isAdminAuthenticated()) {
          setError(null);
          setBlockedInviteError(null);
          await refreshAccess();
          return;
        }

        const res = await validateAndConsumeEarlyAccessCodeAsync(eaCode);
        if (!active) return;
        if (!res.ok) {
          clearEarlyAccessGrant();
          const reason = res.reason || 'Link Early Access ini telah ditutup atau tidak valid.';
          setError(reason);
          setBlockedInviteError(reason);
          setAllowed(false);
          return;
        }
        setError(null);
        setBlockedInviteError(null);
        await refreshAccess();
      }
    };

    void syncEarlyAccessFromCloud().then(async (remote) => {
      if (!active) return;
      setConfig(remote);
      const params = new URLSearchParams(window.location.search);
      if (params.get('ea')) {
        await bootstrapInviteCode();
      } else {
        await refreshAccess(remote);
      }
    });

    const onEventRefresh = () => {
      if (isAdminAuthenticated()) {
        setBlockedInviteError(null);
      }
      void refreshAccess();
    };

    window.addEventListener('carousel:admin-updated', onEventRefresh);
    window.addEventListener('carousel:early-access-updated', onEventRefresh);
    return () => {
      active = false;
      window.removeEventListener('carousel:admin-updated', onEventRefresh);
      window.removeEventListener('carousel:early-access-updated', onEventRefresh);
    };
  }, []);

  if (allowed && !blockedInviteError) return null;

  const handleSubmitCode = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      const res = await validateAndConsumeEarlyAccessCodeAsync(codeInput);
      if (!res.ok) {
        setError(res.reason || 'Kode akses tidak valid.');
        return;
      }
      setError(null);
      setBlockedInviteError(null);
      setCodeInput('');
      const latest = loadEarlyAccessConfig();
      setConfig(latest);
      setAllowed(await checkVisitorAllowedAsync(latest));
    } finally {
      setSubmitting(false);
    }
  };

  const displayHeadline = blockedInviteError ? 'Link Early Access Ditutup' : config.headline;
  const displayMessage = blockedInviteError || config.message;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Early Access Verification"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--app-background)]/95 px-4 backdrop-blur-md"
    >
      <div className="w-full max-w-md space-y-5 rounded-3xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-6 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-1.5">
            <BrandLogo className="h-full w-full" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--editorial-highlight)]">
              Cozel — Pre-Release
            </p>
            <h1 className="text-base font-bold text-[var(--text-primary)]">{displayHeadline}</h1>
          </div>
        </div>

        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{displayMessage}</p>

        <form onSubmit={handleSubmitCode} className="space-y-3">
          <label className="block space-y-1 text-xs">
            <span className="font-medium text-[var(--text-secondary)]">Kode Undangan Early Access</span>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                autoFocus
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                placeholder="COZEL-XXXXXX"
                className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] py-2.5 pl-9 pr-3 font-mono text-xs uppercase text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
              />
            </div>
          </label>

          {error ? (
            <p role="alert" className="text-xs font-medium text-[var(--danger-color)]">
              {error}
            </p>
          ) : null}

          <Button type="submit" size="md" className="w-full" disabled={!codeInput.trim() || submitting}>
            <span>{submitting ? 'Memverifikasi...' : 'Buka Akses'}</span>
            <ArrowRight className="h-4 w-4" />
          </Button>
        </form>

        <p className="text-center text-[11px] text-[var(--text-muted)]">
          Belum punya link undangan? Hubungi pemilik workspace
          <span
            role="presentation"
            onClick={() => setLoginOpen(true)}
            className="inline cursor-default select-none"
          >
            .
          </span>
        </p>
      </div>

      {loginOpen ? (
        <Suspense fallback={null}>
          <AdminLoginModal
            open={loginOpen}
            onClose={() => setLoginOpen(false)}
            onSuccess={async () => {
              setError(null);
              setBlockedInviteError(null);
              const latest = loadEarlyAccessConfig();
              setConfig(latest);
              setAllowed(await checkVisitorAllowedAsync(latest));
              window.dispatchEvent(
                new CustomEvent('carousel:open-settings', { detail: { tab: 'admin' } })
              );
            }}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
