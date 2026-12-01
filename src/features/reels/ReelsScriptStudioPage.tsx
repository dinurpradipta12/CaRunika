import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Clapperboard,
  Copy,
  Download,
  FileText,
  MonitorPlay,
  Plus,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { TeleprompterModal } from '@/features/reels/TeleprompterModal';
import { useMonetizationStore } from '@/stores/useMonetizationStore';
import { matchesActiveBrandScope } from '@/services/brands/brandVoiceService';
import { loadCozelPdfLogoDataUrl } from '@/services/export/pdfBrandLogo';
import { exportVideoScriptToPdf } from '@/services/export/videoScriptPdfExporter';
import {
  convertProjectToVideoScript,
  estimateSpeechMetrics,
  formatVideoScriptCsv,
  formatVideoScriptMarkdown,
  generateVideoScript,
  VIDEO_STYLE_LABELS,
} from '@/services/video/videoScriptEngine';
import {
  deleteVideoScript,
  listVideoScripts,
  saveVideoScript,
} from '@/services/video/videoScriptStorage';
import { useBrandsStore } from '@/stores/useBrandsStore';
import { useProjectsStore } from '@/stores/useProjectsStore';
import { useToastStore } from '@/stores/useToastStore';
import { PIPELINE_STAGES, type PipelineStage } from '@/types/pipeline';
import type {
  VideoDurationTarget,
  VideoPlatform,
  VideoSceneItem,
  VideoScenePhase,
  VideoScriptRecord,
  VideoScriptStyle,
} from '@/types/videoScript';
import { createId } from '@/utils/id';

