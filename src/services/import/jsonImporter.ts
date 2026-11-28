import {
  validateCanonicalCarousel,
  type ValidatedCanonicalCarousel,
  type ValidationDiagnostic,
} from '@/schemas/carouselSchema';

export function extractJsonFromInput(raw: string): string {
  const clean = raw.replace(/^\uFEFF/, '').trim();
  const fenced = clean.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    return fenced[1].trim();
  }
  return clean;
}

export function importJsonCarousel(rawJson: string): {
  data?: ValidatedCanonicalCarousel;
  errors: ValidationDiagnostic[];
} {
  const jsonText = extractJsonFromInput(rawJson);
  if (!jsonText) {
    return { errors: [{ path: 'json', message: 'JSON input is empty.' }] };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    return {
      errors: [
        {
          path: 'json.syntax',
          message: err instanceof Error ? `Invalid JSON syntax: ${err.message}` : 'Invalid JSON syntax.',
        },
      ],
    };
  }

  return validateCanonicalCarousel(parsed);
}
