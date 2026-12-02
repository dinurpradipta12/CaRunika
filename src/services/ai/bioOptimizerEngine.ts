import {
  callDirectBrowserAI,
  getStoredProviderKey,
  type CloudProviderId,
} from '@/services/ai/byokStorage';
import { CORE_HUMAN_VOICE_DIRECTIVE } from '@/services/ai/roleSkillLibrary';
import type {
  BioCriticalEvaluationItem,
  BioNameEvaluationItem,
  BioOptimizationResult,
  BioPlatform,
} from '@/types/bioOptimizer';

function normalizePlatform(raw: unknown): BioPlatform {
  const s = String(raw || '').toLowerCase();
  if (s.includes('tiktok')) return 'tiktok';
  if (s.includes('linkedin')) return 'linkedin';
  return 'instagram';
}

function clampScore(v: unknown, fallback: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function normalizeStatus(v: unknown, score: number): 'weak' | 'fair' | 'strong' {
  const s = String(v || '').toLowerCase();
  if (s === 'weak' || s === 'fair' || s === 'strong') return s;
  if (score >= 78) return 'strong';
  if (score >= 55) return 'fair';
  return 'weak';
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  const candidates: string[] = [];
  const bioTag = trimmed.match(/<bio_json>([\s\S]*?)<\/bio_json>/i);
  if (bioTag?.[1]) candidates.push(bioTag[1].trim());
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) candidates.push(fenced[1].trim());
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }

  for (const c of candidates) {
    try {
      const parsed = JSON.parse(c) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // try next candidate
    }
  }
  return null;
}

