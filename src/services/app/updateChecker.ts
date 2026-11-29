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

async function checkIndexHtmlEntryScript(
  currentEntryScript: string | null,
  fetcher: typeof fetch
): Promise<{ hasUpdate: boolean; remoteVersion: string | null }> {
  if (!currentEntryScript) {
    return { hasUpdate: false, remoteVersion: null };
  }
  try {
    const res = await fetcher(`/index.html?t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (!res.ok || typeof res.text !== 'function') {
      return { hasUpdate: false, remoteVersion: null };
    }
    const html = await res.text();
    const remoteScript = extractEntryScriptFromHtml(html);
    if (remoteScript && remoteScript !== currentEntryScript) {
      return { hasUpdate: true, remoteVersion: remoteScript };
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
        return { hasUpdate: true, remoteVersion };
      }
      if (remoteVersion === currentVersion) {
        // Double-check entry bundle hash in case CDN served a stale cached version.json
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

export async function applyAppUpdate(): Promise<void> {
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
    window.location.reload();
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
