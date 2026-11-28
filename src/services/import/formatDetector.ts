export type ImportFormat = 'json' | 'csv' | 'txt' | 'unknown';

const KNOWN_CSV_HEADER_TOKENS = new Set([
  'project_title',
  'project',
  'carousel_title',
  'platform',
  'slide_number',
  'slide',
  'slide_type',
  'type',
  'headline',
  'hook_or_headline',
  'hook',
  'title',
  'heading',
  'body',
  'content',
  'copy',
  'supporting_text',
  'supporting',
  'subheadline',
  'sub_headline',
  'sub headline',
  'visual_direction',
  'image_prompt',
  'layout',
  'background',
  'bg',
]);

export function extractFencedBlock(content: string): { lang: string; body: string } | null {
  const match = content.match(/```(json|csv|txt|text)?[ \t]*\r?\n?([\s\S]*?)```/i);
  if (!match) return null;
  return {
    lang: (match[1] || '').trim().toLowerCase(),
    body: match[2] || '',
  };
}

export function looksLikeCsvHeaderLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;

  const hasComma = trimmed.includes(',');
  const semiCount = (trimmed.match(/;/g) || []).length;
  const delimiter = hasComma ? ',' : semiCount >= 2 ? ';' : '';
  if (!delimiter) return false;

  const cells = trimmed
    .split(delimiter)
    .map((cell) => cell.trim().replace(/^["']|["']$/g, '').trim().toLowerCase())
    .filter((cell) => cell.length > 0);

  if (cells.length < 3) return false;

  let knownHits = 0;
  for (const cell of cells) {
    if (KNOWN_CSV_HEADER_TOKENS.has(cell)) {
      knownHits++;
    }
  }
  return knownHits >= 2;
}

export function detectImportFormat(content: string, fileName?: string): ImportFormat {
  const clean = content.replace(/^\uFEFF/, '').trim();
  if (!clean) return 'unknown';

  const fenced = extractFencedBlock(clean);
  if (fenced?.lang === 'json') return 'json';
  if (fenced?.lang === 'csv') return 'csv';

  const inspectText = (fenced ? fenced.body : clean).trim();
  if (!inspectText) return 'unknown';

  // Content-first detection overrides stale filename extensions (e.g. pasting CSV after Sample TXT)
  if (inspectText.startsWith('{') || inspectText.startsWith('[')) {
    return 'json';
  }

  const nonEmptyLines = inspectText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('```'));

  const headerIdx = nonEmptyLines.findIndex((line) => looksLikeCsvHeaderLine(line));
  if (headerIdx !== -1 && (headerIdx < nonEmptyLines.length - 1 || fenced?.lang === 'csv')) {
    return 'csv';
  }

  if (/^(PROJECT\s*:|SLIDE\s+\d+\b|HOOK\s*:|---\s*\[layout:)/im.test(inspectText)) {
    return 'txt';
  }

  const lowerName = (fileName || '').toLowerCase();
  if (lowerName.endsWith('.json')) return 'json';
  if (lowerName.endsWith('.csv')) return 'csv';
  if (lowerName.endsWith('.txt')) return 'txt';

  if (nonEmptyLines.length >= 2) {
    const first = nonEmptyLines[0];
    const second = nonEmptyLines[1];
    const cells = first
      .split(',')
      .map((c) => c.trim().replace(/^["']|["']$/g, '').trim());
    const looksShortHeader =
      cells.length >= 3 && cells.every((c) => c.length > 0 && c.length <= 40 && !c.endsWith('.'));
    const secondCommas = (second.match(/,/g) || []).length;
    if (looksShortHeader && secondCommas >= 2) {
      return 'csv';
    }
  }

  return 'txt';
}
