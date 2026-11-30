export interface GoogleCredentialResponse {
  credential?: string;
  select_by?: string;
}

export interface GoogleAccountsId {
  initialize: (config: {
    client_id: string;
    nonce?: string;
    ux_mode?: 'popup' | 'redirect';
    callback: (response: GoogleCredentialResponse) => void;
    auto_select?: boolean;
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: {
      type?: 'standard' | 'icon';
      theme?: 'outline' | 'filled_blue' | 'filled_black';
      size?: 'large' | 'medium' | 'small';
      text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
      shape?: 'rectangular' | 'pill' | 'circle' | 'square';
      logo_alignment?: 'left' | 'center';
      width?: number | string;
      locale?: string;
    }
  ) => void;
  cancel?: () => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleAccountsId;
      };
    };
  }
}

export const DEFAULT_GOOGLE_CLIENT_ID =
  '1027765912921-u4ukib2vfal36tjd6dlr7cch9hdg6a2n.apps.googleusercontent.com';

let scriptLoadPromise: Promise<boolean> | null = null;

export function getGoogleClientId(): string {
  if (import.meta.env.MODE === 'test') return '';
  const envId = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim();
  return envId || DEFAULT_GOOGLE_CLIENT_ID;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Generates a raw cryptographic nonce (for Supabase `signInWithIdToken`) and its
 * SHA-256 hex digest (for Google Identity Services `initialize({ nonce })`).
 */
export async function generateGoogleNoncePair(): Promise<{
  rawNonce: string;
  hashedNonce: string;
}> {
  let rawNonce = '';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint8Array(16);
    crypto.getRandomValues(buf);
    rawNonce = bytesToHex(buf);
  } else {
    rawNonce =
      Math.random().toString(16).slice(2).padEnd(16, '0') +
      Date.now().toString(16).padEnd(16, '0');
  }

  let hashedNonce = rawNonce;
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    const encoded = new TextEncoder().encode(rawNonce);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    hashedNonce = bytesToHex(new Uint8Array(digest));
  }

  return { rawNonce, hashedNonce };
}

/**
 * Loads Google Identity Services (`https://accounts.google.com/gsi/client`) once in the browser.
 * Resolves to `false` cleanly if blocked by an adblocker, offline, or running in test mode.
 */
export function loadGoogleIdentityScript(): Promise<boolean> {
  if (import.meta.env.MODE === 'test' || typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(false);
  }
  if (window.google?.accounts?.id) {
    return Promise.resolve(true);
  }
  if (scriptLoadPromise) {
    return scriptLoadPromise;
  }

  scriptLoadPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src^="https://accounts.google.com/gsi/client"]'
    );
    const finish = (ok: boolean) => {
      if (!ok) scriptLoadPromise = null;
      resolve(ok);
    };

    const timerId = window.setTimeout(() => {
      finish(Boolean(window.google?.accounts?.id));
    }, 6000);

    const onLoad = () => {
      window.clearTimeout(timerId);
      finish(Boolean(window.google?.accounts?.id));
    };
    const onError = () => {
      window.clearTimeout(timerId);
      finish(false);
    };

    if (existing) {
      existing.addEventListener('load', onLoad, { once: true });
      existing.addEventListener('error', onError, { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = onLoad;
    script.onerror = onError;
    document.head.appendChild(script);
  });

  return scriptLoadPromise;
}
