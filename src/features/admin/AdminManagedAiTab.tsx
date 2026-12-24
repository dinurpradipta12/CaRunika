import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cpu,
  Crown,
  KeyRound,
  Loader2,
  PlugZap,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import {
  fetchAdminManagedAiSettings,
  formatResetCountdown,
  saveAdminManagedAiSettings,
  testAdminManagedAiConnection,
  updateAdminUserPlan,
  type TestConnectionResult,
} from '@/services/ai/managedAiProxyClient';
import { useToastStore } from '@/stores/useToastStore';
import {
  DEFAULT_ACTION_WEIGHTS,
  DEFAULT_QUOTA_LIMITS,
  type AdminManagedAiStats,
  type AdminUserPlanRow,
  type AgentRoleKey,
  type ManagedAiAction,
  type ManagedAiProvider,
  type ManagedAiQuotaLimits,
  type UserPlanRole,
  type UserPlanTier,
} from '@/types/managedAi';

const PROVIDER_OPTIONS: Array<{ value: ManagedAiProvider; label: string; hint: string }> = [
  { value: 'openai', label: 'OpenAI', hint: 'https://api.openai.com/v1' },
  { value: 'anthropic', label: 'Anthropic', hint: 'https://api.anthropic.com/v1' },
  { value: 'gemini', label: 'Google Gemini', hint: 'https://generativelanguage.googleapis.com/v1beta' },
  { value: 'sumopod', label: 'Sumopod', hint: 'https://ai.sumopod.com/v1' },
  { value: 'groq', label: 'Groq', hint: 'https://api.groq.com/openai/v1' },
  { value: 'openai-compatible', label: 'OpenAI-Compatible', hint: 'Custom endpoint /v1' },
];

const PROVIDER_PRESET_MODELS: Record<ManagedAiProvider, string[]> = {
  openai: ['gpt-4.1-mini', 'gpt-4.1', 'gpt-4o-mini', 'gpt-4o', 'o4-mini'],
  anthropic: ['claude-sonnet-4-20250514', 'claude-3-7-sonnet-latest', 'claude-3-5-haiku-latest'],
  gemini: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
  sumopod: ['gpt-4.1-mini', 'gpt-4o-mini', 'gpt-4.1', 'gpt-4o', 'claude-sonnet-4', 'gemini-2.5-flash'],
  groq: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'meta-llama/llama-4-scout-17b-16e-instruct'],
  'openai-compatible': ['gpt-4.1-mini', 'gpt-4o-mini', 'gpt-4o'],
};

const MODEL_CACHE_PREFIX = 'cozel_managed_ai_models_v1:';

