import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { BrandLogo } from '@/components/common/BrandLogo';
import {
  fetchPublicLoginModalConfig,
  loadLocalLoginModalConfig,
  LOGIN_MODAL_CONFIG_UPDATED_EVENT,
  type LoginModalShowcaseConfig,
} from '@/services/admin/loginModalConfigService';
import { isSupabaseConfigured } from '@/services/supabase/client';
import {
  generateGoogleNoncePair,
  getGoogleClientId,
  loadGoogleIdentityScript,
} from '@/services/supabase/googleIdentity';
import { useAuthStore } from '@/stores/useAuthStore';
import { cn } from '@/utils/cn';

const AdminLoginModal = lazy(() =>
  import('@/components/modals/AdminLoginModal').then((m) => ({ default: m.AdminLoginModal }))
);

interface GoogleAuthCardProps {
  title?: string;
  reason?: string;
  redirectPath?: string;
  onClose?: () => void;
  onBackToCreate?: () => void;
}

export function GoogleAuthCard({
  title = 'Selamat datang di Cozel',
  reason: _reason,
  redirectPath,
  onClose,
  onBackToCreate,
}: GoogleAuthCardProps) {
  const loginWithGoogle = useAuthStore((s) => s.loginWithGoogle);
  const loginWithGoogleIdToken = useAuthStore((s) => s.loginWithGoogleIdToken);
  const authError = useAuthStore((s) => s.authError);
  const [submitting, setSubmitting] = useState(false);
  const [adminLoginOpen, setAdminLoginOpen] = useState(false);
  const [gisReady, setGisReady] = useState(false);
  const gisContainerRef = useRef<HTMLDivElement | null>(null);

  const [showcase, setShowcase] = useState<LoginModalShowcaseConfig>(() =>
    loadLocalLoginModalConfig()
  );
  const [slideIdx, setSlideIdx] = useState(0);

  useEffect(() => {
    let active = true;
    void fetchPublicLoginModalConfig().then((remote) => {
      if (active) setShowcase(remote);
    });
    const onConfigUpdated = (e: Event) => {
      const detail = (e as CustomEvent<LoginModalShowcaseConfig>).detail;
      if (detail) {
        setShowcase(detail);
        setSlideIdx(0);
      }
    };
    window.addEventListener(LOGIN_MODAL_CONFIG_UPDATED_EVENT, onConfigUpdated);
    return () => {
      active = false;
      window.removeEventListener(LOGIN_MODAL_CONFIG_UPDATED_EVENT, onConfigUpdated);
    };
  }, []);

  const activeSlides =
    showcase.mode === 'slideshow' ? showcase.slides : showcase.slides.slice(0, 1);
  const hasPhotos = activeSlides.length > 0;
  const safeSlideIndex = activeSlides.length > 0 ? slideIdx % activeSlides.length : 0;

  useEffect(() => {
    if (showcase.mode !== 'slideshow' || activeSlides.length <= 1) return;
    const ms = Math.max(2000, (showcase.intervalSeconds || 4) * 1000);
    const id = window.setInterval(() => {
      setSlideIdx((cur) => (cur + 1) % activeSlides.length);
    }, ms);
    return () => window.clearInterval(id);
  }, [showcase.mode, showcase.intervalSeconds, activeSlides.length]);

  useEffect(() => {
    const clientId = getGoogleClientId();
    if (!isSupabaseConfigured() || !clientId) return;

    let mounted = true;
    void (async () => {
      const loaded = await loadGoogleIdentityScript();
      if (!mounted || !loaded) return;
      const gsi = window.google?.accounts?.id;
      const container = gisContainerRef.current;
      if (!gsi || !container) return;

      const { rawNonce, hashedNonce } = await generateGoogleNoncePair();
      if (!mounted) return;

      gsi.initialize({
        client_id: clientId,
        nonce: hashedNonce,
        ux_mode: 'popup',
        callback: (response) => {
          if (response.credential) {
            void loginWithGoogleIdToken(response.credential, rawNonce);
          }
        },
      });

      container.innerHTML = '';
      gsi.renderButton(container, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        shape: 'rectangular',
        text: 'signin_with',
        logo_alignment: 'center',
        width: 288,
        locale: 'id',
      });
      setGisReady(true);
    })();

    return () => {
      mounted = false;
    };
  }, [loginWithGoogleIdToken]);

  const handleLogin = async () => {
    setSubmitting(true);
    try {
      await loginWithGoogle(redirectPath);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div
        className="relative grid w-full max-w-4xl grid-cols-1 overflow-hidden rounded-[28px] border border-[var(--border-color)] bg-[var(--surface-primary)] p-2.5 shadow-2xl sm:p-3 md:grid-cols-12"
        role="region"
        aria-label={title}
      >
        {/* Left Column: Admin-Configurable Showcase Photo / Slideshow */}
        <div
          className={cn(
            'relative flex min-h-[250px] flex-col justify-between overflow-hidden rounded-[20px] p-6 md:col-span-6 md:min-h-[540px]',
            hasPhotos
              ? 'bg-neutral-900 text-white'
              : 'bg-gradient-to-br from-[#F4F7FB] via-[#E8EFFA] to-[#DCE7F9] text-slate-900'
          )}
        >
          {/* Background media layers */}
          {hasPhotos ? (
            <>
              {activeSlides.map((slide, idx) => (
                <img
                  key={slide.id}
                  src={slide.imageUrl}
                  alt={slide.caption || showcase.headline}
                  className={cn(
                    'absolute inset-0 h-full w-full object-cover transition-opacity duration-700',
                    idx === safeSlideIndex ? 'opacity-100' : 'pointer-events-none opacity-0'
                  )}
                />
              ))}
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-black/35"
              />
            </>
          ) : (
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
              <div className="absolute -right-12 -top-12 h-72 w-72 rounded-full bg-white/75 blur-xl" />
              <div className="absolute right-6 top-1/3 h-40 w-40 rounded-full bg-gradient-to-br from-emerald-500/45 to-teal-700/60 blur-md" />
              <div className="absolute -bottom-16 -left-10 h-64 w-64 rounded-full bg-white/60 blur-2xl" />
            </div>
          )}

          {/* Top Left Brand Pill — stealth click opens Admin Login */}
          <div className="relative z-10 flex items-center justify-between gap-2">
            <div
              onClick={() => setAdminLoginOpen(true)}
              className="flex items-center gap-2 select-none"
            >
              <BrandLogo className="h-7 w-7" />
              <span
                className={cn(
                  'text-sm font-semibold tracking-tight',
                  hasPhotos ? 'text-white' : 'text-slate-900'
                )}
              >
                Cozel
              </span>
            </div>

            {showcase.mode === 'slideshow' && activeSlides.length > 1 ? (
              <div className="flex items-center gap-1.5" aria-label="Slide showcase">
                {activeSlides.map((slide, idx) => (
                  <button
                    key={slide.id}
                    type="button"
                    aria-label={`Slide ${idx + 1}`}
                    onClick={() => setSlideIdx(idx)}
                    className={cn(
                      'h-1.5 rounded-full transition-all cursor-pointer',
                      idx === safeSlideIndex
                        ? 'w-5 bg-white'
                        : 'w-1.5 bg-white/50 hover:bg-white/80'
                    )}
                  />
                ))}
              </div>
            ) : null}
          </div>

          {/* Bottom Showcase Typography + Glass Pill */}
          <div className="relative z-10 mt-10 space-y-4">
            <div className="space-y-2">
              <h3
                className={cn(
                  'text-lg font-semibold leading-snug tracking-tight sm:text-xl',
                  hasPhotos ? 'text-white drop-shadow-xs' : 'text-slate-900'
                )}
              >
                {showcase.headline}
              </h3>
              <p
                className={cn(
                  'text-xs leading-relaxed sm:text-[13px]',
                  hasPhotos ? 'text-white/85' : 'text-slate-600'
                )}
              >
                {activeSlides[safeSlideIndex]?.caption?.trim() || showcase.subtitle}
              </p>
            </div>

            <div
              className={cn(
                'flex items-center gap-3 rounded-2xl border px-3.5 py-2.5 backdrop-blur-md',
                hasPhotos
                  ? 'border-white/25 bg-black/30 text-white'
                  : 'border-white/80 bg-white/55 text-slate-900 shadow-xs'
              )}
            >
              <div className="flex -space-x-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full border border-white/70 bg-emerald-700 text-[10px] font-bold text-white">
                  IG
                </span>
                <span className="flex h-7 w-7 items-center justify-center rounded-full border border-white/70 bg-slate-800 text-[10px] font-bold text-white">
                  TH
                </span>
                <span className="flex h-7 w-7 items-center justify-center rounded-full border border-white/70 bg-sky-700 text-[10px] font-bold text-white">
                  IN
                </span>
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold">{showcase.badgeTitle}</p>
                <p
                  className={cn(
                    'truncate text-[11px]',
                    hasPhotos ? 'text-white/75' : 'text-slate-600'
                  )}
                >
                  {showcase.badgeSubtitle}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Minimalist Login Form + Large Cozel Logo (Hidden Admin Trigger) */}
        <div className="relative flex flex-col items-center justify-center px-5 py-8 text-center sm:px-10 md:col-span-6 md:px-12">
          {onClose ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup modal login"
              className="absolute right-3 top-3 rounded-xl p-2 text-[var(--text-muted)] transition hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}

          <div className="w-full max-w-xs space-y-5">
            {/* Large Cozel Logo (pure transparent PNG) */}
            <div className="flex justify-center">
              <BrandLogo className="h-16 w-16 sm:h-[76px] sm:w-[76px]" />
            </div>

            <div className="space-y-1.5">
              <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">{title}</h2>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                Masuk dengan akun Google untuk menyimpan deck, brand, dan sinkron lintas browser.
              </p>
            </div>

            {authError ? (
              <div
                role="alert"
                className="rounded-xl border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 text-left text-xs text-red-600 dark:text-red-300"
              >
                {authError}
              </div>
            ) : null}

            <div className="space-y-2.5 pt-1">
              <div
                ref={gisContainerRef}
                className={cn('flex min-h-[42px] w-full justify-center', !gisReady && 'hidden')}
              />

              {!gisReady ? (
                <button
                  type="button"
                  onClick={() => void handleLogin()}
                  disabled={submitting}
                  className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] px-4 py-3 text-sm font-semibold text-[var(--text-primary)] shadow-xs transition hover:bg-[var(--surface-elevated)] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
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
              ) : null}

              {onBackToCreate ? (
                <button
                  type="button"
                  onClick={onBackToCreate}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-color)] px-4 py-2.5 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Coba dulu di Create (Mode Tamu)</span>
                </button>
              ) : null}
            </div>

            <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
              Workspace dan Brand Voice Anda tersimpan privat &amp; terisolasi per akun Google.
            </p>
            <p className="text-[11px] text-[var(--text-muted)]">
              <a href="/privacy" className="underline hover:text-[var(--text-primary)]">
                Privacy Policy
              </a>
              <span className="mx-1.5">&middot;</span>
              <a href="/terms" className="underline hover:text-[var(--text-primary)]">
                Terms of Service
              </a>
            </p>
          </div>
        </div>
      </div>

      {adminLoginOpen ? (
        <Suspense fallback={null}>
          <AdminLoginModal
            open={adminLoginOpen}
            onClose={() => setAdminLoginOpen(false)}
            onSuccess={() => {
              setAdminLoginOpen(false);
              onClose?.();
              window.dispatchEvent(
                new CustomEvent('carousel:open-settings', { detail: { tab: 'admin' } })
              );
            }}
          />
        </Suspense>
      ) : null}
    </>
  );
}
