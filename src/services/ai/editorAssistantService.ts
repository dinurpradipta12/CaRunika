import { runQualityCheck } from '@/features/quality-checker/qualityEngine';
import { resolveActiveAIProvider } from '@/services/ai/aiService';
import { buildBrandVoiceSystemDirective } from '@/services/brands/brandVoiceService';
import { useEditorStore } from '@/stores/useEditorStore';
import type { AIChatTurn } from '@/services/ai/types';
import type { Brand } from '@/types/domain';
import type { BrandSnapshot, LayoutId, Project, TextSlideElement } from '@/types/project';
import type { AppSettings } from '@/types/settings';

export type EditorAssistantAction =
  | {
      type: 'update_element';
      label: string;
      elementId: string;
      patch: Partial<
        Pick<
          TextSlideElement,
          | 'text'
          | 'fontSize'
          | 'fontWeight'
          | 'color'
          | 'textAlign'
          | 'lineHeight'
          | 'letterSpacing'
          | 'textTransform'
          | 'backgroundColor'
        >
      >;
    }
  | {
      type: 'update_slide_copy';
      label: string;
      slideIndex: number;
      headline?: string;
      body?: string;
      supportingText?: string;
      layout?: LayoutId;
      background?: string;
    }
  | {
      type: 'apply_deck_revisions';
      label: string;
      revisions: Array<{
        slideIndex: number;
        headline?: string;
        body?: string;
        supportingText?: string;
        layout?: LayoutId;
      }>;
    }
  | {
      type: 'apply_font_pairing';
      label: string;
      headingFont: string;
      bodyFont: string;
    };

export interface EditorAssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  actions?: EditorAssistantAction[];
  appliedActionKeys?: string[];
  createdAt: string;
}

export interface EditorAssistantTurnResult {
  reply: string;
  actions: EditorAssistantAction[];
}

function isValidLayoutId(value: unknown): value is LayoutId {
  return (
    value === 'editorial-cover' ||
    value === 'editorial-content' ||
    value === 'big-typography' ||
    value === 'numbered-list' ||
    value === 'quote' ||
    value === 'comparison' ||
    value === 'statistics' ||
    value === 'image-text' ||
    value === 'full-image' ||
    value === 'cta-closing'
  );
}

