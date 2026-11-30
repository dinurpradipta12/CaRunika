import { createElement } from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import ClientReviewPage from '@/features/pipeline/ClientReviewPage';
import { TeleprompterModal } from '@/features/reels/TeleprompterModal';
import {
  exportVideoScriptToPdf,
  sanitizePdfText,
} from '@/services/export/videoScriptPdfExporter';
import {
  buildSlideSnapshotsFromProject,
  createOrRefreshReviewLink,
  fetchPublicReviewByToken,
  listOwnerReviewLinks,
  resolveProjectPipelineStage,
  resolveReviewComment,
  submitPublicReviewFeedback,
} from '@/services/pipeline/clientReviewService';
import { clearAllLocalData } from '@/services/storage/db';
import {
  convertProjectToVideoScript,
  estimateSpeechMetrics,
  formatVideoScriptCsv,
  generateVideoScript,
} from '@/services/video/videoScriptEngine';
import {
  deleteVideoScript,
  listVideoScripts,
  saveVideoScript,
} from '@/services/video/videoScriptStorage';
import { useProjectsStore } from '@/stores/useProjectsStore';
import type { BrandSnapshot } from '@/types/project';

describe('Client Review Link, Content Pipeline & Mode Script Reels/TikTok', () => {
  beforeEach(async () => {
    await clearAllLocalData();
  });

  it('creates a Client Review Link, captures per-slide comments, transitions status on revision/approval, and resolves comments', async () => {
    const project = await useProjectsStore.getState().createBlankProject({
      title: 'Audit Konten UMKM 2026',
      platform: 'Instagram',
      slideCount: 4,
    });

    expect(resolveProjectPipelineStage(project)).toBe('drafting');

    const updatedProj = await useProjectsStore.getState().updateProjectPipeline(project.id, {
      pipelineStage: 'client_review',
      scheduledDate: '2026-12-05',
    });
    expect(updatedProj?.pipelineStage).toBe('client_review');
    expect(updatedProj?.scheduledDate).toBe('2026-12-05');

    const link = await createOrRefreshReviewLink(updatedProj || project);
    expect(link.shareToken.startsWith('rev_')).toBe(true);
    expect(link.slidesSnapshot).toHaveLength(4);
    expect(link.reviewStatus).toBe('pending');

    const publicView = await fetchPublicReviewByToken(link.shareToken);
    expect(publicView?.link.projectTitle).toBe('Audit Konten UMKM 2026');
    expect(publicView?.comments).toHaveLength(0);

    // Client requests revision on Slide 2
    const revFeedback = await submitPublicReviewFeedback({
      token: link.shareToken,
      reviewerName: 'Bu Sari',
      decision: 'changes_requested',
      slideIndex: 1,
      comment: 'Slide 2 mohon dipersingkat bagian contoh angkanya.',
    });
    expect(revFeedback.reviewStatus).toBe('changes_requested');
    expect(revFeedback.comment.slideIndex).toBe(1);

    // Local project pipeline stage automatically updates to revision
    const afterRev = await useProjectsStore.getState().getProjectById(project.id);
    expect(afterRev?.pipelineStage).toBe('revision');

    // Creator resolves the comment & client approves
    await resolveReviewComment(revFeedback.comment.id, true);
    const approveFeedback = await submitPublicReviewFeedback({
      token: link.shareToken,
      reviewerName: 'Bu Sari',
      decision: 'approved',
      slideIndex: null,
      comment: '',
    });
    expect(approveFeedback.reviewStatus).toBe('approved');

    const ownerBundles = await listOwnerReviewLinks();
    expect(ownerBundles).toHaveLength(1);
    expect(ownerBundles[0].comments).toHaveLength(2);
    expect(ownerBundles[0].comments[0].isResolved).toBe(true);

    const afterApprove = await useProjectsStore.getState().getProjectById(project.id);
    expect(afterApprove?.pipelineStage).toBe('approved');
  });

  it('generates structured Reels/TikTok scripts respecting brand forbidden words, converts Carousel decks to Reels, and persists in Dexie', async () => {
    const brand: BrandSnapshot = {
      id: 'brand-cozel-test',
      name: 'Kedai Arsitek',
      handle: '@kedaiarsitek',
      niche: 'Desain Hunian Minimalis',
      primaryColor: '#111111',
      secondaryColor: '#FFFFFF',
      accentColor: '#5B3FD3',
      headingFont: 'Plus Jakarta Sans',
      bodyFont: 'Plus Jakarta Sans',
      toneOfVoice: 'Praktis, jelas, ramah',
      targetAudience: 'Pasangan muda renovasi rumah',
      products: ['Konsultasi Denah 1 Jam'],
      forbiddenWords: ['murah meriah', 'klik link di bio'],
      description: 'Studio desain hunian tropis efisien.',
      visualGuidelines: 'Clean editorial',
    };

    const { draft, usedAI } = await generateVideoScript(
      {
        topic: '3 kesalahan tata cahaya ruang tamu sempit',
        platform: 'reels',
        durationTarget: '30s',
        style: 'talking-head',
        objective: 'Save & DM Konsultasi',
        ctaGoal: 'Komen DENAH buat cek jadwal konsultasi.',
      },
      brand
    );

    expect(usedAI).toBe(false);
    expect(draft.hookVariations).toHaveLength(3);
    expect(draft.scenes.length).toBeGreaterThanOrEqual(4);
    expect(draft.scenes[0].timeRange.startsWith('00:00 - ')).toBe(true);
    expect(draft.estimatedDurationSec).toBeGreaterThan(10);
    expect(draft.caption.toLowerCase()).not.toContain('klik link di bio');

    // Recalculate metrics when editing durations
    const recalculated = estimateSpeechMetrics(
      draft.scenes.map((s, idx) => (idx === 0 ? { ...s, durationSec: 4 } : s))
    );
    expect(recalculated.scenes[0].timeRange).toBe('00:00 - 00:04');
    expect(recalculated.scenes[1].timeRange.startsWith('00:04 - ')).toBe(true);

    const saved = await saveVideoScript(draft);
    const list = await listVideoScripts();
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe(saved.id);

    const csv = formatVideoScriptCsv(saved);
    expect(csv).toContain('Scene,Timecode,Phase,DurationSec,VisualShot,SpokenAudio,OnScreenText,SFX');

    // 1-click convert existing Carousel project to TikTok script
    const carousel = await useProjectsStore.getState().createBlankProject({
      title: 'Checklist Sebelum Bangun Rumah',
      platform: 'Instagram',
      slideCount: 5,
      brand: {
        ...brand,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });
    const converted = convertProjectToVideoScript(carousel, { platform: 'tiktok' });
    expect(converted.platform).toBe('tiktok');
    expect(converted.sourceProjectId).toBe(carousel.id);
    expect(converted.scenes).toHaveLength(5);
    expect(converted.scenes[0].phase).toBe('hook');
    expect(converted.scenes[4].phase).toBe('cta');

    await deleteVideoScript(saved.id);
    expect(await listVideoScripts()).toHaveLength(0);
  });

  it('renders SVG slide data URL as an <img> in ClientReviewPage instead of raw SVG string and reports local-only syncStatus cleanly', async () => {
    const project = await useProjectsStore.getState().createBlankProject({
      title: 'Audit Visual Portal',
      platform: 'Instagram',
      slideCount: 3,
    });
    const snapshots = buildSlideSnapshotsFromProject(project);
    expect(snapshots[0].svgMarkup?.startsWith('data:image/svg+xml')).toBe(true);

    const link = await createOrRefreshReviewLink(project);
    expect(link.syncStatus).toBe('local-only');
    expect(link.cloudSyncError).toBeTruthy();

    render(
      createElement(
        MemoryRouter,
        { initialEntries: [`/review/${link.shareToken}`] },
        createElement(
          Routes,
          null,
          createElement(Route, {
            path: '/review/:token',
            element: createElement(ClientReviewPage),
          })
        )
      )
    );

    const previewImg = await screen.findByAltText(/Preview Slide 1:/i);
    expect(previewImg.tagName).toBe('IMG');
    expect(previewImg.getAttribute('src')?.startsWith('data:image/svg+xml')).toBe(true);
    expect(screen.queryByText(/data:image\/svg\+xml;charset=utf-8/i)).not.toBeInTheDocument();
  });

  it('exports Reels/TikTok scripts to multi-page structured PDF tables and widens Teleprompter container', async () => {
    expect(sanitizePdfText('A → B — "Kutipan" …')).toBe('A -> B - "Kutipan" ...');

    const { draft } = await generateVideoScript({
      topic: 'Cara membuat hook Reels UMKM yang bikin berhenti scroll',
      platform: 'reels',
      durationTarget: '60s',
      style: 'talking-head',
      objective: 'Save & Konsultasi DM',
      ctaGoal: 'Komen MAU untuk template lengkap.',
    });
    const saved = await saveVideoScript(draft);

    const samplePngDataUrl =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

    const shortPdf = exportVideoScriptToPdf(saved, {
      save: false,
      logoDataUrl: samplePngDataUrl,
    });
    expect(shortPdf.getNumberOfPages()).toBeGreaterThanOrEqual(1);

    // Long multi-scene script triggers clean multi-page pagination
    const longScript = {
      ...saved,
      scenes: Array.from({ length: 16 }, (_, idx) => ({
        ...saved.scenes[idx % saved.scenes.length],
        id: `scn-long-${idx}`,
        sceneNumber: idx + 1,
        spokenAudio: `Bagian naskah panjang ke-${idx + 1}: jelaskan langkah praktis secara detail agar penonton langsung paham poin utamanya saat menonton dari awal hingga akhir video.`,
        visualShot: 'Medium close-up dengan cutaway produk & gesture tangan',
        onScreenText: `Poin Penting #${idx + 1}`,
        sfxNote: 'Soft whoosh',
      })),
    };
    const longPdf = exportVideoScriptToPdf(longScript, {
      save: false,
      logoDataUrl: samplePngDataUrl,
    });
    expect(longPdf.getNumberOfPages()).toBeGreaterThanOrEqual(2);

    // Teleprompter uses wider horizontal bounds & reduced padding
    render(
      createElement(TeleprompterModal, {
        script: saved,
        open: true,
        onClose: () => {},
      })
    );
    const dialog = screen.getByRole('dialog', { name: 'Teleprompter Mode' });
    expect(dialog.innerHTML).toContain('max-w-[1440px]');
    expect(dialog.innerHTML).not.toContain('max-w-3xl');
    expect(dialog.innerHTML).toContain('lg:px-8');
  });
});
