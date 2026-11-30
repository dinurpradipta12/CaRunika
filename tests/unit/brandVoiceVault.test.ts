import { beforeEach, describe, expect, it } from 'vitest';
import { BUILTIN_AGENT_SKILLS, buildCarouselAgentSystemPrompt } from '@/services/ai/agentSkills';
import { buildIdeationSystemPrompt, generateLocalIdeationTree } from '@/services/ai/ideationEngine';
import {
  listSavedAnalyticsAudits,
  saveAnalyticsAudit,
} from '@/services/analytics/analyticsStorageService';
import {
  buildBrandVoiceSystemDirective,
  buildDeckBrandingFromBrand,
  matchesActiveBrandScope,
  resolveEffectiveWritingStyle,
} from '@/services/brands/brandVoiceService';
import { loadActiveChatSessions, saveChatSession } from '@/services/chat/chatSessionService';
import { loadSavedIdeations, saveIdeationBoard } from '@/services/ideation/ideationLibraryService';
import { createOrRefreshReviewLink, listOwnerReviewLinks } from '@/services/pipeline/clientReviewService';
import { clearAllLocalData } from '@/services/storage/db';
import { listVideoScripts, saveVideoScript } from '@/services/video/videoScriptStorage';
import { useBrandsStore } from '@/stores/useBrandsStore';
import { useProjectsStore } from '@/stores/useProjectsStore';
import type { BrandSnapshot } from '@/types/project';