export function buildEditorAssistantSystemPrompt(params: {
  project: Project;
  activeSlideIndex: number;
  selectedElementIds: string[];
  brand?: Brand | BrandSnapshot | null;
}): string {
  const { project, activeSlideIndex, selectedElementIds, brand } = params;
  const slide = project.slides[activeSlideIndex] || project.slides[0];
  const quality = runQualityCheck(project);
  const activeSlideIssues = quality.issues
    .filter((issue) => issue.slideIndex === activeSlideIndex)
    .slice(0, 6)
    .map((issue) => `- [${issue.severity}] ${issue.title}: ${issue.description}`)
    .join('\n');

  const textElements = (slide?.elements || [])
    .filter(
      (el): el is TextSlideElement =>
        el.type === 'text' || el.type === 'heading' || el.type === 'paragraph'
    )
    .map((el) => ({
      id: el.id,
      name: el.name,
      role: el.role || el.type,
      selected: selectedElementIds.includes(el.id),
      text: el.text,
      fontFamily: el.fontFamily,
      fontSize: el.fontSize,
      fontWeight: el.fontWeight,
      color: el.color,
      textAlign: el.textAlign,
    }));

  const deckOutline = project.slides
    .map(
      (s, idx) =>
        `Slide ${idx + 1} (${s.layout}): Headline="${s.headline}" | Body="${s.body.slice(0, 140).replace(/\n/g, ' / ')}" | Sub="${s.supportingText}"`
    )
    .join('\n');

  const brandBlock = brand
    ? buildBrandVoiceSystemDirective(brand as BrandSnapshot)
    : 'Brand Voice: Gaya editorial modern yang jelas, ringkas, dan bernilai.';

  return [
    'Kamu adalah **Cozel Editor Assistant**, asisten khusus pengeditan di dalam Studio Canvas Editor Cozel.',
    'Tugasmu membantu creator menyempurnakan copywriting, ukuran/perataan teks, layout slide, maupun menyelaraskan seluruh isi deck.',
    brandBlock,
    '',
    `DECK AKTIF: "${project.title}" | Platform: ${project.platform} | Rasio: ${project.aspectRatio} | Total: ${project.slides.length} slide | Theme: ${project.themeStyle || 'monochrome-ink'}`,
    `SLIDE AKTIF: Slide ${activeSlideIndex + 1} dari ${project.slides.length} | Layout: ${slide?.layout || 'editorial-content'} | Background: ${slide?.background || '#FFFFFF'}`,
    `ELEMEN TEKS DI SLIDE AKTIF (gunakan elementId yang persis sama jika mengubah elemen):`,
    JSON.stringify(textElements, null, 2),
    activeSlideIssues ? `QUALITY CHECKER SLIDE AKTIF:\n${activeSlideIssues}` : 'QUALITY CHECKER SLIDE AKTIF: Tidak ada isu kritis.',
    '',
    'RINGKASAN SELURUH DECK (untuk revisi lintas slide):',
    deckOutline,
    '',
    'ATURAN RESPON:',
    '1. Jawab singkat, ramah, dan langsung ke solusi dalam Bahasa Indonesia.',
    '2. Jika kamu mengusulkan perubahan yang bisa langsung diterapkan ke canvas/slide/deck, sertakan blok JSON di akhir jawaban dengan format persis:',
    '```json',
    '{"actions":[...]}',
    '```',
    '3. Tipe action yang valid:',
    '- {"type":"update_element","label":"Terapkan ke Elemen","elementId":"<id>","patch":{"text":"...","fontSize":48,"color":"#111111","textAlign":"left"}}',
    '- {"type":"update_slide_copy","label":"Terapkan ke Slide 4","slideIndex":3,"headline":"...","body":"...","supportingText":"...","layout":"editorial-content"}',
    '- {"type":"apply_deck_revisions","label":"Terapkan ke Semua Slide","revisions":[{"slideIndex":0,"headline":"...","body":"..."}]}',
    '- {"type":"apply_font_pairing","label":"Ganti Font Deck","headingFont":"Playfair Display","bodyFont":"Plus Jakarta Sans"}',
    '4. Gunakan `slideIndex` berbasis 0 (Slide 1 = 0, Slide 2 = 1, dst).',
    '5. Perubahan langsung (1 aksi atau beberapa aksi untuk elemen/slide yang berbeda) akan **otomatis diterapkan** ke canvas. Hanya sertakan beberapa opsi dengan label "Opsi 1: ...", "Opsi 2: ..." jika user memang meminta beberapa pilihan ide atau ada keputusan yang perlu dipilih user terlebih dahulu.',
  ].join('\n');
}

