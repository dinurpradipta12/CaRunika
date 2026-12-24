import type {
  DeckWatermarkConfig,
  ReferenceStyleToken,
  StudioAspectRatio,
  StudioDeck,
  StudioPresetId,
} from '@/types/carouselStudio';

export type AutoPilotAgentId =
  | 'orchestrator'
  | 'researcher'
  | 'strategist'
  | 'scriptwriter'
  | 'designer';

export type AutoPilotNodeStatus = 'idle' | 'working' | 'reviewing' | 'done' | 'error';

export type WeekdayId =
  | 'Senin'
  | 'Selasa'
  | 'Rabu'
  | 'Kamis'
  | 'Jumat'
  | 'Sabtu'
  | 'Minggu';

export const ALL_WEEKDAYS: WeekdayId[] = [
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
  'Minggu',
];

export interface AutoPilotBrief {
  mainTopic: string;
  contentPillar: string;
  contentObjective: string;
  contentCount: number;
  targetDays: WeekdayId[];
  referenceText: string;
  audienceNotes: string;
  brandVoice: string;
  referenceUrls: string;
  referenceStyle?: ReferenceStyleToken | null;
  referenceThumbUrls: string[];
  aspectRatio: StudioAspectRatio;
  presetId: StudioPresetId;
  customFontFamily?: string;
  bodyFontFamily?: string;
  customFontId?: string | null;
  watermark?: DeckWatermarkConfig | null;
  brandHandle?: string;
  ecoMode: boolean;
}

export interface AutoPilotAgentKnowledge {
  orchestrator: string;
  researcher: string;
  strategist: string;
  scriptwriter: string;
  designer: string;
}

export interface AutoPilotTerminalLog {
  id: string;
  timestamp: string;
  agent: AutoPilotAgentId;
  level: 'info' | 'handoff' | 'success' | 'warn' | 'error';
  message: string;
}

export type AutoPilotQueueStage = 'scripting' | 'captioning' | 'designing' | 'ready';

export interface AutoPilotQueueItem {
  id: string;
  dayLabel: WeekdayId;
  subTopic: string;
  angle: string;
  caption: string;
  status: 'pending' | 'approved' | 'saved';
  stage?: AutoPilotQueueStage;
  stageLabel?: string;
  deck: StudioDeck | null;
}

export interface AutoPilotRunRecord {
  id: string;
  ownerId: string;
  workspaceId: string;
  brief: AutoPilotBrief;
  researchSummary: string;
  queue: AutoPilotQueueItem[];
  logs: AutoPilotTerminalLog[];
  status: 'idle' | 'running' | 'completed' | 'stopped' | 'error';
  createdAt: string;
  updatedAt: string;
}

export const DEFAULT_AGENT_KNOWLEDGE: AutoPilotAgentKnowledge = {
  orchestrator:
    'Pimpin seluruh alur produksi, cegah topik repetitif dalam 1 batch, jaga konsistensi gaya referensi dan ketajaman hook di setiap konten.',
  researcher:
    'Ekstrak tone of voice, masalah nyata audiens, dan sudut pandang menarik murni dari referensi teks, brief, dan daftar foto lokal milik user.',
  strategist:
    'Pecah topik utama menjadi sub-topik spesifik yang saling melengkapi dan punya fungsi funnel berbeda (awareness, edukasi, trust).',
  scriptwriter:
    'Tulis naskah slide-by-slide yang manusiawi, mengalir, tanpa basa-basi AI, tanpa kontras klise berulang, dan dengan CTA ringan yang natural.',
  designer:
    'Bangun desain slide HTML/CSS terisolasi mengikuti palet, tipografi, dan struktur referensi visual dengan kontras tinggi dan foto lokal bervariasi.',
};
