import type { ContentPlanRow } from '@/services/pipeline/contentPlanService';
import { getSupabaseClient } from '@/services/supabase/client';
import { getGoogleClientId } from '@/services/supabase/googleIdentity';
import { PIPELINE_STAGES } from '@/types/pipeline';

export const DEFAULT_MASTER_SHEETS_TEMPLATE_URL =
  'https://docs.google.com/spreadsheets/d/1n2ja3xmGBbHe1Nav2bvXUflqItPLn5IckRzAVqfPk-o/edit?usp=sharing';

export const SHEET_TABS = {
  instagram: 'Instagram Content Plan',
  threads: 'Threads Content Plan',
  linkedin: 'Linkedin Content Plan',
} as const;

export type TargetSheetTabName = (typeof SHEET_TABS)[keyof typeof SHEET_TABS];

export interface MasterSheetsTemplateConfig {
  templateUrl: string;
  defaultSheetName: string;
  availableSheets: string[];
  versionLabel: string;
  updateNotes: string;
  updatedAt?: string;
}

export interface GoogleSheetsSyncConfig {
  spreadsheetUrl: string;
  spreadsheetId: string;
  autoGeneratePreviewLinks: boolean;
  lastSyncedAt?: string;
}

export interface GoogleSheetsTabSyncSummary {
  sheetName: string;
  updatedCount: number;
  appendedCount: number;
}

export interface GoogleSheetsSyncResult {
  updatedCount: number;
  appendedCount: number;
  totalRows: number;
  tabSummaries: GoogleSheetsTabSyncSummary[];
  spreadsheetUrl: string;
}

const CONFIG_STORAGE_KEY = 'cozel_gsheets_config_v1';
const MASTER_TEMPLATE_STORAGE_KEY = 'cozel_gsheets_master_template_v1';
const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';

export const INSTAGRAM_HEADERS = [
  'Tanggal Posting',
  'Pillar',
  'Content Idea',
  'Format content',
  'Preview Content',
  'Script Content',
  'Status Content',
] as const;

export const TEXT_PLATFORM_HEADERS = [
  'Tanggal Posting',
  'Pillar',
  'Content Idea',
  'Format content',
  'Script Content',
  'Status Content',
] as const;

export function getDefaultMasterTemplateConfig(): MasterSheetsTemplateConfig {
  return {
    templateUrl: DEFAULT_MASTER_SHEETS_TEMPLATE_URL,
    defaultSheetName: SHEET_TABS.instagram,
    availableSheets: [SHEET_TABS.instagram, SHEET_TABS.threads, SHEET_TABS.linkedin],
    versionLabel: 'v1.0',
    updateNotes: 'Template multi-platform (Instagram B10:H, Threads B10:G, LinkedIn B10:G).',
  };
}

export function loadCachedMasterTemplateConfig(): MasterSheetsTemplateConfig {
  try {
    const raw = window.localStorage.getItem(MASTER_TEMPLATE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MasterSheetsTemplateConfig>;
      const fallback = getDefaultMasterTemplateConfig();
      return {
        templateUrl: parsed.templateUrl || fallback.templateUrl,
        defaultSheetName: parsed.defaultSheetName || fallback.defaultSheetName,
        availableSheets:
          Array.isArray(parsed.availableSheets) && parsed.availableSheets.length > 0
            ? parsed.availableSheets
            : fallback.availableSheets,
        versionLabel: parsed.versionLabel || fallback.versionLabel,
        updateNotes: parsed.updateNotes || fallback.updateNotes,
        updatedAt: parsed.updatedAt,
      };
    }
  } catch {
    // ignore storage errors
  }
  return getDefaultMasterTemplateConfig();
}

