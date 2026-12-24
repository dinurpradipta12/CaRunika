import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ClipboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  HelpCircle,
  History,
  ImagePlus,
  Loader2,
  Sparkles,
  Trash2,
  TrendingUp,
  Upload,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { ProFeatureLockCard } from '@/components/monetization/ProFeatureLockCard';
import { useMonetizationStore } from '@/stores/useMonetizationStore';
import { InstagramIcon, LinkedInIcon, ThreadsIcon } from '@/components/common/PlatformIcons';
import { matchesActiveBrandScope } from '@/services/brands/brandVoiceService';
import {
  deleteAnalyticsAudit,
  listSavedAnalyticsAudits,
  saveAnalyticsAudit,
} from '@/services/analytics/analyticsStorageService';
import {
  evaluatePostMetrics,
  extractMetricsFromInsightScreenshot,
  parseAccountAnalyticsCsv,
  runPrePublishContentAudit,
  SAMPLE_ACCOUNT_ANALYTICS_CSV,
} from '@/services/analytics/contentAnalyticsEngine';
import { useBrandsStore } from '@/stores/useBrandsStore';
import { useProjectsStore } from '@/stores/useProjectsStore';
import { useToastStore } from '@/stores/useToastStore';
import type {
  AccountDashboardSummary,
  AnalyticsContentFormat,
  AnalyticsPlatform,
  ContentAuditDiagnostic,
  ContentPostMetrics,
  PrePublishAuditResult,
  SavedAnalyticsAuditRecord,
} from '@/types/analytics';
import { cn } from '@/utils/cn';

function downloadCsvFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

type AnalyticsTab = 'post' | 'account' | 'prepublish';

const PLATFORM_META: Array<{ id: AnalyticsPlatform; label: string }> = [
  { id: 'instagram', label: 'Instagram' },
  { id: 'threads', label: 'Threads' },
  { id: 'linkedin', label: 'LinkedIn' },
];

const FORMAT_OPTIONS: Array<{ id: AnalyticsContentFormat; label: string }> = [
  { id: 'carousel', label: 'Carousel' },
  { id: 'reels', label: 'Reels / Video' },
  { id: 'single', label: 'Single Post' },
  { id: 'threads', label: 'Threads' },
  { id: 'linkedin', label: 'LinkedIn Post' },
];

function PlatformIcon({ platform, className }: { platform: AnalyticsPlatform; className?: string }) {
  if (platform === 'threads') return <ThreadsIcon className={className} />;
  if (platform === 'linkedin') return <LinkedInIcon className={className} />;
  return <InstagramIcon className={className} />;
}

function handoffPromptToCreateHub(
  navigate: ReturnType<typeof useNavigate>,
  payload: {
    prompt: string;
    targetMode?: 'carousel' | 'threads' | 'linkedin';
    forceIdeation?: boolean;
  }
) {
  if (typeof window !== 'undefined' && window.sessionStorage) {
    window.sessionStorage.setItem('cozel_pending_audit_prompt_v1', JSON.stringify(payload));
  }
  navigate('/create');
}

