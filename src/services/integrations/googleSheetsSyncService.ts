import type { ContentPlanRow } from '@/services/pipeline/contentPlanService';
import { getGoogleClientId } from '@/services/supabase/googleIdentity';
import { PIPELINE_STAGES } from '@/types/pipeline';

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
const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';

export const CONTENT_PLAN_HEADERS = [
  'ID',
  'Tanggal Posting',
  'Pillar',
  'Ide Konten',
  'Format',
  'Status',
  'Link Preview Cozel',
  'Catatan / Script',
] as const;

export function extractSpreadsheetId(urlOrId: string): string {
  const trimmed = (urlOrId || '').trim();
  if (!trimmed) return '';
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match?.[1]) return match[1];
  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) return trimmed;
  return '';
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
        sheetName: parsed.sheetName || 'Content Plan',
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
    sheetName: 'Content Plan',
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

export function serializeContentPlanRowValues(row: ContentPlanRow): string[] {
  return [
    row.id,
    row.scheduledDate || '',
    row.pillar || '',
    row.title || '',
    row.format || '',
    formatStageLabel(row.status),
    row.previewUrl || '',
    row.notes || '',
  ];
}

export async function syncContentPlanToGoogleSheets(params: {
  accessToken: string;
  spreadsheetId: string;
  sheetName: string;
  rows: ContentPlanRow[];
}): Promise<GoogleSheetsSyncResult> {
  const { accessToken, spreadsheetId, sheetName, rows } = params;
  const cleanSheet = sheetName.trim() || 'Content Plan';
  const baseUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}`;
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };

  // 1. Read existing sheet rows
  const readRange = encodeURIComponent(`'${cleanSheet}'!A1:H2000`);
  const getResp = await fetch(`${baseUrl}/values/${readRange}`, { headers });
  if (!getResp.ok) {
    const errText = await getResp.text();
    throw new Error(
      `Gagal membaca tab "${cleanSheet}" (${getResp.status}). Pastikan nama tab benar dan akun Google memiliki akses Edit. ${errText.slice(0, 140)}`
    );
  }

  const getData = (await getResp.json()) as { values?: string[][] };
  const existingValues = getData.values || [];

  const batchUpdates: Array<{ range: string; values: string[][] }> = [];
  const rowsToAppend: string[][] = [];

  if (existingValues.length === 0) {
    batchUpdates.push({
      range: `'${cleanSheet}'!A1:H1`,
      values: [[...CONTENT_PLAN_HEADERS]],
    });
  }

  // Map existing row index (1-based sheet row) by ID in column A
  const rowIndexById = new Map<string, number>();
  existingValues.forEach((cols, idx) => {
    if (idx === 0) return; // skip header row
    const idCell = (cols[0] || '').trim();
    if (idCell) rowIndexById.set(idCell, idx + 1);
  });

  let updatedCount = 0;
  let appendedCount = 0;

  for (const row of rows) {
    const serialized = serializeContentPlanRowValues(row);
    const existingSheetRow = rowIndexById.get(row.id);
    if (existingSheetRow) {
      batchUpdates.push({
        range: `'${cleanSheet}'!A${existingSheetRow}:H${existingSheetRow}`,
        values: [serialized],
      });
      updatedCount += 1;
    } else {
      rowsToAppend.push(serialized);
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
      throw new Error(`Gagal memperbarui baris di Google Sheets (${batchResp.status}): ${errText.slice(0, 140)}`);
    }
  }

  if (rowsToAppend.length > 0) {
    const appendRange = encodeURIComponent(`'${cleanSheet}'!A:H`);
    const appendResp = await fetch(
      `${baseUrl}/values/${appendRange}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ values: rowsToAppend }),
      }
    );
    if (!appendResp.ok) {
      const errText = await appendResp.text();
      throw new Error(`Gagal menambah baris baru ke Google Sheets (${appendResp.status}): ${errText.slice(0, 140)}`);
    }
  }

  return {
    updatedCount,
    appendedCount,
    totalRows: rows.length,
    spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
  };
}
