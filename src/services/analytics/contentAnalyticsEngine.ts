import Papa from 'papaparse';
import {
  callDirectBrowserAI,
  listConnectedProviderRecords,
  type CloudProviderId,
} from '@/services/ai/byokStorage';
import type {
  AccountCsvPostRow,
  AccountDashboardSummary,
  AccountFormatBreakdown,
  AnalyticsContentFormat,
  AnalyticsPlatform,
  AuditDiagnosticItem,
  ContentAuditDiagnostic,
  ContentPostMetrics,
  PrePublishAuditResult,
  PrePublishCheckItem,
} from '@/types/analytics';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function toSafeNum(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.max(0, val);
  if (typeof val === 'string') {
    const cleaned = val.replace(/[^0-9.,-]/g, '').replace(',', '.');
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
  }
  return 0;
}

function parsePercentOrCount(val: unknown, reach: number): number | undefined {
  if (val === undefined || val === null || val === '') return undefined;
  const raw = toSafeNum(val);
  if (raw <= 0) return undefined;
  if (raw <= 100) return round2(raw);
  if (reach > 0) return clamp(round2((raw / reach) * 100), 0, 100);
  return undefined;
}

export const SAMPLE_ACCOUNT_ANALYTICS_CSV = `Title,Publish time,Post type,Platform,Reach,Impressions,Likes,Comments,Saves,Shares
"Kenapa Reels Sepi Views Padahal Konten Bagus",2026-11-24T19:00:00,Carousel,Instagram,14200,18500,620,48,410,185
"3 Cara Audit Hook dalam 15 Menit",2026-11-22T12:00:00,Carousel,Instagram,11800,15100,490,34,355,140
"Kesalahan Fatal Jadwal Konten UMKM",2026-11-20T19:30:00,Reels,Instagram,9400,11900,310,22,125,84
"Kenapa CTA 'Setuju Nggak?' Sudah Basi",2026-11-18T08:00:00,Threads,Threads,5600,7200,185,42,48,66
"Framework 3-2-1 untuk Tim Kecil",2026-11-16T19:00:00,Carousel,Instagram,15600,20400,710,59,520,230
"Belajar Dari 100 Post Stagnan",2026-11-14T09:00:00,LinkedIn,LinkedIn,4800,6100,164,29,72,54
"Update Promo Akhir Bulan",2026-11-12T15:00:00,Single,Instagram,1450,1900,21,2,4,1
"Behind The Scene Riset Ide",2026-11-10T11:30:00,Single,Instagram,2100,2600,36,4,11,5
"Checklist Evaluasi Akun Sebelum Iklan",2026-11-08T19:15:00,Carousel,Instagram,12900,16300,530,38,395,168
"Tips Singkat Copywriting B2B",2026-11-06T08:30:00,LinkedIn,LinkedIn,5200,6800,192,31,85,62`;

/**
 * Evaluates single-post social media metrics into a composite score, root-cause diagnostics,
 * strengths, and a 1-click rewrite prompt ready for Cozel Create Hub.
 */
