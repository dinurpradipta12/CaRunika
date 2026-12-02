import Papa from 'papaparse';
import {
  inferSmartSlideTypeAndLayout,
  normalizeHexColor,
  normalizeLayoutId,
  normalizeSlideType,
  validateCanonicalCarousel,
  type ValidatedCanonicalCarousel,
  type ValidationDiagnostic,
} from '@/schemas/carouselSchema';
import { extractFencedBlock, looksLikeCsvHeaderLine } from '@/services/import/formatDetector';

export interface CsvColumnMapping {
  project_title: string;
  platform: string;
  slide_number: string;
  slide_type: string;
  headline: string;
  body: string;
  supporting_text: string;
  visual_direction: string;
  image_prompt: string;
  layout: string;
  background: string;
}

export const DEFAULT_CSV_MAPPING: CsvColumnMapping = {
  project_title: 'project_title',
  platform: 'platform',
  slide_number: 'slide_number',
  slide_type: 'slide_type',
  headline: 'headline',
  body: 'body',
  supporting_text: 'supporting_text',
  visual_direction: 'visual_direction',
  image_prompt: 'image_prompt',
  layout: 'layout',
  background: 'background',
};

export interface CsvParseRawResult {
  headers: string[];
  rows: Record<string, string>[];
  inferredMapping: CsvColumnMapping;
  errors: ValidationDiagnostic[];
}