export function parseEditorAssistantResponse(
  raw: string,
  project: Project,
  activeSlideIndex: number
): EditorAssistantTurnResult {
  const trimmed = (raw || '').trim();
  const jsonMatch = trimmed.match(/```json\s*([\s\S]*?)```/i) || trimmed.match(/(\{\s*"actions"\s*:[\s\S]*\})\s*$/);

  let reply = trimmed;
  const actions: EditorAssistantAction[] = [];

  if (jsonMatch) {
    reply = trimmed.replace(jsonMatch[0], '').trim();
    try {
      const parsed = JSON.parse(jsonMatch[1]) as { actions?: unknown[] };
      if (Array.isArray(parsed.actions)) {
        for (const item of parsed.actions) {
          if (!item || typeof item !== 'object') continue;
          const act = item as Record<string, unknown>;
          if (act.type === 'update_element') {
            const rawElId =
              typeof act.elementId === 'string'
                ? act.elementId
                : typeof act.id === 'string'
                  ? act.id
                  : typeof act.targetId === 'string'
                    ? act.targetId
                    : '';
            const rawPatch =
              act.patch && typeof act.patch === 'object'
                ? act.patch
                : typeof act.text === 'string'
                  ? { text: act.text }
                  : null;
            if (rawElId && rawPatch) {
              actions.push({
                type: 'update_element',
                label: typeof act.label === 'string' && act.label.trim() ? act.label.trim() : 'Terapkan ke Elemen',
                elementId: rawElId,
                patch: rawPatch as EditorAssistantAction extends { type: 'update_element'; patch: infer P } ? P : never,
              });
            }
          } else if (act.type === 'update_slide_copy') {
            const idx =
              typeof act.slideIndex === 'number' && Number.isInteger(act.slideIndex)
                ? Math.max(0, Math.min(project.slides.length - 1, act.slideIndex))
                : activeSlideIndex;
            actions.push({
              type: 'update_slide_copy',
              label: typeof act.label === 'string' && act.label.trim() ? act.label.trim() : `Terapkan ke Slide ${idx + 1}`,
              slideIndex: idx,
              headline: typeof act.headline === 'string' ? act.headline : undefined,
              body: typeof act.body === 'string' ? act.body : undefined,
              supportingText: typeof act.supportingText === 'string' ? act.supportingText : undefined,
              layout: isValidLayoutId(act.layout) ? act.layout : undefined,
              background: typeof act.background === 'string' ? act.background : undefined,
            });
          } else if (act.type === 'apply_deck_revisions' && Array.isArray(act.revisions)) {
            const cleanRevs = act.revisions
              .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
              .map((r) => ({
                slideIndex:
                  typeof r.slideIndex === 'number' && Number.isInteger(r.slideIndex)
                    ? Math.max(0, Math.min(project.slides.length - 1, r.slideIndex))
                    : activeSlideIndex,
                headline: typeof r.headline === 'string' ? r.headline : undefined,
                body: typeof r.body === 'string' ? r.body : undefined,
                supportingText: typeof r.supportingText === 'string' ? r.supportingText : undefined,
                layout: isValidLayoutId(r.layout) ? r.layout : undefined,
              }));
            if (cleanRevs.length > 0) {
              actions.push({
                type: 'apply_deck_revisions',
                label:
                  typeof act.label === 'string' && act.label.trim()
                    ? act.label.trim()
                    : `Terapkan ke ${cleanRevs.length} Slide`,
                revisions: cleanRevs,
              });
            }
          } else if (
            act.type === 'apply_font_pairing' &&
            typeof act.headingFont === 'string' &&
            typeof act.bodyFont === 'string'
          ) {
            actions.push({
              type: 'apply_font_pairing',
              label: typeof act.label === 'string' && act.label.trim() ? act.label.trim() : 'Terapkan Font Pairing',
              headingFont: act.headingFont,
              bodyFont: act.bodyFont,
            });
          }
        }
      }
    } catch {
      // If JSON parsing fails, keep reply readable without crashing
    }
  }

  return {
    reply: reply || 'Berikut saran perubahan yang bisa langsung kamu terapkan:',
    actions,
  };
}

