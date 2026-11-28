import { LAYOUT_DEFINITIONS } from '@/features/templates/layoutEngine';
import { inferVisualDirection } from '@/services/ai/providers/PromptOnlyProvider';
import type { VisualDirectionPlan } from '@/types/ai';
import type { LayoutId, Slide } from '@/types/project';

export function buildVisualDirectionForSlide(slide: Slide): VisualDirectionPlan {
  return inferVisualDirection(slide.headline, slide.body, slide.type);
}

export function pickNextAlternativeLayout(currentLayout: LayoutId): LayoutId {
  const idx = LAYOUT_DEFINITIONS.findIndex((item) => item.id === currentLayout);
  const nextIdx = idx >= 0 ? (idx + 1) % LAYOUT_DEFINITIONS.length : 0;
  return LAYOUT_DEFINITIONS[nextIdx].id;
}
