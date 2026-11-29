import {
  callDirectBrowserAI,
  listConnectedProviderRecords,
  type CloudProviderId,
} from '@/services/ai/byokStorage';
import { buildBrandVoiceSystemDirective } from '@/services/brands/brandVoiceService';
import type { BrandSnapshot, Project } from '@/types/project';
import type {
  GenerateVideoScriptInput,
  VideoDurationTarget,
  VideoPlatform,
  VideoSceneItem,
  VideoScenePhase,
  VideoScriptRecord,
  VideoScriptStyle,
} from '@/types/videoScript';
import { createId } from '@/utils/id';

const WORDS_PER_SEC_ID = 2.3;

export const VIDEO_STYLE_LABELS: Record<VideoScriptStyle, string> = {
  'talking-head': 'Talking Head Direct',
  storytelling: 'Storytelling / Studi Kasus',
  'problem-solution': 'Problem → Agitate → Solution',
  'listicle-fast': 'Fast Listicle (3-5 Poin)',
  'b-roll-voiceover': 'B-Roll + Voice Over',
  'pov-skit': 'POV / Mini Skit Relatable',
};

export const DURATION_SECONDS_MAP: Record<VideoDurationTarget, number> = {
  '15s': 15,
  '30s': 30,
  '45s': 45,
  '60s': 60,
  '90s': 90,
};

function formatTimeSec(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Recalculates sequential time ranges (`00:00 - 00:03`), total word count,
 * and estimated spoken duration from scene spoken audio + scene durations.
 */
export function estimateSpeechMetrics(scenes: VideoSceneItem[]): {
  scenes: VideoSceneItem[];
  estimatedWords: number;
  estimatedDurationSec: number;
} {
  let cursor = 0;
  let totalWords = 0;

  const normalized = scenes.map((scene, idx) => {
    const words = scene.spokenAudio.trim().split(/\s+/).filter(Boolean).length;
    totalWords += words;
    const minSpeechSec = Math.max(2, Math.ceil(words / WORDS_PER_SEC_ID));
    const dur = Math.max(2, Number.isFinite(scene.durationSec) && scene.durationSec > 0 ? Math.round(scene.durationSec) : minSpeechSec);
    const startStr = formatTimeSec(cursor);
    cursor += dur;
    const endStr = formatTimeSec(cursor);

    return {
      ...scene,
      sceneNumber: idx + 1,
      durationSec: dur,
      timeRange: `${startStr} - ${endStr}`,
    };
  });

  return {
    scenes: normalized,
    estimatedWords: totalWords,
    estimatedDurationSec: cursor,
  };
}

function sanitizeForbiddenWords(text: string, forbiddenWords?: string[]): string {
  if (!forbiddenWords || forbiddenWords.length === 0) return text;
  let out = text;
  for (const rawWord of forbiddenWords) {
    const w = rawWord.trim();
    if (!w) continue;
    const escaped = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), '').replace(/\s{2,}/g, ' ').trim();
  }
  return out;
}

