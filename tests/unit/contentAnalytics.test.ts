import { describe, expect, it } from 'vitest';
import {
  evaluatePostMetrics,
  parseAccountAnalyticsCsv,
  runPrePublishContentAudit,
  SAMPLE_ACCOUNT_ANALYTICS_CSV,
} from '@/services/analytics/contentAnalyticsEngine';

describe('contentAnalyticsEngine', () => {
  it('evaluates high-performing post metrics cleanly vs weak hook/low save post', () => {
    const strong = evaluatePostMetrics({
      title: 'Framework Konten 3-2-1',
      platform: 'instagram',
      format: 'carousel',
      reach: 15000,
      nonFollowerReachPct: 48,
      likes: 720,
      comments: 95,
      saves: 450,
      shares: 210,
    });

    expect(strong.overallScore).toBeGreaterThanOrEqual(80);
    expect(strong.grade).toBe('A');
    expect(strong.strengths.length).toBeGreaterThanOrEqual(2);
    expect(strong.engagementRatePct).toBeGreaterThan(8);

    const weak = evaluatePostMetrics({
      title: 'Promo Akhir Bulan',
      platform: 'instagram',
      format: 'single',
      reach: 2000,
      nonFollowerReachPct: 6,
      likes: 18,
      comments: 1,
      saves: 3,
      shares: 0,
    });

    expect(weak.overallScore).toBeLessThan(45);
    expect(weak.rootCauses.some((rc) => rc.area === 'hook' && rc.severity === 'critical')).toBe(true);
    expect(weak.rootCauses.some((rc) => rc.area === 'value')).toBe(true);
    expect(weak.rewritePrompt).toContain('Promo Akhir Bulan');
  });

  it('parses Meta/LinkedIn/Indonesian account analytics CSVs accurately', () => {
    const sampleParsed = parseAccountAnalyticsCsv(SAMPLE_ACCOUNT_ANALYTICS_CSV, 'instagram');
    expect(sampleParsed.rows).toHaveLength(10);
    expect(sampleParsed.summary.totalPosts).toBe(10);
    expect(sampleParsed.summary.avgReach).toBeGreaterThan(7000);
    expect(sampleParsed.summary.formatBreakdown[0].format).toBe('carousel');
    expect(sampleParsed.summary.topPosts[0].title).toContain('Framework 3-2-1');
    expect(sampleParsed.summary.bestDayLabel).not.toBe('-');
    expect(sampleParsed.summary.recommendations.length).toBeGreaterThanOrEqual(2);

    const indoCsv = `Judul,Tanggal,Tipe,Jangkauan,Suka,Komentar,Simpan,Bagikan
"Audit Akun UMKM",2026-11-25T19:00:00,Carousel,8000,320,25,210,95
"Post Promo",2026-11-24T13:00:00,Single,1200,15,1,2,0`;
    const indoParsed = parseAccountAnalyticsCsv(indoCsv, 'instagram');
    expect(indoParsed.rows).toHaveLength(2);
    expect(indoParsed.summary.topPosts[0].title).toBe('Audit Akun UMKM');
  });

  it('audits pre-publish drafts and flags over-500-char Threads posts & missing CTA', () => {
    const goodCarousel = runPrePublishContentAudit({
      platform: 'instagram',
      title: '3 Kesalahan Konten UMKM',
      slides: [
        { headline: 'Kenapa 80% Konten UMKM Sepi?', body: 'Hook pembuka kuat', supportingText: 'Audit cepat' },
        { headline: 'Kesalahan #1', body: 'Tidak fokus masalah audiens' },
        { headline: 'Kesalahan #2', body: 'Slide terlalu padat' },
        { headline: 'Kesalahan #3', body: 'Lupa CTA jelas' },
        { headline: 'Simpan Checklist Ini', body: 'Save & share ke tim sosmedmu sekarang!' },
      ],
    });
    expect(goodCarousel.overallScore).toBeGreaterThanOrEqual(75);
    expect(goodCarousel.checks.every((c) => c.status === 'pass')).toBe(true);

    const badThreads = runPrePublishContentAudit({
      platform: 'threads',
      title: 'Draft',
      rawText: 'Halo semua. '.repeat(60),
    });
    expect(badThreads.checks.some((c) => c.id === 'pre-threads-limit' && c.status === 'fail')).toBe(true);
    expect(badThreads.checks.some((c) => c.id === 'pre-cta' && c.status === 'fail')).toBe(true);
    expect(badThreads.overallScore).toBeLessThan(65);
  });
});