function normalizeBioResult(
  obj: Record<string, unknown>,
  prev?: BioOptimizationResult | null
): BioOptimizationResult {
  const beforeRec = (obj.before && typeof obj.before === 'object' ? obj.before : {}) as Record<string, unknown>;
  const afterRec = (obj.after && typeof obj.after === 'object' ? obj.after : {}) as Record<string, unknown>;
  const impRec = (obj.improvements && typeof obj.improvements === 'object' ? obj.improvements : {}) as Record<
    string,
    unknown
  >;

  const beforeScore = clampScore(obj.beforeScore, prev?.beforeScore ?? 58);
  const afterScore = clampScore(obj.afterScore, Math.max(beforeScore + 22, 88));

  const rawNameEvals = Array.isArray(obj.nameEvaluations) ? obj.nameEvaluations : [];
  const nameEvaluations: BioNameEvaluationItem[] =
    rawNameEvals.length > 0
      ? rawNameEvals.slice(0, 5).map((item, idx) => {
          const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          const bScore = clampScore(rec.beforeScore, 52 + idx * 4);
          const aScore = clampScore(rec.afterScore, Math.min(96, bScore + 30));
          return {
            id: `ne-${idx + 1}`,
            metric: String(rec.metric || `Evaluasi Nama #${idx + 1}`).trim(),
            beforeScore: bScore,
            afterScore: aScore,
            beforeStatus: normalizeStatus(rec.beforeStatus, bScore),
            afterStatus: normalizeStatus(rec.afterStatus, aScore),
            beforeNote: String(rec.beforeNote || 'Belum mengandung kata kunci pencarian audiens.').trim(),
            afterNote: String(rec.afterNote || 'Sudah jelas, mudah dicari, dan langsung menjelaskan keahlian.').trim(),
          };
        })
      : [
          {
            id: 'ne-1',
            metric: 'SEO & Searchability Nama',
            beforeScore: 48,
            afterScore: 91,
            beforeStatus: 'weak',
            afterStatus: 'strong',
            beforeNote: 'Display Name hanya berisi nama pribadi tanpa kata kunci niche yang dicari audiens.',
            afterNote: 'Menggabungkan nama + kata kunci profesi/niche agar mudah ditemukan di kolom pencarian.',
          },
          {
            id: 'ne-2',
            metric: 'Kejelasan Niche & Value',
            beforeScore: 54,
            afterScore: 90,
            beforeStatus: 'weak',
            afterStatus: 'strong',
            beforeNote: 'Pengunjung baru butuh lebih dari 3 detik untuk paham akun ini membahas apa.',
            afterNote: 'Dalam 2 detik pertama langsung jelas untuk siapa akun ini dan hasil apa yang dibantu.',
          },
          {
            id: 'ne-3',
            metric: 'Daya Ingat & Brandability',
            beforeScore: 66,
            afterScore: 89,
            beforeStatus: 'fair',
            afterStatus: 'strong',
            beforeNote: 'Username masih bisa dirapikan agar lebih mudah dieja dan disebut ulang.',
            afterNote: 'Ringkas, bersih tanpa simbol berlebih, dan langsung melekat sebagai identitas kreator.',
          },
        ];

  const rawCrit = Array.isArray(obj.criticalEvaluations) ? obj.criticalEvaluations : [];
  const criticalEvaluations: BioCriticalEvaluationItem[] =
    rawCrit.length > 0
      ? rawCrit.slice(0, 5).map((item, idx) => {
          const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          return {
            id: `ce-${idx + 1}`,
            area: String(rec.area || `Poin Evaluasi #${idx + 1}`).trim(),
            issue: String(rec.issue || 'Pesan utama bio masih terlalu umum.').trim(),
            action: String(rec.action || 'Pertajam proposisi nilai + 1 CTA spesifik.').trim(),
          };
        })
      : [
          {
            id: 'ce-1',
            area: 'Baris 1 (Positioning)',
            issue: 'Belum menyebut spesifik siapa audiens yang dibantu dan masalah apa yang diselesaikan.',
            action: 'Tulis format [Bantu Siapa] + [Capai Hasil Spesifik] secara ringkas.',
          },
          {
            id: 'ce-2',
            area: 'CTA & Link Bio',
            issue: 'Belum ada alasan jelas kenapa pengunjung harus klik link atau kirim DM sekarang.',
            action: 'Tambahkan 1 CTA rendah friksi yang mengarah ke lead magnet, portofolio, atau produk utama.',
          },
        ];

  return {
    id: prev?.id || `bio_${Date.now().toString(36)}`,
    createdAt: new Date().toISOString(),
    platform: normalizePlatform(obj.platform || prev?.platform),
    summary: String(
      obj.summary ||
        'Profil punya potensi kuat, tetapi Display Name belum mengandung kata kunci pencarian dan baris bio belum langsung menjelaskan manfaat konkret bagi pengunjung baru.'
    ).trim(),
    beforeScore,
    afterScore,
    before: {
      username: String(beforeRec.username || prev?.before.username || '@username_kamu').trim(),
      displayName: String(beforeRec.displayName || prev?.before.displayName || 'Nama Profil Saat Ini').trim(),
      bio: String(beforeRec.bio || prev?.before.bio || 'Bio saat ini terbaca dari screenshot profil.').trim(),
      ctaLink: String(beforeRec.ctaLink || prev?.before.ctaLink || 'Belum ada CTA link').trim(),
      category: typeof beforeRec.category === 'string' ? beforeRec.category.trim() : prev?.before.category,
      statsLabel: typeof beforeRec.statsLabel === 'string' ? beforeRec.statsLabel.trim() : prev?.before.statsLabel,
    },
    after: {
      username: String(afterRec.username || beforeRec.username || prev?.after.username || '@username_kamu').trim(),
      displayName: String(afterRec.displayName || prev?.after.displayName || 'Nama | Niche & Keahlian Utama').trim(),
      bio: String(
        afterRec.bio ||
          prev?.after.bio ||
          'Bantu [target audiens] kuasai [hasil konkret] tanpa ribet.\nTips praktis, studi kasus & framework tiap minggu.\nCek template & panduan di bawah 👇'
      ).trim(),
      ctaLink: String(afterRec.ctaLink || beforeRec.ctaLink || prev?.after.ctaLink || 'lynk.id/link-utama').trim(),
      category: typeof afterRec.category === 'string' ? afterRec.category.trim() : prev?.after.category,
    },
    improvements: {
      usernameNote: String(
        impRec.usernameNote || 'Pertahankan agar mudah dicari; hindari angka/simbol berlebihan.'
      ).trim(),
      nameNote: String(
        impRec.nameNote || 'Tambahkan kata kunci niche di Display Name agar muncul di pencarian platform.'
      ).trim(),
      bioNote: String(
        impRec.bioNote || 'Ubah menjadi 3 baris tajam: Siapa yang dibantu -> Bukti/topik rutin -> 1 CTA jelas.'
      ).trim(),
      ctaNote: String(
        impRec.ctaNote || 'Gunakan 1 ajakan klik yang memberi alasan/manfaat nyata.'
      ).trim(),
    },
    nameEvaluations,
    criticalEvaluations,
    optimizedApplied: prev?.optimizedApplied ?? false,
  };
}