function buildFallbackVideoDraft(
  input: GenerateVideoScriptInput,
  brand?: BrandSnapshot | null
): Omit<VideoScriptRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt' | 'syncStatus'> {
  const targetSec = DURATION_SECONDS_MAP[input.durationTarget] || 30;
  const topic = input.topic.trim() || 'Strategi Konten Harian yang Lebih Efektif';
  const audience =
    input.targetAudience?.trim() || brand?.targetAudience?.trim() || 'kreator & pemilik bisnis online';
  const product =
    input.productName?.trim() || brand?.products?.[0]?.trim() || 'panduan praktis';
  const objective = input.objective?.trim() || 'Save, Share & Inbound DM';
  const ctaGoal =
    input.ctaGoal?.trim() || `Komen "MAU" atau klik link di bio untuk cek ${product}.`;

  const hookVariations = [
    `Stop buang waktu bikin konten tentang ${topic} sebelum cek 3 detik pertama ini.`,
    `Kenapa konten ${topic} sepi views padahal materinya sudah bagus? Ini penyebab utamanya.`,
    `Cara paling ringkas mengeksekusi ${topic} buat ${audience} tanpa ribet.`,
  ].map((h) => sanitizeForbiddenWords(h, brand?.forbiddenWords));

  const hookDur = 3;
  const ctaDur = targetSec <= 15 ? 3 : 5;
  const midBudget = Math.max(8, targetSec - hookDur - ctaDur);

  const rawScenes: Array<Omit<VideoSceneItem, 'timeRange'>> =
    targetSec <= 15
      ? [
          {
            id: createId('scn'),
            sceneNumber: 1,
            phase: 'hook',
            durationSec: 3,
            visualShot: 'Close-up kamera setinggi mata, ekspresi tegas + gesture jari telunjuk',
            spokenAudio: hookVariations[0],
            onScreenText: `JANGAN SKIP: ${topic.slice(0, 32)}`,
            sfxNote: 'Whoosh pendek + pop',
          },
          {
            id: createId('scn'),
            sceneNumber: 2,
            phase: 'value',
            durationSec: midBudget,
            visualShot: 'Cut ke medium shot + overlay screen / catatan poin cepat',
            spokenAudio: sanitizeForbiddenWords(
              `Kuncinya di satu hal: fokus ke masalah nyata ${audience}, bukan ikut-ikutan format yang lagi ramai doang. Ubah pembuka menjadi janji hasil yang spesifik.`,
              brand?.forbiddenWords
            ),
            onScreenText: 'Fokus 1 Masalah Spesifik → Hasil Nyata',
            sfxNote: 'Soft riser',
          },
          {
            id: createId('scn'),
            sceneNumber: 3,
            phase: 'cta',
            durationSec: ctaDur,
            visualShot: 'Zoom-in ringan + arahkan tangan ke bawah menuju kolom komentar/caption',
            spokenAudio: sanitizeForbiddenWords(`Simpan video ini dulu, lalu ${ctaGoal}`, brand?.forbiddenWords),
            onScreenText: `SAVE & ${ctaGoal.slice(0, 28)}`,
            sfxNote: 'Ding penutup',
          },
        ]
      : [
          {
            id: createId('scn'),
            sceneNumber: 1,
            phase: 'hook',
            durationSec: hookDur,
            visualShot: 'Medium close-up langsung ke kamera sambil memegang catatan/properti topik',
            spokenAudio: hookVariations[0],
            onScreenText: `3 DETIK PERTAMA: ${topic.slice(0, 30)}`,
            sfxNote: 'Camera click + whoosh',
          },
          {
            id: createId('scn'),
            sceneNumber: 2,
            phase: 'problem',
            durationSec: Math.round(midBudget * 0.28),
            visualShot: 'Angle agak serong 30° / B-roll layar HP sedang scroll konten lambat',
            spokenAudio: sanitizeForbiddenWords(
              `Banyak ${audience} mengira butuh alat mahal atau upload tiap hari. Padahal penonton skip karena 3 detik awal tidak langsung menyentuh masalah mereka.`,
              brand?.forbiddenWords
            ),
            onScreenText: 'Masalah Utama: Pembuka Terlalu Lambat',
            sfxNote: 'Subtle bass drop',
          },
          {
            id: createId('scn'),
            sceneNumber: 3,
            phase: 'value',
            durationSec: Math.round(midBudget * 0.44),
            visualShot: 'Cut balik ke depan kamera + tampilkan 3 poin teks bertahap di sisi kanan',
            spokenAudio: sanitizeForbiddenWords(
              `Pakai pola 3 langkah ini untuk ${topic}: Pertama, sebutkan masalah spesifik dalam satu kalimat. Kedua, tunjukkan satu contoh nyata yang bisa langsung dicoba hari ini. Ketiga, tutup dengan alasan kuat kenapa mereka perlu simpan.`,
              brand?.forbiddenWords
            ),
            onScreenText: '1. Masalah Spesifik • 2. Contoh Nyata • 3. Alasan Save',
            sfxNote: 'Pop di setiap angka 1-2-3',
          },
          {
            id: createId('scn'),
            sceneNumber: 4,
            phase: 'proof',
            durationSec: Math.max(4, midBudget - Math.round(midBudget * 0.28) - Math.round(midBudget * 0.44)),
            visualShot: 'B-roll hasil kerja / preview catatan rapi / before-after singkat',
            spokenAudio: sanitizeForbiddenWords(
              `Begitu struktur ini dipakai konsisten, penonton jauh lebih betah menonton sampai akhir dan rasio ${objective} ikut naik.`,
              brand?.forbiddenWords
            ),
            onScreenText: 'Retensi Naik • Lebih Mudah Dipraktikkan',
            sfxNote: 'Clean transition',
          },
          {
            id: createId('scn'),
            sceneNumber: 5,
            phase: 'cta',
            durationSec: ctaDur,
            visualShot: 'Tatap kamera tenang + kartu CTA muncul di bawah frame',
            spokenAudio: sanitizeForbiddenWords(ctaGoal, brand?.forbiddenWords),
            onScreenText: ctaGoal.slice(0, 42),
            sfxNote: 'Soft chime',
          },
        ];

  const scenesWithRange: VideoSceneItem[] = rawScenes.map((s) => ({ ...s, timeRange: '00:00 - 00:03' }));
  const metrics = estimateSpeechMetrics(scenesWithRange);

  return {
    brandId: brand?.id,
    brandName: brand?.name,
    title: sanitizeForbiddenWords(topic, brand?.forbiddenWords),
    topic,
    platform: input.platform,
    durationTarget: input.durationTarget,
    style: input.style,
    objective,
    targetAudience: audience,
    hookVariations,
    scenes: metrics.scenes,
    caption: sanitizeForbiddenWords(
      `Sering bingung eksekusi ${topic}?\n\nSimpan checklist 3 langkah dari video ini biar rekaman berikutnya jauh lebih cepat dan terarah.\n\n${ctaGoal}`,
      brand?.forbiddenWords
    ),
    hashtags: ['#KontenKreator', '#TipsKonten', '#ReelsIndonesia', '#StrategiKonten'],
    brollChecklist: [
      'Shot wajah medium close-up dengan pencahayaan depan (window light / softbox)',
      'Cutaway tangan mengetik / menulis catatan topik di meja kerja',
      'Screen recording singkat contoh sebelum vs sesudah di HP',
    ],
    estimatedWords: metrics.estimatedWords,
    estimatedDurationSec: metrics.estimatedDurationSec,
    pipelineStage: 'drafting',
  };
}

