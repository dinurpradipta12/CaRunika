import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { SlidingPillTrack } from '@/components/common/SlidingPillTrack';
import {
  BarChart3,
  Bot,
  Building2,
  Check,
  ChevronDown,
  Clock,
  Cloud,
  Copy,
  Crown,
  Film,
  FolderOpen,
  GitBranch,
  Kanban,
  Layers,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  Monitor,
  Moon,
  Palette,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { BrandLogo } from '@/components/common/BrandLogo';
import { isAdminAuthenticated } from '@/services/admin/adminService';
import { applyAppUpdate, subscribeToAppUpdates } from '@/services/app/updateChecker';
import { computeProSubscriptionBadgeInfo } from '@/services/monetization/monetizationService';
import {
  buildInteractivePromptText,
  type PromptOutputFormat,
} from '@/services/ai/prompts/promptBuilder';
import { isGuestRestricted, useAuthStore } from '@/stores/useAuthStore';
import { useBrandsStore } from '@/stores/useBrandsStore';
import { useMonetizationStore } from '@/stores/useMonetizationStore';
import { useRemoteSyncStore } from '@/stores/useRemoteSyncStore';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { useToastStore } from '@/stores/useToastStore';
import { cn } from '@/utils/cn';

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
  const navigate = useNavigate();
  const location = useLocation();
  const isCreateHubRoute = location.pathname === '/create';
  const themeId = useSettingsStore((s) => s.settings.themeId);
  const setTheme = useSettingsStore((s) => s.setTheme);
  const isDarkTheme = themeId === 'dark';
  const authStatus = useAuthStore((s) => s.status);
  const authUser = useAuthStore((s) => s.user);
  const syncingCloud = useAuthStore((s) => s.syncingCloud);
  const openAuthModal = useAuthStore((s) => s.openAuthModal);
  const syncNow = useAuthStore((s) => s.syncNow);
  const logout = useAuthStore((s) => s.logout);
  const isGuestMode = useAuthStore(isGuestRestricted);

  const brands = useBrandsStore((s) => s.brands);
  const activeBrandId = useBrandsStore((s) => s.activeBrandId);
  const loadBrands = useBrandsStore((s) => s.loadBrands);
  const setActiveBrandId = useBrandsStore((s) => s.setActiveBrandId);
  const isFreeRestricted = useMonetizationStore((s) => s.isFreeRestricted());
  const openUpgradeModal = useMonetizationStore((s) => s.openUpgradeModal);
  const latestSubmissionStatus = useMonetizationStore((s) => s.latestSubmission?.status);
  const subscription = useMonetizationStore((s) => s.subscription);
  const isProActive = useMonetizationStore((s) => s.isProActive);
  const proInfo = computeProSubscriptionBadgeInfo(subscription, isProActive);
  const desktopPeersCount = useRemoteSyncStore((s) => s.desktopPeersCount);
  const pushToast = useToastStore((s) => s.pushToast);

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [fileBoxOpen, setFileBoxOpen] = useState(false);
  const [brandMenuOpen, setBrandMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [isAdmin, setIsAdmin] = useState(() => isAdminAuthenticated());
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [updatingApp, setUpdatingApp] = useState(false);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);
  const fileBoxWrapRef = useRef<HTMLDivElement | null>(null);
  const brandWrapRef = useRef<HTMLDivElement | null>(null);
  const accountWrapRef = useRef<HTMLDivElement | null>(null);

  const activeBrand = brands.find((b) => b.id === activeBrandId) || null;

  useEffect(() => {
    if (!isGuestMode) {
      void loadBrands();
    }
  }, [isGuestMode, loadBrands]);

  useEffect(() => {
    return subscribeToAppUpdates(() => {
      setUpdateAvailable(true);
      window.dispatchEvent(new CustomEvent('cozel:app-update-available'));
    }, 15_000);
  }, []);

  useEffect(() => {
    const syncAdmin = () => setIsAdmin(isAdminAuthenticated());
    const onOpenLeftSidebar = () => setMobileSidebarOpen(true);
    window.addEventListener('carousel:admin-updated', syncAdmin);
    window.addEventListener('cozel:open-mobile-left-sidebar', onOpenLeftSidebar);
    return () => {
      window.removeEventListener('carousel:admin-updated', syncAdmin);
      window.removeEventListener('cozel:open-mobile-left-sidebar', onOpenLeftSidebar);
    };
  }, []);

  useEffect(() => {
    if (!menuOpen && !fileBoxOpen && !brandMenuOpen && !accountMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
      if (fileBoxWrapRef.current && !fileBoxWrapRef.current.contains(e.target as Node)) {
        setFileBoxOpen(false);
      }
      if (brandWrapRef.current && !brandWrapRef.current.contains(e.target as Node)) {
        setBrandMenuOpen(false);
      }
      if (accountWrapRef.current && !accountWrapRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setFileBoxOpen(false);
        setBrandMenuOpen(false);
        setAccountMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen, fileBoxOpen, brandMenuOpen, accountMenuOpen]);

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
      'relative rounded-full px-3 py-1.5 text-xs transition-colors duration-200 cs-focus whitespace-nowrap',
      isActive
        ? 'text-[var(--accent-foreground)] font-semibold'
        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-medium'
    );

  const navItems: Array<{ to: string; label: string; end?: boolean; title?: string; isAdminLink?: boolean }> = [
    { to: '/', label: 'Carousel Studio', end: true, title: 'Carousel Studio (AI + Shadow DOM)' },
    { to: '/autopilot', label: 'Carousel Agent', title: 'Carousel Agent Multi-Agent' },
    { to: '/create', label: 'Cozel Assistant', title: 'Cozel Assistant & Script Hub' },
    { to: '/pipeline', label: 'Pipeline', title: 'Content Pipeline & Approval' },
    { to: '/assets', label: 'Your Asset', title: 'Your Asset Vault Lokal' },
    ...(isAdmin ? [{ to: '/admin', label: 'Admin', isAdminLink: true }] : []),
  ];

  const fileBoxItems = [
    { to: '/decks', label: 'Your Space', icon: Layers },
    { to: '/reels', label: 'Reels', icon: Film },
    { to: '/ideation', label: 'Ideation', icon: GitBranch },
    { to: '/bio-library', label: 'Bio', icon: Sparkles },
    { to: '/analytics', label: 'Analytics', icon: BarChart3 },
    { to: '/presets', label: 'Presets', icon: Palette },
  ];

  const isFileBoxActive = fileBoxItems.some((item) => location.pathname.startsWith(item.to));

  return (
    <>
    <header
      className={cn(
        'sticky top-0 z-30 border-b border-[var(--border-color)] bg-[var(--surface-primary)]/90 backdrop-blur-md',
        isCreateHubRoute && !isGuestMode && 'hidden lg:block'
      )}
    >
      <div className="flex w-full flex-wrap items-center justify-between gap-2 px-2.5 py-2 sm:px-4">
        {/* Left: Mobile Hamburger + Monogram + Brand + Workspace Switcher */}
        <div className="flex items-center gap-2 min-w-0">
          {!isGuestMode ? (
            <button
              type="button"
              aria-label="Buka menu navigasi"
              onClick={() => setMobileSidebarOpen(true)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] lg:hidden cursor-pointer"
            >
              <Menu className="h-4 w-4" />
            </button>
          ) : null}

          <Link
            to="/"
            className="flex items-center gap-2 rounded-xl cs-focus min-w-0"
          >
            <BrandLogo className="h-7 w-7 sm:h-8 sm:w-8 shrink-0" />
            <span className="truncate text-sm font-semibold tracking-tight text-[var(--text-primary)]">
              Cozel
            </span>
          </Link>

          {!isGuestMode ? (
            <>
              <span aria-hidden="true" className="hidden lg:inline text-sm font-light text-[var(--border-color)]">/</span>
              <div ref={brandWrapRef} className="relative hidden lg:flex items-center">
                <button
                  type="button"
                  aria-label="Pilih Brand Workspace"
                  aria-expanded={brandMenuOpen}
                  onClick={() => {
                    setMenuOpen(false);
                    setAccountMenuOpen(false);
                    setBrandMenuOpen((v) => !v);
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] cs-focus cursor-pointer"
                >
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/15"
                    style={{ backgroundColor: activeBrand?.accentColor || 'var(--text-muted)' }}
                  />
                  <span className="max-w-[110px] truncate">
                    {activeBrand ? activeBrand.name : 'Personal'}
                  </span>
                  <ChevronDown className="h-3 w-3 text-[var(--text-muted)]" />
                </button>

                {brandMenuOpen ? (
                  <div className="absolute left-0 top-full z-40 mt-2 w-64 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-1.5 shadow-lg">
                    <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Multi-Brand Switcher
                    </p>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveBrandId(null);
                        setBrandMenuOpen(false);
                        pushToast({
                          title: 'Mode Personal Workspace aktif',
                          description: 'Assistant & ide kembali ke pengaturan personal umum.',
                          variant: 'info',
                        });
                      }}
                      className={cn(
                        'flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition-colors hover:bg-[var(--surface-secondary)] cursor-pointer',
                        !activeBrandId && 'bg-[var(--accent-soft)] font-semibold'
                      )}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[var(--text-primary)]">Personal (Default)</p>
                        <p className="text-[10.5px] text-[var(--text-muted)]">Tanpa kunci brand tertentu</p>
                      </div>
                      {!activeBrandId ? <Check className="h-3.5 w-3.5 shrink-0 text-[var(--editorial-highlight)]" /> : null}
                    </button>

                    <div className="my-1 border-t border-[var(--border-color)]/70" />

                    <div className="max-h-56 space-y-0.5 overflow-y-auto">
                      {brands.map((b) => {
                        const selected = b.id === activeBrandId;
                        return (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => {
                              setActiveBrandId(b.id);
                              setBrandMenuOpen(false);
                              pushToast({
                                title: `Brand aktif: ${b.name}`,
                                description: 'Suara AI, produk, & tema bawaan langsung menyesuaikan brand ini.',
                                variant: 'success',
                              });
                            }}
                            className={cn(
                              'flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition-colors hover:bg-[var(--surface-secondary)] cursor-pointer',
                              selected && 'bg-[var(--accent-soft)] font-semibold'
                            )}
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/15"
                                style={{ backgroundColor: b.accentColor }}
                              />
                              <div className="min-w-0">
                                <p className="truncate text-[var(--text-primary)]">{b.name}</p>
                                <p className="truncate text-[10.5px] text-[var(--text-muted)]">
                                  {b.handle || b.niche || b.targetAudience}
                                </p>
                              </div>
                            </div>
                            {selected ? <Check className="h-3.5 w-3.5 shrink-0 text-[var(--editorial-highlight)]" /> : null}
                          </button>
                        );
                      })}
                    </div>

                    <div className="mt-1 border-t border-[var(--border-color)]/70 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setBrandMenuOpen(false);
                          navigate('/brands');
                        }}
                        className="flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-xs font-semibold text-[var(--editorial-highlight)] hover:bg-[var(--surface-secondary)] cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Building2 className="h-3.5 w-3.5" />
                          <span>Kelola Brand Voice Vault</span>
                        </span>
                        <span>&rarr;</span>
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            </>
          ) : null}
        </div>

        {/* Center: Primary Pill Navigation + File Box Dropdown (desktop only — mobile uses hidden left sidebar) */}
        {!isGuestMode ? (
          <nav
            aria-label="Primary"
            className="hidden lg:flex items-center justify-center gap-1.5"
          >
            <div className="inline-flex items-center gap-0.5 rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)] p-1">
              <SlidingPillTrack
                activeKey={location.pathname}
                className="inline-flex items-center gap-0.5"
                pillClassName="rounded-full bg-[var(--accent-color)] shadow-xs"
              >
                {navItems
                  .filter((item) => !item.isAdminLink)
                  .map((item) => {
                    const active = item.end
                      ? location.pathname === item.to
                      : location.pathname.startsWith(item.to);
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.end}
                        data-pill-active={active ? 'true' : undefined}
                        aria-label={item.title || item.label}
                        title={item.title}
                        className={navLinkClass}
                      >
                        <span className="relative z-10 inline-flex items-center gap-1">
                          <span>{item.label}</span>
                        </span>
                      </NavLink>
                    );
                  })}
              </SlidingPillTrack>

              {/* File Box Dropdown */}
              <div ref={fileBoxWrapRef} className="relative">
                <button
                  type="button"
                  aria-expanded={fileBoxOpen}
                  aria-haspopup="menu"
                  onClick={() => {
                    setMenuOpen(false);
                    setBrandMenuOpen(false);
                    setAccountMenuOpen(false);
                    setFileBoxOpen((v) => !v);
                  }}
                  className={cn(
                    'relative inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs transition-colors duration-200 cs-focus whitespace-nowrap cursor-pointer',
                    isFileBoxActive
                      ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)] font-semibold shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-medium'
                  )}
                >
                  <FolderOpen className="h-3.5 w-3.5 shrink-0" />
                  <span>File Box</span>
                  <ChevronDown
                    className={cn(
                      'h-3 w-3 shrink-0 transition-transform duration-150',
                      fileBoxOpen && 'rotate-180'
                    )}
                  />
                </button>

                {fileBoxOpen ? (
                  <div
                    role="menu"
                    className="absolute right-0 top-full z-40 mt-2 w-48 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-1.5 shadow-xl"
                  >
                    <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                      File Box
                    </p>
                    {fileBoxItems.map((item) => {
                      const Icon = item.icon;
                      const active = location.pathname.startsWith(item.to);
                      return (
                        <NavLink
                          key={item.to}
                          to={item.to}
                          role="menuitem"
                          onClick={() => setFileBoxOpen(false)}
                          className={cn(
                            'flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs transition-colors',
                            active
                              ? 'bg-[var(--accent-soft)] font-semibold text-[var(--text-primary)]'
                              : 'font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]'
                          )}
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0" />
                          <span>{item.label}</span>
                        </NavLink>
                      );
                    })}
                  </div>
                ) : null}
              </div>

              {isAdmin ? (
                <NavLink
                  to="/admin"
                  aria-label="Admin"
                  className={cn(
                    'relative inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs transition-colors duration-200 cs-focus whitespace-nowrap',
                    location.pathname.startsWith('/admin')
                      ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)] font-semibold shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-medium'
                  )}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Admin</span>
                </NavLink>
              ) : null}
            </div>
          </nav>
        ) : null}

        {/* Right: Guest Login-only CTA OR Compact Authenticated Workspace Controls */}
        <div className="flex items-center gap-1.5">
          {isGuestMode ? (
            <button
              type="button"
              onClick={() =>
                openAuthModal(
                  'Masuk dengan Google untuk membuka semua menu Cozel dan menyimpan project Anda antar browser.'
                )
              }
              className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-[var(--accent-color)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-foreground)] shadow-xs transition hover:opacity-90 cs-focus cursor-pointer"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>Masuk / Login</span>
            </button>
          ) : (
            <>
          {isFreeRestricted && !isAdmin ? (
            <button
              type="button"
              onClick={() => openUpgradeModal()}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-3 text-xs font-bold text-amber-800 transition hover:bg-amber-500/25 cs-focus cursor-pointer"
            >
              <Crown className="h-3.5 w-3.5 text-amber-600" />
              <span>
                {latestSubmissionStatus === 'pending' ? 'Menunggu Pro' : 'Upgrade Pro'}
              </span>
            </button>
          ) : null}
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
              className="cs-panel-stack-in inline-flex h-8 items-center gap-1.5 rounded-full bg-amber-500 px-3 text-xs font-semibold text-white shadow-sm transition hover:bg-amber-600 disabled:opacity-60 cs-focus cursor-pointer"
            >
              <RefreshCw className={cn('h-3.5 w-3.5 shrink-0', updatingApp && 'animate-spin')} />
              <span>{updatingApp ? 'Memperbarui...' : 'Update Tersedia'}</span>
            </button>
          ) : null}

          <button
            type="button"
            aria-label={isDarkTheme ? 'Beralih ke mode terang' : 'Beralih ke mode gelap'}
            title={isDarkTheme ? 'Mode Terang' : 'Mode Gelap'}
            onClick={() => void setTheme(isDarkTheme ? 'soft-white' : 'dark')}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-primary)] transition hover:bg-[var(--surface-elevated)] cs-focus cursor-pointer"
          >
            {isDarkTheme ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>

          <div ref={menuWrapRef} className="relative hidden lg:flex items-center">
            <div className="inline-flex h-8 items-center rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)] p-0.5">
              <button
                type="button"
                title="Copy Prompt AI (CSV)"
                onClick={() => void handleCopyPrompt('csv')}
                className="inline-flex h-7 items-center justify-center rounded-full px-2 text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] cs-focus cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5 text-[var(--editorial-highlight)]" />
                <span className="sr-only">Copy Prompt</span>
              </button>
              <button
                type="button"
                aria-label="Prompt format options"
                title="Pilih format Copy Prompt"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((v) => !v)}
                className="inline-flex h-7 items-center justify-center rounded-full pr-1.5 pl-0.5 text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)] cs-focus cursor-pointer"
              >
                <ChevronDown className="h-3 w-3" />
              </button>
            </div>

            {menuOpen ? (
              <div className="cs-popover-in absolute right-0 top-full z-40 mt-2 w-64 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-1.5 shadow-lg">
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

          {/* Desktop-only Settings & Account Avatar (moved into Mobile Left Sidebar footer on mobile) */}
          <div className="hidden lg:flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Workspace Settings"
            title="Workspace Settings"
            aria-expanded={settingsOpen}
            onClick={() => {
              if (isGuestMode) {
                openAuthModal(
                  'Masuk dengan Google untuk membuka Settings dan menyimpan pengaturan workspace.'
                );
                return;
              }
              onOpenSettings();
            }}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cs-focus cursor-pointer"
          >
            <Settings className="h-3.5 w-3.5" />
          </button>

          {authStatus === 'authenticated' && authUser ? (
            <div ref={accountWrapRef} className="relative flex items-center">
              <button
                type="button"
                aria-label="Menu Akun Google"
                title={proInfo.hasProBadge ? `${authUser.displayName} • ${proInfo.tierName}` : authUser.displayName}
                aria-expanded={accountMenuOpen}
                onClick={() => {
                  setMenuOpen(false);
                  setBrandMenuOpen(false);
                  setAccountMenuOpen((v) => !v);
                }}
                className={cn(
                  'relative inline-flex items-center justify-center rounded-full text-xs font-medium transition-transform cs-focus cursor-pointer',
                  proInfo.hasProBadge
                    ? 'h-9 w-9 bg-gradient-to-tr from-amber-500 via-yellow-300 to-amber-600 p-[2px] text-amber-950 shadow-[0_0_12px_rgba(245,158,11,0.38)] hover:scale-[1.03]'
                    : 'h-8 w-8 border border-[var(--border-color)] bg-[var(--surface-secondary)] p-0.5 text-[var(--text-primary)] hover:bg-[var(--surface-elevated)]'
                )}
              >
                <span
                  className={cn(
                    'flex h-full w-full items-center justify-center overflow-hidden rounded-full',
                    proInfo.hasProBadge && 'border border-white/85 bg-[var(--surface-primary)] dark:border-slate-900'
                  )}
                >
                  {authUser.avatarUrl ? (
                    <img
                      src={authUser.avatarUrl}
                      alt={authUser.displayName}
                      referrerPolicy="no-referrer"
                      className="h-full w-full rounded-full object-cover"
                    />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center rounded-full bg-[var(--accent-color)] text-[11px] font-semibold text-[var(--accent-foreground)]">
                      {authUser.displayName.charAt(0).toUpperCase()}
                    </span>
                  )}
                </span>
                {proInfo.hasProBadge ? (
                  <span className="pointer-events-none absolute -bottom-1 left-1/2 -translate-x-1/2 inline-flex items-center gap-0.5 rounded-full bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-500 px-1.5 py-[1px] text-[8px] font-black uppercase leading-none tracking-wider text-amber-950 shadow-xs ring-1 ring-[var(--surface-primary)]">
                    PRO
                  </span>
                ) : null}
              </button>

              {accountMenuOpen ? (
                <div className="cs-popover-in absolute right-0 top-full z-40 mt-2 w-72 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-2 shadow-lg">
                  <div className="border-b border-[var(--border-color)]/70 px-2.5 pb-2.5 pt-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                        {authUser.displayName}
                      </p>
                      {proInfo.hasProBadge ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-500/40 bg-gradient-to-r from-amber-500/15 to-yellow-400/20 px-2 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wider text-amber-800">
                          <Crown className="h-2.5 w-2.5 text-amber-600" />
                          <span>PRO</span>
                        </span>
                      ) : null}
                    </div>
                    <p className="truncate text-[11px] text-[var(--text-muted)]">
                      {authUser.email || 'Akun Google Terhubung'}
                    </p>
                  </div>

                  {proInfo.hasProBadge ? (
                    <div
                      className={cn(
                        'mt-1.5 rounded-xl border p-2.5 text-xs',
                        proInfo.canRenewNow
                          ? 'border-amber-500/40 bg-amber-500/10'
                          : 'border-amber-500/25 bg-gradient-to-br from-amber-500/10 via-yellow-500/5 to-transparent'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 font-bold text-[var(--text-primary)]">
                          <Crown className="h-3.5 w-3.5 text-amber-500" />
                          <span className="truncate">{proInfo.tierName}</span>
                        </span>
                        <span
                          className={cn(
                            'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold',
                            proInfo.canRenewNow
                              ? 'bg-amber-500/20 text-amber-900'
                              : 'bg-emerald-500/15 text-emerald-800'
                          )}
                        >
                          <Clock className="h-2.5 w-2.5" />
                          <span>{proInfo.remainingLabel}</span>
                        </span>
                      </div>

                      {proInfo.expiresDateLabel ? (
                        <p className="mt-1 text-[10.5px] text-[var(--text-muted)]">
                          Aktif s/d {proInfo.expiresDateLabel}
                        </p>
                      ) : null}

                      {proInfo.canRenewNow ? (
                        <div className="mt-2 space-y-1">
                          <button
                            type="button"
                            onClick={() => {
                              setAccountMenuOpen(false);
                              openUpgradeModal();
                            }}
                            className="cs-press flex w-full items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-amber-500 via-yellow-500 to-amber-500 px-2.5 py-1.5 text-[11px] font-bold text-amber-950 shadow-xs transition hover:brightness-95 cursor-pointer"
                          >
                            <Crown className="h-3.5 w-3.5" />
                            <span>
                              {latestSubmissionStatus === 'pending'
                                ? 'Menunggu Verifikasi Perpanjangan'
                                : 'Perpanjang Paket Pro'}
                            </span>
                          </button>
                          <p className="text-center text-[9.5px] leading-tight text-amber-800">
                            Sisa masa aktif otomatis terakumulasi saat disetujui
                          </p>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="mt-1.5 space-y-0.5">
                    <button
                      type="button"
                      disabled={syncingCloud}
                      onClick={() => {
                        void syncNow().then(() => {
                          pushToast({
                            title: 'Sinkronisasi cloud selesai',
                            description: 'Semua deck, brand, pipeline, & ide sudah disinkronkan.',
                            variant: 'success',
                          });
                        });
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-secondary)] disabled:opacity-60 cursor-pointer"
                    >
                      <Cloud className={cn('h-3.5 w-3.5 text-[var(--editorial-highlight)]', syncingCloud && 'animate-pulse')} />
                      <span>{syncingCloud ? 'Menyinkronkan cloud...' : 'Sinkronkan Cloud'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        void logout().then(() => {
                          pushToast({
                            title: 'Berhasil keluar',
                            description: 'Anda sekarang berada di Mode Tamu.',
                            variant: 'info',
                          });
                        });
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-red-600 transition hover:bg-red-500/10 dark:text-red-400 cursor-pointer"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Keluar (Mode Tamu)</span>
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
          </div>
            </>
          )}
        </div>
      </div>
    </header>

      {/* Mobile Left Navigation Sidebar — outside <header> so backdrop-blur never breaks fixed full-height viewport */}
      {!isGuestMode && mobileSidebarOpen ? (
        <div
          aria-hidden="true"
          onClick={() => setMobileSidebarOpen(false)}
          className="cs-backdrop-in fixed inset-0 z-40 bg-black/40 lg:hidden"
        />
      ) : null}
      {!isGuestMode ? (
        <aside
          aria-label="Mobile Sidebar Menu"
          aria-hidden={!mobileSidebarOpen}
          className={cn(
            'cs-drawer-ease fixed inset-y-0 left-0 z-50 flex h-[100dvh] w-[82vw] max-w-[300px] flex-col border-r border-[var(--border-color)] bg-[var(--surface-primary)] shadow-2xl transition-transform duration-300 lg:hidden',
            mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full pointer-events-none'
          )}
        >
          <div className="flex items-center justify-between border-b border-[var(--border-color)] px-4 py-3">
            <div className="flex items-center gap-2">
              <BrandLogo className="h-7 w-7" />
              <div>
                <p className="text-sm font-bold text-[var(--text-primary)] leading-tight">Cozel</p>
                <p className="text-[10.5px] text-[var(--text-muted)]">Mobile Assistant</p>
              </div>
            </div>
            <button
              type="button"
              aria-label="Tutup sidebar"
              onClick={() => setMobileSidebarOpen(false)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
            {/* Active Brand Selector */}
            <div className="space-y-1.5">
              <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Brand Aktif
              </p>
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    setActiveBrandId(null);
                    setMobileSidebarOpen(false);
                  }}
                  className={cn(
                    'flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium transition cursor-pointer',
                    !activeBrandId
                      ? 'bg-[var(--surface-secondary)] font-semibold text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)]/60'
                  )}
                >
                  <span>Personal Workspace</span>
                  {!activeBrandId ? <Check className="h-3.5 w-3.5 text-[var(--accent-color)]" /> : null}
                </button>
                {brands.map((brand) => (
                  <button
                    key={brand.id}
                    type="button"
                    onClick={() => {
                      setActiveBrandId(brand.id);
                      setMobileSidebarOpen(false);
                    }}
                    className={cn(
                      'flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium transition cursor-pointer',
                      activeBrandId === brand.id
                        ? 'bg-[var(--surface-secondary)] font-semibold text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)]/60'
                    )}
                  >
                    <span className="inline-flex items-center gap-2 truncate">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: brand.accentColor }}
                      />
                      <span className="truncate">{brand.name}</span>
                    </span>
                    {activeBrandId === brand.id ? (
                      <Check className="h-3.5 w-3.5 text-[var(--accent-color)]" />
                    ) : null}
                  </button>
                ))}
              </div>
            </div>

            {/* Navigation Links */}
            <div className="space-y-3">
              <div className="space-y-1">
                <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Menu Utama
                </p>
                {[
                  { to: '/', label: 'Carousel Studio', icon: Sparkles, end: true },
                  { to: '/autopilot', label: 'Carousel Agent', icon: Bot },
                  { to: '/create', label: 'Cozel Assistant', icon: MessageSquare },
                  { to: '/pipeline', label: 'Pipeline', icon: Kanban },
                  { to: '/assets', label: 'Your Asset', icon: FolderOpen },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      onClick={() => setMobileSidebarOpen(false)}
                      className={({ isActive }) =>
                        cn(
                          'flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium transition-colors',
                          isActive
                            ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)] font-semibold'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]'
                        )
                      }
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </NavLink>
                  );
                })}
              </div>

              <div className="space-y-1">
                <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  File Box
                </p>
                {fileBoxItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      onClick={() => setMobileSidebarOpen(false)}
                      className={({ isActive }) =>
                        cn(
                          'flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium transition-colors',
                          isActive
                            ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)] font-semibold'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]'
                        )
                      }
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </NavLink>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Sidebar Footer: App Update, PC Status, Upgrade Pro, Settings, Sync, & User Profile */}
          <div className="shrink-0 border-t border-[var(--border-color)] bg-[var(--surface-primary)] p-3 space-y-2">
            {updateAvailable ? (
              <button
                type="button"
                disabled={updatingApp}
                onClick={() => {
                  setUpdatingApp(true);
                  void applyAppUpdate();
                }}
                className="cs-press flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-3 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-amber-600 disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={cn('h-3.5 w-3.5 shrink-0', updatingApp && 'animate-spin')} />
                <span>{updatingApp ? 'Memperbarui Cozel...' : 'Update Tersedia — Perbarui'}</span>
              </button>
            ) : null}

            {/* PC Remote Connection Status */}
            <div
              className={cn(
                'flex items-center justify-between rounded-xl border px-3 py-2 text-[11px] font-semibold',
                desktopPeersCount > 0
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800'
                  : 'border-[var(--border-color)] bg-[var(--surface-secondary)]/80 text-[var(--text-secondary)]'
              )}
            >
              <span className="inline-flex items-center gap-2">
                <Monitor className="h-3.5 w-3.5 shrink-0" />
                <span>{desktopPeersCount > 0 ? 'PC Terhubung' : 'PC Offline'}</span>
              </span>
              <span
                className={cn(
                  'h-2 w-2 rounded-full',
                  desktopPeersCount > 0 ? 'bg-emerald-500' : 'bg-slate-400'
                )}
              />
            </div>

            {isFreeRestricted && !isAdmin ? (
              <button
                type="button"
                onClick={() => {
                  setMobileSidebarOpen(false);
                  openUpgradeModal();
                }}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-800 cursor-pointer"
              >
                <Crown className="h-3.5 w-3.5 text-amber-600" />
                <span>{latestSubmissionStatus === 'pending' ? 'Menunggu Verifikasi Pro' : 'Upgrade ke Pro'}</span>
              </button>
            ) : proInfo.hasProBadge && proInfo.canRenewNow ? (
              <button
                type="button"
                onClick={() => {
                  setMobileSidebarOpen(false);
                  openUpgradeModal();
                }}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 via-yellow-500 to-amber-500 px-3 py-2 text-xs font-bold text-amber-950 shadow-xs cursor-pointer"
              >
                <Crown className="h-3.5 w-3.5" />
                <span>
                  {latestSubmissionStatus === 'pending'
                    ? 'Menunggu Verifikasi Perpanjangan'
                    : `Perpanjang Paket Pro (${proInfo.remainingLabel})`}
                </span>
              </button>
            ) : null}

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setMobileSidebarOpen(false);
                  onOpenSettings();
                }}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/60 px-2.5 py-2 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
              >
                <Settings className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                <span>Settings</span>
              </button>

              <button
                type="button"
                disabled={syncingCloud}
                onClick={() => {
                  setMobileSidebarOpen(false);
                  void syncNow().then(() => {
                    pushToast({
                      title: 'Sinkronisasi cloud selesai',
                      variant: 'success',
                    });
                  });
                }}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/60 px-2.5 py-2 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] disabled:opacity-60 cursor-pointer"
              >
                <Cloud className={cn('h-3.5 w-3.5 text-[var(--editorial-highlight)]', syncingCloud && 'animate-pulse')} />
                <span>{syncingCloud ? 'Sync...' : 'Sync Cloud'}</span>
              </button>
            </div>

            {/* User Profile Card at Bottom */}
            {authStatus === 'authenticated' && authUser ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/50 px-2.5 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <div
                    className={cn(
                      'relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
                      proInfo.hasProBadge
                        ? 'bg-gradient-to-tr from-amber-500 via-yellow-300 to-amber-600 p-[2px] shadow-[0_0_10px_rgba(245,158,11,0.3)]'
                        : ''
                    )}
                  >
                    {authUser.avatarUrl ? (
                      <img
                        src={authUser.avatarUrl}
                        alt={authUser.displayName}
                        referrerPolicy="no-referrer"
                        className="h-full w-full rounded-full object-cover"
                      />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center rounded-full bg-[var(--accent-color)] text-xs font-semibold text-[var(--accent-foreground)]">
                        {authUser.displayName.charAt(0).toUpperCase()}
                      </span>
                    )}
                    {proInfo.hasProBadge ? (
                      <span className="pointer-events-none absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-500 px-1.5 py-[1px] text-[7.5px] font-black uppercase leading-none tracking-wider text-amber-950 ring-1 ring-[var(--surface-primary)]">
                        PRO
                      </span>
                    ) : null}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                      {authUser.displayName}
                    </p>
                    <p className="truncate text-[10px] text-[var(--text-muted)]">
                      {proInfo.hasProBadge
                        ? `${proInfo.tierName} • ${proInfo.remainingLabel}`
                        : authUser.email || 'Akun Google'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Keluar"
                  title="Keluar (Mode Tamu)"
                  onClick={() => {
                    setMobileSidebarOpen(false);
                    void logout().then(() => {
                      pushToast({
                        title: 'Berhasil keluar',
                        description: 'Anda sekarang berada di Mode Tamu.',
                        variant: 'info',
                      });
                    });
                  }}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-red-600 hover:bg-red-500/10 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : null}
          </div>
        </aside>
      ) : null}
    </>
  );
}