function buildBioOptimizerSystemPrompt(): string {
  return [
    `Kamu adalah Senior Social Media Bio & Profile Conversion Auditor di Cozel App.`,
    CORE_HUMAN_VOICE_DIRECTIVE,
    ``,
    `TUGAS UTAMA:`,
    `Analisis screenshot profil media sosial (Instagram, TikTok, atau LinkedIn) yang dikirim user secara tajam, objektif, dan realistis.`,
    `Baca teks asli yang terlihat di screenshot (username, display name, kategori, bio asli, link CTA, dan ringkasan statistik bila terlihat). DILARANG mengarang data yang tidak ada di screenshot.`,
    `Susun perbaikan bio yang jauh lebih efektif (mudah dicari di search, jelas untuk siapa, membangun kredibilitas, dan punya 1 CTA tajam yang sesuai batas karakter platform: IG <= 150 karakter, TikTok <= 80 karakter, LinkedIn headline <= 220 karakter).`,
    ``,
    `FORMAT OUTPUT WAJIB:`,
    `Kembalikan HANYA SATU blok JSON valid di dalam tag <bio_json>...</bio_json> tanpa teks lain yang memutus JSON:`,
    `<bio_json>{`,
    `  "platform": "instagram | tiktok | linkedin",`,
    `  "summary": "Ringkasan evaluasi tajam 2-3 kalimat mengenai kondisi profil saat ini dan dampak perbaikan yang disarankan.",`,
    `  "beforeScore": 58,`,
    `  "afterScore": 91,`,
    `  "before": {`,
    `    "username": "@username_asli_dari_screenshot",`,
    `    "displayName": "Nama asli dari screenshot",`,
    `    "bio": "Teks bio asli dari screenshot (pakai \\n untuk baris baru)",`,
    `    "ctaLink": "Link atau CTA yang terlihat (atau 'Belum ada link')",`,
    `    "category": "Kategori akun jika terlihat",`,
    `    "statsLabel": "Ringkasan post/followers jika terlihat"`,
    `  },`,
    `  "after": {`,
    `    "username": "@username_saran_atau_tetap",`,
    `    "displayName": "Nama + Kata Kunci Niche yang Efektif",`,
    `    "bio": "Baris 1 proposisi nilai tajam\\nBaris 2 bukti/topik rutin\\nBaris 3 CTA spesifik",`,
    `    "ctaLink": "Saran teks/tujuan link yang lebih mengonversi",`,
    `    "category": "Saran kategori akun"`,
    `  },`,
    `  "improvements": {`,
    `    "usernameNote": "Evaluasi & saran spesifik untuk username",`,
    `    "nameNote": "Evaluasi & saran spesifik untuk Display Name (SEO pencarian)",`,
    `    "bioNote": "Penjelasan kenapa struktur bio baru jauh lebih kuat",`,
    `    "ctaNote": "Saran optimasi link/CTA"`,
    `  },`,
    `  "nameEvaluations": [`,
    `    {"metric": "SEO & Searchability Nama", "beforeScore": 45, "afterScore": 92, "beforeStatus": "weak", "afterStatus": "strong", "beforeNote": "...", "afterNote": "..."},`,
    `    {"metric": "Kejelasan Niche & Value", "beforeScore": 52, "afterScore": 90, "beforeStatus": "weak", "afterStatus": "strong", "beforeNote": "...", "afterNote": "..."},`,
    `    {"metric": "Daya Ingat & Brandability", "beforeScore": 68, "afterScore": 91, "beforeStatus": "fair", "afterStatus": "strong", "beforeNote": "...", "afterNote": "..."},`,
    `    {"metric": "First-Impression Trust", "beforeScore": 55, "afterScore": 89, "beforeStatus": "fair", "afterStatus": "strong", "beforeNote": "...", "afterNote": "..."}`,
    `  ],`,
    `  "criticalEvaluations": [`,
    `    {"area": "Nama / SEO", "issue": "Masalah spesifik yang ditemukan", "action": "Langkah perbaikan konkret"},`,
    `    {"area": "Proposisi Nilai Bio", "issue": "...", "action": "..."},`,
    `    {"area": "CTA & Konversi", "issue": "...", "action": "..."}`,
    `  ]`,
    `}</bio_json>`,
  ].join('\n');
}

