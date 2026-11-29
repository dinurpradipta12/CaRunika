import { describe, expect, it } from 'vitest';
import type { CanonicalCarouselPayload } from '@/types/ai';
import {
  BUILTIN_AGENT_SKILLS,
  buildCarouselAgentSystemPrompt,
} from '@/services/ai/agentSkills';
import { buildLineagePromptForScript } from '@/services/ai/ideationEngine';
import {
  appendEmptyThreadPost,
  applyCanonicalPayloadToProject,
  buildRepurposePromptForPlatform,
  classifyDeckChannel,
  detectPreviewModeFromPlatform,
  formatAllThreadsForCopy,
  payloadToLinkedInText,
  payloadToThreadsPosts,
  projectToCanonicalPayload,
  removeThreadPost,
  reorderThreadPost,
  slideToNaturalText,
  updateLinkedInTextInPayload,
  updateSlideTextInPayload,
} from '@/utils/socialTextFormatter';
import type { Project } from '@/types/project';

function makeSamplePayload(platform = 'Threads'): CanonicalCarouselPayload {
  return {
    project: {
      title: 'Riset Konten 4 Bulan',
      platform,
      aspectRatio: '4:5',
      brandId: null,
      totalSlides: 3,
    },
    slides: [
      {
        id: 's1',
        type: 'cover',
        headline: 'Slide 1: Banyak tim bikin konten tiap hari tapi tetap sepi.',
        supportingText: '',
        body: 'Masalahnya jarang di frekuensi posting, tapi di cara memetakan pain point audiens sejak awal.',
        visualDirection: 'Clean text',
        imagePrompt: '',
        layout: 'editorial-cover',
        background: '#FFFFFF',
      },
      {
        id: 's2',
        type: 'content',
        headline: 'Mulai dari pertanyaan nyata yang sering ditanyakan audiens di kolom komentar atau DM.',
        supportingText: 'Mulai dari pertanyaan nyata yang sering ditanyakan audiens di kolom komentar atau DM.',
        body: 'Satu pertanyaan spesifik bisa dipecah jadi angle edukasi, studi kasus, sampai opini ringan.',
        visualDirection: 'Clean text',
        imagePrompt: '',
        layout: 'editorial-content',
        background: '#FFFFFF',
      },
      {
        id: 's3',
        type: 'cta',
        headline: 'Kalau kamu sendiri, biasanya mentok di bagian riset ide atau pas nulis hook-nya?',
        supportingText: '',
        body: '',
        visualDirection: 'Clean text',
        imagePrompt: '',
        layout: 'cta-closing',
        background: '#FFFFFF',
      },
    ],
  };
}

