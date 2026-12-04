import { createId } from '@/utils/id';
import type {
  AnnouncementCategory,
  AnnouncementItem,
  WhatsNewBroadcastConfig,
} from './announcementService';

export interface ReleaseCommitRecord {
  hash: string;
  date: string;
  subject: string;
}

interface CuratedCommitOverride {
  groupKey: string;
  category: AnnouncementCategory;
  title: string;
  description: string;
  ctaLabel: string;
  ctaUrl: string;
  visible?: boolean;
}

const SCOPE_CTA_MAP: Record<string, { ctaLabel: string; ctaUrl: string }> = {
  themes: { ctaLabel: 'Buka My Themes', ctaUrl: '/styles?tab=my-themes' },
  styles: { ctaLabel: 'Lihat Styles & Themes', ctaUrl: '/styles' },
  fonts: { ctaLabel: 'Kelola Fonts', ctaUrl: '/styles?tab=fonts' },
  'bio-optimizer': { ctaLabel: 'Buka Arsip Bio', ctaUrl: '/bio-library' },
  'bio-library': { ctaLabel: 'Buka Arsip Bio', ctaUrl: '/bio-library' },
  bio: { ctaLabel: 'Buka Arsip Bio', ctaUrl: '/bio-library' },
  ideation: { ctaLabel: 'Buka Content Ideation', ctaUrl: '/?mode=ideation' },
  phasing: { ctaLabel: 'Buka Content Ideation', ctaUrl: '/?mode=ideation' },
  reels: { ctaLabel: 'Buka Reels Studio', ctaUrl: '/reels' },
  pipeline: { ctaLabel: 'Buka Pipeline', ctaUrl: '/pipeline' },
  brands: { ctaLabel: 'Kelola Brand', ctaUrl: '/brands' },
  editor: { ctaLabel: 'Lihat Decks', ctaUrl: '/decks' },
  export: { ctaLabel: 'Lihat Decks', ctaUrl: '/decks' },
  analytics: { ctaLabel: 'Buka Analytics', ctaUrl: '/analytics' },
  pro: { ctaLabel: 'Lihat Status Pro', ctaUrl: '/' },
  settings: { ctaLabel: 'Buka Cozel', ctaUrl: '/' },
  'ai-skills': { ctaLabel: 'Buka Cozel Assistant', ctaUrl: '/' },
  layout: { ctaLabel: 'Buka Create Hub', ctaUrl: '/' },
  assistant: { ctaLabel: 'Buka Create Hub', ctaUrl: '/' },
};