export default function ReelsScriptStudioPage() {
  const [searchParams] = useSearchParams();
  const projects = useProjectsStore((s) => s.projects);
  const brands = useBrandsStore((s) => s.brands);
  const activeBrandId = useBrandsStore((s) => s.activeBrandId);
  const pushToast = useToastStore((s) => s.pushToast);

  const activeBrand = brands.find((b) => b.id === activeBrandId) || null;

  // Generator form state
  const [topic, setTopic] = useState('');
  const [platform, setPlatform] = useState<VideoPlatform>('reels');
  const [durationTarget, setDurationTarget] = useState<VideoDurationTarget>('30s');
  const [style, setStyle] = useState<VideoScriptStyle>('talking-head');
  const [objective, setObjective] = useState('Save, Share & Konsultasi DM');
  const [ctaGoal, setCtaGoal] = useState('Komen "MAU" atau cek link di bio.');
  const [generating, setGenerating] = useState(false);

  // Repurpose from deck selector
  const [sourceDeckId, setSourceDeckId] = useState('');

  // Saved scripts + active editor state
  const [savedScripts, setSavedScripts] = useState<VideoScriptRecord[]>([]);
  const [activeScript, setActiveScript] = useState<VideoScriptRecord | null>(null);
  const [teleprompterOpen, setTeleprompterOpen] = useState(false);
  const [copiedMarkdown, setCopiedMarkdown] = useState(false);

  const reloadScripts = async (preferId?: string, resetSelection = false) => {
    const list = await listVideoScripts(activeBrandId ?? null);
    setSavedScripts(list);
    if (preferId) {
      const match = list.find((s) => s.id === preferId);
      setActiveScript(match || list[0] || null);
    } else if (resetSelection || !activeScript) {
      setActiveScript(list[0] || null);
    }
  };

  useEffect(() => {
    const requestedId = searchParams.get('script') || undefined;
    setSourceDeckId('');
    void reloadScripts(requestedId, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, activeBrandId]);

  const handleGenerate = async () => {
    if (!topic.trim()) {
      pushToast({ title: 'Isi topik video dulu', variant: 'info' });
      return;
    }
    setGenerating(true);
    try {
      const { draft, usedAI } = await generateVideoScript(
        {
          topic: topic.trim(),
          platform,
          durationTarget,
          style,
          objective,
          ctaGoal,
        },
        activeBrand
      );
      const saved = await saveVideoScript(draft);
      setSavedScripts((prev) => [saved, ...prev.filter((x) => x.id !== saved.id)]);
      setActiveScript(saved);
      pushToast({
        title: usedAI ? 'Script Reels AI siap!' : 'Template Script Reels dibuat',
        description: `~${saved.estimatedDurationSec} detik (${saved.scenes.length} scene)`,
        variant: 'success',
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleRepurposeDeck = async () => {
    const proj = projects.find((p) => p.id === sourceDeckId);
    if (!proj) {
      pushToast({ title: 'Pilih deck Carousel terlebih dahulu', variant: 'info' });
      return;
    }
    const draft = convertProjectToVideoScript(proj, { platform });
    const saved = await saveVideoScript(draft);
    setSavedScripts((prev) => [saved, ...prev.filter((x) => x.id !== saved.id)]);
    setActiveScript(saved);
    pushToast({
      title: 'Carousel diubah menjadi Script Video!',
      description: `${saved.scenes.length} scene siap rekam & teleprompter`,
      variant: 'success',
    });
  };

  const updateActiveScenes = (nextScenes: VideoSceneItem[]) => {
    if (!activeScript) return;
    const metrics = estimateSpeechMetrics(nextScenes);
    setActiveScript({
      ...activeScript,
      scenes: metrics.scenes,
      estimatedWords: metrics.estimatedWords,
      estimatedDurationSec: metrics.estimatedDurationSec,
    });
  };

  const handleApplyHook = (hookText: string) => {
    if (!activeScript || activeScript.scenes.length === 0) return;
    const nextScenes = activeScript.scenes.map((s, idx) =>
      idx === 0 ? { ...s, spokenAudio: hookText } : s
    );
    updateActiveScenes(nextScenes);
    pushToast({ title: 'Hook diterapkan ke Scene 1', variant: 'success' });
  };

  const handleSaveCurrent = async () => {
    if (!activeScript) return;
    const saved = await saveVideoScript(activeScript);
    setActiveScript(saved);
    setSavedScripts((prev) => {
      const exists = prev.some((x) => x.id === saved.id);
      return exists ? prev.map((x) => (x.id === saved.id ? saved : x)) : [saved, ...prev];
    });
    pushToast({ title: 'Script video disimpan', variant: 'success' });
  };

  const handleDeleteCurrent = async (id: string) => {
    await deleteVideoScript(id);
    const next = savedScripts.filter((x) => x.id !== id);
    setSavedScripts(next);
    if (activeScript?.id === id) {
      setActiveScript(next[0] || null);
    }
    pushToast({ title: 'Script dihapus', variant: 'info' });
  };

  const handleCopyScript = async () => {
    if (!activeScript) return;
    try {
      await navigator.clipboard?.writeText(formatVideoScriptMarkdown(activeScript));
    } catch {
      // ignore clipboard error
    }
    setCopiedMarkdown(true);
    pushToast({ title: 'Script lengkap + shotlist disalin', variant: 'success' });
    window.setTimeout(() => setCopiedMarkdown(false), 1800);
  };

  const handleExportCsv = () => {
    if (!activeScript) return;
    const csv = formatVideoScriptCsv(activeScript);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeScript.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-shotlist.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = async () => {
    if (!activeScript) return;
    if (!useMonetizationStore.getState().guardProFeature('reels_pdf_export')) return;
    const logoDataUrl = await loadCozelPdfLogoDataUrl();
    exportVideoScriptToPdf(activeScript, { save: true, logoDataUrl });
    pushToast({
      title: 'PDF Script berhasil diekspor',
      description: 'Format tabel & keterangan produksi siap dibagikan.',
      variant: 'success',
    });
  };

  return (
    <div className="w-full space-y-4 px-2 py-3 sm:px-3">
      {/* Page Title */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-[var(--editorial-highlight)]">
            Short-Form Video Mode
          </p>
          <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
            Mode Script Reels, TikTok &amp; Shorts
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Susun script scene-by-scene lengkap dengan 3 variasi Hook, arahan kamera, teks layar, B-roll checklist, dan Teleprompter siap rekam.
          </p>
        </div>
        {activeBrand ? (
          <Badge className="gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: activeBrand.accentColor }} />
            Brand Voice: {activeBrand.name}
          </Badge>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* Left Column: Generator + Repurpose Carousel + Saved Scripts */}
        <aside className="space-y-3 lg:col-span-4">
          {/* AI / Structured Script Generator */}
          <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 space-y-3">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
              <Sparkles className="h-4 w-4 text-[var(--editorial-highlight)]" />
              Buat Script Video Baru
            </h2>

            <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
              Topik / Ide Utama Video
              <textarea
                rows={2}
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Misal: 3 kesalahan bikin hook Reels UMKM yang bikin penonton langsung scroll"
                className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)]"
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                Platform
                <select
                  value={platform}
                  onChange={(e) => setPlatform(e.target.value as VideoPlatform)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-2 text-xs text-[var(--text-primary)]"
                >
                  <option value="reels">Instagram Reels</option>
                  <option value="tiktok">TikTok</option>
                  <option value="shorts">YouTube Shorts</option>
                </select>
              </label>

              <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                Target Durasi
                <select
                  value={durationTarget}
                  onChange={(e) => setDurationTarget(e.target.value as VideoDurationTarget)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-2 text-xs text-[var(--text-primary)]"
                >
                  <option value="15s">15 Detik (Ultra Pendek)</option>
                  <option value="30s">30 Detik (Sweet Spot)</option>
                  <option value="45s">45 Detik</option>
                  <option value="60s">60 Detik (Deep Value)</option>
                  <option value="90s">90 Detik (Story)</option>
                </select>
              </label>
            </div>

            <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
              Gaya Penyajian
              <select
                value={style}
                onChange={(e) => setStyle(e.target.value as VideoScriptStyle)}
                className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-2 text-xs text-[var(--text-primary)]"
              >
                {(Object.keys(VIDEO_STYLE_LABELS) as VideoScriptStyle[]).map((k) => (
                  <option key={k} value={k}>
                    {VIDEO_STYLE_LABELS[k]}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                Objective
                <input
                  type="text"
                  value={objective}
                  onChange={(e) => setObjective(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                />
              </label>
              <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                CTA Penutup
                <input
                  type="text"
                  value={ctaGoal}
                  onChange={(e) => setCtaGoal(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                />
              </label>
            </div>

            <Button className="w-full" disabled={generating} onClick={() => void handleGenerate()}>
              <Clapperboard className="h-3.5 w-3.5" />
              {generating ? 'Menyusun Script & Shotlist...' : 'Generate Script Video'}
            </Button>
          </section>

          {/* 1-Click Repurpose Deck -> Reels */}
          {projects.length > 0 ? (
            <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 space-y-2.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                Ubah Carousel Jadi Video (1 Klik)
              </h2>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Pilih deck untuk diubah jadi script video"
                  value={sourceDeckId}
                  onChange={(e) => setSourceDeckId(e.target.value)}
                  className="min-w-0 flex-1 rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                >
                  <option value="">Pilih Deck Carousel / Teks...</option>
                  {projects
                    .filter((p) => p.status !== 'archived' && matchesActiveBrandScope(p.brandId, activeBrandId))
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title} ({p.slides.length} slide)
                      </option>
                    ))}
                </select>
                <Button size="sm" variant="secondary" onClick={() => void handleRepurposeDeck()}>
                  Ubah
                </Button>
              </div>
            </section>
          ) : null}

          {/* Saved Scripts List */}
          <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 space-y-2.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              Script Tersimpan ({savedScripts.length})
            </h2>
            {savedScripts.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                Belum ada script tersimpan. Isi topik di atas lalu klik Generate Script Video.
              </p>
            ) : (
              <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
                {savedScripts.map((s) => (
                  <div
                    key={s.id}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-xs transition-colors ${
                      activeScript?.id === s.id
                        ? 'border-[var(--editorial-highlight)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border-color)] bg-[var(--surface-secondary)]/60 hover:bg-[var(--surface-elevated)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveScript(s)}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <p className="truncate font-semibold text-[var(--text-primary)]">{s.title}</p>
                      <p className="text-[10.5px] text-[var(--text-muted)]">
                        {s.platform.toUpperCase()} • {s.scenes.length} scene • ~{s.estimatedDurationSec} dtk
                      </p>
                    </button>
                    <button
                      type="button"
                      aria-label={`Hapus script ${s.title}`}
                      onClick={() => void handleDeleteCurrent(s.id)}
                      className="rounded-lg p-1 text-[var(--text-muted)] hover:text-[var(--danger-color)] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>

        {/* Right Column: Active Storyboard & Teleprompter Workspace */}
        <section className="space-y-3 lg:col-span-8">
          {!activeScript ? (
            <div className="flex min-h-[420px] flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--surface-primary)] p-8 text-center">
              <Clapperboard className="h-10 w-10 text-[var(--text-muted)]" />
              <h2 className="mt-3 text-base font-bold text-[var(--text-primary)]">
                Studio Script Video Pendek Siap Digunakan
              </h2>
              <p className="mt-1 max-w-md text-xs text-[var(--text-secondary)]">
                Masukkan topik di panel kiri untuk membuat script Reels/TikTok otomatis lengkap dengan timecode, visual shot, teks layar, atau ubah salah satu Deck Carousel kamu menjadi video dalam 1 klik.
              </p>
            </div>
          ) : (
            <>
              {/* Active Script Action Bar */}
              <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <input
                    type="text"
                    aria-label="Judul Script Video"
                    value={activeScript.title}
                    onChange={(e) => setActiveScript({ ...activeScript, title: e.target.value })}
                    className="min-w-0 flex-1 rounded-xl border border-transparent bg-transparent px-1 py-0.5 text-base font-bold text-[var(--text-primary)] focus:border-[var(--border-color)] focus:bg-[var(--input-background)]"
                  />

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge>{activeScript.platform.toUpperCase()}</Badge>
                    <Badge>
                      Estimasi ~{activeScript.estimatedDurationSec} dtk / Target {activeScript.durationTarget}
                    </Badge>
                    <Badge>{activeScript.estimatedWords} kata</Badge>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-color)] pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Pipeline Stage Script"
                      value={activeScript.pipelineStage}
                      onChange={(e) =>
                        setActiveScript({
                          ...activeScript,
                          pipelineStage: e.target.value as PipelineStage,
                        })
                      }
                      className="rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)]"
                    >
                      {PIPELINE_STAGES.map((st) => (
                        <option key={st.id} value={st.id}>
                          Tahap: {st.label}
                        </option>
                      ))}
                    </select>

                    <input
                      type="date"
                      aria-label="Tanggal Jadwal Publish Script"
                      value={activeScript.scheduledDate || ''}
                      onChange={(e) =>
                        setActiveScript({
                          ...activeScript,
                          scheduledDate: e.target.value || undefined,
                        })
                      }
                      className="rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        if (!useMonetizationStore.getState().guardProFeature('reels_teleprompter')) {
                          return;
                        }
                        setTeleprompterOpen(true);
                      }}
                    >
                      <MonitorPlay className="h-3.5 w-3.5" />
                      Teleprompter
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => void handleCopyScript()}>
                      {copiedMarkdown ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedMarkdown ? 'Disalin' : 'Salin Script'}
                    </Button>
                    <Button size="sm" variant="secondary" onClick={handleExportCsv}>
                      <Download className="h-3.5 w-3.5" />
                      CSV Shotlist
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => void handleExportPdf()}>
                      <FileText className="h-3.5 w-3.5" />
                      Export PDF
                    </Button>
                    <Button size="sm" onClick={() => void handleSaveCurrent()}>
                      <Save className="h-3.5 w-3.5" />
                      Simpan
                    </Button>
                  </div>
                </div>
              </div>

              {/* 3 Hook Variations */}
              <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                  3 Variasi Hook (3 Detik Pertama — A/B Test Pembuka)
                </p>
                <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
                  {activeScript.hookVariations.map((hook, idx) => (
                    <div
                      key={idx}
                      className="flex flex-col justify-between gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/60 p-2.5 text-xs"
                    >
                      <p className="text-[var(--text-primary)]">
                        <span className="font-bold text-[var(--editorial-highlight)]">Hook {idx + 1}: </span>
                        {hook}
                      </p>
                      <button
                        type="button"
                        onClick={() => handleApplyHook(hook)}
                        className="self-start text-[11px] font-semibold text-[var(--editorial-highlight)] hover:underline cursor-pointer"
                      >
                        Pakai di Scene 1 →
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Scene-by-Scene Storyboard Editor */}
              <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                    Storyboard &amp; Naskah Scene-by-Scene ({activeScript.scenes.length} Scene)
                  </h2>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      updateActiveScenes([
                        ...activeScript.scenes,
                        {
                          id: createId('scn'),
                          sceneNumber: activeScript.scenes.length + 1,
                          phase: 'value',
                          timeRange: '00:00 - 00:05',
                          durationSec: 5,
                          visualShot: 'B-roll atau medium shot kamera',
                          spokenAudio: '',
                          onScreenText: '',
                        },
                      ])
                    }
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah Scene
                  </Button>
                </div>

                <div className="space-y-2.5">
                  {activeScript.scenes.map((scene, idx) => (
                    <div
                      key={scene.id}
                      className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/45 p-3 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge>Scene {idx + 1}</Badge>
                          <span className="font-mono text-xs font-semibold text-[var(--editorial-highlight)]">
                            {scene.timeRange}
                          </span>
                          <select
                            value={scene.phase}
                            onChange={(e) => {
                              const next = activeScript.scenes.map((s, i) =>
                                i === idx ? { ...s, phase: e.target.value as VideoScenePhase } : s
                              );
                              updateActiveScenes(next);
                            }}
                            className="rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-0.5 text-[11px] font-semibold uppercase"
                          >
                            <option value="hook">HOOK</option>
                            <option value="problem">PROBLEM</option>
                            <option value="value">VALUE</option>
                            <option value="proof">PROOF</option>
                            <option value="cta">CTA</option>
                          </select>

                          <label className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                            Durasi:
                            <input
                              type="number"
                              min={2}
                              max={60}
                              value={scene.durationSec}
                              onChange={(e) => {
                                const next = activeScript.scenes.map((s, i) =>
                                  i === idx ? { ...s, durationSec: Math.max(2, Number(e.target.value) || 2) } : s
                                );
                                updateActiveScenes(next);
                              }}
                              className="w-14 rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-1.5 py-0.5 text-xs text-[var(--text-primary)]"
                            />
                            dtk
                          </label>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => {
                              const copy = [...activeScript.scenes];
                              [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                              updateActiveScenes(copy);
                            }}
                            className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-elevated)] disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === activeScript.scenes.length - 1}
                            onClick={() => {
                              const copy = [...activeScript.scenes];
                              [copy[idx + 1], copy[idx]] = [copy[idx], copy[idx + 1]];
                              updateActiveScenes(copy);
                            }}
                            className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-elevated)] disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={activeScript.scenes.length <= 1}
                            onClick={() =>
                              updateActiveScenes(activeScript.scenes.filter((_, i) => i !== idx))
                            }
                            className="rounded-lg p-1 text-[var(--text-muted)] hover:text-[var(--danger-color)] disabled:opacity-30 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                        <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                          Spoken Audio / Voice Over (Dibaca)
                          <textarea
                            rows={2}
                            value={scene.spokenAudio}
                            onChange={(e) => {
                              const next = activeScript.scenes.map((s, i) =>
                                i === idx ? { ...s, spokenAudio: e.target.value } : s
                              );
                              updateActiveScenes(next);
                            }}
                            className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                          />
                        </label>

                        <div className="space-y-2">
                          <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                            Arahan Visual / Shot Kamera
                            <input
                              type="text"
                              value={scene.visualShot}
                              onChange={(e) => {
                                const next = activeScript.scenes.map((s, i) =>
                                  i === idx ? { ...s, visualShot: e.target.value } : s
                                );
                                updateActiveScenes(next);
                              }}
                              className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                            />
                          </label>

                          <div className="grid grid-cols-2 gap-2">
                            <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                              Teks Di Layar
                              <input
                                type="text"
                                value={scene.onScreenText}
                                onChange={(e) => {
                                  const next = activeScript.scenes.map((s, i) =>
                                    i === idx ? { ...s, onScreenText: e.target.value } : s
                                  );
                                  updateActiveScenes(next);
                                }}
                                className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                              />
                            </label>
                            <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                              SFX / Transisi
                              <input
                                type="text"
                                value={scene.sfxNote || ''}
                                onChange={(e) => {
                                  const next = activeScript.scenes.map((s, i) =>
                                    i === idx ? { ...s, sfxNote: e.target.value } : s
                                  );
                                  updateActiveScenes(next);
                                }}
                                className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                              />
                            </label>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* B-Roll Checklist & Caption */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                    Checklist Pengambilan B-Roll
                  </p>
                  <ul className="space-y-1.5 text-xs text-[var(--text-secondary)]">
                    {activeScript.brollChecklist.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--editorial-highlight)]" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                    Caption &amp; Hashtags Siap Posting
                  </p>
                  <textarea
                    rows={4}
                    value={activeScript.caption}
                    onChange={(e) => setActiveScript({ ...activeScript, caption: e.target.value })}
                    className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                  />
                  <p className="text-[11px] font-medium text-[var(--editorial-highlight)]">
                    {activeScript.hashtags.join(' ')}
                  </p>
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      <TeleprompterModal
        script={activeScript}
        open={teleprompterOpen}
        onClose={() => setTeleprompterOpen(false)}
      />
    </div>
  );
}