function buildLocalFallbackTurn(
  instruction: string,
  project: Project,
  activeSlideIndex: number,
  selectedElement?: TextSlideElement
): EditorAssistantTurnResult {
  const slide = project.slides[activeSlideIndex] || project.slides[0];
  const lower = instruction.toLowerCase();

  if (/semua slide|seluruh deck|deck|selaraskan/i.test(lower)) {
    const revisions = project.slides.map((s, idx) => ({
      slideIndex: idx,
      headline: s.headline.length > 52 ? `${s.headline.slice(0, 49).trim()}...` : s.headline,
      body: s.body.replace(/\s+/g, ' ').trim(),
    }));
    return {
      reply: `Saya sudah merapikan kepadatan teks untuk seluruh **${revisions.length} slide** agar lebih ringkas dan konsisten. Klik tombol di bawah untuk menerapkannya sekaligus.`,
      actions: [
        {
          type: 'apply_deck_revisions',
          label: `Terapkan ke ${revisions.length} Slide`,
          revisions,
        },
      ],
    };
  }

  if (selectedElement && (/kecilkan|perbesar|font|ukuran|rata|align/i.test(lower))) {
    const nextSize = /kecilkan/i.test(lower)
      ? Math.max(16, Math.round(selectedElement.fontSize * 0.88))
      : /perbesar/i.test(lower)
        ? Math.min(120, Math.round(selectedElement.fontSize * 1.12))
        : selectedElement.fontSize;
    const nextAlign = /tengah|center/i.test(lower)
      ? 'center'
      : /kanan|right/i.test(lower)
        ? 'right'
        : /kiri|left/i.test(lower)
          ? 'left'
          : selectedElement.textAlign;

    return {
      reply: `Siap, saya sesuaikan elemen **"${selectedElement.name}"** (ukuran ${nextSize}px, rata ${nextAlign}).`,
      actions: [
        {
          type: 'update_element',
          label: `Update "${selectedElement.name}"`,
          elementId: selectedElement.id,
          patch: { fontSize: nextSize, textAlign: nextAlign },
        },
      ],
    };
  }

  const baseText = selectedElement?.text || slide?.headline || '';
  const tightened = baseText.split(/\s+/).slice(0, 8).join(' ');
  if (selectedElement) {
    return {
      reply: `Ini versi lebih ringkas & padat untuk **"${selectedElement.name}"**:\n\n> ${tightened}`,
      actions: [
        {
          type: 'update_element',
          label: `Terapkan ke "${selectedElement.name}"`,
          elementId: selectedElement.id,
          patch: { text: tightened },
        },
      ],
    };
  }

  return {
    reply: `Saya siap bantu edit **Slide ${activeSlideIndex + 1}** atau seluruh deck. Coba tulis instruksi spesifik seperti *"persingkat headline"* atau *"rapikan semua slide"*.`,
    actions: [
      {
        type: 'update_slide_copy',
        label: `Rapikan Slide ${activeSlideIndex + 1}`,
        slideIndex: activeSlideIndex,
        headline: tightened || slide.headline,
      },
    ],
  };
}

export async function runEditorAssistantTurn(params: {
  instruction: string;
  history: EditorAssistantMessage[];
  project: Project;
  activeSlideIndex: number;
  selectedElementIds: string[];
  settings: AppSettings;
  brand?: Brand | BrandSnapshot | null;
}): Promise<EditorAssistantTurnResult> {
  const { instruction, history, project, activeSlideIndex, selectedElementIds, settings, brand } =
    params;
  const slide = project.slides[activeSlideIndex] || project.slides[0];
  const selectedEl = slide?.elements.find(
    (el): el is TextSlideElement =>
      selectedElementIds.includes(el.id) &&
      (el.type === 'text' || el.type === 'heading' || el.type === 'paragraph')
  );

  const { provider, model, isPromptFallback } = resolveActiveAIProvider(settings);
  if (provider.id === 'prompt-only' || isPromptFallback) {
    return buildLocalFallbackTurn(instruction, project, activeSlideIndex, selectedEl);
  }

  const systemPrompt = buildEditorAssistantSystemPrompt({
    project,
    activeSlideIndex,
    selectedElementIds,
    brand,
  });

  const turns: AIChatTurn[] = [
    ...history.slice(-8).map((m) => ({ role: m.role, content: m.text })),
    { role: 'user', content: instruction },
  ];

  try {
    const raw = provider.chat
      ? await provider.chat(turns, systemPrompt, model)
      : await provider.generateText(instruction, systemPrompt, model);
    return parseEditorAssistantResponse(raw, project, activeSlideIndex);
  } catch {
    return buildLocalFallbackTurn(instruction, project, activeSlideIndex, selectedEl);
  }
}

