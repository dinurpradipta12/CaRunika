import { useEffect, useMemo, useState } from 'react';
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
  X,
} from 'lucide-react';
import { BrandLogo } from '@/components/common/BrandLogo';
import { Button } from '@/components/common/Button';
import { getLatestCozelFeatureHighlights } from '@/services/admin/announcementService';
import {
  CLOUD_PROVIDER_CATALOG,
  listConnectedProviderRecords,
  verifyAndConnectProviderKey,
  type CloudProviderId,
} from '@/services/ai/byokStorage';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { cn } from '@/utils/cn';
import { getTimeGreeting } from '@/utils/time';

type IntroPhase = 'intro' | 'profile' | 'api-setup' | 'ignition' | 'welcome-splash';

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

export interface AssistantIntroExperienceProps {
  open: boolean;
  onClose: () => void;
  onCompleted: () => void;
}

export function AssistantIntroExperience({
  open,
  onClose,
  onCompleted,
}: AssistantIntroExperienceProps) {
  const settings = useSettingsStore((s) => s.settings);
  const completeAssistantIntro = useSettingsStore((s) => s.completeAssistantIntro);

  const [phase, setPhase] = useState<IntroPhase>('intro');
  const [nickname, setNickname] = useState(settings.displayName || '');
  const [jobRole, setJobRole] = useState(settings.userProfile?.jobRole || '');
  const [selectedGoals, setSelectedGoals] = useState<string[]>(
    settings.userProfile?.goals || []
  );
  const [customGoal, setCustomGoal] = useState('');

  // API setup quick-connect state
  const [selectedProvider, setSelectedProvider] = useState<CloudProviderId>('gemini');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [connectingApi, setConnectingApi] = useState(false);
  const [apiError, setApiError] = useState('');
  const [connectedProviders, setConnectedProviders] = useState<CloudProviderId[]>(() =>
    listConnectedProviderRecords().map((r) => r.meta.id)
  );
  const [ignitionStepIdx, setIgnitionStepIdx] = useState(0);

  const featureHighlights = useMemo(() => getLatestCozelFeatureHighlights(), []);

  useEffect(() => {
    if (!open) return;
    setPhase('intro');
    setNickname(settings.userProfile?.nickname || settings.displayName || '');
    setJobRole(settings.userProfile?.jobRole || '');
    setSelectedGoals(settings.userProfile?.goals || []);
    setCustomGoal('');
    setApiKeyInput('');
    setApiError('');
    setConnectedProviders(listConnectedProviderRecords().map((r) => r.meta.id));
    setIgnitionStepIdx(0);
  }, [open, settings.displayName, settings.userProfile]);

  const resolvedName = nickname.trim() || settings.displayName || 'Creator';

  // Ignition engine motion sequence -> transition to iPhone-style fullscreen welcome splash
  useEffect(() => {
    if (!open || phase !== 'ignition') return;
    setIgnitionStepIdx(0);
    const t1 = window.setTimeout(() => setIgnitionStepIdx(1), 750);
    const t2 = window.setTimeout(() => setIgnitionStepIdx(2), 1450);
    const t3 = window.setTimeout(() => {
      setPhase('welcome-splash');
    }, 2250);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [open, phase]);

  // Welcome splash saves user onboarding profile to DB + auto-closes cleanly
  useEffect(() => {
    if (!open || phase !== 'welcome-splash') return;
    const mergedGoals = customGoal.trim()
      ? Array.from(new Set([...selectedGoals, customGoal.trim()]))
      : selectedGoals;

    void completeAssistantIntro({
      nickname: resolvedName,
      jobRole: jobRole.trim(),
      goals: mergedGoals,
    });

    const autoCloseTimer = window.setTimeout(() => {
      onCompleted();
    }, 2600);

    return () => window.clearTimeout(autoCloseTimer);
  }, [open, phase, resolvedName, jobRole, selectedGoals, customGoal, completeAssistantIntro, onCompleted]);

  const toggleGoal = (goal: string) => {
    setSelectedGoals((prev) =>
      prev.includes(goal) ? prev.filter((g) => g !== goal) : [...prev, goal]
    );
  };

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

  if (!open) return null;

  const isFullscreenPhase = phase === 'ignition' || phase === 'welcome-splash';

  return (
    <AnimatePresence>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Mulai Cozel Assistant"
        className="fixed inset-0 z-[105] flex items-center justify-center p-4"
      >
        {/* Backdrop */}
        <motion.div
          key="backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          className={cn(
            'fixed inset-0',
            isFullscreenPhase
              ? 'bg-[var(--app-background)]'
              : 'bg-black/60 backdrop-blur-sm'
          )}
        />

        {phase === 'ignition' ? (
          /* Engine Power-On Motion Animation around Cozel Logo */
          <motion.div
            key="ignition"
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 1.05 }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 flex flex-col items-center justify-center text-center"
          >
            <div className="relative flex h-44 w-44 items-center justify-center">
              {/* Outer Pulsing Energy Wave */}
              <motion.div
                animate={{
                  scale: [0.85, 1.35, 1.55],
                  opacity: [0.55, 0.22, 0],
                }}
                transition={{
                  duration: 1.5,
                  repeat: Infinity,
                  ease: 'easeOut',
                }}
                className="absolute inset-0 rounded-full border-2 border-[var(--accent-color)]"
              />

              {/* Spinning Mechanical Turbine Arc */}
              <motion.div
                animate={{ rotate: 360 }}
                transition={{
                  duration: 1.25,
                  repeat: Infinity,
                  ease: 'linear',
                }}
                className="absolute inset-2 rounded-full border-2 border-transparent border-t-[var(--editorial-highlight)] border-r-[var(--accent-color)]/60"
              />

              {/* Counter-rotating Inner Ring */}
              <motion.div
                animate={{ rotate: -360 }}
                transition={{
                  duration: 2.1,
                  repeat: Infinity,
                  ease: 'linear',
                }}
                className="absolute inset-6 rounded-full border border-dashed border-[var(--border-color)]"
              />

              {/* Core Engine Logo Spring */}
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
              transition={{ duration: 0.3 }}
              className="mt-4 text-sm font-medium tracking-tight text-[var(--text-secondary)]"
            >
              {ignitionStepIdx === 0
                ? 'Menyalakan Cozel Engine...'
                : ignitionStepIdx === 1
                  ? `Mengenali preferensi ${resolvedName}...`
                  : 'Semua sistem siap.'}
            </motion.p>
          </motion.div>
        ) : phase === 'welcome-splash' ? (
          /* iPhone-Style Fullscreen Welcome Greeting Splash (auto-dismisses cleanly) */
          <motion.div
            key="welcome-splash"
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
              Ruang kerja Cozel kamu sudah siap. Ketuk di mana saja atau tunggu sebentar untuk langsung mulai.
            </motion.p>
          </motion.div>
        ) : (
          /* Interactive 3-Step Card (Intro -> Profile -> API Setup) */
          <motion.div
            key={phase}
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: -8 }}
            transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-primary)] shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-3 border-b border-[var(--border-color)] bg-[var(--surface-secondary)]/60 px-5 py-3.5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)]">
                  <BrandLogo className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--editorial-highlight)]">
                    Mulai Assistant • Langkah {phase === 'intro' ? '1' : phase === 'profile' ? '2' : '3'} / 3
                  </p>
                  <h2 className="text-sm font-bold text-[var(--text-primary)]">
                    {phase === 'intro'
                      ? 'Perkenalan Cozel Assistant'
                      : phase === 'profile'
                        ? 'Kenalan Dulu Sama Kamu'
                        : 'Hubungkan AI API Key'}
                  </h2>
                </div>
              </div>

              <button
                type="button"
                aria-label="Tutup onboarding assistant"
                onClick={onClose}
                className="rounded-xl p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="cs-scroller flex-1 space-y-4 overflow-y-auto p-5 text-xs">
              {phase === 'intro' ? (
                <>
                  <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--accent-soft)]/50 p-4 leading-relaxed">
                    <p className="text-sm font-semibold text-[var(--text-primary)]">
                      Halo {resolvedName}! Kenalin, aku Cozel Assistant ✨
                    </p>
                    <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
                      Aku adalah sahabat anak socmed yang dibuat oleh Kak Dinur untuk bantu kamu merencanakan ide, merangkai copywriting, sampai menyiapkan visual Carousel, Threads, dan LinkedIn dalam satu alur kerja yang rapi.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Fitur Terbaru yang Bisa Langsung Kamu Pakai
                    </p>
                    <div className="space-y-2">
                      {featureHighlights.map((item, idx) => (
                        <div
                          key={item.id}
                          className="flex items-start gap-2.5 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/55 p-3"
                        >
                          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent-color)] text-[10px] font-bold text-[var(--accent-foreground)]">
                            {idx + 1}
                          </span>
                          <div>
                            <p className="font-semibold text-[var(--text-primary)]">{item.title}</p>
                            <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                              {item.description}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              ) : phase === 'profile' ? (
                <>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Biar kita makin dekat saat ngobrol dan saran strategi Cozel pas buat kerjaanmu, kenalin dirimu sebentar ya:
                  </p>

                  <label className="block space-y-1.5">
                    <span className="font-semibold text-[var(--text-primary)]">
                      Nama panggilan kamu
                    </span>
                    <input
                      type="text"
                      value={nickname}
                      onChange={(e) => setNickname(e.target.value)}
                      placeholder="Mis. Dinur, Raka, Nadia..."
                      className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
                    />
                  </label>

                  <div className="space-y-2">
                    <span className="block font-semibold text-[var(--text-primary)]">
                      Pekerjaan / Role saat ini
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {JOB_ROLE_OPTIONS.map((role) => (
                        <button
                          key={role}
                          type="button"
                          onClick={() => setJobRole(role)}
                          className={cn(
                            'rounded-full border px-3 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                            jobRole === role
                              ? 'border-[var(--accent-color)] bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                              : 'border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          )}
                        >
                          {role}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={jobRole}
                      onChange={(e) => setJobRole(e.target.value)}
                      placeholder="Atau tulis role spesifikmu saat ini..."
                      className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
                    />
                  </div>

                  <div className="space-y-2">
                    <span className="block font-semibold text-[var(--text-primary)]">
                      Tujuan menggunakan Cozel (bisa pilih lebih dari 1)
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {GOAL_OPTIONS.map((goal) => {
                        const selected = selectedGoals.includes(goal);
                        return (
                          <button
                            key={goal}
                            type="button"
                            onClick={() => toggleGoal(goal)}
                            className={cn(
                              'inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                              selected
                                ? 'border-[var(--accent-color)] bg-[var(--accent-soft)] font-semibold text-[var(--text-primary)]'
                                : 'border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            )}
                          >
                            {selected ? <Check className="h-3 w-3 text-[var(--editorial-highlight)]" /> : null}
                            <span>{goal}</span>
                          </button>
                        );
                      })}
                    </div>
                    <input
                      type="text"
                      value={customGoal}
                      onChange={(e) => setCustomGoal(e.target.value)}
                      placeholder="Tujuan lainnya (opsional)..."
                      className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
                    />
                  </div>
                </>
              ) : (
                <>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Cozel mendukung mode gratis bawaan (*Built-in Cozel Agent*) sekaligus koneksi API langsung ke AI pilihanmu agar hasil strategi dan script jauh lebih tajam:
                  </p>

                  {/* Available Providers Badges */}
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Provider API yang Tersedia
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {CLOUD_PROVIDER_CATALOG.map((prov) => {
                        const isConn = connectedProviders.includes(prov.id);
                        return (
                          <span
                            key={prov.id}
                            className={cn(
                              'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px]',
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
                  <div className="space-y-2 rounded-2xl border border-[var(--editorial-highlight)]/40 bg-[var(--accent-soft)]/50 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                        <Sparkles className="h-3.5 w-3.5 text-[var(--editorial-highlight)]" />
                        Bingung cari API Token gratis? Cek TokenGratis.id
                      </span>
                      <a
                        href="https://tokengratis.id/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-color)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-foreground)] hover:opacity-90"
                      >
                        <span>Buka tokengratis.id</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                    <ol className="list-decimal space-y-1 pl-4 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                      <li>Buka <strong>https://tokengratis.id/</strong> dan pilih provider gratis yang tersedia (mis. Gemini / Groq / OpenRouter).</li>
                      <li>Salin API key yang diberikan dari panduan di situs tersebut.</li>
                      <li>Pilih provider di bawah, tempel key-nya lalu klik <strong>Hubungkan API</strong> (atau bisa dilewati &amp; diatur nanti lewat menu Settings).</li>
                    </ol>
                  </div>

                  {/* Quick Inline API Connect Box */}
                  <div className="space-y-2 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/60 p-3">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <select
                        aria-label="Pilih AI Provider"
                        value={selectedProvider}
                        onChange={(e) => {
                          setSelectedProvider(e.target.value as CloudProviderId);
                          setApiError('');
                        }}
                        className="rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-2 text-xs font-medium"
                      >
                        {CLOUD_PROVIDER_CATALOG.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>

                      <input
                        type="password"
                        value={apiKeyInput}
                        onChange={(e) => setApiKeyInput(e.target.value)}
                        placeholder={
                          CLOUD_PROVIDER_CATALOG.find((p) => p.id === selectedProvider)
                            ?.placeholder || 'Tempel API Key...'
                        }
                        className="sm:col-span-2 rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs"
                      />
                    </div>

                    {apiError ? (
                      <p className="text-[11px] font-medium text-[var(--danger-color)]">{apiError}</p>
                    ) : null}

                    <div className="flex items-center justify-end">
                      <Button
                        size="xs"
                        variant="outline"
                        disabled={connectingApi || !apiKeyInput.trim()}
                        onClick={() => void handleConnectKey()}
                      >
                        {connectingApi ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <KeyRound className="h-3.5 w-3.5" />
                        )}
                        <span>Hubungkan API</span>
                      </Button>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-color)] bg-[var(--surface-secondary)]/50 px-5 py-3">
              {phase === 'intro' ? (
                <>
                  <Button size="xs" variant="ghost" onClick={onClose}>
                    Nanti saja
                  </Button>
                  <Button size="sm" variant="primary" onClick={() => setPhase('profile')}>
                    <UserCheck className="h-3.5 w-3.5" />
                    <span>Kenalan Yuk</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </>
              ) : phase === 'profile' ? (
                <>
                  <Button size="xs" variant="ghost" onClick={() => setPhase('intro')}>
                    Kembali
                  </Button>
                  <Button size="sm" variant="primary" onClick={() => setPhase('api-setup')}>
                    <span>Lanjut Setup AI</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </>
              ) : (
                <>
                  <Button size="xs" variant="ghost" onClick={() => setPhase('profile')}>
                    Kembali
                  </Button>
                  <div className="flex items-center gap-2">
                    <Button size="xs" variant="outline" onClick={() => setPhase('ignition')}>
                      Lewati dulu
                    </Button>
                    <Button size="sm" variant="primary" onClick={() => setPhase('ignition')}>
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Hidupkan Cozel</span>
                    </Button>
                  </div>
                </>
              )}
            </div>
          </motion.div>
        )}
      </div>
    </AnimatePresence>
  );
}
