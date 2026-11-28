import { useEffect, useState } from 'react';
import {
  Activity,
  Check,
  Copy,
  Key,
  Link2,
  LogOut,
  Plus,
  Power,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import {
  buildEarlyAccessUrl,
  collectAdminUsageStats,
  createEarlyAccessLink,
  deleteEarlyAccessLink,
  isLinkUsable,
  loadAdminSession,
  loadEarlyAccessConfig,
  logoutAdmin,
  setEarlyAccessGateEnabled,
  syncAdminEarlyAccessConfigFromCloud,
  toggleEarlyAccessLink,
  updateEarlyAccessCopy,
  type AdminUsageStats,
  type EarlyAccessConfig,
} from '@/services/admin/adminService';
import { useToastStore } from '@/stores/useToastStore';
import { cn } from '@/utils/cn';

function formatNumber(n: number): string {
  return new Intl.NumberFormat('id-ID').format(Math.round(n));
}

export function AdminPanel({ onLoggedOut }: { onLoggedOut?: () => void }) {
  const pushToast = useToastStore((s) => s.pushToast);
  const session = loadAdminSession();

  const [stats, setStats] = useState<AdminUsageStats | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const [eaConfig, setEaConfig] = useState<EarlyAccessConfig>(() => loadEarlyAccessConfig());

  const [newLabel, setNewLabel] = useState('');
  const [expiryHours, setExpiryHours] = useState<string>('168');
  const [maxUses, setMaxUses] = useState<string>('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [headlineInput, setHeadlineInput] = useState(eaConfig.headline);
  const [messageInput, setMessageInput] = useState(eaConfig.message);

  const loadStats = async () => {
    setLoadingStats(true);
    try {
      const next = await collectAdminUsageStats();
      setStats(next);
    } finally {
      setLoadingStats(false);
    }
  };

  useEffect(() => {
    void loadStats();
    void syncAdminEarlyAccessConfigFromCloud().then((remote) => {
      setEaConfig(remote);
      setHeadlineInput(remote.headline);
      setMessageInput(remote.message);
    });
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
            disabled={loadingStats}
            onClick={() => void loadStats()}
          >
            <RefreshCw className={cn('h-3 w-3', loadingStats && 'animate-spin')} />
            <span>Refresh</span>
          </Button>
          <Button size="xs" variant="ghost" onClick={handleLogout}>
            <LogOut className="h-3 w-3 text-[var(--danger-color)]" />
            <span>Keluar Admin</span>
          </Button>
        </div>
      </div>

      {/* Usage Telemetry & Analytics */}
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

      {/* Early Access Pre-Release Control */}
      <section className="space-y-3 border-t border-[var(--border-color)] pt-3">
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
    </div>
  );
}