function saveCachedMasterTemplateConfig(config: MasterSheetsTemplateConfig): void {
  try {
    window.localStorage.setItem(MASTER_TEMPLATE_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage errors
  }
}

export async function fetchMasterSheetsTemplateFromCloud(): Promise<MasterSheetsTemplateConfig> {
  const cached = loadCachedMasterTemplateConfig();
  const supabase = getSupabaseClient();
  if (!supabase) return cached;

  try {
    const { data, error } = await supabase.rpc('get_content_plan_template_config');
    if (error || !data || typeof data !== 'object') return cached;
    const row = data as Record<string, unknown>;
    const sheets = Array.isArray(row.available_sheets)
      ? row.available_sheets.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
      : cached.availableSheets;

    const merged: MasterSheetsTemplateConfig = {
      templateUrl: typeof row.template_url === 'string' && row.template_url.trim() ? row.template_url.trim() : cached.templateUrl,
      defaultSheetName:
        typeof row.default_sheet_name === 'string' && row.default_sheet_name.trim()
          ? row.default_sheet_name.trim()
          : cached.defaultSheetName,
      availableSheets: sheets.length > 0 ? sheets : cached.availableSheets,
      versionLabel: typeof row.version_label === 'string' && row.version_label.trim() ? row.version_label.trim() : cached.versionLabel,
      updateNotes: typeof row.update_notes === 'string' ? row.update_notes : cached.updateNotes,
      updatedAt: typeof row.updated_at === 'string' ? row.updated_at : cached.updatedAt,
    };
    saveCachedMasterTemplateConfig(merged);
    return merged;
  } catch {
    return cached;
  }
}

export async function adminSaveMasterSheetsTemplateToCloud(
  adminToken: string,
  config: MasterSheetsTemplateConfig
): Promise<MasterSheetsTemplateConfig> {
  const normalized: MasterSheetsTemplateConfig = {
    ...config,
    templateUrl: config.templateUrl.trim() || DEFAULT_MASTER_SHEETS_TEMPLATE_URL,
    defaultSheetName: config.defaultSheetName.trim() || SHEET_TABS.instagram,
    availableSheets:
      config.availableSheets.length > 0
        ? config.availableSheets.map((s) => s.trim()).filter(Boolean)
        : [SHEET_TABS.instagram, SHEET_TABS.threads, SHEET_TABS.linkedin],
    versionLabel: config.versionLabel.trim() || 'v1.0',
    updateNotes: config.updateNotes.trim(),
    updatedAt: new Date().toISOString(),
  };

  saveCachedMasterTemplateConfig(normalized);
  const supabase = getSupabaseClient();
  if (!supabase || !adminToken) return normalized;

  const { error } = await supabase.rpc('admin_save_content_plan_template_config', {
    p_token: adminToken,
    p_template_url: normalized.templateUrl,
    p_default_sheet_name: normalized.defaultSheetName,
    p_available_sheets: normalized.availableSheets,
    p_version_label: normalized.versionLabel,
    p_update_notes: normalized.updateNotes,
  });

  if (error) {
    throw new Error(error.message || 'Gagal menyimpan konfigurasi template ke Supabase.');
  }
  return normalized;
}

export function extractSpreadsheetId(urlOrId: string): string {
  const trimmed = (urlOrId || '').trim();
  if (!trimmed) return '';
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match?.[1]) return match[1];
  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) return trimmed;
  return '';
}

export function buildGoogleSheetsCopyUrl(urlOrId: string): string {
  const id = extractSpreadsheetId(urlOrId);
  if (!id) return DEFAULT_MASTER_SHEETS_TEMPLATE_URL;
  return `https://docs.google.com/spreadsheets/d/${id}/copy`;
}

export function loadGoogleSheetsConfig(brandId?: string | null): GoogleSheetsSyncConfig {
  const key = `${CONFIG_STORAGE_KEY}:${brandId || 'default'}`;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<GoogleSheetsSyncConfig>;
      return {
        spreadsheetUrl: parsed.spreadsheetUrl || '',
        spreadsheetId: parsed.spreadsheetId || extractSpreadsheetId(parsed.spreadsheetUrl || ''),
        autoGeneratePreviewLinks: parsed.autoGeneratePreviewLinks ?? true,
        lastSyncedAt: parsed.lastSyncedAt,
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    spreadsheetUrl: '',
    spreadsheetId: '',
    autoGeneratePreviewLinks: true,
  };
}

