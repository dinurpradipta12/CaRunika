import { describe, expect, it } from 'vitest';
import { BUILTIN_AGENT_SKILLS, buildCarouselAgentSystemPrompt } from '@/services/ai/agentSkills';
import { buildIdeationSystemPrompt } from '@/services/ai/ideationEngine';
import {
  buildBrandVoiceSystemDirective,
  buildDeckBrandingFromBrand,
} from '@/services/brands/brandVoiceService';
import { useBrandsStore } from '@/stores/useBrandsStore';
import type { BrandSnapshot } from '@/types/project';

describe('Multi-Brand Workspace & Brand Voice Vault', () => {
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
});
