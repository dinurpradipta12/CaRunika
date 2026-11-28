import { useEffect, useId, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  KeyRound,
  Palette,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { BrandLogo } from '@/components/common/BrandLogo';
import { Button } from '@/components/common/Button';
import { listConnectedProviderRecords } from '@/services/ai/byokStorage';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { cn } from '@/utils/cn';

const SETUP_TUTORIAL_STORAGE_KEY = 'cozel_setup_tutorial_v1';

interface TutorialStep {
  id: 'api' | 'profile' | 'skills' | 'export';
  badge: string;
  title: string;
  description: string;
  highlights: string[];
  actionLabel: string;
  settingsTab: 'ai-sync' | 'profile' | 'export';
  icon: typeof KeyRound;
}

const TUTORIAL_STEPS: TutorialStep[] = [
  {
    id: 'api',
    badge: 'Langkah 1 • API & AI Provider',
    title: 'Hubungkan API Key AI',
    description:
      'Masukkan API key pribadi Anda (Google Gemini, OpenAI, Claude, Groq, DeepSeek, dan lainnya) agar Cozel Agent bisa langsung menulis naskah dan strategi carousel. Semua key disimpan aman secara lokal di browser Anda.',
    highlights: [
      'Pilih provider lalu tempel API key Anda & klik Hubungkan',
      'Bisa hubungkan banyak provider sekaligus dan ganti kapan saja',
      'Tetap bisa memakai Prompt Mode gratis jika belum memakai API key',
    ],
    actionLabel: 'Atur API Key',
    settingsTab: 'ai-sync',
    icon: KeyRound,
  },
  {
    id: 'profile',
    badge: 'Langkah 2 • Tampilan & Identitas',
    title: 'Profil & Tema Tampilan',
    description:
      'Atur nama panggilan Anda untuk watermark/footer default serta pilih tema ruang kerja yang paling nyaman (Light, Dark, Soft White, Pastel, atau Custom Colors).',
    highlights: [
      'Sesuaikan Display Name untuk sapaan & identitas creator',
      'Pilih preset tema atau racik palet warna Custom Anda sendiri',
      'Pengaturan tersimpan otomatis di workspace lokal Anda',
    ],
    actionLabel: 'Buka Profil & Tema',
    settingsTab: 'profile',
    icon: Palette,
  },
  {
    id: 'skills',
    badge: 'Langkah 3 • Kecerdasan Konten',
    title: 'Atur Role AI & Skill Prompt',
    description:
      'Tentukan peran AI (Content Strategist, Brand Storyteller, Edukator, dll.) dan aktifkan atau unggah file SKILL.md khusus agar gaya tulisan AI terasa manusiawi & bebas AI slop.',
    highlights: [
      'Kelola & unggah custom SKILL.md langsung di tab AI & Sync',
      'Pilih mode kerja AI (API Mode atau Prompt Mode gratis)',
      'Ganti Role & Model AI langsung dari panel chat kapan saja',
    ],
    actionLabel: 'Kelola Skill & Mode AI',
    settingsTab: 'ai-sync',
    icon: UserCheck,
  },
  {
    id: 'export',
    badge: 'Langkah 4 • Output & Keamanan Data',
    title: 'Preferensi Export & Backup',
    description:
      'Tentukan format export bawaan (ZIP, PNG, JPG, PDF), kualitas gambar, serta ekspor/pulihkan backup workspace dalam format JSON agar seluruh deck Anda tetap aman.',
    highlights: [
      'Export 1-klik ke ZIP (multi-slide), PNG, JPG, atau PDF',
      'Atur kualitas JPG dan sertakan file proyek JSON di dalam ZIP',
      'Unduh backup lokal berkala atau aktifkan Cloud Sync di tab AI & Sync',
    ],
    actionLabel: 'Atur Export & Backup',
    settingsTab: 'export',
    icon: Download,
  },
];

function isTutorialDismissed(): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    return window.localStorage.getItem(SETUP_TUTORIAL_STORAGE_KEY) === 'done';
  } catch {
    return false;
  }
}

function markTutorialDismissed(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(SETUP_TUTORIAL_STORAGE_KEY, 'done');
  } catch {
    // Ignore storage quota errors
  }
}