function tryExtractJson(raw: string): Record<string, unknown> | null {
  const cleaned = raw
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace < 0 || lastBrace <= firstBrace) return null;
  try {
    return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function generateVideoScript(
  input: GenerateVideoScriptInput,
  brand?: BrandSnapshot | null
): Promise<{
  draft: Omit<VideoScriptRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt' | 'syncStatus'>;
  usedAI: boolean;
}> {
  const fallback = buildFallbackVideoDraft(input, brand);
  const connected = listConnectedProviderRecords();
  const preferredOrder: CloudProviderId[] = ['gemini', 'openai', 'anthropic', 'openrouter', 'groq', 'deepseek', 'grok', 'mistral'];
  const chosen = preferredOrder.map((id) => connected.find((c) => c.meta.id === id)).find(Boolean);

  if (!chosen) {
    return { draft: fallback, usedAI: false };
  }

  const model = chosen.record.availableModels?.[0]?.id || chosen.meta.defaultModel;
  const brandDirective = buildBrandVoiceSystemDirective(brand);
  const systemPrompt = [
    'Kamu adalah Scriptwriter Reels / TikTok / YouTube Shorts profesional berbahasa Indonesia yang menulis naskah natural untuk diucapkan di depan kamera (bukan bahasa buku kaku).',
    brandDirective,
    'WAJIB kembalikan HANYA 1 JSON object valid tanpa markdown fence tambahan.',
  ]
    .filter(Boolean)
    .join('\n\n');

  const prompt = [
    `Buat script video pendek dengan spesifikasi:`,
    `- Topik: ${input.topic}`,
    `- Platform: ${input.platform}`,
    `- Target Durasi: ${input.durationTarget} (${DURATION_SECONDS_MAP[input.durationTarget]} detik)`,
    `- Gaya Video: ${VIDEO_STYLE_LABELS[input.style]}`,
    `- Objective: ${input.objective || 'Save & Share / DM Leads'}`,
    `- Target Audiens: ${input.targetAudience || brand?.targetAudience || 'Audiens umum'}`,
    `- CTA yang diinginkan: ${input.ctaGoal || 'Komen atau simpan video ini'}`,
    '',
    'Struktur JSON wajib:',
    `{
  "title": "Judul singkat script",
  "hookVariations": ["Hook 1 (<=15 kata, 3 detik pertama)", "Hook 2", "Hook 3"],
  "scenes": [
    {
      "phase": "hook | problem | value | proof | cta",
      "durationSec": 3,
      "visualShot": "Arahan kamera / visual B-roll spesifik",
      "spokenAudio": "Kalimat spoken audio / voice over natural siap baca di teleprompter",
      "onScreenText": "Teks besar di layar (maks 7 kata)",
      "sfxNote": "Catatan sound effect singkat"
    }
  ],
  "brollChecklist": ["Shot B-roll 1", "Shot B-roll 2", "Shot B-roll 3"],
  "caption": "Caption siap posting + CTA",
  "hashtags": ["#Tag1", "#Tag2", "#Tag3", "#Tag4"]
}`,
  ].join('\n');

  try {
    const raw = await callDirectBrowserAI({
      provider: chosen.meta.id,
      apiKey: chosen.record.apiKey,
      model,
      systemPrompt,
      prompt,
    });
    const parsed = tryExtractJson(raw);
    if (!parsed || !Array.isArray(parsed.scenes) || parsed.scenes.length === 0) {
      return { draft: fallback, usedAI: false };
    }

    const parsedScenes: VideoSceneItem[] = parsed.scenes.map((rawSc, idx) => {
      const s = rawSc as Record<string, unknown>;
      const phaseRaw = String(s.phase || 'value');
      const phase: VideoScenePhase =
        phaseRaw === 'hook' || phaseRaw === 'problem' || phaseRaw === 'value' || phaseRaw === 'proof' || phaseRaw === 'cta'
          ? phaseRaw
          : idx === 0
            ? 'hook'
            : 'value';
      return {
        id: createId('scn'),
        sceneNumber: idx + 1,
        phase,
        timeRange: '00:00 - 00:03',
        durationSec: Math.max(2, Number(s.durationSec) || 5),
        visualShot: sanitizeForbiddenWords(String(s.visualShot || 'Medium shot ke kamera'), brand?.forbiddenWords),
        spokenAudio: sanitizeForbiddenWords(String(s.spokenAudio || ''), brand?.forbiddenWords),
        onScreenText: sanitizeForbiddenWords(String(s.onScreenText || ''), brand?.forbiddenWords),
        sfxNote: s.sfxNote ? String(s.sfxNote) : undefined,
      };
    });

    const metrics = estimateSpeechMetrics(parsedScenes);
    const hooks = Array.isArray(parsed.hookVariations)
      ? parsed.hookVariations.map((h) => sanitizeForbiddenWords(String(h), brand?.forbiddenWords)).filter(Boolean)
      : fallback.hookVariations;

    return {
      usedAI: true,
      draft: {
        ...fallback,
        title: sanitizeForbiddenWords(String(parsed.title || fallback.title), brand?.forbiddenWords),
        hookVariations: hooks.length > 0 ? hooks : fallback.hookVariations,
        scenes: metrics.scenes,
        brollChecklist: Array.isArray(parsed.brollChecklist)
          ? parsed.brollChecklist.map((x) => String(x)).filter(Boolean)
          : fallback.brollChecklist,
        caption: sanitizeForbiddenWords(String(parsed.caption || fallback.caption), brand?.forbiddenWords),
        hashtags: Array.isArray(parsed.hashtags)
          ? parsed.hashtags.map((h) => String(h)).filter(Boolean)
          : fallback.hashtags,
        estimatedWords: metrics.estimatedWords,
        estimatedDurationSec: metrics.estimatedDurationSec,
      },
    };
  } catch {
    return { draft: fallback, usedAI: false };
  }
}

/**
 * 1-click repurpose: Converts any existing Carousel / Threads / LinkedIn Project slides
 * into a timed shot-by-shot Reels/TikTok script.
 */
export function convertProjectToVideoScript(
  project: Project,
  options?: { platform?: VideoPlatform; durationTarget?: VideoDurationTarget }
): Omit<VideoScriptRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt' | 'syncStatus'> {
  const platform: VideoPlatform = options?.platform || 'reels';
  const slides = project.slides || [];
  const totalSlides = Math.max(1, slides.length);
  const durationTarget: VideoDurationTarget =
    options?.durationTarget || (totalSlides <= 4 ? '30s' : totalSlides <= 7 ? '45s' : '60s');

  const scenes: VideoSceneItem[] = slides.map((slide, idx) => {
    const phase: VideoScenePhase =
      idx === 0
        ? 'hook'
        : idx === slides.length - 1
          ? 'cta'
          : idx === 1
            ? 'problem'
            : 'value';
    const spokenParts = [slide.headline, slide.body].filter((x) => x.trim().length > 0);
    const spokenAudio = spokenParts.join('. ').replace(/\.\./g, '.').trim() || slide.headline;
    const words = spokenAudio.split(/\s+/).filter(Boolean).length;
    const dur = idx === 0 ? 3 : Math.max(4, Math.min(12, Math.ceil(words / WORDS_PER_SEC_ID)));

    return {
      id: createId('scn'),
      sceneNumber: idx + 1,
      phase,
      timeRange: '00:00 - 00:03',
      durationSec: dur,
      visualShot:
        idx === 0
          ? 'Talking head close-up + tampilkan teks hook besar di tengah layar'
          : idx === slides.length - 1
            ? 'Close-up ramah sambil menunjuk kolom komentar/caption CTA'
            : `Speaking to camera / B-roll + overlay poin Slide ${idx + 1}`,
      spokenAudio,
      onScreenText: slide.headline.slice(0, 48),
      sfxNote: idx === 0 ? 'Whoosh + pop' : idx === slides.length - 1 ? 'Soft ding' : 'Pop transisi',
    };
  });

  const metrics = estimateSpeechMetrics(scenes);
  const coverHeadline = slides[0]?.headline || project.title;

  return {
    brandId: project.brandId || undefined,
    brandName: project.brandSnapshot?.name,
    sourceProjectId: project.id,
    title: `${project.title} (Video)`,
    topic: project.title,
    platform,
    durationTarget,
    style: 'talking-head',
    objective: 'Repurpose Carousel → Video Retention & Shares',
    targetAudience: project.brandSnapshot?.targetAudience || 'Audiens utama akun',
    hookVariations: [
      coverHeadline,
      `Jangan lewatkan poin penting soal ${project.title}.`,
      `Versi ringkas ${project.slides.length} poin tentang ${project.title}.`,
    ],
    scenes: metrics.scenes,
    caption: project.caption || `${coverHeadline}\n\nSimpan video ini kalau bermanfaat!`,
    hashtags: project.hashtags && project.hashtags.length > 0 ? project.hashtags : ['#ReelsTips', '#KontenEdukasi'],
    brollChecklist: [
      `Rekam intro hook: "${coverHeadline.slice(0, 45)}" dengan intonasi tegas`,
      'Siapkan B-roll aktivitas / layar demo pendukung poin utama',
      'Sisakan ruang aman atas & bawah untuk teks on-screen Reels/TikTok',
    ],
    estimatedWords: metrics.estimatedWords,
    estimatedDurationSec: metrics.estimatedDurationSec,
    pipelineStage: 'drafting',
    scheduledDate: project.scheduledDate,
  };
}

