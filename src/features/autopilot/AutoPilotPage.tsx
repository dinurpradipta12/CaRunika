import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Check,
  Download,
  ExternalLink,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Square,
  Terminal,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { QuotaExceededBanner, UsageQuotaPill } from '@/components/common/UsageQuotaPill';
import { NeuralAgentMesh } from '@/features/autopilot/components/NeuralAgentMesh';
import { ManagedAiQuotaExceededError } from '@/services/ai/managedAiProxyClient';
import { blobToDataUrl, listVaultItems, selectBestPhotosForTopic } from '@/services/assets/assetVaultService';
import {
  loadAgentKnowledge,
  runAutoPilotPipeline,
  saveAgentKnowledge,
} from '@/services/autopilot/autopilotEngine';
import { analyzeReferenceStyle, generateCarouselWithAi, loadStudioBrandKit, saveStudioDeck } from '@/services/studio/carouselStudioEngine';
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
  const refInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const logEndRef = useRef<HTMLDivElement | null>(null);

  const [vaultItems, setVaultItems] = useState<AssetVaultItem[]>([]);
  const [knowledge, setKnowledge] = useState<AutoPilotAgentKnowledge>(() => loadAgentKnowledge());
  const [showBriefModal, setShowBriefModal] = useState(false);
  const [showKnowledgeModal, setShowKnowledgeModal] = useState(false);

  const [brief, setBrief] = useState<AutoPilotBrief>({
    mainTopic: '',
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
    ecoMode: false,
  });

  const [statuses, setStatuses] = useState<Record<AutoPilotAgentId, AutoPilotNodeStatus>>(INITIAL_STATUSES);
  const [activePulse, setActivePulse] = useState<{ from: AutoPilotAgentId; to: AutoPilotAgentId } | null>(null);
  const [logs, setLogs] = useState<AutoPilotTerminalLog[]>([]);
  const [queue, setQueue] = useState<AutoPilotQueueItem[]>([]);
  const [researchSummary, setResearchSummary] = useState('');
  const [running, setRunning] = useState(false);
  const [analyzingRef, setAnalyzingRef] = useState(false);
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);
  const [quotaError, setQuotaError] = useState<{ reason: string; usage: UserUsageStatus } | null>(null);

  useEffect(() => {
    void listVaultItems().then(setVaultItems);
    void loadStudioBrandKit().then((kit) => {
      setBrief((prev) => ({
        ...prev,
        referenceThumbUrls: prev.referenceThumbUrls.length > 0 ? prev.referenceThumbUrls : kit.refImages,
        referenceStyle: prev.referenceStyle ?? kit.refStyleToken,
        customFontFamily: prev.customFontFamily || kit.headingFontFamily,
        brandVoice: prev.brandVoice || kit.brandNotes,
      }));
    });
  }, []);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs.length]);

  const toggleDay = (day: WeekdayId) => {
    setBrief((prev) => {
      const exists = prev.targetDays.includes(day);
      const next = exists ? prev.targetDays.filter((d) => d !== day) : [...prev.targetDays, day];
      return { ...prev, targetDays: next.length > 0 ? next : [day] };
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
    setResearchSummary('');
    setStatuses(INITIAL_STATUSES);
    setActivePulse(null);

    const controller = new AbortController();
    abortRef.current = controller;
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
          onQueueItem: (item) => setQueue((prev) => [...prev, item]),
          onResearchSummary: setResearchSummary,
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
    setActivePulse(null);
    setStatuses(INITIAL_STATUSES);
    setLogs([]);
    setQueue([]);
    setResearchSummary('');
  };

  const handleRegenerateItem = async (item: AutoPilotQueueItem) => {
    setRegeneratingId(item.id);
    setQuotaError(null);
    try {
      const photos = selectBestPhotosForTopic(vaultItems, item.subTopic, 4);
      const { deck } = await generateCarouselWithAi({
        topicOrScript: `${item.subTopic}\nAngle: ${item.angle}`,
        customTitle: item.subTopic,
        slideCount: item.deck.slides.length || 5,
        aspectRatio: brief.aspectRatio,
        presetId: brief.presetId,
        referenceStyle: brief.referenceStyle,
        vaultItems,
        selectedAssetIds: photos.map((p) => p.id),
        isAutoPilotItem: true,
      });
      await saveStudioDeck(deck);
      setQueue((prev) =>
        prev.map((q) => (q.id === item.id ? { ...q, deck, caption: deck.caption } : q))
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
    <div className="mx-auto w-full max-w-[1440px] space-y-5 px-4 py-5 sm:px-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-semibold text-[var(--text-primary)]">AI Auto Pilot</h1>
            <Badge tone="accent">Reference-Based Multi-Agent</Badge>
            <UsageQuotaPill />
          </div>
          <p className="text-xs text-[var(--text-muted)]">
            Orchestrator memimpin Researcher, Strategist, Scriptwriter, dan Designer murni dari referensi yang kamu input.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => setShowKnowledgeModal(true)}>
            <BookOpen className="h-3.5 w-3.5" /> Knowledge Agent
          </Button>
          <Button size="sm" variant="outline" onClick={() => setShowBriefModal(true)}>
            <Wand2 className="h-3.5 w-3.5" /> Brief &amp; Referensi
          </Button>
          {running ? (
            <Button size="sm" variant="outline" onClick={handleStopAndReset}>
              <Square className="h-3.5 w-3.5 fill-current" /> Stop &amp; Reset
            </Button>
          ) : (
            <>
              {queue.length > 0 ? (
                <Button size="sm" variant="outline" onClick={handleStopAndReset}>
                  <RotateCcw className="h-3.5 w-3.5" /> Reset
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="primary"
                disabled={running}
                onClick={() => {
                  if (!brief.mainTopic.trim()) setShowBriefModal(true);
                  else void handleStartRun();
                }}
              >
                <Play className="h-3.5 w-3.5" /> {queue.length > 0 ? 'Rebuild Plan' : 'Jalankan Auto Pilot'}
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

      {/* Neural Agent Mesh + Live Terminal */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <NeuralAgentMesh statuses={statuses} activePulse={activePulse} />
        </div>

        <div className="flex h-[380px] flex-col overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] lg:col-span-5">
          <div className="flex items-center justify-between border-b border-[var(--border-color)] px-4 py-2.5 text-xs font-semibold text-[var(--text-primary)]">
            <span className="inline-flex items-center gap-1.5">
              <Terminal className="h-3.5 w-3.5 text-[var(--editorial-highlight)]" />
              Terminal Live Activity
            </span>
            {running ? <Badge tone="success">Berjalan...</Badge> : <Badge tone="neutral">Siaga</Badge>}
          </div>
          <div className="flex-1 space-y-2 overflow-y-auto bg-[var(--surface-secondary)]/35 p-3 font-mono text-[11px]">
            {logs.length === 0 ? (
              <p className="text-[var(--text-muted)]">
                Menunggu brief. Klik &ldquo;Brief &amp; Referensi&rdquo; untuk memulai simulasi &amp; produksi batch.
              </p>
            ) : (
              logs.map((entry) => (
                <div key={entry.id} className="leading-relaxed">
                  <span className="text-[var(--text-muted)]">[{entry.timestamp}]</span>{' '}
                  <span className="font-semibold uppercase text-[var(--editorial-highlight)]">
                    {entry.agent}
                  </span>
                  :{' '}
                  <span
                    className={cn(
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
                  </span>
                </div>
              ))
            )}
            <div ref={logEndRef} />
          </div>
        </div>
      </div>

      {/* Research Summary (when ready) */}
      {researchSummary ? (
        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 text-xs">
          <p className="font-semibold text-[var(--text-primary)]">Ringkasan Riset Referensi</p>
          <p className="mt-1 whitespace-pre-line leading-relaxed text-[var(--text-secondary)]">
            {researchSummary}
          </p>
        </div>
      ) : null}

      {/* Approval Queue */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Approval Queue ({queue.length})
          </h2>
        </div>

        {queue.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--surface-primary)]/60 py-12 text-center text-xs text-[var(--text-muted)]">
            Hasil carousel dari multi-agent Auto Pilot akan tampil di sini untuk kamu review, edit di Carousel Studio, atau export.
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
                    <Badge tone={item.status === 'approved' ? 'success' : 'neutral'}>
                      {item.status === 'approved' ? 'Disetujui' : 'Perlu Review'}
                    </Badge>
                  </div>
                  <div
                    className="rounded-xl border border-black/10 p-4"
                    style={{ backgroundColor: item.deck.bgColor, color: item.deck.textColor }}
                  >
                    <span
                      className="inline-block rounded-full px-2 py-0.5 text-[9px] font-bold uppercase text-white"
                      style={{ backgroundColor: item.deck.accentColor }}
                    >
                      {item.angle}
                    </span>
                    <p className="mt-2 line-clamp-3 text-sm font-semibold leading-snug">
                      {item.deck.slides[0]?.headline || item.subTopic}
                    </p>
                    <p className="mt-1 text-[10px] opacity-75">
                      {item.deck.slides.length} slide · {item.deck.aspectRatio}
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
                    onClick={() => navigate(`/studio?deckId=${item.deck.id}`)}
                  >
                    <ExternalLink className="h-3 w-3" /> Edit di Studio
                  </Button>
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={regeneratingId === item.id}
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
                    onClick={() =>
                      setQueue((prev) =>
                        prev.map((q) => (q.id === item.id ? { ...q, status: 'approved' } : q))
                      )
                    }
                  >
                    <Check className="h-3 w-3" /> Approve
                  </Button>
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => void exportAllStudioSlidesZip(item.deck, { vaultItems })}
                  >
                    <Download className="h-3 w-3" /> Export ZIP
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Brief Modal */}
      {showBriefModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Brief Auto Pilot (Berbasis Referensi User)
              </h2>
              <button
                type="button"
                onClick={() => setShowBriefModal(false)}
                className="rounded-full p-1 hover:bg-[var(--surface-secondary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="font-semibold text-[var(--text-secondary)]">Topik Utama Batch</span>
                <input
                  type="text"
                  value={brief.mainTopic}
                  onChange={(e) => setBrief((p) => ({ ...p, mainTopic: e.target.value }))}
                  placeholder="Misal: Cara bikin carousel edukasi yang tinggi Save untuk UMKM"
                  className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 outline-none focus:border-[var(--editorial-highlight)]"
                />
              </label>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <label className="space-y-1">
                  <span className="font-semibold text-[var(--text-secondary)]">Jumlah Konten</span>
                  <select
                    value={brief.contentCount}
                    onChange={(e) => setBrief((p) => ({ ...p, contentCount: Number(e.target.value) }))}
                    className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2"
                  >
                    {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                      <option key={n} value={n}>
                        {n} konten
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="font-semibold text-[var(--text-secondary)]">Rasio</span>
                  <select
                    value={brief.aspectRatio}
                    onChange={(e) => setBrief((p) => ({ ...p, aspectRatio: e.target.value as StudioAspectRatio }))}
                    className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2"
                  >
                    <option value="4:5">4:5</option>
                    <option value="1:1">1:1</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="font-semibold text-[var(--text-secondary)]">Preset Gaya</span>
                  <select
                    value={brief.presetId}
                    onChange={(e) => setBrief((p) => ({ ...p, presetId: e.target.value as StudioPresetId }))}
                    className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2"
                  >
                    {STUDIO_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="space-y-1">
                <span className="font-semibold text-[var(--text-secondary)]">Hari Target</span>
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
              </div>

              <label className="block space-y-1">
                <span className="font-semibold text-[var(--text-secondary)]">
                  Referensi Teks / Caption / Gaya Bahasa
                </span>
                <textarea
                  rows={3}
                  value={brief.referenceText}
                  onChange={(e) => setBrief((p) => ({ ...p, referenceText: e.target.value }))}
                  placeholder="Tempel contoh caption atau konten favorit yang ingin diikuti nadanya..."
                  className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] p-2.5 outline-none"
                />
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="font-semibold text-[var(--text-secondary)]">Catatan Audiens</span>
                  <input
                    type="text"
                    value={brief.audienceNotes}
                    onChange={(e) => setBrief((p) => ({ ...p, audienceNotes: e.target.value }))}
                    placeholder="Mis. Founder UMKM & Socmed Specialist"
                    className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-[var(--text-secondary)]">URL Artikel Referensi</span>
                  <input
                    type="text"
                    value={brief.referenceUrls}
                    onChange={(e) => setBrief((p) => ({ ...p, referenceUrls: e.target.value }))}
                    placeholder="Opsional, pisahkan koma"
                    className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2"
                  />
                </label>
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

              <label className="flex items-center gap-2 rounded-xl border border-[var(--border-color)] p-2.5">
                <input
                  type="checkbox"
                  checked={brief.ecoMode}
                  onChange={(e) => setBrief((p) => ({ ...p, ecoMode: e.target.checked }))}
                />
                <span>
                  <strong>Eco Mode</strong> — Hemat kuota dengan mengurangi putaran review otomatis.
                </span>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button size="sm" variant="outline" onClick={() => setShowBriefModal(false)}>
                Batal
              </Button>
              <Button
                size="sm"
                variant="primary"
                disabled={!brief.mainTopic.trim()}
                onClick={() => void handleStartRun()}
              >
                <Play className="h-3.5 w-3.5" /> Mulai Auto Pilot
              </Button>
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