function normalizeHeaderToken(h: string): string {
  return h
    .trim()
    .toLowerCase()
    .replace(/[*`"'[\]()]/g, '')
    .replace(/[\s/|-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
}

export function inferCsvColumnMapping(headers: string[]): CsvColumnMapping {
  const exactLookup = new Map(headers.map((h) => [h.trim().toLowerCase(), h]));
  const normLookup = new Map(headers.map((h) => [normalizeHeaderToken(h), h]));
  const used = new Set<string>();

  const pick = (candidates: string[], substringHints: string[], fallback: string) => {
    for (const c of candidates) {
      const hit = exactLookup.get(c) || normLookup.get(normalizeHeaderToken(c));
      if (hit && !used.has(hit)) {
        used.add(hit);
        return hit;
      }
    }
    for (const h of headers) {
      if (used.has(h)) continue;
      const norm = normalizeHeaderToken(h);
      if (substringHints.some((hint) => norm.includes(hint))) {
        used.add(h);
        return h;
      }
    }
    return fallback;
  };

  const project_title = pick(
    [
      'project_title',
      'project',
      'title_project',
      'carousel_title',
      'judul_carousel',
      'judul_proyek',
      'nama_project',
      'topik',
    ],
    ['project_title', 'carousel_title', 'judul_carousel', 'judul_proyek'],
    'project_title'
  );
  const platform = pick(['platform', 'channel', 'media', 'sosmed'], ['platform', 'channel'], 'platform');
  const slide_number = pick(
    ['slide_number', 'slide', 'slide_no', 'slide_ke', 'no', 'nomor', 'nomor_slide', 'order', 'index', 'urutan'],
    ['slide_num', 'nomor_slide', 'slide_ke'],
    'slide_number'
  );
  const slide_type = pick(
    ['slide_type', 'type', 'role', 'tipe', 'tipe_slide', 'jenis', 'jenis_slide', 'fungsi', 'peran', 'bagian', 'struktur'],
    ['slide_type', 'tipe_slide', 'jenis_slide'],
    'slide_type'
  );
  const supporting_text = pick(
    [
      'subheadline',
      'sub_headline',
      'sub headline',
      'supporting_text',
      'supporting',
      'subtitle',
      'subjudul',
      'sub_judul',
      'cta',
      'call_to_action',
      'note',
      'catatan',
      'micro_copy',
    ],
    ['subhead', 'sub_head', 'subjudul', 'support', 'subtitle', 'cta'],
    'supporting_text'
  );
  let headline = pick(
    [
      'headline',
      'hook_or_headline',
      'hook_headline',
      'headline_hook',
      'hook',
      'title',
      'heading',
      'judul',
      'judul_slide',
      'teks_utama',
      'hook_utama',
      'kalimat_utama',
    ],
    ['headline', 'hook', 'judul', 'heading', 'title'],
    'headline'
  );
  let body = pick(
    [
      'body',
      'body_copy',
      'body_text',
      'content',
      'copy',
      'text',
      'description',
      'isi',
      'isi_slide',
      'isi_konten',
      'narasi',
      'penjelasan',
      'detail',
      'konten',
    ],
    ['body', 'isi', 'content', 'copy', 'narasi', 'penjelasan', 'deskripsi', 'description'],
    'body'
  );
  const visual_direction = pick(
    ['visual_direction', 'visual', 'direction', 'arahan_visual', 'catatan_visual', 'visual_cue', 'desain'],
    ['visual', 'desain', 'arahan'],
    'visual_direction'
  );
  const image_prompt = pick(
    ['image_prompt', 'prompt_image', 'image', 'prompt_gambar'],
    ['image_prompt', 'prompt_gambar'],
    'image_prompt'
  );
  const layout = pick(['layout', 'template_layout', 'tata_letak'], ['layout'], 'layout');
  const background = pick(['background', 'bg', 'background_color', 'warna_latar'], ['background'], 'background');

  // Positional fallback if headline or body still didn't match any real header
  const headerSet = new Set(headers);
  if (!headerSet.has(headline)) {
    const candidate = headers.find((h) => !used.has(h));
    if (candidate) {
      used.add(candidate);
      headline = candidate;
    }
  }
  if (!headerSet.has(body)) {
    const candidate = headers.find((h) => !used.has(h));
    if (candidate) {
      used.add(candidate);
      body = candidate;
    }
  }

  return {
    project_title,
    platform,
    slide_number,
    slide_type,
    headline,
    body,
    supporting_text,
    visual_direction,
    image_prompt,
    layout,
    background,
  };
}

export function normalizeCsvQuoting(text: string, delimiter: ',' | ';' = ','): string {
  let out = '';
  let inQuotes = false;
  let atFieldStart = true;
  let pendingSpaces = '';

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (!inQuotes) {
      if (atFieldStart && (ch === ' ' || ch === '\t')) {
        pendingSpaces += ch;
        continue;
      }

      if (atFieldStart && ch === '"') {
        pendingSpaces = '';
        out += '"';
        inQuotes = true;
        atFieldStart = false;
        continue;
      }

      if (pendingSpaces) {
        out += pendingSpaces;
        pendingSpaces = '';
      }

      out += ch;
      atFieldStart = ch === delimiter || ch === '\n';
      continue;
    }

    if (ch === '"') {
      const next = text[i + 1];
      if (next === '"') {
        out += '""';
        i++;
        continue;
      }

      let j = i + 1;
      while (j < text.length && (text[j] === ' ' || text[j] === '\t')) {
        j++;
      }

      if (j >= text.length || text[j] === delimiter || text[j] === '\n') {
        out += '"';
        i = j - 1;
        inQuotes = false;
        atFieldStart = false;
      } else {
        out += '""';
      }
      continue;
    }

    out += ch;
  }

  if (pendingSpaces) {
    out += pendingSpaces;
  }

  return out;
}

export function extractAndSanitizeCsv(csvText: string): string {
  let working = csvText.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (!working) return '';

  const fenced = extractFencedBlock(working);
  if (fenced && (fenced.body.includes(',') || fenced.body.includes(';'))) {
    working = fenced.body.trim();
  }

  const lines = working.split('\n');
  const headerIdx = lines.findIndex((line) => looksLikeCsvHeaderLine(line));
  let slicedLines = headerIdx >= 0 ? lines.slice(headerIdx) : lines;

  // Strip stray leading or trailing markdown fence lines if no complete fenced block matched
  while (slicedLines.length > 0 && /^```(?:[a-z0-9_-]+)?\s*$/i.test(slicedLines[0].trim())) {
    slicedLines = slicedLines.slice(1);
  }
  const closingFenceIdx = slicedLines.findIndex(
    (line, idx) => idx > 0 && /^```\s*$/.test(line.trim())
  );
  if (closingFenceIdx !== -1) {
    slicedLines = slicedLines.slice(0, closingFenceIdx);
  }

  const joined = slicedLines.join('\n').trim();
  if (!joined) return '';

  const headerLine = slicedLines[0] || '';
  const semiCount = (headerLine.match(/;/g) || []).length;
  const delimiter: ',' | ';' = !headerLine.includes(',') && semiCount >= 2 ? ';' : ',';

  return normalizeCsvQuoting(joined, delimiter).trim();
}

export function parseCsvRaw(csvText: string): CsvParseRawResult {
  const clean = extractAndSanitizeCsv(csvText);
  if (!clean) {
    return {
      headers: [],
      rows: [],
      inferredMapping: DEFAULT_CSV_MAPPING,
      errors: [{ path: 'csv', message: 'CSV content is empty.' }],
    };
  }

  const parsed = Papa.parse<Record<string, string>>(clean, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim(),
  });

  const headers = parsed.meta.fields || [];
  const errors: ValidationDiagnostic[] = parsed.errors.map((err) => ({
    path: `row:${err.row ?? 0}`,
    message: err.message,
  }));

  if (headers.length === 0) {
    errors.push({ path: 'headers', message: 'No CSV header row found.' });
  }

  return {
    headers,
    rows: parsed.data || [],
    inferredMapping: inferCsvColumnMapping(headers),
    errors,
  };
}

export function buildCanonicalFromCsvRows(
  rows: Record<string, string>[],
  mapping: CsvColumnMapping
): {
  projects: ValidatedCanonicalCarousel[];
  errors: ValidationDiagnostic[];
} {
  if (rows.length === 0) {
    return {
      projects: [],
      errors: [{ path: 'csv', message: 'No data rows found in CSV.' }],
    };
  }

  const grouped = new Map<string, Array<{ rowNum: number; row: Record<string, string> }>>();
  rows.forEach((row, idx) => {
    const title = (row[mapping.project_title] || '').trim() || 'Imported CSV Carousel';
    const list = grouped.get(title) || [];
    list.push({ rowNum: idx + 2, row });
    grouped.set(title, list);
  });

  const projects: ValidatedCanonicalCarousel[] = [];
  const errors: ValidationDiagnostic[] = [];

  for (const [projectTitle, entries] of grouped.entries()) {
    const sorted = [...entries].sort((a, b) => {
      const na = Number(a.row[mapping.slide_number] || 0);
      const nb = Number(b.row[mapping.slide_number] || 0);
      return (Number.isFinite(na) ? na : 0) - (Number.isFinite(nb) ? nb : 0);
    });

    const firstRow = sorted[0]?.row || {};
    const slides = sorted.map(({ row, rowNum }, idx) => {
      let headline = (row[mapping.headline] || '').trim();
      let bodyText = (row[mapping.body] || '').replace(/\\n/g, '\n').trim();
      let supportingText = (row[mapping.supporting_text] || '').replace(/\\n/g, '\n').trim();

      // Reconstruct trailing fragments if unquoted commas caused PapaParse to emit __parsed_extra
      const extraRaw = (row as Record<string, unknown>).__parsed_extra;
      if (Array.isArray(extraRaw) && extraRaw.length > 0) {
        const extraClean = extraRaw
          .map((v) => String(v ?? '').replace(/\\n/g, '\n').trim())
          .filter(Boolean);
        if (extraClean.length > 0) {
          bodyText = bodyText ? `${bodyText}, ${extraClean.join(', ')}` : extraClean.join(', ');
        }
      }

      // Auto-repair unquoted comma split inside headline (e.g. "Jadi, masih mau...")
      if (
        headline &&
        headline.length <= 16 &&
        headline.split(/\s+/).length <= 2 &&
        !/[.?!:]$/.test(headline) &&
        /^[a-z]/.test(supportingText)
      ) {
        headline = `${headline}, ${supportingText}`;
        supportingText = '';
      }

      if (!headline) {
        errors.push({
          path: `row ${rowNum} (${mapping.headline})`,
          message: `Missing headline on row ${rowNum} for project "${projectTitle}".`,
        });
      }
      const rawSlideType = (row[mapping.slide_type] || '').trim();
      const rawLayout = (row[mapping.layout] || '').trim();

      const smart = inferSmartSlideTypeAndLayout(
        idx,
        sorted.length,
        headline,
        supportingText,
        bodyText
      );
      const slideType = rawSlideType
        ? normalizeSlideType(rawSlideType)
        : rawLayout
          ? normalizeSlideType(idx === 0 ? 'cover' : idx === sorted.length - 1 ? 'cta' : 'content')
          : smart.type;
      const layout = rawLayout
        ? normalizeLayoutId(rawLayout, slideType)
        : rawSlideType
          ? normalizeLayoutId(undefined, slideType)
          : smart.layout;

      const rawBg = (row[mapping.background] || '').trim();
      const background = rawBg
        ? normalizeHexColor(rawBg, '#FFFFFF')
        : layout === 'cta-closing'
          ? '#1F2933'
          : '#FFFFFF';
      return {
        id: `slide-${String(idx + 1).padStart(3, '0')}`,
        type: slideType,
        headline: headline || `Slide ${idx + 1}`,
        body: bodyText,
        supportingText,
        visualDirection: (row[mapping.visual_direction] || 'Balanced editorial hierarchy').trim(),
        imagePrompt: (row[mapping.image_prompt] || '').trim(),
        layout,
        layoutLocked: Boolean(rawLayout),
        background,
      };
    });

    const validation = validateCanonicalCarousel({
      project: {
        title: projectTitle,
        platform: (firstRow[mapping.platform] || 'Instagram').trim() || 'Instagram',
        aspectRatio: '4:5',
        brandId: null,
        totalSlides: slides.length,
      },
      slides,
    });

    if (validation.success && validation.data) {
      projects.push(validation.data);
    } else {
      errors.push(...validation.errors);
    }
  }

  return { projects, errors };
}

export function importCsvText(
  csvText: string,
  customMapping?: CsvColumnMapping
): {
  projects: ValidatedCanonicalCarousel[];
  headers: string[];
  mapping: CsvColumnMapping;
  errors: ValidationDiagnostic[];
} {
  const raw = parseCsvRaw(csvText);
  const mapping = customMapping || raw.inferredMapping;
  if (raw.errors.length > 0 && raw.rows.length === 0) {
    return { projects: [], headers: raw.headers, mapping, errors: raw.errors };
  }
  const built = buildCanonicalFromCsvRows(raw.rows, mapping);
  return {
    projects: built.projects,
    headers: raw.headers,
    mapping,
    errors: [...raw.errors, ...built.errors],
  };
}