export default function ContentAnalyticsPage() {
  const navigate = useNavigate();
  const pushToast = useToastStore((s) => s.pushToast);
  const projects = useProjectsStore((s) => s.projects);
  const loadProjects = useProjectsStore((s) => s.loadProjects);
  const activeBrandId = useBrandsStore((s) => s.activeBrandId);
  const isFreeRestricted = useMonetizationStore((s) => s.isFreeRestricted());

  const [activeTab, setActiveTab] = useState<AnalyticsTab>('post');
  const [savedAudits, setSavedAudits] = useState<SavedAnalyticsAuditRecord[]>([]);
  const [savingAudit, setSavingAudit] = useState(false);

  // Tab 1: Post Audit + AI Vision Screenshot state
  const [postMetrics, setPostMetrics] = useState<ContentPostMetrics>({
    title: '',
    platform: 'instagram',
    format: 'carousel',
    postUrl: '',
    caption: '',
    followers: 0,
    reach: 4200,
    nonFollowerReachPct: 18,
    impressions: 5100,
    likes: 112,
    comments: 7,
    saves: 34,
    shares: 12,
    profileVisits: 19,
    avgWatchSec: undefined,
  });
  const [screenshotDataUrl, setScreenshotDataUrl] = useState<string>('');
  const [extractingVision, setExtractingVision] = useState(false);
  const [visionStatusNote, setVisionStatusNote] = useState<string>('');
  const [aiNarrative, setAiNarrative] = useState<string>('');
  const [postDiagnostic, setPostDiagnostic] = useState<ContentAuditDiagnostic | null>(() =>
    evaluatePostMetrics({
      title: 'Contoh: Kenapa Reach Turun',
      platform: 'instagram',
      format: 'carousel',
      reach: 4200,
      nonFollowerReachPct: 18,
      likes: 112,
      comments: 7,
      saves: 34,
      shares: 12,
    })
  );

  // Tab 2: Account CSV Dashboard state
  const [csvRawText, setCsvRawText] = useState<string>('');
  const [csvDefaultPlatform, setCsvDefaultPlatform] = useState<AnalyticsPlatform>('instagram');
  const [accountSummary, setAccountSummary] = useState<AccountDashboardSummary | null>(null);
  const [csvWarnings, setCsvWarnings] = useState<string[]>([]);
  const [showCsvGuide, setShowCsvGuide] = useState<boolean>(true);

  // Tab 3: Pre-Publish Audit state
  const [prePlatform, setPrePlatform] = useState<AnalyticsPlatform>('instagram');
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [preTitle, setPreTitle] = useState<string>('5 Kesalahan Konten UMKM di 2026');
  const [preDraftText, setPreDraftText] = useState<string>(
    'Kenapa 80% konten UMKM sepi meski rajin upload tiap hari?\n\n1. Terlalu fokus promo fitur, lupa mengangkat masalah nyata audiens.\n2. Slide pertama tidak punya konflik atau angka spesifik.\n3. Tidak ada ajakan simpan/diskusi di akhir.\n\nSimpan checklist ini sebelum jadwalkan konten minggu depan!'
  );
  const [prePublishResult, setPrePublishResult] = useState<PrePublishAuditResult | null>(null);

  const screenshotInputRef = useRef<HTMLInputElement | null>(null);
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    setAccountSummary(null);
    setCsvRawText('');
    setCsvWarnings([]);
    setPrePublishResult(null);
    setSelectedProjectId('');
    void listSavedAnalyticsAudits(activeBrandId ?? null).then(setSavedAudits);
  }, [activeBrandId]);

  const activeProjects = useMemo(
    () =>
      projects.filter(
        (p) => p.status !== 'archived' && matchesActiveBrandScope(p.brandId, activeBrandId)
      ),
    [projects, activeBrandId]
  );

  const handleReadScreenshotFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      pushToast({
        title: 'Format gambar tidak didukung',
        description: 'Gunakan file PNG, JPG, atau WEBP screenshot Insights.',
        variant: 'error',
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (result) {
        setScreenshotDataUrl(result);
        setVisionStatusNote('Screenshot dimuat. Klik "Ekstrak dengan AI Vision" untuk membaca angka otomatis.');
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePasteScreenshot = (e: ClipboardEvent<HTMLDivElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const blob = item.getAsFile();
        if (blob) {
          handleReadScreenshotFile(blob);
          e.preventDefault();
          break;
        }
      }
    }
  };

  const handleRunVisionExtraction = async () => {
    if (!screenshotDataUrl) return;
    setExtractingVision(true);
    setVisionStatusNote('AI Vision sedang membaca angka di screenshot...');
    try {
      const res = await extractMetricsFromInsightScreenshot(screenshotDataUrl, postMetrics.platform);
      if (res.warning) {
        setVisionStatusNote(res.warning);
        pushToast({
          title: 'Ekstraksi AI Vision perlu perhatian',
          description: res.warning,
          variant: 'info',
        });
        return;
      }

      const merged: ContentPostMetrics = {
        ...postMetrics,
        ...res.metrics,
        title: res.metrics.title || postMetrics.title || 'Hasil Audit Screenshot',
      };
      setPostMetrics(merged);
      const diag = evaluatePostMetrics(merged);
      diag.aiNarrative = res.aiNarrative;
      setAiNarrative(res.aiNarrative || '');
      setPostDiagnostic(diag);
      // Immediately release transient screenshot from memory; never persist images to DB
      setScreenshotDataUrl('');
      if (screenshotInputRef.current) {
        screenshotInputRef.current.value = '';
      }
      setVisionStatusNote(
        `Berhasil diekstrak oleh ${res.providerUsed || 'AI Vision'}. Foto otomatis dihapus dari memori & tidak disimpan ke database.`
      );
      pushToast({
        title: 'Metrik screenshot berhasil dibaca',
        description: `Skor awal: ${diag.overallScore}/100 (Grade ${diag.grade}).`,
        variant: 'success',
      });
    } finally {
      setExtractingVision(false);
    }
  };

  const handleAnalyzePost = () => {
    const diag = evaluatePostMetrics(postMetrics);
    if (aiNarrative) diag.aiNarrative = aiNarrative;
    setPostDiagnostic(diag);
  };

  const handleAnalyzeCsv = (rawText: string, platformOverride = csvDefaultPlatform) => {
    setCsvRawText(rawText);
    const parsed = parseAccountAnalyticsCsv(rawText, platformOverride);
    setCsvWarnings(parsed.warnings);
    setAccountSummary(parsed.summary);
  };

  const handleCsvUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      if (text) {
        handleAnalyzeCsv(text);
        pushToast({
          title: 'CSV Analitik Akun diproses',
          description: file.name,
          variant: 'success',
        });
      }
    };
    reader.readAsText(file);
  };

  const handleRunPrePublishAudit = () => {
    const pickedProject = selectedProjectId
      ? activeProjects.find((p) => p.id === selectedProjectId)
      : undefined;

    const result = pickedProject
      ? runPrePublishContentAudit({
          platform: prePlatform,
          title: pickedProject.title,
          slides: pickedProject.slides.map((s) => ({
            headline: s.headline,
            body: s.body,
            supportingText: s.supportingText,
          })),
        })
      : runPrePublishContentAudit({
          platform: prePlatform,
          title: preTitle || 'Draft Konten Baru',
          rawText: preDraftText,
        });
    setPrePublishResult(result);
  };

  const handleSaveCurrentAudit = async (kind: SavedAnalyticsAuditRecord['kind']) => {
    setSavingAudit(true);
    try {
      let saved: SavedAnalyticsAuditRecord | null = null;
      if (kind === 'post-audit' && postDiagnostic) {
        saved = await saveAnalyticsAudit({
          brandId: activeBrandId ?? null,
          kind: 'post-audit',
          title: postMetrics.title.trim() || `Audit Post ${postMetrics.platform.toUpperCase()}`,
          platform: postMetrics.platform,
          overallScore: postDiagnostic.overallScore,
          postMetrics,
          diagnostic: postDiagnostic,
        });
      } else if (kind === 'account-csv' && accountSummary && accountSummary.totalPosts > 0) {
        saved = await saveAnalyticsAudit({
          brandId: activeBrandId ?? null,
          kind: 'account-csv',
          title: `Dashboard Akun (${accountSummary.totalPosts} post)`,
          platform: csvDefaultPlatform,
          overallScore: Math.min(100, Math.round(accountSummary.avgEngagementRatePct * 16)),
          accountSummary,
        });
      } else if (kind === 'pre-publish' && prePublishResult) {
        saved = await saveAnalyticsAudit({
          brandId: activeBrandId ?? null,
          kind: 'pre-publish',
          title: preTitle || 'Audit Pre-Publish',
          platform: prePlatform,
          overallScore: prePublishResult.overallScore,
          prePublish: prePublishResult,
        });
      }
      if (saved) {
        setSavedAudits((prev) => [saved!, ...prev]);
        pushToast({
          title: 'Hasil audit tersimpan',
          description: 'Tersimpan di riwayat akunmu & siap dibuka kembali.',
          variant: 'success',
        });
      }
    } finally {
      setSavingAudit(false);
    }
  };

  const handleLoadSavedAudit = (item: SavedAnalyticsAuditRecord) => {
    if (item.kind === 'post-audit' && item.postMetrics && item.diagnostic) {
      setPostMetrics(item.postMetrics);
      setPostDiagnostic(item.diagnostic);
      setAiNarrative(item.diagnostic.aiNarrative || '');
      setActiveTab('post');
    } else if (item.kind === 'account-csv' && item.accountSummary) {
      setCsvDefaultPlatform(item.platform);
      setAccountSummary(item.accountSummary);
      setActiveTab('account');
    } else if (item.kind === 'pre-publish' && item.prePublish) {
      setPrePlatform(item.platform);
      setPreTitle(item.title);
      setPrePublishResult(item.prePublish);
      setActiveTab('prepublish');
    }
  };

  const handleDeleteAudit = async (id: string) => {
    await deleteAnalyticsAudit(id);
    setSavedAudits((prev) => prev.filter((item) => item.id !== id));
  };

  if (isFreeRestricted) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <ProFeatureLockCard feature="analytics_page" />
      </div>
    );
  }

  return (
    <div className="w-full space-y-5 px-2 py-4 sm:px-3">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--editorial-highlight)]">
            Performance Loop • Zero Extra API Cost
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            Content &amp; Account Analytics
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[var(--text-secondary)]">
            Audit performa postingan lewat screenshot Insights, analisa dashboard CSV akun, dan skor kualitas draft sebelum publish.
          </p>
        </div>

        {/* Mode Switcher Tabs */}
        <div
          role="tablist"
          aria-label="Mode Analytics"
          className="inline-flex flex-wrap items-center gap-1 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-1 text-xs"
        >
          {(
            [
              ['post', 'Analisa Postingan', Sparkles],
              ['account', 'Dashboard Akun (CSV)', BarChart3],
              ['prepublish', 'Audit Sebelum Publish', ClipboardCheck],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              onClick={() => setActiveTab(id)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-medium transition-colors cs-focus cursor-pointer',
                activeTab === id
                  ? 'bg-[var(--surface-primary)] font-semibold text-[var(--text-primary)] shadow-2xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              )}
            >
              <Icon className="h-3.5 w-3.5 text-[var(--editorial-highlight)]" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </header>

      {/* TAB 1: Post Insights Audit + Screenshot Vision */}
      {activeTab === 'post' ? (
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left: Screenshot Vision & Metric Inputs */}
          <div className="space-y-4 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 lg:col-span-5">
            <div className="space-y-2">
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                1. Platform &amp; Format
              </span>
              <div className="flex flex-wrap gap-1.5">
                {PLATFORM_META.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() =>
                      setPostMetrics((prev) => ({
                        ...prev,
                        platform: p.id,
                        format: p.id === 'threads' ? 'threads' : p.id === 'linkedin' ? 'linkedin' : 'carousel',
                      }))
                    }
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                      postMetrics.platform === p.id
                        ? 'border-[var(--editorial-highlight)] bg-[var(--accent-soft)] font-semibold text-[var(--text-primary)]'
                        : 'border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-secondary)]'
                    )}
                  >
                    <PlatformIcon platform={p.id} className="h-3.5 w-3.5" />
                    <span>{p.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Screenshot Drop / Paste Area */}
            <div
              onPaste={handlePasteScreenshot}
              className="space-y-2 rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--surface-secondary)]/65 p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  Screenshot Insights (Opsional)
                </span>
                <input
                  ref={screenshotInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleReadScreenshotFile(file);
                    e.target.value = '';
                  }}
                />
                <Button size="xs" variant="outline" onClick={() => screenshotInputRef.current?.click()}>
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>Upload Gambar</span>
                </Button>
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">
                Upload atau tempel (<strong>Cmd/Ctrl+V</strong>) screenshot halaman Insights dari HP agar AI Vision membaca angkanya otomatis. Foto hanya diproses sementara di memori &amp; tidak disimpan ke database.
              </p>

              {screenshotDataUrl ? (
                <div className="space-y-2">
                  <img
                    src={screenshotDataUrl}
                    alt="Preview screenshot insights"
                    className="max-h-40 w-full rounded-xl border border-[var(--border-color)] object-contain bg-black/5"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="xs"
                      variant="primary"
                      disabled={extractingVision}
                      onClick={() => void handleRunVisionExtraction()}
                    >
                      {extractingVision ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      <span>{extractingVision ? 'Membaca Gambar...' : 'Ekstrak dengan AI Vision'}</span>
                    </Button>
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() => {
                        setScreenshotDataUrl('');
                        setVisionStatusNote('');
                      }}
                    >
                      Hapus
                    </Button>
                  </div>
                </div>
              ) : null}

              {visionStatusNote ? (
                <p className="text-[11px] leading-relaxed text-[var(--editorial-highlight)]">
                  {visionStatusNote}
                </p>
              ) : null}
            </div>

            {/* Post Identity & Numeric Metrics */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="block space-y-1 sm:col-span-2">
                <span className="text-[11px] font-medium text-[var(--text-secondary)]">Judul / Topik Post</span>
                <input
                  type="text"
                  value={postMetrics.title}
                  onChange={(e) => setPostMetrics((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Mis. Kenapa Reels Sepi Padahal Konten Bagus"
                  className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-[var(--text-secondary)]">Format</span>
                <select
                  value={postMetrics.format}
                  onChange={(e) =>
                    setPostMetrics((p) => ({ ...p, format: e.target.value as AnalyticsContentFormat }))
                  }
                  className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                >
                  {FORMAT_OPTIONS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-[var(--text-secondary)]">Reach (Jangkauan)</span>
                <input
                  type="number"
                  min={0}
                  value={postMetrics.reach}
                  onChange={(e) => setPostMetrics((p) => ({ ...p, reach: Number(e.target.value) || 0 }))}
                  className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-[var(--text-secondary)]">Non-Followers (%)</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={postMetrics.nonFollowerReachPct ?? ''}
                  onChange={(e) =>
                    setPostMetrics((p) => ({
                      ...p,
                      nonFollowerReachPct: e.target.value === '' ? undefined : Number(e.target.value),
                    }))
                  }
                  placeholder="Opsional (0-100)"
                  className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-[var(--text-secondary)]">Likes</span>
                <input
                  type="number"
                  min={0}
                  value={postMetrics.likes}
                  onChange={(e) => setPostMetrics((p) => ({ ...p, likes: Number(e.target.value) || 0 }))}
                  className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-[var(--text-secondary)]">Comments</span>
                <input
                  type="number"
                  min={0}
                  value={postMetrics.comments}
                  onChange={(e) => setPostMetrics((p) => ({ ...p, comments: Number(e.target.value) || 0 }))}
                  className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-[var(--text-secondary)]">Saves (Simpan)</span>
                <input
                  type="number"
                  min={0}
                  value={postMetrics.saves}
                  onChange={(e) => setPostMetrics((p) => ({ ...p, saves: Number(e.target.value) || 0 }))}
                  className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-[var(--text-secondary)]">Shares (Bagikan)</span>
                <input
                  type="number"
                  min={0}
                  value={postMetrics.shares}
                  onChange={(e) => setPostMetrics((p) => ({ ...p, shares: Number(e.target.value) || 0 }))}
                  className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                />
              </label>

              <label className="block space-y-1 sm:col-span-2">
                <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                  Materi / Caption Asli (Opsional — untuk bahan perbaikan AI)
                </span>
                <textarea
                  rows={2}
                  value={postMetrics.caption || ''}
                  onChange={(e) => setPostMetrics((p) => ({ ...p, caption: e.target.value }))}
                  placeholder="Tempel hook / teks postingan agar AI bisa merombak tepat sasaran..."
                  className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                />
              </label>
            </div>

            <Button size="sm" variant="primary" className="w-full" onClick={handleAnalyzePost}>
              <TrendingUp className="h-3.5 w-3.5" />
              <span>Analisa Performa Sekarang</span>
            </Button>
          </div>

          {/* Right: Diagnostic Scorecard & 1-Click Fix */}
          <div className="space-y-4 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 lg:col-span-7">
            {postDiagnostic ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-color)] pb-3">
                  <div className="flex items-center gap-3">
                    <div
                      className={cn(
                        'flex h-14 w-14 flex-col items-center justify-center rounded-2xl border font-bold',
                        postDiagnostic.overallScore >= 75
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700'
                          : postDiagnostic.overallScore >= 50
                            ? 'border-amber-500/40 bg-amber-500/10 text-amber-700'
                            : 'border-[var(--danger-color)]/40 bg-[var(--danger-soft)] text-[var(--danger-color)]'
                      )}
                    >
                      <span className="text-lg leading-none">{postDiagnostic.overallScore}</span>
                      <span className="mt-0.5 text-[10px]">Grade {postDiagnostic.grade}</span>
                    </div>
                    <div>
                      <h2 className="text-sm font-bold text-[var(--text-primary)]">
                        Hasil Diagnosa Konten
                      </h2>
                      <p className="text-xs text-[var(--text-muted)]">
                        Benchmark interaktif berbasis data Reach, Save, Share &amp; Distribusi Non-Follower.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={savingAudit}
                      onClick={() => void handleSaveCurrentAudit('post-audit')}
                    >
                      Simpan Audit
                    </Button>
                    <Button
                      size="xs"
                      variant="primary"
                      onClick={() =>
                        handoffPromptToCreateHub(navigate, {
                          prompt: postDiagnostic.rewritePrompt,
                          targetMode:
                            postMetrics.format === 'threads'
                              ? 'threads'
                              : postMetrics.format === 'linkedin'
                                ? 'linkedin'
                                : 'carousel',
                        })
                      }
                    >
                      <span>Perbaiki di Create Hub</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                {/* 4 KPI Strip */}
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-2.5">
                    <p className="text-[11px] text-[var(--text-muted)]">Engagement Rate</p>
                    <p className="mt-0.5 text-base font-bold text-[var(--text-primary)]">
                      {postDiagnostic.engagementRatePct}%
                    </p>
                  </div>
                  <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-2.5">
                    <p className="text-[11px] text-[var(--text-muted)]">Save Rate</p>
                    <p className="mt-0.5 text-base font-bold text-[var(--text-primary)]">
                      {postDiagnostic.saveRatePct}%
                    </p>
                  </div>
                  <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-2.5">
                    <p className="text-[11px] text-[var(--text-muted)]">Share Rate</p>
                    <p className="mt-0.5 text-base font-bold text-[var(--text-primary)]">
                      {postDiagnostic.shareRatePct}%
                    </p>
                  </div>
                  <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-2.5">
                    <p className="text-[11px] text-[var(--text-muted)]">Non-Followers</p>
                    <p className="mt-0.5 text-base font-bold text-[var(--text-primary)]">
                      {postDiagnostic.nonFollowerRatioPct !== undefined
                        ? `${postDiagnostic.nonFollowerRatioPct}%`
                        : '—'}
                    </p>
                  </div>
                </div>

                {postDiagnostic.aiNarrative ? (
                  <div className="rounded-xl border border-[var(--editorial-highlight)]/35 bg-[var(--accent-soft)] p-3 text-xs leading-relaxed text-[var(--text-primary)]">
                    <p className="mb-1 flex items-center gap-1.5 font-semibold text-[var(--editorial-highlight)]">
                      <Sparkles className="h-3.5 w-3.5" />
                      Catatan AI Vision
                    </p>
                    <p>{postDiagnostic.aiNarrative}</p>
                  </div>
                ) : null}

                {/* Root Causes */}
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[var(--text-primary)]">
                    Diagnosa Akar Masalah &amp; Langkah Perbaikan
                  </p>
                  <div className="space-y-2">
                    {postDiagnostic.rootCauses.map((rc) => (
                      <div
                        key={rc.id}
                        className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/70 p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[var(--text-primary)]">{rc.title}</span>
                          <Badge
                            tone={
                              rc.severity === 'critical'
                                ? 'danger'
                                : rc.severity === 'warning'
                                  ? 'warning'
                                  : 'success'
                            }
                          >
                            {rc.severity === 'critical'
                              ? 'Prioritas Tinggi'
                              : rc.severity === 'warning'
                                ? 'Perlu Optimasi'
                                : 'Sehat'}
                          </Badge>
                        </div>
                        <p className="mt-1 text-[11px] text-[var(--text-muted)]">{rc.evidence}</p>
                        <p className="mt-1.5 text-xs font-medium text-[var(--text-primary)]">
                          Solusi: {rc.fixAction}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                {postDiagnostic.strengths.length > 0 ? (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs">
                    <p className="font-semibold text-emerald-700">Yang Sudah Berjalan Baik:</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[var(--text-secondary)]">
                      {postDiagnostic.strengths.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* TAB 2: Account CSV Dashboard */}
      {activeTab === 'account' ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4">
            <div className="space-y-1">
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Import CSV Analitik Akun (Meta Business Suite / LinkedIn / Custom)
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Diproses 100% lokal &amp; gratis tanpa butuh izin OAuth API Meta. Pilih file CSV export akunmu atau uji dengan data contoh.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Platform default CSV"
                value={csvDefaultPlatform}
                onChange={(e) => setCsvDefaultPlatform(e.target.value as AnalyticsPlatform)}
                className="rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
              >
                {PLATFORM_META.map((p) => (
                  <option key={p.id} value={p.id}>
                    Default: {p.label}
                  </option>
                ))}
              </select>

              <input
                ref={csvInputRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={handleCsvUpload}
              />
              <Button size="sm" variant="primary" onClick={() => csvInputRef.current?.click()}>
                <Upload className="h-3.5 w-3.5" />
                <span>Upload CSV Akun</span>
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => handleAnalyzeCsv(SAMPLE_ACCOUNT_ANALYTICS_CSV)}
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Coba Data Contoh</span>
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  downloadCsvFile(
                    'cozel-account-analytics-template.csv',
                    SAMPLE_ACCOUNT_ANALYTICS_CSV
                  )
                }
              >
                <Download className="h-3.5 w-3.5" />
                <span>Template CSV</span>
              </Button>
              <Button
                size="sm"
                variant={showCsvGuide ? 'secondary' : 'ghost'}
                onClick={() => setShowCsvGuide((v) => !v)}
              >
                <HelpCircle className="h-3.5 w-3.5" />
                <span>{showCsvGuide ? 'Sembunyikan Panduan' : 'Panduan CSV'}</span>
              </Button>
            </div>
          </div>

          {showCsvGuide ? (
            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-[var(--text-primary)]">
                    CSV Apa yang Bisa Di-upload &amp; Di Mana Mendapatkannya?
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Ini adalah <strong>CSV riwayat performa postingan akun</strong> (bukan CSV isi slide carousel). Urutan kolom bebas selama nama header sesuai standar ekspor platform di bawah ini.
                  </p>
                </div>
                <Badge tone="neutral">Format: .CSV (UTF-8)</Badge>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {/* Card 1: Meta Business Suite */}
                <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/55 p-3 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-[var(--text-primary)]">
                    <InstagramIcon className="h-3.5 w-3.5 shrink-0" />
                    <span>1. Instagram (Meta Business Suite)</span>
                  </div>
                  <ol className="list-decimal space-y-1 pl-4 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    <li>
                      Buka <strong>business.facebook.com</strong> di browser desktop (pastikan akun IG sudah mode Business/Creator &amp; terhubung ke Page FB).
                    </li>
                    <li>
                      Masuk ke menu <strong>Insights</strong> (Statistik) → pilih tab <strong>Content</strong> (Konten).
                    </li>
                    <li>
                      Pilih rentang tanggal (misal 30 atau 90 hari terakhir), lalu klik <strong>Export data → Export as CSV</strong> di pojok kanan atas tabel.
                    </li>
                  </ol>
                </div>

                {/* Card 2: LinkedIn */}
                <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/55 p-3 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-[var(--text-primary)]">
                    <LinkedInIcon className="h-3.5 w-3.5 shrink-0" />
                    <span>2. LinkedIn Analytics</span>
                  </div>
                  <ol className="list-decimal space-y-1 pl-4 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    <li>
                      Di <strong>LinkedIn Profile / Company Page</strong>, buka menu <strong>Analytics → Post impressions</strong> (atau tab <strong>Content</strong> di Page Admin).
                    </li>
                    <li>
                      Klik tombol <strong>Export</strong> di kanan atas untuk mengunduh laporan performa postingan.
                    </li>
                    <li>
                      Jika file yang terunduh berformat <strong>.xlsx</strong>, buka di Excel / Google Sheets lalu pilih <strong>File → Download / Save As → CSV (.csv)</strong>.
                    </li>
                  </ol>
                </div>

                {/* Card 3: Threads & Rekap Manual */}
                <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/55 p-3 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-[var(--text-primary)]">
                    <ThreadsIcon className="h-3.5 w-3.5 shrink-0" />
                    <span>3. Threads / Rekap Excel Manual</span>
                  </div>
                  <ol className="list-decimal space-y-1 pl-4 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    <li>
                      Threads saat ini belum menyediakan tombol export CSV massal. Untuk analisa 1 post cepat, pakai tab <strong>Analisa Postingan</strong> &amp; tempel screenshot Insights.
                    </li>
                    <li>
                      Untuk rekap banyak post, klik tombol <strong>Template CSV</strong> di kanan atas lalu buka di Google Sheets atau Excel.
                    </li>
                    <li>
                      Isi data Reach, Likes, Comments, Saves, Shares, lalu simpan sebagai <strong>.CSV</strong> dan upload kembali ke sini.
                    </li>
                  </ol>
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/35 px-3 py-2 text-[11px] text-[var(--text-secondary)]">
                <strong className="text-[var(--text-primary)]">Kolom yang dibaca otomatis:</strong>{' '}
                <code className="rounded bg-[var(--surface-primary)] px-1 py-0.5 text-[10.5px]">Title / Caption / Judul</code>,{' '}
                <code className="rounded bg-[var(--surface-primary)] px-1 py-0.5 text-[10.5px]">Publish time / Tanggal</code>,{' '}
                <code className="rounded bg-[var(--surface-primary)] px-1 py-0.5 text-[10.5px]">Post type / Format</code> (Carousel, Reels, Threads, LinkedIn),{' '}
                <code className="rounded bg-[var(--surface-primary)] px-1 py-0.5 text-[10.5px]">Reach / Accounts reached</code>,{' '}
                <code className="rounded bg-[var(--surface-primary)] px-1 py-0.5 text-[10.5px]">Impressions / Views</code>,{' '}
                <code className="rounded bg-[var(--surface-primary)] px-1 py-0.5 text-[10.5px]">Likes</code>,{' '}
                <code className="rounded bg-[var(--surface-primary)] px-1 py-0.5 text-[10.5px]">Comments</code>,{' '}
                <code className="rounded bg-[var(--surface-primary)] px-1 py-0.5 text-[10.5px]">Saves</code>, dan{' '}
                <code className="rounded bg-[var(--surface-primary)] px-1 py-0.5 text-[10.5px]">Shares</code>.
              </div>
            </div>
          ) : null}

          {csvWarnings.length > 0 ? (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800">
              {csvWarnings.join(' ')}
            </div>
          ) : null}

          {accountSummary && accountSummary.totalPosts > 0 ? (
            <div className="space-y-4">
              {/* Summary Metrics */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-3">
                  <p className="text-[11px] text-[var(--text-muted)]">Total Post Dianalisa</p>
                  <p className="mt-1 text-xl font-bold text-[var(--text-primary)]">
                    {accountSummary.totalPosts}
                  </p>
                </div>
                <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-3">
                  <p className="text-[11px] text-[var(--text-muted)]">Rata-rata Reach</p>
                  <p className="mt-1 text-xl font-bold text-[var(--text-primary)]">
                    {accountSummary.avgReach.toLocaleString('id-ID')}
                  </p>
                </div>
                <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-3">
                  <p className="text-[11px] text-[var(--text-muted)]">Rata-rata ER%</p>
                  <p className="mt-1 text-xl font-bold text-[var(--text-primary)]">
                    {accountSummary.avgEngagementRatePct}%
                  </p>
                </div>
                <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-3">
                  <p className="text-[11px] text-[var(--text-muted)]">Rata-rata Save Rate</p>
                  <p className="mt-1 text-xl font-bold text-[var(--text-primary)]">
                    {accountSummary.avgSaveRatePct}%
                  </p>
                </div>
                <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-3">
                  <p className="text-[11px] text-[var(--text-muted)]">Waktu Terkuat</p>
                  <p className="mt-1 text-sm font-bold text-[var(--text-primary)]">
                    {accountSummary.bestDayLabel} • {accountSummary.bestHourLabel}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                {/* Format Performance Breakdown */}
                <div className="space-y-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 lg:col-span-5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    Performa per Format Konten
                  </h3>
                  <div className="space-y-2.5">
                    {accountSummary.formatBreakdown.map((item) => {
                      const maxReach = Math.max(
                        1,
                        ...accountSummary.formatBreakdown.map((f) => f.avgReach)
                      );
                      const widthPct = Math.max(10, Math.round((item.avgReach / maxReach) * 100));
                      return (
                        <div key={item.format} className="space-y-1 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold uppercase text-[var(--text-primary)]">
                              {item.format} ({item.count})
                            </span>
                            <span className="text-[11px] text-[var(--text-muted)]">
                              {item.avgReach.toLocaleString('id-ID')} reach • ER {item.avgEngagementRatePct}%
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-secondary)]">
                            <div
                              className="h-full rounded-full bg-[var(--editorial-highlight)]"
                              style={{ width: `${widthPct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="space-y-1.5 border-t border-[var(--border-color)] pt-3">
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      Rekomendasi Strategi Akun:
                    </p>
                    <ul className="list-disc space-y-1 pl-4 text-xs text-[var(--text-secondary)]">
                      {accountSummary.recommendations.map((rec) => (
                        <li key={rec}>{rec}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={savingAudit}
                      onClick={() => void handleSaveCurrentAudit('account-csv')}
                    >
                      Simpan Dashboard
                    </Button>
                    <Button
                      size="xs"
                      variant="primary"
                      onClick={() =>
                        handoffPromptToCreateHub(navigate, {
                          forceIdeation: true,
                          prompt: `/ideation\nBuat Content Ideation 100+ ide baru berdasarkan data performa akunku: format pemenang ${accountSummary.formatBreakdown[0]?.format || 'Carousel'} (avg Reach ${accountSummary.avgReach}, avg ER ${accountSummary.avgEngagementRatePct}%), top konten: "${accountSummary.topPosts[0]?.title || '-'}".`,
                        })
                      }
                    >
                      <span>Turunkan ke Ideation</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                {/* Top vs Bottom Posts */}
                <div className="space-y-4 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 lg:col-span-7">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                      Top 5 Konten Terbaik (Layak Direplikasi / Repurpose)
                    </h3>
                    <div className="mt-2 space-y-1.5">
                      {accountSummary.topPosts.map((post, idx) => (
                        <div
                          key={post.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/70 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-semibold text-[var(--text-primary)]">
                              #{idx + 1} {post.title}
                            </p>
                            <p className="text-[11px] text-[var(--text-muted)]">
                              {post.format.toUpperCase()} • {post.reach.toLocaleString('id-ID')} reach •{' '}
                              {post.saves} saves • ER {post.engagementRatePct}%
                            </p>
                          </div>
                          <Button
                            size="xs"
                            variant="outline"
                            onClick={() =>
                              handoffPromptToCreateHub(navigate, {
                                targetMode:
                                  post.format === 'threads'
                                    ? 'threads'
                                    : post.format === 'linkedin'
                                      ? 'linkedin'
                                      : 'carousel',
                                prompt: `Buatkan seri lanjutan / angle baru dari konten terbaikku "${post.title}" (format pemenang: ${post.format}, mencetak ${post.reach} reach dan ${post.saves} saves).`,
                              })
                            }
                          >
                            Buat Sekuel
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                      Performa Terendah (Perlu Perbaikan Hook / Topik)
                    </h3>
                    <div className="mt-2 space-y-1.5">
                      {accountSummary.bottomPosts.slice(0, 3).map((post) => (
                        <div
                          key={post.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/40 px-3 py-1.5 text-xs"
                        >
                          <span className="truncate font-medium text-[var(--text-primary)]">{post.title}</span>
                          <span className="shrink-0 text-[11px] text-[var(--text-muted)]">
                            {post.reach.toLocaleString('id-ID')} reach • ER {post.engagementRatePct}%
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--surface-primary)] p-8 text-center">
              <BarChart3 className="mx-auto h-7 w-7 text-[var(--text-muted)]" />
              <p className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
                Belum Ada CSV Akun yang Dimuat
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Klik <strong>Coba Data Contoh</strong> di kanan atas untuk langsung melihat dashboard analitik akun.
              </p>
              {csvRawText ? null : (
                <div className="mt-3">
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => handleAnalyzeCsv(SAMPLE_ACCOUNT_ANALYTICS_CSV)}
                  >
                    Muat Data Contoh Sekarang
                  </Button>
                </div>
              )}
            </div>
          )}
        </section>
      ) : null}

      {/* TAB 3: Pre-Publish Audit */}
      {activeTab === 'prepublish' ? (
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 lg:col-span-6">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Audit Draft Sebelum Posting
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Pilih deck yang sudah tersimpan di <strong>Decks</strong> atau tempel draft teks untuk mengecek Hook, keterbacaan, dan kejelasan CTA sebelum diposting.
            </p>

            <div className="flex flex-wrap gap-1.5">
              {PLATFORM_META.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPrePlatform(p.id)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium cursor-pointer',
                    prePlatform === p.id
                      ? 'border-[var(--editorial-highlight)] bg-[var(--accent-soft)] font-semibold text-[var(--text-primary)]'
                      : 'border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-secondary)]'
                  )}
                >
                  <PlatformIcon platform={p.id} className="h-3.5 w-3.5" />
                  <span>{p.label}</span>
                </button>
              ))}
            </div>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                Ambil dari Decks Tersimpan (Opsional)
              </span>
              <select
                value={selectedProjectId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedProjectId(id);
                  const found = activeProjects.find((p) => p.id === id);
                  if (found) {
                    setPreTitle(found.title);
                    if (/thread/i.test(found.platform)) setPrePlatform('threads');
                    else if (/linkedin/i.test(found.platform)) setPrePlatform('linkedin');
                    else setPrePlatform('instagram');
                  }
                }}
                className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
              >
                <option value="">— Tulis / Tempel Draft Manual —</option>
                {activeProjects.map((proj) => (
                  <option key={proj.id} value={proj.id}>
                    {proj.title} ({proj.platform} • {proj.slides.length} slide/bagian)
                  </option>
                ))}
              </select>
            </label>

            {!selectedProjectId ? (
              <>
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[var(--text-secondary)]">Judul Draft</span>
                  <input
                    type="text"
                    value={preTitle}
                    onChange={(e) => setPreTitle(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                    Isi Draft (Baris 1 akan dinilai sebagai Hook)
                  </span>
                  <textarea
                    rows={6}
                    value={preDraftText}
                    onChange={(e) => setPreDraftText(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-2 text-xs text-[var(--text-primary)]"
                  />
                </label>
              </>
            ) : null}

            <Button size="sm" variant="primary" className="w-full" onClick={handleRunPrePublishAudit}>
              <ClipboardCheck className="h-3.5 w-3.5" />
              <span>Jalankan Audit Pre-Publish</span>
            </Button>
          </div>

          <div className="space-y-4 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 lg:col-span-6">
            {prePublishResult ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] pb-3">
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                      Skor Kesiapan Publish
                    </p>
                    <p className="text-2xl font-bold text-[var(--text-primary)]">
                      {prePublishResult.overallScore} / 100
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={savingAudit}
                      onClick={() => void handleSaveCurrentAudit('pre-publish')}
                    >
                      Simpan Audit
                    </Button>
                    <Button
                      size="xs"
                      variant="primary"
                      onClick={() =>
                        handoffPromptToCreateHub(navigate, {
                          prompt: prePublishResult.rewritePrompt,
                          targetMode:
                            prePlatform === 'threads'
                              ? 'threads'
                              : prePlatform === 'linkedin'
                                ? 'linkedin'
                                : 'carousel',
                        })
                      }
                    >
                      <span>Optimalkan di Create Hub</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-2.5">
                    <p className="text-[11px] text-[var(--text-muted)]">Hook Score</p>
                    <p className="text-base font-bold text-[var(--text-primary)]">{prePublishResult.hookScore}</p>
                  </div>
                  <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-2.5">
                    <p className="text-[11px] text-[var(--text-muted)]">Readability</p>
                    <p className="text-base font-bold text-[var(--text-primary)]">{prePublishResult.readabilityScore}</p>
                  </div>
                  <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-2.5">
                    <p className="text-[11px] text-[var(--text-muted)]">CTA Score</p>
                    <p className="text-base font-bold text-[var(--text-primary)]">{prePublishResult.ctaScore}</p>
                  </div>
                </div>

                <div className="space-y-2">
                  {prePublishResult.checks.map((chk) => (
                    <div
                      key={chk.id}
                      className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/70 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                          {chk.status === 'pass' ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                          )}
                          {chk.label}
                        </span>
                        <Badge
                          tone={chk.status === 'pass' ? 'success' : chk.status === 'warn' ? 'warning' : 'danger'}
                        >
                          {chk.status === 'pass' ? 'Lolos' : chk.status === 'warn' ? 'Perhatikan' : 'Perbaiki'}
                        </Badge>
                      </div>
                      <p className="mt-1 text-[11px] text-[var(--text-muted)]">{chk.detail}</p>
                      {chk.suggestion ? (
                        <p className="mt-1 text-xs font-medium text-[var(--text-primary)]">
                          Saran: {chk.suggestion}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="flex h-full min-h-[220px] flex-col items-center justify-center text-center">
                <ClipboardCheck className="h-7 w-7 text-[var(--text-muted)]" />
                <p className="mt-2 text-xs font-semibold text-[var(--text-primary)]">
                  Klik &ldquo;Jalankan Audit Pre-Publish&rdquo; untuk menilai kekuatan draft sebelum tayang.
                </p>
              </div>
            )}
          </div>
        </section>
      ) : null}

      {/* Saved Audit History */}
      {savedAudits.length > 0 ? (
        <section className="space-y-2.5 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[var(--editorial-highlight)]" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Riwayat Audit Tersimpan ({savedAudits.length})
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {savedAudits.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] px-3 py-2 text-xs"
              >
                <button
                  type="button"
                  onClick={() => handleLoadSavedAudit(item)}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <p className="truncate font-semibold text-[var(--text-primary)]">{item.title}</p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {item.platform.toUpperCase()} • Skor {item.overallScore} •{' '}
                    {new Date(item.updatedAt).toLocaleDateString('id-ID')}
                  </p>
                </button>
                <button
                  type="button"
                  aria-label={`Hapus audit ${item.title}`}
                  onClick={() => void handleDeleteAudit(item.id)}
                  className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger-color)] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