describe('Multi-Brand Workspace & Brand Voice Vault', () => {
  beforeEach(async () => {
    await clearAllLocalData();
  });
  const sampleBrand: BrandSnapshot = {
    id: 'brand-kopi-senja',
    name: 'Kopi Senja Roastery',
    handle: '@kopisenja.id',
    niche: 'Specialty Coffee & UMKM Kafe',
    primaryColor: '#1E1B18',
    secondaryColor: '#F4ECE4',
    accentColor: '#B84A27',
    headingFont: 'Playfair Display',
    bodyFont: 'DM Sans',
    toneOfVoice: 'Hangat, jujur, praktisi industri F&B',
    targetAudience: 'Pemilik kedai kopi independen',
    products: ['Biji Kopi House Blend', 'Kelas Barista Dasar', 'Audit Menu Kafe'],
    forbiddenWords: ['sejatinya', 'klik link di bio', 'buruan beli'],
    contentPillars: ['Edukasi Ekstraksi', 'Manajemen HPP Kafe'],
    defaultTemplateId: 'tpl-espresso-highlight',
    footerText: '@kopisenja.id • Catatan Kedai',
    description: 'Partner edukasi operasional dan bahan baku kedai kopi lokal.',
    visualGuidelines: 'Gunakan nuansa espresso hangat dan tata letak bersih.',
  };

  it('builds complete Brand Voice directive with products and forbidden words cleanly', () => {
    expect(buildBrandVoiceSystemDirective(null)).toBe('');

    const directive = buildBrandVoiceSystemDirective(sampleBrand);
    expect(directive).toContain('Kopi Senja Roastery');
    expect(directive).toContain('@kopisenja.id');
    expect(directive).toContain('Biji Kopi House Blend');
    expect(directive).toContain('KATA PANTANGAN');
    expect(directive).toContain('buruan beli');
  });

  it('injects active brand into both Agent & Ideation system prompts cleanly', () => {
    const agentPrompt = buildCarouselAgentSystemPrompt({
      skills: BUILTIN_AGENT_SKILLS,
      customWritingStyle: '',
      creatorName: 'Dinur',
      activeBrand: sampleBrand,
    });
    expect(agentPrompt).toContain('Kopi Senja Roastery');
    expect(agentPrompt).toContain('Biji Kopi House Blend');

    const ideationPrompt = buildIdeationSystemPrompt({
      skills: BUILTIN_AGENT_SKILLS,
      customWritingStyle: '',
      creatorName: 'Dinur',
      activeBrand: sampleBrand,
    });
    expect(ideationPrompt).toContain('Kopi Senja Roastery');
    expect(ideationPrompt).toContain('klik link di bio');
  });

  it('derives deck footer branding from brand footerText / handle / name', () => {
    expect(buildDeckBrandingFromBrand(null)).toBeUndefined();
    const withFooter = buildDeckBrandingFromBrand(sampleBrand);
    expect(withFooter?.footerText).toBe('@kopisenja.id • Catatan Kedai');

    const fallbackHandle = buildDeckBrandingFromBrand({
      ...sampleBrand,
      footerText: '',
    });
    expect(fallbackHandle?.footerText).toBe('@kopisenja.id');
  });

  it('creates, activates, updates, and safely resets activeBrandId when deleting the active brand', async () => {
    const store = useBrandsStore.getState();
    const created = await store.createBrand({
      name: 'Studio Arsitek Minimal',
      handle: '@studioarsitek',
      niche: 'Desain Rumah Tropis',
      primaryColor: '#111111',
      secondaryColor: '#FFFFFF',
      accentColor: '#2F5D50',
      headingFont: 'Montserrat',
      bodyFont: 'Plus Jakarta Sans',
      toneOfVoice: 'Tenang dan teknis terukur',
      targetAudience: 'Keluarga muda bangun rumah',
      description: 'Konsultan arsitektur hunian sehat.',
      visualGuidelines: 'High contrast bersih.',
      products: ['Desain Denah', 'RAB Lengkap', 'Pengawasan Lapangan'],
      forbiddenWords: ['murah meriah'],
    });

    useBrandsStore.getState().setActiveBrandId(created.id);
    expect(useBrandsStore.getState().activeBrandId).toBe(created.id);
    expect(useBrandsStore.getState().getActiveBrand()?.name).toBe('Studio Arsitek Minimal');

    await useBrandsStore.getState().updateBrand(created.id, { handle: '@studio.arch.id' });
    expect(useBrandsStore.getState().getActiveBrand()?.handle).toBe('@studio.arch.id');

    await useBrandsStore.getState().deleteBrand(created.id);
    expect(useBrandsStore.getState().activeBrandId).toBeNull();
  });

  it('strictly isolates chat sessions, custom writing styles, ideation, analytics, reels, review links, and deck transfers across Personal, Brand A, and Brand B', async () => {
    const brandA = await useBrandsStore.getState().createBrand({
      name: 'Brand Alpha Skincare',
      handle: '@alpha.skin',
      niche: 'Skincare Remaja',
      primaryColor: '#111111',
      secondaryColor: '#FFFFFF',
      accentColor: '#E11D48',
      headingFont: 'Plus Jakarta Sans',
      bodyFont: 'Plus Jakarta Sans',
      toneOfVoice: 'Ceria dan akrab pakai Kak',
      targetAudience: 'Gen-Z kulit sensitif',
      description: 'Brand skincare ringan.',
      visualGuidelines: 'Clean pink',
      customWritingStyle: 'Wajib menyapa Bestie dan tutup dengan ajakan komen.',
    });
    const brandB = await useBrandsStore.getState().createBrand({
      name: 'Brand Beta B2B',
      handle: '@beta.erp',
      niche: 'Software Akuntansi',
      primaryColor: '#0F172A',
      secondaryColor: '#F8FAFC',
      accentColor: '#2563EB',
      headingFont: 'Inter',
      bodyFont: 'Inter',
      toneOfVoice: 'Formal, ringkas, profesional',
      targetAudience: 'Finance Manager & CFO',
      description: 'ERP enterprise.',
      visualGuidelines: 'Corporate navy',
      customWritingStyle: 'Pakai Saya-Anda dan dilarang pakai emoji.',
    });

    // 1. Style isolation check: Personal writing style never leaks into Brand A or Brand B
    expect(resolveEffectiveWritingStyle(null, 'Gaya Personal')).toBe('Gaya Personal');
    expect(resolveEffectiveWritingStyle(brandA, 'Gaya Personal')).toContain('Bestie');
    expect(resolveEffectiveWritingStyle(brandB, 'Gaya Personal')).toContain('Saya-Anda');
    expect(resolveEffectiveWritingStyle(brandB, 'Gaya Personal')).not.toContain('Bestie');

    const promptB = buildCarouselAgentSystemPrompt({
      skills: BUILTIN_AGENT_SKILLS,
      customWritingStyle: resolveEffectiveWritingStyle(brandB, 'Gaya Personal'),
      creatorName: 'Dipta',
      activeBrand: brandB,
    });
    expect(promptB).toContain('Brand Beta B2B');
    expect(promptB).toContain('Saya-Anda');
    expect(promptB).not.toContain('Bestie');

    // 2. Scope helper check
    expect(matchesActiveBrandScope(null, null)).toBe(true);
    expect(matchesActiveBrandScope(undefined, null)).toBe(true);
    expect(matchesActiveBrandScope(brandA.id, null)).toBe(false);
    expect(matchesActiveBrandScope(brandA.id, brandB.id)).toBe(false);
    expect(matchesActiveBrandScope(brandA.id, brandA.id)).toBe(true);

    // 3. Chat session isolation
    await saveChatSession({
      id: 'chat-personal',
      brandId: null,
      title: 'Chat Personal',
      messages: [{ id: 'm1', role: 'user', text: 'Ide personal' }],
      localDraft: {},
      previewData: null,
      selectedTemplateId: 'tpl-monochrome-ink',
      aspectRatio: '4:5',
      createdAt: new Date().toISOString(),
    });
    await saveChatSession({
      id: 'chat-brand-a',
      brandId: brandA.id,
      title: 'Chat Alpha',
      messages: [{ id: 'm2', role: 'user', text: 'Ide skincare Alpha' }],
      localDraft: {},
      previewData: null,
      selectedTemplateId: 'tpl-soft-plum-story',
      aspectRatio: '4:5',
      createdAt: new Date().toISOString(),
    });

    expect((await loadActiveChatSessions(null)).map((s) => s.id)).toEqual(['chat-personal']);
    expect((await loadActiveChatSessions(brandA.id)).map((s) => s.id)).toEqual(['chat-brand-a']);
    expect(await loadActiveChatSessions(brandB.id)).toEqual([]);

    // 4. Ideation, Analytics & Video Script isolation
    const sampleTree = generateLocalIdeationTree({
      mainNiche: 'Skincare Edukasi',
      products: ['Toner'],
      audience: 'Gen-Z kulit sensitif',
      specificNiche: 'Pelajar & mahasiswa yang cari skincare ramah kantong',
      brandObjective: 'Trust & Inbound Leads',
    });
    await saveIdeationBoard({ id: 'idea-p', brandId: null, title: 'Ide Personal', tree: sampleTree });
    await saveIdeationBoard({ id: 'idea-a', brandId: brandA.id, title: 'Ide Alpha', tree: sampleTree });
    expect((await loadSavedIdeations(null)).map((i) => i.id)).toEqual(['idea-p']);
    expect((await loadSavedIdeations(brandA.id)).map((i) => i.id)).toEqual(['idea-a']);
    expect(await loadSavedIdeations(brandB.id)).toEqual([]);

    await saveAnalyticsAudit({
      brandId: brandB.id,
      kind: 'post-audit',
      title: 'Audit Beta B2B',
      platform: 'linkedin',
      overallScore: 84,
    });
    expect(await listSavedAnalyticsAudits(null)).toEqual([]);
    expect((await listSavedAnalyticsAudits(brandB.id)).map((a) => a.title)).toEqual(['Audit Beta B2B']);

    await saveVideoScript({
      brandId: brandA.id,
      brandName: brandA.name,
      title: 'Reels Alpha',
      topic: 'Sunscreen',
      platform: 'reels',
      durationTarget: '30s',
      style: 'talking-head',
      objective: 'Save',
      targetAudience: 'Gen-Z',
      hookVariations: ['Stop salah pakai sunscreen'],
      scenes: [],
      caption: 'Cap',
      hashtags: [],
      brollChecklist: [],
      estimatedWords: 0,
      estimatedDurationSec: 30,
      pipelineStage: 'drafting',
    });
    expect(await listVideoScripts(null)).toEqual([]);
    expect((await listVideoScripts(brandA.id)).map((v) => v.title)).toEqual(['Reels Alpha']);

    // 5. Legacy Personal deck -> moveProjectToBrand transfers deck AND its review link cleanly
    const legacyDeck = await useProjectsStore.getState().createBlankProject({
      title: 'Deck Lama Personal',
      platform: 'Instagram',
      slideCount: 3,
    });
    await createOrRefreshReviewLink(legacyDeck);
    expect((await listOwnerReviewLinks(null)).length).toBe(1);
    expect((await listOwnerReviewLinks(brandA.id)).length).toBe(0);

    await useProjectsStore.getState().moveProjectToBrand(legacyDeck.id, brandA);
    const movedDeck = await useProjectsStore.getState().getProjectById(legacyDeck.id);
    expect(movedDeck?.brandId).toBe(brandA.id);
    expect((await listOwnerReviewLinks(null)).length).toBe(0);
    expect((await listOwnerReviewLinks(brandA.id)).length).toBe(1);
  });
});