export function saveGoogleSheetsConfig(
  config: GoogleSheetsSyncConfig,
  brandId?: string | null
): void {
  const key = `${CONFIG_STORAGE_KEY}:${brandId || 'default'}`;
  try {
    window.localStorage.setItem(key, JSON.stringify(config));
  } catch {
    // ignore storage errors
  }
}

interface GoogleOAuthTokenClient {
  requestAccessToken: (opts?: { prompt?: string }) => void;
}

interface GoogleOAuth2Namespace {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    callback: (response: { access_token?: string; error?: string; error_description?: string }) => void;
    error_callback?: (err: { type?: string; message?: string }) => void;
  }) => GoogleOAuthTokenClient;
}

async function ensureGoogleGisScript(): Promise<void> {
  const win = window as unknown as { google?: { accounts?: { oauth2?: GoogleOAuth2Namespace } } };
  if (win.google?.accounts?.oauth2) return;

  await new Promise<void>((resolve, reject) => {
    const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Gagal memuat Google Sign-In SDK.')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Gagal memuat Google Sign-In SDK.'));
    document.head.appendChild(script);
  });
}

export async function requestGoogleSheetsAccessToken(forceConsent = false): Promise<string> {
  const clientId = getGoogleClientId();
  if (!clientId) {
    throw new Error('Google Client ID belum dikonfigurasi.');
  }
  await ensureGoogleGisScript();

  const win = window as unknown as { google?: { accounts?: { oauth2?: GoogleOAuth2Namespace } } };
  const oauth2 = win.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('Google OAuth2 client tidak tersedia di browser.');
  }

  return new Promise<string>((resolve, reject) => {
    const tokenClient = oauth2.initTokenClient({
      client_id: clientId,
      scope: SHEETS_SCOPE,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error_description || resp.error || 'Izin Google Sheets dibatalkan.'));
          return;
        }
        resolve(resp.access_token);
      },
      error_callback: (err) => {
        reject(new Error(err.message || 'Popup izin Google Sheets gagal dibuka.'));
      },
    });
    tokenClient.requestAccessToken({ prompt: forceConsent ? 'select_account consent' : 'consent' });
  });
}

async function parseGoogleSheetsApiError(resp: Response, context: string): Promise<Error> {
  let rawMessage = '';
  try {
    const json = (await resp.json()) as { error?: { message?: string; status?: string } };
    rawMessage = json.error?.message || '';
  } catch {
    try {
      rawMessage = await resp.text();
    } catch {
      rawMessage = '';
    }
  }

  const lower = rawMessage.toLowerCase();
  if (lower.includes('has not been used in project') || lower.includes('is disabled')) {
    return new Error(
      'Google Sheets API belum aktif di Google Cloud Console untuk Client ID aplikasi ini. Aktifkan "Google Sheets API" di console.cloud.google.com lalu coba lagi.'
    );
  }
  if (lower.includes('insufficient authentication scopes')) {
    return new Error(
      'Izin akses Google Sheets belum dicentang saat login Google. Klik Sync lagi dan pastikan mencentang akses Google Sheets di popup.'
    );
  }
  if (resp.status === 403 || lower.includes('permission')) {
    return new Error(
      'Akun Google yang dipilih belum punya akses Edit ke spreadsheet ini. Pastikan kamu sudah menyalin template ke Google Drive akun tersebut.'
    );
  }
  return new Error(`${context} (${resp.status})${rawMessage ? `: ${rawMessage.slice(0, 140)}` : ''}`);
}

function formatStageLabel(stage: ContentPlanRow['status']): string {
  return PIPELINE_STAGES.find((s) => s.id === stage)?.label || stage;
}

/**
 * Automatically routes a ContentPlanRow to its matching Google Sheet tab
 * based on its format/platform.
 */
export function detectTargetSheetTab(row: Pick<ContentPlanRow, 'format'>): TargetSheetTabName {
  const f = (row.format || '').toLowerCase();
  if (f.includes('threads')) return SHEET_TABS.threads;
  if (f.includes('linkedin')) return SHEET_TABS.linkedin;
  return SHEET_TABS.instagram;
}

