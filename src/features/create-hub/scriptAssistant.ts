import { callManagedAiProxy, parseResilientJson } from '@/services/ai/managedAiProxyClient';
import {
  runLocalConversationalTurn,
  type AgentRolePreset,
  type LocalDraftState,
} from '@/services/ai/agentSkills';
import type { StoredChatMessage } from '@/services/storage/db';
import type { ScriptContent } from '@/services/studio/createScripts';
import type { CanonicalCarouselPayload } from '@/types/ai';

export function scriptFromPayload(payload: CanonicalCarouselPayload): ScriptContent {
  return {
    title: payload.project.title,
    slides: payload.slides.map((s) => ({
      headline: s.headline,
      body: [s.body, s.supportingText].filter(Boolean).join('\n\n'),
    })),
  };
}

export async function writeAssistantReply(options: {
  turns: StoredChatMessage[];
  draft: LocalDraftState;
  writeScript: boolean;
  role: AgentRolePreset;
  writingStyle: string;
  currentScript?: ScriptContent;
}): Promise<{ reply: string; script?: ScriptContent; draft: LocalDraftState }> {
  const { turns, draft, writeScript, writingStyle, currentScript } = options;
  const latest = turns[turns.length - 1].text || '';
  const res = await callManagedAiProxy({
    action: 'quick_script',
    agentRole: writeScript ? 'scriptwriter' : 'strategist',
    systemPrompt: [
      'Kamu Cozel Assistant. Diskusikan ide konten dan tulis naskah dalam bahasa Indonesia sesuai arahan pengguna.',
      'Jangan sebut model, penyedia layanan, atau hitungan kredit internal.',
      'Saat berdiskusi, balas dengan JSON {"reply":"jawaban atau beberapa ide konkret"}.',
      'Saat diminta menulis atau merevisi naskah, kirim JSON {"reply":"ringkasan singkat","script":{"title":"judul dokumen","slides":[{"headline":"judul bagian","body":"isi bagian"}]}}.',
      'Setiap bagian adalah satu slide. Pertahankan urutan dan panjang yang diminta. Kembalikan JSON saja.',
      options.role.systemDirective,
      writingStyle,
    ].join('\n'),
    prompt: JSON.stringify({
      percakapan: turns.slice(-10).map(({ role, text }) => ({ role, text })),
      naskahTerbuka: currentScript && { title: currentScript.title, slides: currentScript.slides },
      tugas: writeScript ? 'Tulis naskah lengkap sekarang.' : 'Ikuti maksud pengguna.',
    }),
  });
  if (res.usedLocalFallback) {
    const context = draft.topic || turns.find((m) => m.role === 'user')?.text || latest;
    const local = await runLocalConversationalTurn({
      userMessage: writeScript ? latest + '\nLangsung buatkan sekarang' : latest,
      draft: { ...draft, topic: draft.topic || (writeScript ? context : undefined) },
      customWritingStyle: writingStyle,
      roleId: options.role.id,
    });
    const script = local.carouselPayload ? scriptFromPayload(local.carouselPayload) : undefined;
    const questions = local.clarifyQuestions?.map((q) => q.question).join('\n');
    return {
      reply: script
        ? 'Draf awal disusun dengan templat lokal. Kamu bisa menyunting tiap bagian.'
        : [local.replyText, questions].filter(Boolean).join('\n\n'),
      script,
      draft: local.nextDraft,
    };
  }
  const parsed = parseResilientJson<{ reply?: string; script?: ScriptContent }>(res.text);
  const script = parsed?.script;
  if (
    script &&
    (typeof script.title !== 'string' ||
      !script.title.trim() ||
      !Array.isArray(script.slides) ||
      !script.slides.length ||
      !script.slides.every(
        (s) =>
          s && typeof s.headline === 'string' && s.headline.trim() && typeof s.body === 'string'
      ))
  ) {
    throw new Error('Format naskah belum lengkap.');
  }
  const reply = typeof parsed?.reply === 'string' ? parsed.reply.trim() : '';
  if (!script && (writeScript || !reply)) throw new Error('Jawaban belum lengkap.');
  return { reply: reply || 'Naskah siap disunting.', script, draft };
}
