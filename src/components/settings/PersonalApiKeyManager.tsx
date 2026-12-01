import { useEffect, useId, useState } from 'react';
import { Eye, EyeOff, KeyRound, Loader2, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import {
  CLOUD_PROVIDER_CATALOG,
  disconnectProviderKey,
  getStoredProviderRecord,
  listConnectedProviderRecords,
  verifyAndConnectProviderKey,
  type CloudProviderId,
} from '@/services/ai/byokStorage';
import { FREE_TIER_LIMITS } from '@/services/monetization/monetizationService';
import { useMonetizationStore } from '@/stores/useMonetizationStore';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { useToastStore } from '@/stores/useToastStore';
import { cn } from '@/utils/cn';

function formatCompactCount(val: number): string {
  return new Intl.NumberFormat('id-ID').format(Math.round(val));
}

/**
 * Unified BYOK Personal AI Provider connector & live status + token/quota monitor
 * shared across SettingsDrawer and SettingsPage.
 */
export function PersonalApiKeyManager({
  onConnected,
}: {
  onConnected?: (provider: CloudProviderId) => void;
}) {
  const baseId = useId();
  const settings = useSettingsStore((s) => s.settings);
  const updateSettings = useSettingsStore((s) => s.updateSettings);
  const pushToast = useToastStore((s) => s.pushToast);

  const [selectedProvider, setSelectedProvider] = useState<CloudProviderId>('gemini');
  const [keyInput, setKeyInput] = useState<string>(
    () => getStoredProviderRecord('gemini')?.apiKey || ''
  );
  const [showKey, setShowKey] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [retestingId, setRetestingId] = useState<CloudProviderId | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [connectedList, setConnectedList] = useState(() => listConnectedProviderRecords());
  const [showAddForm, setShowAddForm] = useState<boolean>(
    () => listConnectedProviderRecords().length === 0
  );

  useEffect(() => {
    const refresh = () => {
      const next = listConnectedProviderRecords();
      setConnectedList(next);
      if (next.length === 0) {
        setShowAddForm(true);
      }
    };
    refresh();
    window.addEventListener('carousel:ai-keys-updated', refresh);
    return () => window.removeEventListener('carousel:ai-keys-updated', refresh);
  }, []);

  const activeMeta =
    CLOUD_PROVIDER_CATALOG.find((p) => p.id === selectedProvider) || CLOUD_PROVIDER_CATALOG[0];

  const handleOpenAddProvider = () => {
    const mon = useMonetizationStore.getState();
    if (mon.isFreeRestricted() && connectedList.length >= FREE_TIER_LIMITS.maxApiKeys) {
      mon.guardProFeature('multi_api_key');
      return;
    }
    const connectedIds = new Set(connectedList.map((c) => c.meta.id));
    const nextUnconnected =
      CLOUD_PROVIDER_CATALOG.find((p) => !connectedIds.has(p.id))?.id ?? 'gemini';
    setSelectedProvider(nextUnconnected);
    setKeyInput(getStoredProviderRecord(nextUnconnected)?.apiKey || '');
    setFeedback(null);
    setShowKey(false);
    setShowAddForm(true);
  };

  const handleSelectProvider = (pid: CloudProviderId) => {
    setSelectedProvider(pid);
    setKeyInput(getStoredProviderRecord(pid)?.apiKey || '');
    setFeedback(null);
  };

  const handleConnect = async () => {
    const mon = useMonetizationStore.getState();
    const alreadyConnected = connectedList.some((c) => c.meta.id === selectedProvider);
    if (
      !alreadyConnected &&
      mon.isFreeRestricted() &&
      connectedList.length >= FREE_TIER_LIMITS.maxApiKeys
    ) {
      mon.guardProFeature('multi_api_key');
      return;
    }
    setConnecting(true);
    setFeedback({ ok: true, text: `Memverifikasi API key ${activeMeta.name}...` });
    try {
      const res = await verifyAndConnectProviderKey(selectedProvider, keyInput);
      setFeedback({ ok: res.ok, text: res.message });
      if (res.ok) {
        await updateSettings({
          ai: {
            ...settings.ai,
            mode: 'api',
            defaultProvider: selectedProvider,
            models: res.defaultModel
              ? {
                  ...settings.ai.models,
                  [selectedProvider]: res.defaultModel,
                }
              : settings.ai.models,
          },
        });
        setConnectedList(listConnectedProviderRecords());
        setShowAddForm(false);
        setFeedback(null);
        onConnected?.(selectedProvider);
        pushToast({
          title: `${activeMeta.name} terhubung`,
          description: 'Model AI sudah langsung aktif dan siap dipilih di Cozel Assistant.',
          variant: 'success',
        });
      } else {
        pushToast({
          title: `Gagal menghubungkan ${activeMeta.name}`,
          description: res.message,
          variant: 'warning',
        });
      }
    } finally {
      setConnecting(false);
    }
  };

  const handleRetest = async (pid: CloudProviderId) => {
    const existing = getStoredProviderRecord(pid);
    if (!existing?.apiKey) return;
    setRetestingId(pid);
    try {
      const res = await verifyAndConnectProviderKey(pid, existing.apiKey);
      setConnectedList(listConnectedProviderRecords());
      if (res.ok) {
        pushToast({ title: `${pid.toUpperCase()} terverifikasi`, variant: 'success' });
      } else {
        pushToast({
          title: `Verifikasi ${pid.toUpperCase()} gagal`,
          description: res.message,
          variant: 'warning',
        });
      }
    } finally {
      setRetestingId(null);
    }
  };

  const handleDisconnect = (pid: CloudProviderId) => {
    disconnectProviderKey(pid);
    const nextList = listConnectedProviderRecords();
    setConnectedList(nextList);
    if (selectedProvider === pid) {
      setKeyInput('');
      setFeedback({ ok: false, text: `Koneksi ${pid.toUpperCase()} diputus.` });
    }
    if (nextList.length === 0) {
      setShowAddForm(true);
    }
    pushToast({
      title: `API key ${pid.toUpperCase()} dihapus dari browser`,
      variant: 'info',
    });
  };

  const providerSelectId = `${baseId}-provider`;
  const keyInputId = `${baseId}-key`;
  const hintId = `${baseId}-hint`;

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-[var(--editorial-highlight)]" />
          <div>
            <h4 className="text-xs font-semibold text-[var(--text-primary)]">
              Provider AI (API Key Pribadi)
            </h4>
            <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
              Tambahkan provider AI favorit Anda dan pantau status serta sisa token langsung di browser.
            </p>
          </div>
        </div>

        {!showAddForm ? (
          <Button size="xs" variant="primary" onClick={handleOpenAddProvider}>
            <Plus className="h-3.5 w-3.5" />
            <span>Tambah Provider</span>
          </Button>
        ) : connectedList.length > 0 ? (
          <Button size="xs" variant="outline" onClick={() => setShowAddForm(false)}>
            Tutup
          </Button>
        ) : null}
      </div>

      {/* Add / Connect Provider Form */}
      {showAddForm ? (
      <div className="space-y-2.5 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-3 text-xs">
        <div className="space-y-1">
          <label htmlFor={providerSelectId} className="block text-[11px] font-medium text-[var(--text-secondary)]">
            Pilih AI Provider
          </label>
          <select
            id={providerSelectId}
            aria-label="Pilih AI Provider"
            value={selectedProvider}
            onChange={(e) => handleSelectProvider(e.target.value as CloudProviderId)}
            className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-2 text-xs font-medium text-[var(--text-primary)] cs-focus"
          >
            {CLOUD_PROVIDER_CATALOG.map((p) => {
              const isLinked = connectedList.some((c) => c.meta.id === p.id);
              return (
                <option key={p.id} value={p.id}>
                  {p.name} {isLinked ? '✓ Terhubung' : ''}
                </option>
              );
            })}
          </select>
        </div>

        <div className="space-y-1">
          <label htmlFor={keyInputId} className="block text-[11px] font-medium text-[var(--text-secondary)]">
            {activeMeta.title}
          </label>
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1">
              <input
                id={keyInputId}
                name={`${selectedProvider}-api-key`}
                type={showKey ? 'text' : 'password'}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                aria-describedby={hintId}
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder={activeMeta.placeholder}
                className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] py-1.5 pl-2.5 pr-8 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
              />
              <button
                type="button"
                aria-pressed={showKey}
                aria-label={showKey ? `Sembunyikan ${activeMeta.title}` : `Tampilkan ${activeMeta.title}`}
                onClick={() => setShowKey((v) => !v)}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cs-focus cursor-pointer"
              >
                {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>

            <Button
              size="xs"
              variant="primary"
              disabled={connecting || !keyInput.trim()}
              onClick={() => void handleConnect()}
            >
              {connecting ? (
                <>
                  <Loader2 className="h-3 w-3 animate-spin" />
                  <span>Menghubungkan...</span>
                </>
              ) : (
                <>
                  <Plus className="h-3 w-3" />
                  <span>Hubungkan</span>
                </>
              )}
            </Button>
          </div>
          <p id={hintId} className="text-[11px] text-[var(--text-muted)]">
            {activeMeta.hint}
          </p>
        </div>

        {feedback ? (
          <p
            role="status"
            className={cn(
              'text-[11px] font-medium',
              connecting
                ? 'text-[var(--text-secondary)]'
                : feedback.ok
                  ? 'text-[var(--success-color)]'
                  : 'text-[var(--warning-color)]'
            )}
          >
            {feedback.text}
          </p>
        ) : null}
      </div>
      ) : null}

      {/* Connected Providers + Live Remaining Token / Quota Readout */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h5 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Provider Terhubung &amp; Sisa Token ({connectedList.length})
          </h5>
        </div>

        {connectedList.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--border-color)] p-3 text-center text-[11px] text-[var(--text-muted)]">
            Belum ada provider AI eksternal terhubung. Gunakan form di atas untuk menambahkan API key, atau pakai Cozel Agent bawaan secara gratis.
          </p>
        ) : (
          <div className="space-y-2">
            {connectedList.map(({ meta, record }) => {
              const quota = record.quota;
              const hasTokenWindow =
                typeof quota?.remainingTokens === 'number' &&
                typeof quota?.limitTokens === 'number' &&
                quota.limitTokens > 0;
              const pct = hasTokenWindow
                ? Math.min(100, Math.max(0, Math.round((quota!.remainingTokens! / quota!.limitTokens!) * 100)))
                : null;
              const activeModel = settings.ai.models[meta.id] || meta.defaultModel;
              const busy = retestingId === meta.id;

              return (
                <div
                  key={meta.id}
                  className="space-y-2 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-[var(--text-primary)]">{meta.name}</span>
                        <Badge tone="success">Terhubung ✓</Badge>
                      </div>
                      <p className="truncate text-[11px] text-[var(--text-muted)]">
                        Model aktif: <span className="font-mono text-[var(--text-secondary)]">{activeModel}</span>
                      </p>
                    </div>

                    <div className="flex items-center gap-1">
                      <Button
                        size="xs"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void handleRetest(meta.id)}
                      >
                        <RefreshCw className={cn('h-3 w-3', busy && 'animate-spin')} />
                        <span>Uji</span>
                      </Button>
                      <Button
                        size="xs"
                        variant="ghost"
                        aria-label={`Putuskan ${meta.name}`}
                        disabled={busy}
                        onClick={() => handleDisconnect(meta.id)}
                      >
                        <Trash2 className="h-3 w-3 text-[var(--danger-color)]" />
                      </Button>
                    </div>
                  </div>

                  {/* Remaining Token / Credit / Usage Metrics */}
                  <div className="space-y-1.5 rounded-lg border border-[var(--border-color)]/70 bg-[var(--surface-primary)] px-2.5 py-2 text-[11px]">
                    {hasTokenWindow ? (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[var(--text-secondary)]">Sisa Token (Rate Window)</span>
                          <span className="font-mono font-semibold text-[var(--text-primary)]">
                            {formatCompactCount(quota!.remainingTokens!)} / {formatCompactCount(quota!.limitTokens!)}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-secondary)]">
                          <div
                            className="h-full rounded-full bg-[var(--success-color)] transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    ) : typeof quota?.remainingCreditsUsd === 'number' ? (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[var(--text-secondary)]">Sisa Saldo Kredit</span>
                        <span className="font-mono font-semibold text-[var(--success-color)]">
                          ${quota.remainingCreditsUsd.toFixed(4)}
                        </span>
                      </div>
                    ) : typeof quota?.remainingTokens === 'number' ? (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[var(--text-secondary)]">Sisa Token</span>
                        <span className="font-mono font-semibold text-[var(--text-primary)]">
                          {formatCompactCount(quota.remainingTokens)}
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[var(--text-secondary)]">Remaining Token API</span>
                        <span className="text-[var(--text-muted)]">
                          {quota?.note || 'Diperbarui otomatis saat chat'}
                        </span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[var(--text-muted)]">
                      <span>
                        Terpakai sesi ini:{' '}
                        <strong className="text-[var(--text-secondary)]">
                          {formatCompactCount(quota?.sessionTokensUsed || 0)} token
                        </strong>
                      </span>
                      {typeof quota?.remainingRequests === 'number' ? (
                        <span>
                          Sisa request: {formatCompactCount(quota.remainingRequests)}
                          {typeof quota.limitRequests === 'number' ? `/${formatCompactCount(quota.limitRequests)}` : ''}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}

            {!showAddForm && connectedList.length < CLOUD_PROVIDER_CATALOG.length ? (
              <Button
                size="sm"
                variant="outline"
                className="w-full justify-center border-dashed"
                onClick={handleOpenAddProvider}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Tambah Provider Lain ({CLOUD_PROVIDER_CATALOG.length - connectedList.length} tersedia)</span>
              </Button>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