export async function analyzeBioScreenshotWithAI(options: {
  provider: CloudProviderId;
  model: string;
  imageDataUrl?: string;
  userNotes?: string;
  existingResult?: BioOptimizationResult | null;
}): Promise<{ result: BioOptimizationResult; replySummary: string }> {
  const apiKey = getStoredProviderKey(options.provider);
  if (!apiKey) {
    throw new Error('API Key provider AI belum terhubung. Hubungkan Gemini/OpenAI/Claude di Settings -> AI & Usage.');
  }

  const userPrompt = options.existingResult
    ? [
        `Perbarui dan pertajam optimasi bio berikut berdasarkan permintaan user: "${options.userNotes || 'Buat versi bio yang lebih efektif, natural, dan tinggi konversi'}".`,
        `Data profil sebelumnya: ${JSON.stringify({
          platform: options.existingResult.platform,
          before: options.existingResult.before,
          after: options.existingResult.after,
        })}`,
        `Kembalikan JSON lengkap di dalam <bio_json>...</bio_json>.`,
      ].join('\n')
    : [
        `Tolong audit screenshot profil media sosial ini dan buatkan rekomendasi perbaikan Bio Optimizer yang lengkap.`,
        options.userNotes?.trim() ? `Catatan konteks dari user: ${options.userNotes.trim()}` : '',
        `Kembalikan JSON lengkap di dalam <bio_json>...</bio_json>.`,
      ]
        .filter(Boolean)
        .join('\n');

  const rawReply = await callDirectBrowserAI({
    provider: options.provider,
    apiKey,
    model: options.model,
    turns: [{ role: 'user', content: userPrompt }],
    systemPrompt: buildBioOptimizerSystemPrompt(),
    imageDataUrl: options.imageDataUrl,
  });

  const parsed = extractJsonObject(rawReply);
  if (!parsed) {
    throw new Error('Model AI tidak mengembalikan struktur evaluasi bio yang valid. Coba ulangi atau gunakan Gemini / GPT-4o / Claude.');
  }

  const result = normalizeBioResult(parsed, options.existingResult);
  const replySummary = `Audit **Bio Optimizer (${result.platform.toUpperCase()})** selesai! Skor efektivitas meningkat dari **${result.beforeScore}/100 → ${result.afterScore}/100**.\n\n${result.summary}\n\nCek papan whiteboard **Bio Optimizer** di kanan — klik **Sarankan Bio yang Efektif** untuk melihat preview profil terbaru & bandingkan mode **Sebelum / Sesudah**.`;
  return { result, replySummary };
}

export function generateLocalBioFallback(notes?: string): BioOptimizationResult {
  const cleanNotes = (notes || '').trim();
  return normalizeBioResult({
    platform: /tiktok/i.test(cleanNotes)
      ? 'tiktok'
      : /linkedin/i.test(cleanNotes)
        ? 'linkedin'
        : 'instagram',
    summary:
      'Mode lokal aktif (hubungkan Gemini/OpenAI/Claude di Settings agar AI Vision bisa membaca teks langsung dari gambar screenshot profilmu). Berikut struktur template optimasi bio siap pakai.',
    beforeScore: 54,
    afterScore: 90,
    before: {
      username: '@profil_kamu',
      displayName: 'Nama Akun Saat Ini',
      bio: cleanNotes || 'Bio awal dari profil yang diunggah.',
      ctaLink: 'Belum ada CTA jelas',
    },
    after: {
      username: '@profil_kamu',
      displayName: 'Nama Kamu | Niche & Keahlian',
      bio: 'Bantu audiens target selesaikan masalah utama dengan cara praktis.\nFramework & studi kasus nyata tiap minggu.\nAmbil panduan / kerja bareng di sini 👇',
      ctaLink: 'lynk.id/profil-kamu',
    },
  });
}
