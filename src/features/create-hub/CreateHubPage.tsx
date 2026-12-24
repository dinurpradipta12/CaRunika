import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowUp,
  Briefcase,
  Check,
  ChevronDown,
  FileText,
  GitBranch,
  History,
  Menu,
  Paperclip,
  Plus,
  RotateCcw,
  Sparkles,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { BrandLogo } from '@/components/common/BrandLogo';
import { Button } from '@/components/common/Button';
import { useMonetizationStore } from '@/stores/useMonetizationStore';
import { importCsvText } from '@/services/import/csvImporter';
import { importTxtScript } from '@/services/import/txtImporter';
import {
  deleteChatSession,
  loadActiveChatSessions,
  saveChatSession,
} from '@/services/chat/chatSessionService';
import { db, type ChatSessionRecord, type StoredChatMessage } from '@/services/storage/db';
import { FormattedChatText } from '@/components/chat/ChatMessageContent';
import { getTimeGreeting } from '@/utils/time';
import { cn } from '@/utils/cn';
import { buildInteractivePromptText } from '@/services/ai/prompts/promptBuilder';
import { SAMPLE_CSV_TEMPLATE, SAMPLE_TXT_TEMPLATE } from '@/services/import/templateDownloads';
import { looksLikeCsvHeaderLine } from '@/services/import/formatDetector';
import {
  BUILTIN_AGENT_ROLES,
  loadSelectedAgentRole,
  saveSelectedAgentRole,
  loadAgentSkillsState,
  type LocalDraftState,
} from '@/services/ai/agentSkills';
import {
  callManagedAiProxy,
  ManagedAiQuotaExceededError,
} from '@/services/ai/managedAiProxyClient';
import { resolveEffectiveWritingStyle } from '@/services/brands/brandVoiceService';
import {
  getSavedIdeationById,
  saveIdeationBoard,
} from '@/services/ideation/ideationLibraryService';
import {
  buildIdeationSystemPrompt,
  extractIdeationTreeFromReply,
  runLocalIdeationTurn,
} from '@/services/ai/ideationEngine';
import { getPlannedContentItemById } from '@/services/pipeline/contentPlanService';
import {
  useCreateScriptLibrary,
  type CreateScript,
  type ScriptContent,
} from '@/services/studio/createScripts';
import { useBrandsStore } from '@/stores/useBrandsStore';
import { isGuestRestricted, useAuthStore } from '@/stores/useAuthStore';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { createId } from '@/utils/id';
import type { ContentIdeationTree, IdeationSpecificIdea } from '@/types/ideation';
import { ContentIdeationBoard } from '@/features/ideation/ContentIdeationBoard';
import { ScriptDocument } from './ScriptDocument';
import { writeAssistantReply, scriptFromPayload } from './scriptAssistant';

function toggleIdeaStatusRecursive(
  ideas: IdeationSpecificIdea[],
  ideaId: string
): IdeationSpecificIdea[] {
  return ideas.map((idea) => {
    const nextStatus: IdeationSpecificIdea['status'] =
      idea.id === ideaId ? (idea.status === 'scripted' ? 'ready' : 'scripted') : idea.status;
    return {
      ...idea,
      status: nextStatus,
      subIdeas: idea.subIdeas ? toggleIdeaStatusRecursive(idea.subIdeas, ideaId) : idea.subIdeas,
    };
  });
}

function toggleIdeaStatusInTree(tree: ContentIdeationTree, ideaId: string): ContentIdeationTree {
  return {
    ...tree,
    values: tree.values.map((val) => ({
      ...val,
      pillars: val.pillars.map((pil) => ({
        ...pil,
        generics: pil.generics.map((gen) => ({
          ...gen,
          specificIdeas: toggleIdeaStatusRecursive(gen.specificIdeas, ideaId),
        })),
      })),
    })),
  };
}

export default function CreateHubPage() {
  const library = useCreateScriptLibrary();
  return <WritingWorkspace key={library.scope} {...library} />;
}

