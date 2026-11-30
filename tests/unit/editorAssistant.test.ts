import { describe, expect, it } from 'vitest';
import { BUILT_IN_TEMPLATES } from '@/constants/templates';
import {
  areActionsMutuallyExclusiveChoices,
  buildEditorAssistantSystemPrompt,
  executeEditorAssistantAction,
  executeEditorAssistantActionWithStatus,
  parseEditorAssistantResponse,
} from '@/services/ai/editorAssistantService';
import { useEditorStore } from '@/stores/useEditorStore';
import { useProjectsStore } from '@/stores/useProjectsStore';

describe('Cozel Editor Assistant Service', () => {
  it('builds slide + deck context prompt, parses actions, and executes both element & deck-wide edits with Undo support', async () => {
    const template = BUILT_IN_TEMPLATES[0];
    const project = await useProjectsStore.getState().createFromTemplate(template, null, 'Editor AI Test');
    useEditorStore.getState().setProjectSession(project);

    const firstHeadlineEl = project.slides[0].elements.find((e) => e.role === 'headline');
    expect(firstHeadlineEl).toBeDefined();

    const prompt = buildEditorAssistantSystemPrompt({
      project,
      activeSlideIndex: 0,
      selectedElementIds: firstHeadlineEl ? [firstHeadlineEl.id] : [],
      brand: null,
    });
    expect(prompt).toContain('Cozel Editor Assistant');
    expect(prompt).toContain('SLIDE AKTIF: Slide 1');
    expect(prompt).toContain('RINGKASAN SELURUH DECK');

    const rawResponse = [
      'Berikut revisi untuk elemen dan seluruh deck:',
      '```json',
      JSON.stringify({
        actions: [
          {
            type: 'update_element',
            label: 'Persingkat Headline',
            elementId: firstHeadlineEl!.id,
            patch: { text: 'Headline Baru Lebih Tajam', fontSize: 64 },
          },
          {
            type: 'apply_deck_revisions',
            label: 'Selaraskan 2 Slide',
            revisions: [
              { slideIndex: 1, headline: 'Slide 2 Diselaraskan' },
              { slideIndex: 2, headline: 'Slide 3 Diselaraskan' },
            ],
          },
        ],
      }),
      '```',
    ].join('\n');

    const parsed = parseEditorAssistantResponse(rawResponse, project, 0);
    expect(parsed.reply).toContain('Berikut revisi');
    expect(parsed.actions).toHaveLength(2);

    const msg1 = executeEditorAssistantAction(parsed.actions[0]);
    expect(msg1).toContain('elemen');
    const updatedHeadline = useEditorStore
      .getState()
      .project?.slides[0].elements.find((e) => e.id === firstHeadlineEl!.id);
    expect(updatedHeadline?.type === 'heading' || updatedHeadline?.type === 'text' ? updatedHeadline.text : '').toBe(
      'Headline Baru Lebih Tajam'
    );

    const msg2 = executeEditorAssistantAction(parsed.actions[1]);
    expect(msg2).toContain('2 slide');
    expect(useEditorStore.getState().project?.slides[1].headline).toBe('Slide 2 Diselaraskan');
    expect(useEditorStore.getState().project?.slides[2].headline).toBe('Slide 3 Diselaraskan');

    // Undo restores previous slide 3 headline cleanly
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().project?.slides[2].headline).not.toBe('Slide 3 Diselaraskan');
  });

  it('resolves role/label fallback elementIds, reports failure on unknown targets, and detects mutually exclusive choices', async () => {
    const template = BUILT_IN_TEMPLATES[0];
    const project = await useProjectsStore.getState().createFromTemplate(template, null, 'Editor AI Fallback Test');
    useEditorStore.getState().setProjectSession(project);

    const resHeadline = executeEditorAssistantActionWithStatus({
      type: 'update_element',
      label: 'Pertajam Hook Headline',
      elementId: 'hook-headline-id',
      patch: { text: 'Hook Diperbarui Otomatis' },
    });
    expect(resHeadline.ok).toBe(true);
    const updatedHeadline = useEditorStore
      .getState()
      .project?.slides[0].elements.find((e) => e.role === 'headline');
    expect(updatedHeadline?.type === 'heading' || updatedHeadline?.type === 'text' ? updatedHeadline.text : '').toBe(
      'Hook Diperbarui Otomatis'
    );

    const resUnknown = executeEditorAssistantActionWithStatus({
      type: 'update_element',
      label: 'Ubah Elemen Misterius',
      elementId: 'non-existent-widget-999',
      patch: { text: 'Test' },
    });
    expect(resUnknown.ok).toBe(false);

    expect(
      areActionsMutuallyExclusiveChoices([
        { type: 'update_element', label: 'Pertajam Hook', elementId: 'el-1', patch: { text: 'A' } },
        { type: 'update_element', label: 'Ringkas Body', elementId: 'el-2', patch: { text: 'B' } },
      ])
    ).toBe(false);

    expect(
      areActionsMutuallyExclusiveChoices([
        { type: 'update_element', label: 'Opsi 1', elementId: 'el-1', patch: { text: 'A' } },
        { type: 'update_element', label: 'Opsi 2', elementId: 'el-1', patch: { text: 'B' } },
      ])
    ).toBe(true);
  });
});
