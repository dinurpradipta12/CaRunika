import { jsonResponse } from './cors.ts';

interface RateWindowEntry {
  timestamps: number[];
}

interface IdempotencyEntry {
  status: number;
  body: unknown;
  expiresAt: number;
}

const rateBuckets = new Map<string, RateWindowEntry>();
const idempotencyCache = new Map<string, IdempotencyEntry>();

const RATE_WINDOW_MS = 60_000;
const IDEMPOTENCY_TTL_MS = 60_000;

function getClientIdentifier(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const realIp = req.headers.get('x-real-ip')?.trim();
  const auth = req.headers.get('authorization')?.slice(-24) || 'anon';
  return `${forwarded || realIp || 'edge'}::${auth}`;
}

function validateOriginAndCsrf(req: Request, requireCsrf: boolean): string | null {
  if (req.method !== 'POST') {
    return 'Method not allowed; POST required.';
  }

  const contentType = req.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('application/json')) {
    return 'Invalid Content-Type; application/json required.';
  }

  const origin = (req.headers.get('origin') || '').trim();
  const allowedEnv = (Deno.env.get('ALLOWED_ORIGINS') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (origin && allowedEnv.length > 0) {
    let originHost = origin;
    try {
      originHost = new URL(origin).origin;
    } catch {
      return 'Invalid Origin header.';
    }
    const matched = allowedEnv.some((entry) => {
      try {
        return new URL(entry).origin === originHost;
      } catch {
        return entry === originHost;
      }
    });
    if (!matched) {
      return 'Origin not permitted by security policy.';
    }
  } else if (origin) {
    if (
      !origin.startsWith('https://') &&
      !origin.startsWith('http://localhost') &&
      !origin.startsWith('http://127.0.0.1')
    ) {
      return 'Untrusted request origin.';
    }
  }

  const csrfToken = (req.headers.get('x-cozel-csrf-token') || '').trim();
  if (csrfToken && csrfToken.length < 16) {
    return 'Malformed CSRF token.';
  }

  const hasApiCredential = Boolean(
    req.headers.get('apikey') || req.headers.get('authorization')
  );
  const fetchSite = (req.headers.get('sec-fetch-site') || '').toLowerCase();
  if (fetchSite === 'cross-site' && !hasApiCredential && !csrfToken) {
    return 'Blocked potential cross-site request without API credentials or CSRF token.';
  }

  if (requireCsrf && !csrfToken && !hasApiCredential) {
    return 'Missing CSRF security token.';
  }

  return null;
}

function checkEdgeRateLimit(
  scope: string,
  clientKey: string,
  maxPerMinute: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const bucketKey = `${scope}:${clientKey}`;
  const cutoff = now - RATE_WINDOW_MS;
  const entry = rateBuckets.get(bucketKey);
  const recent = (entry?.timestamps ?? []).filter((t) => t > cutoff);

  if (recent.length >= maxPerMinute) {
    const oldest = recent[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + RATE_WINDOW_MS - now) / 1000));
    rateBuckets.set(bucketKey, { timestamps: recent });
    return { allowed: false, retryAfterSec };
  }

  recent.push(now);
  rateBuckets.set(bucketKey, { timestamps: recent });

  if (rateBuckets.size > 500) {
    const firstKey = rateBuckets.keys().next().value;
    if (firstKey) rateBuckets.delete(firstKey);
  }
  return { allowed: true, retryAfterSec: 0 };
}

export interface EdgeGuardOutcome {
  blockedResponse?: Response;
  saveIdempotentResult: (status: number, body: unknown) => void;
}

/**
 * Enforces CSRF/origin validation, per-isolate sliding-window rate limiting,
 * and idempotency-key replay across Supabase Edge Functions.
 */
export function guardEdgeRequest(
  req: Request,
  options: {
    scope: string;
    maxPerMinute: number;
    requireCsrf?: boolean;
    skipRateLimit?: boolean;
    skipIdempotency?: boolean;
  }
): EdgeGuardOutcome {
  const securityError = validateOriginAndCsrf(req, Boolean(options.requireCsrf));
  if (securityError) {
    return {
      blockedResponse: jsonResponse({ error: securityError, code: 'CSRF_REJECTED' }, 403),
      saveIdempotentResult: () => {},
    };
  }

  const clientKey = getClientIdentifier(req);
  if (!options.skipRateLimit) {
    const rate = checkEdgeRateLimit(options.scope, clientKey, options.maxPerMinute);
    if (!rate.allowed) {
      return {
        blockedResponse: jsonResponse(
          {
            error: `Rate limit exceeded. Try again in ${rate.retryAfterSec}s.`,
            code: 'QUOTA_EXCEEDED',
          },
          429,
          { 'Retry-After': String(rate.retryAfterSec) }
        ),
        saveIdempotentResult: () => {},
      };
    }
  }

  const rawIdemKey = (req.headers.get('x-idempotency-key') || '').trim();
  const scopedIdemKey = rawIdemKey ? `${options.scope}:${clientKey}:${rawIdemKey}` : '';

  if (!options.skipIdempotency && scopedIdemKey) {
    const cached = idempotencyCache.get(scopedIdemKey);
    if (cached && cached.expiresAt > Date.now()) {
      return {
        blockedResponse: jsonResponse(cached.body, cached.status, {
          'X-Idempotency-Replayed': 'true',
        }),
        saveIdempotentResult: () => {},
      };
    }
  }

  return {
    saveIdempotentResult: (status: number, body: unknown) => {
      if (options.skipIdempotency || !scopedIdemKey || status >= 400) return;
      const now = Date.now();
      if (idempotencyCache.size > 300) {
        for (const [k, v] of idempotencyCache.entries()) {
          if (v.expiresAt <= now) idempotencyCache.delete(k);
        }
      }
      idempotencyCache.set(scopedIdemKey, {
        status,
        body,
        expiresAt: now + IDEMPOTENCY_TTL_MS,
      });
    },
  };
}
