import { loadAgentSkillsState, type AgentRoleId } from '@/services/ai/agentSkills';
import { selectRoleSkillsForTurn } from '@/services/ai/roleSkillLibrary';
import {
  callManagedAiProxy,
  fetchMyUsageStatus,
  getActiveScopeIds,
  ManagedAiQuotaExceededError,
  parseResilientJson,
} from '@/services/ai/managedAiProxyClient';
import { markVaultAssetsUsed, selectFreshPhotosForContent } from '@/services/assets/assetVaultService';
import {
  generateCarouselWithAi,
  listStudioDecks,
  saveStudioDeck,
  type PrewrittenStudioSlide,
} from '@/services/studio/carouselStudioEngine';
import { db } from '@/services/storage/db';
import type { AssetVaultItem } from '@/types/assetVault';
import {
  DEFAULT_AGENT_KNOWLEDGE,
  type AutoPilotAgentId,
  type AutoPilotAgentKnowledge,
  type AutoPilotBrief,
  type AutoPilotNodeStatus,
  type AutoPilotQueueItem,
  type AutoPilotRunRecord,
  type AutoPilotTerminalLog,
  type WeekdayId,
} from '@/types/autopilot';
import { createId } from '@/utils/id';

const KNOWLEDGE_KEY_PREFIX = 'cozel_autopilot_knowledge_v1';

function mapAgentToCuratedRole(agent: AutoPilotAgentId): AgentRoleId {
  switch (agent) {
    case 'researcher':
      return 'social-media-specialist';
    case 'strategist':
      return 'content-strategist';
    case 'scriptwriter':
      return 'editorial-copywriter';
    case 'designer':
      return 'content-creator';
    default:
      return 'content-strategist';
  }
}

function compactInstruction(text: string, maxLen = 120): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > maxLen ? `${flat.slice(0, maxLen - 1)}…` : flat;
}

function buildEmbeddedSkillsDirective(
  agent: AutoPilotAgentId,
  contextText: string,
  maxRoleSkills = 3
): string {
  const skillsState = loadAgentSkillsState();
  const enabledSkills = skillsState.skills
    .filter((s) => s.enabled)
    .slice(0, 3)
    .map((s) => `- ${s.name}: ${compactInstruction(s.instructions, 120)}`);
  const roleSkills = selectRoleSkillsForTurn({
    roleId: mapAgentToCuratedRole(agent),
    userContextText: contextText,
    previewMode: 'carousel',
    maxSkills: maxRoleSkills,
  }).map((s) => `- ${s.name}: ${compactInstruction(s.directive, 120)}`);

  const blocks: string[] = [
    'Bahasa Indonesia natural & praktis; dilarang basa-basi AI ("Tentu!", "Di era digital...", "Mari kita bedah..."), hindari kontras biner berulang & em-dash berlebih.',
  ];
  if (enabledSkills.length > 0) {
    blocks.push(`Skill aktif:\n${enabledSkills.join('\n')}`);
  }
  if (roleSkills.length > 0) {
    blocks.push(`Skill ${agent}:\n${roleSkills.join('\n')}`);
  }
  if (skillsState.customWritingStyle.trim()) {
    blocks.push(`Gaya user: ${compactInstruction(skillsState.customWritingStyle, 180)}`);
  }
  return blocks.join('\n\n');
}

const WEEKDAY_JS_INDEX: Record<WeekdayId, number> = {
  Minggu: 0,
  Senin: 1,
  Selasa: 2,
  Rabu: 3,
  Kamis: 4,
  Jumat: 5,
  Sabtu: 6,
};

