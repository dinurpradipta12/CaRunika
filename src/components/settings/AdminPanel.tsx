import { useEffect, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Eye,
  ImagePlus,
  Images,
  Key,
  Link2,
  Loader2,
  LogOut,
  Megaphone,
  Plus,
  Power,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import {
  buildEarlyAccessUrl,
  collectAdminUsageStats,
  createEarlyAccessLink,
  deleteEarlyAccessLink,
  getEarlyAccessCloudSyncState,
  isLinkUsable,
  loadAdminSession,
  loadEarlyAccessConfig,
  logoutAdmin,
  setEarlyAccessGateEnabled,
  syncAdminEarlyAccessConfigFromCloud,
  toggleEarlyAccessLink,
  updateEarlyAccessCopy,
  type AdminUsageStats,
  type EarlyAccessCloudSyncState,
  type EarlyAccessConfig,
} from '@/services/admin/adminService';
import {
  ANNOUNCEMENT_CATEGORY_META,
  createEmptyAnnouncementItem,
  deleteAnnouncementImage,
  fetchAdminAnnouncementConfig,
  generateLatestReleaseAnnouncementDraft,
  getVisibleAnnouncementItems,
  loadLocalAnnouncementConfig,
  previewAnnouncementLocally,
  saveAndBroadcastAnnouncement,
  uploadAnnouncementImage,
  type AnnouncementCategory,
  type AnnouncementItem,
  type WhatsNewBroadcastConfig,
} from '@/services/admin/announcementService';
import {
  deleteLoginShowcaseImage,
  fetchPublicLoginModalConfig,
  loadLocalLoginModalConfig,
  saveLoginModalConfig,
  uploadLoginShowcaseImage,
  type LoginModalShowcaseConfig,
  type LoginShowcaseSlide,
} from '@/services/admin/loginModalConfigService';
import { useAuthStore } from '@/stores/useAuthStore';
import { useToastStore } from '@/stores/useToastStore';
import { cn } from '@/utils/cn';

function formatNumber(n: number): string {
  return new Intl.NumberFormat('id-ID').format(Math.round(n));
}

export type AdminPanelSection =
  | 'all'
  | 'usage'
  | 'early-access'
  | 'broadcast'
  | 'login-showcase';

export function AdminPanel({
  onLoggedOut,
  section = 'all',
  hideHeader = false,
}: {
  onLoggedOut?: () => void;
  section?: AdminPanelSection;
  hideHeader?: boolean;
}) {
  const showSection = (target: Exclude<AdminPanelSection, 'all'>) =>
    section === 'all' || section === target;
  const pushToast = useToastStore((s) => s.pushToast);
  const session = loadAdminSession();

  const [stats, setStats] = useState<AdminUsageStats | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const [eaConfig, setEaConfig] = useState<EarlyAccessConfig>(() => loadEarlyAccessConfig());
  const [eaSyncState, setEaSyncState] = useState<EarlyAccessCloudSyncState>(() =>
    getEarlyAccessCloudSyncState()
  );
  const [syncingEa, setSyncingEa] = useState(false);

  const [newLabel, setNewLabel] = useState('');
  const [expiryHours, setExpiryHours] = useState<string>('168');
  const [maxUses, setMaxUses] = useState<string>('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [headlineInput, setHeadlineInput] = useState(eaConfig.headline);
  const [messageInput, setMessageInput] = useState(eaConfig.message);

  // What's New Broadcast state
  const [broadcastConfig, setBroadcastConfig] = useState<WhatsNewBroadcastConfig>(() =>
    loadLocalAnnouncementConfig()
  );
  const [savingBroadcast, setSavingBroadcast] = useState(false);
  const [uploadingItemId, setUploadingItemId] = useState<string | null>(null);
  const [broadcastFilter, setBroadcastFilter] = useState<'all' | 'selected'>('all');

  // Login Modal Showcase state
  const [loginShowcase, setLoginShowcase] = useState<LoginModalShowcaseConfig>(() =>
    loadLocalLoginModalConfig()
  );
  const [uploadingLoginSlide, setUploadingLoginSlide] = useState(false);
  const [savingLoginShowcase, setSavingLoginShowcase] = useState(false);

  useEffect(() => {
    void fetchAdminAnnouncementConfig().then((remote) => {
      setBroadcastConfig(remote);
    });
    void fetchPublicLoginModalConfig().then((remote) => {
      setLoginShowcase(remote);
    });
  }, []);

  const handleUploadLoginShowcaseFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingLoginSlide(true);
    try {
      const uploadedSlides: LoginShowcaseSlide[] = [];
      for (const file of Array.from(files)) {
        const slide = await uploadLoginShowcaseImage(file);
        uploadedSlides.push(slide);
      }
      setLoginShowcase((prev) => ({
        ...prev,
        mode: prev.slides.length + uploadedSlides.length > 1 ? 'slideshow' : prev.mode,
        slides: [...prev.slides, ...uploadedSlides],
      }));
      pushToast({
        title: `${uploadedSlides.length} gambar diunggah`,
        description: 'Klik "Simpan Tampilan Login" agar tampil ke semua user.',
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Gagal mengunggah foto modal login',
        description: err instanceof Error ? err.message : 'Periksa format atau koneksi Anda.',
        variant: 'error',
      });
    } finally {
      setUploadingLoginSlide(false);
    }
  };

  const handleRemoveLoginSlide = async (slide: LoginShowcaseSlide) => {
    if (slide.imageStoragePath) {
      await deleteLoginShowcaseImage(slide.imageStoragePath);
    }
    setLoginShowcase((prev) => ({
      ...prev,
      slides: prev.slides.filter((s) => s.id !== slide.id),
    }));
  };

  const handleMoveLoginSlide = (idx: number, dir: -1 | 1) => {
    setLoginShowcase((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.slides.length) return prev;
      const next = [...prev.slides];
      [next[idx], next[target]] = [next[target], next[idx]];
      return { ...prev, slides: next };
    });
  };

  const handleSaveLoginShowcase = async () => {
    if (savingLoginShowcase) return;
    setSavingLoginShowcase(true);
    try {
      const res = await saveLoginModalConfig(loginShowcase);
      setLoginShowcase(res.config);
      pushToast({
        title: res.cloudSynced
          ? 'Tampilan Modal Login disimpan & tersinkron cloud!'
          : 'Tampilan Modal Login disimpan (lokal browser ini)',
        description: res.cloudSynced
          ? 'Foto/slideshow akan muncul untuk semua user.'
          : res.cloudError || 'Jalankan SQL Migration 018 agar tersinkron lintas browser.',
        variant: res.cloudSynced ? 'success' : 'warning',
      });
    } finally {
      setSavingLoginShowcase(false);
    }
  };

  const updateBroadcastItem = (itemId: string, patch: Partial<AnnouncementItem>) => {
    setBroadcastConfig((prev) => ({
      ...prev,
      items: prev.items.map((it) => (it.id === itemId ? { ...it, ...patch } : it)),
    }));
  };

  const setAllBroadcastItemsVisible = (visible: boolean) => {
    setBroadcastConfig((prev) => ({
      ...prev,
      items: prev.items.map((it) => ({ ...it, visible })),
    }));
  };

  const handleMoveBroadcastItem = (idx: number, dir: -1 | 1) => {
    setBroadcastConfig((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.items.length) return prev;
      const next = [...prev.items];
      [next[idx], next[target]] = [next[target], next[idx]];
      return { ...prev, items: next };
    });
  };

  const visibleBroadcastItems = getVisibleAnnouncementItems(broadcastConfig.items);
  const selectedBroadcastCount = visibleBroadcastItems.length;

  const handleUploadItemImage = async (item: AnnouncementItem, file: File) => {
    setUploadingItemId(item.id);
    try {
      const uploaded = await uploadAnnouncementImage(file, item.imageStoragePath);
      updateBroadcastItem(item.id, {
        imageUrl: uploaded.imageUrl,
        imageStoragePath: uploaded.imageStoragePath,
      });
      pushToast({
        title: item.imageStoragePath
          ? 'Gambar diperbarui & gambar lama dihapus dari database'
          : 'Gambar berhasil diunggah',
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Gagal mengunggah gambar',
        description: err instanceof Error ? err.message : 'Periksa koneksi atau format gambar.',
        variant: 'error',
      });
    } finally {
      setUploadingItemId(null);
    }
  };

  const handleRemoveItemImage = async (item: AnnouncementItem) => {
    if (item.imageStoragePath) {
      await deleteAnnouncementImage(item.imageStoragePath);
    }
    updateBroadcastItem(item.id, { imageUrl: '', imageStoragePath: '' });
    pushToast({ title: 'Gambar dihapus dari item & database', variant: 'info' });
  };

  const handleRemoveBroadcastItem = async (item: AnnouncementItem) => {
    if (item.imageStoragePath) {
      await deleteAnnouncementImage(item.imageStoragePath);
    }
    setBroadcastConfig((prev) => ({
      ...prev,
      items: prev.items.filter((it) => it.id !== item.id),
    }));
  };

  const handleBroadcastAction = async (activate: boolean) => {
    if (savingBroadcast) return;
    setSavingBroadcast(true);
    try {
      const saved = await saveAndBroadcastAnnouncement(broadcastConfig, {
        isActive: activate,
        newBroadcastSession: activate,
      });
      setBroadcastConfig(saved);
      pushToast({
        title: activate
          ? 'Broadcast What\'s New aktif di semua user!'
          : 'Broadcast dihentikan untuk semua user',
        variant: activate ? 'success' : 'info',
      });
    } catch (err) {
      pushToast({
        title: 'Gagal menyimpan broadcast',
        description: err instanceof Error ? err.message : 'Pastikan migrasi SQL 008 sudah dijalankan.',
        variant: 'error',
      });
    } finally {
      setSavingBroadcast(false);
    }
  };

  const loadStats = async () => {
    setLoadingStats(true);
    try {
      const next = await collectAdminUsageStats();
      setStats(next);
    } finally {
      setLoadingStats(false);
    }
  };

  const syncEarlyAccessNow = async () => {
    setSyncingEa(true);
    try {
      const remote = await syncAdminEarlyAccessConfigFromCloud();
      setEaConfig(remote);
      setHeadlineInput(remote.headline);
      setMessageInput(remote.message);
      setEaSyncState(getEarlyAccessCloudSyncState());
    } finally {
      setSyncingEa(false);
    }
  };

  useEffect(() => {
    void loadStats();
    void syncEarlyAccessNow();
    const onEaUpdated = (e: Event) => {
      const detail = (e as CustomEvent<EarlyAccessConfig>).detail;
      if (detail) {
        setEaConfig(detail);
        setHeadlineInput(detail.headline);
        setMessageInput(detail.message);
      }
    };
    const onEaSyncStatus = (e: Event) => {
      const detail = (e as CustomEvent<EarlyAccessCloudSyncState>).detail;
      if (detail) setEaSyncState(detail);
    };
    window.addEventListener('carousel:early-access-updated', onEaUpdated);
    window.addEventListener('carousel:early-access-sync-status', onEaSyncStatus);
    return () => {
      window.removeEventListener('carousel:early-access-updated', onEaUpdated);
      window.removeEventListener('carousel:early-access-sync-status', onEaSyncStatus);
    };
  }, []);

  const handleCreateLink = () => {
    const hours = Number(expiryHours);
    const max = Number(maxUses);
    const { config, link } = createEarlyAccessLink({
      label: newLabel || 'Early Tester',
      expiryHours: Number.isFinite(hours) && hours > 0 ? hours : null,
      maxUses: Number.isFinite(max) && max > 0 ? max : null,
    });
    setEaConfig(config);
    setNewLabel('');
    setMaxUses('');
    const url = buildEarlyAccessUrl(link.code);
    void navigator.clipboard?.writeText(url);
    pushToast({
      title: `Link Early Access "${link.label}" dibuat & disalin`,
      description: `Kode ${link.code} siap dibagikan.`,
      variant: 'success',
    });
  };

  const handleCopyLink = async (id: string, code: string) => {
    const url = buildEarlyAccessUrl(code);
    await navigator.clipboard?.writeText(url);
    setCopiedId(id);
    setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 2000);
    pushToast({
      title: 'Link Early Access disalin',
      description: 'Bagikan link ini ke penguji tanpa membuka akses publik penuh.',
      variant: 'success',
    });
  };

  const handleLogout = () => {
    logoutAdmin();
    pushToast({ title: 'Keluar dari Mode Admin', variant: 'info' });
    onLoggedOut?.();
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Admin Session Header */}
      {!hideHeader ? (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--editorial-highlight)]/35 bg-[var(--accent-soft)] p-3.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--editorial-highlight)] text-[var(--accent-foreground)]">
            <ShieldCheck className="h-4 w-4" />
          </span>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-[var(--text-primary)]">Administrator Mode</span>
              <Badge tone="success">
                {session?.serverVerified ? 'Server Verified' : 'Aktif'}
              </Badge>
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">
              Kontrol statistik penggunaan workspace &amp; akses Early Access pra-rilis.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            size="xs"
            variant="outline"
            disabled={loadingStats || syncingEa}
            onClick={() => {
              void loadStats();
              void syncEarlyAccessNow();
            }}
          >
            <RefreshCw className={cn('h-3 w-3', (loadingStats || syncingEa) && 'animate-spin')} />
            <span>Refresh</span>
          </Button>
          <Button size="xs" variant="ghost" onClick={handleLogout}>
            <LogOut className="h-3 w-3 text-[var(--danger-color)]" />
            <span>Keluar Admin</span>
          </Button>
        </div>
      </div>
      ) : null}

      {/* Usage Telemetry & Analytics */}
      {showSection('usage') ? (
      <section className="space-y-2.5">
        <div className="flex items-center gap-1.5">
          <Activity className="h-3.5 w-3.5 text-[var(--editorial-highlight)]" />
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Statistik Penggunaan Workspace
          </h3>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {[
            { label: 'Total Decks', value: stats ? formatNumber(stats.totalProjects) : '—', sub: stats ? `${stats.activeProjects} aktif • ${stats.archivedProjects} arsip` : '' },
            { label: 'Total Slides', value: stats ? formatNumber(stats.totalSlides) : '—', sub: stats ? `${stats.exportCount} kali export` : '' },
            { label: 'Chat Aktif (24j)', value: stats ? formatNumber(stats.activeChatSessions24h) : '—', sub: stats ? `${formatNumber(stats.totalChatMessages)} pesan` : '' },
            { label: 'Token Sesi AI', value: stats ? formatNumber(stats.totalSessionTokens) : '—', sub: stats ? `${stats.connectedProvidersCount} provider aktif` : '' },
            { label: 'Fonts & Assets', value: stats ? `${stats.uploadedFonts} / ${stats.storedAssets}` : '—', sub: 'Custom font / Media' },
            { label: 'Cloud Sync', value: stats?.supabaseConnected ? 'Connected' : 'Local Only', sub: stats?.supabaseConnected ? 'Supabase siap' : 'Mode offline' },
          ].map((card) => (
            <div
              key={card.label}
              className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-2.5"
            >
              <p className="text-[10px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                {card.label}
              </p>
              <p className="mt-0.5 text-sm font-bold text-[var(--text-primary)]">{card.value}</p>
              {card.sub ? <p className="truncate text-[10px] text-[var(--text-muted)]">{card.sub}</p> : null}
            </div>
          ))}
        </div>

        {stats && stats.providerBreakdowns.length > 0 ? (
          <div className="space-y-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Rincian Token per Provider
            </p>
            {stats.providerBreakdowns.map((p) => (
              <div key={p.id} className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-[var(--text-primary)]">{p.name}</span>
                <span className="font-mono text-[var(--text-secondary)]">
                  {formatNumber(p.tokensUsed)} dipakai
                  {typeof p.remainingTokens === 'number'
                    ? ` • sisa ${formatNumber(p.remainingTokens)}`
                    : typeof p.remainingCreditsUsd === 'number'
                      ? ` • saldo $${p.remainingCreditsUsd.toFixed(3)}`
                      : ''}
                </span>
              </div>
            ))}
          </div>
        ) : null}
      </section>
      ) : null}

      {/* Early Access Pre-Release Control */}
      {showSection('early-access') ? (
      <section className={cn('space-y-3', section === 'all' && 'border-t border-[var(--border-color)] pt-3')}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-start gap-2">
            <Key className="mt-0.5 h-4 w-4 shrink-0 text-[var(--editorial-highlight)]" />
            <div>
              <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                Early Access Gate &amp; Link Undangan
              </h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                Bagikan link khusus uji coba ke user tertentu dan matikan kapan saja sebelum rilis resmi.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={eaConfig.gateEnabled}
            onClick={() => {
              const next = setEarlyAccessGateEnabled(!eaConfig.gateEnabled);
              setEaConfig(next);
              pushToast({
                title: next.gateEnabled ? 'Gerbang Early Access AKTIF' : 'Gerbang Early Access NONAKTIF',
                description: next.gateEnabled
                  ? 'Pengunjung umum membutuhkan link/kode undangan untuk masuk.'
                  : 'Aplikasi dapat diakses terbuka tanpa kode Early Access.',
                variant: next.gateEnabled ? 'warning' : 'info',
              });
            }}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors cs-focus cursor-pointer',
              eaConfig.gateEnabled
                ? 'border-[var(--warning-color)]/45 bg-[var(--warning-soft)] text-[var(--warning-color)]'
                : 'border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-secondary)]'
            )}
          >
            <Power className="h-3 w-3" />
            <span>{eaConfig.gateEnabled ? 'Gate: AKTIF' : 'Gate: OFF (Publik)'}</span>
          </button>
        </div>

        {/* Cloud Sync Status Indicator for Cross-Browser Early Access Links */}
        {session?.serverVerified && eaSyncState.status === 'synced' ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] text-[var(--text-primary)]">
            <span className="flex items-center gap-1.5 font-medium">
              <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Tersinkron ke Cloud Supabase (terbaca di semua browser saat login Admin)</span>
            </span>
            <button
              type="button"
              disabled={syncingEa}
              onClick={() => void syncEarlyAccessNow()}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-[var(--surface-primary)] px-2 py-1 text-[10.5px] font-semibold hover:bg-[var(--surface-secondary)] cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={cn('h-3 w-3', syncingEa && 'animate-spin')} />
              <span>Sinkronkan</span>
            </button>
          </div>
        ) : (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-[11px] leading-relaxed text-[var(--text-primary)]">
            <p className="font-semibold">
              Mode Lokal Saja — Link Early Access belum tersinkron antar browser
            </p>
            <p className="mt-0.5 text-[var(--text-secondary)]">
              {eaSyncState.message ||
                'Sesi admin belum terverifikasi oleh server Supabase. Jalankan SQL migration 016_fix_admin_early_access_cloud_sync.sql di Supabase lalu keluar & login ulang Admin agar semua link tersinkron otomatis.'}
            </p>
          </div>
        )}

        {/* Create Early Access Link Form */}
        <div className="space-y-2 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-3">
          <p className="text-[11px] font-semibold text-[var(--text-primary)]">Buat Link Early Access Baru</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <input
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="Label (mis. Klien Batch 1)"
              className="rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] sm:col-span-1"
            />
            <select
              aria-label="Masa berlaku link"
              value={expiryHours}
              onChange={(e) => setExpiryHours(e.target.value)}
              className="rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
            >
              <option value="24">Berlaku 24 Jam</option>
              <option value="168">Berlaku 7 Hari</option>
              <option value="720">Berlaku 30 Hari</option>
              <option value="0">Tanpa Batas Waktu</option>
            </select>
            <input
              type="number"
              min={1}
              value={maxUses}
              onChange={(e) => setMaxUses(e.target.value)}
              placeholder="Maks pakai (opsional)"
              className="rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
            />
          </div>
          <Button size="xs" variant="primary" onClick={handleCreateLink}>
            <Plus className="h-3 w-3" />
            <span>Buat &amp; Salin Link Early Access</span>
          </Button>
        </div>

        {/* Invite Links List */}
        <div className="space-y-1.5">
          {eaConfig.links.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--border-color)] p-3 text-center text-[11px] text-[var(--text-muted)]">
              Belum ada link Early Access. Buat link di atas untuk dibagikan ke penguji pilihan Anda.
            </p>
          ) : (
            eaConfig.links.map((link) => {
              const usable = isLinkUsable(link);
              const isCopied = copiedId === link.id;
              return (
                <div
                  key={link.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-2.5"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-[var(--text-primary)]">{link.label}</span>
                      <code className="rounded bg-[var(--surface-primary)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-primary)]">
                        {link.code}
                      </code>
                      <Badge tone={usable ? 'success' : 'warning'}>
                        {!link.active ? 'Dimatikan' : usable ? 'Aktif' : 'Kedaluwarsa'}
                      </Badge>
                    </div>
                    <p className="text-[10px] text-[var(--text-muted)]">
                      Dipakai: {link.uses}
                      {link.maxUses ? `/${link.maxUses}` : 'x'} •{' '}
                      {link.expiresAt
                        ? `Exp ${new Date(link.expiresAt).toLocaleDateString('id-ID')}`
                        : 'Tanpa expired'}
                    </p>
                  </div>

                  <div className="flex items-center gap-1">
                    <Button
                      size="xs"
                      variant={isCopied ? 'primary' : 'outline'}
                      onClick={() => void handleCopyLink(link.id, link.code)}
                    >
                      {isCopied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      <span>{isCopied ? 'Tersalin' : 'Salin Link'}</span>
                    </Button>
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => setEaConfig(toggleEarlyAccessLink(link.id))}
                    >
                      <Link2 className="h-3 w-3" />
                      <span>{link.active ? 'Matikan' : 'Aktifkan'}</span>
                    </Button>
                    <button
                      type="button"
                      aria-label={`Hapus link ${link.label}`}
                      onClick={() => setEaConfig(deleteEarlyAccessLink(link.id))}
                      className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--danger-color)] cs-focus cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Custom Gate Text */}
        <details className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-2.5">
          <summary className="cursor-pointer text-[11px] font-medium text-[var(--text-secondary)]">
            Kustomisasi Pesan Layar Early Access
          </summary>
          <div className="mt-2 space-y-2">
            <input
              type="text"
              value={headlineInput}
              onChange={(e) => setHeadlineInput(e.target.value)}
              placeholder="Judul gerbang Early Access"
              className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs"
            />
            <textarea
              rows={2}
              value={messageInput}
              onChange={(e) => setMessageInput(e.target.value)}
              placeholder="Pesan sambutan Early Access"
              className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs"
            />
            <Button
              size="xs"
              variant="outline"
              onClick={() => {
                setEaConfig(updateEarlyAccessCopy(headlineInput, messageInput));
                pushToast({ title: 'Pesan Early Access disimpan', variant: 'success' });
              }}
            >
              Simpan Pesan
            </Button>
          </div>
        </details>
      </section>
      ) : null}

      {/* What's New in Cozel Broadcast Manager */}
      {showSection('broadcast') ? (
      <section className="space-y-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Megaphone className="h-4 w-4 text-[var(--editorial-highlight)]" />
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Broadcast: What&apos;s New in Cozel
              </h3>
              <Badge tone={broadcastConfig.isActive ? 'success' : 'neutral'}>
                {broadcastConfig.isActive ? 'Broadcast Aktif (Tayang di User)' : 'Tidak Aktif'}
              </Badge>
            </div>
            <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
              Siarkan popup pengumuman fitur baru, update sistem, atau event lengkap dengan gambar per item. Gambar lama otomatis terhapus dari database saat diganti.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="xs"
              variant="secondary"
              onClick={() => {
                setBroadcastFilter('all');
                const next = generateLatestReleaseAnnouncementDraft(broadcastConfig);
                if (next.items.length === 0) {
                  pushToast({
                    title: 'Belum ada update baru',
                    description:
                      'Semua update terbaru sudah pernah di-broadcast sebelumnya, sehingga update lama tidak dimuat ulang.',
                    variant: 'info',
                  });
                  return;
                }
                setBroadcastConfig(next);
                pushToast({
                  title: `${next.items.length} update terbaru siap di-broadcast`,
                  description: `Hanya memuat pembaruan yang belum pernah di-broadcast (${next.versionTag}).`,
                  variant: 'success',
                });
              }}
            >
              <Sparkles className="h-3.5 w-3.5 text-[var(--editorial-highlight)]" />
              <span>Generate Update Terbaru</span>
            </Button>
            <Button
              size="xs"
              variant="outline"
              onClick={() => previewAnnouncementLocally(broadcastConfig)}
              disabled={selectedBroadcastCount === 0}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Preview Lokal</span>
            </Button>
            {broadcastConfig.isActive ? (
              <Button
                size="xs"
                variant="outline"
                disabled={savingBroadcast}
                onClick={() => void handleBroadcastAction(false)}
              >
                <Square className="h-3 w-3 text-[var(--danger-color)]" />
                <span>Hentikan Broadcast</span>
              </Button>
            ) : null}
            <Button
              size="xs"
              variant="primary"
              disabled={savingBroadcast || selectedBroadcastCount === 0}
              onClick={() => void handleBroadcastAction(true)}
            >
              {savingBroadcast ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Megaphone className="h-3.5 w-3.5" />
              )}
              <span>
                {broadcastConfig.isActive
                  ? `Update Broadcast (${selectedBroadcastCount})`
                  : `Broadcast Sekarang (${selectedBroadcastCount})`}
              </span>
            </Button>
          </div>
        </div>

        {/* Header Config */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <input
            type="text"
            value={broadcastConfig.title}
            onChange={(e) =>
              setBroadcastConfig((prev) => ({ ...prev, title: e.target.value }))
            }
            placeholder="Judul Modal (default: What's New in Cozel)"
            className="rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs font-medium"
          />
          <input
            type="text"
            value={broadcastConfig.versionTag}
            onChange={(e) =>
              setBroadcastConfig((prev) => ({ ...prev, versionTag: e.target.value }))
            }
            placeholder="Label Versi (mis. v2.5 • Content System)"
            className="rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs"
          />
          <select
            aria-label="Aturan tampil modal"
            value={broadcastConfig.displayMode}
            onChange={(e) =>
              setBroadcastConfig((prev) => ({
                ...prev,
                displayMode:
                  e.target.value === 'once_per_broadcast'
                    ? 'once_per_broadcast'
                    : 'always_while_active',
              }))
            }
            className="rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs"
          >
            <option value="once_per_broadcast">
              Muncul 1x per versi Broadcast (Direkomendasikan)
            </option>
            <option value="always_while_active">
              Muncul 1x per buka browser (selama Broadcast aktif)
            </option>
          </select>
        </div>

        <input
          type="text"
          value={broadcastConfig.subtitle}
          onChange={(e) =>
            setBroadcastConfig((prev) => ({ ...prev, subtitle: e.target.value }))
          }
          placeholder="Subjudul singkat pengumuman..."
          className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs"
        />

        {/* Selection Toolbar: Pick which features appear in user Broadcast */}
        {broadcastConfig.items.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/70 px-3 py-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={selectedBroadcastCount > 0 ? 'success' : 'warning'}>
                {selectedBroadcastCount} / {broadcastConfig.items.length} fitur tampil ke user
              </Badge>

              <div className="inline-flex items-center rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setBroadcastFilter('all')}
                  className={cn(
                    'rounded-full px-2.5 py-0.5 font-medium transition cursor-pointer',
                    broadcastFilter === 'all'
                      ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  )}
                >
                  Semua ({broadcastConfig.items.length})
                </button>
                <button
                  type="button"
                  onClick={() => setBroadcastFilter('selected')}
                  className={cn(
                    'rounded-full px-2.5 py-0.5 font-medium transition cursor-pointer',
                    broadcastFilter === 'selected'
                      ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  )}
                >
                  Dipilih Saja ({selectedBroadcastCount})
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <Button
                size="xs"
                variant="outline"
                disabled={selectedBroadcastCount === broadcastConfig.items.length}
                onClick={() => setAllBroadcastItemsVisible(true)}
              >
                <span>Pilih Semua</span>
              </Button>
              <Button
                size="xs"
                variant="ghost"
                disabled={selectedBroadcastCount === 0}
                onClick={() => setAllBroadcastItemsVisible(false)}
              >
                <span>Sembunyikan Semua</span>
              </Button>
            </div>
          </div>
        ) : null}

        {/* Dynamic Multi-Item List (Per Feature/Announcement + Individual Image) */}
        <div className="space-y-2.5">
          {broadcastConfig.items
            .map((item, idx) => ({ item, idx }))
            .filter(({ item }) => broadcastFilter === 'all' || item.visible !== false)
            .map(({ item, idx }) => {
              const isVisible = item.visible !== false;
              return (
            <div
              key={item.id}
              className={cn(
                'space-y-2 rounded-2xl border p-3 transition-opacity',
                isVisible
                  ? 'border-[var(--border-color)] bg-[var(--surface-secondary)]'
                  : 'border-dashed border-[var(--border-color)]/80 bg-[var(--surface-secondary)]/45 opacity-65'
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-bold text-[var(--text-primary)]">
                    Item #{idx + 1}
                  </span>
                  <label
                    className={cn(
                      'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors',
                      isVisible
                        ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                        : 'border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-muted)]'
                    )}
                  >
                    <input
                      type="checkbox"
                      aria-label={`Tampilkan item ${idx + 1} di broadcast`}
                      checked={isVisible}
                      onChange={(e) =>
                        updateBroadcastItem(item.id, { visible: e.target.checked })
                      }
                      className="h-3.5 w-3.5 rounded accent-[var(--accent-color)]"
                    />
                    <span>{isVisible ? 'Tampil ke User' : 'Disembunyikan'}</span>
                  </label>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={`Naikkan item ${idx + 1}`}
                    disabled={idx === 0}
                    onClick={() => handleMoveBroadcastItem(idx, -1)}
                    className="rounded-md border border-[var(--border-color)] bg-[var(--surface-primary)] p-1 text-[var(--text-secondary)] disabled:opacity-35 cursor-pointer"
                  >
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Turunkan item ${idx + 1}`}
                    disabled={idx === broadcastConfig.items.length - 1}
                    onClick={() => handleMoveBroadcastItem(idx, 1)}
                    className="rounded-md border border-[var(--border-color)] bg-[var(--surface-primary)] p-1 text-[var(--text-secondary)] disabled:opacity-35 cursor-pointer"
                  >
                    <ArrowDown className="h-3 w-3" />
                  </button>
                  <select
                    aria-label={`Kategori Item ${idx + 1}`}
                    value={item.category}
                    onChange={(e) =>
                      updateBroadcastItem(item.id, {
                        category: e.target.value as AnnouncementCategory,
                      })
                    }
                    className="rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] px-2 py-1 text-[11px] font-medium"
                  >
                    {(Object.keys(ANNOUNCEMENT_CATEGORY_META) as AnnouncementCategory[]).map(
                      (catKey) => (
                        <option key={catKey} value={catKey}>
                          {ANNOUNCEMENT_CATEGORY_META[catKey].label}
                        </option>
                      )
                    )}
                  </select>
                  <button
                    type="button"
                    aria-label={`Hapus item ${idx + 1}`}
                    onClick={() => void handleRemoveBroadcastItem(item)}
                    className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--danger-color)] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <input
                type="text"
                value={item.title}
                onChange={(e) => updateBroadcastItem(item.id, { title: e.target.value })}
                placeholder="Judul fitur / pengumuman (mis. Content Ideation Tree 100+ Ide)"
                className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs font-semibold"
              />

              <textarea
                rows={2}
                value={item.description}
                onChange={(e) =>
                  updateBroadcastItem(item.id, { description: e.target.value })
                }
                placeholder="Detail update atau penjelasan singkat untuk user..."
                className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs"
              />

              {/* Per-Item Image Upload & Preview (auto-replaces & deletes previous storage image) */}
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--surface-primary)]/70 p-2">
                {item.imageUrl ? (
                  <img
                    src={item.imageUrl}
                    alt={item.title || `Gambar ${idx + 1}`}
                    className="h-14 w-24 shrink-0 rounded-lg border border-[var(--border-color)] object-cover"
                  />
                ) : null}

                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] px-2.5 py-1 text-[11px] font-medium hover:bg-[var(--surface-secondary)]">
                    {uploadingItemId === item.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ImagePlus className="h-3.5 w-3.5 text-[var(--editorial-highlight)]" />
                    )}
                    <span>{item.imageUrl ? 'Ganti Gambar' : 'Upload Gambar'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={uploadingItemId === item.id}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) void handleUploadItemImage(item, file);
                      }}
                    />
                  </label>

                  {item.imageUrl ? (
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => void handleRemoveItemImage(item)}
                    >
                      <Trash2 className="h-3 w-3 text-[var(--danger-color)]" />
                      <span>Hapus Gambar</span>
                    </Button>
                  ) : null}

                  <input
                    type="text"
                    value={item.imageUrl || ''}
                    onChange={(e) =>
                      updateBroadcastItem(item.id, { imageUrl: e.target.value })
                    }
                    placeholder="Atau tempel URL gambar eksternal (opsional)"
                    className="min-w-[170px] flex-1 rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-[11px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={item.ctaLabel || ''}
                  onChange={(e) => updateBroadcastItem(item.id, { ctaLabel: e.target.value })}
                  placeholder="Label tombol aksi opsional (mis. Coba Fitur Ini)"
                  className="rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-[11px]"
                />
                <input
                  type="text"
                  value={item.ctaUrl || ''}
                  onChange={(e) => updateBroadcastItem(item.id, { ctaUrl: e.target.value })}
                  placeholder="Link tujuan (mis. /?mode=ideation atau https://...)"
                  className="rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-[11px]"
                />
              </div>
            </div>
              );
            })}

          <Button
            size="xs"
            variant="outline"
            onClick={() =>
              setBroadcastConfig((prev) => ({
                ...prev,
                items: [...prev.items, createEmptyAnnouncementItem()],
              }))
            }
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Tambah Item Pengumuman / Fitur</span>
          </Button>
        </div>
      </section>
      ) : null}

      {/* Login Modal Showcase Media Manager (Single Photo / Slideshow) */}
      {showSection('login-showcase') ? (
      <section className={cn('space-y-3', section === 'all' && 'border-t border-[var(--border-color)] pt-3')}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-start gap-2">
            <Images className="mt-0.5 h-4 w-4 shrink-0 text-[var(--editorial-highlight)]" />
            <div>
              <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                Tampilan Modal Login (Foto &amp; Slideshow)
              </h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                Atur foto satuan atau slideshow panel kiri pada popup Login Google.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              size="xs"
              variant="outline"
              onClick={() =>
                useAuthStore.getState().openAuthModal('Preview tampilan Modal Login Admin')
              }
            >
              <Eye className="h-3 w-3" />
              <span>Preview Modal</span>
            </Button>
            <Button
              size="xs"
              variant="primary"
              disabled={savingLoginShowcase}
              onClick={() => void handleSaveLoginShowcase()}
            >
              {savingLoginShowcase ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Check className="h-3 w-3" />
              )}
              <span>Simpan Tampilan Login</span>
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-3">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">Mode:</span>
            {(['single', 'slideshow'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setLoginShowcase((prev) => ({ ...prev, mode: m }))}
                className={cn(
                  'rounded-full border px-3 py-1 text-[11px] font-semibold transition cursor-pointer',
                  loginShowcase.mode === m
                    ? 'border-[var(--editorial-highlight)] bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                    : 'border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-secondary)]'
                )}
              >
                {m === 'single' ? 'Foto Satuan' : 'Slideshow'}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {loginShowcase.mode === 'slideshow' ? (
              <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                <span>Interval:</span>
                <select
                  aria-label="Interval slideshow login"
                  value={String(loginShowcase.intervalSeconds)}
                  onChange={(e) =>
                    setLoginShowcase((prev) => ({
                      ...prev,
                      intervalSeconds: Number(e.target.value) || 4,
                    }))
                  }
                  className="rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)]"
                >
                  {[3, 4, 6, 8, 10].map((sec) => (
                    <option key={sec} value={String(sec)}>
                      {sec} detik
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] px-3 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-elevated)]">
              {uploadingLoginSlide ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ImagePlus className="h-3.5 w-3.5 text-[var(--editorial-highlight)]" />
              )}
              <span>{uploadingLoginSlide ? 'Mengunggah...' : 'Upload Foto'}</span>
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                disabled={uploadingLoginSlide}
                onChange={(e) => {
                  const files = e.target.files;
                  void handleUploadLoginShowcaseFiles(files).then(() => {
                    e.target.value = '';
                  });
                }}
              />
            </label>
          </div>
        </div>

        {/* Uploaded Showcase Slides List */}
        {loginShowcase.slides.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--border-color)] p-3 text-center text-[11px] text-[var(--text-muted)]">
            Belum ada foto diunggah — modal login saat ini menampilkan latar gradasi Cozel default.
          </p>
        ) : (
          <div className="space-y-2">
            {loginShowcase.slides.map((slide, idx) => (
              <div
                key={slide.id}
                className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-2.5"
              >
                <img
                  src={slide.imageUrl}
                  alt={slide.caption || `Foto Login ${idx + 1}`}
                  className="h-14 w-20 shrink-0 rounded-lg border border-[var(--border-color)] object-cover"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[var(--text-primary)]">
                      {loginShowcase.mode === 'single' && idx === 0
                        ? 'Foto Utama Aktif'
                        : `Slide #${idx + 1}`}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Naikkan slide ${idx + 1}`}
                        disabled={idx === 0}
                        onClick={() => handleMoveLoginSlide(idx, -1)}
                        className="rounded-md border border-[var(--border-color)] bg-[var(--surface-primary)] p-1 text-[var(--text-secondary)] disabled:opacity-40 cursor-pointer"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Turunkan slide ${idx + 1}`}
                        disabled={idx === loginShowcase.slides.length - 1}
                        onClick={() => handleMoveLoginSlide(idx, 1)}
                        className="rounded-md border border-[var(--border-color)] bg-[var(--surface-primary)] p-1 text-[var(--text-secondary)] disabled:opacity-40 cursor-pointer"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Hapus slide ${idx + 1}`}
                        onClick={() => void handleRemoveLoginSlide(slide)}
                        className="rounded-md border border-[var(--border-color)] bg-[var(--surface-primary)] p-1 text-[var(--danger-color)] hover:bg-red-500/10 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={slide.caption || ''}
                    onChange={(e) =>
                      setLoginShowcase((prev) => ({
                        ...prev,
                        slides: prev.slides.map((s) =>
                          s.id === slide.id ? { ...s, caption: e.target.value } : s
                        ),
                      }))
                    }
                    placeholder="Caption opsional untuk foto ini..."
                    className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-[11px]"
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        <details className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/50 p-2.5">
          <summary className="cursor-pointer text-[11px] font-medium text-[var(--text-secondary)]">
            Kustomisasi Teks Overlay Showcase Login
          </summary>
          <div className="mt-2.5 space-y-2">
            <input
              type="text"
              value={loginShowcase.headline}
              onChange={(e) =>
                setLoginShowcase((prev) => ({ ...prev, headline: e.target.value }))
              }
              placeholder="Headline panel kiri"
              className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs"
            />
            <textarea
              rows={2}
              value={loginShowcase.subtitle}
              onChange={(e) =>
                setLoginShowcase((prev) => ({ ...prev, subtitle: e.target.value }))
              }
              placeholder="Subjudul default di bawah headline"
              className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs"
            />
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                value={loginShowcase.badgeTitle}
                onChange={(e) =>
                  setLoginShowcase((prev) => ({ ...prev, badgeTitle: e.target.value }))
                }
                placeholder="Judul badge kaca bawah"
                className="rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                value={loginShowcase.badgeSubtitle}
                onChange={(e) =>
                  setLoginShowcase((prev) => ({ ...prev, badgeSubtitle: e.target.value }))
                }
                placeholder="Subteks badge kaca bawah"
                className="rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>
        </details>
      </section>
      ) : null}
    </div>
  );
}
