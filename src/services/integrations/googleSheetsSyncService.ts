import type { ContentPlanRow } from '@/services/pipeline/contentPlanService';
import { getSupabaseClient } from '@/services/supabase/client';
import { getGoogleClientId } from '@/services/supabase/googleIdentity';
import { PIPELINE_STAGES } from '@/types/pipeline';

export const DEFAULT_MASTER_SHEETS_TEMPLATE_URL =
  'https://docs.google.com/spreadsheets/d/1n2ja3xmGBbHe1Nav2bvXUflqItPLn5IckRzAVqfPk-o/edit?usp=sharing';

export const DEFAULT_MASTER_SHEET_NAME = 'Linkedin Content Plan';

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
  sheetName: string;
  autoGeneratePreviewLinks: boolean;
  lastSyncedAt?: string;
}

export interface GoogleSheetsSyncResult {
  updatedCount: number;
  appendedCount: number;
  totalRows: number;
  spreadsheetUrl: string;
}

const CONFIG_STORAGE_KEY = 'cozel_gsheets_config_v1';
const MASTER_TEMPLATE_STORAGE_KEY = 'cozel_gsheets_master_template_v1';
const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';

/**
 * Matches Content Plan Master Template Cozel (baris 8-9 header, data mulai B10:G)
 * B: Tanggal Posting | C: Pillar | D: Content Idea | E: Format content | F: Script Content | G: Status Content
 */
export const CONTENT_PLAN_HEADERS = [
  'Tanggal Posting',
  'Pillar',
  'Content Idea',
  'Format content',
  'Script Content',
  'Status Content',
] as const;

export const TEMPLATE_DATA_START_ROW = 10;

export function getDefaultMasterTemplateConfig(): MasterSheetsTemplateConfig {
  return {
    templateUrl: DEFAULT_MASTER_SHEETS_TEMPLATE_URL,
    defaultSheetName: DEFAULT_MASTER_SHEET_NAME,
    availableSheets: [DEFAULT_MASTER_SHEET_NAME],
    versionLabel: 'v1.0',
    updateNotes: 'Template awal LinkedIn Content Plan (kolom B10:G).',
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
    defaultSheetName: config.defaultSheetName.trim() || DEFAULT_MASTER_SHEET_NAME,
    availableSheets:
      config.availableSheets.length > 0
        ? config.availableSheets.map((s) => s.trim()).filter(Boolean)
        : [config.defaultSheetName.trim() || DEFAULT_MASTER_SHEET_NAME],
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
  const master = loadCachedMasterTemplateConfig();
  try {
    const raw = window.localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<GoogleSheetsSyncConfig>;
      return {
        spreadsheetUrl: parsed.spreadsheetUrl || '',
        spreadsheetId: parsed.spreadsheetId || extractSpreadsheetId(parsed.spreadsheetUrl || ''),
        sheetName: parsed.sheetName || master.defaultSheetName || DEFAULT_MASTER_SHEET_NAME,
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
    sheetName: master.defaultSheetName || DEFAULT_MASTER_SHEET_NAME,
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

export async function requestGoogleSheetsAccessToken(): Promise<string> {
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
    tokenClient.requestAccessToken({ prompt: '' });
  });
}

function formatStageLabel(stage: ContentPlanRow['status']): string {
  return PIPELINE_STAGES.find((s) => s.id === stage)?.label || stage;
}

/**
 * Serializes row into B..G template columns:
 * B: Tanggal Posting | C: Pillar | D: Content Idea | E: Format content | F: Script Content (Preview Link) | G: Status Content
 */
export function serializeContentPlanRowValues(row: ContentPlanRow): string[] {
  return [
    row.scheduledDate || '',
    row.pillar || '',
    row.title || '',
    row.format || '',
    row.previewUrl || row.notes || '',
    formatStageLabel(row.status),
  ];
}

export async function syncContentPlanToGoogleSheets(params: {
  accessToken: string;
  spreadsheetId: string;
  sheetName: string;
  rows: ContentPlanRow[];
}): Promise<GoogleSheetsSyncResult> {
  const { accessToken, spreadsheetId, sheetName, rows } = params;
  const cleanSheet = sheetName.trim() || DEFAULT_MASTER_SHEET_NAME;
  const baseUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}`;
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };

  // 1. Read existing data rows starting at B10:G2000 (preserves template rows 1-9 & col A)
  const readRange = encodeURIComponent(`'${cleanSheet}'!B${TEMPLATE_DATA_START_ROW}:G2000`);
  const getResp = await fetch(`${baseUrl}/values/${readRange}`, { headers });
  if (!getResp.ok) {
    const errText = await getResp.text();
    throw new Error(
      `Gagal membaca tab "${cleanSheet}" (${getResp.status}). Pastikan nama tab persis sama & akun Google punya akses Edit. ${errText.slice(0, 140)}`
    );
  }

  const getData = (await getResp.json()) as { values?: string[][] };
  const existingValues = getData.values || [];

  // Map existing row index (1-based sheet row >= 10) by Content Idea (column D = index 2 inside B:G)
  const rowIndexByIdea = new Map<string, number>();
  let lastNonEmptyOffset = -1;

  existingValues.forEach((cols, offset) => {
    const hasContent = cols.some((c) => (c || '').trim().length > 0);
    if (hasContent) lastNonEmptyOffset = offset;
    const ideaCell = (cols[2] || '').trim().toLowerCase();
    if (ideaCell && !rowIndexByIdea.has(ideaCell)) {
      rowIndexByIdea.set(ideaCell, TEMPLATE_DATA_START_ROW + offset);
    }
  });

  const batchUpdates: Array<{ range: string; values: string[][] }> = [];
  let nextInsertRow = TEMPLATE_DATA_START_ROW + lastNonEmptyOffset + 1;
  let updatedCount = 0;
  let appendedCount = 0;

  for (const row of rows) {
    const serialized = serializeContentPlanRowValues(row);
    const ideaKey = (row.title || '').trim().toLowerCase();
    const existingSheetRow = ideaKey ? rowIndexByIdea.get(ideaKey) : undefined;

    if (existingSheetRow) {
      batchUpdates.push({
        range: `'${cleanSheet}'!B${existingSheetRow}:G${existingSheetRow}`,
        values: [serialized],
      });
      updatedCount += 1;
    } else {
      batchUpdates.push({
        range: `'${cleanSheet}'!B${nextInsertRow}:G${nextInsertRow}`,
        values: [serialized],
      });
      if (ideaKey) rowIndexByIdea.set(ideaKey, nextInsertRow);
      nextInsertRow += 1;
      appendedCount += 1;
    }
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
      const errText = await batchResp.text();
      throw new Error(`Gagal menulis ke Google Sheets (${batchResp.status}): ${errText.slice(0, 140)}`);
    }
  }

  return {
    updatedCount,
    appendedCount,
    totalRows: rows.length,
    spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
  };
}