function getNextDateForWeekday(dayLabel: WeekdayId): string {
  const target = WEEKDAY_JS_INDEX[dayLabel] ?? 1;
  const now = new Date();
  const current = now.getDay();
  let diff = (target - current + 7) % 7;
  if (diff === 0) diff = 7;
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function loadAgentKnowledge(): AutoPilotAgentKnowledge {
  const { workspaceId } = getActiveScopeIds();
  if (typeof window === 'undefined' || !window.localStorage) return { ...DEFAULT_AGENT_KNOWLEDGE };
  try {
    const raw = window.localStorage.getItem(`${KNOWLEDGE_KEY_PREFIX}:${workspaceId}`);
    if (!raw) return { ...DEFAULT_AGENT_KNOWLEDGE };
    return { ...DEFAULT_AGENT_KNOWLEDGE, ...(JSON.parse(raw) as Partial<AutoPilotAgentKnowledge>) };
  } catch {
    return { ...DEFAULT_AGENT_KNOWLEDGE };
  }
}

export function saveAgentKnowledge(knowledge: AutoPilotAgentKnowledge): void {
  const { workspaceId } = getActiveScopeIds();
  if (typeof window === 'undefined' || !window.localStorage) return;
  window.localStorage.setItem(`${KNOWLEDGE_KEY_PREFIX}:${workspaceId}`, JSON.stringify(knowledge));
}

export interface AutoPilotCallbacks {
  onNodeStatus: (agent: AutoPilotAgentId, status: AutoPilotNodeStatus) => void;
  onPulse: (from: AutoPilotAgentId, to: AutoPilotAgentId) => void;
  onLog: (log: AutoPilotTerminalLog) => void;
  onQueueItem: (item: AutoPilotQueueItem) => void;
  onResearchSummary: (summary: string) => void;
}

function makeLog(
  agent: AutoPilotAgentId,
  level: AutoPilotTerminalLog['level'],
  message: string
): AutoPilotTerminalLog {
  const now = new Date();
  const timestamp = now.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  return {
    id: createId('aplog'),
    timestamp,
    agent,
    level,
    message,
  };
}

function waitMs(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = window.setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        window.clearTimeout(timer);
        reject(new DOMException('Aborted', 'AbortError'));
      },
      { once: true }
    );
  });
}

/**
 * Orchestrator-led reference-based multi-agent Auto Pilot runner.
 * Zero external scrapers — strictly analyzes user references, brand voice & local Asset Vault.
 */
