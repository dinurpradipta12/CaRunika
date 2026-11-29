import { useEffect, useRef, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { ChevronDown, Copy, RefreshCw, Settings, ShieldCheck } from 'lucide-react';
import { BrandLogo } from '@/components/common/BrandLogo';
import { isAdminAuthenticated } from '@/services/admin/adminService';
import { applyAppUpdate, subscribeToAppUpdates } from '@/services/app/updateChecker';
import {
  buildInteractivePromptText,
  type PromptOutputFormat,
} from '@/services/ai/prompts/promptBuilder';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { useToastStore } from '@/stores/useToastStore';
import { cn } from '@/utils/cn';
import { getTimeGreeting } from '@/utils/time';

const PROMPT_OPTIONS: Array<{ fmt: PromptOutputFormat; label: string; hint: string }> = [
  { fmt: 'csv', label: 'Prompt CSV (1 Deck)', hint: 'Output Hook / Subheadline / Body siap paste ke CSV' },
  { fmt: 'batch-csv', label: 'Prompt Batch CSV', hint: 'Banyak carousel sekaligus dengan format 6 kolom bersih' },
  { fmt: 'txt', label: 'Prompt TXT Script', hint: 'Script polos Slide 1 (Hook) & Slide 2+ (Headline/Body)' },
  { fmt: 'json', label: 'Prompt JSON', hint: 'Untuk struktur canonical JSON' },
];

export function TopBar({
  settingsOpen,
  onOpenSettings,
}: {
  settingsOpen: boolean;
  onOpenSettings: () => void;
}) {
  const displayName = useSettingsStore((s) => s.settings.displayName);
  const pushToast = useToastStore((s) => s.pushToast);

  const [menuOpen, setMenuOpen] = useState(false);
  const [isAdmin, setIsAdmin] = useState(() => isAdminAuthenticated());
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [updatingApp, setUpdatingApp] = useState(false);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return subscribeToAppUpdates(() => {
      setUpdateAvailable(true);
    }, 15_000);
  }, []);

  useEffect(() => {
    const syncAdmin = () => setIsAdmin(isAdminAuthenticated());
    window.addEventListener('carousel:admin-updated', syncAdmin);
    return () => window.removeEventListener('carousel:admin-updated', syncAdmin);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const handleCopyPrompt = async (fmt: PromptOutputFormat) => {
    const prompt = buildInteractivePromptText(fmt, 'id');
    await navigator.clipboard?.writeText(prompt);
    setMenuOpen(false);
    pushToast({
      title: `Prompt AI (${fmt.toUpperCase()}) disalin`,
      description: 'Tempel ke ChatGPT, Gemini, Claude, atau Grok — AI akan menanyakan brief lebih dulu.',
      variant: 'success',
    });
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    cn(
      'relative rounded-full px-3.5 py-1.5 text-xs transition-colors cs-focus whitespace-nowrap',
      isActive
        ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)] font-semibold shadow-xs'
        : 'text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)] font-medium'
    );

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border-color)] bg-[var(--surface-primary)]/90 backdrop-blur-md">
      <div className="flex w-full flex-wrap items-center justify-between gap-3 px-2 py-2 sm:px-3">
        {/* Left: Monogram + Brand + Greeting */}
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to="/"
            className="flex items-center gap-2.5 rounded-xl cs-focus min-w-0"
          >
            <BrandLogo className="h-8 w-8 shrink-0" />
            <span className="truncate text-sm font-semibold tracking-tight text-[var(--text-primary)]">
              Cozel{' '}
              <span className="hidden sm:inline font-normal text-[var(--text-muted)]">
                - Content System Management
              </span>
            </span>
          </Link>

          <span className="hidden md:inline-block h-4 w-px bg-[var(--border-color)]" />
          <span className="hidden md:inline-block truncate text-xs text-[var(--text-muted)]">
            {getTimeGreeting()}, <strong className="font-medium text-[var(--text-primary)]">{displayName || 'Creator'}</strong>
          </span>
        </div>

        {/* Center: Primary 3-Tab Pill Navigation */}
        <nav
          aria-label="Primary"
          className="order-3 flex w-full items-center justify-center sm:order-none sm:w-auto"
        >
          <div className="inline-flex items-center gap-1 rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)] p-1">
            <NavLink to="/" end className={navLinkClass}>
              Create
            </NavLink>
            <NavLink to="/decks" className={navLinkClass}>
              Decks
            </NavLink>
            <NavLink to="/ideation" className={navLinkClass}>
              Ideation
            </NavLink>
            <NavLink to="/analytics" className={navLinkClass}>
              Analytics
            </NavLink>
            <NavLink to="/style" className={navLinkClass}>
              Templates &amp; Fonts
            </NavLink>
          </div>
        </nav>

        {/* Right: Realtime App Update Trigger + Quick Copy Prompt + Settings Drawer Trigger */}
        <div className="flex items-center gap-2">
          {updateAvailable ? (
            <button
              type="button"
              disabled={updatingApp}
              aria-label="Perbarui aplikasi ke versi terbaru"
              title="Versi baru Cozel sudah live — klik untuk memuat ulang ke versi terbaru"
              onClick={() => {
                setUpdatingApp(true);
                void applyAppUpdate();
              }}
              className="cs-panel-stack-in inline-flex min-h-8 items-center gap-1.5 rounded-full border border-[var(--editorial-highlight)]/55 bg-[var(--accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--editorial-highlight)] transition-opacity hover:opacity-90 disabled:opacity-60 cs-focus cursor-pointer"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', updatingApp && 'animate-spin')} />
              <span>{updatingApp ? 'Memperbarui...' : 'Update Tersedia'}</span>
            </button>
          ) : null}

          <div ref={menuWrapRef} className="relative flex items-center">
            <div className="inline-flex items-center rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)] p-0.5">
              <button
                type="button"
                onClick={() => void handleCopyPrompt('csv')}
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] cs-focus cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5 text-[var(--editorial-highlight)]" />
                <span>Copy Prompt</span>
              </button>
              <button
                type="button"
                aria-label="Prompt format options"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((v) => !v)}
                className="inline-flex items-center justify-center rounded-full px-2 py-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)] cs-focus cursor-pointer"
              >
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
            </div>

            {menuOpen ? (
              <div className="absolute right-0 top-full z-40 mt-2 w-64 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-1.5 shadow-lg">
                {PROMPT_OPTIONS.map((opt) => (
                  <button
                    key={opt.fmt}
                    type="button"
                    onClick={() => void handleCopyPrompt(opt.fmt)}
                    className="flex w-full flex-col rounded-xl px-3 py-2 text-left transition-colors hover:bg-[var(--surface-secondary)] cs-focus cursor-pointer"
                  >
                    <span className="text-xs font-semibold text-[var(--text-primary)]">{opt.label}</span>
                    <span className="text-[11px] text-[var(--text-muted)]">{opt.hint}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          {isAdmin ? (
            <button
              type="button"
              onClick={() =>
                window.dispatchEvent(new CustomEvent('carousel:open-settings', { detail: { tab: 'admin' } }))
              }
              className="inline-flex min-h-8 items-center gap-1 rounded-full border border-[var(--editorial-highlight)]/40 bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--editorial-highlight)] hover:opacity-90 cs-focus cursor-pointer"
              title="Buka Dashboard Admin"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Admin</span>
            </button>
          ) : null}

          <button
            type="button"
            aria-label="Workspace Settings"
            aria-expanded={settingsOpen}
            onClick={onOpenSettings}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cs-focus cursor-pointer"
          >
            <Settings className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Settings</span>
          </button>
        </div>
      </div>
    </header>
  );
}
