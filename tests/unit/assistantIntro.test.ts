import { beforeEach, describe, expect, it } from 'vitest';
import { getLatestCozelFeatureHighlights } from '@/services/admin/announcementService';
import {
  BUILTIN_AGENT_SKILLS,
  buildCarouselAgentSystemPrompt,
} from '@/services/ai/agentSkills';
import { clearAllLocalData } from '@/services/storage/db';
import { useSettingsStore } from '@/stores/useSettingsStore';

describe('Assistant Intro Onboarding & Personalization', () => {
  beforeEach(async () => {
    await clearAllLocalData();
    await useSettingsStore.getState().updateSettings({
      displayName: '',
      assistantIntroCompleted: false,
      userProfile: { nickname: '', jobRole: '', goals: [] },
    });
  });

  it('provides dynamic latest Cozel feature highlights', () => {
    const items = getLatestCozelFeatureHighlights();
    expect(items.length).toBeGreaterThanOrEqual(4);
  });

  it('persists assistant intro profile once and personalizes Cozel Agent system prompt', async () => {
    await useSettingsStore.getState().completeAssistantIntro({
      nickname: 'Nadia',
      jobRole: 'Social Media Specialist',
      goals: ['Bikin Carousel Lebih Cepat', 'Tulis Konten Threads'],
    });

    const settings = useSettingsStore.getState().settings;
    expect(settings.assistantIntroCompleted).toBe(true);
    expect(settings.displayName).toBe('Nadia');
    expect(settings.userProfile).toEqual({
      nickname: 'Nadia',
      jobRole: 'Social Media Specialist',
      goals: ['Bikin Carousel Lebih Cepat', 'Tulis Konten Threads'],
    });

    const prompt = buildCarouselAgentSystemPrompt({
      skills: BUILTIN_AGENT_SKILLS,
      customWritingStyle: '',
      creatorName: settings.displayName,
      userProfile: settings.userProfile,
    });

    expect(prompt).toContain('Nadia');
    expect(prompt).toContain('Social Media Specialist');
    expect(prompt).toContain('Bikin Carousel Lebih Cepat');
  });
});