export function formatTeleprompterText(script: VideoScriptRecord): string {
  return script.scenes
    .map((s) => `[${s.timeRange} • ${s.phase.toUpperCase()}]\n${s.spokenAudio}`)
    .join('\n\n');
}

export function formatVideoScriptMarkdown(script: VideoScriptRecord): string {
  const lines = [
    `# ${script.title}`,
    `Platform: ${script.platform.toUpperCase()} | Target: ${script.durationTarget} | Estimasi: ~${script.estimatedDurationSec} dtk (${script.estimatedWords} kata)`,
    '',
    '## 3 Variasi Hook (3 Detik Pertama)',
    ...script.hookVariations.map((h, i) => `${i + 1}. ${h}`),
    '',
    '## Shotlist & Script Scene-by-Scene',
    ...script.scenes.map(
      (s) =>
        `### Scene ${s.sceneNumber} (${s.timeRange} • ${s.phase.toUpperCase()})\n- Visual/Shot: ${s.visualShot}\n- On-Screen Text: ${s.onScreenText}\n- Spoken Audio (VO): ${s.spokenAudio}${s.sfxNote ? `\n- SFX: ${s.sfxNote}` : ''}`
    ),
    '',
    '## B-Roll Checklist',
    ...script.brollChecklist.map((b) => `- [ ] ${b}`),
    '',
    '## Caption & Hashtags',
    script.caption,
    script.hashtags.join(' '),
  ];
  return lines.join('\n');
}

export function formatVideoScriptCsv(script: VideoScriptRecord): string {
  const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const header = ['Scene', 'Timecode', 'Phase', 'DurationSec', 'VisualShot', 'SpokenAudio', 'OnScreenText', 'SFX'];
  const rows = script.scenes.map((s) =>
    [s.sceneNumber, s.timeRange, s.phase, s.durationSec, s.visualShot, s.spokenAudio, s.onScreenText, s.sfxNote || '']
      .map(q)
      .join(',')
  );
  return [header.join(','), ...rows].join('\n');
}