function readCachedModels(p: ManagedAiProvider): string[] {
  if (typeof window === 'undefined' || !window.sessionStorage) return [];
  try {
    const raw = window.sessionStorage.getItem(`${MODEL_CACHE_PREFIX}${p}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string' && x.length > 0) : [];
  } catch {
    return [];
  }
}

function writeCachedModels(p: ManagedAiProvider, models: string[]): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    window.sessionStorage.setItem(`${MODEL_CACHE_PREFIX}${p}`, JSON.stringify(models));
  } catch {
    // ignore storage errors
  }
}

const AGENT_ROLE_FIELDS: Array<{ key: AgentRoleKey; label: string }> = [
  { key: 'orchestrator', label: 'Orchestrator' },
  { key: 'researcher', label: 'Researcher' },
  { key: 'strategist', label: 'Strategist' },
  { key: 'scriptwriter', label: 'Scriptwriter' },
  { key: 'designer', label: 'Designer' },
];

const WEIGHT_FIELDS: Array<{ key: ManagedAiAction; label: string; hint: string }> = [
  { key: 'carousel_generate', label: 'Carousel Generate', hint: 'Free: 50 / 100 (maks 2/5 jam)' },
  { key: 'carousel_refine_slide', label: 'Refine 1 Slide', hint: 'Revisi desain & copy 1 slide' },
  { key: 'reference_analyze', label: 'Analisa Referensi', hint: 'Ekstrak style token dari gambar' },
  { key: 'autopilot_run', label: 'Auto Pilot Run', hint: 'Bobot koordinasi multi-agent' },
  { key: 'quick_script', label: 'Quick Script', hint: 'Pembuatan script ringkas' },
];

export function AdminManagedAiTab() {
  const pushToast = useToastStore((s) => s.pushToast);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestConnectionResult | null>(null);
  const [fromCloud, setFromCloud] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [encryptedAtRest, setEncryptedAtRest] = useState(false);

  const [provider, setProvider] = useState<ManagedAiProvider>('openai');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [hasApiKey, setHasApiKey] = useState(false);
  const [apiKeyMasked, setApiKeyMasked] = useState('');
  const [defaultModel, setDefaultModel] = useState('gpt-4o-mini');
  const [visionModel, setVisionModel] = useState('gpt-4o-mini');
  const [detectedModels, setDetectedModels] = useState<string[]>([]);
  const [refreshingModels, setRefreshingModels] = useState(false);
  const [agentModels, setAgentModels] = useState<Record<AgentRoleKey, string>>({
    orchestrator: '',
    researcher: '',
    strategist: '',
    scriptwriter: '',
    designer: '',
  });
  const [actionWeights, setActionWeights] = useState<Record<ManagedAiAction, number>>({
    ...DEFAULT_ACTION_WEIGHTS,
  });
  const [quotaLimits, setQuotaLimits] = useState<ManagedAiQuotaLimits>({
    ...DEFAULT_QUOTA_LIMITS,
  });

  const [users, setUsers] = useState<AdminUserPlanRow[]>([]);
  const [stats, setStats] = useState<AdminManagedAiStats>({
    totalUsers: 0,
    premiumUsers: 0,
    freeUsers: 0,
    requestsLast5h: 0,
    carouselsLast24h: 0,
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAdminManagedAiSettings();
      setFromCloud(res.fromCloud);
      setCloudError(res.cloudError || null);
      setProvider(res.settings.provider);
      setBaseUrl(res.settings.baseUrl);
      setHasApiKey(res.settings.hasApiKey);
      setApiKeyMasked(res.settings.apiKeyMasked);
      setEncryptedAtRest(Boolean(res.settings.encryptedAtRest));
      setDefaultModel(res.settings.defaultModel);
      setVisionModel(res.settings.visionModel);
      setAgentModels(res.settings.agentModels);
      setActionWeights(res.settings.actionWeights);
      setQuotaLimits({ ...DEFAULT_QUOTA_LIMITS, ...(res.settings.quotaLimits || {}) });
      setUsers(res.users);
      setStats(res.stats);
      const cached = readCachedModels(res.settings.provider);
      if (cached.length > 0) {
        setDetectedModels(cached);
      } else {
        setDetectedModels([]);
      }
      // Silently fetch live model list from server-saved API key so dropdowns stay fresh automatically
      if (res.fromCloud && res.settings.hasApiKey) {
        void testAdminManagedAiConnection({
          provider: res.settings.provider,
          baseUrl: res.settings.baseUrl,
          defaultModel: res.settings.defaultModel,
        }).then((probe) => {
          if (probe.connected && probe.models && probe.models.length > 0) {
            setDetectedModels(probe.models);
            writeCachedModels(res.settings.provider, probe.models);
          }
        });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const modelOptions = useMemo(() => {
    const base = detectedModels.length > 0 ? detectedModels : PROVIDER_PRESET_MODELS[provider];
    const extras = [
      defaultModel,
      visionModel,
      ...Object.values(agentModels),
    ].filter((m) => Boolean(m && m.trim()));
    return Array.from(new Set([...extras, ...base]));
  }, [detectedModels, provider, defaultModel, visionModel, agentModels]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) => u.userEmail.toLowerCase().includes(q) || u.plan.includes(q) || u.role.includes(q)
    );
  }, [users, searchQuery]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await saveAdminManagedAiSettings({
        provider,
        baseUrl,
        apiKey: apiKeyInput.trim() || undefined,
        defaultModel,
        visionModel,
        agentModels,
        actionWeights,
        quotaLimits,
      });
      if (res.ok) setApiKeyInput('');
      pushToast({
        title: res.cloudSynced
          ? 'Tersimpan Terenkripsi di DB'
          : res.ok
            ? 'Tersimpan (mode lokal)'
            : 'Gagal menyimpan ke DB',
        description: res.message,
        variant: res.ok ? 'success' : 'error',
      });
      await loadData();
    } catch (err) {
      pushToast({
        title: 'Gagal menyimpan konfigurasi',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan.',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await testAdminManagedAiConnection({
        provider,
        baseUrl,
        apiKey: apiKeyInput.trim() || undefined,
        defaultModel,
      });
      setTestResult(res);
      if (res.connected && res.models && res.models.length > 0) {
        setDetectedModels(res.models);
        writeCachedModels(provider, res.models);
        if (!defaultModel || !res.models.includes(defaultModel)) {
          if (res.recommendedDefaultModel) setDefaultModel(res.recommendedDefaultModel);
        }
        if (!visionModel || !res.models.includes(visionModel)) {
          if (res.recommendedVisionModel) setVisionModel(res.recommendedVisionModel);
        }
      }
      pushToast({
        title: res.connected ? 'Koneksi AI Berhasil' : 'Koneksi AI Gagal',
        description: res.message,
        variant: res.connected ? 'success' : 'error',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleRefreshModels = async () => {
    setRefreshingModels(true);
    try {
      const res = await testAdminManagedAiConnection({
        provider,
        baseUrl,
        apiKey: apiKeyInput.trim() || undefined,
        defaultModel,
      });
      if (res.connected && res.models && res.models.length > 0) {
        setDetectedModels(res.models);
        writeCachedModels(provider, res.models);
        if (!defaultModel || !res.models.includes(defaultModel)) {
          if (res.recommendedDefaultModel) setDefaultModel(res.recommendedDefaultModel);
        }
        if (!visionModel || !res.models.includes(visionModel)) {
          if (res.recommendedVisionModel) setVisionModel(res.recommendedVisionModel);
        }
        pushToast({
          title: 'Daftar model diperbarui',
          description: `${res.models.length} model tersedia dari ${provider}.`,
          variant: 'success',
        });
      } else {
        pushToast({
          title: 'Belum bisa memuat model live',
          description: res.message,
          variant: 'error',
        });
      }
    } finally {
      setRefreshingModels(false);
    }
  };

  const handleTogglePlan = async (row: AdminUserPlanRow, nextPlan: UserPlanTier, nextRole?: UserPlanRole) => {
    setUpdatingUserId(row.userId);
    try {
      const res = await updateAdminUserPlan(row.userId, nextPlan, nextRole);
      pushToast({ title: 'Paket user diperbarui', description: res.message, variant: 'success' });
      await loadData();
    } finally {
      setUpdatingUserId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-12 text-xs text-[var(--text-muted)]">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Memuat konfigurasi Managed AI & kuota...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Summary Row */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          { label: 'Total User', value: stats.totalUsers },
          { label: 'Paket Premium', value: stats.premiumUsers },
          { label: 'Paket Free', value: stats.freeUsers },
          { label: 'Request (5 Jam)', value: stats.requestsLast5h },
          { label: 'Carousel (24 Jam)', value: stats.carouselsLast24h },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-3.5"
          >
            <p className="text-[11px] font-medium text-[var(--text-muted)]">{card.label}</p>
            <p className="mt-1 text-xl font-semibold text-[var(--text-primary)]">{card.value}</p>
          </div>
        ))}
      </div>

      {/* Main Config Card */}
      <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[var(--editorial-highlight)]" />
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Konfigurasi Token AI Server-Side
              </h3>
              <Badge tone={fromCloud ? 'success' : 'warning'}>
                {fromCloud
                  ? encryptedAtRest
                    ? 'Terenkripsi PGP di DB · Server-Side Only'
                    : 'Supabase Cloud Aktif'
                  : 'Mode Lokal (Belum Migration 033)'}
              </Badge>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              API Key dienkripsi `pgp_sym_encrypt` di server (`admin_ai_settings`), akses tabel langsung ditutup total, dan key tidak pernah dikirim ke browser user.
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={() => void loadData()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Muat Ulang
          </Button>
        </div>

        {/* Provider + Base URL + API Key */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <label className="space-y-1.5 text-xs">
            <span className="font-semibold text-[var(--text-secondary)]">Provider AI</span>
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value as ManagedAiProvider)}
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
            >
              {PROVIDER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="font-semibold text-[var(--text-secondary)]">Base URL (opsional)</span>
            <input
              type="text"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder={PROVIDER_OPTIONS.find((p) => p.value === provider)?.hint || 'https://...'}
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
            />
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="flex items-center justify-between font-semibold text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1">
                <KeyRound className="h-3 w-3" /> API Key / Token Admin
              </span>
              {hasApiKey ? (
                <span className="inline-flex items-center gap-1 text-[10px] text-[var(--success-color)]">
                  <CheckCircle2 className="h-3 w-3" /> Tersimpan ({apiKeyMasked})
                </span>
              ) : null}
            </span>
            <input
              type="password"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder={hasApiKey ? 'Kosongkan jika tidak ingin mengganti key' : 'Tempel API Key admin...'}
              autoComplete="new-password"
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
            />
          </label>
        </div>

        {/* Default + Vision Model (Always Dropdown) */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <label className="space-y-1.5 text-xs">
            <span className="flex items-center justify-between gap-2 font-semibold text-[var(--text-secondary)]">
              <span>Model Default</span>
              <span className="inline-flex items-center gap-2">
                {detectedModels.length > 0 ? (
                  <span className="text-[10px] font-medium text-[var(--success-color)]">
                    {detectedModels.length} model live dari API
                  </span>
                ) : (
                  <span className="text-[10px] font-normal text-[var(--text-muted)]">
                    Preset {provider}
                  </span>
                )}
                <button
                  type="button"
                  disabled={refreshingModels || testing}
                  onClick={() => void handleRefreshModels()}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={refreshingModels ? 'h-2.5 w-2.5 animate-spin' : 'h-2.5 w-2.5'} />
                  Refresh Model
                </button>
              </span>
            </span>
            <select
              value={defaultModel}
              onChange={(e) => setDefaultModel(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
            >
              {modelOptions.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="font-semibold text-[var(--text-secondary)]">Vision Model (Analisa Gambar Referensi)</span>
            <select
              value={visionModel}
              onChange={(e) => setVisionModel(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
            >
              {modelOptions.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Per-Agent Optional Mapping (Always Dropdown) */}
        <div className="space-y-2 border-t border-[var(--border-color)] pt-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
            <Cpu className="h-3.5 w-3.5 text-[var(--editorial-highlight)]" />
            Mapping Model per Role Auto Pilot (Opsional)
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {AGENT_ROLE_FIELDS.map((agent) => (
              <label key={agent.key} className="space-y-1 text-[11px]">
                <span className="font-medium text-[var(--text-secondary)]">{agent.label}</span>
                <select
                  value={agentModels[agent.key]}
                  onChange={(e) =>
                    setAgentModels((prev) => ({ ...prev, [agent.key]: e.target.value }))
                  }
                  className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-[11px] text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
                >
                  <option value="">Ikuti default</option>
                  {modelOptions.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </div>

        {/* Fair-Use Quota Cap Controls */}
        <div className="space-y-3 border-t border-[var(--border-color)] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                Batasan Kuota &amp; Fair-Use Cap (Hidden dari User)
              </p>
              <p className="text-[11px] text-[var(--text-muted)]">
                Atur plafon pemakaian per jendela reset supaya saldo API tetap aman meski ada power user.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { label: 'Ketat (1.500)', value: 1500 },
                { label: 'Seimbang (2.500)', value: 2500 },
                { label: 'Longgar (10.000)', value: 10000 },
              ].map((preset) => (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() =>
                    setQuotaLimits((prev) => ({ ...prev, premiumCreditLimit: preset.value }))
                  }
                  className={`rounded-full border px-2.5 py-1 text-[10.5px] font-semibold transition cursor-pointer ${
                    quotaLimits.premiumCreditLimit === preset.value
                      ? 'border-[var(--accent-color)] bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                      : 'border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <label className="space-y-1 text-[11px]">
              <span className="font-medium text-[var(--text-secondary)]">Kuota Premium / Jendela</span>
              <input
                type="number"
                min={100}
                max={100000}
                step={100}
                value={quotaLimits.premiumCreditLimit}
                onChange={(e) =>
                  setQuotaLimits((prev) => ({
                    ...prev,
                    premiumCreditLimit: Math.max(100, Math.min(100000, Number(e.target.value) || 100)),
                  }))
                }
                className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs font-mono text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
              />
              <span className="block text-[10px] text-[var(--text-muted)]">
                ≈ {Math.floor(quotaLimits.premiumCreditLimit / Math.max(1, actionWeights.carousel_generate))} carousel / {quotaLimits.windowHours} jam
              </span>
            </label>

            <label className="space-y-1 text-[11px]">
              <span className="font-medium text-[var(--text-secondary)]">Kuota Free / Jendela</span>
              <input
                type="number"
                min={50}
                max={5000}
                step={10}
                value={quotaLimits.freeCreditLimit}
                onChange={(e) =>
                  setQuotaLimits((prev) => ({
                    ...prev,
                    freeCreditLimit: Math.max(50, Math.min(5000, Number(e.target.value) || 50)),
                  }))
                }
                className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs font-mono text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
              />
              <span className="block text-[10px] text-[var(--text-muted)]">
                ≈ {Math.floor(quotaLimits.freeCreditLimit / Math.max(1, actionWeights.carousel_generate))} carousel / {quotaLimits.windowHours} jam
              </span>
            </label>

            <label className="space-y-1 text-[11px]">
              <span className="font-medium text-[var(--text-secondary)]">Maks Carousel Free</span>
              <input
                type="number"
                min={1}
                max={20}
                value={quotaLimits.freeCarouselLimit}
                onChange={(e) =>
                  setQuotaLimits((prev) => ({
                    ...prev,
                    freeCarouselLimit: Math.max(1, Math.min(20, Number(e.target.value) || 1)),
                  }))
                }
                className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs font-mono text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
              />
              <span className="block text-[10px] text-[var(--text-muted)]">
                Batas keras per {quotaLimits.windowHours} jam
              </span>
            </label>

            <label className="space-y-1 text-[11px]">
              <span className="font-medium text-[var(--text-secondary)]">Durasi Reset (Jam)</span>
              <input
                type="number"
                min={1}
                max={24}
                value={quotaLimits.windowHours}
                onChange={(e) =>
                  setQuotaLimits((prev) => ({
                    ...prev,
                    windowHours: Math.max(1, Math.min(24, Number(e.target.value) || 5)),
                  }))
                }
                className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs font-mono text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
              />
              <span className="block text-[10px] text-[var(--text-muted)]">
                Default: 5 jam
              </span>
            </label>
          </div>
        </div>

        {/* Action Quota Weights */}
        <div className="space-y-2 border-t border-[var(--border-color)] pt-4">
          <p className="text-xs font-semibold text-[var(--text-primary)]">
            Bobot Internal Kuota per Aksi (Hidden dari User — Free: {quotaLimits.freeCreditLimit} / {quotaLimits.windowHours} jam, Premium: {quotaLimits.premiumCreditLimit.toLocaleString('id-ID')} / {quotaLimits.windowHours} jam)
          </p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {WEIGHT_FIELDS.map((w) => (
              <label key={w.key} className="space-y-1 text-[11px]">
                <span className="font-medium text-[var(--text-secondary)]">{w.label}</span>
                <input
                  type="number"
                  min={0}
                  max={5000}
                  value={actionWeights[w.key]}
                  onChange={(e) =>
                    setActionWeights((prev) => ({
                      ...prev,
                      [w.key]: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs font-mono text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
                />
                <span className="block text-[10px] text-[var(--text-muted)]">{w.hint}</span>
              </label>
            ))}
          </div>
        </div>

        {!fromCloud ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-[var(--warning-color)]/35 bg-[var(--warning-soft)] px-3.5 py-2.5 text-xs text-[var(--text-primary)]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning-color)]" />
            <div className="space-y-1 leading-relaxed text-[var(--text-secondary)]">
              {cloudError ? (
                <p>
                  <strong>Supabase RPC Error:</strong>{' '}
                  <code className="rounded bg-black/5 px-1 py-0.5 font-mono text-[11px]">{cloudError}</code>
                </p>
              ) : null}
              <p>
                {cloudError?.toLowerCase().includes('unauthorized') ? (
                  <>
                    Migration 033 sudah terdeteksi di DB, tapi sesi admin belum terverifikasi di server. Login ulang Admin Console atau set{' '}
                    <code className="rounded bg-black/5 px-1 py-0.5 font-mono text-[11px]">role = &apos;admin&apos;</code>{' '}
                    di tabel <code className="rounded bg-black/5 px-1 py-0.5 font-mono text-[11px]">public.user_plans</code>.
                  </>
                ) : (
                  <>
                    <strong>Supaya API Key tersimpan terenkripsi di Supabase DB:</strong> jalankan file migration{' '}
                    <code className="rounded bg-black/5 px-1 py-0.5 font-mono text-[11px]">
                      supabase/migrations/033_managed_ai_studio_and_quota.sql
                    </code>{' '}
                    di Supabase SQL Editor, lalu deploy Edge Function{' '}
                    <code className="rounded bg-black/5 px-1 py-0.5 font-mono text-[11px]">ai-carousel-proxy</code>.
                  </>
                )}
              </p>
            </div>
          </div>
        ) : null}

        {testResult ? (
          <div
            className={
              testResult.connected
                ? 'flex items-center gap-2 rounded-xl border border-[var(--success-color)]/35 bg-[var(--success-soft)] px-3.5 py-2.5 text-xs text-[var(--success-color)]'
                : 'flex items-center gap-2 rounded-xl border border-[var(--danger-color)]/35 bg-[var(--danger-soft)] px-3.5 py-2.5 text-xs text-[var(--danger-color)]'
            }
          >
            {testResult.connected ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span className="font-medium">{testResult.message}</span>
            <Badge tone={testResult.viaServer ? 'success' : 'neutral'}>
              {testResult.viaServer ? 'Via Server Proxy' : 'Via Ping Lokal'}
            </Badge>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <Button
            size="sm"
            variant="outline"
            disabled={testing || saving}
            onClick={() => void handleTestConnection()}
          >
            {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlugZap className="h-3.5 w-3.5" />}
            {testing ? 'Menguji koneksi...' : 'Test Koneksi'}
          </Button>
          <Button size="sm" variant="primary" disabled={saving || testing} onClick={() => void handleSave()}>
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Simpan Pengaturan Managed AI
          </Button>
        </div>
      </div>

      {/* User Plans Table */}
      <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[var(--editorial-highlight)]" />
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Manajemen Paket User & Kuota 5 Jam
            </h3>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari email / paket / role..."
              className="w-full rounded-full border border-[var(--border-color)] bg-[var(--input-background)] py-1.5 pl-8 pr-3 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-color)] text-[11px] font-semibold text-[var(--text-muted)]">
                <th className="py-2 pr-3">User</th>
                <th className="py-2 px-3">Role</th>
                <th className="py-2 px-3">Paket</th>
                <th className="py-2 px-3">Pemakaian (5j)</th>
                <th className="py-2 px-3">Carousel</th>
                <th className="py-2 px-3">Reset</th>
                <th className="py-2 pl-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-color)]/60">
              {filteredUsers.map((row) => (
                <tr key={row.userId} className="hover:bg-[var(--surface-secondary)]/50">
                  <td className="py-2.5 pr-3 font-medium text-[var(--text-primary)]">{row.userEmail}</td>
                  <td className="py-2.5 px-3">
                    <Badge tone={row.role === 'admin' ? 'accent' : 'neutral'}>{row.role}</Badge>
                  </td>
                  <td className="py-2.5 px-3">
                    <Badge tone={row.plan === 'premium' ? 'success' : 'neutral'}>
                      {row.plan === 'premium' ? (
                        <span className="inline-flex items-center gap-1">
                          <Crown className="h-3 w-3" /> Premium
                        </span>
                      ) : (
                        'Free'
                      )}
                    </Badge>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-[var(--surface-elevated)]">
                        <div
                          className="h-full rounded-full bg-[var(--editorial-highlight)]"
                          style={{ width: `${Math.min(100, row.usagePct)}%` }}
                        />
                      </div>
                      <span className="font-mono text-[11px]">{row.usagePct}%</span>
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-[var(--text-secondary)]">
                    {row.carouselsLimit === null
                      ? `${row.carouselsUsed} / ∞`
                      : `${row.carouselsUsed} / ${row.carouselsLimit}`}
                  </td>
                  <td className="py-2.5 px-3 text-[var(--text-muted)]">
                    {formatResetCountdown(row.resetAt)}
                  </td>
                  <td className="py-2.5 pl-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={updatingUserId === row.userId}
                        onClick={() =>
                          void handleTogglePlan(
                            row,
                            row.plan === 'premium' ? 'free' : 'premium',
                            row.role
                          )
                        }
                        className="rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] disabled:opacity-50 cursor-pointer"
                      >
                        {row.plan === 'premium' ? 'Set Free' : 'Set Premium'}
                      </button>
                      <button
                        type="button"
                        disabled={updatingUserId === row.userId}
                        onClick={() =>
                          void handleTogglePlan(
                            row,
                            row.plan,
                            row.role === 'admin' ? 'user' : 'admin'
                          )
                        }
                        className="rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50 cursor-pointer"
                      >
                        {row.role === 'admin' ? 'Revoke Admin' : 'Set Admin'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-xs text-[var(--text-muted)]">
                    Tidak ada user yang cocok.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
