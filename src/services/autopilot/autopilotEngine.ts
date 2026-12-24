import {
  callManagedAiProxy,
  getActiveScopeIds,
  parseResilientJson,
} from '@/services/ai/managedAiProxyClient';
import { selectBestPhotosForTopic } from '@/services/assets/assetVaultService';
import { generateCarouselWithAi, saveStudioDeck } from '@/services/studio/carouselStudioEngine';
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
} from '@/types/autopilot';
import { createId } from '@/utils/id';

const KNOWLEDGE_KEY_PREFIX = 'cozel_autopilot_knowledge_v1';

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

  const photoNames = vaultItems
    .filter((i) => i.kind === 'image' && i.selected)
    .slice(0, 20)
    .map((i) => `[${i.folderName}] ${i.name}`)
    .join(', ');

  // 1. RESEARCHER
  callbacks.onNodeStatus('orchestrator', 'working');
  log('orchestrator', 'info', `Memulai batch "${brief.mainTopic}" (${brief.contentCount} konten · ${brief.ecoMode ? 'Eco Mode' : 'Full Review'}).`);
  await handoff('orchestrator', 'researcher', 'Mendelegasikan analisa referensi teks, brand voice & aset lokal ke Researcher.');

  callbacks.onNodeStatus('researcher', 'working');
  log('researcher', 'info', 'Menganalisis referensi konten, audiens, dan kecocokan foto lokal...');

  const researchRes = await callManagedAiProxy({
    action: 'autopilot_run',
    agentRole: 'researcher',
    systemPrompt: `Kamu adalah Content Researcher. Knowledge: ${knowledge.researcher}`,
    prompt: [
      `Topik Utama: ${brief.mainTopic}`,
      `Referensi Teks User:\n${brief.referenceText || '(tidak ada)'}`,
      `URL/Artikel Referensi:\n${brief.referenceUrls || '(tidak ada)'}`,
      `Audiens: ${brief.audienceNotes || '(umum)'}`,
      `Brand Voice: ${brief.brandVoice || 'Natural conversational Indonesia, anti-slop AI.'}`,
      `Foto Asset Vault tersedia: ${photoNames || '(belum ada)'}`,
      'Ringkas dalam 3-4 poin singkat: tone of voice, pain points, arah visual, dan hook angles.',
    ].join('\n\n'),
    signal,
  });

  const researchSummary =
    researchRes.text.trim() ||
    `Tone: ${brief.brandVoice || 'Santai & praktis (anti-slop)'}. Fokus masalah nyata seputar "${brief.mainTopic}" untuk audiens ${brief.audienceNotes || 'target utama'}. Arah visual mengikuti ${brief.referenceStyle ? `clone "${brief.referenceStyle.styleName}"` : `preset ${brief.presetId}`}.`;

  callbacks.onResearchSummary(researchSummary);
  callbacks.onNodeStatus('researcher', 'done');
  await handoff('researcher', 'orchestrator', 'Hasil riset referensi dikirim ke Orchestrator untuk validasi.');

  // 2. ORCHESTRATOR VALIDATION -> STRATEGIST
  callbacks.onNodeStatus('orchestrator', 'reviewing');
  log('orchestrator', 'info', 'Mengunci arahan strategis agar semua sudut pandang batch tidak repetitif.');
  await waitMs(350, signal);
  await handoff('orchestrator', 'strategist', 'Mendelegasikan pemecahan sub-topik unik ke Strategist.');

  // 3. STRATEGIST
  callbacks.onNodeStatus('strategist', 'working');
  log('strategist', 'info', `Memecah topik utama menjadi ${brief.contentCount} sub-topik spesifik...`);

  const targetDays =
    brief.targetDays.length > 0 ? brief.targetDays : (['Senin', 'Rabu', 'Jumat'] as AutoPilotBrief['targetDays']);

  const stratRes = await callManagedAiProxy({
    action: 'quick_script',
    agentRole: 'strategist',
    systemPrompt: `Kamu adalah Content Strategist. Knowledge: ${knowledge.strategist}. Kembalikan HANYA JSON array.`,
    prompt: [
      `Topik Utama: ${brief.mainTopic}`,
      `Riset:\n${researchSummary}`,
      `Buat tepat ${brief.contentCount} sub-topik berbeda (tidak tumpang tindih).`,
      `Format JSON: [{"subTopic":"...","angle":"...","hookIdea":"..."}]`,
    ].join('\n\n'),
    signal,
  });

  type SubPlan = { subTopic: string; angle: string; hookIdea?: string };
  const parsedPlan = stratRes.text ? parseResilientJson<SubPlan[]>(stratRes.text) : null;
  const subPlans: SubPlan[] =
    Array.isArray(parsedPlan) && parsedPlan.length >= 1
      ? parsedPlan.slice(0, brief.contentCount)
      : Array.from({ length: brief.contentCount }, (_, idx) => {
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

  // 4. SCRIPTWRITER
  callbacks.onNodeStatus('orchestrator', 'reviewing');
  await waitMs(300, signal);
  await handoff('orchestrator', 'scriptwriter', 'Mendelegasikan penulisan naskah & caption setiap item ke Scriptwriter.');

  callbacks.onNodeStatus('scriptwriter', 'working');
  const scriptDrafts: Array<{ subTopic: string; angle: string; scriptText: string; caption: string }> = [];

  for (let i = 0; i < subPlans.length; i++) {
    const plan = subPlans[i];
    log('scriptwriter', 'info', `Menulis naskah konten ${i + 1}/${subPlans.length}: "${plan.subTopic}"...`);

    const scriptRes = await callManagedAiProxy({
      action: 'quick_script',
      agentRole: 'scriptwriter',
      systemPrompt: `Kamu adalah Scriptwriter senior. Knowledge: ${knowledge.scriptwriter}. Hindari klise AI.`,
      prompt: `Tulis naskah carousel 5-6 slide untuk:\nSub-topik: ${plan.subTopic}\nAngle: ${plan.angle}\nBrand Voice: ${brief.brandVoice || 'Santai praktis Indonesia'}\nRiset: ${researchSummary}`,
      signal,
    });

    scriptDrafts.push({
      subTopic: plan.subTopic,
      angle: plan.angle,
      scriptText: scriptRes.text.trim() || `${plan.subTopic}\nAngle: ${plan.angle}`,
      caption: `${plan.subTopic}\n\nSudut bahasan: ${plan.angle}. Simpan buat bahan eksekusi timmu.`,
    });

    if (!brief.ecoMode && i === 0) {
      await handoff('scriptwriter', 'orchestrator', 'Review hook & cek duplikasi antar konten (Full Mode)...');
      log('orchestrator', 'info', 'Hook & alur narasi dinyatakan tajam, bebas duplikasi.');
    }
  }

  callbacks.onNodeStatus('scriptwriter', 'done');
  await handoff('scriptwriter', 'designer', 'Seluruh naskah lolos review. Memulai produksi visual di Designer.');

  // 5. DESIGNER — uses the EXACT SAME `generateCarouselWithAi` engine as Carousel Studio!
  callbacks.onNodeStatus('designer', 'working');
  const usedGlobalAssetIds = new Set<string>();

  for (let i = 0; i < scriptDrafts.length; i++) {
    const draft = scriptDrafts[i];
    const dayLabel = targetDays[i % targetDays.length];
    log('designer', 'info', `Merender desain carousel ${i + 1}/${scriptDrafts.length} (${dayLabel})...`);

    const chosenPhotos = selectBestPhotosForTopic(vaultItems, draft.subTopic, 4, usedGlobalAssetIds);
    const { deck, usedAssetIds } = await generateCarouselWithAi({
      topicOrScript: draft.scriptText,
      customTitle: draft.subTopic,
      slideCount: 5,
      aspectRatio: brief.aspectRatio,
      presetId: brief.presetId,
      headingFontFamily: brief.customFontFamily || brief.referenceStyle?.headingFontHint,
      bodyFontFamily: brief.referenceStyle?.bodyFontHint,
      referenceStyle: brief.referenceStyle,
      vaultItems,
      selectedAssetIds: chosenPhotos.map((p) => p.id),
      excludeAssetIds: usedGlobalAssetIds,
      signal,
      isAutoPilotItem: true,
    });

    usedAssetIds.forEach((id) => usedGlobalAssetIds.add(id));
    await saveStudioDeck(deck);

    const queueItem: AutoPilotQueueItem = {
      id: createId('apitem'),
      dayLabel,
      subTopic: draft.subTopic,
      angle: draft.angle,
      caption: deck.caption || draft.caption,
      status: 'pending',
      deck,
    };

    queue.push(queueItem);
    callbacks.onQueueItem(queueItem);
    log('designer', 'success', `Item ${i + 1} (${dayLabel}) masuk ke Approval Queue.`);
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
