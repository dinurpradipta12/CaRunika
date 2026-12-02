import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type CSSProperties,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { SlidingPillTrack } from '@/components/common/SlidingPillTrack';
import {
  AlertCircle,
  ArrowRight,
  ArrowUp,
  Briefcase,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FilePlus2,
  FileText,
  FileUp,
  GitBranch,
  History,
  ImagePlus,
  Layers,
  Loader2,
  Menu,
  Monitor,
  Paperclip,
  Pencil,
  Plus,
  Presentation,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { ClarifyQuestionForm, FormattedChatText } from '@/components/chat/ChatMessageContent';
import { Badge } from '@/components/common/Badge';
import { BrandLogo } from '@/components/common/BrandLogo';
import { Button } from '@/components/common/Button';
import { PageSkeleton } from '@/components/common/Skeleton';
import { SlideCanvasPreviewImg } from '@/components/common/SlideCanvasPreviewImg';
import { ThemeGalleryCard } from '@/components/common/ThemeSwatch';
import { resolveCanvasDimensions } from '@/constants/dimensions';
import { FONT_PAIRING_PRESETS } from '@/constants/fonts';
import { applyTemplateToCanonicalSlides, BUILT_IN_TEMPLATES } from '@/constants/templates';
import { ContentIdeationBoard } from '@/features/ideation/ContentIdeationBoard';
import { ContentPhasingTimelineBoard } from '@/features/ideation/ContentPhasingTimelineBoard';
import {
  buildSlidesFromCanonical,
  LAYOUT_DEFINITIONS,
} from '@/features/templates/layoutEngine';
import type { ValidationDiagnostic } from '@/schemas/carouselSchema';
import {
  BUILTIN_AGENT_ROLES,
  buildCarouselAgentSystemPrompt,
  extractAgentReplyAndCarousel,
  formatCarouselScriptText,
  loadAgentSkillsState,
  loadSelectedAgentRole,
  runLocalConversationalTurn,
  saveAgentSkillsState,
  saveSelectedAgentRole,
  type AgentRoleId,
  type AgentSkillsState,
  type ClarifyQuestionItem,
  type LocalDraftState,
} from '@/services/ai/agentSkills';
import {
  applyIdeationPatchFromReply,
  applyLocalIdeationMutation,
  attachSubIdeasToTree,
  buildDrillDownSpecificPrompt,
  buildIdeationMutationSystemPrompt,
  buildIdeationStarterQuestions,
  buildIdeationSystemPrompt,
  buildLineagePromptForScript,
  buildLocalAnglesForTopic,
  buildSpecificExpansionPrompt,
  completeMissingIdeationBranches,
  computeIdeationAudit,
  extractIdeationTreeFromReply,
  generateLocalDrillDownSubIdeas,
  isIdeationBoardEditIntent,
  isIdeationIntent,
  mergeExpandedSpecifics,
  parseDrillDownSubIdeas,
  resolveLineageForIdea,
  runLocalIdeationTurn,
} from '@/services/ai/ideationEngine';
import {
  DAY_SHORT_LABELS_ID,
  generatePhasingTimelinePlan,
  moveScheduledItemToDate,
  PHASING_STRATEGY_META,
  removeScheduledItem,
} from '@/services/ideation/phasingEngine';
import { AI_PROVIDER_REGISTRY, getPromptOnlyProvider } from '@/services/ai/aiService';
import {
  CLOUD_PROVIDER_CATALOG,
  getSelectableModelsForProvider,
  getStoredProviderRecord,
  refreshConnectedProviderModels,
  type CloudProviderId,
} from '@/services/ai/byokStorage';
import {
  analyzeBioScreenshotWithAI,
  generateLocalBioFallback,
} from '@/services/ai/bioOptimizerEngine';
import {
  buildInteractivePromptText,
  type PromptOutputFormat,
} from '@/services/ai/prompts/promptBuilder';
import { PROVIDER_MODELS } from '@/services/ai/providers/EdgeAIProvider';
import type { AIChatTurn } from '@/services/ai/types';
import { exportBatchProjectsToZip } from '@/services/export/exportEngine';
import { exportProjectToPptx } from '@/services/export/pptxExporter';
import { getAllAvailableFonts } from '@/services/fonts/fontService';
import {
  buildCanonicalFromCsvRows,
  importCsvText,
  parseCsvRaw,
  type CsvColumnMapping,
} from '@/services/import/csvImporter';
import {
  detectImportFormat,
  looksLikeCsvHeaderLine,
  type ImportFormat,
} from '@/services/import/formatDetector';
import { importJsonCarousel } from '@/services/import/jsonImporter';
import { SAMPLE_CSV_TEMPLATE, SAMPLE_TXT_TEMPLATE } from '@/services/import/templateDownloads';
import { importTxtScript } from '@/services/import/txtImporter';
import {
  deleteChatSession,
  deriveChatSessionTitle,
  formatRemainingTtl,
  loadActiveChatSessions,
  saveChatSession,
} from '@/services/chat/chatSessionService';
import {
  getSavedIdeationById,
  saveIdeationBoard,
} from '@/services/ideation/ideationLibraryService';
import {
  getSavedBioAnalysisById,
  saveBioAnalysis,
} from '@/services/bio/bioLibraryService';
import type { ChatSessionRecord, StoredChatMessage } from '@/services/storage/db';
import { buildDeckBrandingFromBrand, resolveEffectiveWritingStyle } from '@/services/brands/brandVoiceService';
import {
  getPlannedContentItemById,
  updatePlannedContentItem,
  type PlannedContentItem,
} from '@/services/pipeline/contentPlanService';
import { buildGuestChatReply } from './guestAssistantReply';
import { isGuestRestricted, useAuthStore } from '@/stores/useAuthStore';
import { useBrandsStore } from '@/stores/useBrandsStore';
import { useMonetizationStore } from '@/stores/useMonetizationStore';
import { useRemoteSyncStore } from '@/stores/useRemoteSyncStore';
import { useProjectsStore } from '@/stores/useProjectsStore';
import {
  formatCooldownRemaining,
  FREE_TIER_LIMITS,
  getTodayQuotaDateKey,
} from '@/services/monetization/monetizationService';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { useToastStore } from '@/stores/useToastStore';
import type { CanonicalCarouselPayload } from '@/types/ai';
import type { BioOptimizationResult } from '@/types/bioOptimizer';
import type { FontRecord } from '@/types/domain';
import type { ContentIdeationTree, IdeationLineage } from '@/types/ideation';
import type {
  ContentPhasingTimelinePlan,
  PhasingStrategyId,
  ScheduledContentItem,
} from '@/types/phasing';
import type { AspectRatioKey, LayoutId, Project } from '@/types/project';
import type { AIProviderId } from '@/types/settings';
import { cn } from '@/utils/cn';
import { createId } from '@/utils/id';
import { generateSlideThumbnailSvg } from '@/utils/thumbnail';
import { getTimeGreeting } from '@/utils/time';
import {
  applyCanonicalPayloadToProject,
  buildRepurposePromptForPlatform,
  detectPreviewModeFromPlatform,
  formatAllThreadsForCopy,
  payloadToLinkedInText,
  payloadToThreadsPosts,
  slideToNaturalText,
  type LivePreviewMode,
} from '@/utils/socialTextFormatter';
import {
  InstagramIcon,
  LinkedInIcon,
  ThreadsIcon,
} from '@/components/common/PlatformIcons';
import { getLatestCozelFeatureHighlights } from '@/services/admin/announcementService';
import {
  AssistantIntroApiSetupCard,
  AssistantIntroExperience,
  AssistantIntroProfileCard,
  type IntroUserProfileDraft,
} from '@/components/modals/AssistantIntroExperience';
import { SocialTextPreview } from '@/features/create-hub/components/SocialTextPreview';

const EmbeddedCarouselEditor = lazy(
  () => import('@/features/carousel-editor/CarouselEditorPage')
);
const BioOptimizerBoard = lazy(() =>
  import('@/features/bio-optimizer/BioOptimizerBoard').then((m) => ({
    default: m.BioOptimizerBoard,
  }))
);

type RightStageView = 'carousel' | 'bio' | 'ideation' | 'phasing';

interface ConnectedModelOption {
  key: string;
  provider: AIProviderId;
  model: string;
  label: string;
  badge: string;
  tier: 'free' | 'paid';
}

type AssistantMessage =
  | { id: string; role: 'user'; text: string }
  | { id: string; role: 'assistant'; kind: 'thinking'; label: string }
  | {
      id: string;
      role: 'assistant';
      kind: 'chat';
      text: string;
      payload?: CanonicalCarouselPayload | null;
      clarifyQuestions?: ClarifyQuestionItem[];
      clarifySubmitted?: boolean;
      introCard?: 'profile' | 'api-setup' | 'starter-guide';
      introCardSubmitted?: boolean;
      starterExamplePrompt?: string;
      starterSlashShortcut?: { command: string; label: string };
      showLoginCta?: boolean;
      isError?: boolean;
    }
  | {
      id: string;
      role: 'assistant';
      kind: 'prompt';
      format: PromptOutputFormat;
      phase: 'thinking' | 'streaming' | 'done';
      visibleChars: number;
    };

interface SlashCommandItem {
  command: string;
  label: string;
  description: string;
}

const SLASH_COMMANDS: SlashCommandItem[] = [
  {
    command: '/prompt',
    label: '/prompt',
    description: 'AI menyusun & menampilkan prompt lengkap CSV siap salin',
  },
  {
    command: '/prompt batch',
    label: '/prompt batch',
    description: 'Prompt Batch Multi-Deck CSV untuk banyak carousel sekaligus',
  },
  {
    command: '/prompt txt',
    label: '/prompt txt',
    description: 'Prompt format TXT Script (Hook / Subheadline / Body)',
  },
  {
    command: '/prompt json',
    label: '/prompt json',
    description: 'Prompt struktur Canonical JSON',
  },
  {
    command: '/brief',
    label: '/brief',
    description: 'Mulai sesi diskusi terpandu (topik, objective, pillar & gaya khusus)',
  },
  {
    command: '/ideation',
    label: '/ideation',
    description: 'Bangun bagan Content Ideation (Niche -> Pillar -> 100+ Ide Spesifik)',
  },
  {
    command: '/skill',
    label: '/skill',
    description: 'Buka pengaturan AI Skills & upload file SKILL.md',
  },
  {
    command: '/style ',
    label: '/style <aturan>',
    description: 'Simpan gaya kepenulisan khusus (contoh: /style aku-kamu santai)',
  },
  {
    command: '/sample',
    label: '/sample',
    description: 'Muat contoh script CSV ke Live Preview',
  },
  {
    command: '/batch',
    label: '/batch',
    description: 'Buka mode import Batch Multi-Deck CSV',
  },
  {
    command: '/blank',
    label: '/blank',
    description: 'Buat carousel kosong baru untuk diedit langsung',
  },
  {
    command: '/canva',
    label: '/canva',
    description: 'Proses desain menjadi versi Canva (PPT editable) siap export',
  },
  {
    command: '/clear',
    label: '/clear',
    description: 'Bersihkan percakapan dan mulai sesi baru',
  },
];

const PROMPT_FORMAT_TABS: Array<{ fmt: PromptOutputFormat; label: string }> = [
  { fmt: 'csv', label: 'CSV (1 Deck)' },
  { fmt: 'batch-csv', label: 'Batch CSV' },
  { fmt: 'txt', label: 'TXT Script' },
  { fmt: 'json', label: 'JSON' },
];

const MODEL_META_LABELS: Record<string, { label: string; badge: string }> = {
  'gemini-4-hydrogen': { label: 'Gemini 4 Hydrogen', badge: 'New' },
  'gemini-3-flash-preview': { label: 'Gemini 3 Flash', badge: 'Fast' },
  'gemini-3.1-pro-preview': { label: 'Gemini 3.1 Pro', badge: 'Pro' },
  'gemini-3.1-flash-lite-preview': { label: 'Gemini 3.1 Flash Lite', badge: 'Light' },
  'gemini-2.5-flash': { label: 'Gemini 2.5 Flash', badge: 'Stable' },
  'gpt-4.1-mini': { label: 'GPT-4.1 Mini', badge: 'Fast' },
  'gpt-4.1': { label: 'GPT-4.1', badge: 'Flagship' },
  'gpt-4o-mini': { label: 'GPT-4o Mini', badge: 'Light' },
  'claude-sonnet-4-20250514': { label: 'Claude Sonnet 4', badge: 'Claude' },
  'claude-3-7-sonnet-latest': { label: 'Claude 3.7 Sonnet', badge: 'Claude' },
  'claude-3-5-haiku-latest': { label: 'Claude 3.5 Haiku', badge: 'Fast' },
  'grok-3-mini': { label: 'Grok 3 Mini', badge: 'Fast' },
  'grok-3-latest': { label: 'Grok 3 Latest', badge: 'Pro' },
  'grok-2-vision-1212': { label: 'Grok 2 Vision', badge: 'Vision' },
  'deepseek-chat': { label: 'DeepSeek V3', badge: 'Chat' },
  'deepseek-reasoner': { label: 'DeepSeek R1', badge: 'Reasoning' },
  'llama-3.3-70b-versatile': { label: 'Llama 3.3 70B', badge: 'Groq' },
  'llama-3.1-8b-instant': { label: 'Llama 3.1 8B', badge: 'Instant' },
  'mixtral-8x7b-32768': { label: 'Mixtral 8x7B', badge: 'Groq' },
  'openai/gpt-4.1-mini': { label: 'OR: GPT-4.1 Mini', badge: 'OpenRouter' },
  'anthropic/claude-sonnet-4': { label: 'OR: Claude Sonnet 4', badge: 'OpenRouter' },
  'google/gemini-2.5-flash': { label: 'OR: Gemini 2.5 Flash', badge: 'OpenRouter' },
  'mistral-large-latest': { label: 'Mistral Large', badge: 'Pro' },
  'mistral-small-latest': { label: 'Mistral Small', badge: 'Fast' },
};

const BUILTIN_AGENT_MODEL: ConnectedModelOption = {
  key: 'prompt-only:local-structured-engine',
  provider: 'prompt-only',
  model: 'local-structured-engine',
  label: 'Cozel Agent',
  badge: 'Built-in',
  tier: 'free',
};

const SAMPLE_MULTI_CSV = `project_title,platform,slide_number,headline,subheadline,body
Reporting Playbook,Instagram,1,"Reporting Bukan Sekadar Screenshot","Memahami angka bukan berarti memahami performa.",""
Reporting Playbook,Instagram,2,"Mulai dari Tujuan Analisis","Fokus pada insight","Setiap metrik harus terhubung langsung dengan keputusan tim konten."
Reporting Playbook,Instagram,3,"Terapkan Minggu Ini","Save & Share Playbook","Simpan carousel ini sebagai referensi tim sebelum report bulanan berikutnya."
Weekly Content Ritual,Instagram,1,"Sistem Konten 30 Menit Seminggu","Bangun ritme menulis sebelum membuka desain.",""
Weekly Content Ritual,Instagram,2,"3 Tahap Batching Mingguan","Checklist cepat produksi konten","1. Riset topik inti\\n2. Tulis hook, subheadline & body\\n3. Pilih tema visual di Carousel Studio"
Weekly Content Ritual,Instagram,3,"Mulai Batch Pertama Anda","Save & Share","Bagikan alur ini ke rekan tim yang sedang menyusun kalender konten."`;

function createMessageId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function getCopywriterSlideBeat(
  slide: { type?: string; layout?: string },
  idx: number,
  total: number
): string {
  if (idx === 0 || slide.type === 'cover') return 'Hook';
  if (idx === total - 1 || slide.type === 'cta') return 'Closing & CTA';
  if (slide.type === 'quote' || slide.layout === 'quote') return 'Pull Quote';
  if (slide.type === 'stats' || slide.layout === 'statistics') return 'Bukti / Data';
  if (slide.type === 'comparison' || slide.layout === 'comparison') return 'Kontras';
  if (slide.type === 'list' || slide.layout === 'numbered-list') return 'Langkah Praktis';
  if (idx === 1) return 'Konteks & Masalah';
  const middleBeats = ['Insight Inti', 'Sudut Pandang', 'Penerapan'];
  return middleBeats[(idx - 2) % middleBeats.length];
}

function escapeCsvField(value: string): string {
  const normalized = (value || '').replace(/\r?\n/g, '\\n');
  if (/[",\n]/.test(normalized)) {
    return `"${normalized.replace(/"/g, '""')}"`;
  }
  return normalized;
}

function buildCsvFromCanonical(payload: CanonicalCarouselPayload): string {
  const header = 'project_title,platform,slide_number,headline,subheadline,body';
  const rows = payload.slides.map((slide, idx) =>
    [
      escapeCsvField(payload.project.title),
      escapeCsvField(payload.project.platform || 'Instagram'),
      String(idx + 1),
      escapeCsvField(slide.headline),
      escapeCsvField(slide.supportingText || ''),
      escapeCsvField(slide.body || ''),
    ].join(',')
  );
  return [header, ...rows].join('\n');
}

function looksLikeStructuredScript(
  text: string,
  fileName?: string,
  formatOverride: 'auto' | 'csv' | 'txt' | 'json' = 'auto',
  scriptPanelOpen = false
): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return false;
  if (Boolean(fileName) || formatOverride !== 'auto' || scriptPanelOpen) return true;
  if (trimmed.includes('```')) return true;
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return true;
  if (/^(PROJECT\s*:|SLIDE\s+\d+\b|HOOK\s*:|HEADLINE\s*:|---\s*\[layout:)/im.test(trimmed)) {
    return true;
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.some((line) => looksLikeCsvHeaderLine(line))) {
    return true;
  }

  const commaLines = lines.filter((line) => (line.match(/,/g) || []).length >= 2);
  return commaLines.length >= 2;
}

export default function CreateHubPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlMode = searchParams.get('mode');
  const urlIdeationId = searchParams.get('ideationId');
  const urlPlanId = searchParams.get('planId');
  const urlView = searchParams.get('view');
  const urlBioId = searchParams.get('bioId');
  const chatInputId = useId();
  const attachMenuId = useId();
  const modelMenuId = useId();
  const roleMenuId = useId();
  const historyMenuId = useId();

  const displayName = useSettingsStore((s) => s.settings.displayName);
  const settings = useSettingsStore((s) => s.settings);
  const updateSettings = useSettingsStore((s) => s.updateSettings);
  const brands = useBrandsStore((s) => s.brands);
  const activeBrandId = useBrandsStore((s) => s.activeBrandId);
  const createFromCanonical = useProjectsStore((s) => s.createFromCanonical);
  const createBlankProject = useProjectsStore((s) => s.createBlankProject);
  const getProjectById = useProjectsStore((s) => s.getProjectById);
  const saveProject = useProjectsStore((s) => s.saveProject);
  const updateProjectPipeline = useProjectsStore((s) => s.updateProjectPipeline);
  const [activeContentPlanItem, setActiveContentPlanItem] = useState<PlannedContentItem | null>(null);
  const triggeredPlanIdRef = useRef<string | null>(null);
  const pushToast = useToastStore((s) => s.pushToast);
  const openAuthModal = useAuthStore((s) => s.openAuthModal);
  const isGuestMode = useAuthStore(isGuestRestricted);

  const activeBrand = useMemo(
    () => brands.find((b) => b.id === activeBrandId) || null,
    [brands, activeBrandId]
  );
  const activeDeckBranding = useMemo(
    () => buildDeckBrandingFromBrand(activeBrand),
    [activeBrand]
  );

  // Conversational Agent + AI Skills + Content Ideation + 24h Session Memory state
  const [activeSessionId, setActiveSessionId] = useState<string>(() => createId('chat'));
  const [sessionBrandId, setSessionBrandId] = useState<string | null>(() => activeBrandId ?? null);
  const [sessionCreatedAt, setSessionCreatedAt] = useState<string>(() => new Date().toISOString());
  const [chatHistory, setChatHistory] = useState<ChatSessionRecord[]>([]);
  const [historyMenuOpen, setHistoryMenuOpen] = useState(false);
  const [historyHydrated, setHistoryHydrated] = useState(false);
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [localDraft, setLocalDraft] = useState<LocalDraftState>({});
  const [ideationTree, setIdeationTree] = useState<ContentIdeationTree | null>(null);
  const [activeIdeationBoardId, setActiveIdeationBoardId] = useState<string | null>(null);
  const [savingIdeationBoard, setSavingIdeationBoard] = useState<boolean>(false);
  const [selectedTimelineIdeaIds, setSelectedTimelineIdeaIds] = useState<string[]>([]);
  const [phasingPlan, setPhasingPlan] = useState<ContentPhasingTimelinePlan | null>(null);
  const [phasingModalOpen, setPhasingModalOpen] = useState<boolean>(false);
  const [phasingMonthInput, setPhasingMonthInput] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const [phasingStrategy, setPhasingStrategy] = useState<PhasingStrategyId>('funnel-progression');
  const [phasingPreferredDays, setPhasingPreferredDays] = useState<number[]>([0, 2, 4]);
  const [ideationMode, setIdeationMode] = useState<boolean>(false);
  const [expandingIdeation, setExpandingIdeation] = useState<boolean>(false);
  const activeIdeationIdeaIdRef = useRef<string | null>(null);
  const activeLocalAngleCtxRef = useRef<{ topic: string; platform: string; summary: string } | null>(
    null
  );
  const activeTurnTokenRef = useRef<number>(0);
  const [skillsState, setSkillsState] = useState<AgentSkillsState>(() => loadAgentSkillsState());
  const [activeRoleId, setActiveRoleId] = useState<AgentRoleId>(() => loadSelectedAgentRole());
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Composer menus & panels
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);
  const [scriptPanelOpen, setScriptPanelOpen] = useState(false);
  const [batchMode, setBatchMode] = useState(() => urlMode === 'batch');
  const [slashIndex, setSlashIndex] = useState(0);
  const [slashDismissed, setSlashDismissed] = useState(false);

  // Connected models state (only available providers + Built-in Carousel Agent)
  const [connectedModels, setConnectedModels] = useState<ConnectedModelOption[]>([BUILTIN_AGENT_MODEL]);

  // Resizable split pane state (Chat left % vs Live Preview / Inline Editor right)
  const [splitRatio, setSplitRatio] = useState<number>(() => {
    if (typeof window === 'undefined' || !window.localStorage) return 52;
    const saved = Number(window.localStorage.getItem('cozel_create_split_ratio_v1'));
    return Number.isFinite(saved) && saved >= 26 && saved <= 68 ? saved : 52;
  });
  const [isResizingSplit, setIsResizingSplit] = useState(false);
  const [embeddedEditorProjectId, setEmbeddedEditorProjectId] = useState<string | null>(null);
  const preEditorSplitRef = useRef<number | null>(null);

  // Right Live Preview state
  const [rightView, setRightView] = useState<RightStageView>('carousel');
  const [livePreviewMode, setLivePreviewMode] = useState<LivePreviewMode>('carousel');
  const [activePreviewIndex, setActivePreviewIndex] = useState(0);
  const [settledAnnouncement, setSettledAnnouncement] = useState('');

  // Bio Optimizer state (raw screenshot is strictly in-memory, NEVER persisted to DB, auto-purged on apply)
  const [bioResult, setBioResult] = useState<BioOptimizationResult | null>(null);
  const [bioScreenshotDataUrl, setBioScreenshotDataUrl] = useState<string | null>(null);
  const [analyzingBio, setAnalyzingBio] = useState(false);
  const [activeSavedBioId, setActiveSavedBioId] = useState<string | null>(null);

  useEffect(() => {
    if (urlView === 'bio') {
      if (useMonetizationStore.getState().guardProFeature('bio_optimizer')) {
        setRightView('bio');
      }
    }
    if (urlBioId) {
      const saved = getSavedBioAnalysisById(urlBioId);
      if (saved && useMonetizationStore.getState().guardProFeature('bio_optimizer')) {
        setBioResult(saved.result);
        setActiveSavedBioId(saved.id);
        setBioScreenshotDataUrl(null);
        setRightView('bio');
      }
    }
  }, [urlView, urlBioId]);

  // Refs
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const attachWrapRef = useRef<HTMLDivElement | null>(null);
  const attachTriggerRef = useRef<HTMLButtonElement | null>(null);
  const modelWrapRef = useRef<HTMLDivElement | null>(null);
  const modelTriggerRef = useRef<HTMLButtonElement | null>(null);
  const roleWrapRef = useRef<HTMLDivElement | null>(null);
  const roleTriggerRef = useRef<HTMLButtonElement | null>(null);
  const historyWrapRef = useRef<HTMLDivElement | null>(null);
  const historyTriggerRef = useRef<HTMLButtonElement | null>(null);
  const themeGalleryRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bioFileInputRef = useRef<HTMLInputElement | null>(null);
  const chatTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const chatScrollContainerRef = useRef<HTMLDivElement | null>(null);
  const hasPositionedInitialChatRef = useRef(false);
  const lastScrolledSessionIdRef = useRef<string | null>(null);
  const lastScrolledMsgCountRef = useRef(0);
  const previewTrackRef = useRef<HTMLDivElement | null>(null);
  const prevButtonRef = useRef<HTMLButtonElement | null>(null);
  const nextButtonRef = useRef<HTMLButtonElement | null>(null);
  const pendingPreviewTargetRef = useRef<number | null>(null);
  const userInitiatedPreviewScrollRef = useRef(false);
  const timersRef = useRef<number[]>([]);

  // Styling / Theme state
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(BUILT_IN_TEMPLATES[0].id);
  const [applyThemePalette, setApplyThemePalette] = useState<boolean>(true);
  const [selectedFontPreset, setSelectedFontPreset] = useState<string>('default');
  const [aspectRatio, setAspectRatio] = useState<AspectRatioKey>('4:5');
  const [uploadedFonts, setUploadedFonts] = useState<FontRecord[]>([]);

  // Paste / Import / Chat Input state
  const [rawInput, setRawInput] = useState<string>('');
  const [fileName, setFileName] = useState<string>('');
  const [formatOverride, setFormatOverride] = useState<'auto' | 'csv' | 'txt' | 'json'>('auto');
  const [detectedFormat, setDetectedFormat] = useState<ImportFormat>('unknown');
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [csvRows, setCsvRows] = useState<Record<string, string>[]>([]);
  const [csvMapping, setCsvMapping] = useState<CsvColumnMapping | null>(null);
  const [errors, setErrors] = useState<ValidationDiagnostic[]>([]);
  const [previewData, setPreviewData] = useState<CanonicalCarouselPayload | null>(null);
  const [totalCsvProjects, setTotalCsvProjects] = useState<number>(0);

  // Mobile <-> PC Realtime Remote Companion state
  const desktopPeersCount = useRemoteSyncStore((s) => s.desktopPeersCount);
  const autoPushToPc = useRemoteSyncStore((s) => s.autoPushToPc);
  const setAutoPushToPc = useRemoteSyncStore((s) => s.setAutoPushToPc);
  const pushingToPc = useRemoteSyncStore((s) => s.pushing);
  const pushToPc = useRemoteSyncStore((s) => s.pushToPc);
  const incomingRemotePayload = useRemoteSyncStore((s) => s.incomingPayload);
  const consumeIncomingRemotePayload = useRemoteSyncStore((s) => s.consumeIncomingPayload);
  const lastAutoPushedSignatureRef = useRef<string>('');
  const [justPushedToPc, setJustPushedToPc] = useState(false);
  const [hasAppUpdateBadge, setHasAppUpdateBadge] = useState(false);

  useEffect(() => {
    const onUpdateAvailable = () => setHasAppUpdateBadge(true);
    window.addEventListener('cozel:app-update-available', onUpdateAvailable);
    return () => window.removeEventListener('cozel:app-update-available', onUpdateAvailable);
  }, []);

  const handlePushCurrentResultToPc = useCallback(
    async (silentIfOffline = false) => {
      const serializableChat: StoredChatMessage[] = messages
        .filter(
          (m): m is Exclude<AssistantMessage, { role: 'assistant'; kind: 'thinking' }> =>
            !(m.role === 'assistant' && m.kind === 'thinking')
        )
        .map((m): StoredChatMessage => {
          if (m.role === 'user') return { id: m.id, role: 'user', text: m.text };
          if (m.kind === 'prompt') {
            return {
              id: m.id,
              role: 'assistant',
              kind: 'prompt',
              format: m.format,
              phase: 'done',
              visibleChars: m.visibleChars,
            };
          }
          return {
            id: m.id,
            role: 'assistant',
            kind: 'chat',
            text: m.text,
            payload: m.payload ?? null,
            isError: m.isError,
          };
        });

      const targetKind: 'ideation' | 'carousel' | 'chat' | null =
        rightView === 'ideation' && ideationTree
          ? 'ideation'
          : previewData
            ? 'carousel'
            : ideationTree
              ? 'ideation'
              : serializableChat.length > 0
                ? 'chat'
                : null;

      if (!targetKind) return;

      if (desktopPeersCount === 0 && !silentIfOffline) {
        pushToast({
          title: 'PC belum terhubung',
          description: 'Buka Cozel di komputer dengan akun Google yang sama agar hasil bisa langsung tampil di PC.',
          variant: 'info',
        });
        return;
      }
      if (desktopPeersCount === 0 && silentIfOffline) return;

      const res =
        targetKind === 'ideation' && ideationTree
          ? await pushToPc({
              kind: 'ideation',
              title: ideationTree.mainNiche,
              tree: ideationTree,
              sessionId: activeSessionId,
              chatMessages: serializableChat,
            })
          : targetKind === 'carousel' && previewData
            ? await pushToPc({
                kind: 'carousel',
                title: previewData.project.title || 'Carousel Draft',
                livePreviewMode,
                payload: previewData,
                sessionId: activeSessionId,
                chatMessages: serializableChat,
              })
            : await pushToPc({
                kind: 'chat',
                title: 'Sinkronisasi Chat',
                sessionId: activeSessionId,
                chatMessages: serializableChat,
              });

      if (res.ok) {
        if (!silentIfOffline) {
          setJustPushedToPc(true);
          window.setTimeout(() => setJustPushedToPc(false), 2200);
          pushToast({
            title: 'Terkirim ke PC!',
            description:
              targetKind === 'ideation'
                ? 'Chat & Bagan Content Ideation langsung disinkronkan ke layar PC.'
                : targetKind === 'carousel'
                  ? 'Chat & Live Preview langsung diperbarui di layar PC.'
                  : 'Riwayat chat langsung disinkronkan ke layar PC.',
            variant: 'success',
          });
        }
      } else if (!silentIfOffline) {
        pushToast({
          title: 'Gagal mengirim ke PC',
          description: res.error || 'Coba lagi beberapa saat.',
          variant: 'error',
        });
      }
    },
    [
      messages,
      activeSessionId,
      rightView,
      ideationTree,
      previewData,
      desktopPeersCount,
      pushToPc,
      livePreviewMode,
      pushToast,
    ]
  );

  // PC Receiver: automatically apply remote chat & preview payloads pushed from HP
  useEffect(() => {
    if (!incomingRemotePayload) return;
    if (typeof window !== 'undefined' && window.innerWidth < 1024) return;
    const item = consumeIncomingRemotePayload();
    if (!item) return;

    if (item.chatMessages && item.chatMessages.length > 0) {
      setMessages(item.chatMessages as AssistantMessage[]);
      if (item.sessionId) {
        setActiveSessionId(item.sessionId);
      }
    }

    if (item.kind === 'chat') {
      return;
    }

    setEmbeddedEditorProjectId(null);
    if (item.kind === 'carousel') {
      setPreviewData(item.payload);
      setLivePreviewMode(item.livePreviewMode || 'carousel');
      setRightView('carousel');
      setActivePreviewIndex(0);
      pushToast({
        title: 'Diterima dari HP!',
        description: `Chat & Live Preview diperbarui: "${item.title}" (${item.payload.slides.length} slide).`,
        variant: 'success',
      });
    } else if (item.kind === 'ideation') {
      setIdeationTree(item.tree);
      setRightView('ideation');
      const audit = computeIdeationAudit(item.tree);
      pushToast({
        title: 'Bagan Ideation diterima dari HP!',
        description: `Chat & bagan "${item.title}" (${audit.pillarsCount} pillar • ${audit.specificsCount} ide) dibuka di kanan.`,
        variant: 'success',
      });
    }
  }, [incomingRemotePayload, consumeIncomingRemotePayload, pushToast]);

  // Mobile Auto-Push: if toggle is enabled and PC is online, sync chat & newly generated results automatically
  useEffect(() => {
    if (typeof window === 'undefined' || window.innerWidth >= 1024) return;
    if (!autoPushToPc || desktopPeersCount === 0) return;

    const hasThinking = messages.some((m) => m.role === 'assistant' && m.kind === 'thinking');
    if (hasThinking) return;

    const lastMsg = messages[messages.length - 1];
    const msgSig = `${activeSessionId}:${messages.length}:${lastMsg?.id || ''}`;
    const stageSig =
      rightView === 'ideation' && ideationTree
        ? `ideation:${ideationTree.planId}:${computeIdeationAudit(ideationTree).specificsCount}:${computeIdeationAudit(ideationTree).pillarsCount}`
        : previewData
          ? `carousel:${previewData.project.title}:${previewData.slides.length}:${livePreviewMode}`
          : 'chat-only';

    const sig = `${msgSig}|${stageSig}`;
    if (messages.length === 0 && !previewData && !ideationTree) return;
    if (sig === lastAutoPushedSignatureRef.current) return;
    lastAutoPushedSignatureRef.current = sig;
    void handlePushCurrentResultToPc(true);
  }, [
    autoPushToPc,
    desktopPeersCount,
    activeSessionId,
    messages,
    rightView,
    ideationTree,
    previewData,
    livePreviewMode,
    handlePushCurrentResultToPc,
  ]);
  const [isDragging, setIsDragging] = useState(false);
  const [assistantIntroOpen, setAssistantIntroOpen] = useState(false);
  const [introProfileDraft, setIntroProfileDraft] = useState<IntroUserProfileDraft | null>(null);
  const [generating, setGenerating] = useState(false);
  const [refreshingModels, setRefreshingModels] = useState(false);
  const [modelTierFilter, setModelTierFilter] = useState<'free' | 'all'>('free');
  const [preparingCanvaPpt, setPreparingCanvaPpt] = useState(false);
  const [canvaPptReady, setCanvaPptReady] = useState(false);
  const [exportingPptx, setExportingPptx] = useState(false);
  const [savingTextDeck, setSavingTextDeck] = useState(false);
  const [savedTextDeckIds, setSavedTextDeckIds] = useState<Partial<Record<'threads' | 'linkedin', string>>>({});
  const preparedPptProjectRef = useRef<Project | null>(null);

  // Batch mode state
  const [batchText, setBatchText] = useState(SAMPLE_MULTI_CSV);
  const [batchGenerated, setBatchGenerated] = useState<Project[]>([]);
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchExportStatus, setBatchExportStatus] = useState('');

  const registerTimer = (fn: () => void, ms: number): number => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  };

  const clearAllTimers = () => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  };

  useEffect(() => () => clearAllTimers(), []);

  useEffect(() => {
    if (urlMode === 'batch') {
      setBatchMode(true);
    } else if (urlMode === 'ideation') {
      setBatchMode(false);
      setRightView('ideation');
    } else if (urlMode === 'paste' || urlMode === 'idea') {
      setBatchMode(false);
    }
  }, [urlMode]);

  // Accept 1-click improvement / ideation handoffs from Content & Account Analytics
  useEffect(() => {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    const raw = window.sessionStorage.getItem('cozel_pending_audit_prompt_v1');
    if (!raw) return;
    window.sessionStorage.removeItem('cozel_pending_audit_prompt_v1');
    try {
      const parsed = JSON.parse(raw) as {
        prompt?: string;
        targetMode?: LivePreviewMode;
        forceIdeation?: boolean;
      };
      if (parsed.forceIdeation) {
        setBatchMode(false);
        setIdeationMode(true);
        setRightView('ideation');
      } else if (parsed.targetMode) {
        setBatchMode(false);
        setIdeationMode(false);
        setRightView('carousel');
        setLivePreviewMode(parsed.targetMode);
      }
      if (parsed.prompt?.trim()) {
        setRawInput(parsed.prompt);
        registerTimer(() => chatTextareaRef.current?.focus(), 60);
        pushToast({
          title: 'Prompt dari Content Analytics siap dikirim',
          description: 'Tekan Enter / kirim di chat agar Cozel Assistant langsung memprosesnya.',
          variant: 'info',
        });
      }
    } catch {
      // Ignore malformed handoff payload
    }
  }, []);

  // Resume a saved Content Ideation board when opened from /ideation library (?ideationId=...)
  useEffect(() => {
    if (!urlIdeationId) return;
    let alive = true;
    void getSavedIdeationById(urlIdeationId).then((saved) => {
      if (!alive || !saved) return;
      const restoredMsgs: AssistantMessage[] = (saved.chatMessages || [])
        .map((m): AssistantMessage | null => {
          if (m.role === 'user' && m.text) {
            return { id: m.id, role: 'user', text: m.text };
          }
          if (m.role === 'assistant' && m.kind === 'prompt' && m.format) {
            const full = buildInteractivePromptText(m.format, 'id');
            return {
              id: m.id,
              role: 'assistant',
              kind: 'prompt',
              format: m.format,
              phase: 'done',
              visibleChars: full.length,
            };
          }
          if (m.role === 'assistant' && m.text) {
            return {
              id: m.id,
              role: 'assistant',
              kind: 'chat',
              text: m.text,
              payload: m.payload ?? null,
              isError: m.isError,
            };
          }
          return null;
        })
        .filter((m): m is AssistantMessage => m !== null);

      const fallbackSummary: AssistantMessage[] =
        restoredMsgs.length > 0
          ? restoredMsgs
          : [
              {
                id: createMessageId('a-resume'),
                role: 'assistant',
                kind: 'chat',
                text: `Sesi Content Ideation **"${saved.title}"** dimuat kembali ke canvas sebelah kanan (${saved.totalIdeas} ide spesifik). Klik salah satu pil untuk memecah topik atau membuat script carousel-nya!`,
              },
            ];

      setActiveIdeationBoardId(saved.id);
      setIdeationTree(saved.tree);
      setPhasingPlan(saved.phasingPlan || null);
      setSelectedTimelineIdeaIds(saved.phasingPlan?.selectedIdeaIds || []);
      setMessages(fallbackSummary);
      setActiveSessionId(saved.chatSessionId || createId('chat'));
      setSessionBrandId(saved.brandId ?? null);
      useBrandsStore.getState().setActiveBrandId(saved.brandId ?? null);
      setRightView('ideation');
      setIdeationMode(false);
      pushToast({ title: 'Sesi ideation dilanjutkan', description: saved.title, variant: 'info' });
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlIdeationId]);

  useEffect(() => {
    void getAllAvailableFonts(false).then((list) => {
      setUploadedFonts(list.filter((f) => f.category === 'Uploaded'));
    });
  }, []);

  const refreshConnectedModels = useCallback(async (aliveRef: { current: boolean }) => {
    const providers = CLOUD_PROVIDER_CATALOG.map((p) => p.id);

    const statuses = await Promise.all(
      providers.map(async (pid) => {
        const record = getStoredProviderRecord(pid);
        if (!record?.apiKey) {
          return {
            provider: pid,
            configured: false,
            available: false,
            model: settings.ai.models[pid],
            message: 'Belum terhubung',
          };
        }
        if (record.verified) {
          return {
            provider: pid,
            configured: true,
            available: true,
            model: settings.ai.models[pid],
            message: 'Terhubung langsung (Personal API Key)',
          };
        }
        return AI_PROVIDER_REGISTRY[pid]
          .checkStatus(settings.ai.models[pid])
          .catch(() => ({
            provider: pid,
            configured: true,
            available: false,
            model: settings.ai.models[pid],
            message: 'Unavailable',
          }));
      })
    );

    if (!aliveRef.current) return;

    const availableCloud: ConnectedModelOption[] = [];
    for (const status of statuses) {
      if (!status.available || status.provider === 'prompt-only') continue;
      const selectable = getSelectableModelsForProvider(
        status.provider,
        PROVIDER_MODELS[status.provider],
        MODEL_META_LABELS
      );
      for (const item of selectable) {
        availableCloud.push({
          key: `${status.provider}:${item.id}`,
          provider: status.provider,
          model: item.id,
          label: item.label,
          badge: item.badge || status.provider.toUpperCase(),
          tier: item.tier || 'free',
        });
      }
    }

    setConnectedModels([...availableCloud, BUILTIN_AGENT_MODEL]);
  }, [settings.ai.models]);

  useEffect(() => {
    const alive = { current: true };
    void refreshConnectedModels(alive);
    const bgTimer = window.setTimeout(() => {
      void refreshConnectedProviderModels({ force: false });
    }, 1200);
    const onRefresh = () => {
      void refreshConnectedModels(alive);
    };
    window.addEventListener('carousel:settings-closed', onRefresh);
    window.addEventListener('carousel:ai-keys-updated', onRefresh);
    return () => {
      alive.current = false;
      window.clearTimeout(bgTimer);
      window.removeEventListener('carousel:settings-closed', onRefresh);
      window.removeEventListener('carousel:ai-keys-updated', onRefresh);
    };
  }, [refreshConnectedModels]);

  // Persist & drag-handle left Chat vs right Live Preview split width
  useEffect(() => {
    try {
      window.localStorage.setItem('cozel_create_split_ratio_v1', String(splitRatio));
    } catch {
      // Ignore storage quota issues
    }
  }, [splitRatio]);

  useEffect(() => {
    if (!isResizingSplit) return;
    const minLeft = embeddedEditorProjectId ? 26 : 34;
    const handlePointerMove = (e: PointerEvent) => {
      const el = splitContainerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      const clamped = Math.min(68, Math.max(minLeft, Math.round(pct * 10) / 10));
      setSplitRatio(clamped);
    };
    const stopResize = () => setIsResizingSplit(false);
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', stopResize);
    window.addEventListener('pointercancel', stopResize);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', stopResize);
      window.removeEventListener('pointercancel', stopResize);
    };
  }, [isResizingSplit, embeddedEditorProjectId]);

  const activeModelOption = useMemo(() => {
    if (settings.ai.mode === 'prompt' || settings.ai.defaultProvider === 'prompt-only') {
      return BUILTIN_AGENT_MODEL;
    }
    const targetModel = settings.ai.models[settings.ai.defaultProvider];
    const exact = connectedModels.find(
      (m) => m.provider === settings.ai.defaultProvider && m.model === targetModel
    );
    if (exact) return exact;
    const byProvider = connectedModels.find((m) => m.provider === settings.ai.defaultProvider);
    if (byProvider) return byProvider;
    return connectedModels[0] || BUILTIN_AGENT_MODEL;
  }, [connectedModels, settings.ai.defaultProvider, settings.ai.mode, settings.ai.models]);

  // Sync AI Skills & Agent Role changes from Settings
  useEffect(() => {
    const onSkills = () => setSkillsState(loadAgentSkillsState());
    const onRole = () => setActiveRoleId(loadSelectedAgentRole());
    window.addEventListener('carousel:ai-skills-updated', onSkills);
    window.addEventListener('carousel:agent-role-updated', onRole);
    return () => {
      window.removeEventListener('carousel:ai-skills-updated', onSkills);
      window.removeEventListener('carousel:agent-role-updated', onRole);
    };
  }, []);

  // Outside click / Escape dismissal for (+), Model Picker, Role Picker, and History popovers
  useEffect(() => {
    if (!attachMenuOpen && !modelMenuOpen && !roleMenuOpen && !historyMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (attachMenuOpen && attachWrapRef.current && !attachWrapRef.current.contains(target)) {
        setAttachMenuOpen(false);
      }
      if (modelMenuOpen && modelWrapRef.current && !modelWrapRef.current.contains(target)) {
        setModelMenuOpen(false);
      }
      if (roleMenuOpen && roleWrapRef.current && !roleWrapRef.current.contains(target)) {
        setRoleMenuOpen(false);
      }
      if (historyMenuOpen && historyWrapRef.current && !historyWrapRef.current.contains(target)) {
        setHistoryMenuOpen(false);
      }
    };
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (attachMenuOpen) {
          setAttachMenuOpen(false);
          attachTriggerRef.current?.focus();
        }
        if (modelMenuOpen) {
          setModelMenuOpen(false);
          modelTriggerRef.current?.focus();
        }
        if (roleMenuOpen) {
          setRoleMenuOpen(false);
          roleTriggerRef.current?.focus();
        }
        if (historyMenuOpen) {
          setHistoryMenuOpen(false);
          historyTriggerRef.current?.focus();
        }
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [attachMenuOpen, modelMenuOpen, roleMenuOpen, historyMenuOpen]);

  // Isolate & hydrate chat sessions whenever activeBrandId switches (ChatGPT Projects isolation)
  useEffect(() => {
    const targetBrandId = activeBrandId ?? null;
    const targetBrand = brands.find((b) => b.id === targetBrandId) || null;
    let alive = true;

    activeTurnTokenRef.current += 1;
    clearAllTimers();
    setGenerating(false);
    setExpandingIdeation(false);
    setPreparingCanvaPpt(false);
    setHistoryHydrated(false);
    setSessionBrandId(targetBrandId);

    if (!urlIdeationId) {
      setMessages([]);
      setLocalDraft({});
      setPreviewData(null);
      setIdeationTree(null);
      setActiveIdeationBoardId(null);
      setPhasingPlan(null);
      setSelectedTimelineIdeaIds([]);
      setIdeationMode(false);
      setEmbeddedEditorProjectId(null);
      setSavedTextDeckIds({});
      activeIdeationIdeaIdRef.current = null;
      activeLocalAngleCtxRef.current = null;
      setRightView('carousel');
    }

    if (isGuestMode) {
      setChatHistory([]);
      setActiveSessionId(createId('guest_chat'));
      setSessionCreatedAt(new Date().toISOString());
      setSelectedTemplateId(BUILT_IN_TEMPLATES[0].id);
      setHistoryHydrated(true);
      return () => {
        alive = false;
      };
    }

    void loadActiveChatSessions(targetBrandId)
      .then((sessions) => {
        if (!alive) return;
        setChatHistory(sessions);
        if (urlIdeationId) return;

        if (sessions.length > 0) {
          const latest = sessions[0];
          const restoredMsgs: AssistantMessage[] = latest.messages
            .map((m): AssistantMessage | null => {
              if (m.role === 'user' && m.text) {
                return { id: m.id, role: 'user', text: m.text };
              }
              if (m.role === 'assistant' && m.kind === 'prompt' && m.format) {
                const full = buildInteractivePromptText(m.format, 'id');
                return {
                  id: m.id,
                  role: 'assistant',
                  kind: 'prompt',
                  format: m.format,
                  phase: 'done',
                  visibleChars: full.length,
                };
              }
              if (m.role === 'assistant' && m.text) {
                return {
                  id: m.id,
                  role: 'assistant',
                  kind: 'chat',
                  text: m.text,
                  payload: m.payload ?? null,
                  isError: m.isError,
                };
              }
              return null;
            })
            .filter((m): m is AssistantMessage => m !== null);

          setActiveSessionId(latest.id);
          setSessionCreatedAt(latest.createdAt);
          setMessages(restoredMsgs);
          setLocalDraft(latest.localDraft || {});
          setPreviewData(latest.previewData || null);
          setIdeationTree(latest.ideationTree || null);
          if (
            latest.selectedTemplateId &&
            BUILT_IN_TEMPLATES.some((t) => t.id === latest.selectedTemplateId)
          ) {
            setSelectedTemplateId(latest.selectedTemplateId);
          }
          if (latest.aspectRatio) {
            setAspectRatio(latest.aspectRatio);
          }
        } else {
          setActiveSessionId(createId('chat'));
          setSessionCreatedAt(new Date().toISOString());
          if (
            targetBrand?.defaultTemplateId &&
            BUILT_IN_TEMPLATES.some((t) => t.id === targetBrand.defaultTemplateId)
          ) {
            setSelectedTemplateId(targetBrand.defaultTemplateId);
          } else {
            setSelectedTemplateId(BUILT_IN_TEMPLATES[0].id);
          }
        }
      })
      .finally(() => {
        if (alive) setHistoryHydrated(true);
      });
    return () => {
      alive = false;
    };
    // Intentionally keyed on activeBrandId & isGuestMode so switching workspaces or logging in hydrates clean state
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeBrandId, isGuestMode]);

  // Auto-persist current chat session (24h TTL + strict brandId scope + Supabase sync)
  useEffect(() => {
    if (isGuestMode) return;
    if (!historyHydrated) return;
    if (sessionBrandId !== (activeBrandId ?? null)) return;
    if (messages.some((m) => m.role === 'assistant' && m.kind === 'thinking')) return;
    if (messages.length === 0 && !previewData && !ideationTree) return;

    const timerId = window.setTimeout(() => {
      const serializableMessages: StoredChatMessage[] = messages
        .filter(
          (m): m is Exclude<AssistantMessage, { role: 'assistant'; kind: 'thinking' }> =>
            !(m.role === 'assistant' && m.kind === 'thinking')
        )
        .map((m): StoredChatMessage => {
          if (m.role === 'user') return { id: m.id, role: 'user', text: m.text };
          if (m.kind === 'prompt') {
            return {
              id: m.id,
              role: 'assistant',
              kind: 'prompt',
              format: m.format,
              phase: 'done',
              visibleChars: m.visibleChars,
            };
          }
          return {
            id: m.id,
            role: 'assistant',
            kind: 'chat',
            text: m.text,
            payload: m.payload ?? null,
            isError: m.isError,
          };
        });

      const title = deriveChatSessionTitle(serializableMessages, previewData);
      void saveChatSession({
        id: activeSessionId,
        brandId: sessionBrandId,
        title,
        messages: serializableMessages,
        localDraft,
        previewData,
        ideationTree,
        selectedTemplateId,
        aspectRatio,
        createdAt: sessionCreatedAt,
      }).then((saved) => {
        if (saved.brandId === (activeBrandId ?? null) || (!saved.brandId && !activeBrandId)) {
          setChatHistory((prev) => [saved, ...prev.filter((s) => s.id !== saved.id)].slice(0, 20));
        }
      });
    }, 350);

    return () => window.clearTimeout(timerId);
  }, [
    historyHydrated,
    sessionBrandId,
    activeBrandId,
    activeSessionId,
    sessionCreatedAt,
    messages,
    localDraft,
    previewData,
    ideationTree,
    selectedTemplateId,
    aspectRatio,
    isGuestMode,
  ]);

  useLayoutEffect(() => {
    const container = chatScrollContainerRef.current;
    if (!container) return;
    if (messages.length === 0) {
      lastScrolledMsgCountRef.current = 0;
      return;
    }

    const isInitialOrSessionSwitch =
      !hasPositionedInitialChatRef.current ||
      lastScrolledSessionIdRef.current !== activeSessionId;

    if (isInitialOrSessionSwitch) {
      container.scrollTop = container.scrollHeight;
      hasPositionedInitialChatRef.current = true;
      lastScrolledSessionIdRef.current = activeSessionId;
      lastScrolledMsgCountRef.current = messages.length;
      return;
    }

    if (messages.length > lastScrolledMsgCountRef.current) {
      if (typeof container.scrollTo === 'function') {
        container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
      } else {
        container.scrollTop = container.scrollHeight;
      }
      lastScrolledMsgCountRef.current = messages.length;
    }
  }, [messages.length, activeSessionId, historyHydrated]);

  const selectedTemplate = useMemo(
    () => BUILT_IN_TEMPLATES.find((t) => t.id === selectedTemplateId) || BUILT_IN_TEMPLATES[0],
    [selectedTemplateId]
  );

  useEffect(() => {
    if (
      activeBrand?.defaultTemplateId &&
      BUILT_IN_TEMPLATES.some((t) => t.id === activeBrand.defaultTemplateId)
    ) {
      setSelectedTemplateId(activeBrand.defaultTemplateId);
    }
  }, [activeBrand?.id, activeBrand?.defaultTemplateId]);

  const resolvedFonts = useMemo(() => {
    if (selectedFontPreset === 'default') return undefined;
    const preset = FONT_PAIRING_PRESETS.find((p) => p.id === selectedFontPreset);
    if (preset) return { heading: preset.headingFont, body: preset.bodyFont };
    const customFont = uploadedFonts.find((f) => `uploaded:${f.family}` === selectedFontPreset);
    if (customFont) {
      return {
        heading: customFont.family,
        body: settings.typography.defaultBodyFont || 'Plus Jakarta Sans',
      };
    }
    return undefined;
  }, [selectedFontPreset, uploadedFonts, settings.typography.defaultBodyFont]);

  // Live high-res SVG slide rendering for Right Panel Preview (only rendered once a script is ready)
  const renderedPreviewSlides = useMemo(() => {
    if (!previewData) return [];

    const dims = resolveCanvasDimensions(aspectRatio);
    const headingFont =
      resolvedFonts?.heading ||
      selectedTemplate.fonts.heading ||
      settings.typography.defaultHeadingFont ||
      'Montserrat';
    const bodyFont =
      resolvedFonts?.body ||
      selectedTemplate.fonts.body ||
      settings.typography.defaultBodyFont ||
      'Plus Jakarta Sans';

    const themedInputs = applyTemplateToCanonicalSlides(previewData.slides, selectedTemplate, {
      applyThemePalette,
    });

    const previewPalette =
      applyThemePalette || !activeBrand
        ? selectedTemplate.palette
        : {
            ...selectedTemplate.palette,
            accent: activeBrand.accentColor || selectedTemplate.palette.accent,
            textPrimary: activeBrand.primaryColor || selectedTemplate.palette.textPrimary,
          };

    const builtSlides = buildSlidesFromCanonical(themedInputs, {
      width: dims.width,
      height: dims.height,
      palette: previewPalette,
      headingFont,
      bodyFont,
      themeStyle: selectedTemplate.themeStyle,
      brandName: activeBrand?.name,
      authorName: activeBrand?.handle || activeBrand?.name || 'Creator',
      projectTitle: previewData.project.title,
      deckBranding: activeDeckBranding,
    });

    return builtSlides.map((slide, idx) => ({
      slide,
      width: dims.width,
      height: dims.height,
      svgUrl: generateSlideThumbnailSvg(slide, dims.width, dims.height, 640),
      index: idx,
    }));
  }, [
    activeBrand,
    activeDeckBranding,
    aspectRatio,
    displayName,
    previewData,
    resolvedFonts,
    selectedTemplate,
    settings.typography.defaultBodyFont,
    settings.typography.defaultHeadingFont,
    applyThemePalette,
  ]);

  useEffect(() => {
    setActivePreviewIndex((cur) => Math.min(cur, Math.max(0, renderedPreviewSlides.length - 1)));
  }, [renderedPreviewSlides.length]);

  const scrollPreviewToSlide = (targetIdx: number) => {
    const total = renderedPreviewSlides.length;
    if (total === 0) return;
    const bounded = ((targetIdx % total) + total) % total;
    pendingPreviewTargetRef.current = bounded;
    userInitiatedPreviewScrollRef.current = true;
    setActivePreviewIndex(bounded);
    setSettledAnnouncement(`Slide ${bounded + 1} dari ${total}`);

    const track = previewTrackRef.current;
    const targetEl = track?.children.item(bounded) as HTMLElement | null;
    if (track && targetEl && typeof track.scrollTo === 'function') {
      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      track.scrollTo({
        left: targetEl.offsetLeft - track.offsetLeft,
        behavior: prefersReduced ? 'auto' : 'smooth',
      });
    }
  };

  const handleStepPreview = (delta: -1 | 1) => {
    const total = renderedPreviewSlides.length;
    if (total <= 1) return;
    const nextIdx =
      total >= 3
        ? (activePreviewIndex + delta + total) % total
        : Math.max(0, Math.min(total - 1, activePreviewIndex + delta));

    if (total < 3) {
      if (delta === -1 && nextIdx === 0 && document.activeElement === prevButtonRef.current) {
        nextButtonRef.current?.focus();
      } else if (delta === 1 && nextIdx === total - 1 && document.activeElement === nextButtonRef.current) {
        prevButtonRef.current?.focus();
      }
    }
    scrollPreviewToSlide(nextIdx);
  };

  // Settled scrollend / debounced scroll sync (modern-web-guidance: carousel)
  useEffect(() => {
    const track = previewTrackRef.current;
    if (!track || rightView !== 'carousel') return;

    let debounceId: number | null = null;
    const handleSettle = () => {
      const total = renderedPreviewSlides.length;
      if (total === 0) return;
      if (pendingPreviewTargetRef.current !== null) {
        pendingPreviewTargetRef.current = null;
        return;
      }
      const slideWidth = track.clientWidth || 1;
      const nearest = Math.max(0, Math.min(total - 1, Math.round(track.scrollLeft / slideWidth)));
      setActivePreviewIndex((prev) => {
        if (prev !== nearest && userInitiatedPreviewScrollRef.current) {
          setSettledAnnouncement(`Slide ${nearest + 1} dari ${total}`);
        }
        return nearest;
      });
    };

    const supportsScrollEnd = 'onscrollend' in track;

    const onScroll = () => {
      userInitiatedPreviewScrollRef.current = true;
      if (supportsScrollEnd) return;
      if (debounceId !== null) window.clearTimeout(debounceId);
      debounceId = window.setTimeout(handleSettle, 120);
    };

    track.addEventListener('scroll', onScroll, { passive: true });
    if (supportsScrollEnd) {
      track.addEventListener('scrollend', handleSettle);
    }
    return () => {
      track.removeEventListener('scroll', onScroll);
      if (supportsScrollEnd) {
        track.removeEventListener('scrollend', handleSettle);
      }
      if (debounceId !== null) window.clearTimeout(debounceId);
    };
  }, [renderedPreviewSlides.length, rightView]);

  const clearParsedPreview = () => {
    setDetectedFormat('unknown');
    setErrors([]);
    setPreviewData(null);
    setCanvaPptReady(false);
    preparedPptProjectRef.current = null;
    setCsvHeaders([]);
    setCsvRows([]);
    setTotalCsvProjects(0);
    setActivePreviewIndex(0);
  };

  const parsePasteContent = (
    text: string,
    fName?: string,
    overrideMapping?: CsvColumnMapping,
    overrideFormat?: 'auto' | 'csv' | 'txt' | 'json',
    forceScriptPanel = scriptPanelOpen
  ) => {
    const trimmed = text.trim();
    const activeMode = overrideFormat ?? formatOverride;

    if (!trimmed || !looksLikeStructuredScript(trimmed, fName, activeMode, forceScriptPanel)) {
      if (!localDraft.topic) {
        clearParsedPreview();
      }
      return;
    }

    const fmt: ImportFormat =
      activeMode !== 'auto' ? activeMode : detectImportFormat(trimmed, fName);
    setDetectedFormat(fmt);
    setCanvaPptReady(false);
    preparedPptProjectRef.current = null;

    if (fmt === 'json') {
      setCsvHeaders([]);
      const res = importJsonCarousel(trimmed);
      setErrors(res.errors);
      setPreviewData(res.data || null);
      setTotalCsvProjects(res.data ? 1 : 0);
      if (res.data) {
        const mode = detectPreviewModeFromPlatform(res.data.project.platform);
        if (mode !== 'carousel') setLivePreviewMode(mode);
        setRightView('carousel');
      }
      return;
    }

    if (fmt === 'csv') {
      const rawCsv = parseCsvRaw(trimmed);
      const map = overrideMapping || rawCsv.inferredMapping;
      setCsvHeaders(rawCsv.headers);
      setCsvRows(rawCsv.rows);
      setCsvMapping(map);

      if (rawCsv.errors.length > 0 && rawCsv.rows.length === 0) {
        setErrors(rawCsv.errors);
        setPreviewData(null);
        setTotalCsvProjects(0);
        return;
      }

      const built = buildCanonicalFromCsvRows(rawCsv.rows, map);
      setErrors([...rawCsv.errors, ...built.errors]);
      setPreviewData(built.projects[0] || null);
      setTotalCsvProjects(built.projects.length);
      if (built.projects[0]) {
        const mode = detectPreviewModeFromPlatform(built.projects[0].project.platform);
        if (mode !== 'carousel') setLivePreviewMode(mode);
        setRightView('carousel');
      }
      return;
    }

    setCsvHeaders([]);
    const txtRes = importTxtScript(trimmed);
    setErrors(txtRes.errors);
    setPreviewData(txtRes.data || null);
    setTotalCsvProjects(txtRes.data ? 1 : 0);
    if (txtRes.data) {
      const mode = detectPreviewModeFromPlatform(txtRes.data.project.platform);
      if (mode !== 'carousel') setLivePreviewMode(mode);
      setRightView('carousel');
    }
  };

  const filteredSlashCommands = useMemo(() => {
    const trimmed = rawInput.trimStart();
    if (!trimmed.startsWith('/') || trimmed.includes('\n')) return [];
    const query = trimmed.toLowerCase();
    return SLASH_COMMANDS.filter(
      (item) =>
        item.command.toLowerCase().startsWith(query) ||
        item.description.toLowerCase().includes(query.slice(1))
    );
  }, [rawInput]);

  const showSlashMenu = !slashDismissed && filteredSlashCommands.length > 0;

  const isStructuredMode = useMemo(
    () => looksLikeStructuredScript(rawInput, fileName, formatOverride, scriptPanelOpen),
    [rawInput, fileName, formatOverride, scriptPanelOpen]
  );

  const handleRawInputChange = (val: string) => {
    setFileName('');
    setSlashDismissed(false);
    setSlashIndex(0);
    setRawInput(val);
    parsePasteContent(val, undefined, undefined, formatOverride, scriptPanelOpen);
  };

  const loadSampleIntoComposer = (kind: 'csv' | 'txt') => {
    const isCsv = kind === 'csv';
    const content = isCsv ? SAMPLE_CSV_TEMPLATE : SAMPLE_TXT_TEMPLATE;
    const sampleName = isCsv ? 'sample.csv' : 'sample.txt';
    setBatchMode(false);
    setLocalDraft({});
    setScriptPanelOpen(true);
    setFormatOverride('auto');
    setFileName(sampleName);
    setSlashDismissed(true);
    setRawInput(content);
    setRightView('carousel');
    parsePasteContent(content, sampleName, undefined, 'auto', true);
    chatTextareaRef.current?.focus();
  };

  const handlePasteFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setBatchMode(false);
    setLocalDraft({});
    setScriptPanelOpen(true);
    setFileName(file.name);
    setFormatOverride('auto');
    setRawInput(text);
    setRightView('carousel');
    parsePasteContent(text, file.name, undefined, 'auto', true);
    e.target.value = '';
    chatTextareaRef.current?.focus();
  };

  const compressBioScreenshotToDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Gagal membaca file gambar screenshot.'));
      reader.onload = () => {
        const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
        if (!rawDataUrl) {
          reject(new Error('File gambar kosong.'));
          return;
        }
        const img = new Image();
        img.onerror = () => resolve(rawDataUrl);
        img.onload = () => {
          const srcW = img.width || 1;
          const srcH = img.height || 1;
          const aspectRatioHtoW = srcH / srcW;

          // If user uploads a full-screen vertical mobile screenshot (e.g. IG/TikTok/LinkedIn phone capture),
          // automatically smart-crop to the Profile + Bio header region (skip status bar notch & bottom feed grid)
          // so preview is clean and Vision OCR gets crisp, enlarged bio text.
          const isTallMobileFullScreen = aspectRatioHtoW > 1.38;
          const sy = isTallMobileFullScreen ? Math.round(srcH * 0.032) : 0;
          const sh = isTallMobileFullScreen
            ? Math.min(srcH - sy, Math.round(srcW * 1.15))
            : srcH;

          const maxDim = 1440;
          const scale = Math.min(1, maxDim / Math.max(srcW, sh));
          const outW = Math.max(1, Math.round(srcW * scale));
          const outH = Math.max(1, Math.round(sh * scale));

          const canvas = document.createElement('canvas');
          canvas.width = outW;
          canvas.height = outH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawDataUrl);
            return;
          }
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, sy, srcW, sh, 0, 0, outW, outH);
          try {
            resolve(canvas.toDataURL('image/jpeg', 0.94));
          } catch {
            resolve(rawDataUrl);
          }
        };
        img.src = rawDataUrl;
      };
      reader.readAsDataURL(file);
    });

  const handleBioScreenshotFile = async (file: File, userNotes?: string) => {
    if (!useMonetizationStore.getState().guardProFeature('bio_optimizer')) return;
    if (!file.type.startsWith('image/')) {
      pushToast({
        title: 'Format gambar tidak didukung',
        description: 'Unggah file screenshot profil (.png, .jpg, atau .webp).',
        variant: 'error',
      });
      return;
    }

    const thinkId = createMessageId('a-think');
    try {
      const dataUrl = await compressBioScreenshotToDataUrl(file);
      setBioScreenshotDataUrl(dataUrl);
      setRightView('bio');
      setAnalyzingBio(true);
      setMessages((prev) => [
        ...prev,
        {
          id: createMessageId('u'),
          role: 'user',
          text: userNotes?.trim()
            ? `[Screenshot Profil: ${file.name}] ${userNotes.trim()}`
            : `Tolong audit & optimasi bio dari screenshot profil ini (${file.name}).`,
        },
        {
          id: thinkId,
          role: 'assistant',
          kind: 'thinking',
          label: 'AI Vision sedang membaca screenshot profil & mengevaluasi bio...',
        },
      ]);

      let nextResult: BioOptimizationResult;
      let replyText: string;

      if (activeModelOption.provider !== 'prompt-only') {
        const res = await analyzeBioScreenshotWithAI({
          provider: activeModelOption.provider as CloudProviderId,
          model: activeModelOption.model,
          imageDataUrl: dataUrl,
          userNotes: userNotes?.trim() || rawInput.trim() || undefined,
        });
        nextResult = res.result;
        replyText = res.replySummary;
      } else {
        nextResult = generateLocalBioFallback(userNotes || rawInput);
        replyText =
          'Papan **Bio Optimizer** siap! Hubungkan provider AI Vision (**Gemini / OpenAI / Claude**) di **Settings → AI & Usage** agar AI bisa membaca langsung teks dari gambar screenshot profilmu. Sementara ini, struktur evaluasi awal sudah ditampilkan di kanan.';
      }

      setBioResult(nextResult);
      setActiveSavedBioId(null);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === thinkId
            ? {
                id: thinkId,
                role: 'assistant',
                kind: 'chat',
                text: replyText,
              }
            : m
        )
      );
      pushToast({
        title: 'Audit Bio Optimizer selesai',
        description: 'Lihat papan whiteboard di panel kanan.',
        variant: 'success',
      });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Gagal menganalisis screenshot profil.';
      setMessages((prev) =>
        prev.map((m) =>
          m.id === thinkId
            ? {
                id: thinkId,
                role: 'assistant',
                kind: 'chat',
                text: `Gagal menganalisis screenshot profil: ${errMsg}`,
                isError: true,
              }
            : m
        )
      );
      pushToast({
        title: 'Gagal menganalisis screenshot',
        description: errMsg,
        variant: 'error',
      });
    } finally {
      setAnalyzingBio(false);
    }
  };

  const handleRefineBioSuggestion = async (customNotes?: string) => {
    if (!bioResult) return;
    if (!useMonetizationStore.getState().guardProFeature('bio_optimizer')) return;
    if (activeModelOption.provider === 'prompt-only') {
      pushToast({
        title: 'Hubungkan AI Vision',
        description: 'Hubungkan Gemini / OpenAI / Claude di Settings untuk membuat variasi saran bio baru.',
        variant: 'info',
      });
      return;
    }

    setAnalyzingBio(true);
    try {
      const res = await analyzeBioScreenshotWithAI({
        provider: activeModelOption.provider as CloudProviderId,
        model: activeModelOption.model,
        existingResult: bioResult,
        userNotes:
          customNotes?.trim() ||
          'Buatkan alternatif bio yang lebih tajam, natural (tidak kaku seperti AI), dan makin kuat konversinya.',
      });
      setBioResult({ ...res.result, optimizedApplied: true });
      setBioScreenshotDataUrl(null);
      pushToast({
        title: 'Variasi saran bio baru diterapkan',
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Gagal memperbarui saran bio',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan.',
        variant: 'error',
      });
    } finally {
      setAnalyzingBio(false);
    }
  };

  const handlePasteChatImage = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          void handleBioScreenshotFile(file, rawInput.trim() || undefined);
          return;
        }
      }
    }
  };

  const handleDropFile = async (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (file.type.startsWith('image/')) {
      void handleBioScreenshotFile(file);
      return;
    }
    const text = await file.text();
    setBatchMode(false);
    setLocalDraft({});
    setScriptPanelOpen(true);
    setFileName(file.name);
    setFormatOverride('auto');
    setRawInput(text);
    setRightView('carousel');
    parsePasteContent(text, file.name, undefined, 'auto', true);
    chatTextareaRef.current?.focus();
  };

  const buildCurrentDeckProject = async () => {
    if (!previewData) return null;
    if (isGuestMode) {
      openAuthModal(
        'Masuk dengan Google untuk menyimpan deck ke workspace, membuka editor, atau mengekspor hasil.'
      );
      return null;
    }
    const deckQuota = await useMonetizationStore.getState().consumeDailyDeckQuota();
    if (!deckQuota.allowed) return null;
    const payload: CanonicalCarouselPayload = {
      ...previewData,
      project: {
        ...previewData.project,
        aspectRatio,
      },
    };
    const created = await createFromCanonical(payload, {
      brand: activeBrand,
      template: selectedTemplate,
      fonts: resolvedFonts,
      applyThemePalette,
      deckBranding: activeDeckBranding,
    });
    if (localDraft.topic) {
      const caption = await getPromptOnlyProvider().generateCaption(payload);
      await saveProject({
        ...created,
        caption: caption.caption,
        hashtags: caption.hashtags,
      });
    }
    return created;
  };

  const handleSaveSocialTextToDecks = async (
    payloadToSave: CanonicalCarouselPayload,
    targetMode: 'threads' | 'linkedin',
    options?: { silent?: boolean; forceNew?: boolean }
  ) => {
    if (isGuestMode) {
      if (!options?.silent) {
        openAuthModal('Masuk dengan Google untuk menyimpan konten ke Decks.');
      }
      return undefined;
    }
    const platformName = targetMode === 'threads' ? 'Threads' : 'LinkedIn';
    const normalizedPayload: CanonicalCarouselPayload = {
      ...payloadToSave,
      project: {
        ...payloadToSave.project,
        platform: platformName,
        aspectRatio,
      },
    };
    setSavingTextDeck(true);
    try {
      const existingId = options?.forceNew ? undefined : savedTextDeckIds[targetMode];
      const existingProject = existingId ? await getProjectById(existingId) : undefined;
      let savedProject: Project;

      if (existingProject) {
        savedProject = await saveProject(
          applyCanonicalPayloadToProject(existingProject, normalizedPayload)
        );
      } else {
        const textQuota = await useMonetizationStore
          .getState()
          .consumeTextPlatformGenerateQuota();
        if (!textQuota.allowed) return undefined;
        const deckQuota = await useMonetizationStore.getState().consumeDailyDeckQuota();
        if (!deckQuota.allowed) return undefined;
        savedProject = await createFromCanonical(normalizedPayload, {
          brand: activeBrand,
          template: selectedTemplate,
          fonts: resolvedFonts,
          applyThemePalette,
          deckBranding: activeDeckBranding,
        });
      }

      setSavedTextDeckIds((prev) => ({ ...prev, [targetMode]: savedProject.id }));
      if (!options?.silent) {
        pushToast({
          title: `Konten ${platformName} disimpan ke Decks`,
          description: 'Anda dapat mengeditnya kapan saja di menu Decks → Edit Teks.',
          variant: 'success',
        });
      }
      return savedProject;
    } finally {
      setSavingTextDeck(false);
    }
  };

  const syncGeneratedDeckToContentPlan = async (created: Project) => {
    if (!activeContentPlanItem) return;
    const slideScript = created.slides
      .map((s, idx) => {
        const parts = [s.headline?.trim(), s.body?.trim()].filter(Boolean);
        return parts.length > 0 ? `Slide ${idx + 1}: ${parts.join(' — ')}` : '';
      })
      .filter(Boolean)
      .join('\n');

    updatePlannedContentItem(activeContentPlanItem.id, {
      notes: slideScript,
      status: 'drafting',
      linkedProjectId: created.id,
    });
    if (activeContentPlanItem.scheduledDate) {
      await updateProjectPipeline(created.id, {
        scheduledDate: activeContentPlanItem.scheduledDate,
        pipelineStage: 'drafting',
      });
    }
  };

  const handleGenerateFromPaste = async () => {
    if (!previewData) return;
    setGenerating(true);
    try {
      const created = await buildCurrentDeckProject();
      if (!created) return;
      await syncGeneratedDeckToContentPlan(created);
      pushToast({
        title: `${created.slides.length} slide siap direview & export`,
        description: activeContentPlanItem
          ? `${created.title} • Script otomatis tersimpan ke Content Plan`
          : created.title,
        variant: 'success',
      });
      navigate(`/deck/${created.id}`);
    } finally {
      setGenerating(false);
    }
  };

  const handleGenerateAndEditInline = async () => {
    if (!previewData) return;
    setGenerating(true);
    try {
      const created = await buildCurrentDeckProject();
      if (!created) return;
      await syncGeneratedDeckToContentPlan(created);
      if (preEditorSplitRef.current === null) {
        preEditorSplitRef.current = splitRatio;
      }
      if (splitRatio > 32) {
        setSplitRatio(28);
      }
      setEmbeddedEditorProjectId(created.id);
      pushToast({
        title: `Studio Editor siap • ${created.slides.length} slide`,
        description: activeContentPlanItem
          ? 'Script otomatis tersimpan ke Content Plan. Edit langsung di panel kanan.'
          : 'Edit langsung di panel kanan: teks, layer, properti, quality check & export.',
        variant: 'success',
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleExitEmbeddedEditor = () => {
    setEmbeddedEditorProjectId(null);
    if (preEditorSplitRef.current !== null) {
      setSplitRatio(preEditorSplitRef.current);
      preEditorSplitRef.current = null;
    }
  };

  const handlePrepareCanvaPptProduction = (triggerMessage?: string) => {
    if (preparingCanvaPpt || generating) return;
    if (!useMonetizationStore.getState().guardProFeature('carousel_canva_ppt_export')) return;
    if (isGuestMode) {
      openAuthModal(
        'Masuk dengan Google untuk membuat, menyimpan, atau mengekspor versi Canva (PPTX).'
      );
      return;
    }
    const userText = triggerMessage?.trim() || 'Buatkan versi Canva (PPT editable) untuk carousel ini';
    setRawInput('');

    if (!previewData) {
      setMessages((prev) => [
        ...prev,
        { id: createMessageId('u'), role: 'user', text: userText },
        {
          id: createMessageId('a-canva-wait'),
          role: 'assistant',
          kind: 'chat',
          text: 'Belum ada draft slide yang siap diproses ke Canva. Ceritakan topik carousel kamu atau tempel script CSV/TXT dulu ya, nanti langsung aku buatkan versi Canva (PPT editable)-nya.',
        },
      ]);
      return;
    }

    const slideCount = previewData.slides.length;
    const thinkId = createMessageId('a-canva-think');
    setPreparingCanvaPpt(true);
    setCanvaPptReady(false);
    preparedPptProjectRef.current = null;

    setMessages((prev) => [
      ...prev,
      { id: createMessageId('u'), role: 'user', text: userText },
      {
        id: thinkId,
        role: 'assistant',
        kind: 'thinking',
        label: 'Menyusun layer teks, warna & tipografi untuk versi Canva (PPT editable)...',
      },
    ]);

    registerTimer(() => {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === thinkId && m.role === 'assistant' && m.kind === 'thinking'
            ? {
                ...m,
                label: `Mengonversi ${slideCount} slide menjadi format PPTX siap edit di Canva...`,
              }
            : m
        )
      );

      registerTimer(() => {
        void buildCurrentDeckProject()
          .then((built) => {
            preparedPptProjectRef.current = built;
            setCanvaPptReady(true);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === thinkId
                  ? {
                      id: thinkId,
                      role: 'assistant',
                      kind: 'chat',
                      text: `Sudah dibuatkan versi Canva dalam bentuk PPT editable (${slideCount} slide — semua teks, font, warna & elemen tetap terpisah agar bisa langsung diedit). Silakan export di tombol samping ya!\n\nSetelah file .pptx terunduh, tinggal upload ke Canva (canva.com) untuk langsung mulai mengedit setiap layernya.`,
                    }
                  : m
              )
            );
            pushToast({
              title: 'Versi Canva (PPTX) siap di-export',
              description: 'Klik tombol "Export PPTX (Canva)" di panel kanan.',
              variant: 'success',
            });
          })
          .catch((err) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === thinkId
                  ? {
                      id: thinkId,
                      role: 'assistant',
                      kind: 'chat',
                      isError: true,
                      text: `Gagal menyiapkan versi Canva (PPTX): ${err instanceof Error ? err.message : 'Terjadi kesalahan internal.'}`,
                    }
                  : m
              )
            );
          })
          .finally(() => {
            setPreparingCanvaPpt(false);
          });
      }, 850);
    }, 750);
  };

  const handleExportCanvaPptx = async () => {
    if (!previewData || exportingPptx) return;
    if (isGuestMode) {
      openAuthModal(
        'Masuk dengan Google untuk mengunduh file PPTX editable dan menyimpan deck ke workspace.'
      );
      return;
    }
    setExportingPptx(true);
    try {
      const targetProject = preparedPptProjectRef.current || (await buildCurrentDeckProject());
      if (!targetProject) return;
      preparedPptProjectRef.current = targetProject;
      const res = await exportProjectToPptx(targetProject);
      if (res.success) {
        pushToast({
          title: 'File PPTX siap upload ke Canva!',
          description: `${res.outputFilename || 'carousel-canva-editable.pptx'} terunduh — klik "Buka Canva" lalu upload file ini.`,
          variant: 'success',
        });
      }
    } catch (err) {
      pushToast({
        title: 'Export PPTX gagal',
        description: err instanceof Error ? err.message : 'Gagal membuat file PPTX.',
        variant: 'error',
      });
    } finally {
      setExportingPptx(false);
    }
  };

  const handleStartBlank = async () => {
    if (isGuestMode) {
      openAuthModal('Masuk dengan Google untuk membuat project blank baru di Decks.');
      return;
    }
    const created = await createBlankProject({
      title: 'Untitled Editorial Carousel',
      aspectRatio,
      slideCount: 5,
      fonts: resolvedFonts || selectedTemplate.fonts,
      themeStyle: selectedTemplate.themeStyle,
    });
    navigate(`/deck/${created.id}`);
  };

  const updateSkillsAndPersist = (updater: (prev: AgentSkillsState) => AgentSkillsState) => {
    setSkillsState((prev) => {
      const next = updater(prev);
      if (!isGuestMode) {
        saveAgentSkillsState(next);
      }
      return next;
    });
  };

  // AI-crafted streaming /prompt experience
  const showPromptAssistantReply = (fmt: PromptOutputFormat, userLabel = '/prompt') => {
    setBatchMode(false);
    setScriptPanelOpen(false);
    setRawInput('');
    const promptMsgId = createMessageId('a-prompt');
    const fullLength = buildInteractivePromptText(fmt, 'id').length;

    setMessages((prev) => [
      ...prev,
      { id: createMessageId('u'), role: 'user', text: userLabel },
      {
        id: promptMsgId,
        role: 'assistant',
        kind: 'prompt',
        format: fmt,
        phase: 'thinking',
        visibleChars: 0,
      },
    ]);

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      registerTimer(() => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === promptMsgId && m.role === 'assistant' && m.kind === 'prompt' && m.phase !== 'done'
              ? { ...m, phase: 'done', visibleChars: fullLength }
              : m
          )
        );
      }, 60);
      return;
    }

    registerTimer(() => {
      const steps = 6;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === promptMsgId && m.role === 'assistant' && m.kind === 'prompt' && m.phase !== 'done'
            ? { ...m, phase: 'streaming', visibleChars: Math.ceil(fullLength / steps) }
            : m
        )
      );

      for (let step = 2; step <= steps; step++) {
        registerTimer(() => {
          const isFinal = step === steps;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === promptMsgId && m.role === 'assistant' && m.kind === 'prompt' && m.phase !== 'done'
                ? {
                    ...m,
                    phase: isFinal ? 'done' : 'streaming',
                    visibleChars: isFinal ? fullLength : Math.ceil((fullLength * step) / steps),
                  }
                : m
            )
          );
        }, step * 35);
      }
    }, 220);
  };

  const updateIdeaStatusRecursive = (
    ideas: ContentIdeationTree['values'][number]['pillars'][number]['generics'][number]['specificIdeas'],
    ideaId: string,
    targetStatus?: 'ready' | 'scripted'
  ): ContentIdeationTree['values'][number]['pillars'][number]['generics'][number]['specificIdeas'] =>
    ideas.map((s) => {
      const nextSub = s.subIdeas
        ? updateIdeaStatusRecursive(s.subIdeas, ideaId, targetStatus)
        : undefined;
      if (s.id !== ideaId) {
        return nextSub ? { ...s, subIdeas: nextSub } : s;
      }
      const nextStatus = targetStatus ?? (s.status === 'scripted' ? 'ready' : 'scripted');
      return nextSub ? { ...s, status: nextStatus, subIdeas: nextSub } : { ...s, status: nextStatus };
    });

  const markIdeaScripted = useCallback((ideaId: string) => {
    setIdeationTree((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        values: prev.values.map((v) => ({
          ...v,
          pillars: v.pillars.map((p) => ({
            ...p,
            generics: p.generics.map((g) => ({
              ...g,
              specificIdeas: updateIdeaStatusRecursive(g.specificIdeas, ideaId, 'scripted'),
            })),
          })),
        })),
      };
    });
  }, []);

  const handleToggleIdeationStatus = useCallback((ideaId: string) => {
    setIdeationTree((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        values: prev.values.map((v) => ({
          ...v,
          pillars: v.pillars.map((p) => ({
            ...p,
            generics: p.generics.map((g) => ({
              ...g,
              specificIdeas: updateIdeaStatusRecursive(g.specificIdeas, ideaId),
            })),
          })),
        })),
      };
    });
  }, []);

  const serializeMessagesForStorage = useCallback((): StoredChatMessage[] => {
    return messages
      .filter(
        (m): m is Exclude<AssistantMessage, { role: 'assistant'; kind: 'thinking' }> =>
          !(m.role === 'assistant' && m.kind === 'thinking')
      )
      .map((m): StoredChatMessage => {
        if (m.role === 'user') return { id: m.id, role: 'user', text: m.text };
        if (m.kind === 'prompt') {
          return {
            id: m.id,
            role: 'assistant',
            kind: 'prompt',
            format: m.format,
            phase: 'done',
            visibleChars: m.visibleChars,
          };
        }
        return {
          id: m.id,
          role: 'assistant',
          kind: 'chat',
          text: m.text,
          payload: m.payload ?? null,
          isError: m.isError,
        };
      });
  }, [messages]);

  const handleSaveCurrentIdeation = useCallback(async () => {
    if (!ideationTree || savingIdeationBoard) return;
    if (isGuestMode) {
      openAuthModal('Masuk dengan Google untuk menyimpan Ideation Board ke library Anda.');
      return;
    }
    setSavingIdeationBoard(true);
    try {
      const saved = await saveIdeationBoard({
        id: activeIdeationBoardId || undefined,
        brandId: activeBrandId ?? null,
        title: ideationTree.mainNiche,
        tree: ideationTree,
        phasingPlan,
        chatSessionId: activeSessionId,
        chatMessages: serializeMessagesForStorage(),
      });
      setActiveIdeationBoardId(saved.id);
      pushToast({
        title: activeIdeationBoardId ? 'Ideation diperbarui' : 'Ideation disimpan ke Library',
        description: 'Buka tab Ideation kapan saja untuk melanjutkan atau mengedit lagi.',
        variant: 'success',
      });
    } catch {
      pushToast({
        title: 'Gagal menyimpan ideation',
        variant: 'error',
      });
    } finally {
      setSavingIdeationBoard(false);
    }
  }, [
    ideationTree,
    phasingPlan,
    savingIdeationBoard,
    activeIdeationBoardId,
    activeSessionId,
    serializeMessagesForStorage,
    pushToast,
    isGuestMode,
    openAuthModal,
  ]);

  // Keep already-saved ideation board synced when user drills down, updates phasing, or marks scripted
  useEffect(() => {
    if (isGuestMode || !activeIdeationBoardId || !ideationTree) return;
    const timer = window.setTimeout(() => {
      void saveIdeationBoard({
        id: activeIdeationBoardId,
        brandId: activeBrandId ?? null,
        title: ideationTree.mainNiche,
        tree: ideationTree,
        phasingPlan,
        chatSessionId: activeSessionId,
        chatMessages: serializeMessagesForStorage(),
      }).catch(() => undefined);
    }, 700);
    return () => window.clearTimeout(timer);
  }, [activeIdeationBoardId, ideationTree, phasingPlan, activeSessionId, serializeMessagesForStorage]);

  const handleToggleSelectForTimeline = useCallback((ideaId: string) => {
    setSelectedTimelineIdeaIds((prev) =>
      prev.includes(ideaId) ? prev.filter((id) => id !== ideaId) : [...prev, ideaId]
    );
  }, []);

  const handleCreatePhasingPlan = () => {
    if (!useMonetizationStore.getState().guardProFeature('ideation_phasing_timeline')) return;
    if (!ideationTree || selectedTimelineIdeaIds.length === 0) return;
    const [yStr, mStr] = phasingMonthInput.split('-');
    const year = Number(yStr) || new Date().getFullYear();
    const month = Math.min(12, Math.max(1, Number(mStr) || new Date().getMonth() + 1));
    const created = generatePhasingTimelinePlan({
      tree: ideationTree,
      selectedIdeaIds: selectedTimelineIdeaIds,
      year,
      month,
      strategy: phasingStrategy,
      preferredDays: phasingPreferredDays,
    });
    setPhasingPlan(created);
    setPhasingModalOpen(false);
    setRightView('phasing');
    pushToast({
      title: 'Content Phasing & Timeline dibuat',
      description: `${created.items.length} konten dijadwalkan untuk ${created.monthLabel}`,
      variant: 'success',
    });
  };

  const handleChangePhasingMonth = (year: number, month: number) => {
    setPhasingMonthInput(`${year}-${String(month).padStart(2, '0')}`);
    if (!ideationTree || !phasingPlan) return;
    setPhasingPlan(
      generatePhasingTimelinePlan({
        tree: ideationTree,
        selectedIdeaIds:
          selectedTimelineIdeaIds.length > 0
            ? selectedTimelineIdeaIds
            : phasingPlan.selectedIdeaIds,
        year,
        month,
        strategy: phasingPlan.strategy,
        preferredDays: phasingPlan.preferredDays,
      })
    );
  };

  const handleChangePhasingStrategy = (strategy: PhasingStrategyId) => {
    setPhasingStrategy(strategy);
    if (!ideationTree || !phasingPlan) return;
    setPhasingPlan(
      generatePhasingTimelinePlan({
        tree: ideationTree,
        selectedIdeaIds:
          selectedTimelineIdeaIds.length > 0
            ? selectedTimelineIdeaIds
            : phasingPlan.selectedIdeaIds,
        year: phasingPlan.year,
        month: phasingPlan.month,
        strategy,
        preferredDays: phasingPlan.preferredDays,
      })
    );
  };

  const handleMovePhasingItemDate = (itemId: string, targetDateIso: string) => {
    if (!ideationTree || !phasingPlan) return;
    setPhasingPlan(moveScheduledItemToDate(ideationTree, phasingPlan, itemId, targetDateIso));
  };

  const handleRemovePhasingItem = (itemId: string) => {
    if (!ideationTree || !phasingPlan) return;
    const nextPlan = removeScheduledItem(ideationTree, phasingPlan, itemId);
    setPhasingPlan(nextPlan);
    setSelectedTimelineIdeaIds(nextPlan.selectedIdeaIds);
  };

  const handleCreateScriptFromScheduledItem = (item: ScheduledContentItem) => {
    if (!ideationTree) return;
    const lineage = resolveLineageForIdea(ideationTree, item.ideaId);
    if (!lineage) return;
    handleSelectIdeaForAngles(lineage, item.platform || 'Instagram');
  };

  const handleStopGeneration = () => {
    activeTurnTokenRef.current += 1;
    clearAllTimers();
    setGenerating(false);
    setExpandingIdeation(false);
    setPreparingCanvaPpt(false);
    setMessages((prev) =>
      prev.map((m) =>
        m.role === 'assistant' && m.kind === 'thinking'
          ? {
              id: m.id,
              role: 'assistant',
              kind: 'chat',
              text: 'Proses dihentikan. Kamu bisa mengoreksi instruksi atau kirim pesan baru.',
            }
          : m
      )
    );
    pushToast({
      title: 'Proses dihentikan',
      variant: 'info',
    });
  };

  // Natural conversational AI Agent turn (strictly uses selected cloud LLM when chosen, else Built-in Agent)
  const handleConversationalChatTurn = async (
    userMessage: string,
    opts?: {
      forceScriptMode?: boolean;
      forceIdeationMode?: boolean;
      localAngleLineage?: IdeationLineage;
      localDirectScriptLineage?: IdeationLineage;
      localAnglePlatform?: string;
      localRepurposeSource?: CanonicalCarouselPayload;
      displayUserText?: string;
    }
  ) => {
    const cleanText = userMessage.trim();
    if (!cleanText) return;

    if (isGuestMode) {
      const thinkId = createMessageId('a-guest-think');
      setRawInput('');
      setGenerating(true);
      setMessages((prev) => [
        ...prev,
        {
          id: createMessageId('u'),
          role: 'user',
          text: opts?.displayUserText?.trim() || cleanText,
        },
        {
          id: thinkId,
          role: 'assistant',
          kind: 'thinking',
          label: 'Cozel sedang menyiapkan jawaban...',
        },
      ]);
      registerTimer(() => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === thinkId
              ? {
                  id: thinkId,
                  role: 'assistant',
                  kind: 'chat',
                  text: buildGuestChatReply(cleanText),
                  showLoginCta: true,
                }
              : m
          )
        );
        setGenerating(false);
      }, 320);
      return;
    }

    const turnToken = ++activeTurnTokenRef.current;

    const explicitScriptRequest =
      Boolean(opts?.forceScriptMode || opts?.localAngleLineage || opts?.localDirectScriptLineage) ||
      /\b(buatkan\s+script|generate\s+script|jadikan\s+carousel|buat(?:kan)?\s+carousel|bikin\s+carousel|revisi\s+slide|slide\s+\d+|tulis\s+thread|buatkan\s+caption|script\s+reels|naskah\s+reels)\b/i.test(
        cleanText
      );
    const shouldRefineActiveBio = Boolean(
      rightView === 'bio' &&
        bioResult &&
        !explicitScriptRequest &&
        !opts?.forceIdeationMode &&
        !/^\/ideation\b/i.test(cleanText)
    );
    const shouldMutateExistingIdeation = Boolean(
      !shouldRefineActiveBio &&
        ideationTree &&
        !explicitScriptRequest &&
        !opts?.forceIdeationMode &&
        !/^\/ideation\b/i.test(cleanText) &&
        isIdeationBoardEditIntent(cleanText, {
          isViewingIdeation: rightView === 'ideation',
        })
    );
    if (shouldMutateExistingIdeation) {
      activeLocalAngleCtxRef.current = null;
    }
    const wantsScriptGeneration =
      explicitScriptRequest ||
      (!shouldRefineActiveBio &&
        !shouldMutateExistingIdeation &&
        Boolean(activeLocalAngleCtxRef.current));
    const shouldUseIdeation = Boolean(
      !shouldRefineActiveBio &&
        (shouldMutateExistingIdeation ||
          opts?.forceIdeationMode ||
          (!wantsScriptGeneration && (ideationMode || isIdeationIntent(cleanText))))
    );

    if (shouldUseIdeation && !shouldMutateExistingIdeation) {
      setIdeationMode(true);
    }

    const thinkId = createMessageId('a-think');
    const priorTurns: AIChatTurn[] = messages
      .filter(
        (m): m is Extract<AssistantMessage, { role: 'user' } | { role: 'assistant'; kind: 'chat' }> =>
          m.role === 'user' || (m.role === 'assistant' && m.kind === 'chat' && !m.isError)
      )
      .slice(-10)
      .map((m) => ({
        role: m.role,
        content: m.text,
      }));

    const fullTurns: AIChatTurn[] = [...priorTurns, { role: 'user', content: cleanText }];

    setRawInput('');
    setGenerating(true);
    setMessages((prev) => [
      ...prev,
      {
        id: createMessageId('u'),
        role: 'user',
        text: opts?.displayUserText?.trim() || cleanText,
      },
      {
        id: thinkId,
        role: 'assistant',
        kind: 'thinking',
        label: shouldMutateExistingIdeation
          ? 'Memperbarui bagan Content Ideation...'
          : shouldUseIdeation
            ? 'Cozel Ideation Engine sedang menyusun strategi...'
            : 'Cozel Agent is Typing ....',
      },
    ]);

    try {
      let replyText = '';
      let payload: CanonicalCarouselPayload | null = null;
      let clarifyQuestions: ClarifyQuestionItem[] | undefined;
      let isError = false;

      if (shouldRefineActiveBio && bioResult) {
        if (activeModelOption.provider !== 'prompt-only') {
          try {
            setAnalyzingBio(true);
            const res = await analyzeBioScreenshotWithAI({
              provider: activeModelOption.provider as CloudProviderId,
              model: activeModelOption.model,
              existingResult: bioResult,
              userNotes: cleanText,
            });
            setBioResult({ ...res.result, optimizedApplied: true });
            setBioScreenshotDataUrl(null);
            replyText = res.replySummary;
          } catch (err) {
            isError = true;
            replyText = `Gagal memperbarui optimasi bio: ${err instanceof Error ? err.message : 'Unknown error'}`;
          } finally {
            setAnalyzingBio(false);
          }
        } else {
          replyText =
            'Hubungkan provider AI (Gemini / OpenAI / Claude) di **Settings → AI & Usage** agar saya bisa merevisi bio kamu secara langsung sesuai arahan chat.';
        }
      } else if (shouldMutateExistingIdeation && ideationTree) {
        if (activeModelOption.provider !== 'prompt-only') {
          const provider = AI_PROVIDER_REGISTRY[activeModelOption.provider];
          if (!provider.chat) {
            isError = true;
            replyText = `Model ${activeModelOption.label} tidak mendukung mode chat langsung. Pilih model lain atau gunakan Cozel Agent.`;
          } else {
            try {
              const mutationPrompt = buildIdeationMutationSystemPrompt({
                existingTree: ideationTree,
                skills: skillsState.skills,
                customWritingStyle: resolveEffectiveWritingStyle(
                  activeBrand,
                  skillsState.customWritingStyle
                ),
                creatorName: displayName,
                roleId: activeRoleId,
                activeBrand,
              });
              const rawReply = await provider.chat(fullTurns, mutationPrompt, activeModelOption.model);
              if (activeTurnTokenRef.current !== turnToken) return;

              const patchResult = applyIdeationPatchFromReply(ideationTree, rawReply);
              replyText = patchResult.cleanReplyText;

              if (patchResult.applied) {
                let nextTree = patchResult.updatedTree;
                setIdeationTree(nextTree);
                setRightView('ideation');

                // Auto-expand specific ideas for any newly added pillars that are under-filled
                if (patchResult.addedPillarIds.length > 0) {
                  const newUnderFilled: Array<{
                    value: (typeof nextTree.values)[number];
                    pillar: (typeof nextTree.values)[number]['pillars'][number];
                  }> = [];
                  for (const val of nextTree.values) {
                    for (const pil of val.pillars) {
                      if (
                        patchResult.addedPillarIds.includes(pil.id) &&
                        pil.generics.some(
                          (g) => g.specificIdeas.length < nextTree.targetCounts.specificsPerGeneric
                        )
                      ) {
                        newUnderFilled.push({ value: val, pillar: pil });
                      }
                    }
                  }

                  if (newUnderFilled.length > 0) {
                    setExpandingIdeation(true);
                    setMessages((prev) =>
                      prev.map((m) =>
                        m.id === thinkId && m.role === 'assistant' && m.kind === 'thinking'
                          ? {
                              ...m,
                              label: 'Melengkapi ide spesifik pada pillar baru di bagan...',
                            }
                          : m
                      )
                    );
                    try {
                      for (const item of newUnderFilled) {
                        if (activeTurnTokenRef.current !== turnToken) return;
                        const expandPrompt = buildSpecificExpansionPrompt(
                          nextTree,
                          item.value,
                          item.pillar,
                          nextTree.targetCounts.specificsPerGeneric
                        );
                        const expandReply = await provider.chat(
                          [{ role: 'user', content: expandPrompt }],
                          mutationPrompt,
                          activeModelOption.model
                        );
                        if (activeTurnTokenRef.current !== turnToken) return;
                        nextTree = mergeExpandedSpecifics(nextTree, item.pillar.id, expandReply);
                        setIdeationTree(nextTree);
                      }
                    } catch {
                      // Keep added pillar even if expansion hits rate limit
                    } finally {
                      if (activeTurnTokenRef.current === turnToken) {
                        setExpandingIdeation(false);
                      }
                    }
                  }
                }

                const audit = computeIdeationAudit(nextTree);
                const oldAudit = computeIdeationAudit(ideationTree);
                const deltaParts: string[] = [];
                if (patchResult.summary.addedValues > 0) {
                  deltaParts.push(`+${patchResult.summary.addedValues} Value`);
                }
                if (patchResult.summary.addedPillars > 0) {
                  deltaParts.push(`+${patchResult.summary.addedPillars} Pillar`);
                }
                if (patchResult.summary.addedGenerics > 0) {
                  deltaParts.push(`+${patchResult.summary.addedGenerics} Generic`);
                }
                const totalNewIdeas = Math.max(
                  patchResult.summary.addedIdeas,
                  audit.specificsCount - oldAudit.specificsCount
                );
                if (totalNewIdeas > 0) {
                  deltaParts.push(`+${totalNewIdeas} Specific Ideas`);
                }
                if (patchResult.summary.renamedPillars > 0) {
                  deltaParts.push(`${patchResult.summary.renamedPillars} Pillar diubah`);
                }
                if (patchResult.summary.removedPillars > 0) {
                  deltaParts.push(`-${patchResult.summary.removedPillars} Pillar dihapus`);
                }

                const deltaLabel = deltaParts.length > 0 ? ` (${deltaParts.join(', ')})` : '';
                replyText = `${replyText}\n\n**Bagan Ideation Diperbarui${deltaLabel}:** ${audit.valuesCount} Content Value • **${audit.pillarsCount} Pillar** • ${audit.genericsCount} Generic • **${audit.specificsCount} Specific Content** di tab **Content Ideation** sebelah kanan.`;
              }
            } catch (err) {
              if (activeTurnTokenRef.current !== turnToken) return;
              isError = true;
              const errMsg = err instanceof Error ? err.message : 'Koneksi ke model AI gagal.';
              replyText = `Gagal memperbarui bagan ideation dari ${activeModelOption.label}: ${errMsg}`;
            }
          }
        } else {
          await new Promise<void>((resolve) => {
            registerTimer(resolve, 600);
          });
          if (activeTurnTokenRef.current !== turnToken) return;
          const localMutation = applyLocalIdeationMutation(ideationTree, cleanText);
          replyText = localMutation.replyText;
          if (localMutation.addedPillars > 0) {
            setIdeationTree(localMutation.updatedTree);
            setRightView('ideation');
          }
        }
      } else if (shouldUseIdeation) {
        if (!ideationTree) {
          const ideationQuota = await useMonetizationStore.getState().consumeIdeationCreateQuota();
          if (!ideationQuota.allowed) {
            setGenerating(false);
            return;
          }
        }
        if (activeModelOption.provider !== 'prompt-only') {
          const provider = AI_PROVIDER_REGISTRY[activeModelOption.provider];
          if (!provider.chat) {
            isError = true;
            replyText = `Model ${activeModelOption.label} tidak mendukung mode chat langsung. Pilih model lain atau gunakan Cozel Agent.`;
          } else {
            try {
              const ideationPrompt = buildIdeationSystemPrompt({
                skills: skillsState.skills,
                customWritingStyle: resolveEffectiveWritingStyle(
                  activeBrand,
                  skillsState.customWritingStyle
                ),
                creatorName: displayName,
                roleId: activeRoleId,
                activeBrand,
              });
              const rawReply = await provider.chat(fullTurns, ideationPrompt, activeModelOption.model);
              if (activeTurnTokenRef.current !== turnToken) return;
              const extracted = extractIdeationTreeFromReply(rawReply);
              replyText = extracted.cleanReplyText;
              clarifyQuestions =
                extracted.clarifyQuestions.length > 0 ? extracted.clarifyQuestions : undefined;

              if (extracted.ideationTree) {
                let nextTree = extracted.ideationTree;
                if (extracted.wasTruncated) {
                  nextTree = completeMissingIdeationBranches(nextTree, {
                    fillFallbackSpecifics: false,
                  });
                }
                setIdeationTree(nextTree);
                setRightView('ideation');

                const underFilledPillars: Array<{
                  value: (typeof nextTree.values)[number];
                  pillar: (typeof nextTree.values)[number]['pillars'][number];
                }> = [];
                for (const val of nextTree.values) {
                  for (const pil of val.pillars) {
                    if (
                      pil.generics.some(
                        (g) => g.specificIdeas.length < nextTree.targetCounts.specificsPerGeneric
                      )
                    ) {
                      underFilledPillars.push({ value: val, pillar: pil });
                    }
                  }
                }

                if (underFilledPillars.length > 0 && computeIdeationAudit(nextTree).specificsCount < 100) {
                  setExpandingIdeation(true);
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === thinkId && m.role === 'assistant' && m.kind === 'thinking'
                        ? {
                            ...m,
                            label: 'Melengkapi 100+ ide spesifik ke papan Content Ideation...',
                          }
                        : m
                    )
                  );
                  try {
                    for (const item of underFilledPillars) {
                      if (activeTurnTokenRef.current !== turnToken) return;
                      const expandPrompt = buildSpecificExpansionPrompt(
                        nextTree,
                        item.value,
                        item.pillar,
                        nextTree.targetCounts.specificsPerGeneric
                      );
                      const expandReply = await provider.chat(
                        [{ role: 'user', content: expandPrompt }],
                        ideationPrompt,
                        activeModelOption.model
                      );
                      if (activeTurnTokenRef.current !== turnToken) return;
                      nextTree = mergeExpandedSpecifics(nextTree, item.pillar.id, expandReply);
                      setIdeationTree(nextTree);
                    }
                  } catch {
                    // Keep the generated partial tree if incremental expansion hits rate limit
                  } finally {
                    if (activeTurnTokenRef.current === turnToken) {
                      setExpandingIdeation(false);
                    }
                  }
                }

                if (computeIdeationAudit(nextTree).specificsCount < 100) {
                  nextTree = completeMissingIdeationBranches(nextTree, {
                    fillFallbackSpecifics: true,
                  });
                  setIdeationTree(nextTree);
                }

                const audit = computeIdeationAudit(nextTree);
                const truncatedNote = extracted.wasTruncated
                  ? '\n\n_Catatan: Respons model AI terpotong batas panjang output, lalu otomatis dipulihkan dan dilengkapi agar peta 100+ ide tampil utuh di panel kanan._'
                  : '';
                replyText = `${replyText}${truncatedNote}\n\n**Audit Bagan Ideation (${nextTree.planId}):** ${audit.valuesCount} Content Value • ${audit.pillarsCount} Pillar • ${audit.genericsCount} Generic • **${audit.specificsCount} Specific Content** unik siap diklik di tab **Content Ideation** sebelah kanan.`;
                setIdeationMode(false);
                clarifyQuestions = undefined;
              }
            } catch (err) {
              if (activeTurnTokenRef.current !== turnToken) return;
              isError = true;
              const errMsg = err instanceof Error ? err.message : 'Koneksi ke model AI gagal.';
              replyText = `Gagal mendapatkan respons dari ${activeModelOption.label}: ${errMsg}\n\nPastikan API Key & kuota/billing provider aktif di Settings, atau ganti ke model lain yang terhubung.`;
            }
          }
        } else {
          await new Promise<void>((resolve) => {
            registerTimer(resolve, 700);
          });
          if (activeTurnTokenRef.current !== turnToken) return;
          const localIdeation = runLocalIdeationTurn({
            userMessage: cleanText,
            existingTree: ideationTree,
          });
          replyText = localIdeation.replyText;
          clarifyQuestions = localIdeation.clarifyQuestions;
          if (localIdeation.ideationTree) {
            setIdeationTree(localIdeation.ideationTree);
            setRightView('ideation');
            setIdeationMode(false);
          }
        }
      } else if (activeModelOption.provider !== 'prompt-only') {
        const provider = AI_PROVIDER_REGISTRY[activeModelOption.provider];
        if (!provider.chat) {
          isError = true;
          replyText = `Model ${activeModelOption.label} tidak mendukung mode chat langsung. Pilih model lain atau gunakan Cozel Agent.`;
        } else {
          try {
            const systemPrompt = buildCarouselAgentSystemPrompt({
              skills: skillsState.skills,
              customWritingStyle: resolveEffectiveWritingStyle(
                activeBrand,
                skillsState.customWritingStyle
              ),
              creatorName: displayName,
              roleId: activeRoleId,
              userContextText: cleanText,
              targetPreviewMode: opts?.localAnglePlatform
                ? detectPreviewModeFromPlatform(opts.localAnglePlatform)
                : livePreviewMode,
              userProfile: settings.userProfile,
              activeBrand,
            });
            const rawReply = await provider.chat(fullTurns, systemPrompt, activeModelOption.model);
            if (activeTurnTokenRef.current !== turnToken) return;
            const extracted = extractAgentReplyAndCarousel(rawReply);
            replyText = extracted.cleanReplyText;
            payload = extracted.carouselPayload;
            clarifyQuestions =
              extracted.clarifyQuestions.length > 0 ? extracted.clarifyQuestions : undefined;
          } catch (err) {
            if (activeTurnTokenRef.current !== turnToken) return;
            isError = true;
            const errMsg = err instanceof Error ? err.message : 'Koneksi ke model AI gagal.';
            replyText = `Gagal mendapatkan respons dari ${activeModelOption.label}: ${errMsg}\n\nPastikan API Key & kuota/billing provider aktif di Settings, atau ganti ke model lain yang terhubung.`;
            payload = null;
          }
        }
      } else if (opts?.localAngleLineage) {
        const platform = opts.localAnglePlatform || 'Instagram';
        const { value, pillar, generic, idea } = opts.localAngleLineage;
        activeLocalAngleCtxRef.current = {
          topic: idea.title,
          platform,
          summary: `Pillar: ${pillar.name} | Value: ${value.name} (${idea.primaryFunnel}) | Generic: ${generic.name}`,
        };
        replyText = `Siap! Aku sudah membaca alur penuh ide **${idea.id}** (${value.name} / ${idea.primaryFunnel} -> ${pillar.name} -> ${generic.name}).\n\nPilih **Angle** strategis dan jumlah slide di bawah untuk **${platform}**, nanti script langsung kugenerate ke Live Preview:`;
        clarifyQuestions = buildLocalAnglesForTopic(idea.title, platform);
      } else {
        let localInputText = cleanText;
        if (opts?.localDirectScriptLineage) {
          const { pillar, idea, value } = opts.localDirectScriptLineage;
          const plat = opts.localAnglePlatform || 'Instagram';
          localInputText = `Topik baru: ${idea.title}. Pillar: ${pillar.name}. Objective: ${value.name} ${idea.primaryFunnel}. Platform: ${plat} 7 slide. Angle: ${idea.angle || 'Problem-Solution'}. Langsung buatkan script sekarang`;
        } else if (activeLocalAngleCtxRef.current) {
          const ctx = activeLocalAngleCtxRef.current;
          activeLocalAngleCtxRef.current = null;
          localInputText = `Topik baru: ${ctx.topic}. ${ctx.summary}. Platform: ${ctx.platform}. ${cleanText}. Langsung buatkan script sekarang`;
        } else if (opts?.localRepurposeSource && opts?.localAnglePlatform) {
          const src = opts.localRepurposeSource;
          const summaryPoints = src.slides
            .map((s) => slideToNaturalText(s).replace(/\n+/g, ' '))
            .filter(Boolean)
            .slice(0, 3)
            .join(' | ')
            .slice(0, 260);
          localInputText = `Topik baru: ${src.project.title}. Platform: ${opts.localAnglePlatform}. Fokus: ${summaryPoints}. Langsung buatkan sekarang`;
        }

        const localRes = await runLocalConversationalTurn({
          userMessage: localInputText,
          draft: localDraft,
          customWritingStyle: skillsState.customWritingStyle,
          creatorName: displayName,
          roleId: activeRoleId,
          userProfile: settings.userProfile,
        });
        if (activeTurnTokenRef.current !== turnToken) return;
        setLocalDraft(localRes.nextDraft);
        replyText = localRes.replyText;
        payload = localRes.carouselPayload;
        clarifyQuestions =
          localRes.clarifyQuestions && localRes.clarifyQuestions.length > 0
            ? localRes.clarifyQuestions
            : undefined;
      }

      if (activeTurnTokenRef.current !== turnToken) return;

      if (payload) {
        const finalPayload: CanonicalCarouselPayload = {
          ...payload,
          project: {
            ...payload.project,
            aspectRatio,
          },
        };
        setDetectedFormat('unknown');
        setErrors([]);
        setPreviewData(finalPayload);
        setCanvaPptReady(false);
        preparedPptProjectRef.current = null;
        setEmbeddedEditorProjectId(null);
        setActivePreviewIndex(0);
        const detectedMode = detectPreviewModeFromPlatform(finalPayload.project.platform);
        setLivePreviewMode(detectedMode);
        setRightView('carousel');
        payload = finalPayload;
        clarifyQuestions = undefined;
        if (detectedMode === 'threads' || detectedMode === 'linkedin') {
          void handleSaveSocialTextToDecks(finalPayload, detectedMode, {
            silent: true,
            forceNew: true,
          });
        } else {
          setSavedTextDeckIds({});
        }
        if (activeIdeationIdeaIdRef.current) {
          markIdeaScripted(activeIdeationIdeaIdRef.current);
          activeIdeationIdeaIdRef.current = null;
        }
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id === thinkId
            ? {
                id: thinkId,
                role: 'assistant',
                kind: 'chat',
                text: replyText,
                payload,
                clarifyQuestions,
                isError,
              }
            : m
        )
      );
    } finally {
      if (activeTurnTokenRef.current === turnToken) {
        setGenerating(false);
      }
    }
  };

  const handleSelectIdeaForAngles = (lineage: IdeationLineage, platform: string) => {
    activeIdeationIdeaIdRef.current = lineage.idea.id;
    setIdeationMode(false);
    setLivePreviewMode(detectPreviewModeFromPlatform(platform));
    const prompt = buildLineagePromptForScript(lineage, { platform, mode: 'angles' });
    void handleConversationalChatTurn(prompt, {
      forceScriptMode: true,
      localAngleLineage: lineage,
      localAnglePlatform: platform,
      displayUserText: `Pilih angle ${platform} untuk ide "${lineage.idea.title}" (${lineage.idea.id}).`,
    });
  };

  const handleSelectIdeaDirectScript = (lineage: IdeationLineage, platform: string) => {
    activeIdeationIdeaIdRef.current = lineage.idea.id;
    setIdeationMode(false);
    activeLocalAngleCtxRef.current = null;
    setLivePreviewMode(detectPreviewModeFromPlatform(platform));
    const prompt = buildLineagePromptForScript(lineage, { platform, mode: 'direct-script' });
    void handleConversationalChatTurn(prompt, {
      forceScriptMode: true,
      localDirectScriptLineage: lineage,
      localAnglePlatform: platform,
      displayUserText: `Buatkan konten ${platform} untuk ide "${lineage.idea.title}" (${lineage.idea.id}).`,
    });
  };

  const handleRepurposePayload = (
    sourcePayload: CanonicalCarouselPayload,
    targetPlatform: 'Threads' | 'LinkedIn' | 'Instagram'
  ) => {
    if (generating) return;
    setIdeationMode(false);
    activeLocalAngleCtxRef.current = null;
    setLivePreviewMode(detectPreviewModeFromPlatform(targetPlatform));
    const prompt = buildRepurposePromptForPlatform(sourcePayload, targetPlatform);
    const shortTarget =
      targetPlatform === 'Threads'
        ? 'konten Threads'
        : targetPlatform === 'LinkedIn'
          ? 'konten LinkedIn'
          : 'konten Carousel';
    void handleConversationalChatTurn(prompt, {
      forceScriptMode: true,
      localAnglePlatform: targetPlatform,
      localRepurposeSource: sourcePayload,
      displayUserText: `Ubah materi "${sourcePayload.project.title}" menjadi ${shortTarget}.`,
    });
  };

  // Auto-run Cozel Assistant when opened from Content Plan "Buat Script" button (?planId=...)
  useEffect(() => {
    if (!urlPlanId || triggeredPlanIdRef.current === urlPlanId) return;
    const planItem = getPlannedContentItemById(urlPlanId);
    if (!planItem) return;

    triggeredPlanIdRef.current = urlPlanId;
    setActiveContentPlanItem(planItem);
    setIdeationMode(false);
    setRightView('carousel');
    const platformLabel = /threads/i.test(planItem.format)
      ? 'Threads'
      : /linkedin/i.test(planItem.format)
        ? 'LinkedIn'
        : 'Instagram';
    setLivePreviewMode(detectPreviewModeFromPlatform(platformLabel));
    setSearchParams({}, { replace: true });

    const prompt = [
      `Buatkan script konten ${planItem.format || platformLabel} untuk ide: "${planItem.title}".`,
      planItem.pillar ? `Pillar: ${planItem.pillar}.` : '',
      planItem.funnel ? `Funnel: ${planItem.funnel}.` : '',
      planItem.genericTopic ? `Topik: ${planItem.genericTopic}.` : '',
      'Langsung susun script lengkap slide-by-slide yang siap diproduksi.',
    ]
      .filter(Boolean)
      .join(' ');

    void handleConversationalChatTurn(prompt, {
      forceScriptMode: true,
      localAnglePlatform: platformLabel,
      displayUserText: `Buatkan script ${planItem.format || platformLabel}: "${planItem.title}"`,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlPlanId]);

  // Conversational onboarding inside Cozel Assistant chat stream (steps 1 -> 3 before ignition splash)
  const startAssistantIntroInChat = () => {
    if (generating) return;
    const thinkIntroId = createMessageId('a-intro-think');

    setGenerating(true);
    setMessages((prev) => [
      ...prev,
      { id: createMessageId('u'), role: 'user', text: 'Mulai Assistant' },
      {
        id: thinkIntroId,
        role: 'assistant',
        kind: 'thinking',
        label: 'Cozel Assistant sedang menyiapkan perkenalan...',
      },
    ]);

    registerTimer(() => {
      const thinkCardId = createMessageId('a-profile-card-think');
      const introText = [
        `Halo! Kenalin, aku **Cozel Assistant** — **aku adalah sahabat anak socmed yang dibuat oleh Kak Dinur**.`,
        ``,
        `Aku bakal nemenin kamu mulai dari riset ide, nulis script Carousel, Threads, hingga LinkedIn yang siap pakai.`,
        ``,
        `Sebelum aku mulai memanggil namamu dan menjelaskan fitur-fitur terbaruku, kita kenalan dulu sebentar yuk!`,
      ].join('\n');

      setMessages((prev) => [
        ...prev.map((m) =>
          m.id === thinkIntroId
            ? {
                id: thinkIntroId,
                role: 'assistant' as const,
                kind: 'chat' as const,
                text: introText,
              }
            : m
        ),
        {
          id: thinkCardId,
          role: 'assistant' as const,
          kind: 'thinking' as const,
          label: 'Menyiapkan kartu perkenalan...',
        },
      ]);

      registerTimer(() => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === thinkCardId
              ? {
                  id: thinkCardId,
                  role: 'assistant' as const,
                  kind: 'chat' as const,
                  text: '',
                  introCard: 'profile' as const,
                  introCardSubmitted: false,
                }
              : m
          )
        );
        setGenerating(false);
      }, 900);
    }, 1100);
  };

  const handleIntroProfileSubmitted = (msgId: string, profile: IntroUserProfileDraft) => {
    setIntroProfileDraft(profile);
    void updateSettings({
      displayName: profile.nickname,
      userProfile: {
        nickname: profile.nickname,
        jobRole: profile.jobRole,
        goals: profile.goals,
      },
    });

    const thinkGreetId = createMessageId('a-greet-think');
    const highlights = getLatestCozelFeatureHighlights();
    const featureBullets = highlights
      .map((item, idx) => `${idx + 1}. **${item.title}** — ${item.description}`)
      .join('\n');
    const userSummary = `Namaku ${profile.nickname}. Sekarang pekerjaanku sebagai ${profile.jobRole}, dan tujuanku memakai Cozel untuk: ${profile.goals.join(', ')}.`;

    setGenerating(true);
    setMessages((prev) => [
      ...prev.map((item) =>
        item.id === msgId && item.role === 'assistant' && item.kind === 'chat'
          ? { ...item, introCardSubmitted: true }
          : item
      ),
      { id: createMessageId('u'), role: 'user', text: userSummary },
      {
        id: thinkGreetId,
        role: 'assistant',
        kind: 'thinking',
        label: `Mengingat profil ${profile.nickname}...`,
      },
    ]);

    registerTimer(() => {
      const thinkApiId = createMessageId('a-api-think');
      const greetAndFeaturesText = [
        `Halo **${profile.nickname}**! Senang banget akhirnya kenalan sama kamu.`,
        `Mulai sekarang aku bakal panggil kamu **${profile.nickname}** dan sesuaikan semua ide & script untuk peran **${profile.jobRole}**.`,
        ``,
        `**Ini dia fitur terbaru yang sudah aktif & bisa langsung kamu pakai:**`,
        featureBullets,
      ].join('\n');

      setMessages((prev) => [
        ...prev.map((m) =>
          m.id === thinkGreetId
            ? {
                id: thinkGreetId,
                role: 'assistant' as const,
                kind: 'chat' as const,
                text: greetAndFeaturesText,
              }
            : m
        ),
        {
          id: thinkApiId,
          role: 'assistant' as const,
          kind: 'thinking' as const,
          label: 'Menyiapkan panduan API Token...',
        },
      ]);

      registerTimer(() => {
        const apiGuideText = [
          `Satu langkah terakhir sebelum kita nyalakan penuh Cozel Assistant: kamu bisa menghubungkan **API Token AI** pilihanmu (Gemini, Groq, OpenRouter, OpenAI, DeepSeek, dll.) supaya respons lebih kencang.`,
          `Kalau bingung dapat token gratis di mana, cek **https://tokengratis.id/** lewat kartu di bawah — atau kalau mau langsung mulai sekarang, tinggal klik **Lewati dulu** ya!`,
        ].join('\n');

        setMessages((prev) =>
          prev.map((m) =>
            m.id === thinkApiId
              ? {
                  id: thinkApiId,
                  role: 'assistant' as const,
                  kind: 'chat' as const,
                  text: apiGuideText,
                  introCard: 'api-setup' as const,
                  introCardSubmitted: false,
                }
              : m
          )
        );
        setGenerating(false);
      }, 1100);
    }, 1200);
  };

  const handleIntroApiSetupDone = (msgId: string) => {
    setMessages((prev) =>
      prev.map((item) =>
        item.id === msgId && item.role === 'assistant' && item.kind === 'chat'
          ? { ...item, introCardSubmitted: true }
          : item
      )
    );
    setAssistantIntroOpen(true);
  };

  const handleStarterGuideChoice = (choice: 'carousel' | 'threads' | 'linkedin' | 'ideation') => {
    if (generating) return;
    const activeName =
      introProfileDraft?.nickname || settings.userProfile?.nickname || displayName || 'Creator';

    setBatchMode(false);
    if (choice === 'ideation') {
      setIdeationMode(true);
      setRightView('ideation');
    } else {
      setIdeationMode(false);
      setRightView('carousel');
      setLivePreviewMode(choice);
    }

    const guideConfig: Record<
      'carousel' | 'threads' | 'linkedin' | 'ideation',
      {
        userText: string;
        guideText: string;
        examplePrompt: string;
        shortcut: { command: string; label: string };
      }
    > = {
      carousel: {
        userText: 'Aku mau bikin Carousel Instagram',
        guideText: [
          `Siap, **${activeName}**! Panel kanan sudah kuatur ke mode **Live Preview Carousel**. Ini langkah awalnya:`,
          ``,
          `1. Tulis **topik**, **target audiens**, dan **jumlah slide / tujuan konten** langsung di kotak chat bawah (atau klik **/brief** biar aku pandu tanya-jawab).`,
          `2. Script tiap slide bakal langsung muncul di panel **Live Preview Carousel** sebelah kanan — kamu juga bisa ganti tema warna & font di atasnya.`,
          `3. Kalau sudah pas, klik **Simpan ke Decks** atau **Edit di Canvas Editor** untuk poles visual & export PNG/PPTX.`,
        ].join('\n'),
        examplePrompt:
          'Buatkan carousel Instagram 7 slide tentang kesalahan umum pemula saat mengelola konten brand di media sosial, gaya santai dan praktis',
        shortcut: { command: '/brief', label: 'Mulai Diskusi Terpandu (/brief)' },
      },
      threads: {
        userText: 'Aku mau bikin konten Threads',
        guideText: [
          `Mantap, **${activeName}**! Panel kanan sudah kuatur ke mode **Live Preview Threads**. Begini cara mulainya:`,
          ``,
          `1. Tulis **topik atau opini** yang mau dibahas beserta **gaya bahasanya** (misalnya santai aku-kamu, storytelling, atau opini tajam) di kotak chat bawah.`,
          `2. Aku otomatis memecahnya menjadi **3–5 cabang post berantai** (maksimal 500 karakter per cabang) di panel **Live Preview Threads** sebelah kanan.`,
          `3. Kamu bisa langsung edit per kartu cabang, klik **Salin Semua** siap tempel, atau simpan ke tab **Threads** di menu **Decks**.`,
        ].join('\n'),
        examplePrompt:
          'Buatkan konten Threads 4 cabang tentang kenapa konten bagus kadang sepi views dan cara memperbaikinya, gaya obrolan santai aku-kamu',
        shortcut: { command: '/brief', label: 'Mulai Diskusi Terpandu (/brief)' },
      },
      linkedin: {
        userText: 'Aku mau bikin post LinkedIn',
        guideText: [
          `Oke, **${activeName}**! Panel kanan sudah kuatur ke mode **Live Preview LinkedIn**. Ini langkah awalnya:`,
          ``,
          `1. Tulis **topik / pengalaman kerja**, **insight utama**, dan **audiens profesional** yang ingin disasar di kotak chat bawah.`,
          `2. Aku susun dengan **hook 2 baris pembuka** sebelum lipatan \`...selengkapnya\` + isi terstruktur & CTA diskusi di panel **Live Preview LinkedIn** sebelah kanan.`,
          `3. Kamu bisa langsung edit teksnya, pantau jumlah kata, salin siap posting, atau simpan ke tab **LinkedIn** di menu **Decks**.`,
        ].join('\n'),
        examplePrompt:
          'Buatkan post LinkedIn tentang 3 pelajaran penting membangun sistem konten yang konsisten untuk tim social media & founder',
        shortcut: { command: '/brief', label: 'Mulai Diskusi Terpandu (/brief)' },
      },
      ideation: {
        userText: 'Aku mau riset 100+ ide konten & timeline',
        guideText: [
          `Gas, **${activeName}**! Panel kanan sudah kubuka ke papan **Content Ideation 100+ Ide**. Begini langkah awalnya:`,
          ``,
          `1. Tulis **niche / bisnis**, **target audiens**, dan **value utama brand** kamu di kotak chat bawah — atau klik tombol **/ideation** di bawah untuk isi form 4 langkah cepat.`,
          `2. Aku akan menyusun bagan pohon **Content Ideation** (Niche → Pillar → **100+ ide spesifik**) yang bisa kamu klik lagi untuk dipecah lebih dalam.`,
          `3. Pilih ide favoritmu lalu klik **Susun Phasing & Timeline** untuk membuat jadwal mingguan Week 1–5 lengkap dengan export **PDF HD**.`,
        ].join('\n'),
        examplePrompt:
          'Buatkan bagan Content Ideation untuk bisnis produk lokal target pekerja kantoran usia 22-35 tahun',
        shortcut: { command: '/ideation', label: 'Buka Panduan /ideation' },
      },
    };

    const chosen = guideConfig[choice];
    const thinkId = createMessageId('a-starter-think');

    setGenerating(true);
    setMessages((prev) => [
      ...prev,
      { id: createMessageId('u'), role: 'user', text: chosen.userText },
      {
        id: thinkId,
        role: 'assistant',
        kind: 'thinking',
        label: 'Menyiapkan panduan langkah awal...',
      },
    ]);

    registerTimer(() => {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === thinkId
            ? {
                id: thinkId,
                role: 'assistant' as const,
                kind: 'chat' as const,
                text: chosen.guideText,
                starterExamplePrompt: chosen.examplePrompt,
                starterSlashShortcut: chosen.shortcut,
              }
            : m
        )
      );
      setGenerating(false);
      chatTextareaRef.current?.focus();
    }, 650);
  };

  const handleDrillDownIdea = async (lineage: IdeationLineage) => {
    if (generating || expandingIdeation) return;
    const turnToken = ++activeTurnTokenRef.current;
    const thinkId = createMessageId('a-drill');
    const userPromptText = `Spesifikkan lagi topik "${lineage.idea.title}" (${lineage.idea.id}) menjadi beberapa turunan konten mikro-spesifik.`;

    setGenerating(true);
    setExpandingIdeation(true);
    setMessages((prev) => [
      ...prev,
      { id: createMessageId('u'), role: 'user', text: userPromptText },
      {
        id: thinkId,
        role: 'assistant',
        kind: 'thinking',
        label: 'Cozel Ideation Engine sedang memecah topik menjadi cabang spesifik baru...',
      },
    ]);

    try {
      let newSubIdeas = [] as ReturnType<typeof generateLocalDrillDownSubIdeas>;

      if (activeModelOption.provider !== 'prompt-only') {
        const provider = AI_PROVIDER_REGISTRY[activeModelOption.provider];
        if (provider.chat) {
          try {
            const ideationPrompt = buildIdeationSystemPrompt({
              skills: skillsState.skills,
              customWritingStyle: resolveEffectiveWritingStyle(
                activeBrand,
                skillsState.customWritingStyle
              ),
              creatorName: displayName,
              roleId: activeRoleId,
              activeBrand,
            });
            const drillPrompt = buildDrillDownSpecificPrompt(lineage, 4);
            const rawReply = await provider.chat(
              [{ role: 'user', content: drillPrompt }],
              ideationPrompt,
              activeModelOption.model
            );
            if (activeTurnTokenRef.current !== turnToken) return;
            newSubIdeas = parseDrillDownSubIdeas(rawReply, lineage.idea);
          } catch {
            if (activeTurnTokenRef.current !== turnToken) return;
          }
        }
      } else {
        await new Promise<void>((resolve) => {
          registerTimer(resolve, 650);
        });
        if (activeTurnTokenRef.current !== turnToken) return;
      }

      if (newSubIdeas.length === 0) {
        newSubIdeas = generateLocalDrillDownSubIdeas(lineage, 4);
      }

      if (activeTurnTokenRef.current !== turnToken) return;

      setIdeationTree((prev) =>
        prev ? attachSubIdeasToTree(prev, lineage.idea.id, newSubIdeas) : prev
      );
      setRightView('ideation');

      const bulletList = newSubIdeas
        .map((sub) => `- **${sub.id}** (${sub.primaryFunnel}): ${sub.title}`)
        .join('\n');

      setMessages((prev) =>
        prev.map((m) =>
          m.id === thinkId
            ? {
                id: thinkId,
                role: 'assistant',
                kind: 'chat',
                text: `Topik **${lineage.idea.id}** berhasil dipecah menjadi **${newSubIdeas.length} cabang spesifik baru** dan langsung tersambung di bagan sebelah kanan:\n\n${bulletList}\n\nKamu bisa klik langsung pil cabang barunya kapan saja untuk pilih Angle atau buat script.`,
              }
            : m
        )
      );

      pushToast({
        title: `${newSubIdeas.length} cabang baru ditambahkan`,
        description: `Terhubung ke ${lineage.idea.id}`,
        variant: 'success',
      });
    } finally {
      if (activeTurnTokenRef.current === turnToken) {
        setGenerating(false);
        setExpandingIdeation(false);
      }
    }
  };

  const executeSlashCommand = (commandInput: string) => {
    const trimmedCmd = commandInput.trim();
    const cmd = trimmedCmd.toLowerCase();
    setSlashDismissed(true);

    if (cmd === '/clear' || cmd === '/reset') {
      activeTurnTokenRef.current += 1;
      clearAllTimers();
      setGenerating(false);
      setExpandingIdeation(false);
      setPreparingCanvaPpt(false);
      setActiveSessionId(createId('chat'));
      setSessionBrandId(activeBrandId ?? null);
      setSessionCreatedAt(new Date().toISOString());
      setMessages([]);
      setLocalDraft({});
      setIdeationTree(null);
      setActiveIdeationBoardId(null);
      setSelectedTimelineIdeaIds([]);
      setPhasingPlan(null);
      setPhasingModalOpen(false);
      setIdeationMode(false);
      activeIdeationIdeaIdRef.current = null;
      activeLocalAngleCtxRef.current = null;
      setRawInput('');
      setFileName('');
      setScriptPanelOpen(false);
      setBatchMode(false);
      clearParsedPreview();
      return;
    }

    if (isGuestMode) {
      setRawInput('');
      setMessages((prev) => [
        ...prev,
        { id: createMessageId('u'), role: 'user', text: trimmedCmd },
        {
          id: createMessageId('a-guest-cmd'),
          role: 'assistant',
          kind: 'chat',
          text: buildGuestChatReply(trimmedCmd),
          showLoginCta: true,
        },
      ]);
      return;
    }

    if (cmd === '/ideation') {
      setRawInput('');
      setBatchMode(false);
      setIdeationMode(true);
      setRightView('ideation');
      setGenerating(true);

      const thinkId = createMessageId('a-ideation');
      setMessages((prev) => [
        ...prev,
        { id: createMessageId('u'), role: 'user', text: '/ideation' },
        {
          id: thinkId,
          role: 'assistant',
          kind: 'thinking',
          label: 'Cozel Ideation Engine sedang menyiapkan brief...',
        },
      ]);

      registerTimer(() => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === thinkId
              ? {
                  id: thinkId,
                  role: 'assistant',
                  kind: 'chat',
                  text: 'Siap! Yuk kita bangun peta **Content Ideation** (dari Niche Utama -> 3 Produk Nyata -> Content Value × Funnel -> Pillar -> Generic -> **100+ Specific Content**) di sebelah kanan.\n\nIsi 4 poin brief singkat di bawah ya supaya hasilnya akurat untuk bisnismu:',
                }
              : m
          )
        );
      }, 750);

      registerTimer(() => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === thinkId && m.role === 'assistant' && m.kind === 'chat'
              ? {
                  ...m,
                  clarifyQuestions: buildIdeationStarterQuestions(),
                }
              : m
          )
        );
        setGenerating(false);
      }, 1070);
      return;
    }
    if (cmd === '/sample' || cmd === '/csv') {
      loadSampleIntoComposer('csv');
      return;
    }
    if (cmd === '/batch') {
      setBatchMode(true);
      setRawInput('');
      return;
    }
    if (cmd === '/blank') {
      setRawInput('');
      void handleStartBlank();
      return;
    }
    if (cmd === '/canva' || cmd === '/ppt' || cmd === '/pptx') {
      handlePrepareCanvaPptProduction(trimmedCmd);
      return;
    }
    if (cmd === '/skill' || cmd === '/skills') {
      setRawInput('');
      window.dispatchEvent(new CustomEvent('carousel:open-settings', { detail: { tab: 'ai-sync' } }));
      return;
    }
    if (cmd.startsWith('/style ')) {
      const ruleText = trimmedCmd.slice(7).trim();
      setRawInput('');
      if (ruleText) {
        updateSkillsAndPersist((prev) => ({
          ...prev,
          customWritingStyle: ruleText,
        }));
        setMessages((prev) => [
          ...prev,
          { id: createMessageId('u'), role: 'user', text: trimmedCmd },
          {
            id: createMessageId('a-style'),
            role: 'assistant',
            kind: 'chat',
            text: `Siap, aturan kepenulisan khusus sudah kusimpan untuk sesi ini: "${ruleText}". Setiap draft carousel berikutnya akan mengikuti gaya tersebut. Sekarang topik apa yang ingin kamu bahas?`,
          },
        ]);
      }
      return;
    }
    if (cmd === '/brief') {
      setRawInput('');
      setGenerating(true);
      const thinkId = createMessageId('a-brief');
      setMessages((prev) => [
        ...prev,
        { id: createMessageId('u'), role: 'user', text: '/brief' },
        {
          id: thinkId,
          role: 'assistant',
          kind: 'thinking',
          label: 'Cozel Agent sedang menyiapkan panduan brief...',
        },
      ]);
      registerTimer(() => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === thinkId
              ? {
                  id: thinkId,
                  role: 'assistant',
                  kind: 'chat',
                  text: 'Yuk kita susun brief-nya pelan-pelan bareng aku:\n\n1. Topik apa yang ingin dibahas?\n2. Objective utamanya apa (Save, Share, Komentar, Follow, atau DM)?\n3. Masuk Content Pillar mana & ditujukan untuk siapa?\n4. Ada permintaan kepenulisan khusus (sapaan, gaya bahasa, atau nama/handle yang perlu dicantumkan)?\n\nCeritakan saja langsung seperti mengobrol ya!',
                }
              : m
          )
        );
        setGenerating(false);
      }, 650);
      return;
    }
    if (cmd.startsWith('/prompt batch')) {
      showPromptAssistantReply('batch-csv', trimmedCmd);
      return;
    }
    if (cmd.startsWith('/prompt txt')) {
      showPromptAssistantReply('txt', trimmedCmd);
      return;
    }
    if (cmd.startsWith('/prompt json')) {
      showPromptAssistantReply('json', trimmedCmd);
      return;
    }
    if (cmd.startsWith('/prompt')) {
      showPromptAssistantReply('csv', trimmedCmd);
      return;
    }

    setMessages((prev) => [
      ...prev,
      { id: createMessageId('u'), role: 'user', text: trimmedCmd },
      {
        id: createMessageId('a-help'),
        role: 'assistant',
        kind: 'chat',
        text: 'Perintah cepat yang bisa kamu pakai: `/ideation`, `/prompt`, `/brief`, `/canva`, `/skill`, `/style <aturan>`, `/sample`, `/batch`, `/blank`, atau `/clear`. Atau langsung ketik pesan bebas saja di sini!',
      },
    ]);
    setRawInput('');
  };

  const submitCurrentInput = async () => {
    if (generating || preparingCanvaPpt) return;
    const trimmed = rawInput.trim();
    if (!trimmed) {
      if (previewData) {
        await handleGenerateFromPaste();
      }
      return;
    }

    const msgQuota = await useMonetizationStore.getState().consumeAssistantMessageQuota();
    if (!msgQuota.allowed) return;

    if (trimmed.startsWith('/')) {
      executeSlashCommand(trimmed);
      return;
    }

    if (
      !isStructuredMode &&
      previewData &&
      /\b(canva|ppt|pptx|powerpoint)\b/i.test(trimmed) &&
      /\b(export|ekspor|buat|buatkan|siapkan|versi|kirim|convert|ubah|jadikan|ke)\b/i.test(trimmed)
    ) {
      handlePrepareCanvaPptProduction(trimmed);
      return;
    }

    if (isStructuredMode) {
      if (previewData) {
        await handleGenerateFromPaste();
        return;
      }
      pushToast({
        title: 'Script belum valid untuk di-import',
        description: errors[0]?.message || 'Periksa kembali format CSV/TXT Anda.',
        variant: 'warning',
      });
      return;
    }

    await handleConversationalChatTurn(trimmed);
  };

  const handleFormSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void submitCurrentInput();
  };

  const handleChatKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (showSlashMenu) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSlashIndex((i) => (i + 1) % filteredSlashCommands.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSlashIndex((i) => (i - 1 + filteredSlashCommands.length) % filteredSlashCommands.length);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setSlashDismissed(true);
        return;
      }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      if (scriptPanelOpen && !rawInput.trimStart().startsWith('/')) {
        return;
      }
      e.preventDefault();
      if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) {
        return;
      }
      if (showSlashMenu) {
        const chosen = filteredSlashCommands[slashIndex] || filteredSlashCommands[0];
        if (chosen) {
          if (chosen.command === '/style ') {
            setRawInput('/style ');
            setSlashDismissed(true);
            return;
          }
          executeSlashCommand(chosen.command);
          return;
        }
      }
      void submitCurrentInput();
    }
  };

  const handleCopyText = async (key: string, text: string, title: string, description: string) => {
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedKey(key);
      registerTimer(() => {
        setCopiedKey((cur) => (cur === key ? null : cur));
      }, 2200);
      pushToast({ title, description, variant: 'success' });
    } catch {
      pushToast({
        title: 'Clipboard tidak tersedia',
        description: 'Salin teks langsung dari kotak pratinjau.',
        variant: 'warning',
      });
    }
  };

  const handleSelectConnectedModel = (opt: ConnectedModelOption) => {
    void updateSettings({
      ai: {
        ...settings.ai,
        mode: opt.provider === 'prompt-only' ? 'prompt' : 'api',
        defaultProvider: opt.provider,
        models:
          opt.provider === 'prompt-only'
            ? settings.ai.models
            : { ...settings.ai.models, [opt.provider]: opt.model },
      },
    });
    setModelMenuOpen(false);
    chatTextareaRef.current?.focus();
  };

  const batchPreviewEntries = useMemo(() => {
    const trimmed = batchText.trim();
    if (!trimmed) return [];
    const fmt = detectImportFormat(trimmed);
    if (fmt === 'csv') {
      const res = importCsvText(trimmed);
      return res.projects.map((p, idx) => ({
        id: `batch-${idx}`,
        title: p.project.title,
        payload: {
          ...p,
          project: { ...p.project, aspectRatio },
        },
      }));
    }
    const blocks = trimmed.split(/\n===\n/).map((b) => b.trim()).filter(Boolean);
    return blocks
      .map((block, idx) => {
        const bFmt = detectImportFormat(block);
        const parsed = bFmt === 'json' ? importJsonCarousel(block).data : importTxtScript(block).data;
        return parsed
          ? {
              id: `batch-${idx}`,
              title: parsed.project.title,
              payload: { ...parsed, project: { ...parsed.project, aspectRatio } },
            }
          : null;
      })
      .filter((x): x is { id: string; title: string; payload: CanonicalCarouselPayload } => x !== null);
  }, [batchText, aspectRatio]);

  const handleGenerateBatch = async () => {
    if (batchPreviewEntries.length === 0) return;
    if (isGuestMode) {
      openAuthModal('Masuk dengan Google untuk membuat dan menyimpan batch deck ke workspace Anda.');
      return;
    }
    setBatchBusy(true);
    try {
      const list: Project[] = [];
      for (const entry of batchPreviewEntries) {
        const proj = await createFromCanonical(entry.payload, {
          template: selectedTemplate,
          fonts: resolvedFonts,
          applyThemePalette,
        });
        list.push(proj);
      }
      setBatchGenerated(list);
      pushToast({
        title: `${list.length} carousel deck berhasil dibuat`,
        variant: 'success',
      });
    } finally {
      setBatchBusy(false);
    }
  };

  const enabledSkillsCount = skillsState.skills.filter((s) => s.enabled).length;
  const activeRole =
    BUILTIN_AGENT_ROLES.find((r) => r.id === activeRoleId) || BUILTIN_AGENT_ROLES[0];
  const hasCloudModels = connectedModels.some((m) => m.provider !== 'prompt-only');

  return (
    <div className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden p-0 sm:px-2 sm:py-2 lg:block lg:h-auto lg:overflow-visible">
      <div
        ref={splitContainerRef}
        style={{ '--cozel-left-pane': `${splitRatio}%` } as CSSProperties}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => void handleDropFile(e)}
        className={cn(
          'cs-assistant-shell flex h-full min-h-0 flex-1 flex-col gap-0 overflow-hidden rounded-none border-0 p-0 shadow-none transition-colors sm:rounded-[26px] sm:border sm:p-1.5 sm:shadow-xs lg:h-[calc(100svh-4.1rem)] lg:flex-none lg:flex-row lg:items-stretch lg:gap-0',
          isResizingSplit && 'select-none cursor-col-resize',
          isDragging
            ? 'border-[var(--editorial-highlight)] ring-2 ring-[var(--editorial-highlight)]/25'
            : 'border-[var(--border-color)]'
        )}
      >
        {/* LEFT PANE — Natural Multi-Turn Conversational Cozel Agent */}
        <section
          aria-label="Cozel Assistant"
          className={cn(
            'cs-assistant-stage flex min-h-0 min-w-0 flex-1 flex-col justify-between overflow-hidden rounded-none border-0 shadow-none sm:rounded-2xl sm:border sm:border-[var(--border-color)] sm:shadow-xs lg:w-[var(--cozel-left-pane)] lg:flex-none lg:min-w-[300px]',
            !isResizingSplit &&
              'lg:transition-[width] lg:duration-500 lg:ease-[cubic-bezier(0.22,1,0.36,1)]'
          )}
        >
          {/* Agent Top Header Bar (on mobile: shown when logged in, hidden in Guest Mode so only TopBar Login header shows) */}
          <header
            className={cn(
              'shrink-0 items-center justify-between gap-2.5 border-b border-[var(--border-color)]/70 bg-[var(--surface-primary)]/80 px-3 py-2 sm:px-4',
              isGuestMode ? 'hidden lg:flex' : 'flex'
            )}
          >
            <div className="flex min-w-0 flex-1 items-center gap-2">
              {!isGuestMode ? (
                <button
                  type="button"
                  aria-label="Buka menu navigasi"
                  onClick={() =>
                    window.dispatchEvent(new CustomEvent('cozel:open-mobile-left-sidebar'))
                  }
                  className="relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] lg:hidden cursor-pointer"
                >
                  <Menu className="h-4 w-4" />
                  {hasAppUpdateBadge ? (
                    <span
                      aria-label="Update tersedia"
                      className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--surface-primary)] bg-amber-500"
                    />
                  ) : null}
                </button>
              ) : null}
              <span
                className={cn(
                  'flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--border-color)]/80 bg-[var(--surface-primary)] p-1.5 shadow-2xs transition-shadow',
                  messages.some(
                    (m) =>
                      m.role === 'assistant' &&
                      (m.kind === 'thinking' || (m.kind === 'prompt' && (m.phase === 'thinking' || m.phase === 'streaming')))
                  ) && 'cs-thinking-avatar'
                )}
              >
                <BrandLogo
                  className={cn(
                    'h-full w-full',
                    messages.some(
                      (m) =>
                        m.role === 'assistant' &&
                        (m.kind === 'thinking' || (m.kind === 'prompt' && (m.phase === 'thinking' || m.phase === 'streaming')))
                    ) && 'cs-thinking-pulse'
                  )}
                />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                    Cozel Assistant
                  </span>
                  {activeBrand ? (
                    <button
                      type="button"
                      onClick={() => navigate('/brands')}
                      title="Ganti atau edit Brand Voice Vault"
                      className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-primary)] hover:border-[var(--editorial-highlight)] cursor-pointer"
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: activeBrand.accentColor }}
                      />
                      <span className="max-w-[90px] truncate">{activeBrand.name}</span>
                    </button>
                  ) : null}
                  {messages.length > 0 ? (
                    <h1 className="sr-only">
                      {getTimeGreeting()}, {displayName || 'Creator'}!
                    </h1>
                  ) : null}
                </div>
                <p className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] min-w-0">
                  <span
                    aria-hidden="true"
                    className={cn(
                      'inline-block h-1.5 w-1.5 shrink-0 rounded-full',
                      hasCloudModels ? 'bg-sky-500' : 'bg-emerald-500'
                    )}
                  />
                  <span className="truncate">
                    {hasCloudModels
                      ? `${activeModelOption.label} • ${activeRole.name} • ${enabledSkillsCount} skill`
                      : `Built-in Cozel Agent • ${activeRole.name} • ${enabledSkillsCount} skill aktif`}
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
                  aria-label="Sample CSV"
                  title="Muat contoh script CSV"
                  onClick={() => loadSampleIntoComposer('csv')}
                  className="rounded-full px-2 py-0.5 text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-primary)] hover:text-[var(--text-primary)] cs-focus cursor-pointer"
                >
                  CSV
                </button>
                <button
                  type="button"
                  aria-label="Sample TXT"
                  title="Muat contoh script TXT"
                  onClick={() => loadSampleIntoComposer('txt')}
                  className="rounded-full px-2 py-0.5 text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-primary)] hover:text-[var(--text-primary)] cs-focus cursor-pointer"
                >
                  TXT
                </button>
              </div>

              <div ref={historyWrapRef} className="relative">
                <button
                  ref={historyTriggerRef}
                  type="button"
                  aria-label="Chat history"
                  title="Riwayat Chat (24 Jam)"
                  aria-expanded={historyMenuOpen}
                  aria-controls={historyMenuId}
                  onClick={() => setHistoryMenuOpen((v) => !v)}
                  className={cn(
                    'inline-flex h-7 items-center gap-1.5 rounded-full border border-[var(--border-color)]/80 bg-[var(--surface-primary)] px-2.5 text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cs-focus cursor-pointer',
                    historyMenuOpen && 'bg-[var(--surface-secondary)] text-[var(--text-primary)]'
                  )}
                >
                  <History className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden sm:inline">History</span>
                  {chatHistory.length > 0 ? (
                    <span className="rounded-full bg-[var(--surface-secondary)] px-1.5 py-0 text-[10px] font-semibold text-[var(--text-primary)]">
                      {chatHistory.length}
                    </span>
                  ) : null}
                </button>

                {historyMenuOpen ? (
                  <div
                    id={historyMenuId}
                    role="dialog"
                    aria-label="Riwayat Chat 24 Jam"
                    className="cs-popover-in absolute right-0 top-full z-40 mt-2 w-72 sm:w-80 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-2.5 text-xs shadow-xl"
                  >
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-color)]">
                      <div>
                        <p className="font-semibold text-[var(--text-primary)]">
                          Riwayat Chat (24 Jam)
                        </p>
                        <p className="text-[10px] text-[var(--text-muted)]">
                          Otomatis terhapus setelah 24 jam
                        </p>
                      </div>
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => {
                          setHistoryMenuOpen(false);
                          executeSlashCommand('/clear');
                        }}
                      >
                        <Plus className="h-3 w-3" />
                        <span>Chat Baru</span>
                      </Button>
                    </div>

                    <div className="cs-scroller mt-2 max-h-64 space-y-1.5 overflow-y-auto pr-0.5">
                      {chatHistory.length === 0 ? (
                        <p className="rounded-xl border border-dashed border-[var(--border-color)] p-3 text-center text-[11px] text-[var(--text-muted)]">
                          Belum ada riwayat chat aktif dalam 24 jam terakhir.
                        </p>
                      ) : (
                        chatHistory.map((sess) => {
                          const isActive = sess.id === activeSessionId;
                          return (
                            <div
                              key={sess.id}
                              className={cn(
                                'flex items-center justify-between gap-2 rounded-xl border p-2 transition-colors',
                                isActive
                                  ? 'border-[var(--accent-color)] bg-[var(--accent-soft)]'
                                  : 'border-[var(--border-color)] bg-[var(--surface-secondary)] hover:bg-[var(--surface-elevated)]'
                              )}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  clearAllTimers();
                                  const restoredMsgs: AssistantMessage[] = sess.messages
                                    .map((m): AssistantMessage | null => {
                                      if (m.role === 'user' && m.text) {
                                        return { id: m.id, role: 'user', text: m.text };
                                      }
                                      if (m.role === 'assistant' && m.kind === 'prompt' && m.format) {
                                        const full = buildInteractivePromptText(m.format, 'id');
                                        return {
                                          id: m.id,
                                          role: 'assistant',
                                          kind: 'prompt',
                                          format: m.format,
                                          phase: 'done',
                                          visibleChars: full.length,
                                        };
                                      }
                                      if (m.role === 'assistant' && m.text) {
                                        return {
                                          id: m.id,
                                          role: 'assistant',
                                          kind: 'chat',
                                          text: m.text,
                                          payload: m.payload ?? null,
                                          isError: m.isError,
                                        };
                                      }
                                      return null;
                                    })
                                    .filter((m): m is AssistantMessage => m !== null);
                                  setActiveSessionId(sess.id);
                                  setSessionBrandId(sess.brandId ?? activeBrandId ?? null);
                                  setSessionCreatedAt(sess.createdAt);
                                  setMessages(restoredMsgs);
                                  setLocalDraft(sess.localDraft || {});
                                  setPreviewData(sess.previewData || null);
                                  setIdeationTree(sess.ideationTree || null);
                                  setIdeationMode(false);
                                  if (
                                    sess.selectedTemplateId &&
                                    BUILT_IN_TEMPLATES.some((t) => t.id === sess.selectedTemplateId)
                                  ) {
                                    setSelectedTemplateId(sess.selectedTemplateId);
                                  }
                                  if (sess.aspectRatio) setAspectRatio(sess.aspectRatio);
                                  setHistoryMenuOpen(false);
                                }}
                                className="min-w-0 flex-1 text-left cs-focus cursor-pointer"
                              >
                                <p className="truncate font-semibold text-[var(--text-primary)]">
                                  {sess.title}
                                </p>
                                <p className="truncate text-[10px] text-[var(--text-muted)]">
                                  {sess.messages.length} pesan • {formatRemainingTtl(sess.expiresAt)}
                                </p>
                              </button>
                              <button
                                type="button"
                                aria-label={`Hapus riwayat ${sess.title}`}
                                onClick={() => {
                                  void deleteChatSession(sess.id);
                                  setChatHistory((prev) => prev.filter((item) => item.id !== sess.id));
                                  if (isActive) {
                                    executeSlashCommand('/clear');
                                  }
                                }}
                                className="rounded-lg p-1 text-[var(--text-muted)] hover:text-[var(--danger-color)] cs-focus cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                ) : null}
              </div>

              <button
                type="button"
                aria-label="Reset chat"
                title="Reset / Mulai Chat Baru"
                onClick={() => executeSlashCommand('/clear')}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-color)]/80 bg-[var(--surface-primary)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cs-focus cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          </header>

          {/* Scrollable Chat / Batch / Onboarding Stream */}
          <div
            ref={chatScrollContainerRef}
            className="cs-scroller flex-1 overflow-y-auto px-3.5 py-4 sm:px-5"
          >
            {batchMode ? (
              <div className="space-y-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge tone={batchPreviewEntries.length > 0 ? 'success' : 'warning'}>
                      <Layers className="mr-1 h-3 w-3" />
                      {batchPreviewEntries.length} deck terdeteksi
                    </Badge>
                    <Button size="xs" variant="ghost" onClick={() => setBatchText(SAMPLE_MULTI_CSV)}>
                      Load Sample Batch CSV
                    </Button>
                  </div>
                  <Button size="xs" variant="ghost" onClick={() => setBatchMode(false)}>
                    Kembali ke Chat
                  </Button>
                </div>

                <textarea
                  rows={8}
                  aria-label="Paste multi-project CSV or separated scripts"
                  value={batchText}
                  onChange={(e) => setBatchText(e.target.value)}
                  placeholder="Tempel multi-project CSV atau pisahkan beberapa script dengan ==="
                  className="w-full rounded-2xl border border-[var(--border-color)] bg-[var(--app-background)] p-3 font-mono text-xs text-[var(--text-primary)]"
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-[var(--text-muted)]">
                    Tema: <strong className="text-[var(--text-primary)]">{selectedTemplate.name}</strong> ({aspectRatio})
                  </span>
                  <Button
                    size="sm"
                    disabled={batchPreviewEntries.length === 0 || batchBusy}
                    onClick={() => void handleGenerateBatch()}
                  >
                    {batchBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Layers className="h-3.5 w-3.5" />}
                    <span>Generate {batchPreviewEntries.length} Decks</span>
                  </Button>
                </div>

                {batchGenerated.length > 0 ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {batchGenerated.map((proj) => (
                        <Button
                          key={proj.id}
                          size="xs"
                          variant="outline"
                          onClick={() => navigate(`/deck/${proj.id}`)}
                        >
                          {proj.title} ({proj.slides.length})
                        </Button>
                      ))}
                    </div>
                    <Button
                      size="xs"
                      onClick={async () => {
                        setBatchBusy(true);
                        try {
                          const filename = await exportBatchProjectsToZip(batchGenerated, setBatchExportStatus);
                          pushToast({ title: 'Batch ZIP exported', description: filename, variant: 'success' });
                        } finally {
                          setBatchBusy(false);
                          setBatchExportStatus('');
                        }
                      }}
                    >
                      <Download className="h-3 w-3" />
                      {batchExportStatus || 'Export All ZIP'}
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : messages.length === 0 ? (
              <div className="mx-auto flex h-full max-w-lg flex-col items-center justify-center py-4 text-center">
                <BrandLogo className="mb-3 h-11 w-11 shrink-0" />
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--editorial-highlight)]">
                  Cozel Agent Assistant
                </p>
                {/* Clean modern sans-serif greeting (non-serif per user preference) */}
                <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
                  {getTimeGreeting()}, {isGuestMode ? 'Creator' : displayName || 'Creator'}!
                </h1>
                <p className="cs-editorial-lead mt-2 text-sm text-[var(--text-secondary)]">
                  Ready to turn your ideas into something worth sharing? Ngobrol langsung untuk menyusun brief &amp; script carousel, ketik{' '}
                  <code className="rounded bg-[var(--surface-secondary)] px-1.5 py-0.5 text-xs font-semibold text-[var(--text-primary)]">
                    /prompt
                  </code>{' '}
                  atau{' '}
                  <code className="rounded bg-[var(--surface-secondary)] px-1.5 py-0.5 text-xs font-semibold text-[var(--text-primary)]">
                    /brief
                  </code>
                  , atau klik <strong>+</strong> untuk upload CSV.
                </p>

                {!isGuestMode && !settings.assistantIntroCompleted ? (
                  <div className="mt-4 flex flex-col items-center gap-1.5">
                    <Button
                      size="md"
                      variant="primary"
                      onClick={startAssistantIntroInChat}
                      className="shadow-sm"
                    >
                      <Sparkles className="h-4 w-4" />
                      <span>Mulai Assistant</span>
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      Kenalan langsung di chat dengan sahabat anak socmed + panduan API token gratis (1x)
                    </span>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="space-y-4">
                {messages.map((msg) => {
                  if (msg.role === 'user') {
                    return (
                      <div key={msg.id} className="cs-msg-in flex justify-end">
                        <div className="max-w-[82%] rounded-2xl rounded-br-sm bg-[var(--accent-color)] px-3.5 py-2 text-xs leading-relaxed font-medium text-[var(--accent-foreground)] shadow-xs">
                          {msg.text}
                        </div>
                      </div>
                    );
                  }

                  if (msg.kind === 'thinking') {
                    return (
                      <div key={msg.id} className="cs-msg-in flex items-start gap-2.5">
                        <span
                          aria-hidden="true"
                          className="cs-thinking-avatar mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] p-1 shadow-2xs"
                        >
                          <BrandLogo className="cs-thinking-pulse h-full w-full" />
                        </span>
                        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] px-3.5 py-2 text-xs text-[var(--text-secondary)] shadow-2xs">
                          {msg.label}
                        </div>
                      </div>
                    );
                  }

                  if (msg.kind === 'prompt') {
                    if (msg.phase === 'thinking') {
                      return (
                        <div key={msg.id} className="flex items-start gap-2.5">
                          <span
                            aria-hidden="true"
                            className="cs-thinking-avatar mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] p-1 shadow-2xs"
                          >
                            <BrandLogo className="cs-thinking-pulse h-full w-full" />
                          </span>
                          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] px-3.5 py-2 text-xs text-[var(--text-secondary)] shadow-2xs">
                            Cozel Agent is Typing ....
                          </div>
                        </div>
                      );
                    }

                    const fullPrompt = buildInteractivePromptText(msg.format, 'id');
                    const displayPrompt =
                      msg.phase === 'streaming'
                        ? `${fullPrompt.slice(0, msg.visibleChars)} ▍`
                        : fullPrompt;
                    const isCopied = copiedKey === msg.id;

                    return (
                      <div key={msg.id} className="flex items-start gap-2.5">
                        <span
                          aria-hidden="true"
                          className={cn(
                            'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] p-1 shadow-2xs',
                            msg.phase === 'streaming' && 'cs-thinking-avatar'
                          )}
                        >
                          <BrandLogo className={cn('h-full w-full', msg.phase === 'streaming' && 'cs-thinking-pulse')} />
                        </span>
                        <div className="min-w-0 flex-1 space-y-2.5 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-3.5 shadow-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="text-xs font-semibold text-[var(--text-primary)]">
                                Prompt Lengkap Siap Salin
                              </p>
                              <p className="text-[11px] text-[var(--text-muted)]">
                                Disusun oleh {activeModelOption.label} — AI eksternal akan menanyakan brief dulu
                              </p>
                            </div>

                            <Button
                              size="xs"
                              variant={isCopied ? 'primary' : 'outline'}
                              onClick={() =>
                                void handleCopyText(
                                  msg.id,
                                  fullPrompt,
                                  `Prompt ${msg.format.toUpperCase()} lengkap disalin`,
                                  'Tempel ke ChatGPT / Gemini / Claude untuk mulai menyusun script.'
                                )
                              }
                            >
                              {isCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                              <span>{isCopied ? 'Prompt Tersalin!' : 'Salin Prompt Lengkap'}</span>
                            </Button>
                          </div>

                          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-1">
                            {PROMPT_FORMAT_TABS.map((tab) => (
                              <button
                                key={tab.fmt}
                                type="button"
                                onClick={() =>
                                  setMessages((prev) =>
                                    prev.map((m) =>
                                      m.id === msg.id && m.role === 'assistant' && m.kind === 'prompt'
                                        ? {
                                            ...m,
                                            format: tab.fmt,
                                            phase: 'done',
                                            visibleChars: buildInteractivePromptText(tab.fmt, 'id').length,
                                          }
                                        : m
                                    )
                                  )
                                }
                                className={cn(
                                  'rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors cs-focus cursor-pointer',
                                  msg.format === tab.fmt
                                    ? 'bg-[var(--surface-primary)] font-semibold text-[var(--text-primary)] shadow-2xs'
                                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                )}
                              >
                                {tab.label}
                              </button>
                            ))}
                          </div>

                          <pre className="cs-scroller max-h-56 overflow-y-auto whitespace-pre-wrap rounded-xl border border-[var(--border-color)] bg-[var(--app-background)] p-3 font-mono text-[11px] leading-relaxed text-[var(--text-primary)]">
                            {displayPrompt}
                          </pre>
                        </div>
                      </div>
                    );
                  }

                  // Genuine conversational chat bubble + separated Script Result Card
                  const csvKey = `${msg.id}-csv`;
                  const scriptKey = `${msg.id}-script`;
                  const isCsvCopied = copiedKey === csvKey;
                  const isScriptCopied = copiedKey === scriptKey;
                  return (
                    <div key={msg.id} className="flex items-start gap-2.5">
                      <span
                        aria-hidden="true"
                        className={cn(
                          'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full',
                          msg.isError
                            ? 'bg-[var(--danger-color)] text-white'
                            : 'border border-[var(--border-color)] bg-[var(--surface-primary)] p-1 shadow-2xs'
                        )}
                      >
                        {msg.isError ? (
                          <AlertCircle className="h-3.5 w-3.5" />
                        ) : (
                          <BrandLogo className="h-full w-full" />
                        )}
                      </span>
                      <div className="min-w-0 max-w-[90%] flex-1 space-y-2">
                        {msg.text.trim() ? (
                          <div
                            className={cn(
                              'rounded-2xl rounded-tl-sm border px-3.5 py-2.5 text-xs leading-relaxed shadow-xs',
                              msg.isError
                                ? 'border-[var(--danger-color)]/45 bg-[var(--danger-soft)] text-[var(--danger-color)]'
                                : 'border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-primary)]'
                            )}
                          >
                            <FormattedChatText text={msg.text} />
                          </div>
                        ) : null}

                        {!msg.isError && msg.introCard === 'profile' ? (
                          <AssistantIntroProfileCard
                            defaultName={displayName}
                            submitted={msg.introCardSubmitted}
                            disabled={generating}
                            onSubmit={(prof) => handleIntroProfileSubmitted(msg.id, prof)}
                          />
                        ) : null}

                        {!msg.isError && msg.introCard === 'api-setup' ? (
                          <AssistantIntroApiSetupCard
                            submitted={msg.introCardSubmitted}
                            disabled={generating}
                            onComplete={() => handleIntroApiSetupDone(msg.id)}
                          />
                        ) : null}

                        {!msg.isError && msg.introCard === 'starter-guide' ? (
                          <div className="space-y-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-3.5 text-xs shadow-xs">
                            <p className="font-semibold text-[var(--text-primary)]">
                              Mau mulai dari mana dulu? Pilih salah satu untuk lihat panduannya:
                            </p>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              <button
                                type="button"
                                disabled={generating}
                                onClick={() => handleStarterGuideChoice('carousel')}
                                className="flex items-start gap-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-2.5 text-left transition-colors hover:border-[var(--editorial-highlight)] hover:bg-[var(--surface-elevated)] disabled:opacity-50 cs-focus cursor-pointer"
                              >
                                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-primary)]">
                                  <InstagramIcon className="h-4 w-4" />
                                </span>
                                <span className="min-w-0">
                                  <span className="block font-semibold text-[var(--text-primary)]">
                                    Carousel Instagram
                                  </span>
                                  <span className="mt-0.5 block text-[11px] text-[var(--text-muted)]">
                                    Slide visual siap edit &amp; export
                                  </span>
                                </span>
                              </button>

                              <button
                                type="button"
                                disabled={generating}
                                onClick={() => handleStarterGuideChoice('threads')}
                                className="flex items-start gap-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-2.5 text-left transition-colors hover:border-[var(--editorial-highlight)] hover:bg-[var(--surface-elevated)] disabled:opacity-50 cs-focus cursor-pointer"
                              >
                                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-primary)]">
                                  <ThreadsIcon className="h-4 w-4" />
                                </span>
                                <span className="min-w-0">
                                  <span className="block font-semibold text-[var(--text-primary)]">
                                    Konten Threads
                                  </span>
                                  <span className="mt-0.5 block text-[11px] text-[var(--text-muted)]">
                                    3–5 cabang santai maks 500 karakter
                                  </span>
                                </span>
                              </button>

                              <button
                                type="button"
                                disabled={generating}
                                onClick={() => handleStarterGuideChoice('linkedin')}
                                className="flex items-start gap-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-2.5 text-left transition-colors hover:border-[var(--editorial-highlight)] hover:bg-[var(--surface-elevated)] disabled:opacity-50 cs-focus cursor-pointer"
                              >
                                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-primary)]">
                                  <LinkedInIcon className="h-4 w-4" />
                                </span>
                                <span className="min-w-0">
                                  <span className="block font-semibold text-[var(--text-primary)]">
                                    Post LinkedIn
                                  </span>
                                  <span className="mt-0.5 block text-[11px] text-[var(--text-muted)]">
                                    Hook profesional &amp; simulasi lipatan
                                  </span>
                                </span>
                              </button>

                              <button
                                type="button"
                                disabled={generating}
                                onClick={() => handleStarterGuideChoice('ideation')}
                                className="flex items-start gap-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-2.5 text-left transition-colors hover:border-[var(--editorial-highlight)] hover:bg-[var(--surface-elevated)] disabled:opacity-50 cs-focus cursor-pointer"
                              >
                                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-primary)]">
                                  <GitBranch className="h-4 w-4" />
                                </span>
                                <span className="min-w-0">
                                  <span className="block font-semibold text-[var(--text-primary)]">
                                    100+ Ide &amp; Timeline
                                  </span>
                                  <span className="mt-0.5 block text-[11px] text-[var(--text-muted)]">
                                    Peta pillar ide + jadwal mingguan
                                  </span>
                                </span>
                              </button>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border-color)]/70 pt-2">
                              <span className="text-[11px] text-[var(--text-muted)]">
                                Atau langsung pakai pintasan:
                              </span>
                              <button
                                type="button"
                                disabled={generating}
                                onClick={() => executeSlashCommand('/brief')}
                                className="inline-flex items-center gap-1 rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] disabled:opacity-50 cursor-pointer"
                              >
                                <Sparkles className="h-3 w-3 text-[var(--editorial-highlight)]" />
                                <span>/brief</span>
                              </button>
                              <button
                                type="button"
                                disabled={generating}
                                onClick={() => executeSlashCommand('/sample')}
                                className="inline-flex items-center gap-1 rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] disabled:opacity-50 cursor-pointer"
                              >
                                <FileText className="h-3 w-3 text-[var(--editorial-highlight)]" />
                                <span>/sample</span>
                              </button>
                              <button
                                type="button"
                                disabled={generating}
                                onClick={() => showPromptAssistantReply('csv', '/prompt')}
                                className="inline-flex items-center gap-1 rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] disabled:opacity-50 cursor-pointer"
                              >
                                <Terminal className="h-3 w-3 text-[var(--editorial-highlight)]" />
                                <span>/prompt</span>
                              </button>
                            </div>
                          </div>
                        ) : null}

                        {!msg.isError && (msg.starterExamplePrompt || msg.starterSlashShortcut) ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {msg.starterExamplePrompt ? (
                              <Button
                                size="xs"
                                variant="primary"
                                disabled={generating}
                                onClick={() => {
                                  handleRawInputChange(msg.starterExamplePrompt!);
                                  chatTextareaRef.current?.focus();
                                }}
                              >
                                <Pencil className="h-3 w-3" />
                                <span>Gunakan Contoh Prompt</span>
                              </Button>
                            ) : null}
                            {msg.starterSlashShortcut ? (
                              <Button
                                size="xs"
                                variant="outline"
                                disabled={generating}
                                onClick={() => executeSlashCommand(msg.starterSlashShortcut!.command)}
                              >
                                <Sparkles className="h-3 w-3" />
                                <span>{msg.starterSlashShortcut.label}</span>
                              </Button>
                            ) : null}
                          </div>
                        ) : null}

                        {msg.showLoginCta ? (
                          <div className="pt-1">
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={() =>
                                openAuthModal(
                                  'Masuk dengan Google untuk terhubung ke Cozel Assistant, API AI, dan menyimpan hasil ke workspace Anda.'
                                )
                              }
                            >
                              <span>Masuk / Login Sekarang</span>
                              <ArrowRight className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        ) : null}

                        {!msg.isError &&
                        !msg.payload &&
                        msg.clarifyQuestions &&
                        msg.clarifyQuestions.length > 0 ? (
                          <ClarifyQuestionForm
                            questions={msg.clarifyQuestions}
                            submitted={msg.clarifySubmitted}
                            disabled={generating}
                            onSubmit={(composedAnswer) => {
                              setMessages((prev) =>
                                prev.map((item) =>
                                  item.id === msg.id && item.role === 'assistant' && item.kind === 'chat'
                                    ? { ...item, clarifySubmitted: true }
                                    : item
                                )
                              );
                              void handleConversationalChatTurn(composedAnswer);
                            }}
                          />
                        ) : null}

                        {msg.payload ? (() => {
                          const cardPayload = msg.payload!;
                          const cardMode = detectPreviewModeFromPlatform(cardPayload.project.platform);
                          const threadPosts = cardMode === 'threads' ? payloadToThreadsPosts(cardPayload) : [];
                          const linkedInSummary = cardMode === 'linkedin' ? payloadToLinkedInText(cardPayload) : null;
                          const copyableScript =
                            cardMode === 'threads'
                              ? formatAllThreadsForCopy(threadPosts, true)
                              : cardMode === 'linkedin'
                                ? linkedInSummary?.fullText || ''
                                : formatCarouselScriptText(cardPayload);
                          const cardTitle =
                            cardMode === 'threads'
                              ? `Script Threads • ${threadPosts.length} Cabang`
                              : cardMode === 'linkedin'
                                ? `Post LinkedIn • ${linkedInSummary?.wordCount || 0} Kata`
                                : `Script Carousel • ${cardPayload.slides.length} Slide`;

                          return (
                            <>
                              <div className="space-y-2 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-3 text-xs shadow-xs">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-semibold text-[var(--text-primary)]">
                                      {cardTitle}
                                    </span>
                                    <Badge tone="success">Live Preview aktif</Badge>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <Button
                                      size="xs"
                                      variant={isScriptCopied ? 'primary' : 'outline'}
                                      onClick={() =>
                                        void handleCopyText(
                                          scriptKey,
                                          copyableScript,
                                          cardMode === 'threads'
                                            ? 'Thread disalin'
                                            : cardMode === 'linkedin'
                                              ? 'Post LinkedIn disalin'
                                              : 'Script Copy disalin',
                                          cardMode === 'threads'
                                            ? `${threadPosts.length} cabang siap ditempel ke Threads.`
                                            : cardMode === 'linkedin'
                                              ? 'Post LinkedIn siap ditempel.'
                                              : `${cardPayload.slides.length} slide siap direview atau diedit.`
                                        )
                                      }
                                    >
                                      {isScriptCopied ? (
                                        <Check className="h-3 w-3" />
                                      ) : (
                                        <Copy className="h-3 w-3" />
                                      )}
                                      <span>
                                        {isScriptCopied
                                          ? 'Tersalin!'
                                          : cardMode === 'carousel'
                                            ? 'Salin Script'
                                            : 'Salin Semua'}
                                      </span>
                                    </Button>
                                    {cardMode === 'carousel' ? (
                                      <Button
                                        size="xs"
                                        variant={isCsvCopied ? 'primary' : 'outline'}
                                        onClick={() =>
                                          void handleCopyText(
                                            csvKey,
                                            buildCsvFromCanonical(cardPayload),
                                            'CSV Script disalin',
                                            `${cardPayload.slides.length} slide siap diimpor.`
                                          )
                                        }
                                      >
                                        {isCsvCopied ? (
                                          <Check className="h-3 w-3" />
                                        ) : (
                                          <Copy className="h-3 w-3" />
                                        )}
                                        <span>{isCsvCopied ? 'CSV Tersalin!' : 'Salin CSV'}</span>
                                      </Button>
                                    ) : null}
                                  </div>
                                </div>

                                <div className="cs-scroller max-h-64 space-y-2.5 overflow-y-auto rounded-xl border border-[var(--border-color)] bg-[var(--app-background)] p-3 text-[11px] leading-relaxed">
                                  {cardMode === 'threads' ? (
                                    threadPosts.map((post, idx) => (
                                      <div
                                        key={post.id || idx}
                                        className="space-y-1 border-b border-[var(--border-color)]/60 pb-2.5 last:border-b-0 last:pb-0"
                                      >
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="font-semibold text-[var(--editorial-highlight)]">
                                            Post #{idx + 1}
                                          </span>
                                          <span
                                            className={cn(
                                              'rounded-md border px-1.5 py-0.5 text-[10px] font-medium tabular-nums',
                                              post.isOverLimit
                                                ? 'border-red-400/50 bg-red-500/10 text-red-500'
                                                : 'border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-muted)]'
                                            )}
                                          >
                                            {post.charCount}/500 karakter
                                          </span>
                                        </div>
                                        <p className="whitespace-pre-wrap text-xs leading-relaxed text-[var(--text-primary)]">
                                          {post.text}
                                        </p>
                                      </div>
                                    ))
                                  ) : cardMode === 'linkedin' && linkedInSummary ? (
                                    <div className="space-y-1.5">
                                      <p className="whitespace-pre-wrap text-xs leading-relaxed text-[var(--text-primary)]">
                                        {linkedInSummary.fullText}
                                      </p>
                                      <p className="text-[10px] text-[var(--text-muted)]">
                                        {linkedInSummary.wordCount} kata • {linkedInSummary.charCount}/3.000 karakter
                                      </p>
                                    </div>
                                  ) : (
                                    cardPayload.slides.map((slide, idx) => {
                                      const beat = getCopywriterSlideBeat(slide, idx, cardPayload.slides.length);
                                      const sub = slide.supportingText.trim();
                                      const body = slide.body.trim();
                                      const isKickerAbove = idx > 0 && sub.length > 0 && sub.length <= 44;
                                      return (
                                        <div
                                          key={slide.id || idx}
                                          className="space-y-1 border-b border-[var(--border-color)]/60 pb-2.5 last:border-b-0 last:pb-0"
                                        >
                                          <div className="flex items-center justify-between gap-2">
                                            <span className="font-semibold text-[var(--editorial-highlight)]">
                                              Slide {idx + 1}
                                            </span>
                                            <span className="rounded-md border border-[var(--border-color)] bg-[var(--surface-primary)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
                                              {beat}
                                            </span>
                                          </div>

                                          {isKickerAbove ? (
                                            <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                                              {sub}
                                            </p>
                                          ) : null}

                                          <p className="text-xs font-semibold leading-snug text-[var(--text-primary)]">
                                            {slide.headline}
                                          </p>

                                          {!isKickerAbove && sub ? (
                                            <p className="text-[11px] text-[var(--text-secondary)]">{sub}</p>
                                          ) : null}

                                          {body ? (
                                            <p className="whitespace-pre-line text-[11px] leading-relaxed text-[var(--text-secondary)]">
                                              {body}
                                            </p>
                                          ) : null}
                                        </div>
                                      );
                                    })
                                  )}
                                </div>

                                {/* One-click Repurpose to Threads / LinkedIn / Carousel */}
                                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-color)]/60 pt-2">
                                  <span className="text-[11px] font-medium text-[var(--text-muted)]">
                                    Ubah ke format lain:
                                  </span>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {cardMode !== 'threads' ? (
                                      <Button
                                        size="xs"
                                        variant="outline"
                                        disabled={generating}
                                        onClick={() => handleRepurposePayload(cardPayload, 'Threads')}
                                      >
                                        <ThreadsIcon className="h-3 w-3" />
                                        <span>Generate ke Threads</span>
                                      </Button>
                                    ) : null}
                                    {cardMode !== 'linkedin' ? (
                                      <Button
                                        size="xs"
                                        variant="outline"
                                        disabled={generating}
                                        onClick={() => handleRepurposePayload(cardPayload, 'LinkedIn')}
                                      >
                                        <LinkedInIcon className="h-3 w-3" />
                                        <span>Generate ke LinkedIn</span>
                                      </Button>
                                    ) : null}
                                    {cardMode !== 'carousel' ? (
                                      <Button
                                        size="xs"
                                        variant="outline"
                                        disabled={generating}
                                        onClick={() => handleRepurposePayload(cardPayload, 'Instagram')}
                                      >
                                        <InstagramIcon className="h-3 w-3" />
                                        <span>Generate ke Carousel</span>
                                      </Button>
                                    ) : null}
                                  </div>
                                </div>
                              </div>

                              {cardMode === 'carousel' ? (
                                <div className="rounded-2xl rounded-tl-sm border border-[var(--border-color)] bg-[var(--surface-primary)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--text-primary)] shadow-xs space-y-2">
                                  <p>
                                    Draft ini sudah tampil di <strong>Live Preview</strong> sebelah kanan. Kalau mau
                                    dibuatkan versi <strong>Canva (PPT editable)</strong> atau mau{' '}
                                    <strong>edit ulang</strong> desainnya, tinggal tekan tombol di panel samping ya —
                                    atau beri tahu slide mana yang ingin kita poles lagi di sini.
                                  </p>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <Button
                                      size="xs"
                                      variant="outline"
                                      disabled={generating || preparingCanvaPpt}
                                      onClick={() => void handleGenerateAndEditInline()}
                                    >
                                      <Pencil className="h-3 w-3" />
                                      <span>Edit di Studio</span>
                                    </Button>
                                    <Button
                                      size="xs"
                                      variant="secondary"
                                      disabled={generating || preparingCanvaPpt}
                                      onClick={() => handlePrepareCanvaPptProduction()}
                                    >
                                      <Presentation className="h-3 w-3 text-[var(--editorial-highlight)]" />
                                      <span>Proses ke Canva (PPT)</span>
                                    </Button>
                                  </div>
                                </div>
                              ) : null}
                            </>
                          );
                        })() : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Bottom Composer Dock */}
          <div className="relative space-y-2 px-3 pb-3 pt-1 sm:px-4 sm:pb-3.5">
            {/* Validation / Column Mapping Panel (only when script or error active in left input) */}
            {(isStructuredMode || fileName || errors.length > 0) && !batchMode ? (
              <div className="space-y-2 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)]/95 p-2.5 text-xs shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      aria-label="Import format mode"
                      value={formatOverride}
                      onChange={(e) => {
                        const nextFmt = e.target.value as 'auto' | 'csv' | 'txt' | 'json';
                        setFormatOverride(nextFmt);
                        parsePasteContent(rawInput, fileName, undefined, nextFmt, scriptPanelOpen);
                      }}
                      className="rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-xs text-[var(--text-primary)]"
                    >
                      <option value="auto">Auto-detect</option>
                      <option value="csv">CSV</option>
                      <option value="txt">TXT</option>
                      <option value="json">JSON</option>
                    </select>
                    {fileName ? <Badge tone="neutral">{fileName}</Badge> : null}
                    {totalCsvProjects > 1 ? (
                      <button
                        type="button"
                        onClick={() => {
                          setBatchText(rawInput);
                          setBatchMode(true);
                        }}
                        className="text-xs font-medium text-[var(--editorial-highlight)] underline cursor-pointer"
                      >
                        {totalCsvProjects} deck terdeteksi → buka mode Batch
                      </button>
                    ) : null}
                  </div>
                  {scriptPanelOpen ? (
                    <button
                      type="button"
                      onClick={() => {
                        setScriptPanelOpen(false);
                        setFileName('');
                      }}
                      className="text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      Tutup Panel Script
                    </button>
                  ) : null}
                </div>

                {errors.length > 0 ? (
                  <div className="rounded-xl border border-[var(--danger-color)]/35 bg-[var(--danger-soft)] p-2 text-xs text-[var(--danger-color)]">
                    <p className="flex items-center gap-1.5 font-semibold">
                      <AlertCircle className="h-3.5 w-3.5" />
                      Validation Diagnostics ({errors.length})
                    </p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                      {errors.map((err, i) => (
                        <li key={`${err.path}-${i}`}>
                          <strong>{err.path}:</strong> {err.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Quick Suggestion Chips (only before first message) */}
            {!batchMode && messages.length === 0 && !isStructuredMode ? (
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <button
                  type="button"
                  onClick={() => showPromptAssistantReply('csv', '/prompt')}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] px-3 py-1 text-[11px] font-medium text-[var(--text-primary)] shadow-2xs transition-colors hover:bg-[var(--surface-secondary)] cs-focus cursor-pointer"
                >
                  <Terminal className="h-3 w-3 text-[var(--editorial-highlight)]" />
                  <span>/prompt — Minta Prompt AI</span>
                </button>
                <button
                  type="button"
                  onClick={() => executeSlashCommand('/brief')}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] px-3 py-1 text-[11px] font-medium text-[var(--text-primary)] shadow-2xs transition-colors hover:bg-[var(--surface-secondary)] cs-focus cursor-pointer"
                >
                  <Sparkles className="h-3 w-3 text-[var(--editorial-highlight)]" />
                  <span>/brief — Diskusi Ide Carousel</span>
                </button>
                <button
                  type="button"
                  onClick={() => executeSlashCommand('/ideation')}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] px-3 py-1 text-[11px] font-medium text-[var(--text-primary)] shadow-2xs transition-colors hover:bg-[var(--surface-secondary)] cs-focus cursor-pointer"
                >
                  <GitBranch className="h-3 w-3 text-[var(--editorial-highlight)]" />
                  <span>/ideation — Buat Content Ideation</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGenerating(true);
                    const thinkId = createMessageId('a-sample');
                    setMessages((prev) => [
                      ...prev,
                      { id: createMessageId('u'), role: 'user', text: 'Tempel contoh script CSV' },
                      {
                        id: thinkId,
                        role: 'assistant',
                        kind: 'thinking',
                        label: 'Cozel Agent sedang menyiapkan contoh script CSV...',
                      },
                    ]);
                    registerTimer(() => {
                      loadSampleIntoComposer('csv');
                      setMessages((prev) =>
                        prev.map((m) =>
                          m.id === thinkId
                            ? {
                                id: thinkId,
                                role: 'assistant',
                                kind: 'chat',
                                text: 'Contoh script **CSV** sudah dimuat ke kotak input & Live Preview di sebelah kanan! Kamu bisa langsung klik **Generate** atau edit teks CSV-nya sesuai kebutuhan.',
                              }
                            : m
                        )
                      );
                      setGenerating(false);
                    }, 650);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] px-3 py-1 text-[11px] font-medium text-[var(--text-primary)] shadow-2xs transition-colors hover:bg-[var(--surface-secondary)] cs-focus cursor-pointer"
                >
                  <Paperclip className="h-3 w-3 text-[var(--editorial-highlight)]" />
                  <span>Tempel Script / CSV</span>
                </button>
              </div>
            ) : null}

            {/* Mobile Remote Companion Strip — push chat result straight to PC Live Preview */}
            {!isGuestMode && (previewData || ideationTree) ? (
              <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] px-3 py-2 shadow-2xs lg:hidden">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11.5px] font-semibold text-[var(--text-primary)]">
                    {rightView === 'ideation' && ideationTree
                      ? `Bagan: ${ideationTree.mainNiche}`
                      : previewData
                        ? previewData.project.title || 'Draft Carousel Siap'
                        : ideationTree
                          ? `Bagan: ${ideationTree.mainNiche}`
                          : 'Hasil Siap'}
                  </p>
                  <p className="truncate text-[10px] text-[var(--text-muted)]">
                    {rightView === 'ideation' && ideationTree
                      ? `${computeIdeationAudit(ideationTree).pillarsCount} pillar • ${computeIdeationAudit(ideationTree).specificsCount} ide`
                      : previewData
                        ? `${previewData.slides.length} slide • ${livePreviewMode.toUpperCase()}`
                        : ''}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setAutoPushToPc(!autoPushToPc)}
                    title="Otomatis kirim hasil terbaru ke layar PC"
                    className={cn(
                      'inline-flex h-7 items-center rounded-full border px-2 text-[10px] font-semibold transition cursor-pointer',
                      autoPushToPc
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-800'
                        : 'border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-muted)]'
                    )}
                  >
                    Auto
                  </button>
                  <button
                    type="button"
                    disabled={pushingToPc}
                    onClick={() => void handlePushCurrentResultToPc(false)}
                    className={cn(
                      'inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[10.5px] font-bold shadow-2xs transition cursor-pointer disabled:opacity-60',
                      justPushedToPc
                        ? 'bg-emerald-600 text-white'
                        : desktopPeersCount > 0
                          ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)] hover:opacity-95'
                          : 'border border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-secondary)]'
                    )}
                  >
                    {pushingToPc ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : justPushedToPc ? (
                      <Check className="h-3 w-3" />
                    ) : (
                      <Monitor className="h-3 w-3" />
                    )}
                    <span>
                      {justPushedToPc
                        ? 'Terkirim'
                        : desktopPeersCount > 0
                          ? 'Kirim ke PC'
                          : 'PC Offline'}
                    </span>
                  </button>
                </div>
              </div>
            ) : null}

            {/* Floating Slash Command Autocomplete */}
            {showSlashMenu ? (
              <div
                role="listbox"
                aria-label="Slash commands"
                className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-1.5 shadow-lg"
              >
                {filteredSlashCommands.map((cmd, idx) => (
                  <button
                    key={cmd.command}
                    type="button"
                    role="option"
                    aria-selected={idx === slashIndex}
                    onClick={() => {
                      if (cmd.command === '/style ') {
                        setRawInput('/style ');
                        setSlashDismissed(true);
                        chatTextareaRef.current?.focus();
                        return;
                      }
                      executeSlashCommand(cmd.command);
                    }}
                    className={cn(
                      'flex w-full items-center justify-between gap-3 rounded-xl px-3 py-1.5 text-left text-xs transition-colors cursor-pointer',
                      idx === slashIndex
                        ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)]'
                    )}
                  >
                    <span className="font-mono font-semibold text-[var(--editorial-highlight)]">
                      {cmd.label}
                    </span>
                    <span className="truncate text-[11px] text-[var(--text-muted)]">{cmd.description}</span>
                  </button>
                ))}
              </div>
            ) : null}

            {/* Antigravity-Style Composer Box with Bottom [+] [Model Picker v] [Skills v] ... [Send] Bar */}
            <form onSubmit={handleFormSubmit}>
              <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-1.5 sm:p-2.5 shadow-sm">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.txt,.json,text/csv,text/plain,application/json"
                  className="sr-only"
                  onChange={handlePasteFile}
                />
                <input
                  ref={bioFileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) void handleBioScreenshotFile(file);
                  }}
                />

                <div>
                  <label htmlFor={chatInputId} className="sr-only">
                    Paste CSV, TXT, or JSON script
                  </label>
                  <textarea
                    ref={chatTextareaRef}
                    id={chatInputId}
                    rows={1}
                    value={rawInput}
                    onChange={(e) => handleRawInputChange(e.target.value)}
                    onKeyDown={handleChatKeyDown}
                    onPaste={handlePasteChatImage}
                    placeholder="Tanya Cozel, ketik /prompt, /ideation, tempel CSV, atau paste screenshot profil..."
                    className="cs-chat-textarea cs-scroller block w-full bg-transparent px-1 py-0.5 text-[13px] sm:text-sm leading-snug sm:leading-relaxed text-[var(--text-primary)] placeholder:text-[12px] sm:placeholder:text-sm placeholder:text-[var(--text-muted)] focus:outline-none"
                  />
                </div>

                {/* Composer Bottom Toolbar */}
                <div className="mt-1.5 sm:mt-2 flex items-center justify-between gap-1.5 sm:gap-2 pt-0.5 sm:pt-1">
                  <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 min-w-0">
                    {/* (+) Add Attachment Trigger */}
                    <div ref={attachWrapRef} className="relative">
                      <button
                        ref={attachTriggerRef}
                        type="button"
                        aria-label="Add attachment"
                        aria-expanded={attachMenuOpen}
                        aria-controls={attachMenuId}
                        aria-haspopup="menu"
                        onClick={() => {
                          setModelMenuOpen(false);
                          setRoleMenuOpen(false);
                          setAttachMenuOpen((v) => !v);
                        }}
                        className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-elevated)] cs-focus cursor-pointer"
                      >
                        <Plus className={cn('h-3.5 w-3.5 sm:h-4 sm:w-4 transition-transform', attachMenuOpen && 'rotate-45')} />
                      </button>

                      {attachMenuOpen ? (
                        <div
                          id={attachMenuId}
                          role="menu"
                          aria-label="Attachment options"
                          className="cs-popover-up absolute bottom-full left-0 z-40 mb-2 w-64 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-1.5 shadow-xl"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setAttachMenuOpen(false);
                              if (!useMonetizationStore.getState().guardProFeature('bio_optimizer')) {
                                return;
                              }
                              bioFileInputRef.current?.click();
                            }}
                            className="flex w-full items-start gap-2.5 rounded-xl px-3 py-2 text-left transition-colors hover:bg-[var(--surface-secondary)] cs-focus cursor-pointer"
                          >
                            <ImagePlus className="mt-0.5 h-4 w-4 shrink-0 text-[var(--editorial-highlight)]" />
                            <div>
                              <p className="text-xs font-semibold text-[var(--text-primary)]">
                                Bio Optimizer (Screenshot)
                                {useMonetizationStore.getState().isFreeRestricted() ? ' 🔒' : ''}
                              </p>
                              <p className="text-[11px] text-[var(--text-muted)]">
                                Upload screenshot profil IG / TikTok / LinkedIn
                              </p>
                            </div>
                          </button>

                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setAttachMenuOpen(false);
                              setBatchMode(false);
                              setScriptPanelOpen(true);
                              chatTextareaRef.current?.focus();
                            }}
                            className="flex w-full items-start gap-2.5 rounded-xl px-3 py-2 text-left transition-colors hover:bg-[var(--surface-secondary)] cs-focus cursor-pointer"
                          >
                            <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[var(--editorial-highlight)]" />
                            <div>
                              <p className="text-xs font-semibold text-[var(--text-primary)]">Input Script Manual</p>
                              <p className="text-[11px] text-[var(--text-muted)]">Tempel CSV, TXT, atau JSON di chat</p>
                            </div>
                          </button>

                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setAttachMenuOpen(false);
                              fileInputRef.current?.click();
                            }}
                            className="flex w-full items-start gap-2.5 rounded-xl px-3 py-2 text-left transition-colors hover:bg-[var(--surface-secondary)] cs-focus cursor-pointer"
                          >
                            <FileUp className="mt-0.5 h-4 w-4 shrink-0 text-[var(--editorial-highlight)]" />
                            <div>
                              <p className="text-xs font-semibold text-[var(--text-primary)]">Upload CSV / File</p>
                              <p className="text-[11px] text-[var(--text-muted)]">Pilih file .csv, .txt, atau .json</p>
                            </div>
                          </button>

                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setAttachMenuOpen(false);
                              setBatchMode(true);
                            }}
                            className="flex w-full items-start gap-2.5 rounded-xl px-3 py-2 text-left transition-colors hover:bg-[var(--surface-secondary)] cs-focus cursor-pointer"
                          >
                            <Layers className="mt-0.5 h-4 w-4 shrink-0 text-[var(--editorial-highlight)]" />
                            <div>
                              <p className="text-xs font-semibold text-[var(--text-primary)]">Batch Multi-Deck CSV</p>
                              <p className="text-[11px] text-[var(--text-muted)]">Generate banyak deck sekaligus</p>
                            </div>
                          </button>

                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setAttachMenuOpen(false);
                              void handleStartBlank();
                            }}
                            className="flex w-full items-start gap-2.5 rounded-xl px-3 py-2 text-left transition-colors hover:bg-[var(--surface-secondary)] cs-focus cursor-pointer"
                          >
                            <FilePlus2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--editorial-highlight)]" />
                            <div>
                              <p className="text-xs font-semibold text-[var(--text-primary)]">Mulai Blank Carousel</p>
                              <p className="text-[11px] text-[var(--text-muted)]">Buka deck kosong untuk edit manual</p>
                            </div>
                          </button>
                        </div>
                      ) : null}
                    </div>

                    {/* Connected AI Model Selector (only displays verified/available models + Built-in Agent) */}
                    <div ref={modelWrapRef} className="relative">
                      <button
                        ref={modelTriggerRef}
                        type="button"
                        aria-label="Select AI model"
                        aria-expanded={modelMenuOpen}
                        aria-controls={modelMenuId}
                        aria-haspopup="menu"
                        onClick={() => {
                          setAttachMenuOpen(false);
                          setRoleMenuOpen(false);
                          setModelMenuOpen((v) => !v);
                        }}
                        className="inline-flex h-7 sm:h-8 items-center gap-1 sm:gap-1.5 rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2 sm:px-3 text-[11px] sm:text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-elevated)] cs-focus cursor-pointer"
                      >
                        <span className="truncate max-w-[96px] sm:max-w-[150px]">{activeModelOption.label}</span>
                        <ChevronDown className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0 text-[var(--text-muted)]" />
                      </button>

                      {modelMenuOpen ? (
                        <div
                          id={modelMenuId}
                          role="menu"
                          aria-label="Connected AI models"
                          className="cs-popover-up absolute bottom-full left-0 z-40 mb-2 w-80 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-1.5 text-[var(--text-primary)] shadow-xl"
                        >
                          <div className="flex items-center justify-between gap-2 px-3 py-1.5">
                            <p className="text-[11px] font-medium text-[var(--text-muted)]">Model Terhubung</p>
                            <div className="flex items-center gap-1.5">
                              {connectedModels.some((m) => m.tier === 'paid') ? (
                                <div className="inline-flex rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] p-0.5 text-[10px]">
                                  {(
                                    [
                                      ['free', 'Free'],
                                      ['all', 'Semua'],
                                    ] as const
                                  ).map(([key, label]) => (
                                    <button
                                      key={key}
                                      type="button"
                                      onClick={() => setModelTierFilter(key)}
                                      className={cn(
                                        'rounded-md px-1.5 py-0.5 font-medium transition-colors cursor-pointer',
                                        modelTierFilter === key
                                          ? 'bg-[var(--surface-primary)] text-[var(--text-primary)] shadow-2xs'
                                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                      )}
                                    >
                                      {label}
                                    </button>
                                  ))}
                                </div>
                              ) : null}
                              <button
                                type="button"
                                disabled={refreshingModels}
                                onClick={() => {
                                  setRefreshingModels(true);
                                  void refreshConnectedProviderModels({ force: true })
                                    .then((res) => {
                                      pushToast({
                                        title: 'Daftar model AI diperbarui',
                                        description:
                                          res.refreshedProviders.length > 0
                                            ? `${res.totalModels} model terbaru siap dipilih.`
                                            : 'Semua model sudah sinkron dengan API provider.',
                                        variant: 'success',
                                      });
                                    })
                                    .finally(() => setRefreshingModels(false));
                                }}
                                title="Cek & muat model baru otomatis dari API provider"
                                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50 cursor-pointer"
                              >
                                <RefreshCw className={cn('h-3 w-3', refreshingModels && 'animate-spin')} />
                                <span>Refresh</span>
                              </button>
                            </div>
                          </div>
                          <div className="cs-scroller max-h-60 space-y-0.5 overflow-y-auto">
                            {connectedModels
                              .filter(
                                (opt) =>
                                  modelTierFilter === 'all' ||
                                  opt.tier === 'free' ||
                                  opt.key === activeModelOption.key
                              )
                              .map((opt) => {
                                const selected = opt.key === activeModelOption.key;
                                const isPaid = opt.tier === 'paid';
                                return (
                                  <button
                                    key={opt.key}
                                    type="button"
                                    role="menuitemradio"
                                    aria-checked={selected}
                                    onClick={() => handleSelectConnectedModel(opt)}
                                    className={cn(
                                      'flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition-colors hover:bg-[var(--surface-secondary)] cs-focus cursor-pointer',
                                      selected
                                        ? 'bg-[var(--accent-soft)] font-semibold text-[var(--text-primary)]'
                                        : 'text-[var(--text-primary)]'
                                    )}
                                  >
                                    <span className="flex min-w-0 items-center gap-2">
                                      <span className="truncate">{opt.label}</span>
                                      <span
                                        className={cn(
                                          'rounded-md border px-1.5 py-0.5 text-[10px] font-medium',
                                          selected
                                            ? 'border-[var(--editorial-highlight)]/30 bg-[var(--surface-primary)] text-[var(--editorial-highlight)]'
                                            : 'border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-secondary)]'
                                        )}
                                      >
                                        {opt.badge}
                                      </span>
                                    </span>
                                    <span className="flex shrink-0 items-center gap-1.5">
                                      <span
                                        className={cn(
                                          'rounded-md border px-1.5 py-0.5 text-[10px] font-semibold',
                                          isPaid
                                            ? 'border-[var(--warning-color)]/30 bg-[var(--warning-soft)] text-[var(--warning-color)]'
                                            : 'border-[var(--success-color)]/25 bg-[var(--success-soft)] text-[var(--success-color)]'
                                        )}
                                      >
                                        {isPaid ? 'Paid' : 'Free'}
                                      </span>
                                      {selected ? (
                                        <Check className="h-3.5 w-3.5 shrink-0 text-[var(--editorial-highlight)]" />
                                      ) : null}
                                    </span>
                                  </button>
                                );
                              })}
                          </div>

                          {/* Usage / Quota Strip (Free shows remaining limits; Pro shows Unlimited) */}
                          {(() => {
                            const mon = useMonetizationStore.getState();
                            const restricted = mon.isFreeRestricted();
                            if (!restricted) {
                              return (
                                <div className="mt-1.5 flex items-center justify-between rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1.5 text-[10.5px]">
                                  <span className="font-semibold text-emerald-800">
                                    {mon.config.isEnabled
                                      ? mon.subscription.tierName !== 'Free'
                                        ? `Paket ${mon.subscription.tierName}`
                                        : 'Akses Penuh'
                                      : 'Akses Penuh'}
                                  </span>
                                  <span className="rounded-full bg-emerald-600/15 px-2 py-0.5 font-bold text-emerald-800">
                                    Unlimited
                                  </span>
                                </div>
                              );
                            }

                            const msgCounter = mon.counters['assistant_msg'];
                            const msgUsed = msgCounter?.usedCount ?? 0;
                            const msgLimit = FREE_TIER_LIMITS.assistantMessagesPerWindow;
                            const msgPct = Math.min(100, Math.round((msgUsed / msgLimit) * 100));
                            const cooldownText =
                              msgUsed >= msgLimit && msgCounter?.cooldownUntil
                                ? formatCooldownRemaining(msgCounter.cooldownUntil)
                                : '';
                            const deckUsed =
                              mon.counters[`deck_daily:${getTodayQuotaDateKey()}`]?.usedCount ?? 0;
                            const textUsed = mon.counters['text_generate']?.usedCount ?? 0;
                            const ideationUsed = mon.counters['ideation_create']?.usedCount ?? 0;

                            return (
                              <div className="mt-1.5 space-y-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/65 p-2.5 text-[10.5px]">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-[var(--text-primary)]">
                                    Usage Paket Free
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setModelMenuOpen(false);
                                      mon.openUpgradeModal();
                                    }}
                                    className="font-bold text-amber-700 hover:underline cursor-pointer"
                                  >
                                    Upgrade Pro →
                                  </button>
                                </div>

                                <div className="space-y-1">
                                  <div className="flex items-center justify-between text-[10px] text-[var(--text-secondary)]">
                                    <span>Pesan Assistant</span>
                                    <span className="font-mono font-semibold text-[var(--text-primary)]">
                                      {msgUsed}/{msgLimit}
                                    </span>
                                  </div>
                                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-color)]">
                                    <div
                                      className={`h-full rounded-full transition-all ${
                                        msgPct >= 90 ? 'bg-amber-600' : 'bg-[var(--accent-color)]'
                                      }`}
                                      style={{ width: `${msgPct}%` }}
                                    />
                                  </div>
                                  {cooldownText ? (
                                    <p className="text-[9.5px] font-medium text-amber-700">
                                      Reset kuota dalam {cooldownText}
                                    </p>
                                  ) : null}
                                </div>

                                <div className="grid grid-cols-3 gap-1 pt-0.5 text-center text-[9.5px] text-[var(--text-secondary)]">
                                  <div className="rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] px-1 py-1">
                                    <p className="text-[var(--text-muted)]">Deck/hr</p>
                                    <p className="font-mono font-bold text-[var(--text-primary)]">
                                      {deckUsed}/{FREE_TIER_LIMITS.maxDecksPerDay}
                                    </p>
                                  </div>
                                  <div className="rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] px-1 py-1">
                                    <p className="text-[var(--text-muted)]">Teks</p>
                                    <p className="font-mono font-bold text-[var(--text-primary)]">
                                      {textUsed}/{FREE_TIER_LIMITS.maxTextPlatformGenerates}
                                    </p>
                                  </div>
                                  <div className="rounded-lg border border-[var(--border-color)] bg-[var(--surface-primary)] px-1 py-1">
                                    <p className="text-[var(--text-muted)]">Ideation</p>
                                    <p className="font-mono font-bold text-[var(--text-primary)]">
                                      {ideationUsed}/{FREE_TIER_LIMITS.maxIdeations}
                                    </p>
                                  </div>
                                </div>
                              </div>
                            );
                          })()}

                          <div className="mt-1 border-t border-[var(--border-color)] pt-1">
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setModelMenuOpen(false);
                                window.dispatchEvent(
                                  new CustomEvent('carousel:open-settings', { detail: { tab: 'ai-sync' } })
                                );
                              }}
                              className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cs-focus cursor-pointer"
                            >
                              <span>Hubungkan AI Lain di Settings</span>
                              <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </div>

                    {/* AI Role / Persona Selector (sits beside Agent/Model picker; Skills moved to Settings -> AI) */}
                    <div ref={roleWrapRef} className="relative">
                      <button
                        ref={roleTriggerRef}
                        type="button"
                        aria-label="Select AI role"
                        aria-expanded={roleMenuOpen}
                        aria-controls={roleMenuId}
                        aria-haspopup="menu"
                        onClick={() => {
                          setAttachMenuOpen(false);
                          setModelMenuOpen(false);
                          setRoleMenuOpen((v) => !v);
                        }}
                        className="inline-flex h-7 sm:h-8 items-center gap-1 sm:gap-1.5 rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2 sm:px-3 text-[11px] sm:text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-elevated)] cs-focus cursor-pointer"
                      >
                        <Briefcase className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0 text-[var(--editorial-highlight)]" />
                        <span className="truncate max-w-[100px] sm:max-w-[140px]">{activeRole.name}</span>
                        <ChevronDown className="h-2.5 w-2.5 sm:h-3 sm:w-3 shrink-0 text-[var(--text-muted)]" />
                      </button>

                      {roleMenuOpen ? (
                        <div
                          id={roleMenuId}
                          role="menu"
                          aria-label="AI roles"
                          className="cs-popover-up absolute bottom-full left-0 z-40 mb-2 w-76 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-1.5 text-xs shadow-2xl"
                        >
                          <p className="px-3 py-1.5 text-[11px] font-semibold text-[var(--text-muted)]">
                            Pilih Role / Sudut Pandang AI
                          </p>
                          <div className="cs-scroller max-h-60 space-y-0.5 overflow-y-auto">
                            {BUILTIN_AGENT_ROLES.map((roleOpt) => {
                              const selected = roleOpt.id === activeRoleId;
                              return (
                                <button
                                  key={roleOpt.id}
                                  type="button"
                                  role="menuitemradio"
                                  aria-checked={selected}
                                  onClick={() => {
                                    setActiveRoleId(roleOpt.id);
                                    saveSelectedAgentRole(roleOpt.id);
                                    setRoleMenuOpen(false);
                                    pushToast({
                                      title: `Role aktif: ${roleOpt.name}`,
                                      description: roleOpt.tagline,
                                      variant: 'info',
                                    });
                                  }}
                                  className={cn(
                                    'flex w-full items-start justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors hover:bg-[var(--surface-secondary)] cs-focus cursor-pointer',
                                    selected && 'bg-[var(--accent-soft)]'
                                  )}
                                >
                                  <span className="min-w-0">
                                    <span className="block font-semibold text-[var(--text-primary)]">
                                      {roleOpt.name}
                                    </span>
                                    <span className="block text-[10px] leading-snug text-[var(--text-muted)]">
                                      {roleOpt.tagline}
                                    </span>
                                  </span>
                                  {selected ? (
                                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--editorial-highlight)]" />
                                  ) : null}
                                </button>
                              );
                            })}
                          </div>

                          <div className="mt-1 border-t border-[var(--border-color)] pt-1">
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setRoleMenuOpen(false);
                                window.dispatchEvent(
                                  new CustomEvent('carousel:open-settings', { detail: { tab: 'skills' } })
                                );
                              }}
                              className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cs-focus cursor-pointer"
                            >
                              <span>Kelola AI Skills ({enabledSkillsCount} aktif) di Settings</span>
                              <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  </div>

                  {/* Send / Stop Message Button */}
                  {generating || preparingCanvaPpt || expandingIdeation ? (
                    <button
                      type="button"
                      onClick={handleStopGeneration}
                      aria-label="Hentikan proses"
                      title="Hentikan proses"
                      className="cs-press flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full bg-[var(--text-primary)] text-[var(--surface-primary)] transition-opacity hover:opacity-85 cs-focus cursor-pointer"
                    >
                      <Square className="h-3 w-3 sm:h-3.5 sm:w-3.5 fill-current" />
                    </button>
                  ) : (
                    <button
                      type="submit"
                      aria-label="Send message"
                      disabled={!rawInput.trim() && !previewData}
                      className="cs-press flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent-color)] text-[var(--accent-foreground)] transition-opacity hover:bg-[var(--accent-hover)] disabled:opacity-40 cs-focus cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ArrowUp className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                    </button>
                  )}
                </div>
              </div>
            </form>
            <p className="mt-1 sm:mt-2 px-1 sm:px-2 text-center text-[9.5px] sm:text-[10.5px] leading-tight sm:leading-snug text-[var(--text-muted)]/85">
              Jawaban Cozel adalah draf awal — tetap review dan sesuaikan lagi dengan pemikiran serta karaktermu sebelum digunakan.
            </p>
          </div>
        </section>

        {/* RESIZE HANDLE — Adjust left Chat & right Live Preview proportions manually */}
        <div
          role="separator"
          tabIndex={0}
          aria-orientation="vertical"
          aria-label="Atur lebar panel chat dan Live Preview"
          aria-valuemin={embeddedEditorProjectId ? 26 : 34}
          aria-valuemax={68}
          aria-valuenow={Math.round(splitRatio)}
          title="Geser kiri/kanan untuk ubah ukuran panel (klik 2x untuk reset)"
          onPointerDown={(e) => {
            e.preventDefault();
            setIsResizingSplit(true);
          }}
          onDoubleClick={() => setSplitRatio(embeddedEditorProjectId ? 28 : 52)}
          onKeyDown={(e) => {
            const minLeft = embeddedEditorProjectId ? 26 : 34;
            if (e.key === 'ArrowLeft') {
              e.preventDefault();
              setSplitRatio((prev) => Math.max(minLeft, prev - 2));
            } else if (e.key === 'ArrowRight') {
              e.preventDefault();
              setSplitRatio((prev) => Math.min(68, prev + 2));
            }
          }}
          className="group hidden w-2.5 shrink-0 cursor-col-resize items-center justify-center rounded-full cs-focus lg:flex"
        >
          <span
            aria-hidden="true"
            className={cn(
              'h-12 w-1 rounded-full transition-colors',
              isResizingSplit
                ? 'bg-[var(--editorial-highlight)]'
                : 'bg-[var(--border-color)] group-hover:bg-[var(--editorial-highlight)]/75'
            )}
          />
        </div>

        {/* RIGHT PANE — Live Preview Stage OR Full Photoshop-style Inline Editor (Desktop only; mobile focuses on Chat + Remote to PC) */}
        <aside
          aria-label="Live Preview Panel"
          className={cn(
            'hidden lg:flex w-full min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] shadow-xs transition-[padding] duration-300 ease-out lg:flex-1 lg:min-w-[340px]',
            embeddedEditorProjectId ? 'p-0' : 'gap-2 p-3'
          )}
        >
          {embeddedEditorProjectId ? (
            <div
              key={`embedded-editor-${embeddedEditorProjectId}`}
              className="cs-editor-reveal flex min-h-0 flex-1 flex-col overflow-hidden"
            >
              <Suspense fallback={<PageSkeleton />}>
                <EmbeddedCarouselEditor
                  embeddedProjectId={embeddedEditorProjectId}
                  embeddedInitialSlide={activePreviewIndex}
                  onExitEmbedded={handleExitEmbeddedEditor}
                />
              </Suspense>
            </div>
          ) : (
            <div
              key="live-preview-stage"
              className="cs-panel-stack-in flex min-h-0 flex-1 flex-col justify-between gap-2"
            >
          {/* Right Top Header: Preview Status + View Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {rightView === 'bio'
                  ? 'Bio Optimizer Whiteboard'
                  : rightView === 'ideation'
                    ? 'Content Ideation Map'
                    : rightView === 'phasing'
                      ? 'Content Phasing & Timeline'
                      : 'Live Preview'}
              </h2>
              {rightView === 'carousel' ? (
                <>
                  {detectedFormat !== 'unknown' ? (
                    <Badge tone="accent">Detected: {detectedFormat.toUpperCase()}</Badge>
                  ) : null}
                  {previewData ? (
                    <Badge tone="success">
                      {livePreviewMode === 'threads'
                        ? `${previewData.slides.length} cabang Threads`
                        : livePreviewMode === 'linkedin'
                          ? `${payloadToLinkedInText(previewData).wordCount} kata LinkedIn`
                          : `${previewData.slides.length} slides`}{' '}
                      • {previewData.project.title}
                    </Badge>
                  ) : (
                    <Badge tone="neutral">Menunggu Script</Badge>
                  )}
                </>
              ) : rightView === 'bio' ? (
                bioResult ? (
                  <Badge tone="success">
                    {bioResult.platform.toUpperCase()} • Skor {bioResult.beforeScore} → {bioResult.afterScore}
                  </Badge>
                ) : (
                  <Badge tone="neutral">Upload Screenshot Profil</Badge>
                )
              ) : rightView === 'ideation' ? (
                ideationTree ? (
                  <Badge tone="accent">
                    {computeIdeationAudit(ideationTree).specificsCount} ide spesifik
                  </Badge>
                ) : (
                  <Badge tone="neutral">Belum ada bagan</Badge>
                )
              ) : phasingPlan ? (
                <Badge tone="accent">
                  {phasingPlan.items.length} konten • {phasingPlan.monthLabel}
                </Badge>
              ) : (
                <Badge tone="neutral">Siap dijadwalkan</Badge>
              )}
            </div>

            <SlidingPillTrack
              activeKey={rightView}
              className="inline-flex items-center rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)] p-0.5 text-[11px]"
              pillClassName="rounded-full bg-[var(--surface-primary)] shadow-2xs"
            >
              {(
                [
                  ['carousel', 'Carousel'],
                  ['bio', 'Bio Optimizer'],
                  [
                    'ideation',
                    ideationTree
                      ? `Content Ideation (${computeIdeationAudit(ideationTree).specificsCount})`
                      : 'Content Ideation',
                  ],
                  [
                    'phasing',
                    phasingPlan
                      ? `Phasing & Timeline (${phasingPlan.items.length})`
                      : 'Phasing & Timeline',
                  ],
                ] as const
              ).map(([viewKey, label]) => (
                <button
                  key={viewKey}
                  type="button"
                  data-pill-active={rightView === viewKey ? 'true' : undefined}
                  onClick={() => {
                    if (
                      viewKey === 'bio' &&
                      !useMonetizationStore.getState().guardProFeature('bio_optimizer')
                    ) {
                      return;
                    }
                    if (
                      viewKey === 'phasing' &&
                      !useMonetizationStore.getState().guardProFeature('ideation_phasing_timeline')
                    ) {
                      return;
                    }
                    setRightView(viewKey);
                  }}
                  className={cn(
                    'relative z-10 rounded-full px-2.5 py-1 font-medium transition-colors duration-200 cs-focus cursor-pointer',
                    rightView === viewKey
                      ? 'font-semibold text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  )}
                >
                  {label}
                  {(viewKey === 'bio' || viewKey === 'phasing') &&
                  useMonetizationStore.getState().isFreeRestricted()
                    ? ' 🔒'
                    : ''}
                </button>
              ))}
            </SlidingPillTrack>
          </div>

          {/* Enlarged Live Preview Stage (fills vertical height cleanly without cropping) */}
          <div className="flex flex-1 min-h-0 flex-col gap-2 overflow-hidden">
            {rightView === 'carousel' ? (
              <>
                {/* 3-Mode Live Preview Switcher: Carousel Gambar | Threads Teks | LinkedIn Teks */}
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 px-0.5">
                  <SlidingPillTrack
                    activeKey={livePreviewMode}
                    role="tablist"
                    aria-label="Mode Live Preview"
                    className="inline-flex items-center rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-0.5 text-[11px]"
                    pillClassName="rounded-lg bg-[var(--surface-primary)] shadow-2xs"
                  >
                    {(
                      [
                        ['carousel', 'Carousel Visual'],
                        ['threads', 'Threads'],
                        ['linkedin', 'LinkedIn'],
                      ] as const
                    ).map(([modeKey, modeLabel]) => (
                      <button
                        key={modeKey}
                        type="button"
                        role="tab"
                        data-pill-active={livePreviewMode === modeKey ? 'true' : undefined}
                        aria-selected={livePreviewMode === modeKey}
                        onClick={() => {
                          if (
                            (modeKey === 'threads' || modeKey === 'linkedin') &&
                            !useMonetizationStore.getState().guardProFeature('text_live_view')
                          ) {
                            return;
                          }
                          setLivePreviewMode(modeKey);
                        }}
                        className={cn(
                          'relative z-10 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-medium transition-colors duration-200 cs-focus cursor-pointer',
                          livePreviewMode === modeKey
                            ? 'font-semibold text-[var(--text-primary)]'
                            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        )}
                      >
                        {modeKey === 'carousel' ? (
                          <InstagramIcon className="h-3 w-3" />
                        ) : modeKey === 'threads' ? (
                          <ThreadsIcon className="h-3 w-3" />
                        ) : (
                          <LinkedInIcon className="h-3 w-3" />
                        )}
                        <span>
                          {modeLabel}
                          {(modeKey === 'threads' || modeKey === 'linkedin') &&
                          useMonetizationStore.getState().isFreeRestricted()
                            ? ' 🔒'
                            : ''}
                        </span>
                      </button>
                    ))}
                  </SlidingPillTrack>

                  <span className="text-[10.5px] text-[var(--text-muted)]">
                    {livePreviewMode === 'threads'
                      ? 'Edit & salin per kartu (tanpa gambar)'
                      : livePreviewMode === 'linkedin'
                        ? 'Preview teks & simulasi "...selengkapnya"'
                        : 'Preview visual slide'}
                  </span>
                </div>

                {livePreviewMode === 'carousel' ? (
                  <section
                    aria-roledescription="carousel"
                    aria-label="Live carousel preview"
                    className="relative flex flex-1 min-h-0 flex-col justify-between overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/70 p-2.5"
                  >
                    {/* Controls precede track in DOM order (modern-web-guidance: carousel) */}
                    <div className="flex shrink-0 items-center justify-between gap-2 pb-1">
                      <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                        {renderedPreviewSlides.length > 0 ? (
                          <>
                            Slide {activePreviewIndex + 1} / {renderedPreviewSlides.length} •{' '}
                            <span className="text-[var(--text-muted)]">
                              {renderedPreviewSlides[activePreviewIndex]?.slide.layout}
                            </span>
                          </>
                        ) : (
                          <span className="text-[var(--text-muted)]">
                            Menunggu script siap • {selectedTemplate.name} ({aspectRatio})
                          </span>
                        )}
                      </span>

                      <div className="flex items-center gap-1">
                        <button
                          ref={prevButtonRef}
                          type="button"
                          aria-label="Previous preview slide"
                          disabled={
                            renderedPreviewSlides.length <= 1 ||
                            (renderedPreviewSlides.length < 3 && activePreviewIndex === 0)
                          }
                          onClick={() => handleStepPreview(-1)}
                          className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] disabled:opacity-40 cs-focus cursor-pointer"
                        >
                          <ChevronLeft className="h-3.5 w-3.5" />
                        </button>
                        <button
                          ref={nextButtonRef}
                          type="button"
                          aria-label="Next preview slide"
                          disabled={
                            renderedPreviewSlides.length <= 1 ||
                            (renderedPreviewSlides.length < 3 &&
                              activePreviewIndex === renderedPreviewSlides.length - 1)
                          }
                          onClick={() => handleStepPreview(1)}
                          className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] disabled:opacity-40 cs-focus cursor-pointer"
                        >
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {renderedPreviewSlides.length > 0 ? (
                      <>
                        <div
                          ref={previewTrackRef}
                          tabIndex={0}
                          role="group"
                          aria-label="Preview slides"
                          className="cs-preview-track cs-scroller flex-1 min-h-0 items-stretch"
                        >
                          {renderedPreviewSlides.map(({ slide, width, height, svgUrl, index }) => (
                            <div
                              key={slide.id}
                              role="group"
                              aria-roledescription="slide"
                              aria-label={`${index + 1} of ${renderedPreviewSlides.length}`}
                              className="flex h-full w-full min-h-0 items-center justify-center overflow-hidden p-1.5"
                            >
                              <SlideCanvasPreviewImg
                                slide={slide}
                                logicalWidth={width}
                                logicalHeight={height}
                                fallbackSvgUrl={svgUrl}
                                previewWidth={640}
                                eager={Math.abs(index - activePreviewIndex) <= 1}
                                alt={`Preview slide ${index + 1}: ${slide.headline}`}
                                className="max-h-full max-w-full h-auto w-auto rounded-xl border border-black/15 shadow-sm object-contain"
                              />
                            </div>
                          ))}
                        </div>

                        <p className="sr-only" role="status" aria-live="polite">
                          {settledAnnouncement}
                        </p>

                        <nav aria-label="Choose a preview slide" className="shrink-0 pt-1 flex items-center justify-center gap-1">
                          {renderedPreviewSlides.map(({ slide, index }) => {
                            const active = index === activePreviewIndex;
                            return (
                              <button
                                key={slide.id}
                                type="button"
                                aria-label={`Preview slide ${index + 1}`}
                                aria-current={active ? 'true' : undefined}
                                onClick={() => scrollPreviewToSlide(index)}
                                className="flex h-6 min-w-6 items-center justify-center rounded-full px-1 cs-focus cursor-pointer"
                              >
                                <span
                                  aria-hidden="true"
                                  className={cn(
                                    'block h-2 rounded-full transition-all',
                                    active
                                      ? 'w-5 border border-[var(--text-primary)] bg-[var(--accent-color)]'
                                      : 'w-2 bg-[var(--border-color)]'
                                  )}
                                />
                              </button>
                            );
                          })}
                        </nav>
                      </>
                    ) : (
                      <div className="flex flex-1 min-h-0 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--surface-primary)]/50 p-5 text-center">
                        <div className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-muted)]">
                          <Layers className="h-4 w-4" />
                        </div>
                        <div className="max-w-xs space-y-1">
                          <p className="text-xs font-semibold text-[var(--text-primary)]">
                            Live Preview Belum Aktif
                          </p>
                          <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                            Live Preview akan tampil otomatis setelah script siap dari chat AI Agent atau setelah Anda menempel/upload CSV/TXT.
                          </p>
                        </div>
                        <Badge tone="neutral">
                          Tema aktif: {selectedTemplate.name} • {aspectRatio}
                        </Badge>
                      </div>
                    )}
                  </section>
                ) : (
                  <SocialTextPreview
                    mode={livePreviewMode}
                    payload={previewData}
                    defaultDisplayName={displayName || 'Creator'}
                    defaultTopicLabel={ideationTree?.mainNiche || 'Content Strategist'}
                    onChangePayload={(next) => setPreviewData(next)}
                    savingToDecks={savingTextDeck}
                    savedDeckId={savedTextDeckIds[livePreviewMode] || null}
                    onSaveToDecks={
                      previewData
                        ? () => void handleSaveSocialTextToDecks(previewData, livePreviewMode)
                        : undefined
                    }
                    onOpenTextEditor={(deckId) => navigate(`/text-editor/${deckId}`)}
                  />
                )}
              </>
            ) : rightView === 'bio' ? (
              <Suspense fallback={<PageSkeleton />}>
                <BioOptimizerBoard
                  result={bioResult}
                  screenshotDataUrl={bioScreenshotDataUrl}
                  analyzing={analyzingBio}
                  isSaved={Boolean(activeSavedBioId)}
                  onUploadScreenshot={(file) => void handleBioScreenshotFile(file)}
                  onApplyEffectiveBio={() => {
                    setBioResult((prev) => (prev ? { ...prev, optimizedApplied: true } : prev));
                    pushToast({
                      title: 'Bio efektif diterapkan',
                      description: 'Screenshot mentah otomatis dibersihkan agar tidak membebani database.',
                      variant: 'success',
                    });
                  }}
                  onPurgeScreenshot={() => {
                    setBioScreenshotDataUrl(null);
                  }}
                  onRequestFreshSuggestion={() => void handleRefineBioSuggestion()}
                  onSaveResult={() => {
                    if (!bioResult) return;
                    const saved = saveBioAnalysis(bioResult, activeSavedBioId);
                    setActiveSavedBioId(saved.id);
                    setBioResult(saved.result);
                    setBioScreenshotDataUrl(null);
                    pushToast({
                      title: 'Hasil analisa bio disimpan',
                      description: 'Tersimpan ringan di halaman Arsip Bio (tanpa gambar mentah).',
                      variant: 'success',
                    });
                  }}
                  onOpenSavedLibrary={() => navigate('/bio-library')}
                />
              </Suspense>
            ) : rightView === 'ideation' ? (
              <ContentIdeationBoard
                tree={ideationTree}
                expanding={expandingIdeation}
                savingBoard={savingIdeationBoard}
                isBoardSaved={Boolean(activeIdeationBoardId)}
                selectedForTimelineIds={selectedTimelineIdeaIds}
                onToggleSelectForTimeline={handleToggleSelectForTimeline}
                onClearTimelineSelection={() => setSelectedTimelineIdeaIds([])}
                onOpenCreatePhasingModal={() => setPhasingModalOpen(true)}
                onSaveBoard={() => void handleSaveCurrentIdeation()}
                onStartIdeationInChat={() => executeSlashCommand('/ideation')}
                onSelectIdeaForAngles={handleSelectIdeaForAngles}
                onSelectIdeaDirectScript={handleSelectIdeaDirectScript}
                onDrillDownIdea={handleDrillDownIdea}
                onToggleIdeaStatus={handleToggleIdeationStatus}
              />
            ) : (
              <ContentPhasingTimelineBoard
                tree={ideationTree}
                plan={phasingPlan}
                onGoToIdeation={() => setRightView('ideation')}
                onChangeMonth={handleChangePhasingMonth}
                onChangeStrategy={handleChangePhasingStrategy}
                onMoveItemDate={handleMovePhasingItemDate}
                onRemoveItem={handleRemovePhasingItem}
                onCreateScriptFromItem={handleCreateScriptFromScheduledItem}
              />
            )}

            {/* Collapsible Slide Layout & CSV Column Editor when previewData exists on Carousel visual mode */}
            {previewData && rightView === 'carousel' && livePreviewMode === 'carousel' ? (
              <details className="group rounded-xl border border-[var(--border-color)]/80 bg-[var(--surface-secondary)]/55 px-3 py-1.5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] [&::-webkit-details-marker]:hidden">
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-[var(--editorial-highlight)]" />
                    <span className="truncate">Edit Judul, Layout &amp; Column Mapping</span>
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1.5">
                    <span className="rounded-full bg-[var(--surface-primary)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
                      {previewData.slides.length} slide
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)] transition-transform group-open:rotate-90" />
                  </span>
                </summary>
                <div className="cs-scroller mt-2 max-h-52 space-y-2 overflow-y-auto pr-0.5">
                  {detectedFormat === 'csv' && csvHeaders.length > 0 && csvMapping ? (
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {(Object.keys(csvMapping) as Array<keyof CsvColumnMapping>).map((field) => (
                        <label key={field} className="text-[11px] text-[var(--text-secondary)]">
                          {field}
                          <select
                            value={csvMapping[field]}
                            onChange={(e) => {
                              const nextMap = { ...csvMapping, [field]: e.target.value };
                              setCsvMapping(nextMap);
                              const built = buildCanonicalFromCsvRows(csvRows, nextMap);
                              setErrors(built.errors);
                              setPreviewData(built.projects[0] || null);
                            }}
                            className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-xs text-[var(--text-primary)]"
                          >
                            <option value="">(Unmapped)</option>
                            {csvHeaders.map((h) => (
                              <option key={h} value={h}>
                                {h}
                              </option>
                            ))}
                          </select>
                        </label>
                      ))}
                    </div>
                  ) : null}

                  <div className="space-y-1.5">
                    {previewData.slides.map((s, idx) => (
                      <div
                        key={s.id}
                        className="grid grid-cols-1 items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-2 sm:grid-cols-12"
                      >
                        <div className="flex items-center gap-1.5 sm:col-span-5">
                          <span className="text-xs font-semibold text-[var(--text-muted)]">#{idx + 1}</span>
                          <select
                            aria-label={`Slide ${idx + 1} layout`}
                            value={renderedPreviewSlides[idx]?.slide.layout || s.layout}
                            onChange={(e) => {
                              const next = [...previewData.slides];
                              next[idx] = {
                                ...s,
                                layout: e.target.value as LayoutId,
                                layoutLocked: true,
                              };
                              setPreviewData({ ...previewData, slides: next });
                            }}
                            className="flex-1 rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-xs"
                          >
                            {LAYOUT_DEFINITIONS.map((l) => (
                              <option key={l.id} value={l.id}>
                                {l.name}
                              </option>
                            ))}
                          </select>
                          <input
                            type="color"
                            aria-label={`Slide ${idx + 1} background`}
                            value={s.background || '#FFFFFF'}
                            onChange={(e) => {
                              const next = [...previewData.slides];
                              next[idx] = { ...s, background: e.target.value.toUpperCase() };
                              setPreviewData({ ...previewData, slides: next });
                            }}
                            className="h-6 w-6 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
                          />
                        </div>
                        <input
                          type="text"
                          value={s.headline}
                          onChange={(e) => {
                            const next = [...previewData.slides];
                            next[idx] = { ...s, headline: e.target.value };
                            setPreviewData({ ...previewData, slides: next });
                          }}
                          className="rounded-lg border border-[var(--border-color)] bg-[var(--input-background)] px-2 py-1 text-xs font-medium sm:col-span-7"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </details>
            ) : null}
          </div>

          {/* Horizontal Theme Gallery + Bottom Fonts/Ratio + Unified Studio Action Bar (hidden in guest mode) */}
          {!isGuestMode && rightView === 'carousel' && livePreviewMode === 'carousel' ? (
            <div className="space-y-2.5 rounded-2xl border border-[var(--border-color)]/80 bg-[var(--surface-secondary)]/35 p-3">
              {/* Header: Theme Gallery Title + Palette Toggle + Scroll Arrows */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Theme Gallery
                  </span>
                  <span className="rounded-full border border-[var(--border-color)]/70 bg-[var(--surface-primary)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--text-primary)]">
                    {selectedTemplate.name}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border-color)]/80 bg-[var(--surface-primary)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
                    <input
                      type="checkbox"
                      aria-label="Terapkan warna tema"
                      checked={applyThemePalette}
                      onChange={(e) => setApplyThemePalette(e.target.checked)}
                      className="h-3 w-3 rounded accent-[var(--accent-color)]"
                    />
                    <span>Warna tema</span>
                  </label>

                  <div className="hidden sm:inline-flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="Geser galeri tema ke kiri"
                      onClick={() =>
                        themeGalleryRef.current?.scrollBy({ left: -240, behavior: 'smooth' })
                      }
                      className="flex h-6 w-6 items-center justify-center rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)] cs-focus cursor-pointer"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Geser galeri tema ke kanan"
                      onClick={() =>
                        themeGalleryRef.current?.scrollBy({ left: 240, behavior: 'smooth' })
                      }
                      className="flex h-6 w-6 items-center justify-center rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)] cs-focus cursor-pointer"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Theme Strip with soft right fade */}
              <div className="relative">
                <div
                  ref={themeGalleryRef}
                  role="radiogroup"
                  aria-label="Visual style preset"
                  className="cs-scroller flex snap-x snap-mandatory gap-2 overflow-x-auto pb-1 pr-6 pt-0.5"
                >
                  {BUILT_IN_TEMPLATES.map((tpl, tplIdx) => {
                    const lockedTheme =
                      tplIdx >= FREE_TIER_LIMITS.maxCarouselThemes &&
                      useMonetizationStore.getState().isFreeRestricted();
                    return (
                      <div key={tpl.id} className={lockedTheme ? 'relative opacity-60' : 'relative'}>
                        <ThemeGalleryCard
                          template={tpl}
                          selected={selectedTemplateId === tpl.id}
                          onSelect={() => {
                            if (lockedTheme) {
                              useMonetizationStore.getState().guardProFeature('carousel_themes');
                              return;
                            }
                            setSelectedTemplateId(tpl.id);
                            setPreviewData((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    slides: prev.slides.map((s) =>
                                      s.layoutLocked ? { ...s, layoutLocked: false } : s
                                    ),
                                  }
                                : prev
                            );
                          }}
                        />
                        {lockedTheme ? (
                          <span className="pointer-events-none absolute right-1.5 top-1.5 rounded-full bg-black/75 px-1.5 py-0.5 text-[9px] font-bold text-white">
                            PRO
                          </span>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-[var(--surface-primary)]/95 to-transparent"
                />
              </div>

              {/* Compact Style Controls Row: Font Selector + Aspect Ratio */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex min-w-0 w-full items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] px-2.5 py-1 text-xs text-[var(--text-secondary)] sm:w-auto sm:min-w-[240px] sm:max-w-[320px]">
                  <Type className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                  <span className="sr-only">Fonts</span>
                  <select
                    aria-label="Font pairing"
                    value={selectedFontPreset}
                    onChange={(e) => setSelectedFontPreset(e.target.value)}
                    className="min-w-0 flex-1 bg-transparent py-0.5 text-xs font-medium text-[var(--text-primary)] focus:outline-none"
                  >
                    <option value="default">Theme Default ({selectedTemplate.fonts.heading})</option>
                    {FONT_PAIRING_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.headingFont})
                      </option>
                    ))}
                    {uploadedFonts.map((f) => (
                      <option key={f.id} value={`uploaded:${f.family}`}>
                        Uploaded: {f.family}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="inline-flex shrink-0 items-center rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-0.5 text-xs">
                  {(['4:5', '1:1', '9:16'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setAspectRatio(r)}
                      className={cn(
                        'rounded-lg px-2.5 py-1 font-medium transition-colors cursor-pointer',
                        aspectRatio === r
                          ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)] shadow-2xs'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      )}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>

              {/* Unified Single Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-color)]/70 pt-2.5">
                {previewData ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {!canvaPptReady ? (
                      <Button
                        size="sm"
                        variant="outline"
                        aria-label="Proses Versi Canva (PPT Editable)"
                        title="Proses Versi Canva (PPT Editable)"
                        disabled={preparingCanvaPpt || generating}
                        onClick={() => handlePrepareCanvaPptProduction()}
                      >
                        {preparingCanvaPpt ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Presentation className="h-3.5 w-3.5 text-[var(--editorial-highlight)]" />
                        )}
                        <span>{preparingCanvaPpt ? 'Menyiapkan PPT...' : 'Canva PPT'}</span>
                      </Button>
                    ) : (
                      <div className="cs-panel-stack-in flex flex-wrap items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={exportingPptx}
                          onClick={() => void handleExportCanvaPptx()}
                        >
                          {exportingPptx ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Presentation className="h-3.5 w-3.5 text-[var(--editorial-highlight)]" />
                          )}
                          <span>{exportingPptx ? 'Mengunduh PPTX...' : 'Export PPTX'}</span>
                        </Button>
                        <a
                          href="https://www.canva.com"
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Buka Canva di tab baru"
                          className="inline-flex min-h-8 items-center justify-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-secondary)] cs-focus"
                        >
                          <span>Canva</span>
                          <ExternalLink className="h-3 w-3 text-[var(--editorial-highlight)]" />
                        </a>
                      </div>
                    )}
                  </div>
                ) : (
                  <span />
                )}

                <div className="flex flex-1 flex-wrap items-center justify-end gap-2 sm:flex-initial">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!previewData || generating || preparingCanvaPpt}
                    onClick={() => void handleGenerateAndEditInline()}
                  >
                    {generating ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Pencil className="h-3.5 w-3.5" />
                    )}
                    <span>Generate &amp; Edit</span>
                  </Button>

                  <Button
                    size="sm"
                    className="flex-1 sm:flex-initial sm:min-w-[176px]"
                    disabled={!previewData || generating || preparingCanvaPpt}
                    onClick={() => void handleGenerateFromPaste()}
                  >
                    {generating ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {previewData
                        ? `Generate ${previewData.slides.length} Slides`
                        : 'Menunggu Script untuk Generate'}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>
          ) : null}
            </div>
          )}
        </aside>
      </div>

      {/* Setup Modal for Content Phasing & Timeline */}
      {phasingModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Buat Content Phasing & Timeline"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
        >
          <div className="cs-panel-stack-in w-full max-w-md space-y-4 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-5 text-xs shadow-2xl">
            <div className="flex items-start justify-between gap-2 border-b border-[var(--border-color)] pb-3">
              <div>
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  Buat Content Phasing &amp; Timeline
                </h3>
                <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                  {selectedTimelineIdeaIds.length} topik spesifik siap disebar ke kalender minggu 1–5.
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup modal phasing"
                onClick={() => setPhasingModalOpen(false)}
                className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="font-semibold text-[var(--text-primary)]">
                  1. Pilih Bulan Kalender (Week 1–5)
                </span>
                <input
                  type="month"
                  value={phasingMonthInput}
                  onChange={(e) => setPhasingMonthInput(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs font-medium text-[var(--text-primary)]"
                />
              </label>

              <div className="space-y-1.5">
                <span className="block font-semibold text-[var(--text-primary)]">
                  2. Proporsi &amp; Strategi Phasing
                </span>
                <div className="space-y-1.5">
                  {(Object.keys(PHASING_STRATEGY_META) as PhasingStrategyId[]).map((sid) => {
                    const active = phasingStrategy === sid;
                    const meta = PHASING_STRATEGY_META[sid];
                    return (
                      <button
                        key={sid}
                        type="button"
                        onClick={() => setPhasingStrategy(sid)}
                        className={cn(
                          'w-full rounded-xl border p-2.5 text-left transition-colors cursor-pointer',
                          active
                            ? 'border-[var(--editorial-highlight)] bg-[var(--accent-soft)]'
                            : 'border-[var(--border-color)] bg-[var(--surface-secondary)]/60 hover:bg-[var(--surface-secondary)]'
                        )}
                      >
                        <p className="font-semibold text-[var(--text-primary)]">{meta.label}</p>
                        <p className="mt-0.5 text-[11px] leading-snug text-[var(--text-secondary)]">
                          {meta.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block font-semibold text-[var(--text-primary)]">
                  3. Hari Tayang Utama (Senin–Minggu)
                </span>
                <div className="grid grid-cols-7 gap-1">
                  {DAY_SHORT_LABELS_ID.map((dayLabel, dayIdx) => {
                    const selected = phasingPreferredDays.includes(dayIdx);
                    return (
                      <button
                        key={dayLabel}
                        type="button"
                        onClick={() =>
                          setPhasingPreferredDays((prev) =>
                            prev.includes(dayIdx)
                              ? prev.length > 1
                                ? prev.filter((d) => d !== dayIdx)
                                : prev
                              : [...prev, dayIdx].sort((a, b) => a - b)
                          )
                        }
                        className={cn(
                          'rounded-lg border py-1.5 text-center text-[11px] font-semibold transition-colors cursor-pointer',
                          selected
                            ? 'border-[var(--accent-color)] bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                            : 'border-[var(--border-color)] bg-[var(--surface-secondary)] text-[var(--text-muted)]'
                        )}
                      >
                        {dayLabel}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[var(--border-color)] pt-3">
              <Button size="sm" variant="outline" onClick={() => setPhasingModalOpen(false)}>
                Batal
              </Button>
              <Button size="sm" variant="primary" onClick={handleCreatePhasingPlan}>
                <CalendarDays className="h-3.5 w-3.5" />
                <span>Generate Phasing &amp; Timeline</span>
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      <AssistantIntroExperience
        open={assistantIntroOpen}
        profile={introProfileDraft}
        onCompleted={() => {
          setAssistantIntroOpen(false);
          const finalName =
            introProfileDraft?.nickname || settings.userProfile?.nickname || displayName || 'Creator';
          setMessages((prev) => [
            ...prev,
            {
              id: createMessageId('a-ready'),
              role: 'assistant',
              kind: 'chat',
              text: `Cozel sudah siap sepenuhnya, **${finalName}**! 🎉 Pilih dulu mau mulai bikin konten apa di bawah ini, biar aku jelaskan langkah awalnya dan langsung kita kerjakan bareng:`,
              introCard: 'starter-guide',
            },
          ]);
        }}
      />
    </div>
  );
}
