const CSRF_STORAGE_KEY = 'cozel_csrf_token_v1';

function generateRandomHexToken(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  const partA = Math.random().toString(36).slice(2, 14);
  const partB = Math.random().toString(36).slice(2, 14);
  return `${Date.now().toString(36)}${partA}${partB}`;
}

/**
 * Generates per-session cryptographic CSRF tokens, attaches custom anti-CSRF
 * headers (`X-Cozel-CSRF-Token`, `X-Requested-With`), and validates request origins.
 */
export class CsrfSecurityGuard {
  private memoryToken: string | null = null;

  /** Returns the current per-session CSRF token, creating one if absent. */
  getToken(): string {
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        const stored = window.sessionStorage.getItem(CSRF_STORAGE_KEY);
        if (stored && stored.length >= 16) {
          this.memoryToken = stored;
          return stored;
        }
        const created = generateRandomHexToken();
        window.sessionStorage.setItem(CSRF_STORAGE_KEY, created);
        this.memoryToken = created;
        return created;
      }
    } catch {
      // Fallback to in-memory token when sessionStorage is restricted
    }

    if (!this.memoryToken) {
      this.memoryToken = generateRandomHexToken();
    }
    return this.memoryToken;
  }

  /** Rotates the active session CSRF token and returns the new value. */
  rotateToken(): string {
    const next = generateRandomHexToken();
    this.memoryToken = next;
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.setItem(CSRF_STORAGE_KEY, next);
      }
    } catch {
      // ignore storage restriction
    }
    return next;
  }

  /** Builds request headers containing CSRF protection and optional idempotency key. */
  buildProtectedHeaders(options?: {
    idempotencyKey?: string;
    extraHeaders?: Record<string, string>;
  }): Record<string, string> {
    return {
      'X-Cozel-CSRF-Token': this.getToken(),
      'X-Requested-With': 'CozelStudioWeb',
      ...(options?.idempotencyKey
        ? { 'X-Idempotency-Key': options.idempotencyKey }
        : {}),
      ...(options?.extraHeaders ?? {}),
    };
  }

  /**
   * Validates `Origin` or `Referer` headers against `allowedOrigins`.
   * If `allowedOrigins` is empty, accepts `http://localhost*`, `http://127.0.0.1*`, or `https://*`.
   */
  validateOrigin(
    originHeader: string | null,
    refererHeader: string | null,
    allowedOrigins: string[]
  ): boolean {
    const candidateRaw = (originHeader || '').trim() || (refererHeader || '').trim();
    if (!candidateRaw) {
      return allowedOrigins.length === 0;
    }

    let parsedOrigin = '';
    try {
      parsedOrigin = new URL(candidateRaw).origin;
    } catch {
      return false;
    }

    if (allowedOrigins.length > 0) {
      return allowedOrigins.some((allowed) => {
        try {
          return new URL(allowed.trim()).origin === parsedOrigin;
        } catch {
          return allowed.trim() === parsedOrigin;
        }
      });
    }

    return (
      parsedOrigin.startsWith('https://') ||
      parsedOrigin.startsWith('http://localhost') ||
      parsedOrigin.startsWith('http://127.0.0.1')
    );
  }
}

export const csrfSecurityGuard = new CsrfSecurityGuard();
