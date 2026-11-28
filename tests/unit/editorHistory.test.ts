import { beforeEach, describe, expect, it } from 'vitest';
import { useEditorStore } from '@/stores/useEditorStore';
import { useProjectsStore } from '@/stores/useProjectsStore';
import type { TextSlideElement } from '@/types/project';

describe('Carousel Editor State & History', () => {
  beforeEach(async () => {
    const proj = await useProjectsStore.getState().createBlankProject({
      title: 'Editor Test Deck',
      slideCount: 3,
    });
    useEditorStore.getState().setProjectSession(proj);
  });

  it('adds, edits, moves, resizes, groups, duplicates, deletes elements with Undo/Redo', () => {
    const store = useEditorStore.getState();
    const added = store.addElement({
      type: 'text',
      name: 'Custom Note',
      text: 'Initial Text',
      x: 100,
      y: 200,
      width: 400,
      height: 80,
      rotation: 0,
      opacity: 1,
      locked: false,
      hidden: false,
      fontFamily: 'Inter',
      fontSize: 28,
      fontWeight: 500,
      italic: false,
      underline: false,
      textAlign: 'left',
      lineHeight: 1.4,
      letterSpacing: 0,
      color: '#111827',
      textTransform: 'none',
    });
    expect(added).not.toBeNull();

    useEditorStore.getState().updateElement(added!.id, {
      text: 'Edited Text',
      x: 240,
      width: 520,
    });

    let slide = useEditorStore.getState().project!.slides[0];
    let el = slide.elements.find((e) => e.id === added!.id) as TextSlideElement;
    expect(el.text).toBe('Edited Text');
    expect(el.x).toBe(240);
    expect(el.width).toBe(520);

    // Undo text/move/resize edit
    useEditorStore.getState().undo();
    slide = useEditorStore.getState().project!.slides[0];
    el = slide.elements.find((e) => e.id === added!.id) as TextSlideElement;
    expect(el.text).toBe('Initial Text');
    expect(el.x).toBe(100);

    // Redo edit
    useEditorStore.getState().redo();
    slide = useEditorStore.getState().project!.slides[0];
    el = slide.elements.find((e) => e.id === added!.id) as TextSlideElement;
    expect(el.text).toBe('Edited Text');

    // Duplicate & Delete
    useEditorStore.getState().setSelectedElementIds([added!.id]);
    useEditorStore.getState().duplicateSelectedElements();
    expect(useEditorStore.getState().project!.slides[0].elements.some((e) => e.name.includes('(Copy)'))).toBe(true);

    const copyEl = useEditorStore.getState().project!.slides[0].elements.find((e) => e.name.includes('(Copy)'))!;
    useEditorStore.getState().setSelectedElementIds([added!.id, copyEl.id]);
    useEditorStore.getState().groupSelectedElements();
    expect(
      useEditorStore.getState().project!.slides[0].elements.find((e) => e.id === added!.id)?.groupId
    ).toBeTruthy();

    useEditorStore.getState().ungroupSelectedElements();
    expect(
      useEditorStore.getState().project!.slides[0].elements.find((e) => e.id === added!.id)?.groupId
    ).toBeUndefined();

    useEditorStore.getState().setSelectedElementIds([copyEl.id]);
    useEditorStore.getState().deleteSelectedElements();
    expect(
      useEditorStore.getState().project!.slides[0].elements.some((e) => e.id === copyEl.id)
    ).toBe(false);
  });

  it('adds, duplicates, reorders, and deletes slides accurately', () => {
    expect(useEditorStore.getState().project!.slides).toHaveLength(3);

    useEditorStore.getState().addSlide(0);
    expect(useEditorStore.getState().project!.slides).toHaveLength(4);

    useEditorStore.getState().duplicateSlide(1);
    expect(useEditorStore.getState().project!.slides).toHaveLength(5);

    const secondId = useEditorStore.getState().project!.slides[1].id;
    useEditorStore.getState().reorderSlides(1, 3);
    expect(useEditorStore.getState().project!.slides[3].id).toBe(secondId);

    useEditorStore.getState().deleteSlide(3);
    expect(useEditorStore.getState().project!.slides).toHaveLength(4);
  });
});