export function SetupTutorialModal() {
  const settings = useSettingsStore((s) => s.settings);
  const hydrated = useSettingsStore((s) => s.hydrated);

  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [connectedCount, setConnectedCount] = useState(() => listConnectedProviderRecords().length);

  useEffect(() => {
    const syncKeys = () => setConnectedCount(listConnectedProviderRecords().length);
    window.addEventListener('carousel:ai-keys-updated', syncKeys);
    return () => window.removeEventListener('carousel:ai-keys-updated', syncKeys);
  }, []);

  useEffect(() => {
    const onOpenTutorial = () => {
      setStepIndex(0);
      setConnectedCount(listConnectedProviderRecords().length);
      setOpen(true);
    };
    window.addEventListener('carousel:open-setup-tutorial', onOpenTutorial);
    return () => window.removeEventListener('carousel:open-setup-tutorial', onOpenTutorial);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    if (settings.onboardingCompleted && !isTutorialDismissed()) {
      setConnectedCount(listConnectedProviderRecords().length);
      setOpen(true);
    }
  }, [hydrated, settings.onboardingCompleted]);

  if (!open) return null;

  const step = TUTORIAL_STEPS[stepIndex] || TUTORIAL_STEPS[0];
  const StepIcon = step.icon;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TUTORIAL_STEPS.length - 1;

  const handleDismiss = () => {
    markTutorialDismissed();
    setOpen(false);
  };

  const handleOpenSettingsStep = () => {
    markTutorialDismissed();
    setOpen(false);
    window.dispatchEvent(
      new CustomEvent('carousel:open-settings', { detail: { tab: step.settingsTab } })
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 px-4 py-6 backdrop-blur-xs transition-opacity"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-3xl border border-[var(--border-color)] bg-[var(--surface-primary)] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-color)] bg-[var(--surface-secondary)] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-1.5">
              <BrandLogo className="h-full w-full" />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--editorial-highlight)]">
                Panduan Setup Awal Cozel
              </p>
              <h2 id={titleId} className="text-sm font-bold text-[var(--text-primary)]">
                Siapkan Workspace Sebelum Mulai Berkarya
              </h2>
            </div>
          </div>
          <button
            type="button"
            aria-label="Tutup panduan setup"
            onClick={handleDismiss}
            className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-primary)] hover:text-[var(--text-primary)] cs-focus cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Stepper Pills & Progress Bar */}
        <div className="border-b border-[var(--border-color)] px-5 py-3 space-y-2.5">
          <div className="grid grid-cols-4 gap-1.5">
            {TUTORIAL_STEPS.map((item, idx) => {
              const active = idx === stepIndex;
              const passed = idx < stepIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStepIndex(idx)}
                  className={cn(
                    'flex items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-medium transition-colors cs-focus cursor-pointer',
                    active
                      ? 'border-[var(--accent-color)] bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                      : passed
                        ? 'border-[var(--editorial-highlight)]/40 bg-[var(--accent-soft)] text-[var(--text-primary)]'
                        : 'border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]'
                  )}
                >
                  <span>{idx + 1}.</span>
                  <span className="truncate">
                    {item.id === 'api'
                      ? 'API Key'
                      : item.id === 'profile'
                        ? 'Tema'
                        : item.id === 'skills'
                          ? 'AI & Skill'
                          : 'Export'}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-secondary)]">
            <div
              className="h-full rounded-full bg-[var(--accent-color)] transition-all duration-300"
              style={{ width: `${((stepIndex + 1) / TUTORIAL_STEPS.length) * 100}%` }}
            />
          </div>
        </div>

        {/* Active Step Content */}
        <div className="space-y-4 px-5 py-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--editorial-highlight)]">
              <Sparkles className="h-3.5 w-3.5" />
              {step.badge}
            </span>

            {step.id === 'api' ? (
              <Badge tone={connectedCount > 0 ? 'success' : 'warning'}>
                {connectedCount > 0
                  ? `${connectedCount} Provider Terhubung`
                  : 'Belum Ada API Key'}
              </Badge>
            ) : null}
          </div>

          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--editorial-highlight)]">
              <StepIcon className="h-5 w-5" />
            </span>
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-[var(--text-primary)]">{step.title}</h3>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{step.description}</p>
            </div>
          </div>

          <ul className="space-y-2 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-3.5 text-xs text-[var(--text-primary)]">
            {step.highlights.map((point) => (
              <li key={point} className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--editorial-highlight)]" />
                <span>{point}</span>
              </li>
            ))}
          </ul>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--surface-secondary)]/60 px-3.5 py-2.5">
            <span className="text-[11px] text-[var(--text-secondary)]">
              Langsung buka menu pengaturan untuk langkah ini:
            </span>
            <Button size="sm" variant="primary" onClick={handleOpenSettingsStep}>
              <StepIcon className="h-3.5 w-3.5" />
              <span>{step.actionLabel}</span>
            </Button>
          </div>
        </div>

        {/* Footer Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-color)] bg-[var(--surface-secondary)] px-5 py-3.5">
          <button
            type="button"
            onClick={handleDismiss}
            className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--text-muted)] hover:bg-[var(--surface-primary)] hover:text-[var(--text-primary)] cs-focus cursor-pointer"
          >
            Lewati
          </button>

          <div className="flex items-center gap-2">
            {!isFirst ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Sebelumnya</span>
              </Button>
            ) : null}

            {!isLast ? (
              <Button
                size="sm"
                variant="primary"
                onClick={() => setStepIndex((i) => Math.min(TUTORIAL_STEPS.length - 1, i + 1))}
              >
                <span>Lanjut</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            ) : (
              <Button size="sm" variant="primary" onClick={handleDismiss}>
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Selesai &amp; Mulai</span>
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