export function evaluatePostMetrics(metrics: ContentPostMetrics): ContentAuditDiagnostic {
  const reach = Math.max(1, metrics.reach || 0);
  const interactions = metrics.likes + metrics.comments + metrics.saves + metrics.shares;
  const engagementRatePct = round2((interactions / reach) * 100);
  const saveRatePct = round2((metrics.saves / reach) * 100);
  const shareRatePct = round2((metrics.shares / reach) * 100);
  const commentRatePct = round2((metrics.comments / reach) * 100);
  const nonFollowerRatioPct =
    typeof metrics.nonFollowerReachPct === 'number' && Number.isFinite(metrics.nonFollowerReachPct)
      ? clamp(round2(metrics.nonFollowerReachPct), 0, 100)
      : undefined;

  // Weighted scoring benchmarked for educational/brand accounts (0..100)
  const erPoints = clamp((engagementRatePct / 5.5) * 38, 0, 38);
  const savePoints =
    metrics.platform === 'threads'
      ? clamp(((shareRatePct + saveRatePct) / 2.2) * 24, 0, 24)
      : clamp((saveRatePct / 2.4) * 24, 0, 24);
  const sharePoints = clamp((shareRatePct / 1.2) * 18, 0, 18);
  const reachExpPoints =
    nonFollowerRatioPct !== undefined
      ? clamp((nonFollowerRatioPct / 45) * 20, 0, 20)
      : clamp((commentRatePct / 0.8) * 20, 0, 20);

  const overallScore = clamp(Math.round(erPoints + savePoints + sharePoints + reachExpPoints), 5, 100);
  const grade: 'A' | 'B' | 'C' | 'D' =
    overallScore >= 80 ? 'A' : overallScore >= 62 ? 'B' : overallScore >= 42 ? 'C' : 'D';

  const rootCauses: AuditDiagnosticItem[] = [];
  const strengths: string[] = [];

  if (nonFollowerRatioPct !== undefined) {
    if (nonFollowerRatioPct < 15) {
      rootCauses.push({
        id: 'rc-hook-dist',
        severity: 'critical',
        area: 'hook',
        title: 'Jangkauan Non-Followers Masih Rendah (Hook / Topik Terlalu Sempit)',
        evidence: `Non-Followers hanya ${nonFollowerRatioPct}% dari total Reach (${metrics.reach.toLocaleString('id-ID')}).`,
        fixAction:
          'Ubah 2 detik/kalimat pertama menjadi masalah spesifik atau klaim kontras yang dirasakan audiens baru, bukan cuma pengikut lama.',
      });
    } else if (nonFollowerRatioPct >= 35) {
      strengths.push(
        `Distribusi luar sangat kuat (${nonFollowerRatioPct}% Non-Followers) — topik dan hook berhasil menarik audiens baru.`
      );
    }
  }

  if (metrics.platform !== 'threads' && saveRatePct < 1.2) {
    rootCauses.push({
      id: 'rc-save-rate',
      severity: saveRatePct < 0.5 ? 'critical' : 'warning',
      area: 'value',
      title: 'Save Rate Rendah (Konten Belum Terasa Layak Disimpan)',
      evidence: `Save Rate ${saveRatePct}% (${metrics.saves} saves dari ${metrics.reach.toLocaleString('id-ID')} reach).`,
      fixAction:
        'Tambahkan kerangka langkah kerja (framework/checklist/template konkret) di slide tengah agar audiens merasa rugi kalau tidak menyimpan.',
    });
  } else if (saveRatePct >= 2.0) {
    strengths.push(`Save Rate tinggi (${saveRatePct}%) menandakan materi punya nilai referensi praktis.`);
  }

  if (shareRatePct < 0.5) {
    rootCauses.push({
      id: 'rc-share-rate',
      severity: 'warning',
      area: 'distribution',
      title: 'Share Rate Masih Bisa Ditingkatkan',
      evidence: `Share Rate ${shareRatePct}% (${metrics.shares} shares).`,
      fixAction:
        'Sisipkan 1 kalimat opini tajam atau insight "tamparan halus" yang membuat pembaca ingin mengirimkannya ke tim atau teman.',
    });
  } else if (shareRatePct >= 1.0) {
    strengths.push(`Share Rate sehat (${shareRatePct}%) — konten memicu audiens membagikan ke lingkaran mereka.`);
  }

  if (commentRatePct < 0.25) {
    rootCauses.push({
      id: 'rc-cta-comments',
      severity: 'warning',
      area: 'cta',
      title: 'Komentar & Diskusi Minim (CTA Penutup Kurang Mengundang Respon)',
      evidence: `Comment Rate ${commentRatePct}% (${metrics.comments} komentar).`,
      fixAction:
        'Hindari CTA klise ("Setuju nggak?"). Ganti dengan pertanyaan A vs B spesifik atau minta audiens menyebutkan kendala yang mereka alami.',
    });
  } else if (commentRatePct >= 0.6) {
    strengths.push(`Interaksi diskusi aktif (${commentRatePct}% comment rate) membantu sinyal algoritma.`);
  }

  if (metrics.format === 'reels' && typeof metrics.avgWatchSec === 'number' && metrics.avgWatchSec > 0 && metrics.avgWatchSec < 6) {
    rootCauses.push({
      id: 'rc-reels-watch',
      severity: 'critical',
      area: 'retention',
      title: 'Watch Time Awal Terlalu Pendek',
      evidence: `Rata-rata tonton ${metrics.avgWatchSec} detik.`,
      fixAction:
        'Pangkas intro basa-basi, mulai langsung dengan visual masalah + teks besar kontras tinggi di 1,5 detik pertama.',
    });
  }

  if (engagementRatePct < 2.5) {
    rootCauses.push({
      id: 'rc-er-overall',
      severity: 'warning',
      area: 'retention',
      title: 'Engagement Rate Total di Bawah Benchmark Optimal',
      evidence: `Total ER ${engagementRatePct}% (target sehat minimal 3%–5%+).`,
      fixAction:
        'Padatkan isi slide agar tidak bertele-tele, pertajam transisi antar poin, dan perjelas 1 pesan inti per postingan.',
    });
  } else if (engagementRatePct >= 4.5) {
    strengths.push(`Engagement Rate sangat sehat (${engagementRatePct}%) dibanding total jangkauan.`);
  }

  if (rootCauses.length === 0) {
    rootCauses.push({
      id: 'rc-solid',
      severity: 'good',
      area: 'value',
      title: 'Performa Konten Sudah Solid di Semua Indikator Utama',
      evidence: `Skor keseluruhan ${overallScore}/100 (ER ${engagementRatePct}%, Save ${saveRatePct}%).`,
      fixAction:
        'Duplikasi pola hook & struktur ini menjadi seri lanjutan atau repurpose ke Threads/LinkedIn untuk menjangkau audiens baru.',
    });
  }

  const formatLabel =
    metrics.format === 'threads'
      ? 'Threads'
      : metrics.format === 'linkedin'
        ? 'LinkedIn'
        : 'Carousel Instagram';
  const focusFix = rootCauses
    .filter((r) => r.severity !== 'good')
    .map((r) => `- ${r.title}: ${r.fixAction}`)
    .join('\n');

  const rewritePrompt = [
    `Tolong rombak dan tingkatkan performa konten "${metrics.title || 'Postingan Sebelumnya'}" menjadi **${formatLabel}** yang jauh lebih tajam.`,
    `Data performa sebelumnya: Reach ${metrics.reach.toLocaleString('id-ID')}, ER ${engagementRatePct}%, Save Rate ${saveRatePct}%, Share Rate ${shareRatePct}%${nonFollowerRatioPct !== undefined ? `, Non-Followers ${nonFollowerRatioPct}%` : ''}.`,
    focusFix ? `Fokus perbaikan wajib:\n${focusFix}` : `Pertahankan kualitas hook lalu buat sudut pandang baru yang segar.`,
    metrics.caption?.trim() ? `Materi/Caption sebelumnya:\n${metrics.caption.trim()}` : '',
    `Tulis dengan gaya bahasa Indonesia yang jernih, langsung ke inti masalah, dan sertakan CTA diskusi yang spesifik.`,
  ]
    .filter(Boolean)
    .join('\n\n');

  return {
    overallScore,
    grade,
    engagementRatePct,
    saveRatePct,
    shareRatePct,
    nonFollowerRatioPct,
    rootCauses,
    strengths,
    rewritePrompt,
  };
}