const CURATED_COMMIT_OVERRIDES: Record<string, CuratedCommitOverride> = {
  '9d020e0': {
    groupKey: 'my-themes-pro',
    category: 'feature',
    title: 'My Themes Privat Pro: Ekstrak Gambar AI, JSON/CSV & Gaya Visual',
    description:
      'Buat tema visual pribadimu sendiri (ekstrak dari gambar via Prompt AI, upload JSON/CSV, atau simpan langsung dari Editor) lengkap dengan auto-match Google Fonts, lingkaran coretan tangan, sparkles, & preview asli.',
    ctaLabel: 'Buka My Themes',
    ctaUrl: '/styles?tab=my-themes',
    visible: true,
  },
  '1d95440': {
    groupKey: 'my-themes-pro',
    category: 'feature',
    title: 'My Themes Privat Pro: Ekstrak Gambar AI, JSON/CSV & Gaya Visual',
    description:
      'Buat tema visual pribadimu sendiri (ekstrak dari gambar via Prompt AI, upload JSON/CSV, atau simpan langsung dari Editor) lengkap dengan auto-match Google Fonts, lingkaran coretan tangan, sparkles, & preview asli.',
    ctaLabel: 'Buka My Themes',
    ctaUrl: '/styles?tab=my-themes',
    visible: true,
  },
  '170e5d9': {
    groupKey: 'my-themes-pro',
    category: 'feature',
    title: 'My Themes Privat Pro: Ekstrak Gambar AI, JSON/CSV & Gaya Visual',
    description:
      'Buat tema visual pribadimu sendiri (ekstrak dari gambar via Prompt AI, upload JSON/CSV, atau simpan langsung dari Editor) lengkap dengan auto-match Google Fonts, lingkaran coretan tangan, sparkles, & preview asli.',
    ctaLabel: 'Buka My Themes',
    ctaUrl: '/styles?tab=my-themes',
    visible: true,
  },
  '66def5a': {
    groupKey: 'styles-grid-slider',
    category: 'update',
    title: 'Galeri Styles 3–4 Kolom dengan Slider Antar-Slide',
    description:
      'Halaman Themes & My Themes kini tampil dalam grid 3–4 kolom dengan fokus cover depan plus slider interaktif untuk mengintip variasi isi tiap slide.',
    ctaLabel: 'Lihat Gallery Themes',
    ctaUrl: '/styles',
    visible: true,
  },
  '43f62a3': {
    groupKey: 'create-hub-fixed-viewport',
    category: 'update',
    title: 'Create Hub Fixed Full-Layar Responsif',
    description:
      'Tampilan Create Hub kini terkunci pas di layar untuk semua resolusi monitor tanpa goyang/scroll pada header atas.',
    ctaLabel: 'Buka Create Hub',
    ctaUrl: '/',
    visible: true,
  },
  '170460b': {
    groupKey: 'ideation-anti-drift',
    category: 'update',
    title: 'Content Ideation Anti-Drift (Kunci USP & Link Publik)',
    description:
      'Pecahan 100+ ide konten hingga cabang mikro-spesifik kini mengunci USP & analogi brand agar tidak melenceng generik, sekaligus memperbaiki akses link share publik.',
    ctaLabel: 'Coba Content Ideation',
    ctaUrl: '/?mode=ideation',
    visible: true,
  },
  '26b3b18': {
    groupKey: 'pro-avatar-badge-renewal',
    category: 'feature',
    title: 'Ring Gold & Badge PRO + Indikator Sisa Hari Langganan',
    description:
      'Member Pro kini memiliki ring emas & badge PRO pada avatar, indikator sisa hari aktif, tombol perpanjang otomatis saat tersisa kurang dari 5 hari, dan akumulasi durasi otomatis.',
    ctaLabel: 'Buka Workspace',
    ctaUrl: '/',
    visible: true,
  },
  c07296c: {
    groupKey: 'bio-optimizer-library',
    category: 'feature',
    title: 'Bio Optimizer Whiteboard & Halaman Arsip Bio (/bio-library)',
    description:
      'Audit screenshot profil Instagram/TikTok/LinkedIn dengan AI Vision (akurasi OCR tinggi & saran bio siap salin) serta halaman Arsip Analisa Bio untuk menyimpan hasilnya.',
    ctaLabel: 'Buka Arsip Bio',
    ctaUrl: '/bio-library',
    visible: true,
  },
  ffa1442: {
    groupKey: 'bio-optimizer-library',
    category: 'feature',
    title: 'Bio Optimizer Whiteboard & Halaman Arsip Bio (/bio-library)',
    description:
      'Audit screenshot profil Instagram/TikTok/LinkedIn dengan AI Vision (akurasi OCR tinggi & saran bio siap salin) serta halaman Arsip Analisa Bio untuk menyimpan hasilnya.',
    ctaLabel: 'Buka Arsip Bio',
    ctaUrl: '/bio-library',
    visible: true,
  },
  f3663b4: {
    groupKey: 'bio-optimizer-library',
    category: 'feature',
    title: 'Bio Optimizer Whiteboard & Halaman Arsip Bio (/bio-library)',
    description:
      'Audit screenshot profil Instagram/TikTok/LinkedIn dengan AI Vision (akurasi OCR tinggi & saran bio siap salin) serta halaman Arsip Analisa Bio untuk menyimpan hasilnya.',
    ctaLabel: 'Buka Arsip Bio',
    ctaUrl: '/bio-library',
    visible: true,
  },
  e55af2d: {
    groupKey: 'ai-skills-roles-160',
    category: 'feature',
    title: '5 Role AI Skills (160 Skills) + Tab Detail & Scope Role',
    description:
      'Penambahan role Affiliator & Content Creator beserta tab Detail & Scope Role di pengaturan AI Skills untuk menjelaskan fungsi dan kegunaan tiap role di Cozel.',
    ctaLabel: 'Coba Assistant',
    ctaUrl: '/',
    visible: true,
  },
  '8ce9464': {
    groupKey: 'ai-skills-roles-160',
    category: 'feature',
    title: '5 Role AI Skills (160 Skills) + Tab Detail & Scope Role',
    description:
      'Penambahan role Affiliator & Content Creator beserta tab Detail & Scope Role di pengaturan AI Skills untuk menjelaskan fungsi dan kegunaan tiap role di Cozel.',
    ctaLabel: 'Coba Assistant',
    ctaUrl: '/',
    visible: true,
  },
  c5ead2b: {
    groupKey: 'admin-member-approval',
    category: 'update',
    title: 'Pemisahan Tab Member & Approval QRIS Admin',
    description:
      'Pembaruan panel Admin agar antrean approval QRIS & manajemen member Pro berada di tab terpisah.',
    ctaLabel: '',
    ctaUrl: '',
    visible: false,
  },
  '4dd78bb': {
    groupKey: 'admin-sub-filters',
    category: 'update',
    title: 'Filter Berlangganan Pro & Jatuh Tempo di Analitik User',
    description:
      'Filter khusus di konsol Admin untuk memantau user berlangganan dan akun yang mendekati jatuh tempo.',
    ctaLabel: '',
    ctaUrl: '',
    visible: false,
  },
};

