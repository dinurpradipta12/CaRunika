import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Loader2,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { BrandLogo } from '@/components/common/BrandLogo';
import { Button } from '@/components/common/Button';
import {
  CLOUD_PROVIDER_CATALOG,
  listConnectedProviderRecords,
  verifyAndConnectProviderKey,
  type CloudProviderId,
} from '@/services/ai/byokStorage';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { cn } from '@/utils/cn';
import { getTimeGreeting } from '@/utils/time';

const JOB_ROLE_OPTIONS = [
  'Social Media Specialist',
  'Content Creator',
  'Brand / UMKM Owner',
  'Digital Marketer',
  'Freelancer / Agency',
] as const;

const GOAL_OPTIONS = [
  'Bikin Carousel Lebih Cepat',
  'Tulis Konten Threads',
  'Personal Branding LinkedIn',
  'Riset 100+ Ide Konten',
  'Susun Kalender Phasing & Timeline',
] as const;

export interface IntroUserProfileDraft {
  nickname: string;
  jobRole: string;
  goals: string[];
}

/** Inline chat card for collecting user name, job/role, and Cozel usage goals */
export function AssistantIntroProfileCard({
  defaultName,
  submitted,
  disabled,
  onSubmit,
}: {
  defaultName: string;
  submitted?: boolean;
  disabled?: boolean;
  onSubmit: (profile: IntroUserProfileDraft) => void;
}) {
  const [nickname, setNickname] = useState(defaultName || '');
  const [jobRole, setJobRole] = useState('');
  const [selectedGoals, setSelectedGoals] = useState<string[]>([]);
  const [customGoal, setCustomGoal] = useState('');

  if (submitted) {
    return (
      <div className="flex items-center gap-1.5 rounded-xl border border-[var(--success-color)]/45 bg-[var(--success-soft)] px-3 py-1.5 text-[11px] font-semibold text-[var(--success-color)]">
        <Check className="h-3.5 w-3.5 shrink-0" />
        <span>Profil perkenalan tersimpan ({nickname.trim() || defaultName || 'Creator'})</span>
      </div>
    );
  }

  const toggleGoal = (goal: string) => {
    setSelectedGoals((prev) =>
      prev.includes(goal) ? prev.filter((g) => g !== goal) : [...prev, goal]
    );
  };

  const handleConfirm = () => {
    const mergedGoals = customGoal.trim()
      ? Array.from(new Set([...selectedGoals, customGoal.trim()]))
      : selectedGoals;
    onSubmit({
      nickname: nickname.trim() || defaultName || 'Creator',
      jobRole: jobRole.trim() || 'Content Creator',
      goals: mergedGoals.length > 0 ? mergedGoals : ['Membuat konten konsisten'],
    });
  };

  return (
    <div className="space-y-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-3.5 text-xs shadow-xs">
      <div className="flex items-center gap-1.5 border-b border-[var(--border-color)]/70 pb-2">
        <UserCheck className="h-3.5 w-3.5 text-[var(--editorial-highlight)]" />
        <span className="text-[11px] font-semibold text-[var(--text-primary)]">
          Kenalan Dulu Yuk — Biar Aku Makin Dekat Sama Kamu
        </span>
      </div>

      <label className="block space-y-1">
        <span className="text-[11px] font-semibold text-[var(--text-primary)]">
          1. Siapa nama panggilan kamu?
        </span>
        <input
          type="text"
          disabled={disabled}
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
          placeholder="Mis. Dinur, Raka, Nadia..."
          className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
        />
      </label>

      <div className="space-y-1.5">
        <span className="block text-[11px] font-semibold text-[var(--text-primary)]">
          2. Pekerjaan / Role kamu saat ini?
        </span>
        <div className="flex flex-wrap gap-1.5">
          {JOB_ROLE_OPTIONS.map((role) => (
            <button
              key={role}
              type="button"
              disabled={disabled}
              onClick={() => setJobRole(role)}
              className={cn(
                'rounded-full border px-2.5 py-1 text-[11px] transition-colors cursor-pointer',
                jobRole === role
                  ? 'border-[var(--editorial-highlight)] bg-[var(--accent-soft)] font-semibold text-[var(--text-primary)]'
                  : 'border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              {role}
            </button>
          ))}
        </div>
        <input
          type="text"
          disabled={disabled}
          value={jobRole}
          onChange={(e) => setJobRole(e.target.value)}
          placeholder="Atau tulis role kamu sendiri..."
          className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
        />
      </div>

      <div className="space-y-1.5">
        <span className="block text-[11px] font-semibold text-[var(--text-primary)]">
          3. Tujuan memakai Cozel? (boleh pilih lebih dari 1)
        </span>
        <div className="flex flex-wrap gap-1.5">
          {GOAL_OPTIONS.map((goal) => {
            const active = selectedGoals.includes(goal);
            return (
              <button
                key={goal}
                type="button"
                disabled={disabled}
                onClick={() => toggleGoal(goal)}
                className={cn(
                  'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] transition-colors cursor-pointer',
                  active
                    ? 'border-[var(--editorial-highlight)] bg-[var(--accent-soft)] font-semibold text-[var(--text-primary)]'
                    : 'border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                )}
              >
                {active ? <Check className="h-3 w-3 text-[var(--editorial-highlight)]" /> : null}
                <span>{goal}</span>
              </button>
            );
          })}
        </div>
        <input
          type="text"
          disabled={disabled}
          value={customGoal}
          onChange={(e) => setCustomGoal(e.target.value)}
          placeholder="Tujuan lainnya (opsional)..."
          className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
        />
      </div>

      <div className="flex justify-end border-t border-[var(--border-color)]/70 pt-2">
        <Button size="xs" variant="primary" disabled={disabled} onClick={handleConfirm}>
          <span>Kirim Perkenalan</span>
          <ArrowRight className="h-3 w-3" />
        </Button>
      </div>
    </div>
  );
}

/** Inline chat card for guiding AI API Key setup + https://tokengratis.id/ */
export function AssistantIntroApiSetupCard({
  submitted,
  disabled,
  onComplete,
}: {
  submitted?: boolean;
  disabled?: boolean;
  onComplete: (skipped: boolean, connectedCount: number) => void;
}) {
  const [selectedProvider, setSelectedProvider] = useState<CloudProviderId>('gemini');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [connectingApi, setConnectingApi] = useState(false);
  const [apiError, setApiError] = useState('');
  const [connectedProviders, setConnectedProviders] = useState<CloudProviderId[]>(() =>
    listConnectedProviderRecords().map((r) => r.meta.id)
  );

  if (submitted) {
    return (
      <div className="flex items-center gap-1.5 rounded-xl border border-[var(--success-color)]/45 bg-[var(--success-soft)] px-3 py-1.5 text-[11px] font-semibold text-[var(--success-color)]">
        <Check className="h-3.5 w-3.5 shrink-0" />
        <span>
          Setup AI selesai ({connectedProviders.length > 0 ? `${connectedProviders.length} provider terhubung` : 'Mode Built-in Cozel Agent'})
        </span>
      </div>
    );
  }

  const handleConnectKey = async () => {
    const cleanKey = apiKeyInput.trim();
    if (!cleanKey) {
      setApiError('Masukkan API key terlebih dahulu.');
      return;
    }
    setConnectingApi(true);
    setApiError('');
    const result = await verifyAndConnectProviderKey(selectedProvider, cleanKey);
    setConnectingApi(false);

    if (!result.ok) {
      setApiError(result.message || 'Gagal memverifikasi API key. Periksa ulang key Anda.');
      return;
    }

    setApiKeyInput('');
    setConnectedProviders(listConnectedProviderRecords().map((r) => r.meta.id));
    window.dispatchEvent(new CustomEvent('carousel:settings-closed'));
  };

  return (
    <div className="space-y-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-3.5 text-xs shadow-xs">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-color)]/70 pb-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-primary)]">
          <KeyRound className="h-3.5 w-3.5 text-[var(--editorial-highlight)]" />
          <span>Setup API AI (Opsional — Bisa Dilewati)</span>
        </span>
      </div>

      {/* Available Providers */}
      <div className="space-y-1">
        <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          API yang Tersedia
        </span>
        <div className="flex flex-wrap gap-1">
          {CLOUD_PROVIDER_CATALOG.map((prov) => {
            const isConn = connectedProviders.includes(prov.id);
            return (
              <span
                key={prov.id}
                className={cn(
                  'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px]',
                  isConn
                    ? 'border-emerald-500/40 bg-emerald-500/10 font-semibold text-emerald-700'
                    : 'border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-secondary)]'
                )}
              >
                {isConn ? <CheckCircle2 className="h-3 w-3" /> : null}
                <span>{prov.name}</span>
              </span>
            );
          })}
        </div>
      </div>

      {/* TokenGratis.id Free Token Guide */}
      <div className="space-y-1.5 rounded-xl border border-[var(--editorial-highlight)]/40 bg-[var(--accent-soft)]/45 p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="text-[11px] font-bold text-[var(--text-primary)]">
            Bingung cari API token gratis? Kunjungi tokengratis.id
          </span>
          <a
            href="https://tokengratis.id/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-color)] px-2.5 py-0.5 text-[10.5px] font-semibold text-[var(--accent-foreground)] hover:opacity-90"
          >
            <span>tokengratis.id</span>
            <ExternalLink className="h-2.5 w-2.5" />
          </a>
        </div>
        <ol className="list-decimal space-y-0.5 pl-4 text-[10.5px] leading-relaxed text-[var(--text-secondary)]">
          <li>Buka <strong>https://tokengratis.id/</strong> dan pilih provider gratis (mis. Gemini / Groq / OpenRouter).</li>
          <li>Salin API key dari panduan yang tersedia di halaman tersebut.</li>
          <li>Pilih provider di bawah, tempel key-nya lalu klik <strong>Hubungkan API</strong>.</li>
        </ol>
      </div>

      {/* Quick API Connect Form */}
      <div className="space-y-2 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/60 p-2.5">
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
          <select
            aria-label="Pilih AI Provider"
            disabled={disabled}
            value={selectedProvider}
            onChange={(e) => {
              setSelectedProvider(e.target.value as CloudProviderId);
              setApiError('');
            }}
            className="rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1.5 text-[11px] font-medium"
          >
            {CLOUD_PROVIDER_CATALOG.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <input
            type="password"
            disabled={disabled}
            value={apiKeyInput}
            onChange={(e) => setApiKeyInput(e.target.value)}
            placeholder={
              CLOUD_PROVIDER_CATALOG.find((p) => p.id === selectedProvider)?.placeholder ||
              'Tempel API Key...'
            }
            className="sm:col-span-2 rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-[11px]"
          />
        </div>

        {apiError ? (
          <p className="text-[10.5px] font-medium text-[var(--danger-color)]">{apiError}</p>
        ) : null}

        <div className="flex justify-end">
          <Button
            size="xs"
            variant="outline"
            disabled={disabled || connectingApi || !apiKeyInput.trim()}
            onClick={() => void handleConnectKey()}
          >
            {connectingApi ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <KeyRound className="h-3 w-3" />
            )}
            <span>Hubungkan API</span>
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-[var(--border-color)]/70 pt-2">
        <Button
          size="xs"
          variant="outline"
          disabled={disabled}
          onClick={() => onComplete(true, connectedProviders.length)}
        >
          Lewati dulu
        </Button>
        <Button
          size="xs"
          variant="primary"
          disabled={disabled}
          onClick={() => onComplete(false, connectedProviders.length)}
        >
          <Sparkles className="h-3 w-3" />
          <span>Selesai &amp; Hidupkan Cozel</span>
        </Button>
      </div>
    </div>
  );
}