/**
 * Uses the user's connected vision-capable BYOK provider (Gemini / OpenAI / OpenRouter / Anthropic)
 * to extract insight metrics directly from a pasted or uploaded Insights screenshot.
 */
export async function extractMetricsFromInsightScreenshot(
  imageDataUrl: string,
  platform: AnalyticsPlatform
): Promise<{
  metrics: Partial<ContentPostMetrics>;
  aiNarrative?: string;
  providerUsed?: string;
  warning?: string;
}> {
  if (!imageDataUrl || !imageDataUrl.startsWith('data:image/')) {
    return { metrics: {}, warning: 'File gambar screenshot tidak valid.' };
  }

  const connected = listConnectedProviderRecords();
  const preferredOrder: CloudProviderId[] = ['gemini', 'openai', 'openrouter', 'anthropic', 'groq'];
  const chosen = preferredOrder
    .map((id) => connected.find((c) => c.meta.id === id))
    .find(Boolean);

  if (!chosen) {
    return {
      metrics: {},
      warning:
        'Belum ada API AI Vision yang terhubung (misalnya Google Gemini gratis di Settings). Silakan isi angka secara manual atau hubungkan API Key terlebih dahulu.',
    };
  }

  const visionModel =
    chosen.record.availableModels?.[0]?.id || chosen.meta.defaultModel;

  const systemPrompt =
    'Kamu adalah Cozel Vision Insight Extractor. Tugasmu membaca angka metrik dari screenshot analitik media sosial (Instagram Insights, Threads Insights, atau LinkedIn Analytics) dengan akurat tanpa mengarang angka yang tidak terlihat.';

  const prompt = [
    `Baca screenshot Insights platform **${platform.toUpperCase()}** ini dan ekstrak seluruh angka metrik yang terlihat.`,
    `Kembalikan HANYA SATU blok JSON valid dengan skema:`,
    '```json',
    '{',
    '  "title": "judul atau topik singkat jika terlihat, jika tidak kosongkan string",',
    '  "reach": 0,',
    '  "nonFollowerReachPct": null,',
    '  "impressions": 0,',
    '  "likes": 0,',
    '  "comments": 0,',
    '  "saves": 0,',
    '  "shares": 0,',
    '  "profileVisits": 0,',
    '  "avgWatchSec": null,',
    '  "aiNarrative": "2 kalimat analisa singkat Bahasa Indonesia tentang kekuatan & bagian yang paling perlu diperbaiki dari angka di screenshot ini"',
    '}',
    '```',
    `Catatan: Jika suatu angka tertera sebagai persentase (mis. 64% Non-followers), masukkan angkanya di nonFollowerReachPct (0-100). Jika angka memakai singkatan seperti 12.4K atau 1,2rb, konversi ke angka penuh (12400 / 1200).`,
  ].join('\n');

  try {
    const raw = await callDirectBrowserAI({
      provider: chosen.meta.id,
      apiKey: chosen.record.apiKey,
      model: visionModel,
      prompt,
      systemPrompt,
      imageDataUrl,
    });

    const jsonText =
      raw.match(/```json\s*([\s\S]*?)```/i)?.[1] ||
      raw.match(/\{[\s\S]*\}/)?.[0] ||
      raw;

    const parsed = JSON.parse(jsonText) as Record<string, unknown>;
    const reach = Math.round(toSafeNum(parsed.reach || parsed.accountsReached));
    const nonFollowerPct = parsePercentOrCount(parsed.nonFollowerReachPct, reach);
    const avgWatchRaw = parsed.avgWatchSec !== null && parsed.avgWatchSec !== undefined
      ? toSafeNum(parsed.avgWatchSec)
      : 0;

    return {
      providerUsed: `${chosen.meta.name} (${visionModel})`,
      aiNarrative: typeof parsed.aiNarrative === 'string' ? parsed.aiNarrative.trim() : undefined,
      metrics: {
        ...(typeof parsed.title === 'string' && parsed.title.trim()
          ? { title: parsed.title.trim() }
          : {}),
        reach,
        impressions: Math.round(toSafeNum(parsed.impressions || parsed.views)) || undefined,
        nonFollowerReachPct: nonFollowerPct,
        likes: Math.round(toSafeNum(parsed.likes)),
        comments: Math.round(toSafeNum(parsed.comments)),
        saves: Math.round(toSafeNum(parsed.saves)),
        shares: Math.round(toSafeNum(parsed.shares)),
        profileVisits: Math.round(toSafeNum(parsed.profileVisits)) || undefined,
        avgWatchSec: avgWatchRaw > 0 ? round2(avgWatchRaw) : undefined,
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal mengekstrak screenshot.';
    return {
      metrics: {},
      warning: `AI Vision (${chosen.meta.name}) tidak dapat memproses gambar: ${msg}. Anda tetap bisa mengisi angkanya langsung di form.`,
    };
  }
}

const WEEKDAY_NAMES_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

function pickCsvColumn(row: Record<string, string>, candidates: string[]): string {
  const keys = Object.keys(row);
  for (const cand of candidates) {
    const exact = keys.find((k) => k.trim().toLowerCase() === cand.toLowerCase());
    if (exact && row[exact]?.trim()) return row[exact].trim();
  }
  for (const cand of candidates) {
    const partial = keys.find((k) => k.trim().toLowerCase().includes(cand.toLowerCase()));
    if (partial && row[partial]?.trim()) return row[partial].trim();
  }
  return '';
}

function normalizeCsvPlatform(raw: string, fallback: AnalyticsPlatform): AnalyticsPlatform {
  const s = raw.toLowerCase();
  if (s.includes('thread')) return 'threads';
  if (s.includes('linkedin')) return 'linkedin';
  if (s.includes('ig') || s.includes('instagram')) return 'instagram';
  return fallback;
}

function normalizeCsvFormat(raw: string, platform: AnalyticsPlatform): AnalyticsContentFormat {
  const s = raw.toLowerCase();
  if (s.includes('reel') || s.includes('video') || s.includes('short')) return 'reels';
  if (s.includes('carousel') || s.includes('album') || s.includes('multi')) return 'carousel';
  if (s.includes('thread')) return 'threads';
  if (s.includes('linkedin') || s.includes('article') || s.includes('text')) return 'linkedin';
  if (s.includes('single') || s.includes('photo') || s.includes('image')) return 'single';
  if (platform === 'threads') return 'threads';
  if (platform === 'linkedin') return 'linkedin';
  return 'carousel';
}

/**
 * Parses exported Meta Business Suite / LinkedIn Analytics / Indonesian custom CSVs
 * into per-post KPIs, format breakdowns, best posting windows, and strategic recommendations.
 */
export function parseAccountAnalyticsCsv(
  csvText: string,
  defaultPlatform: AnalyticsPlatform = 'instagram'
): {
  rows: AccountCsvPostRow[];
  summary: AccountDashboardSummary;
  warnings: string[];
} {
  const warnings: string[] = [];
  const parsed = Papa.parse<Record<string, string>>(csvText.trim(), {
    header: true,
    skipEmptyLines: true,
  });

  if (parsed.errors.length > 0) {
    warnings.push(`Sebagian baris CSV dilewati (${parsed.errors[0].message}).`);
  }

  const rows: AccountCsvPostRow[] = [];

  for (let idx = 0; idx < parsed.data.length; idx++) {
    const raw = parsed.data[idx];
    const title =
      pickCsvColumn(raw, ['title', 'description', 'caption', 'judul', 'post', 'topik', 'content']) ||
      `Post #${idx + 1}`;
    const publishedAt = pickCsvColumn(raw, ['publish time', 'created date', 'date', 'tanggal', 'waktu']);
    const rawPlatform = pickCsvColumn(raw, ['platform', 'channel', 'network']);
    const rawFormat = pickCsvColumn(raw, ['post type', 'format', 'type', 'tipe', 'media type']);

    const platform = normalizeCsvPlatform(rawPlatform, defaultPlatform);
    const format = normalizeCsvFormat(rawFormat, platform);

    const impressions = Math.round(
      toSafeNum(pickCsvColumn(raw, ['impressions', 'views', 'tayangan', 'post impressions']))
    );
    const rawReach = Math.round(
      toSafeNum(pickCsvColumn(raw, ['reach', 'accounts reached', 'jangkauan', 'unique views']))
    );
    const reach = rawReach > 0 ? rawReach : impressions;
    const likes = Math.round(toSafeNum(pickCsvColumn(raw, ['likes', 'reactions', 'suka', 'like'])));
    const comments = Math.round(toSafeNum(pickCsvColumn(raw, ['comments', 'komentar', 'replies', 'comment'])));
    const saves = Math.round(toSafeNum(pickCsvColumn(raw, ['saves', 'saved', 'simpan', 'bookmarks'])));
    const shares = Math.round(toSafeNum(pickCsvColumn(raw, ['shares', 'reposts', 'bagikan', 'share'])));

    if (reach === 0 && likes === 0 && comments === 0 && saves === 0 && shares === 0) {
      continue;
    }

    const denom = Math.max(1, reach);
    const engagementRatePct = round2(((likes + comments + saves + shares) / denom) * 100);
    const saveRatePct = round2((saves / denom) * 100);

    let dayName: string | undefined;
    let hourLabel: string | undefined;
    if (publishedAt) {
      const dt = new Date(publishedAt);
      if (!Number.isNaN(dt.getTime())) {
        dayName = WEEKDAY_NAMES_ID[dt.getDay()];
        const h = dt.getHours();
        hourLabel = `${String(h).padStart(2, '0')}:00`;
      }
    }

    rows.push({
      id: `csv-row-${idx + 1}`,
      title: title.slice(0, 120),
      publishedAt: publishedAt || undefined,
      dayName,
      hourLabel,
      platform,
      format,
      reach,
      impressions: impressions || reach,
      likes,
      comments,
      saves,
      shares,
      engagementRatePct,
      saveRatePct,
    });
  }

  if (rows.length === 0) {
    return {
      rows: [],
      warnings: [
        ...warnings,
        'Belum ada baris metrik valid yang terbaca. Pastikan CSV memiliki kolom Reach/Impressions dan Likes/Comments/Saves.',
      ],
      summary: {
        totalPosts: 0,
        avgReach: 0,
        avgEngagementRatePct: 0,
        avgSaveRatePct: 0,
        totalSaves: 0,
        totalShares: 0,
        bestDayLabel: '-',
        bestHourLabel: '-',
        topPosts: [],
        bottomPosts: [],
        formatBreakdown: [],
        recommendations: ['Upload CSV dari Meta Business Suite / LinkedIn Analytics atau klik "Coba Data Contoh".'],
      },
    };
  }

  const totalPosts = rows.length;
  const totalReach = rows.reduce((s, r) => s + r.reach, 0);
  const totalSaves = rows.reduce((s, r) => s + r.saves, 0);
  const totalShares = rows.reduce((s, r) => s + r.shares, 0);
  const avgReach = Math.round(totalReach / totalPosts);
  const avgEngagementRatePct = round2(rows.reduce((s, r) => s + r.engagementRatePct, 0) / totalPosts);
  const avgSaveRatePct = round2(rows.reduce((s, r) => s + r.saveRatePct, 0) / totalPosts);

  const byDay = new Map<string, { reachSum: number; count: number }>();
  const byHour = new Map<string, { reachSum: number; count: number }>();
  const byFormat = new Map<AnalyticsContentFormat, AccountCsvPostRow[]>();

  for (const r of rows) {
    if (r.dayName) {
      const prev = byDay.get(r.dayName) || { reachSum: 0, count: 0 };
      byDay.set(r.dayName, { reachSum: prev.reachSum + r.reach, count: prev.count + 1 });
    }
    if (r.hourLabel) {
      const prev = byHour.get(r.hourLabel) || { reachSum: 0, count: 0 };
      byHour.set(r.hourLabel, { reachSum: prev.reachSum + r.reach, count: prev.count + 1 });
    }
    const list = byFormat.get(r.format) || [];
    list.push(r);
    byFormat.set(r.format, list);
  }

  let bestDayLabel = '-';
  let bestDayAvg = -1;
  for (const [day, agg] of byDay.entries()) {
    const avg = agg.reachSum / agg.count;
    if (avg > bestDayAvg) {
      bestDayAvg = avg;
      bestDayLabel = day;
    }
  }

  let bestHourLabel = '-';
  let bestHourAvg = -1;
  for (const [hr, agg] of byHour.entries()) {
    const avg = agg.reachSum / agg.count;
    if (avg > bestHourAvg) {
      bestHourAvg = avg;
      bestHourLabel = hr;
    }
  }

  const formatBreakdown: AccountFormatBreakdown[] = Array.from(byFormat.entries())
    .map(([format, list]) => ({
      format,
      count: list.length,
      avgReach: Math.round(list.reduce((s, r) => s + r.reach, 0) / list.length),
      avgEngagementRatePct: round2(list.reduce((s, r) => s + r.engagementRatePct, 0) / list.length),
      avgSaveRatePct: round2(list.reduce((s, r) => s + r.saveRatePct, 0) / list.length),
    }))
    .sort((a, b) => b.avgReach - a.avgReach);

  const scoredDesc = [...rows].sort(
    (a, b) => b.reach * (1 + b.engagementRatePct / 10) - a.reach * (1 + a.engagementRatePct / 10)
  );
  const topPosts = scoredDesc.slice(0, 5);
  const bottomPosts = [...scoredDesc].reverse().slice(0, Math.min(5, rows.length));

  const bestFormat = formatBreakdown[0];
  const recommendations: string[] = [];
  if (bestFormat) {
    recommendations.push(
      `Format pemenang saat ini adalah **${bestFormat.format.toUpperCase()}** dengan rata-rata Reach ${bestFormat.avgReach.toLocaleString('id-ID')} dan ER ${bestFormat.avgEngagementRatePct}% — perbanyak porsi format ini minggu depan.`
    );
  }
  if (bestDayLabel !== '-' || bestHourLabel !== '-') {
    recommendations.push(
      `Jendela performa tertinggi muncul di hari **${bestDayLabel !== '-' ? bestDayLabel : 'tertentu'}** sekitar pukul **${bestHourLabel !== '-' ? bestHourLabel : 'prime time'}**.`
    );
  }
  if (topPosts[0]) {
    recommendations.push(
      `Konten terbaikmu ("${topPosts[0].title}") mencetak ${topPosts[0].saves.toLocaleString('id-ID')} saves — jadikan topik turunannya di Content Ideation Cozel.`
    );
  }
  if (avgSaveRatePct < 1.5) {
    recommendations.push(
      `Rata-rata Save Rate (${avgSaveRatePct}%) masih bisa dinaikkan lewat konten checklist, template, dan studi kasus praktis.`
    );
  }

  return {
    rows,
    warnings,
    summary: {
      totalPosts,
      avgReach,
      avgEngagementRatePct,
      avgSaveRatePct,
      totalSaves,
      totalShares,
      bestDayLabel,
      bestHourLabel,
      topPosts,
      bottomPosts,
      formatBreakdown,
      recommendations,
    },
  };
}

/**
 * Evaluates a draft Carousel / Threads / LinkedIn BEFORE publishing to catch weak hooks,
 * dense slides, Threads 500-char limit issues, or missing CTAs.
 */
export function runPrePublishContentAudit(input: {
  platform: AnalyticsPlatform;
  title: string;
  slides?: Array<{ headline: string; body: string; supportingText?: string }>;
  rawText?: string;
}): PrePublishAuditResult {
  const slides = input.slides && input.slides.length > 0 ? input.slides : [];
  const fullText =
    slides.length > 0
      ? slides.map((s) => `${s.headline}\n${s.body}\n${s.supportingText || ''}`).join('\n')
      : (input.rawText || '').trim();

  const checks: PrePublishCheckItem[] = [];

  // 1. Hook strength
  const firstHook =
    slides[0]?.headline?.trim() ||
    fullText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find(Boolean) ||
    input.title;
  const hasHookSignal =
    /(\?|\d+|kenapa|mengapa|jangan|stop|rahasia|cara|kesalahan|mitos|vs\.?|ternyata|gagal)/i.test(
      firstHook
    );
  const hookWordCount = firstHook.split(/\s+/).filter(Boolean).length;

  let hookScore = 52;
  if (firstHook.length >= 16 && hookWordCount <= 16) hookScore += 20;
  if (hasHookSignal) hookScore += 23;
  if (firstHook.length < 10) hookScore = 25;
  hookScore = clamp(hookScore, 15, 100);

  checks.push({
    id: 'pre-hook',
    label: 'Kekuatan Hook Pembuka',
    status: hookScore >= 75 ? 'pass' : hookScore >= 50 ? 'warn' : 'fail',
    detail:
      hookScore >= 75
        ? `Hook pembuka ("${firstHook.slice(0, 60)}") sudah tajam dan spesifik.`
        : `Hook ("${firstHook.slice(0, 60)}") masih terasa datar atau terlalu pendek/panjang (${hookWordCount} kata).`,
    suggestion:
      hookScore >= 75
        ? undefined
        : 'Gunakan angka konkret, pertanyaan menohok, atau kontras "kesalahan vs solusi" di baris pertama.',
  });

  // 2. Platform-specific Readability & Limits
  let readabilityScore = 82;
  if (input.platform === 'threads') {
    const blocks =
      slides.length > 0
        ? slides.map((s) => `${s.headline}\n${s.body}`.trim())
        : fullText.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
    const longest = blocks.reduce((m, b) => Math.max(m, b.length), 0);
    if (longest > 500) {
      readabilityScore = 40;
      checks.push({
        id: 'pre-threads-limit',
        label: 'Batas 500 Karakter Threads',
        status: 'fail',
        detail: `Ada post cabang sepanjang ${longest} karakter (melebihi batas 500 karakter Threads).`,
        suggestion: 'Pecah menjadi cabang berikutnya atau ringkas kalimat hingga maksimal 450 karakter per post.',
      });
    } else {
      checks.push({
        id: 'pre-threads-limit',
        label: 'Batas 500 Karakter Threads',
        status: 'pass',
        detail: `Semua ${blocks.length} cabang aman di bawah 500 karakter (terpanjang ${longest} karakter).`,
      });
    }
  } else if (input.platform === 'linkedin') {
    const words = fullText.split(/\s+/).filter(Boolean).length;
    const firstParagraphLen = (fullText.split(/\r?\n/)[0] || '').length;
    const okLen = words >= 100 && words <= 450;
    const okFold = firstParagraphLen >= 35 && firstParagraphLen <= 210;
    readabilityScore = okLen && okFold ? 90 : 62;
    checks.push({
      id: 'pre-linkedin-fold',
      label: 'Lipatan "...selengkapnya" & Kedalaman LinkedIn',
      status: okLen && okFold ? 'pass' : 'warn',
      detail: `Panjang draft ${words} kata; pembuka sebelum lipatan ${firstParagraphLen} karakter.`,
      suggestion:
        okLen && okFold
          ? undefined
          : 'Pastikan 2 baris awal cukup memancing klik "...selengkapnya" dan total panjang sekitar 150–300 kata.',
    });
  } else {
    // Carousel slide density & slide count
    const slideCount = slides.length;
    const denseSlides = slides.filter((s) => `${s.headline} ${s.body}`.split(/\s+/).length > 75).length;
    if (slideCount > 0 && (slideCount < 4 || denseSlides > 1)) {
      readabilityScore = denseSlides > 1 ? 55 : 68;
      checks.push({
        id: 'pre-carousel-pacing',
        label: 'Kepadatan Teks & Ritme Slide',
        status: 'warn',
        detail:
          denseSlides > 1
            ? `${denseSlides} slide memiliki teks cukup padat (>75 kata) yang berisiko memicu skip di feed.`
            : `Jumlah slide saat ini ${slideCount} — idealnya 5–9 slide untuk alur Hook → Bukti → CTA.`,
        suggestion: 'Pecah paragraf panjang ke 2 slide atau ringkas menjadi poin-poin tajam agar mudah di-scan.',
      });
    } else {
      checks.push({
        id: 'pre-carousel-pacing',
        label: 'Kepadatan Teks & Ritme Slide',
        status: 'pass',
        detail: `${slideCount || 1} slide/bagian dengan kepadatan teks yang nyaman dibaca di layar HP.`,
      });
    }
  }

  // 3. Closing CTA Clarity
  const closingPart =
    slides.length > 0
      ? `${slides[slides.length - 1].headline} ${slides[slides.length - 1].body} ${slides[slides.length - 1].supportingText || ''}`
      : fullText.slice(-260);
  const hasCta =
    /(save|simpan|share|bagikan|komen|comment|dm|follow|ikuti|klik|link|pendapatmu|\?)/i.test(
      closingPart
    );
  const ctaScore = hasCta ? 88 : 38;
  checks.push({
    id: 'pre-cta',
    label: 'Kejelasan CTA & Pemicu Aksi Akhir',
    status: hasCta ? 'pass' : 'fail',
    detail: hasCta
      ? 'Penutup sudah memiliki ajakan aksi/diskusi yang jelas.'
      : 'Bagian penutup belum memuat ajakan aksi yang jelas (Save, Share, Komentar, atau DM).',
    suggestion: hasCta
      ? undefined
      : 'Tambahkan 1 alasan jelas kenapa pembaca harus menyimpan, membagikan, atau membalas topik ini.',
  });

  const overallScore = clamp(
    Math.round(hookScore * 0.4 + readabilityScore * 0.35 + ctaScore * 0.25),
    10,
    100
  );

  const failedNotes = checks
    .filter((c) => c.status !== 'pass')
    .map((c) => `- ${c.label}: ${c.suggestion || c.detail}`)
    .join('\n');

  const rewritePrompt = [
    `Tolong optimalkan draft **${input.platform.toUpperCase()}** berjudul "${input.title}" agar siap publish dengan skor maksimal.`,
    failedNotes ? `Perbaiki poin audit berikut:\n${failedNotes}` : `Pertahankan strukturnya lalu buat hook & penutup lebih menggigit.`,
    fullText ? `Draft saat ini:\n${fullText.slice(0, 2200)}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  return {
    overallScore,
    hookScore,
    readabilityScore,
    ctaScore,
    checks,
    rewritePrompt,
  };
}