describe('socialTextFormatter', () => {
  it('detects preview mode from platform label', () => {
    expect(detectPreviewModeFromPlatform('Threads')).toBe('threads');
    expect(detectPreviewModeFromPlatform('Meta Threads Text')).toBe('threads');
    expect(detectPreviewModeFromPlatform('LinkedIn')).toBe('linkedin');
    expect(detectPreviewModeFromPlatform('Instagram')).toBe('carousel');
    expect(detectPreviewModeFromPlatform(undefined)).toBe('carousel');
  });

  it('formats slides cleanly without robotic prefixes or duplicates', () => {
    const payload = makeSamplePayload('Threads');
    const posts = payloadToThreadsPosts(payload);

    expect(posts).toHaveLength(3);
    expect(posts[0].text.startsWith('Banyak tim')).toBe(true);
    expect(posts[0].text).not.toContain('Slide 1:');
    // supportingText identical to headline should not duplicate
    expect(posts[1].text.match(/Mulai dari pertanyaan nyata/g)?.length).toBe(1);
    expect(posts[0].isOverLimit).toBe(false);
  });

  it('flags posts exceeding 450 and 500 chars', () => {
    const payload = makeSamplePayload('Threads');
    const nearText = 'a'.repeat(460);
    const overText = 'b'.repeat(520);

    const updatedNear = updateSlideTextInPayload(payload, 0, nearText);
    const updatedOver = updateSlideTextInPayload(updatedNear, 1, overText);
    const posts = payloadToThreadsPosts(updatedOver);

    expect(posts[0].isNearLimit).toBe(true);
    expect(posts[0].isOverLimit).toBe(false);
    expect(posts[1].isOverLimit).toBe(true);
  });

  it('supports inline slide text update, add branch, remove branch, and copy-all formatting', () => {
    const payload = makeSamplePayload('Threads');
    const edited = updateSlideTextInPayload(payload, 0, 'Baris pembuka baru.\n\nParagraf lanjutan yang natural.');
    expect(slideToNaturalText(edited.slides[0])).toBe(
      'Baris pembuka baru.\n\nParagraf lanjutan yang natural.'
    );

    const added = appendEmptyThreadPost(edited);
    expect(added.slides).toHaveLength(4);

    const removed = removeThreadPost(added, 3);
    expect(removed.slides).toHaveLength(3);

    const copyText = formatAllThreadsForCopy(payloadToThreadsPosts(removed), true);
    expect(copyText).toContain('1/3\nBaris pembuka baru.');
    expect(copyText).toContain('---');
  });

  it('builds LinkedIn summary with fold cutoff and supports round-trip edit', () => {
    const payload = makeSamplePayload('LinkedIn');
    const summary = payloadToLinkedInText(payload);

    expect(summary.hasFold).toBe(true);
    expect(summary.wordCount).toBeGreaterThan(20);
    expect(summary.previewFoldText.length).toBeLessThan(summary.fullText.length);

    const updated = updateLinkedInTextInPayload(
      payload,
      'Paragraf satu tentang strategi.\n\nParagraf dua tentang contoh nyata.'
    );
    const afterSummary = payloadToLinkedInText(updated);
    expect(afterSummary.fullText).toBe(
      'Paragraf satu tentang strategi.\n\nParagraf dua tentang contoh nyata.'
    );
  });

  it('builds channel-native repurpose prompts for Threads, LinkedIn, and Carousel without personal handles', () => {
    const payload = makeSamplePayload('Instagram');

    const threadsPrompt = buildRepurposePromptForPlatform(payload, 'Threads');
    expect(threadsPrompt).toContain('platform="Threads"');
    expect(threadsPrompt).toContain('450 karakter');
    expect(threadsPrompt).not.toMatch(/dinur/i);

    const linkedInPrompt = buildRepurposePromptForPlatform(payload, 'LinkedIn');
    expect(linkedInPrompt).toContain('platform="LinkedIn"');
    expect(linkedInPrompt).toContain('180–300 kata');
    expect(linkedInPrompt).not.toMatch(/dinur/i);

    const igPrompt = buildRepurposePromptForPlatform(payload, 'Instagram');
    expect(igPrompt).toContain('platform="Instagram"');
  });

  it('classifies deck channels and round-trips Project <-> CanonicalCarouselPayload cleanly', () => {
    expect(classifyDeckChannel('Instagram')).toBe('carousel');
    expect(classifyDeckChannel('Threads')).toBe('threads');
    expect(classifyDeckChannel('LinkedIn')).toBe('linkedin');

    const mockProject: Project = {
      id: 'proj-1',
      title: 'Thread Strategi',
      platform: 'Threads',
      aspectRatio: '4:5',
      width: 1080,
      height: 1350,
      brandId: null,
      status: 'ready',
      slides: [
        {
          id: 's1',
          type: 'cover',
          headline: 'Post 1 awal',
          supportingText: '',
          body: 'Penjelasan awal',
          visualDirection: 'Minimal',
          imagePrompt: '',
          layout: 'editorial-cover',
          background: '#FFFFFF',
          elements: [],
        },
        {
          id: 's2',
          type: 'content',
          headline: 'Post 2 lanjutan',
          supportingText: '',
          body: '',
          visualDirection: 'Minimal',
          imagePrompt: '',
          layout: 'editorial-content',
          background: '#FFFFFF',
          elements: [],
        },
      ],
      exportPreferences: {
        format: 'zip',
        jpgQuality: 0.92,
        includeProjectJsonInZip: true,
        filenamePrefix: 'thread',
      },
      createdAt: '2026-11-29T00:00:00Z',
      updatedAt: '2026-11-29T00:00:00Z',
      syncStatus: 'local-only',
    };

    const canonical = projectToCanonicalPayload(mockProject);
    const reordered = reorderThreadPost(canonical, 0, 1);
    expect(reordered.slides[0].id).toBe('s2');

    const updatedProject = applyCanonicalPayloadToProject(mockProject, {
      ...reordered,
      project: { ...reordered.project, title: 'Thread Diedit' },
    });
    expect(updatedProject.title).toBe('Thread Diedit');
    expect(updatedProject.slides[0].headline).toBe('Post 2 lanjutan');
  });
});

describe('generalized Threads & LinkedIn prompt builder', () => {
  it('injects generalized Threads rules without any personal hardcoded names or handles', () => {
    const prompt = buildCarouselAgentSystemPrompt({
      skills: BUILTIN_AGENT_SKILLS,
      customWritingStyle: '',
      creatorName: 'Kreator Demo',
      targetPreviewMode: 'threads',
    });

    expect(prompt).toContain('MODE AKTIF: THREADS');
    expect(prompt).toContain('450 KARAKTER');
    expect(prompt).not.toMatch(/dinur/i);
    expect(prompt).not.toContain('@dinurpradiptaa');
  });

  it('injects generalized LinkedIn Perspective rules without personal branding', () => {
    const prompt = buildCarouselAgentSystemPrompt({
      skills: BUILTIN_AGENT_SKILLS,
      customWritingStyle: '',
      creatorName: 'Kreator Demo',
      targetPreviewMode: 'linkedin',
    });

    expect(prompt).toContain('MODE AKTIF: LINKEDIN');
    expect(prompt).toContain('180-300 kata');
    expect(prompt).not.toMatch(/dinur/i);
  });

  it('adapts ideation handoff prompt for Threads and LinkedIn', () => {
    const fakeLineage = {
      tree: {
        planId: 'PLAN-1',
        mainNiche: 'Content Strategy',
        products: [],
        specificNiche: 'UMKM',
        brandObjective: 'Trust',
        values: [],
        createdAt: '2026-11-29T00:00:00Z',
        updatedAt: '2026-11-29T00:00:00Z',
      },
      value: { id: 'V-01', name: 'Edukasi', percentage: 45, description: '', pillars: [] },
      pillar: { id: 'PIL-001', name: 'Riset', generics: [] },
      generic: { id: 'G1-001', name: 'Pain Point', specifics: [] },
      idea: {
        id: 'IDE-0001',
        title: 'Cara riset komentar audiens',
        primaryFunnel: 'TOFU',
        cta: 'Diskusi di komentar',
      },
      linkedProducts: [],
    };

    const threadsPrompt = buildLineagePromptForScript(fakeLineage, {
      platform: 'Threads',
      mode: 'direct-script',
    });
    expect(threadsPrompt).toContain('maks 450 karakter/post');

    const linkedinPrompt = buildLineagePromptForScript(fakeLineage, {
      platform: 'LinkedIn',
      mode: 'angles',
    });
    expect(linkedinPrompt).toContain('180-300 kata');
  });
});