const CORE_FALLBACK_HIGHLIGHTS: Omit<AnnouncementItem, 'id'>[] = [
  {
    category: 'feature',
    title: 'Login Google & Sinkronisasi Cloud Lintas Browser',
    description:
      'Masuk dengan akun Google agar seluruh deck, brand voice, papan ide, dan riwayat chat tersimpan privat serta otomatis sinkron antar perangkat.',
    imageUrl: '',
    imageStoragePath: '',
    ctaLabel: 'Kelola Workspace',
    ctaUrl: '/',
    visible: true,
  },
  {
    category: 'feature',
    title: 'Live Preview 3 Mode: Carousel, Threads & LinkedIn',
    description:
      'Tulis dan edit teks per kartu, pantau batas 500 karakter Threads, simulasi lipatan "...selengkapnya" LinkedIn, hingga salin siap tempel.',
    imageUrl: '',
    imageStoragePath: '',
    ctaLabel: 'Coba di Create Hub',
    ctaUrl: '/',
    visible: true,
  },
  {
    category: 'feature',
    title: 'Multi-Brand Switcher & Brand Voice Vault',
    description:
      'Pisahkan karakter suara AI, tone, produk, tema default, dan palet warna tiap brand atau klien dari dropdown Workspace.',
    imageUrl: '',
    imageStoragePath: '',
    ctaLabel: 'Kelola Brand',
    ctaUrl: '/brands',
    visible: true,
  },
  {
    category: 'feature',
    title: 'Content Pipeline & Link Review Klien',
    description:
      'Pantau progres konten dari Idea hingga Published dan kirim link review interaktif ke klien lengkap dengan komentar revisi per slide.',
    imageUrl: '',
    imageStoragePath: '',
    ctaLabel: 'Buka Pipeline',
    ctaUrl: '/pipeline',
    visible: true,
  },
  {
    category: 'feature',
    title: 'Reels Script Studio (Hook, Shot List & Teleprompter)',
    description:
      'Ubah topik menjadi skrip video pendek (Reels/TikTok/Shorts) dengan timing, visual cue, dan mode Teleprompter.',
    imageUrl: '',
    imageStoragePath: '',
    ctaLabel: 'Buka Reels Studio',
    ctaUrl: '/reels',
    visible: true,
  },
  {
    category: 'update',
    title: 'Notifikasi Update Aplikasi Realtime Cloudflare',
    description:
      'Setiap kali Cozel merilis versi baru ke server, tombol Update Tersedia otomatis muncul di kanan atas agar tinggal 1 klik memuat versi terbaru.',
    imageUrl: '',
    imageStoragePath: '',
    ctaLabel: '',
    ctaUrl: '',
    visible: true,
  },
];

