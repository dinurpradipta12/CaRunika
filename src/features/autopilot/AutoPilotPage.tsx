import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  BookOpen,
  Check,
  Download,
  ExternalLink,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Square,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { QuotaExceededBanner, UsageQuotaPill } from '@/components/common/UsageQuotaPill';
import { NeuralAgentMesh } from '@/features/autopilot/components/NeuralAgentMesh';
import { ShadowSlideCanvas } from '@/features/carousel-studio/components/ShadowSlideCanvas';
import { ManagedAiQuotaExceededError } from '@/services/ai/managedAiProxyClient';
import { blobToDataUrl, listVaultItems, selectBestPhotosForTopic } from '@/services/assets/assetVaultService';
import { db } from '@/services/storage/db';
import {
  loadAgentKnowledge,
  runAutoPilotPipeline,
  saveAgentKnowledge,
} from '@/services/autopilot/autopilotEngine';
import {
  analyzeReferenceStyle,
  applyStudioPreset,
  generateCarouselWithAi,
  listStudioPresets,
  loadStudioBrandKit,
  saveStudioDeck,
  type StudioSavedPreset,
} from '@/services/studio/carouselStudioEngine';
import { exportAllStudioSlidesZip } from '@/services/studio/studioExporter';
import type { AssetVaultItem } from '@/types/assetVault';
import {
  ALL_WEEKDAYS,
  type AutoPilotAgentId,
  type AutoPilotAgentKnowledge,
  type AutoPilotBrief,
  type AutoPilotNodeStatus,
  type AutoPilotQueueItem,
  type AutoPilotTerminalLog,
  type WeekdayId,
} from '@/types/autopilot';
import { STUDIO_PRESETS, type StudioAspectRatio, type StudioPresetId } from '@/types/carouselStudio';
import type { UserUsageStatus } from '@/types/managedAi';
import { cn } from '@/utils/cn';

const INITIAL_STATUSES: Record<AutoPilotAgentId, AutoPilotNodeStatus> = {
  orchestrator: 'idle',
  researcher: 'idle',
  strategist: 'idle',
  scriptwriter: 'idle',
  designer: 'idle',
};

