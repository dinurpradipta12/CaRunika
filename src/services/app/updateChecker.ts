import carouselLogo from '@/carousel-logo.png';

export interface VersionManifest {
  version: string;
  builtAt?: string;
}

export function getCurrentAppVersion(): string {
  return typeof __APP_BUILD_VERSION__ === 'string' ? __APP_BUILD_VERSION__ : 'dev';
}

export function getCurrentEntryScriptSrc(): string | null {
  if (typeof document === 'undefined') return null;
  const scripts = Array.from(document.querySelectorAll('script[type="module"][src]'));
  for (const s of scripts) {
    const src = s.getAttribute('src') || '';
    if (/\/assets\/index-[^"'\s]+\.js$/i.test(src)) {
      return src;
    }
  }
  return null;
}

export function extractEntryScriptFromHtml(html: string): string | null {
  const match = html.match(/src=["'](\/assets\/index-[^"'\s]+\.js)["']/i);
  return match?.[1] || null;
}

async function verifyRemoteEntryScriptReady(
  remoteScript: string,
  fetcher: typeof fetch
): Promise<boolean> {
  try {
    const res = await fetcher(remoteScript, {
      method: 'HEAD',
      cache: 'no-store',
    });
    if (!res.ok) return false;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    return ct.includes('javascript') || ct.includes('ecmascript');
  } catch {
    return false;
  }
}

async function checkIndexHtmlEntryScript(
  currentEntryScript: string | null,
  fetcher: typeof fetch
): Promise<{ hasUpdate: boolean; remoteVersion: string | null }> {
  if (!currentEntryScript) {
    return { hasUpdate: false, remoteVersion: null };
  }
  try {
    const res = await fetcher(`/?_chk=${Date.now()}`, {
      cache: 'no-store',
    });
    if (!res.ok || typeof res.text !== 'function') {
      return { hasUpdate: false, remoteVersion: null };
    }
    const html = await res.text();
    const remoteScript = extractEntryScriptFromHtml(html);
    if (remoteScript && remoteScript !== currentEntryScript) {
      const ready = await verifyRemoteEntryScriptReady(remoteScript, fetcher);
      if (ready) {
        return { hasUpdate: true, remoteVersion: remoteScript };
      }
    }
    return { hasUpdate: false, remoteVersion: null };
  } catch {
    return { hasUpdate: false, remoteVersion: null };
  }
}

export async function checkForAppUpdate(
  currentVersion = getCurrentAppVersion(),
  fetcher: typeof fetch = fetch,
  currentEntryScript: string | null = getCurrentEntryScriptSrc()
): Promise<{ hasUpdate: boolean; remoteVersion: string | null }> {
  if (!currentVersion || currentVersion === 'dev') {
    return { hasUpdate: false, remoteVersion: null };
  }

  try {
    const res = await fetcher(`/version.json?t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (res.ok) {
      const data = (await res.json()) as Partial<VersionManifest> | null;
      const remoteVersion = typeof data?.version === 'string' ? data.version.trim() : '';
      if (remoteVersion && remoteVersion !== currentVersion) {
        // Confirm the live HTML & entry JS bundle are actually propagated on this edge PoP
        // before enabling the Update button (prevents text/html MIME errors mid-deploy).
        if (currentEntryScript) {
          const htmlReady = await checkIndexHtmlEntryScript(currentEntryScript, fetcher);
          return htmlReady.hasUpdate
            ? { hasUpdate: true, remoteVersion }
            : { hasUpdate: false, remoteVersion: null };
        }
        return { hasUpdate: true, remoteVersion };
      }
      if (remoteVersion === currentVersion) {
        const htmlCheck = await checkIndexHtmlEntryScript(currentEntryScript, fetcher);
        if (htmlCheck.hasUpdate) return htmlCheck;
        return { hasUpdate: false, remoteVersion };
      }
    }
  } catch {
    // Fall through to index.html bundle hash check
  }

  return checkIndexHtmlEntryScript(currentEntryScript, fetcher);
}

function showLightweightUpdateSplash(message = 'Memperbarui Cozel ke versi terbaru...'): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById('cozel-update-splash')) return;

  const styleEl = document.createElement('style');
  styleEl.textContent =
    '@keyframes czUpdSpin{0%{transform:rotate(0deg) scale(1)}50%{transform:rotate(180deg) scale(1.06)}100%{transform:rotate(360deg) scale(1)}}' +
    '@keyframes czUpdBar{0%{transform:translateX(-100%)}100%{transform:translateX(220%)}}';
  document.head.appendChild(styleEl);

  const overlay = document.createElement('div');
  overlay.id = 'cozel-update-splash';
  overlay.setAttribute('role', 'status');
  overlay.setAttribute('aria-live', 'polite');
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:99999;display:flex;flex-direction:column;align-items:center;justify-content:center;' +
    'background:#f7f5f0;color:#1c1917;font-family:-apple-system,BlinkMacSystemFont,"Plus Jakarta Sans",Inter,sans-serif;' +
    'padding:24px;text-align:center;';

  overlay.innerHTML =
    '<div style="width:76px;height:76px;border-radius:999px;background:#ffffff;border:1px solid #e7e5e4;' +
    'display:flex;align-items:center;justify-content:center;box-shadow:0 6px 24px rgba(0,0,0,0.06);margin-bottom:20px;">' +
    `<img src="${carouselLogo}" alt="Cozel" style="width:46px;height:46px;object-fit:contain;animation:czUpdSpin 1.8s cubic-bezier(0.22,1,0.36,1) infinite;" />` +
    '</div>' +
    '<div style="font-size:11px;font-weight:700;letter-spacing:0.18em;text-transform:uppercase;color:#115e59;">COZEL CONTENT SYSTEM</div>' +
    '<div style="margin-top:8px;font-size:16px;font-weight:700;color:#1c1917;">' +
    message +
    '</div>' +
    '<div style="margin-top:16px;width:180px;height:5px;border-radius:999px;background:#e7e5e4;overflow:hidden;">' +
    '<div style="width:45%;height:100%;border-radius:999px;background:#115e59;animation:czUpdBar 1.1s ease-in-out infinite;"></div>' +
    '</div>';

  document.body.appendChild(overlay);
}

export async function applyAppUpdate(message?: string): Promise<void> {
  showLightweightUpdateSplash(message);

  try {
    if (typeof window !== 'undefined' && 'caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((k) => window.caches.delete(k)));
    }
  } catch {
    // Ignore Cache API errors on restricted browsers
  }
  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
  } catch {
    // Ignore ServiceWorker errors
  }

  if (typeof window !== 'undefined') {
    // Cache-busting navigation guarantees browser & Cloudflare edge fetch the brand-new index.html
    // instead of re-serving a stale cached HTML referencing deleted /assets/*.js & *.css hashes.
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('_upd', String(Date.now()));
      window.location.replace(url.toString());
    } catch {
      window.location.reload();
    }
  }
}

export function subscribeToAppUpdates(
  onUpdateAvailable: (remoteVersion: string) => void,
  intervalMs = 15_000
): () => void {
  if (!import.meta.env.PROD || typeof window === 'undefined') {
    return () => undefined;
  }

  let stopped = false;

  const runCheck = async () => {
    if (stopped) return;
    const { hasUpdate, remoteVersion } = await checkForAppUpdate();
    if (!stopped && hasUpdate && remoteVersion) {
      onUpdateAvailable(remoteVersion);
    }
  };

  void runCheck();
  const timerId = window.setInterval(() => void runCheck(), intervalMs);

  const onVisibility = () => {
    if (document.visibilityState === 'visible') {
      void runCheck();
    }
  };
  const onFocus = () => void runCheck();
  const onOnline = () => void runCheck();

  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('focus', onFocus);
  window.addEventListener('online', onOnline);

  return () => {
    stopped = true;
    window.clearInterval(timerId);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('focus', onFocus);
    window.removeEventListener('online', onOnline);
  };
}