/**
 * Serializes row values matching the exact column layout of each template tab:
 * - Instagram Content Plan (B..H, 7 cols): Tanggal Posting | Pillar | Content Idea | Format content | Preview Content | Script Content | Status Content
 * - Threads & Linkedin Content Plan (B..G, 6 cols): Tanggal Posting | Pillar | Content Idea | Format content | Script Content | Status Content
 */
export function serializeContentPlanRowValuesForTab(
  row: ContentPlanRow,
  tabName: string
): string[] {
  const isInstagram = tabName.toLowerCase().includes('instagram');
  if (isInstagram) {
    return [
      row.scheduledDate || '',
      row.pillar || '',
      row.title || '',
      row.format || '',
      row.previewUrl || '',
      row.notes || '',
      formatStageLabel(row.status),
    ];
  }
  return [
    row.scheduledDate || '',
    row.pillar || '',
    row.title || '',
    row.format || '',
    row.previewUrl || row.notes || '',
    formatStageLabel(row.status),
  ];
}

function columnIndexToA1(zeroBasedCol: number): string {
  let n = zeroBasedCol + 1;
  let s = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function detectTableLayout(
  gridValues: string[][],
  fallbackIsInstagram: boolean
): {
  startColIdx: number;
  endColIdx: number;
  dataStartRow: number;
  ideaColOffset: number;
  hasPreviewCol: boolean;
} {
  // Scan rows 1..15 for the header row containing "Tanggal Posting" and "Content Idea"
  for (let r = 0; r < Math.min(15, gridValues.length); r++) {
    const cols = gridValues[r] || [];
    const normalized = cols.map((c) => (c || '').trim().toLowerCase());
    const dateIdx = normalized.findIndex((c) => c.includes('tanggal'));
    const ideaIdx = normalized.findIndex((c) => c.includes('content idea') || c.includes('idea'));
    const statusIdx = normalized.findIndex((c) => c.includes('status'));
    if (dateIdx !== -1 && ideaIdx !== -1) {
      const startColIdx = dateIdx;
      const endColIdx = statusIdx !== -1 ? statusIdx : dateIdx + (fallbackIsInstagram ? 6 : 5);
      const nextRowCols = (gridValues[r + 1] || []).map((c) => (c || '').trim().toLowerCase());
      const hasSubHeader = nextRowCols.some(
        (c) => c.includes('tanggal posting konten') || c.includes('content pillar') || c.includes('format konten')
      );
      const hasPreviewCol = normalized.some((c) => c.includes('preview'));
      return {
        startColIdx,
        endColIdx,
        dataStartRow: r + 1 + (hasSubHeader ? 2 : 1), // 1-based sheet row
        ideaColOffset: ideaIdx - startColIdx,
        hasPreviewCol,
      };
    }
  }

  return {
    startColIdx: 1, // Column B
    endColIdx: fallbackIsInstagram ? 7 : 6, // H (7) or G (6)
    dataStartRow: 10,
    ideaColOffset: 2, // Column D
    hasPreviewCol: fallbackIsInstagram,
  };
}

export async function syncContentPlanToGoogleSheets(params: {
  accessToken: string;
  spreadsheetId: string;
  rows: ContentPlanRow[];
  availableTabs?: string[];
}): Promise<GoogleSheetsSyncResult> {
  const { accessToken, spreadsheetId, rows, availableTabs } = params;
  const baseUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}`;
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };

  // Fetch spreadsheet metadata to discover actual sheet tab names
  const metaResp = await fetch(`${baseUrl}?fields=sheets.properties.title`, { headers });
  if (!metaResp.ok) {
    throw await parseGoogleSheetsApiError(metaResp, 'Gagal mengakses spreadsheet');
  }
  const metaJson = (await metaResp.json()) as {
    sheets?: Array<{ properties?: { title?: string } }>;
  };
  const sheetTitles = (metaJson.sheets || [])
    .map((s) => s.properties?.title || '')
    .filter(Boolean);

  const resolveSheetTitle = (wanted: TargetSheetTabName): string => {
    const exact = sheetTitles.find((t) => t.toLowerCase() === wanted.toLowerCase());
    if (exact) return exact;
    const keyword = wanted.toLowerCase().split(' ')[0]; // instagram | threads | linkedin
    const partial = sheetTitles.find((t) => t.toLowerCase().includes(keyword));
    if (partial) return partial;
    if (availableTabs) {
      const fromAdmin = availableTabs.find((t) => t.toLowerCase().includes(keyword));
      if (fromAdmin) return fromAdmin;
    }
    return sheetTitles[0] || wanted;
  };

  // Group rows by automatically detected target tab
  const rowsByTab = new Map<string, ContentPlanRow[]>();
  for (const row of rows) {
    const targetWanted = detectTargetSheetTab(row);
    const actualTab = resolveSheetTitle(targetWanted);
    const list = rowsByTab.get(actualTab) || [];
    list.push(row);
    rowsByTab.set(actualTab, list);
  }

  const batchUpdates: Array<{ range: string; values: string[][] }> = [];
  const tabSummaries: GoogleSheetsTabSyncSummary[] = [];
  let totalUpdated = 0;
  let totalAppended = 0;

  for (const [tabName, tabRows] of rowsByTab.entries()) {
    const readRange = encodeURIComponent(`'${tabName}'!A1:M2000`);
    const getResp = await fetch(`${baseUrl}/values/${readRange}`, { headers });
    if (!getResp.ok) {
      throw await parseGoogleSheetsApiError(getResp, `Gagal membaca tab "${tabName}"`);
    }

    const getData = (await getResp.json()) as { values?: string[][] };
    const allGrid = getData.values || [];
    const layout = detectTableLayout(allGrid, tabName.toLowerCase().includes('instagram'));

    const startColA1 = columnIndexToA1(layout.startColIdx);
    const endColA1 = columnIndexToA1(layout.endColIdx);

    const rowIndexByIdea = new Map<string, number>();
    let lastNonEmptyRow = layout.dataStartRow - 1;

    for (let sheetRow = layout.dataStartRow; sheetRow <= allGrid.length; sheetRow++) {
      const cols = (allGrid[sheetRow - 1] || []).slice(layout.startColIdx, layout.endColIdx + 1);
      if (cols.some((c) => (c || '').trim().length > 0)) {
        lastNonEmptyRow = sheetRow;
      }
      const ideaCell = (cols[layout.ideaColOffset] || '').trim().toLowerCase();
      if (ideaCell && !rowIndexByIdea.has(ideaCell)) {
        rowIndexByIdea.set(ideaCell, sheetRow);
      }
    }

    let nextInsertRow = lastNonEmptyRow + 1;
    let tabUpdated = 0;
    let tabAppended = 0;

    for (const row of tabRows) {
      const serialized = layout.hasPreviewCol
        ? serializeContentPlanRowValuesForTab(row, 'instagram')
        : serializeContentPlanRowValuesForTab(row, 'threads');
      const ideaKey = (row.title || '').trim().toLowerCase();
      const existingSheetRow = ideaKey ? rowIndexByIdea.get(ideaKey) : undefined;

      if (existingSheetRow) {
        batchUpdates.push({
          range: `'${tabName}'!${startColA1}${existingSheetRow}:${endColA1}${existingSheetRow}`,
          values: [serialized],
        });
        tabUpdated += 1;
      } else {
        batchUpdates.push({
          range: `'${tabName}'!${startColA1}${nextInsertRow}:${endColA1}${nextInsertRow}`,
          values: [serialized],
        });
        if (ideaKey) rowIndexByIdea.set(ideaKey, nextInsertRow);
        nextInsertRow += 1;
        tabAppended += 1;
      }
    }

    totalUpdated += tabUpdated;
    totalAppended += tabAppended;
    tabSummaries.push({ sheetName: tabName, updatedCount: tabUpdated, appendedCount: tabAppended });
  }

  if (batchUpdates.length > 0) {
    const batchResp = await fetch(`${baseUrl}/values:batchUpdate`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: batchUpdates,
      }),
    });
    if (!batchResp.ok) {
      throw await parseGoogleSheetsApiError(batchResp, 'Gagal menulis ke Google Sheets');
    }
  }

  return {
    updatedCount: totalUpdated,
    appendedCount: totalAppended,
    totalRows: rows.length,
    tabSummaries,
    spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
  };
}