const INTERNAL_TYPES = new Set(['chore', 'docs', 'test', 'ci', 'build', 'refactor', 'style']);
const INTERNAL_SCOPES = new Set(['sql', 'infra', 'deps', 'ci', 'build', 'release']);

function capitalizeSentence(text: string): string {
  const clean = text.trim();
  if (!clean) return '';
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

function humanizeScope(scope: string): string {
  const map: Record<string, string> = {
    themes: 'My Themes',
    styles: 'Styles & Themes',
    fonts: 'Font Studio',
    'bio-optimizer': 'Bio Optimizer',
    'bio-library': 'Arsip Bio',
    ideation: 'Content Ideation',
    phasing: 'Phasing & Timeline',
    reels: 'Reels Studio',
    pipeline: 'Content Pipeline',
    brands: 'Brand Workspace',
    editor: 'Carousel Editor',
    export: 'Export Engine',
    analytics: 'Content Analytics',
    pro: 'Paket Pro',
    settings: 'Pengaturan',
    'ai-skills': 'AI Skills',
    layout: 'Tampilan & Layout',
    assistant: 'Cozel Assistant',
    admin: 'Panel Admin',
  };
  return map[scope] || capitalizeSentence(scope.replace(/[-_]+/g, ' '));
}

function parseConventionalCommit(subject: string): {
  type: string;
  scopes: string[];
  summary: string;
} | null {
  const match = subject.trim().match(/^([a-z]+)(?:\(([^)]+)\))?!?:\s*(.+)$/i);
  if (!match) return null;
  const type = match[1].toLowerCase();
  const scopes = (match[2] || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const summary = match[3].trim();
  return { type, scopes, summary };
}

function convertGenericCommitToItem(commit: ReleaseCommitRecord): {
  groupKey: string;
  item: Omit<AnnouncementItem, 'id'>;
} | null {
  const parsed = parseConventionalCommit(commit.subject);
  if (!parsed) {
    return null;
  }

  const { type, scopes, summary } = parsed;
  if (INTERNAL_TYPES.has(type) || scopes.some((s) => INTERNAL_SCOPES.has(s))) {
    return null;
  }

  const isAdminOnly = scopes.includes('admin');
  const primaryScope = scopes[0] || '';
  const scopeLabel = primaryScope ? humanizeScope(primaryScope) : 'Cozel';
  const category: AnnouncementCategory =
    type === 'feat' || type === 'ui' ? 'feature' : 'update';

  const actionVerb =
    category === 'feature' ? 'Pembaruan Fitur' : 'Penyempurnaan';
  const cleanSummary = capitalizeSentence(
    summary.replace(/^(add|implement|create|support|fix|improve|update)\s+/i, '')
  );

  const cta = primaryScope ? SCOPE_CTA_MAP[primaryScope] : undefined;

  return {
    groupKey: `commit-${commit.hash}`,
    item: {
      category,
      title: `${scopeLabel}: ${cleanSummary}`,
      description: `${actionVerb} terbaru di modul ${scopeLabel} — ${cleanSummary} (rilis #${commit.hash}).`,
      imageUrl: '',
      imageStoragePath: '',
      ctaLabel: isAdminOnly ? '' : cta?.ctaLabel || '',
      ctaUrl: isAdminOnly ? '' : cta?.ctaUrl || '',
      visible: !isAdminOnly,
    },
  };
}

export function getInjectedBuildGitLog(): ReleaseCommitRecord[] {
  if (typeof __APP_GIT_RELEASE_LOG__ !== 'undefined' && Array.isArray(__APP_GIT_RELEASE_LOG__)) {
    return __APP_GIT_RELEASE_LOG__;
  }
  return [];
}

function formatVersionTag(commits: ReleaseCommitRecord[]): string {
  const latest = commits[0];
  if (!latest) return 'v2.9 • Update Terbaru';
  const dateObj = latest.date ? new Date(latest.date) : null;
  const dateLabel =
    dateObj && !Number.isNaN(dateObj.getTime())
      ? dateObj.toLocaleDateString('id-ID', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })
      : '';
  return dateLabel
    ? `Update ${dateLabel} • #${latest.hash}`
    : `Update Terbaru • #${latest.hash}`;
}