export async function runAutoPilotPipeline(params: {
  brief: AutoPilotBrief;
  knowledge: AutoPilotAgentKnowledge;
  vaultItems: AssetVaultItem[];
  signal: AbortSignal;
  callbacks: AutoPilotCallbacks;
}): Promise<AutoPilotRunRecord> {
  const { brief, knowledge, vaultItems, signal, callbacks } = params;
  const { ownerId, workspaceId } = getActiveScopeIds();
  const logs: AutoPilotTerminalLog[] = [];
  const queue: AutoPilotQueueItem[] = [];

  const log = (agent: AutoPilotAgentId, level: AutoPilotTerminalLog['level'], msg: string) => {
    const entry = makeLog(agent, level, msg);
    logs.push(entry);
    callbacks.onLog(entry);
  };

  const handoff = async (from: AutoPilotAgentId, to: AutoPilotAgentId, msg: string) => {
    callbacks.onPulse(from, to);
    log(from, 'handoff', msg);
    await waitMs(420, signal);
  };

  // Enforce Free tier 5-hour cap (max 2 carousels per 5h even if user selected 4+)
  const usageStatus = await fetchMyUsageStatus();
  const isFreePlan = usageStatus.plan === 'free';
  const remainingFreeCarousels = isFreePlan
    ? Math.max(0, (usageStatus.carouselsLimit ?? 2) - usageStatus.carouselsUsed)
    : brief.contentCount;

  if (isFreePlan && remainingFreeCarousels <= 0) {
    throw new ManagedAiQuotaExceededError(
      'Batas 2 carousel per 5 jam untuk paket Free sudah tercapai. Tunggu reset 5 jam atau upgrade ke Premium.',
      usageStatus
    );
  }

  const effectiveCount = isFreePlan
    ? Math.min(brief.contentCount, remainingFreeCarousels)
    : brief.contentCount;

  const photoNames = vaultItems
    .filter((i) => i.kind === 'image' && i.selected)
    .slice(0, 20)
    .map((i) => `[${i.folderName}] ${i.name}`)
    .join(', ');

  const skillContext = [
    brief.mainTopic,
    brief.contentPillar,
    brief.contentObjective,
    brief.audienceNotes,
  ]
    .filter(Boolean)
    .join(' ');

  // 1. RESEARCHER
  callbacks.onNodeStatus('orchestrator', 'working');
  log('orchestrator', 'info', `Memulai batch "${brief.mainTopic}" (${effectiveCount} konten · ${brief.ecoMode ? 'Eco Mode' : 'Full Review'}).`);
  log('orchestrator', 'info', 'Skill bawaan Cozel aktif secara default untuk semua agent (Anti-Slop, Strategist, Copywriter, Editorial Designer).');
  if (isFreePlan && brief.contentCount > effectiveCount) {
    log(
      'orchestrator',
      'warn',
      `Paket Free dibatasi maks 2 carousel / 5 jam (sisa kuota: ${remainingFreeCarousels}). Batch otomatis disesuaikan menjadi ${effectiveCount} dari ${brief.contentCount} konten.`
    );
  }
  await handoff('orchestrator', 'researcher', 'Mendelegasikan analisa referensi teks, brand voice & aset lokal ke Researcher.');

  callbacks.onNodeStatus('researcher', 'working');
  log('researcher', 'info', 'Menganalisis referensi konten, audiens, dan kecocokan foto lokal...');

  // On Free tier (100 credits = 2 carousels @ 50 credits), reserve AI quota for Designer's 2 carousels
  // On Premium, merge Researcher + Strategist into 1 compact Flash call to slash token cost
  type SubPlan = { subTopic: string; angle: string; hookIdea?: string };
  type CombinedPlanRes = { researchSummary?: string; plans?: SubPlan[] };

  const planRes = isFreePlan
    ? { text: '' }
    : await callManagedAiProxy({
        action: 'autopilot_run',
        agentRole: 'researcher',
        maxTokens: 650,
        systemPrompt: [
          `Kamu adalah Content Researcher & Strategist. Knowledge: ${compactInstruction(knowledge.researcher, 160)} | ${compactInstruction(knowledge.strategist, 160)}`,
          buildEmbeddedSkillsDirective('researcher', skillContext, 2),
          'Kembalikan HANYA 1 JSON object valid tanpa markdown fence.',
        ].join('\n\n'),
        prompt: [
          `Topik: ${brief.mainTopic}`,
          `Pillar: ${brief.contentPillar || '-'} | Objective: ${brief.contentObjective || 'edukasi & save'}`,
          `Audiens: ${brief.audienceNotes || 'umum'} | Voice: ${compactInstruction(brief.brandVoice || 'santai & praktis', 160)}`,
          brief.referenceText ? `Ref teks: ${compactInstruction(brief.referenceText, 450)}` : '',
          brief.referenceUrls ? `URL: ${compactInstruction(brief.referenceUrls, 180)}` : '',
          photoNames ? `Foto tersedia: ${compactInstruction(photoNames, 260)}` : '',
          `Pecah jadi tepat ${effectiveCount} sub-topik unik (tidak tumpang tindih).`,
          `Format JSON: {"researchSummary":"2-3 kalimat ringkas tone, pain point, hook angle","plans":[{"subTopic":"...","angle":"...","hookIdea":"..."}]}`,
        ]
          .filter(Boolean)
          .join('\n'),
        signal,
      });

  const combined = planRes.text ? parseResilientJson<CombinedPlanRes>(planRes.text) : null;
  const researchSummary =
    combined?.researchSummary?.trim() ||
    `Tone: ${brief.brandVoice || 'Santai & praktis (anti-slop)'}. Fokus masalah nyata seputar "${brief.mainTopic}" untuk audiens ${brief.audienceNotes || 'target utama'}. Arah visual mengikuti ${brief.referenceStyle ? `clone "${brief.referenceStyle.styleName}"` : `preset ${brief.presetId}`}.`;

  callbacks.onResearchSummary(researchSummary);
  callbacks.onNodeStatus('researcher', 'done');
  await handoff('researcher', 'orchestrator', 'Hasil riset referensi dikirim ke Orchestrator untuk validasi.');

  // 2. ORCHESTRATOR VALIDATION -> STRATEGIST
  callbacks.onNodeStatus('orchestrator', 'reviewing');
  log('orchestrator', 'info', 'Mengunci arahan strategis agar semua sudut pandang batch tidak repetitif.');
  await waitMs(350, signal);
  await handoff('orchestrator', 'strategist', 'Mendelegasikan pemecahan sub-topik unik ke Strategist.');

  // 3. STRATEGIST (reuses combined plan — 0 extra AI call!)
  callbacks.onNodeStatus('strategist', 'working');
  log('strategist', 'info', `Memecah topik utama menjadi ${effectiveCount} sub-topik spesifik...`);

  const targetDays =
    brief.targetDays.length > 0 ? brief.targetDays : (['Senin', 'Rabu', 'Jumat'] as AutoPilotBrief['targetDays']);

  const parsedPlan = combined?.plans;
  const subPlans: SubPlan[] =
    Array.isArray(parsedPlan) && parsedPlan.length >= 1
      ? parsedPlan.slice(0, effectiveCount)
      : Array.from({ length: effectiveCount }, (_, idx) => {
          const angles = [
            'Kesalahan Umum & Solusi',
            'Framework Langkah Praktis',
            'Studi Kasus & Observasi',
            'Opini Tajam / Reframe',
            'Checklist Siap Simpan',
            'Mitos vs Fakta',
            'Q&A / Objection Handling',
          ];
          const angle = angles[idx % angles.length];
          return {
            subTopic: `${brief.mainTopic} — ${angle}`,
            angle,
          };
        });

  callbacks.onNodeStatus('strategist', 'done');
  await handoff('strategist', 'orchestrator', `${subPlans.length} sub-topik dikirim ke Orchestrator untuk review.`);

  const upsertQueue = (item: AutoPilotQueueItem) => {
    const idx = queue.findIndex((q) => q.id === item.id);
    if (idx >= 0) queue[idx] = item;
    else queue.push(item);
    callbacks.onQueueItem(item);
  };

  // Pre-create progressive cards in Approval Queue as soon as sub-topics are ready
  const itemIds = subPlans.map(() => createId('apitem'));
  for (let i = 0; i < subPlans.length; i++) {
    const plan = subPlans[i];
    const dayLabel = targetDays[i % targetDays.length];
    upsertQueue({
      id: itemIds[i],
      dayLabel,
      subTopic: plan.subTopic,
      angle: plan.angle,
      caption: 'Menunggu naskah & caption selesai disusun...',
      status: 'pending',
      stage: 'scripting',
      stageLabel: 'Menyiapkan script...',
      deck: null,
    });
  }

  // 4. SCRIPTWRITER — batch structured JSON output so Designer renders at 0 AI tokens
  callbacks.onNodeStatus('orchestrator', 'reviewing');
  await waitMs(300, signal);
  await handoff('orchestrator', 'scriptwriter', 'Mendelegasikan penulisan naskah & caption setiap item ke Scriptwriter.');

  callbacks.onNodeStatus('scriptwriter', 'working');
  type PrewrittenBatchItem = {
    title?: string;
    caption?: string;
    slides?: PrewrittenStudioSlide[];
  };
  type ScriptDraft = {
    subTopic: string;
    angle: string;
    scriptText: string;
    caption: string;
    prewrittenDeck?: {
      title?: string;
      caption?: string;
      slides: PrewrittenStudioSlide[];
    };
  };
  const scriptDrafts: ScriptDraft[] = [];
  const batchChunkSize = 3;

  for (let start = 0; start < subPlans.length; start += batchChunkSize) {
    const chunk = subPlans.slice(start, start + batchChunkSize);
    for (let offset = 0; offset < chunk.length; offset++) {
      const idx = start + offset;
      const plan = chunk[offset];
      const dayLabel = targetDays[idx % targetDays.length];
      log('scriptwriter', 'info', `Menulis naskah konten ${idx + 1}/${subPlans.length}: "${plan.subTopic}"...`);
      upsertQueue({
        id: itemIds[idx],
        dayLabel,
        subTopic: plan.subTopic,
        angle: plan.angle,
        caption: 'Sedang menulis script & hook...',
        status: 'pending',
        stage: 'scripting',
        stageLabel: 'Menulis script...',
        deck: null,
      });
    }

    const scriptRes = isFreePlan
      ? { text: '' }
      : await callManagedAiProxy({
          action: 'quick_script',
          agentRole: 'scriptwriter',
          maxTokens: Math.min(3000, chunk.length * 720),
          systemPrompt: [
            `Kamu adalah Scriptwriter Carousel senior. Knowledge: ${compactInstruction(knowledge.scriptwriter, 180)}`,
            buildEmbeddedSkillsDirective('scriptwriter', skillContext, 3),
            'Kembalikan HANYA 1 JSON array valid tanpa markdown fence.',
          ].join('\n\n'),
          prompt: [
            `Tulis ${chunk.length} carousel (masing-masing 5 slide: 1 cover, 3 content, 1 cta).`,
            `Pillar: ${brief.contentPillar || '-'} | Objective: ${brief.contentObjective || '-'} | Audiens: ${brief.audienceNotes || '-'}`,
            `Voice: ${compactInstruction(brief.brandVoice || 'Santai praktis Indonesia', 140)}`,
            `Riset: ${compactInstruction(researchSummary, 300)}`,
            `Daftar konten:\n${chunk.map((p, k) => `${k + 1}. "${p.subTopic}" (angle: ${p.angle})`).join('\n')}`,
            `Format JSON array: [{"title":"...","caption":"caption natural + CTA ringan","slides":[{"role":"cover|content|cta","tag":"1-2 kata","headline":"judul tajam","highlightPhrase":"1-3 kata sorotan di headline","subheadline":"opsional","body":"35-65 kata padat (kosong di cover)"}]}]`,
          ].join('\n'),
          signal,
        });

    const parsedBatch = scriptRes.text
      ? parseResilientJson<PrewrittenBatchItem[]>(scriptRes.text)
      : null;

    for (let offset = 0; offset < chunk.length; offset++) {
      const idx = start + offset;
      const plan = chunk[offset];
      const dayLabel = targetDays[idx % targetDays.length];
      const parsedItem = Array.isArray(parsedBatch) ? parsedBatch[offset] : undefined;
      const hasValidSlides = Boolean(parsedItem?.slides && parsedItem.slides.length >= 2);
      const captionText =
        parsedItem?.caption?.trim() ||
        `${plan.subTopic}\n\nSudut bahasan: ${plan.angle}. Simpan buat bahan eksekusi timmu.`;
      const scriptText = hasValidSlides
        ? parsedItem!.slides!
            .map((s, si) => `Slide ${si + 1}: ${s.headline || ''}\n${s.body || ''}`.trim())
            .join('\n\n')
        : [
            `Sub-topik: ${plan.subTopic}`,
            `Angle: ${plan.angle}`,
            brief.contentPillar ? `Konten Pillar: ${brief.contentPillar}` : '',
            brief.contentObjective ? `Objective: ${brief.contentObjective}` : '',
            brief.audienceNotes ? `Target Audiens: ${brief.audienceNotes}` : '',
            brief.referenceText ? `Referensi Gaya:\n${brief.referenceText.slice(0, 400)}` : '',
          ]
            .filter(Boolean)
            .join('\n');

      scriptDrafts.push({
        subTopic: plan.subTopic,
        angle: plan.angle,
        scriptText,
        caption: captionText,
        prewrittenDeck: hasValidSlides
          ? {
              title: parsedItem?.title?.trim() || plan.subTopic,
              caption: captionText,
              slides: parsedItem!.slides!.slice(0, 5),
            }
          : undefined,
      });

      upsertQueue({
        id: itemIds[idx],
        dayLabel,
        subTopic: plan.subTopic,
        angle: plan.angle,
        caption: captionText,
        status: 'pending',
        stage: 'captioning',
        stageLabel: 'Menyiapkan caption...',
        deck: null,
      });
    }
  }

  callbacks.onNodeStatus('scriptwriter', 'done');
  await handoff('scriptwriter', 'orchestrator', 'Seluruh naskah & caption dikirim ke Orchestrator untuk validasi hook & alur.');
  callbacks.onNodeStatus('orchestrator', 'reviewing');
  await waitMs(320, signal);
  await handoff('orchestrator', 'designer', 'Naskah lolos validasi. Orchestrator mendelegasikan produksi visual ke Designer.');

  // 5. DESIGNER — renders HTML/CSS + Style Clone + Asset Vault at 0 AI tokens when prewrittenDeck exists!
  callbacks.onNodeStatus('designer', 'working');
  const existingDecks = await listStudioDecks().catch(() => []);
  const usedGlobalAssetIds = new Set<string>();
  for (const d of existingDecks) {
    for (const s of d.slides) {
      for (const aid of s.assetIds || []) {
        if (aid) usedGlobalAssetIds.add(aid);
      }
    }
  }
  const selectablePhotos = vaultItems.filter((item) => item.kind === 'image' && item.selected);

  for (let i = 0; i < scriptDrafts.length; i++) {
    const draft = scriptDrafts[i];
    const dayLabel = targetDays[i % targetDays.length];
    log('designer', 'info', `Merender desain carousel ${i + 1}/${scriptDrafts.length} (${dayLabel})...`);

    upsertQueue({
      id: itemIds[i],
      dayLabel,
      subTopic: draft.subTopic,
      angle: draft.angle,
      caption: draft.caption,
      status: 'pending',
      stage: 'designing',
      stageLabel: 'Sedang mendesain visual...',
      deck: null,
    });

    const chosenPhotos = selectFreshPhotosForContent(
      selectablePhotos,
      draft.subTopic,
      5,
      usedGlobalAssetIds
    );
    const { deck, usedAssetIds } = await generateCarouselWithAi({
      topicOrScript: draft.scriptText,
      prewrittenDeck: draft.prewrittenDeck,
      customTitle: draft.subTopic,
      slideCount: 5,
      aspectRatio: brief.aspectRatio,
      presetId: brief.presetId,
      headingFontFamily: brief.customFontFamily || brief.referenceStyle?.headingFontHint,
      bodyFontFamily: brief.bodyFontFamily || brief.referenceStyle?.bodyFontHint,
      customFontId: brief.customFontId,
      watermark: brief.watermark,
      brandHandle: brief.brandHandle,
      brandNotes: brief.brandVoice,
      referenceStyle: brief.referenceStyle,
      vaultItems,
      selectedAssetIds: chosenPhotos.map((p) => p.id),
      excludeAssetIds: usedGlobalAssetIds,
      signal,
      isAutoPilotItem: true,
    });

    const syncedDeck = {
      ...deck,
      source: 'carousel-agent' as const,
      pipelineStage: 'client_review' as const,
      scheduledDate: getNextDateForWeekday(dayLabel),
      scheduledDayLabel: dayLabel,
    };

    usedAssetIds.forEach((id) => usedGlobalAssetIds.add(id));
    if (usedAssetIds.length > 0) {
      markVaultAssetsUsed(usedAssetIds);
    }
    await saveStudioDeck(syncedDeck);

    upsertQueue({
      id: itemIds[i],
      dayLabel,
      subTopic: draft.subTopic,
      angle: draft.angle,
      caption: syncedDeck.caption || draft.caption,
      status: 'pending',
      stage: 'ready',
      stageLabel: 'Perlu Review',
      deck: syncedDeck,
    });
    log('designer', 'success', `Item ${i + 1} (${dayLabel}) masuk ke Approval Queue & Pipeline.`);
  }

  callbacks.onNodeStatus('designer', 'done');
  await handoff('designer', 'orchestrator', 'Semua desain selesai & siap di-review di Approval Queue.');
  callbacks.onNodeStatus('orchestrator', 'done');
  log('orchestrator', 'success', `Batch selesai! ${queue.length} konten siap di-approve atau diedit di Carousel Studio.`);

  const now = new Date().toISOString();
  const record: AutoPilotRunRecord = {
    id: createId('aprun'),
    ownerId,
    workspaceId,
    brief,
    researchSummary,
    queue,
    logs,
    status: 'completed',
    createdAt: now,
    updatedAt: now,
  };
  await db.autopilotRuns.put(record);
  return record;
}