function WritingWorkspace({
  scope,
  scripts,
  error,
}: {
  scope: string;
  scripts: CreateScript[];
  error?: boolean;
}) {
  const guest = useAuthStore(isGuestRestricted);
  const openLogin = useAuthStore((s) => s.openAuthModal);
  const brand = useBrandsStore((s) => s.brands.find((b) => b.id === s.activeBrandId));
  const brandId = useBrandsStore((s) => s.activeBrandId);
  const displayName = useSettingsStore((s) => s.settings.displayName);
  const [params] = useSearchParams();
  const [sessionId, setSessionId] = useState(() => createId('chat'));
  const [messages, setMessages] = useState<StoredChatMessage[]>([]);
  const [history, setHistory] = useState<ChatSessionRecord[]>([]);
  const [draft, setDraft] = useState<LocalDraftState>({});
  const [scriptId, setScriptId] = useState('');
  const [tree, setTree] = useState<ContentIdeationTree | null>(null);
  const [ideationBoardId, setIdeationBoardId] = useState<string | null>(null);
  const [showIdeationPanel, setShowIdeationPanel] = useState(false);
  const [savingBoard, setSavingBoard] = useState(false);
  const [isBoardSaved, setIsBoardSaved] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<'chat' | 'script' | 'board'>(
    params.get('mode') === 'ideation' ? 'board' : 'chat'
  );
  const [notice, setNotice] = useState('');
  const [menu, setMenu] = useState<'history' | 'attach' | 'role' | 'mode' | null>(null);
  const [roleId, setRoleId] = useState(loadSelectedAgentRole);
  const role = BUILTIN_AGENT_ROLES.find((r) => r.id === roleId) || BUILTIN_AGENT_ROLES[0];
  const skillCount = loadAgentSkillsState().skills.filter((s) => s.enabled).length;
  const selected = scripts.find((s) => s.id === scriptId);
  const importInput = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  const sending = useRef(false);
  const bottom = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (guest) return;
    let active = true;
    void loadActiveChatSessions(brandId)
      .then((rows) => {
        if (active) setHistory(rows);
      })
      .catch(() => {
        if (active) setNotice('Riwayat percakapan belum bisa dimuat.');
      });
    const boardId = params.get('ideationId');
    if (boardId)
      void getSavedIdeationById(boardId)
        .then(async (row) => {
          if (!active || !row) return;
          setTree(row.tree);
          setIdeationBoardId(row.id);
          setIsBoardSaved(true);
          setShowIdeationPanel(true);
          setScriptId('');
          if (row.chatSessionId) setSessionId(row.chatSessionId);
          if (Array.isArray(row.chatMessages) && row.chatMessages.length > 0) {
            setMessages(row.chatMessages);
          } else if (row.chatSessionId) {
            const session = await db.chatSessions.get(row.chatSessionId).catch(() => undefined);
            if (active && session?.messages?.length) setMessages(session.messages);
          }
        })
        .catch(() => {
          if (active) setNotice('Peta ide belum bisa dimuat.');
        });
    const plan = getPlannedContentItemById(params.get('planId') || '');
    if (plan && (plan.brandId ?? null) === brandId) {
      setInput([plan.title, plan.notes].filter(Boolean).join('\n'));
      setMode('script');
    }
    const pending = sessionStorage.getItem('cozel_pending_audit_prompt_v1');
    if (pending) {
      sessionStorage.removeItem('cozel_pending_audit_prompt_v1');
      try {
        const handoff = JSON.parse(pending);
        if (handoff.forceIdeation) setMode('board');
        if (typeof handoff.prompt === 'string') setInput(handoff.prompt);
      } catch {
        /* Abaikan draf lama yang rusak. */
      }
    }
    return () => {
      active = false;
    };
  }, [guest, brandId, params]);
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'nearest' });
  }, [messages, busy]);

  useEffect(() => {
    if (!menu) return;
    const closeOnOutside = (event: PointerEvent) => {
      if (!(event.target instanceof Element && event.target.closest('[data-assistant-menu]')))
        setMenu(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenu(null);
    };
    document.addEventListener('pointerdown', closeOnOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [menu]);

  function restore(row?: ChatSessionRecord) {
    setMenu(null);
    setSessionId(row?.id || createId('chat'));
    setMessages(row?.messages || []);
    setDraft(row?.localDraft || {});
    setTree(row?.ideationTree || null);
    setIdeationBoardId(null);
    setIsBoardSaved(false);
    setShowIdeationPanel(Boolean(row?.ideationTree));
    setScriptId('');
    setInput('');
    setNotice('');
    setMode('chat');
  }

  async function handleSaveCurrentBoard() {
    if (!tree || savingBoard) return;
    setSavingBoard(true);
    try {
      const saved = await saveIdeationBoard({
        id: ideationBoardId || undefined,
        tree,
        brandId,
        chatSessionId: sessionId,
        chatMessages: messages,
      });
      if (alive.current) {
        setIdeationBoardId(saved.id);
        setIsBoardSaved(true);
      }
    } catch {
      if (alive.current) setNotice('Peta ide belum tersimpan.');
    } finally {
      if (alive.current) setSavingBoard(false);
    }
  }

  async function handleToggleIdeaStatus(ideaId: string) {
    if (!tree) return;
    const updatedTree = toggleIdeaStatusInTree(tree, ideaId);
    setTree(updatedTree);
    if (ideationBoardId) {
      try {
        await saveIdeationBoard({
          id: ideationBoardId,
          tree: updatedTree,
          brandId,
          chatSessionId: sessionId,
          chatMessages: messages,
        });
      } catch {
        // non-fatal
      }
    }
  }
  async function saveScript(content: ScriptContent) {
    const record = {
      ...content,
      id: createId('naskah'),
      scope,
      updatedAt: new Date().toISOString(),
    };
    await db.createScripts.add(record);
    if (alive.current) setScriptId(record.id);
    return record.id;
  }

  async function importScript(file: File) {
    if (guest) {
      openLogin('Masuk untuk mengimpor naskah.');
      return;
    }
    try {
      const raw = await file.text();
      const parsed = file.name.toLowerCase().endsWith('.csv')
        ? importCsvText(raw).projects
        : [importTxtScript(raw).data];
      if (!parsed.length || parsed.some((p) => !p?.slides.length)) {
        setNotice('Naskah belum terbaca. Periksa judul dan isi tiap bagian.');
        return;
      }
      const records = parsed.flatMap((p) =>
        p
          ? [
              {
                ...scriptFromPayload(p),
                id: createId('naskah'),
                scope,
                updatedAt: new Date().toISOString(),
              },
            ]
          : []
      );
      await db.createScripts.bulkAdd(records);
      if (alive.current) {
        setInput('');
        setScriptId(records[0].id);
        setNotice('');
      }
    } catch {
      if (alive.current) setNotice('Naskah belum berhasil diimpor.');
    }
  }

  async function send(e?: FormEvent, initialText = input) {
    e?.preventDefault();
    const text = initialText.trim();
    if (!text || sending.current) return;
    if (guest) {
      openLogin('Masuk untuk berdiskusi dan menyimpan naskahmu.');
      return;
    }
    sending.current = true;
    setBusy(true);
    setNotice('');
    const turns: StoredChatMessage[] = [...messages, { id: createId('pesan'), role: 'user', text }];

    let nextDraft = draft;
    let nextTree = tree;
    let nextBoardSaved = false;
    let reply: string;
    let newScriptId: string | undefined;
    try {
      const csv = text.split(/\r?\n/).some(looksLikeCsvHeaderLine);
      if (csv || /^(PROJECT\s*:|SLIDE\s+\d+\b|---\s*\[layout:)/im.test(text)) {
        await importScript(new File([text], csv ? 'naskah.csv' : 'naskah.txt'));
        return;
      }
      const quota = await useMonetizationStore.getState().consumeAssistantMessageQuota();
      if (!quota.allowed || !alive.current) return;
      setMessages(turns);
      setInput('');
      if (text === '/prompt') {
        reply = buildInteractivePromptText('csv', 'id');
      } else if (text === '/brief') {
        setMode('chat');
        reply =
          'Topik apa yang ingin kamu bahas, untuk siapa, dan apa yang ingin mereka pahami sesudah membacanya?';
      } else if (text === '/ideation') {
        setMode('board');
        reply =
          'Ceritakan bidang, audiens, dan tujuan kontenmu. Kita bisa mulai menyusun peta ide dari sana.';
      } else if (mode === 'board' || /^\/ideation\b/i.test(text)) {
        const skills = loadAgentSkillsState();
        const response = await callManagedAiProxy({
          action: 'quick_script',
          agentRole: 'strategist',
          systemPrompt: buildIdeationSystemPrompt({
            skills: skills.skills,
            activeBrand: brand,
            creatorName: displayName,
            roleId,
            customWritingStyle: resolveEffectiveWritingStyle(brand, skills.customWritingStyle),
          }),
          prompt: JSON.stringify(turns.slice(-10).map(({ role, text }) => ({ role, text }))),
        });
        if (!alive.current) return;
        const extracted = extractIdeationTreeFromReply(response.text);
        const result = response.usedLocalFallback
          ? runLocalIdeationTurn({
              userMessage: text.replace(/^\/ideation\s*/i, ''),
              existingTree: tree,
            })
          : { ...extracted, replyText: extracted.cleanReplyText };
        nextTree = result.ideationTree || tree;
        reply = result.ideationTree
          ? 'Peta ide sudah tersimpan. Pilih salah satu ide untuk mulai menulis naskah.'
          : [result.replyText, ...(result.clarifyQuestions?.map((q) => q.question) || [])].join(
              '\n\n'
            );
        if (result.ideationTree) {
          nextBoardSaved = true;
          if (!alive.current) return;
          setMode('chat');
          setShowIdeationPanel(true);
        }
        setTree(nextTree);
      } else {
        const writeScript =
          mode === 'script' ||
          /\b(?:buat(?:kan)?|tulis(?:kan)?|susun(?:kan)?|bikin(?:kan)?|revisi)\s+(?:naskah|skrip|script)\b/i.test(
            text
          );
        const answer = await writeAssistantReply({
          turns,
          draft,
          writeScript,
          role,
          currentScript: selected,
          writingStyle: resolveEffectiveWritingStyle(
            brand || null,
            loadAgentSkillsState().customWritingStyle
          ),
        });
        if (!alive.current) return;
        reply = answer.reply;
        nextDraft = answer.draft;
        if (answer.script) newScriptId = await saveScript(answer.script);
      }
      if (!alive.current) return;
      const completed: StoredChatMessage[] = [
        ...turns,
        {
          id: createId('pesan'),
          role: 'assistant',
          kind: 'chat',
          text: reply,
          scriptId: newScriptId,
        },
      ];
      setMessages(completed);
      setDraft(nextDraft);
      if (nextBoardSaved && nextTree) {
        try {
          const savedBoard = await saveIdeationBoard({
            id: ideationBoardId || undefined,
            tree: nextTree,
            brandId,
            chatSessionId: sessionId,
            chatMessages: completed,
          });
          if (alive.current) {
            setIdeationBoardId(savedBoard.id);
            setIsBoardSaved(true);
            setShowIdeationPanel(true);
          }
        } catch {
          if (alive.current) setNotice('Peta ide belum tersimpan.');
        }
      } else if (ideationBoardId && nextTree) {
        void saveIdeationBoard({
          id: ideationBoardId,
          tree: nextTree,
          brandId,
          chatSessionId: sessionId,
          chatMessages: completed,
        }).catch(() => {
          // non-fatal background sync
        });
      }
      try {
        const saved = await saveChatSession({
          id: sessionId,
          brandId,
          title: '',
          messages: completed,
          localDraft: nextDraft,
          previewData: null,
          ideationTree: nextTree,
          selectedTemplateId: '',
          aspectRatio: '4:5',
          createdAt: history.find((h) => h.id === sessionId)?.createdAt || new Date().toISOString(),
        });
        if (alive.current) setHistory((rows) => [saved, ...rows.filter((r) => r.id !== saved.id)]);
      } catch {
        if (alive.current) setNotice('Riwayat percakapan belum tersimpan.');
      }
    } catch (err) {
      if (alive.current) {
        setMessages(messages);
        setInput(text);
        setNotice(
          err instanceof ManagedAiQuotaExceededError
            ? 'Batas penggunaan sementara tercapai. Coba lagi setelah kuota diperbarui.'
            : 'Pesan belum selesai diproses. Coba kirim kembali.'
        );
      }
    } finally {
      sending.current = false;
      if (alive.current) setBusy(false);
    }
  }

  function loadSample(value: string) {
    setInput(value);
    composer.current?.focus();
  }
  const pill =
    'inline-flex h-7 sm:h-8 items-center gap-1 sm:gap-1.5 rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2 sm:px-3 text-[11px] sm:text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] cs-focus cursor-pointer';
  const quick =
    'inline-flex items-center gap-1.5 rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] px-3 py-1 text-[11px] font-medium text-[var(--text-primary)] shadow-2xs hover:bg-[var(--surface-secondary)] cs-focus cursor-pointer';
  const popover =
    'cs-popover-up absolute bottom-full left-0 z-40 mb-2 max-h-60 w-64 max-w-[85vw] overflow-y-auto rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-1.5 text-xs shadow-xl';
  const item =
    'block w-full rounded-xl px-3 py-2 text-left hover:bg-[var(--surface-secondary)] cs-focus cursor-pointer';
  const selectStyle =
    'rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-2';
  const modes = { chat: 'Asisten Cozel', board: 'Peta ide', script: 'Tulis naskah' } as const;
  const hasRightPanel = Boolean(selected || (tree && showIdeationPanel));
  return (
    <div className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden p-0 sm:px-2 sm:py-2">
      <div className="cs-assistant-shell relative flex min-h-0 flex-1 flex-col overflow-hidden border-[var(--border-color)] sm:rounded-[26px] sm:border sm:p-1.5 sm:shadow-xs lg:flex-row">
        <section
          aria-label="Cozel Assistant"
          className={cn(
            'cs-assistant-stage min-h-0 min-w-0 flex-1 flex-col justify-between overflow-hidden sm:rounded-2xl sm:border sm:border-[var(--border-color)] sm:shadow-xs',
            hasRightPanel ? 'hidden lg:flex' : 'flex'
          )}
        >
          <header className="flex shrink-0 items-center justify-between gap-2.5 border-b border-[var(--border-color)]/70 bg-[var(--surface-primary)]/80 px-3 py-2 sm:px-4">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              {!guest && (
                <button
                  type="button"
                  aria-label="Buka navigasi"
                  onClick={() => window.dispatchEvent(new Event('cozel:open-mobile-left-sidebar'))}
                  className={pill + ' lg:hidden'}
                >
                  <Menu size={15} />
                </button>
              )}
              <span
                className={cn(
                  'flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--border-color)]/80 bg-[var(--surface-primary)] p-1.5 shadow-2xs',
                  busy && 'cs-thinking-avatar'
                )}
              >
                <BrandLogo className="h-full w-full" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  Cozel Assistant{' '}
                  {brand && (
                    <a href="/brands" className={quick}>
                      {brand.name}
                    </a>
                  )}
                </div>
                <p className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--editorial-highlight)]" />
                  <span className="truncate">
                    Asisten Cozel • {role.name} • {skillCount} keahlian
                  </span>
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {/* Sample Script Segmented Pill (hidden on small mobile screens to keep chat header clean) */}
              <div
                role="group"
                aria-label="Muat contoh script"
                className="hidden sm:inline-flex h-7 items-center rounded-full border border-[var(--border-color)]/80 bg-[var(--surface-secondary)]/80 p-0.5 text-[11px] font-medium"
              >
                <button
                  type="button"
                  aria-label="Contoh CSV"
                  title="Muat contoh script CSV"
                  onClick={() => loadSample(SAMPLE_CSV_TEMPLATE)}
                  className="rounded-full px-2 py-0.5 text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-primary)] hover:text-[var(--text-primary)] cs-focus cursor-pointer"
                >
                  CSV
                </button>
                <button
                  type="button"
                  aria-label="Contoh TXT"
                  title="Muat contoh script TXT"
                  onClick={() => loadSample(SAMPLE_TXT_TEMPLATE)}
                  className="rounded-full px-2 py-0.5 text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-primary)] hover:text-[var(--text-primary)] cs-focus cursor-pointer"
                >
                  TXT
                </button>
              </div>

              <div className="relative" data-assistant-menu>
                <button
                  className={quick}
                  aria-label="Riwayat percakapan"
                  aria-expanded={menu === 'history'}
                  onClick={() => setMenu(menu === 'history' ? null : 'history')}
                >
                  <History size={14} />
                  <span className="hidden sm:inline">Riwayat</span>
                </button>
                {menu === 'history' && (
                  <div className="cs-popover-in absolute right-0 top-full z-40 mt-2 max-h-80 w-72 overflow-y-auto rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-2.5 text-xs shadow-xl">
                    <p className="border-b border-[var(--border-color)] p-2 font-semibold">
                      Riwayat percakapan · 24 jam
                    </p>
                    {!history.length && (
                      <p className="p-2 text-[var(--text-muted)]">
                        Belum ada percakapan tersimpan.
                      </p>
                    )}
                    {history.map((row) => (
                      <div className="flex items-center" key={row.id}>
                        <button disabled={busy} className={item} onClick={() => restore(row)}>
                          {row.title}
                        </button>
                        <button
                          disabled={busy}
                          aria-label={'Hapus percakapan ' + row.title}
                          onClick={async () => {
                            try {
                              await deleteChatSession(row.id);
                              setHistory((h) => h.filter((r) => r.id !== row.id));
                              if (row.id === sessionId) restore();
                            } catch {
                              setNotice('Percakapan belum terhapus.');
                            }
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                    {scripts.length > 0 && (
                      <>
                        <p className="border-t border-[var(--border-color)] p-2 font-semibold">
                          Naskah tersimpan
                        </p>
                        {scripts.map((script) => (
                          <button
                            className={item}
                            key={script.id}
                            onClick={() => {
                              setScriptId(script.id);
                              setMenu(null);
                            }}
                          >
                            {script.title || 'Tanpa judul'}
                          </button>
                        ))}
                      </>
                    )}
                  </div>
                )}
              </div>
              <button
                type="button"
                aria-label="Percakapan baru"
                disabled={busy}
                onClick={() => restore()}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-color)]/80 bg-[var(--surface-primary)] text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] cs-focus cursor-pointer"
              >
                <RotateCcw size={14} />
              </button>
            </div>
          </header>
          <div className="cs-scroller min-h-0 flex-1 overflow-y-auto px-3.5 py-4 sm:px-5">
            {!messages.length && !tree ? (
              <div className="mx-auto flex h-full max-w-lg flex-col items-center justify-center py-4 text-center">
                <BrandLogo className="mb-3 h-11 w-11 shrink-0" />
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--editorial-highlight)]">
                  Cozel Agent Assistant
                </p>
                {/* Clean modern sans-serif greeting (non-serif per user preference) */}
                <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
                  {getTimeGreeting()}, {guest ? 'Kreator' : displayName || 'Kreator'}!
                </h1>
                <p className="cs-editorial-lead mt-2 text-sm text-[var(--text-secondary)]">
                  Punya ide yang ingin kamu bagikan? Susun brief dan naskah bersama Cozel. Ketik{' '}
                  <code className="rounded bg-[var(--surface-secondary)] px-1.5 py-0.5 text-xs font-semibold text-[var(--text-primary)]">
                    /prompt
                  </code>{' '}
                  atau{' '}
                  <code className="rounded bg-[var(--surface-secondary)] px-1.5 py-0.5 text-xs font-semibold text-[var(--text-primary)]">
                    /brief
                  </code>
                  , atau klik <strong>+</strong> untuk mengunggah CSV.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {messages.map((m) =>
                  m.role === 'user' ? (
                    <div key={m.id} className="cs-msg-in flex justify-end">
                      <div className="max-w-[82%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-[var(--accent-color)] px-3.5 py-2 text-xs font-medium leading-relaxed text-[var(--accent-foreground)] shadow-xs">
                        {m.text}
                      </div>
                    </div>
                  ) : (
                    <div key={m.id} className="cs-msg-in flex items-start gap-2.5">
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] p-1 shadow-2xs">
                        <BrandLogo className="h-full w-full" />
                      </span>
                      <div className="min-w-0 max-w-[90%] space-y-2">
                        <div className="rounded-2xl rounded-tl-sm border border-[var(--border-color)] bg-[var(--surface-primary)] px-3.5 py-2.5 text-xs leading-relaxed shadow-xs">
                          <FormattedChatText text={m.text || ''} />
                        </div>
                        {m.scriptId && scripts.some((s) => s.id === m.scriptId) && (
                          <Button
                            className="mt-2"
                            size="sm"
                            variant="outline"
                            onClick={() => setScriptId(m.scriptId!)}
                          >
                            <FileText size={14} />
                            Buka naskah
                          </Button>
                        )}
                        {m.payload && (
                          <Button
                            className="mt-2"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              void saveScript(scriptFromPayload(m.payload!)).catch(() =>
                                setNotice('Naskah belum tersimpan.')
                              )
                            }
                          >
                            Salin naskah lama ke pustaka
                          </Button>
                        )}
                      </div>
                    </div>
                  )
                )}
              </div>
            )}
            {tree && !showIdeationPanel && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] px-3.5 py-2.5 text-xs shadow-2xs">
                <div className="flex min-w-0 items-center gap-2">
                  <GitBranch size={14} className="shrink-0 text-[var(--editorial-highlight)]" />
                  <span className="truncate font-semibold text-[var(--text-primary)]">
                    Peta Ide: {tree.mainNiche}
                  </span>
                </div>
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => {
                    setScriptId('');
                    setShowIdeationPanel(true);
                  }}
                >
                  Buka Live Preview
                </Button>
              </div>
            )}

            {busy && (
              <p
                role="status"
                className="cs-thinking-pulse p-2 text-xs text-[var(--text-secondary)]"
              >
                Cozel sedang menulis…
              </p>
            )}
            <div ref={bottom} />
          </div>
          <div className="relative space-y-2 px-3 pb-3 pt-1 sm:px-4 sm:pb-3.5">
            {(notice || error) && (
              <p role="alert" className="text-xs text-[var(--text-secondary)]">
                {notice || 'Daftar naskah belum bisa dimuat.'}
              </p>
            )}
            {!messages.length && (
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <button
                  className={quick}
                  disabled={busy}
                  onClick={() => void send(undefined, '/prompt')}
                >
                  <Terminal size={12} className="text-[var(--editorial-highlight)]" />
                  /prompt — Minta Prompt AI
                </button>
                <button
                  className={quick}
                  disabled={busy}
                  onClick={() => void send(undefined, '/brief')}
                >
                  <Sparkles size={12} className="text-[var(--editorial-highlight)]" />
                  /brief — Diskusi Ide
                </button>
                <button
                  className={quick}
                  disabled={busy}
                  onClick={() => void send(undefined, '/ideation')}
                >
                  <GitBranch size={12} className="text-[var(--editorial-highlight)]" />
                  /ideation — Buat Peta Ide
                </button>
                <button
                  className={quick}
                  disabled={busy}
                  onClick={() => loadSample(SAMPLE_CSV_TEMPLATE)}
                >
                  <Paperclip size={12} className="text-[var(--editorial-highlight)]" />
                  Tempel Naskah / CSV
                </button>
              </div>
            )}
            <form
              onSubmit={send}
              className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-1.5 shadow-sm sm:p-2.5"
            >
              <input
                hidden
                ref={importInput}
                type="file"
                accept=".csv,.txt"
                aria-label="Berkas naskah"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void importScript(file);
                  e.target.value = '';
                }}
              />
              <textarea
                ref={composer}
                aria-label="Pesan untuk Cozel"
                rows={1}
                value={input}
                disabled={busy}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                  }
                }}
                placeholder={
                  mode === 'chat'
                    ? 'Tanya Cozel, ketik /prompt, /ideation, atau tempel naskah CSV…'
                    : mode === 'script'
                      ? 'Tulis topik untuk naskahmu…'
                      : 'Ceritakan bidang, audiens, dan tujuan kontenmu…'
                }
                className="cs-chat-textarea cs-scroller block w-full bg-transparent px-1 py-0.5 text-[13px] leading-snug text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none sm:text-sm sm:leading-relaxed"
              />
              <div className="mt-1.5 flex items-center justify-between gap-1.5 pt-0.5 sm:mt-2 sm:gap-2 sm:pt-1">
                <div className="flex min-w-0 flex-wrap items-center gap-1 sm:gap-1.5">
                  <div className="relative" data-assistant-menu>
                    <button
                      type="button"
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] cs-focus cursor-pointer sm:h-8 sm:w-8"
                      aria-label="Tambah lampiran"
                      aria-expanded={menu === 'attach'}
                      onClick={() => setMenu(menu === 'attach' ? null : 'attach')}
                    >
                      <Plus size={18} strokeWidth={2.2} className="h-4 w-4 shrink-0 sm:h-[18px] sm:w-[18px]" />
                    </button>
                    {menu === 'attach' && (
                      <div className={popover}>
                        <button
                          type="button"
                          className={item}
                          onClick={() => {
                            setMenu(null);
                            importInput.current?.click();
                          }}
                        >
                          Unggah naskah CSV / TXT
                        </button>
                        <button
                          type="button"
                          className={item}
                          onClick={() => {
                            setMenu(null);
                            composer.current?.focus();
                          }}
                        >
                          Tempel naskah di kotak pesan
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="relative" data-assistant-menu>
                    <button
                      type="button"
                      className={pill}
                      aria-expanded={menu === 'mode'}
                      onClick={() => setMenu(menu === 'mode' ? null : 'mode')}
                    >
                      {modes[mode]}
                      <ChevronDown size={12} />
                    </button>
                    {menu === 'mode' && (
                      <div className={popover}>
                        {(Object.keys(modes) as (keyof typeof modes)[]).map((key) => (
                          <button
                            type="button"
                            className={item}
                            key={key}
                            onClick={() => {
                              setMode(key);
                              setMenu(null);
                              composer.current?.focus();
                            }}
                          >
                            {modes[key]}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="relative" data-assistant-menu>
                    <button
                      type="button"
                      className={pill}
                      aria-label="Pilih peran asisten"
                      aria-expanded={menu === 'role'}
                      onClick={() => setMenu(menu === 'role' ? null : 'role')}
                    >
                      <Briefcase size={13} className="text-[var(--editorial-highlight)]" />
                      {role.name}
                      <ChevronDown size={12} />
                    </button>
                    {menu === 'role' && (
                      <div className={popover + ' max-sm:left-auto max-sm:right-0'}>
                        {BUILTIN_AGENT_ROLES.map((r) => (
                          <button
                            type="button"
                            key={r.id}
                            className={item}
                            onClick={() => {
                              saveSelectedAgentRole(r.id);
                              setRoleId(r.id);
                              setMenu(null);
                            }}
                          >
                            <span className="flex items-center gap-2 font-semibold">
                              {r.name}
                              {r.id === roleId && <Check size={12} />}
                            </span>
                            <span className="text-[10px] text-[var(--text-muted)]">
                              {r.tagline}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <button
                  type="submit"
                  aria-label="Kirim pesan"
                  disabled={busy || !input.trim()}
                  className="cs-press flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent-color)] text-[var(--accent-foreground)] hover:bg-[var(--accent-hover)] disabled:opacity-40 cs-focus sm:h-8 sm:w-8"
                >
                  <ArrowUp size={15} />
                </button>
              </div>
            </form>
            <p className="mt-1 sm:mt-2 px-1 sm:px-2 text-center text-[9.5px] sm:text-[10.5px] leading-tight sm:leading-snug text-[var(--text-muted)]/85">
              Jawaban Cozel adalah draf awal — tetap review dan sesuaikan lagi dengan pemikiran
              serta karaktermu sebelum digunakan.
            </p>
          </div>
        </section>

        {selected && (
          <ScriptDocument key={selected.id} script={selected} onClose={() => setScriptId('')} />
        )}

        {!selected && tree && showIdeationPanel && (
          <aside
            aria-label="Live Preview Content Ideation"
            className="absolute inset-0 z-10 flex min-h-0 flex-col overflow-hidden bg-[var(--surface-primary)] sm:rounded-2xl sm:border sm:border-[var(--border-color)] lg:static lg:ml-1.5 lg:w-[54%]"
          >
            <header className="flex shrink-0 items-center justify-between border-b border-[var(--border-color)] px-3.5 py-2">
              <div className="flex min-w-0 items-center gap-2">
                <GitBranch size={14} className="shrink-0 text-[var(--editorial-highlight)]" />
                <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                  Live Preview · {tree.mainNiche}
                </span>
              </div>
              <Button
                size="xs"
                variant="ghost"
                aria-label="Tutup live preview"
                onClick={() => setShowIdeationPanel(false)}
              >
                <X size={15} />
              </Button>
            </header>
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden p-2">
              <ContentIdeationBoard
                tree={tree}
                savingBoard={savingBoard}
                isBoardSaved={isBoardSaved}
                onSaveBoard={() => void handleSaveCurrentBoard()}
                onSelectIdeaDirectScript={(lineage, platform) => {
                  setMode('script');
                  setInput(
                    `Buatkan naskah konten ${platform} untuk ide "${lineage.idea.title}" (Angle: ${lineage.idea.angle || '-'}, Pesan utama: ${lineage.idea.keyMessage || '-'}).`
                  );
                  composer.current?.focus();
                }}
                onSelectIdeaForAngles={(lineage, platform) => {
                  setMode('chat');
                  setInput(
                    `Bantu eksplorasi 3 angle berbeda untuk platform ${platform} dari ide "${lineage.idea.title}" (${lineage.pillar.name}).`
                  );
                  composer.current?.focus();
                }}
                onToggleIdeaStatus={(ideaId) => void handleToggleIdeaStatus(ideaId)}
              />
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