export function buildAutoReleaseItemsFromGitLog(
  gitLog: ReleaseCommitRecord[] = getInjectedBuildGitLog(),
  existingItems: AnnouncementItem[] = []
): AnnouncementItem[] {
  const existingByTitle = new Map<string, AnnouncementItem>();
  for (const prev of existingItems) {
    existingByTitle.set(prev.title.trim().toLowerCase(), prev);
  }

  const seenGroups = new Set<string>();
  const seenTitles = new Set<string>();
  const derived: Omit<AnnouncementItem, 'id'>[] = [];

  for (const commit of gitLog) {
    const shortHash = commit.hash.trim().slice(0, 7);
    const curated = CURATED_COMMIT_OVERRIDES[shortHash];
    if (curated) {
      if (seenGroups.has(curated.groupKey)) continue;
      seenGroups.add(curated.groupKey);
      const norm = curated.title.trim().toLowerCase();
      seenTitles.add(norm);
      derived.push({
        category: curated.category,
        title: curated.title,
        description: curated.description,
        imageUrl: '',
        imageStoragePath: '',
        ctaLabel: curated.ctaLabel,
        ctaUrl: curated.ctaUrl,
        visible: curated.visible !== false,
      });
      continue;
    }

    const autoConverted = convertGenericCommitToItem(commit);
    if (!autoConverted) continue;
    if (seenGroups.has(autoConverted.groupKey)) continue;
    const normTitle = autoConverted.item.title.trim().toLowerCase();
    if (seenTitles.has(normTitle)) continue;

    seenGroups.add(autoConverted.groupKey);
    seenTitles.add(normTitle);
    derived.push(autoConverted.item);
  }

  // Append core evergreen highlights (up to a crisp total) when not already covered
  for (const fallback of CORE_FALLBACK_HIGHLIGHTS) {
    const norm = fallback.title.trim().toLowerCase();
    if (seenTitles.has(norm)) continue;
    seenTitles.add(norm);
    derived.push(fallback);
  }

  return derived.map((entry) => {
    const prevMatch = existingByTitle.get(entry.title.trim().toLowerCase());
    return {
      id: prevMatch?.id || createId('wn'),
      category: entry.category,
      title: entry.title,
      description: entry.description,
      imageUrl: prevMatch?.imageUrl || entry.imageUrl || '',
      imageStoragePath: prevMatch?.imageStoragePath || entry.imageStoragePath || '',
      ctaLabel: entry.ctaLabel || '',
      ctaUrl: entry.ctaUrl || '',
      visible: entry.visible !== false,
    };
  });
}

export function buildAutoLatestReleaseAnnouncement(
  existing?: WhatsNewBroadcastConfig,
  gitLog: ReleaseCommitRecord[] = getInjectedBuildGitLog()
): WhatsNewBroadcastConfig {
  const nowIso = new Date().toISOString();
  const items = buildAutoReleaseItemsFromGitLog(gitLog, existing?.items || []);
  return {
    isActive: existing?.isActive ?? false,
    broadcastId: existing?.broadcastId || '',
    title: "What's New in Cozel",
    subtitle:
      'Ringkasan pembaruan fitur & penyempurnaan terbaru yang otomatis tercatat di sistem Cozel.',
    versionTag: formatVersionTag(gitLog),
    displayMode: existing?.displayMode || 'once_per_broadcast',
    updatedAt: nowIso,
    items,
  };
}
