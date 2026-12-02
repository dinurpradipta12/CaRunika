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
  const readAccuracyPercent = clampScore(obj.readAccuracyPercent, prev?.readAccuracyPercent ?? 96);
  const readNotes =
    typeof obj.readNotes === 'string' && obj.readNotes.trim()
      ? obj.readNotes.trim()
      : prev?.readNotes;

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
    readAccuracyPercent,
    readNotes,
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
    `Kamu adalah praktisi Social Media Strategist & Profile Auditor senior di Cozel App.`,
    CORE_HUMAN_VOICE_DIRECTIVE,
    ``,
    `ATURAN KETEPATAN BACA (OCR VISION — WAJIB 100% AKURAT):`,
    `1. Baca teks ASLI yang tercetak di gambar screenshot profil (Instagram / TikTok / LinkedIn) huruf demi huruf secara verbatim: @username, Display Name, kategori akun, setiap baris bio, link/CTA, dan angka followers/post jika terlihat.`,
    `2. DILARANG KERAS mengarang, menebak, atau mengganti nama asli / identitas pemilik akun! Jika di gambar tertulis "Dinur" atau "@dinurpradiptaa", maka di "before" DAN "after" WAJIB mempertahankan nama asli "Dinur" / identitas aslinya — jangan pernah menciptakan nama orang lain.`,
    `3. Hitung jujur "readAccuracyPercent" (0-100): 96-99 jika username, nama, dan seluruh baris bio terbaca tajam; 85-95 jika ada 1-2 kata/emoji agak kecil; <85 jika gambar buram/terpotong.`,
    `4. Di "summary" dan catatan evaluasi, WAJIB rujuk langsung isi nyata yang tertulis di bio asli user (bukan komentar generik yang bisa ditempel ke akun siapa saja).`,
    ``,
    `ATURAN GAYA BAHASA (ANTI-AI & NATURAL SEPERTI PRAKTISI MANUSIA):`,
    `- Tulis dengan bahasa Indonesia yang santai, jujur, lugas, dan langsung ke inti — seperti teman sesama kreator/strategist yang lagi bedah profil bareng.`,
    `- DILARANG memakai kalimat kaku/klise AI seperti: "berorientasi hasil (outcome-based)", "deskriptif-pasif", "calon klien potensial", "memangkas gesekan komunikasi", "meningkatkan kredibilitas secara signifikan", "langkah wajib", "di era digital", "mengubah fokus dari X menjadi Y".`,
    `- Buat saran bio yang benar-benar enak dibaca manusia, sesuai batas karakter platform (IG <= 150 karakter, TikTok <= 80 karakter, LinkedIn headline <= 220 karakter), tidak berlebihan emoji, dan tetap terasa seperti suara asli pemilik akun.`,
    ``,
    `FORMAT OUTPUT WAJIB:`,
    `Kembalikan HANYA SATU blok JSON valid di dalam tag <bio_json>...</bio_json>:`,
    `<bio_json>{`,
    `  "platform": "instagram | tiktok | linkedin",`,
    `  "readAccuracyPercent": 98,`,
    `  "readNotes": "Username, Display Name, dan seluruh baris bio terbaca jelas dari gambar.",`,
    `  "summary": "Ringkasan audit 2 kalimat yang natural, jujur, dan menyebut langsung kondisi bio asli user.",`,
    `  "beforeScore": 62,`,
    `  "afterScore": 91,`,
    `  "before": {`,
    `    "username": "@username_persis_dari_gambar",`,
    `    "displayName": "Nama persis dari gambar",`,
    `    "bio": "Teks bio persis dari gambar (pakai \\n untuk baris baru)",`,
    `    "ctaLink": "Link persis dari gambar (atau 'Belum ada link')",`,
    `    "category": "Kategori persis dari gambar jika ada",`,
    `    "statsLabel": "Ringkasan post/followers persis dari gambar jika terlihat"`,
    `  },`,
    `  "after": {`,
    `    "username": "@username_tetap_atau_saran_berbasis_nama_asli",`,
    `    "displayName": "Nama Asli User | Kata Kunci Niche",`,
    `    "bio": "Baris 1: bantu siapa / bahas apa secara konkret\\nBaris 2: bukti/karya/konten rutin\\nBaris 3: 1 CTA ringan yang jelas",`,
    `    "ctaLink": "Saran link/label CTA yang relevan",`,
    `    "category": "Saran kategori akun"`,
    `  },`,
    `  "improvements": {`,
    `    "usernameNote": "Catatan singkat & natural soal username asli user",`,
    `    "nameNote": "Catatan singkat & natural soal Display Name asli user + kenapa perlu kata kunci niche",`,
    `    "bioNote": "Alasan praktis kenapa susunan bio baru lebih gampang ditangkap orang baru dalam 3 detik",`,
    `    "ctaNote": "Saran CTA yang simpel dan nggak maksa"`,
    `  },`,
    `  "nameEvaluations": [`,
    `    {"metric": "SEO & Searchability Nama", "beforeScore": 48, "afterScore": 92, "beforeStatus": "weak", "afterStatus": "strong", "beforeNote": "Catatan konkret dari nama asli...", "afterNote": "..."},`,
    `    {"metric": "Kejelasan Niche & Value", "beforeScore": 55, "afterScore": 90, "beforeStatus": "fair", "afterStatus": "strong", "beforeNote": "...", "afterNote": "..."},`,
    `    {"metric": "Daya Ingat & Brandability", "beforeScore": 70, "afterScore": 91, "beforeStatus": "fair", "afterStatus": "strong", "beforeNote": "...", "afterNote": "..."},`,
    `    {"metric": "Kesan Pertama (Trust)", "beforeScore": 58, "afterScore": 89, "beforeStatus": "fair", "afterStatus": "strong", "beforeNote": "...", "afterNote": "..."}`,
    `  ],`,
    `  "criticalEvaluations": [`,
    `    {"area": "Nama / SEO", "issue": "Masalah spesifik dari profil asli", "action": "Perbaikan praktisnya"},`,
    `    {"area": "Isi Bio", "issue": "...", "action": "..."},`,
    `    {"area": "Link & Ajakan Klik", "issue": "...", "action": "..."}`,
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
  const replySummary = `Audit **Bio Optimizer (${result.platform.toUpperCase()})** selesai untuk **${result.before.username}** (${result.before.displayName}).\n- **Akurasi Baca Vision**: ${result.readAccuracyPercent}%\n- **Skor Bio**: ${result.beforeScore}/100 → **${result.afterScore}/100**\n\n${result.summary}\n\nCek papan whiteboard di kanan — klik **Sarankan Bio yang Efektif** buat lihat preview profil barumu & bandingkan **Sebelum / Sesudah**.`;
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