/**
 * Fullscreen Logo Engine Ignition Motion + iPhone-Style Welcome Splash
 * Triggered right after finishing/skipping API setup in chat.
 */
export function AssistantIntroExperience({
  open,
  profile,
  onCompleted,
}: {
  open: boolean;
  profile: IntroUserProfileDraft | null;
  onCompleted: () => void;
}) {
  const settings = useSettingsStore((s) => s.settings);
  const completeAssistantIntro = useSettingsStore((s) => s.completeAssistantIntro);

  const [splashStage, setSplashStage] = useState<'ignition' | 'welcome'>('ignition');
  const [ignitionStepIdx, setIgnitionStepIdx] = useState(0);

  const resolvedName =
    profile?.nickname?.trim() || settings.userProfile?.nickname || settings.displayName || 'Creator';

  useEffect(() => {
    if (!open) return;
    setSplashStage('ignition');
    setIgnitionStepIdx(0);
    const t1 = window.setTimeout(() => setIgnitionStepIdx(1), 700);
    const t2 = window.setTimeout(() => setIgnitionStepIdx(2), 1400);
    const t3 = window.setTimeout(() => setSplashStage('welcome'), 2200);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [open]);

  useEffect(() => {
    if (!open || splashStage !== 'welcome') return;
    void completeAssistantIntro({
      nickname: resolvedName,
      jobRole: profile?.jobRole || settings.userProfile?.jobRole || '',
      goals: profile?.goals || settings.userProfile?.goals || [],
    });

    const timer = window.setTimeout(() => {
      onCompleted();
    }, 2600);
    return () => window.clearTimeout(timer);
  }, [open, splashStage, resolvedName, profile, settings.userProfile, completeAssistantIntro, onCompleted]);

  if (!open) return null;

  return (
    <AnimatePresence>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Menyalakan Cozel Assistant"
        className="fixed inset-0 z-[110] flex items-center justify-center p-6"
      >
        <motion.div
          key="ignition-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.35 }}
          className="fixed inset-0 bg-[var(--app-background)]"
        />

        {splashStage === 'ignition' ? (
          <motion.div
            key="engine-ignition"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 1.06 }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 flex flex-col items-center justify-center text-center"
          >
            <div className="relative flex h-44 w-44 items-center justify-center">
              <motion.div
                animate={{ scale: [0.85, 1.38, 1.6], opacity: [0.55, 0.2, 0] }}
                transition={{ duration: 1.45, repeat: Infinity, ease: 'easeOut' }}
                className="absolute inset-0 rounded-full border-2 border-[var(--accent-color)]"
              />
              <motion.div
                animate={{ rotate: 360 }}
                transition={{ duration: 1.2, repeat: Infinity, ease: 'linear' }}
                className="absolute inset-2 rounded-full border-2 border-transparent border-t-[var(--editorial-highlight)] border-r-[var(--accent-color)]/60"
              />
              <motion.div
                animate={{ rotate: -360 }}
                transition={{ duration: 2.1, repeat: Infinity, ease: 'linear' }}
                className="absolute inset-6 rounded-full border border-dashed border-[var(--border-color)]"
              />
              <motion.div
                initial={{ scale: 0.65, rotate: -120 }}
                animate={{ scale: [0.65, 1.08, 1], rotate: 0 }}
                transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
                className="relative flex h-20 w-20 items-center justify-center rounded-3xl border border-[var(--border-color)] bg-[var(--surface-primary)] shadow-xl"
              >
                <BrandLogo className="h-12 w-12" />
              </motion.div>
            </div>

            <motion.p
              key={ignitionStepIdx}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28 }}
              className="mt-4 text-sm font-medium tracking-tight text-[var(--text-secondary)]"
            >
              {ignitionStepIdx === 0
                ? 'Menyalakan Cozel Engine...'
                : ignitionStepIdx === 1
                  ? `Mengenali preferensi ${resolvedName}...`
                  : 'Semua sistem siap.'}
            </motion.p>
          </motion.div>
        ) : (
          <motion.div
            key="iphone-welcome"
            onClick={onCompleted}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.45 }}
            className="relative z-10 flex cursor-pointer flex-col items-center justify-center px-6 text-center"
            style={{
              background:
                'radial-gradient(circle at center, color-mix(in srgb, var(--accent-soft) 55%, transparent) 0%, transparent 65%)',
            }}
          >
            <motion.p
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.12, duration: 0.45 }}
              className="text-sm font-medium uppercase tracking-[0.22em] text-[var(--editorial-highlight)]"
            >
              {getTimeGreeting()}
            </motion.p>

            <motion.h1
              initial={{ opacity: 0, scale: 0.92, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ delay: 0.25, duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
              className="mt-2 bg-gradient-to-b from-[var(--text-primary)] to-[var(--text-secondary)] bg-clip-text text-4xl font-bold tracking-tight text-transparent sm:text-5xl"
            >
              Welcome, {resolvedName}
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.55, duration: 0.45 }}
              className="mt-3 max-w-md text-sm text-[var(--text-secondary)]"
            >
              Semua fitur sudah siap digunakan. Yuk mulai bikin konten terbaikmu hari ini!
            </motion.p>
          </motion.div>
        )}
      </div>
    </AnimatePresence>
  );
}