export function areActionsMutuallyExclusiveChoices(actions: EditorAssistantAction[]): boolean {
  if (actions.length <= 1) return false;
  const choiceLabelCount = actions.filter((a) =>
    /\b(opsi|pilihan|option|alternatif|varian)\b/i.test(a.label)
  ).length;
  if (choiceLabelCount >= 2) return true;

  const elementTargets = actions
    .filter((a): a is Extract<EditorAssistantAction, { type: 'update_element' }> => a.type === 'update_element')
    .map((a) => a.elementId);
  if (new Set(elementTargets).size < elementTargets.length) return true;

  const slideTargets = actions
    .filter((a): a is Extract<EditorAssistantAction, { type: 'update_slide_copy' }> => a.type === 'update_slide_copy')
    .map((a) => a.slideIndex);
  if (new Set(slideTargets).size < slideTargets.length) return true;

  return false;
}

export function executeEditorAssistantActionWithStatus(
  action: EditorAssistantAction
): { ok: boolean; message: string } {
  const store = useEditorStore.getState();
  if (!store.project) return { ok: false, message: 'Tidak ada project aktif.' };

  if (action.type === 'update_element') {
    const activeSlide = store.project.slides[store.activeSlideIndex];
    let targetEl = activeSlide?.elements.find((el) => el.id === action.elementId);

    if (!targetEl && activeSlide) {
      const normalized = action.elementId.trim().toLowerCase();
      targetEl = activeSlide.elements.find(
        (el) =>
          (el.role && el.role.toLowerCase() === normalized) ||
          el.name.toLowerCase() === normalized
      );
    }

    if (!targetEl) {
      const otherSlideIndex = store.project.slides.findIndex((s) =>
        s.elements.some((el) => el.id === action.elementId)
      );
      if (otherSlideIndex !== -1) {
        store.setActiveSlideIndex(otherSlideIndex);
        targetEl = store.project.slides[otherSlideIndex].elements.find(
          (el) => el.id === action.elementId
        );
      }
    }

    if (!targetEl && activeSlide) {
      const hint = `${action.elementId} ${action.label}`.toLowerCase();
      if (/headline|hook|judul/.test(hint)) {
        targetEl = activeSlide.elements.find((el) => el.role === 'headline');
      } else if (/body|isi|copy|teks|paragraf/.test(hint)) {
        targetEl = activeSlide.elements.find((el) => el.role === 'body');
      }
    }

    if (!targetEl) {
      return {
        ok: false,
        message: 'Elemen target tidak ditemukan di slide aktif. Coba pilih elemennya dulu.',
      };
    }

    store.updateElement(targetEl.id, action.patch);
    return { ok: true, message: 'Perubahan elemen diterapkan.' };
  }

  if (action.type === 'update_slide_copy') {
    if (!store.project.slides[action.slideIndex]) {
      return { ok: false, message: `Slide ${action.slideIndex + 1} tidak ditemukan.` };
    }
    store.updateSlideCopyAndRelayout(action.slideIndex, {
      headline: action.headline,
      body: action.body,
      supportingText: action.supportingText,
      layout: action.layout,
      background: action.background,
    });
    store.setActiveSlideIndex(action.slideIndex);
    return { ok: true, message: `Slide ${action.slideIndex + 1} diperbarui.` };
  }

  if (action.type === 'apply_deck_revisions') {
    for (const rev of action.revisions) {
      store.updateSlideCopyAndRelayout(rev.slideIndex, {
        headline: rev.headline,
        body: rev.body,
        supportingText: rev.supportingText,
        layout: rev.layout,
      });
    }
    return { ok: true, message: `${action.revisions.length} slide dalam deck diperbarui.` };
  }

  if (action.type === 'apply_font_pairing') {
    store.applyFontPairingToDeck(action.headingFont, action.bodyFont);
    return { ok: true, message: `Font deck diubah ke ${action.headingFont} + ${action.bodyFont}.` };
  }

  return { ok: true, message: 'Aksi selesai.' };
}

export function executeEditorAssistantAction(action: EditorAssistantAction): string {
  return executeEditorAssistantActionWithStatus(action).message;
}