export default function AutoPilotPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const refInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const logEndRef = useRef<HTMLDivElement | null>(null);

  const [vaultItems, setVaultItems] = useState<AssetVaultItem[]>([]);
  const [savedPresets, setSavedPresets] = useState<StudioSavedPreset[]>([]);
  const [selectedPresetId, setSelectedPresetId] = useState('');
  const [customFontCss, setCustomFontCss] = useState('');
  const [knowledge, setKnowledge] = useState<AutoPilotAgentKnowledge>(() => loadAgentKnowledge());
  const [showBriefModal, setShowBriefModal] = useState(false);
  const [showKnowledgeModal, setShowKnowledgeModal] = useState(false);

  const [brief, setBrief] = useState<AutoPilotBrief>({
    mainTopic: '',
    contentPillar: '',
    contentObjective: '',
    contentCount: 3,
    targetDays: ['Senin', 'Rabu', 'Jumat'],
    referenceText: '',
    audienceNotes: '',
    brandVoice: 'Santai conversational Indonesia, langsung ke inti, bebas basa-basi & klise AI.',
    referenceUrls: '',
    referenceStyle: null,
    referenceThumbUrls: [],
    aspectRatio: '4:5',
    presetId: 'editorial',
    customFontFamily: 'Instrument Serif',
    bodyFontFamily: 'Plus Jakarta Sans',
    customFontId: null,
    watermark: null,
    brandHandle: '',
    ecoMode: true,
  });

  const [statuses, setStatuses] = useState<Record<AutoPilotAgentId, AutoPilotNodeStatus>>(INITIAL_STATUSES);
  const [activePulse, setActivePulse] = useState<{ from: AutoPilotAgentId; to: AutoPilotAgentId } | null>(null);
  const [logs, setLogs] = useState<AutoPilotTerminalLog[]>([]);
  const [queue, setQueue] = useState<AutoPilotQueueItem[]>([]);
  const [running, setRunning] = useState(false);
  const [analyzingRef, setAnalyzingRef] = useState(false);
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);
  const [quotaError, setQuotaError] = useState<{ reason: string; usage: UserUsageStatus } | null>(null);
  const [totalRuns, setTotalRuns] = useState(0);
  const [runStartedAt, setRunStartedAt] = useState<number | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!running || !runStartedAt) return;
    const id = window.setInterval(() => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - runStartedAt) / 1000)));
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, runStartedAt]);

  const eventCounts = useMemo(() => {
    const counts: Partial<Record<AutoPilotAgentId, number>> = {};
    for (const entry of logs) {
      counts[entry.agent] = (counts[entry.agent] || 0) + 1;
    }
    return counts;
  }, [logs]);

  const logBreakdown = useMemo(() => {
    let success = 0;
    let warn = 0;
    let error = 0;
    for (const entry of logs) {
      if (entry.level === 'success') success += 1;
      else if (entry.level === 'warn') warn += 1;
      else if (entry.level === 'error') error += 1;
    }
    const total = Math.max(1, logs.length);
    return {
      success,
      warn,
      error,
      successPct: Math.round((success / total) * 100),
      warnPct: Math.round((warn / total) * 100),
      errorPct: Math.round((error / total) * 100),
    };
  }, [logs]);

  const formattedDuration = useMemo(() => {
    const hrs = Math.floor(elapsedSec / 3600);
    const mins = Math.floor((elapsedSec % 3600) / 60);
    const secs = elapsedSec % 60;
    return [hrs, mins, secs].map((v) => String(v).padStart(2, '0')).join(':');
  }, [elapsedSec]);

  useEffect(() => {
    void listVaultItems().then(setVaultItems);
    void listStudioPresets().then(setSavedPresets);
    void db.fonts.toArray().then((fonts) => {
      const blocks: string[] = [];
      for (const f of fonts) {
        if (!f.dataUrl) continue;
        const fmt = f.format === 'woff2' ? 'woff2' : f.format === 'otf' ? 'opentype' : 'truetype';
        blocks.push(
          `@font-face { font-family: '${f.family}'; src: url('${f.dataUrl}') format('${fmt}'); font-weight: 100 900; font-display: swap; }`
        );
      }
      setCustomFontCss(blocks.join('\n'));
    });
    void loadStudioBrandKit().then((kit) => {
      setBrief((prev) => ({
        ...prev,
        referenceThumbUrls: prev.referenceThumbUrls.length > 0 ? prev.referenceThumbUrls : kit.refImages,
        referenceStyle: prev.referenceStyle ?? kit.refStyleToken,
        customFontFamily: kit.headingFontFamily || prev.customFontFamily,
        bodyFontFamily: kit.bodyFontFamily || prev.bodyFontFamily,
        customFontId: kit.customFontId ?? prev.customFontId ?? null,
        watermark: kit.watermark ?? prev.watermark ?? null,
        brandHandle: kit.brandHandle || prev.brandHandle || '',
        brandVoice: kit.brandNotes || prev.brandVoice,
        ecoMode: true,
      }));
    });
  }, []);

  // Prefill Brief automatically when sent from Ideation Library
  useEffect(() => {
    const incoming = (location.state as {
      fromIdeation?: {
        topic?: string;
        pillar?: string;
        objective?: string;
        referenceText?: string;
      };
    } | null)?.fromIdeation;
    if (!incoming) return;
    setBrief((prev) => ({
      ...prev,
      mainTopic: incoming.topic || prev.mainTopic,
      contentPillar: incoming.pillar || prev.contentPillar,
      contentObjective: incoming.objective || prev.contentObjective,
      referenceText: incoming.referenceText || prev.referenceText,
    }));
    setShowBriefModal(true);
  }, [location.state]);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs.length]);

  const toggleDay = (day: WeekdayId) => {
    setBrief((prev) => {
      const exists = prev.targetDays.includes(day);
      const rawNext = exists ? prev.targetDays.filter((d) => d !== day) : [...prev.targetDays, day];
      const nextDays = rawNext.length > 0 ? rawNext : [day];
      return {
        ...prev,
        targetDays: nextDays,
        contentCount: nextDays.length,
      };
    });
  };

  const handleUploadRefImages = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    const urls: string[] = [];
    for (const file of files.slice(0, 5)) {
      if (!file.type.startsWith('image/')) continue;
      urls.push(await blobToDataUrl(file));
    }
    if (urls.length > 0) {
      setBrief((prev) => ({ ...prev, referenceThumbUrls: [...prev.referenceThumbUrls, ...urls].slice(0, 5) }));
    }
  };

  const handleAnalyzeStyle = async () => {
    if (brief.referenceThumbUrls.length === 0) return;
    setAnalyzingRef(true);
    setQuotaError(null);
    try {
      const { token } = await analyzeReferenceStyle(brief.referenceThumbUrls, brief.mainTopic);
      setBrief((prev) => ({ ...prev, referenceStyle: token }));
    } catch (err) {
      if (err instanceof ManagedAiQuotaExceededError) {
        setQuotaError({ reason: err.reason, usage: err.usage });
      }
    } finally {
      setAnalyzingRef(false);
    }
  };

  const handleStartRun = useCallback(async () => {
    if (!brief.mainTopic.trim() || running) return;
    setShowBriefModal(false);
    setQuotaError(null);
    setLogs([]);
    setQueue([]);
    setStatuses(INITIAL_STATUSES);
    setActivePulse(null);

    const controller = new AbortController();
    abortRef.current = controller;
    setTotalRuns((n) => n + 1);
    setRunStartedAt(Date.now());
    setElapsedSec(0);
    setRunning(true);

    try {
      await runAutoPilotPipeline({
        brief,
        knowledge,
        vaultItems,
        signal: controller.signal,
        callbacks: {
          onNodeStatus: (agent, status) => setStatuses((prev) => ({ ...prev, [agent]: status })),
          onPulse: (from, to) => setActivePulse({ from, to }),
          onLog: (entry) => setLogs((prev) => [...prev, entry]),
          onQueueItem: (item) =>
            setQueue((prev) =>
              prev.some((q) => q.id === item.id)
                ? prev.map((q) => (q.id === item.id ? item : q))
                : [...prev, item]
            ),
          onResearchSummary: () => {},
        },
      });
    } catch (err) {
      if (err instanceof ManagedAiQuotaExceededError) {
        setQuotaError({ reason: err.reason, usage: err.usage });
      } else if (err instanceof DOMException && err.name === 'AbortError') {
        setLogs((prev) => [
          ...prev,
          {
            id: `stop-${Date.now()}`,
            timestamp: new Date().toLocaleTimeString('id-ID'),
            agent: 'orchestrator',
            level: 'warn',
            message: 'Proses dihentikan oleh pengguna.',
          },
        ]);
      }
    } finally {
      setActivePulse(null);
      setRunning(false);
      abortRef.current = null;
    }
  }, [brief, knowledge, vaultItems, running]);

  const handleStopAndReset = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setRunning(false);
    setRunStartedAt(null);
    setElapsedSec(0);
    setActivePulse(null);
    setStatuses(INITIAL_STATUSES);
    setLogs([]);
    setQueue([]);
  };

  const handleRegenerateItem = async (item: AutoPilotQueueItem) => {
    if (!item.deck) return;
    setRegeneratingId(item.id);
    setQuotaError(null);
    try {
      const slideCount = item.deck.slides.length || 5;
      const photos = selectBestPhotosForTopic(vaultItems, item.subTopic, slideCount);
      const { deck } = await generateCarouselWithAi({
        topicOrScript: `${item.subTopic}\nAngle: ${item.angle}`,
        customTitle: item.subTopic,
        slideCount,
        aspectRatio: brief.aspectRatio,
        presetId: brief.presetId,
        headingFontFamily: brief.customFontFamily || brief.referenceStyle?.headingFontHint,
        bodyFontFamily: brief.bodyFontFamily || brief.referenceStyle?.bodyFontHint,
        customFontId: brief.customFontId,
        watermark: brief.watermark,
        brandHandle: brief.brandHandle,
        brandNotes: brief.brandVoice,
        referenceStyle: brief.referenceStyle,
        vaultItems,
        selectedAssetIds: photos.map((p) => p.id),
        isAutoPilotItem: true,
      });
      const syncedDeck = {
        ...deck,
        source: 'carousel-agent' as const,
        pipelineStage: item.deck.pipelineStage || ('client_review' as const),
        scheduledDate: item.deck.scheduledDate,
        scheduledDayLabel: item.deck.scheduledDayLabel || item.dayLabel,
      };
      await saveStudioDeck(syncedDeck);
      setQueue((prev) =>
        prev.map((q) => (q.id === item.id ? { ...q, deck: syncedDeck, caption: syncedDeck.caption } : q))
      );
    } catch (err) {
      if (err instanceof ManagedAiQuotaExceededError) {
        setQuotaError({ reason: err.reason, usage: err.usage });
      }
    } finally {
      setRegeneratingId(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1520px] space-y-4 px-4 py-4 sm:px-6">
      {/* Command Center Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span
              className={cn(
                'h-2.5 w-2.5 rounded-full',
                running ? 'animate-pulse bg-[var(--editorial-highlight)]' : 'bg-[var(--success-color)]'
              )}
            />
            <h1 className="text-sm font-bold tracking-wider uppercase text-[var(--text-primary)]">
              Carousel Agent Monitor
            </h1>
          </div>
          <span className="font-mono text-xs font-semibold text-[var(--text-secondary)]">
            {formattedDuration}
          </span>
          <UsageQuotaPill />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="xs" variant="outline" onClick={() => setShowKnowledgeModal(true)}>
            <BookOpen className="h-3.5 w-3.5" /> Knowledge
          </Button>
          <Button size="xs" variant="outline" onClick={() => setShowBriefModal(true)}>
            <Wand2 className="h-3.5 w-3.5" /> Brief &amp; Referensi
          </Button>
          {running ? (
            <Button size="xs" variant="outline" onClick={handleStopAndReset}>
              <Square className="h-3.5 w-3.5 fill-current" /> Stop &amp; Reset
            </Button>
          ) : (
            <>
              {queue.length > 0 ? (
                <Button size="xs" variant="outline" onClick={handleStopAndReset}>
                  <RotateCcw className="h-3.5 w-3.5" /> Reset
                </Button>
              ) : null}
              <Button
                size="xs"
                variant="primary"
                disabled={running}
                onClick={() => {
                  if (!brief.mainTopic.trim()) setShowBriefModal(true);
                  else void handleStartRun();
                }}
              >
                <Play className="h-3.5 w-3.5" /> {queue.length > 0 ? 'Rebuild Plan' : 'Jalankan Carousel Agent'}
              </Button>
            </>
          )}
        </div>
      </div>

      {quotaError ? (
        <QuotaExceededBanner
          reason={quotaError.reason}
          usage={quotaError.usage}
          onDismiss={() => setQuotaError(null)}
        />
      ) : null}

      {/* 3-Column OpenClaw-Style Command Center: Left Metrics · Center Radial Mesh · Right Execution Details */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Column 1: Session + System Metrics */}
        <aside className="flex flex-col gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 lg:col-span-3">
          <div className="space-y-2 border-b border-[var(--border-color)] pb-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Session Batch
              </span>
              <Badge tone={running ? 'success' : 'neutral'}>{running ? 'LIVE' : 'IDLE'}</Badge>
            </div>
            <button
              type="button"
              onClick={() => setShowBriefModal(true)}
              className="flex w-full items-center justify-between gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/60 px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] cursor-pointer"
            >
              <span className="truncate">
                {brief.mainTopic.trim() ? brief.mainTopic : 'Pilih / Isi Brief Topik...'}
              </span>
              <Wand2 className="h-3.5 w-3.5 shrink-0 text-[var(--editorial-highlight)]" />
            </button>

            {/* Brief & Studio Reference Summary Preview */}
            <div className="space-y-1.5 rounded-xl border border-[var(--border-color)]/80 bg-[var(--surface-secondary)]/35 p-2.5 text-[10.5px] text-[var(--text-secondary)]">
              <div className="flex flex-wrap items-center gap-1">
                <span className="rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 font-semibold text-[var(--editorial-highlight)]">
                  {brief.targetDays.length} konten ({brief.targetDays.join(', ')})
                </span>
                {brief.contentPillar ? (
                  <span className="rounded-md border border-[var(--border-color)] bg-[var(--surface-primary)] px-1.5 py-0.5">
                    Pillar: {brief.contentPillar}
                  </span>
                ) : null}
              </div>
              {brief.contentObjective || brief.audienceNotes ? (
                <p className="line-clamp-2 leading-relaxed">
                  {brief.contentObjective ? `Goal: ${brief.contentObjective}` : ''}
                  {brief.contentObjective && brief.audienceNotes ? ' · ' : ''}
                  {brief.audienceNotes ? `Target: ${brief.audienceNotes}` : ''}
                </p>
              ) : null}
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10px] text-[var(--text-muted)]">
                {brief.watermark?.imageDataUrl ? (
                  <span className="inline-flex items-center gap-1 rounded-md border border-[var(--border-color)] bg-[var(--surface-primary)] px-1.5 py-0.5 text-[var(--text-primary)]">
                    <img src={brief.watermark.imageDataUrl} alt="Logo" className="h-3 w-3 object-contain" />
                    Logo Studio
                  </span>
                ) : null}
                <span>Font: {brief.customFontFamily || 'Default'}</span>
                {brief.brandHandle ? <span>· {brief.brandHandle}</span> : null}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              <Activity className="h-3 w-3 text-[var(--editorial-highlight)]" />
              System Metrics
            </span>
            <span className="rounded-md border border-[var(--border-color)] bg-[var(--surface-secondary)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
              {formattedDuration}
            </span>
          </div>

          <div className="divide-y divide-[var(--border-color)]/70">
            {[
              { label: 'TOTAL RUNS', value: String(totalRuns) },
              { label: 'AGENT EVENTS', value: String(logs.length) },
              { label: 'DURATION', value: formattedDuration },
              { label: 'TARGET KONTEN', value: `${queue.filter((q) => Boolean(q.deck)).length}/${brief.contentCount}` },
              { label: 'ASSET FOTO', value: String(vaultItems.filter((i) => i.kind === 'image').length) },
            ].map((m) => (
              <div key={m.label} className="flex items-center justify-between py-2.5 text-xs">
                <span className="text-[10.5px] font-semibold tracking-wider text-[var(--text-muted)]">
                  {m.label}
                </span>
                <span className="font-mono text-sm font-bold text-[var(--editorial-highlight)]">
                  {m.value}
                </span>
              </div>
            ))}
          </div>

          {/* Execution Result Breakdown Bar */}
          <div className="mt-auto space-y-2 border-t border-[var(--border-color)] pt-3">
            <span className="block text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Execution Results
            </span>
            <div className="flex h-2 w-full overflow-hidden rounded-full bg-[var(--surface-elevated)]">
              {logs.length > 0 ? (
                <>
                  <div className="h-full bg-[var(--success-color)]" style={{ width: `${logBreakdown.successPct}%` }} />
                  <div className="h-full bg-[var(--warning-color)]" style={{ width: `${logBreakdown.warnPct}%` }} />
                  <div className="h-full bg-[var(--danger-color)]" style={{ width: `${logBreakdown.errorPct}%` }} />
                </>
              ) : null}
            </div>
            <div className="flex items-center gap-3 font-mono text-[11px] text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-xs bg-[var(--success-color)]" />
                {logBreakdown.success}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-xs bg-[var(--warning-color)]" />
                {logBreakdown.warn}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-xs bg-[var(--danger-color)]" />
                {logBreakdown.error}
              </span>
            </div>
          </div>
        </aside>

        {/* Column 2: Radial Hub-and-Spoke Neural Agent Mesh */}
        <div className="lg:col-span-5">
          <NeuralAgentMesh
            statuses={statuses}
            activePulse={activePulse}
            eventCounts={eventCounts}
          />
        </div>

        {/* Column 3: Structured Execution Details Log */}
        <aside className="flex h-[460px] flex-col overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] lg:col-span-4 lg:h-[520px]">
          <div className="flex items-center justify-between border-b border-[var(--border-color)] px-4 py-2.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-primary)]">
              Execution Details
            </span>
            <div className="flex items-center gap-1.5">
              <span className="rounded-md border border-[var(--border-color)] bg-[var(--surface-secondary)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--editorial-highlight)]">
                {logs.length}
              </span>
              <button
                type="button"
                disabled={logs.length === 0 || running}
                onClick={() => setLogs([])}
                className="inline-flex items-center gap-1 rounded-md border border-[var(--danger-color)]/35 bg-[var(--danger-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--danger-color)] disabled:opacity-40 cursor-pointer"
              >
                <Trash2 className="h-2.5 w-2.5" /> CLEAR
              </button>
            </div>
          </div>

          <div className="flex-1 space-y-2.5 overflow-y-auto bg-[var(--surface-secondary)]/30 p-3">
            {logs.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-xs text-[var(--text-muted)]">
                <p>Menunggu eksekusi Carousel Agent.</p>
                <p className="text-[11px]">
                  Klik &ldquo;Brief &amp; Referensi&rdquo; lalu jalankan untuk memantau aktivitas tiap agent.
                </p>
              </div>
            ) : (
              logs.map((entry) => (
                <div
                  key={entry.id}
                  className={cn(
                    'space-y-1.5 rounded-xl border bg-[var(--surface-primary)] p-2.5 text-[11px] shadow-2xs',
                    entry.level === 'error'
                      ? 'border-[var(--danger-color)]/50'
                      : entry.level === 'success'
                        ? 'border-[var(--success-color)]/45'
                        : 'border-[var(--border-color)]'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[var(--editorial-highlight)]">
                      {entry.agent}
                    </span>
                    <span className="font-mono text-[10px] text-[var(--text-muted)]">
                      {entry.timestamp}
                    </span>
                  </div>
                  <p
                    className={cn(
                      'font-mono text-[11px] leading-relaxed',
                      entry.level === 'error'
                        ? 'text-[var(--danger-color)]'
                        : entry.level === 'success'
                          ? 'text-[var(--success-color)]'
                          : entry.level === 'warn'
                            ? 'text-[var(--warning-color)]'
                            : 'text-[var(--text-primary)]'
                    )}
                  >
                    {entry.message}
                  </p>
                </div>
              ))
            )}
            <div ref={logEndRef} />
          </div>
        </aside>
      </div>

      {/* Approval Queue */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Approval Queue ({queue.length})
          </h2>
          <Button size="xs" variant="outline" onClick={() => navigate('/pipeline')}>
            <ExternalLink className="h-3 w-3" /> Lihat di Pipeline
          </Button>
        </div>

        {queue.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--surface-primary)]/60 py-12 text-center text-xs text-[var(--text-muted)]">
            Hasil carousel dari multi-agent Carousel Agent akan tampil di sini untuk kamu review, edit di Carousel Studio, atau export.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {queue.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <Badge tone="accent">{item.dayLabel}</Badge>
                    {item.stage && item.stage !== 'ready' ? (
                      <Badge tone="warning">
                        <span className="inline-flex items-center gap-1">
                          <Loader2 className="h-2.5 w-2.5 animate-spin" />
                          {item.stageLabel || 'Memproses...'}
                        </span>
                      </Badge>
                    ) : (
                      <Badge tone={item.status === 'approved' ? 'success' : 'neutral'}>
                        {item.status === 'approved' ? 'Disetujui' : 'Perlu Review'}
                      </Badge>
                    )}
                  </div>
                  {item.deck?.slides[0] ? (
                    <button
                      type="button"
                      onClick={() => item.deck && navigate(`/studio?deckId=${item.deck.id}`)}
                      className="group relative aspect-[4/5] w-full overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--canvas-stage-bg)] text-left cursor-pointer"
                      title={`Edit ${item.subTopic} di Carousel Studio`}
                    >
                      <ShadowSlideCanvas
                        deck={item.deck}
                        slide={item.deck.slides[0]}
                        vaultItems={vaultItems}
                        customFontCss={customFontCss}
                        interactive={false}
                        compact
                      />
                    </button>
                  ) : (
                    <div className="flex aspect-[4/5] w-full flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--surface-secondary)]/55 p-4 text-center">
                      <Loader2 className="h-6 w-6 animate-spin text-[var(--editorial-highlight)]" />
                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-[var(--text-primary)]">
                          {item.stageLabel || 'Menyiapkan konten...'}
                        </p>
                        <p className="text-[10.5px] text-[var(--text-muted)]">
                          Card otomatis diperbarui saat visual selesai dirender.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-center gap-1 pt-1 text-[10px] font-medium">
                        <span
                          className={cn(
                            'rounded-full px-2 py-0.5',
                            item.stage === 'scripting'
                              ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)] font-semibold'
                              : 'bg-[var(--success-soft)] text-[var(--success-color)]'
                          )}
                        >
                          Script
                        </span>
                        <span
                          className={cn(
                            'rounded-full px-2 py-0.5',
                            item.stage === 'captioning'
                              ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)] font-semibold'
                              : item.stage === 'designing'
                                ? 'bg-[var(--success-soft)] text-[var(--success-color)]'
                                : 'bg-[var(--surface-elevated)] text-[var(--text-muted)]'
                          )}
                        >
                          Caption
                        </span>
                        <span
                          className={cn(
                            'rounded-full px-2 py-0.5',
                            item.stage === 'designing'
                              ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)] font-semibold'
                              : 'bg-[var(--surface-elevated)] text-[var(--text-muted)]'
                          )}
                        >
                          Desain Visual
                        </span>
                      </div>
                    </div>
                  )}
                  <div className="space-y-1">
                    <span className="inline-block rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--editorial-highlight)]">
                      {item.angle}
                    </span>
                    <p className="line-clamp-2 text-xs font-semibold text-[var(--text-primary)]">
                      {item.subTopic}
                    </p>
                  </div>
                  <p className="line-clamp-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    {item.caption}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <Button
                    size="xs"
                    variant="primary"
                    disabled={!item.deck}
                    onClick={() => item.deck && navigate(`/studio?deckId=${item.deck.id}`)}
                  >
                    <ExternalLink className="h-3 w-3" /> Edit di Studio
                  </Button>
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={!item.deck || regeneratingId === item.id}
                    onClick={() => void handleRegenerateItem(item)}
                  >
                    {regeneratingId === item.id ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3 w-3" />
                    )}
                    Regenerate
                  </Button>
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={!item.deck}
                    onClick={() => {
                      if (!item.deck) return;
                      const approvedDeck = {
                        ...item.deck,
                        source: 'carousel-agent' as const,
                        pipelineStage: 'approved' as const,
                        updatedAt: new Date().toISOString(),
                      };
                      void saveStudioDeck(approvedDeck);
                      setQueue((prev) =>
                        prev.map((q) => (q.id === item.id ? { ...q, status: 'approved', deck: approvedDeck } : q))
                      );
                    }}
                  >
                    <Check className="h-3 w-3" /> Approve
                  </Button>
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={!item.deck}
                    onClick={() =>
                      item.deck && void exportAllStudioSlidesZip(item.deck, { customFontCss, vaultItems })
                    }
                  >
                    <Download className="h-3 w-3" /> Export ZIP
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Brief Modal (Landscape 2-Column) */}
      {showBriefModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] shadow-2xl">
            {/* Pinned Header */}
            <div className="flex shrink-0 items-center justify-between border-b border-[var(--border-color)] px-5 py-3.5">
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Brief Carousel Agent (Berbasis Referensi User)
              </h2>
              <button
                type="button"
                onClick={() => setShowBriefModal(false)}
                className="rounded-full p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 2-Column Landscape Body */}
            <div className="grid flex-1 grid-cols-1 gap-5 overflow-y-auto px-5 py-4 text-xs lg:grid-cols-2">
              {/* Left Column: Strategi & Jadwal */}
              <div className="space-y-3">
                <label className="block space-y-1">
                  <span className="font-semibold text-[var(--text-secondary)]">Topik Utama Batch</span>
                  <input
                    type="text"
                    value={brief.mainTopic}
                    onChange={(e) => setBrief((p) => ({ ...p, mainTopic: e.target.value }))}
                    placeholder="Misal: Cara bikin carousel edukasi yang tinggi Save untuk UMKM"
                    className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
                  />
                </label>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="space-y-1">
                    <span className="font-semibold text-[var(--text-secondary)]">Konten Pillar</span>
                    <input
                      type="text"
                      value={brief.contentPillar}
                      onChange={(e) => setBrief((p) => ({ ...p, contentPillar: e.target.value }))}
                      placeholder="Mis. Edukasi Bisnis, Tips Konten"
                      className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="font-semibold text-[var(--text-secondary)]">Objective Content</span>
                    <input
                      type="text"
                      value={brief.contentObjective}
                      onChange={(e) => setBrief((p) => ({ ...p, contentObjective: e.target.value }))}
                      placeholder="Mis. Tinggi Save, Bangun Trust"
                      className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
                    />
                  </label>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--text-secondary)]">
                      Hari Target Upload
                    </span>
                    <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--editorial-highlight)]">
                      Otomatis {brief.targetDays.length} konten
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {ALL_WEEKDAYS.map((day) => (
                      <button
                        key={day}
                        type="button"
                        onClick={() => toggleDay(day)}
                        className={cn(
                          'rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer',
                          brief.targetDays.includes(day)
                            ? 'border-[var(--accent-color)] bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                            : 'border-[var(--border-color)] text-[var(--text-secondary)]'
                        )}
                      >
                        {day}
                      </button>
                    ))}
                  </div>
                  <p className="text-[10.5px] text-[var(--text-muted)]">
                    Jumlah konten otomatis mengikuti banyaknya hari upload yang dipilih (1 konten per hari target).
                  </p>
                </div>

                <label className="block space-y-1">
                  <span className="font-semibold text-[var(--text-secondary)]">
                    Referensi Teks / Caption / Gaya Bahasa
                  </span>
                  <textarea
                    rows={3}
                    value={brief.referenceText}
                    onChange={(e) => setBrief((p) => ({ ...p, referenceText: e.target.value }))}
                    placeholder="Tempel 1–3 contoh caption, thread, atau struktur hook favorit yang ingin ditiru nadanya..."
                    className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] p-2.5 text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
                  />
                  <span className="block text-[10.5px] text-[var(--text-muted)]">
                    Researcher &amp; Scriptwriter akan mempelajari ritme kalimat, gaya sapaan, dan cara bercerita dari teks ini agar output tidak kaku seperti AI.
                  </span>
                </label>
              </div>

              {/* Right Column: Audiens, Visual & Eco Mode */}
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block space-y-1">
                    <span className="font-semibold text-[var(--text-secondary)]">Target Audiens</span>
                    <input
                      type="text"
                      value={brief.audienceNotes}
                      onChange={(e) => setBrief((p) => ({ ...p, audienceNotes: e.target.value }))}
                      placeholder="Mis. Founder UMKM, Socmed Specialist"
                      className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="font-semibold text-[var(--text-secondary)]">URL Artikel Referensi</span>
                    <input
                      type="text"
                      value={brief.referenceUrls}
                      onChange={(e) => setBrief((p) => ({ ...p, referenceUrls: e.target.value }))}
                      placeholder="Opsional, pisahkan dengan koma"
                      className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="space-y-1">
                    <span className="font-semibold text-[var(--text-secondary)]">Rasio</span>
                    <select
                      value={brief.aspectRatio}
                      onChange={(e) => setBrief((p) => ({ ...p, aspectRatio: e.target.value as StudioAspectRatio }))}
                      className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-[var(--text-primary)]"
                    >
                      <option value="4:5">4:5</option>
                      <option value="1:1">1:1</option>
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="font-semibold text-[var(--text-secondary)]">Preset Gaya (Cadangan)</span>
                    <select
                      value={brief.presetId}
                      onChange={(e) => setBrief((p) => ({ ...p, presetId: e.target.value as StudioPresetId }))}
                      className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-[var(--text-primary)]"
                    >
                      {STUDIO_PRESETS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {/* Acuan Brand dari Studio (Logo, Font, Handle) */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/35 p-2.5 text-[11px]">
                  <div className="flex items-center gap-2.5">
                    {brief.watermark?.imageDataUrl ? (
                      <img
                        src={brief.watermark.imageDataUrl}
                        alt="Logo Studio"
                        className="h-8 w-8 rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] object-contain p-0.5"
                      />
                    ) : null}
                    <div>
                      <p className="font-semibold text-[var(--text-primary)]">
                        Acuan Brand dari Carousel Studio
                      </p>
                      <p className="text-[10.5px] text-[var(--text-muted)]">
                        Font: <strong>{brief.customFontFamily || 'Default'}</strong>
                        {brief.brandHandle ? ` · Handle: ${brief.brandHandle}` : ''}
                        {brief.watermark?.imageDataUrl ? ' · Logo aktif' : ' · Belum ada logo'}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {savedPresets.length > 0 ? (
                      <select
                        aria-label="Pilih Preset Studio"
                        value={selectedPresetId}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          setSelectedPresetId(nextId);
                          const preset = savedPresets.find((p) => p.id === nextId);
                          if (!preset) return;
                          void applyStudioPreset(preset);
                          setBrief((prev) => ({
                            ...prev,
                            referenceThumbUrls: preset.kit.refImages,
                            referenceStyle: preset.kit.refStyleToken,
                            customFontFamily: preset.kit.headingFontFamily || prev.customFontFamily,
                            bodyFontFamily: preset.kit.bodyFontFamily || prev.bodyFontFamily,
                            customFontId: preset.kit.customFontId ?? null,
                            watermark: preset.kit.watermark ?? null,
                            brandHandle: preset.kit.brandHandle || '',
                            brandVoice: preset.kit.brandNotes || prev.brandVoice,
                          }));
                        }}
                        className="rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-[10.5px] font-medium text-[var(--text-primary)] outline-none cursor-pointer"
                      >
                        <option value="">Ganti Preset</option>
                        {savedPresets.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    ) : null}
                    <Badge tone="success">Sinkron Studio</Badge>
                  </div>
                </div>

                {/* Visual References Upload */}
                <div className="space-y-2 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/40 p-3">
                  <input ref={refInputRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => void handleUploadRefImages(e)} />
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[var(--text-primary)]">
                      Referensi Visual Desain (1–5 Gambar)
                    </span>
                    <Button size="xs" variant="outline" onClick={() => refInputRef.current?.click()}>
                      <Upload className="h-3 w-3" /> Upload
                    </Button>
                  </div>
                  {brief.referenceThumbUrls.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {brief.referenceThumbUrls.map((u, idx) => (
                        <img key={idx} src={u} alt={`Ref ${idx + 1}`} className="h-12 w-10 rounded-md object-cover border border-[var(--border-color)]" />
                      ))}
                      <Button size="xs" variant="primary" disabled={analyzingRef} onClick={() => void handleAnalyzeStyle()}>
                        {analyzingRef ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wand2 className="h-3 w-3" />}
                        {analyzingRef ? 'Menganalisis...' : 'Analisa Style'}
                      </Button>
                      {brief.referenceStyle ? <Badge tone="success">{brief.referenceStyle.styleName}</Badge> : null}
                    </div>
                  ) : null}
                </div>

                {/* Eco Mode Always Active */}
                <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--editorial-highlight)]/40 bg-[var(--accent-soft)]/50 p-2.5">
                  <div className="flex items-center gap-2">
                    <input type="checkbox" checked readOnly className="pointer-events-none accent-[var(--editorial-highlight)]" />
                    <span>
                      <strong>Eco Mode</strong> — Hemat kuota dengan mengurangi putaran review otomatis.
                    </span>
                  </div>
                  <Badge tone="success">Selalu Aktif</Badge>
                </div>
              </div>
            </div>

            {/* Pinned Footer: Live Summary + Action Buttons */}
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[var(--border-color)] bg-[var(--surface-secondary)]/35 px-5 py-3">
              <div className="min-w-0 flex-1 text-[11px] leading-snug text-[var(--text-secondary)]">
                <p className="line-clamp-2">
                  <strong className="text-[var(--text-primary)]">Ringkasan: </strong>
                  {brief.mainTopic.trim()
                    ? `Topik "${brief.mainTopic.trim()}"`
                    : 'Isi topik utama batch terlebih dahulu'}
                  {brief.contentPillar.trim() ? ` · Pillar: ${brief.contentPillar.trim()}` : ''}
                  {brief.contentObjective.trim() ? ` · Objective: ${brief.contentObjective.trim()}` : ''}
                  {brief.audienceNotes.trim() ? ` · Target: ${brief.audienceNotes.trim()}` : ''}
                  {` · Jadwal: ${brief.targetDays.length} konten (${brief.targetDays.join(', ')})`}
                  {` · Gaya: ${brief.referenceStyle?.styleName || brief.presetId}`}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <Button size="sm" variant="outline" onClick={() => setShowBriefModal(false)}>
                  Batal
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={!brief.mainTopic.trim()}
                  onClick={() => void handleStartRun()}
                >
                  <Play className="h-3.5 w-3.5" /> Mulai Carousel Agent
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Knowledge Agent Modal */}
      {showKnowledgeModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-5 shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Pengaturan Knowledge per Agent
              </h2>
              <button type="button" onClick={() => setShowKnowledgeModal(false)} className="cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            {(['orchestrator', 'researcher', 'strategist', 'scriptwriter', 'designer'] as AutoPilotAgentId[]).map((key) => (
              <label key={key} className="block space-y-1 text-xs">
                <span className="font-semibold capitalize text-[var(--text-secondary)]">{key}</span>
                <textarea
                  rows={2}
                  value={knowledge[key]}
                  onChange={(e) => setKnowledge((p) => ({ ...p, [key]: e.target.value }))}
                  className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] p-2 text-xs"
                />
              </label>
            ))}
            <div className="flex justify-end gap-2 pt-2">
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  saveAgentKnowledge(knowledge);
                  setShowKnowledgeModal(false);
                }}
              >
                Simpan Knowledge
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
