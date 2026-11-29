export interface VersionManifest {
  version: string;
  builtAt?: string;
}

export function getCurrentAppVersion(): string {
  return typeof __APP_BUILD_VERSION__ === 'string' ? __APP_BUILD_VERSION__ : 'dev';
}

export async function checkForAppUpdate(
  currentVersion = getCurrentAppVersion(),
  fetcher: typeof fetch = fetch
): Promise<{ hasUpdate: boolean; remoteVersion: string | null }> {
  if (!currentVersion || currentVersion === 'dev') {
    return { hasUpdate: false, remoteVersion: null };
  }
  try {
    const res = await fetcher(`/version.json?t=${Date.now()}`, {
      cache: 'no-store',
      headers: {
        'cache-control': 'no-cache, no-store',
        pragma: 'no-cache',
      },
    });
    if (!res.ok) return { hasUpdate: false, remoteVersion: null };
    const data = (await res.json()) as Partial<VersionManifest> | null;
    const remoteVersion = typeof data?.version === 'string' ? data.version.trim() : '';
    if (!remoteVersion || remoteVersion === currentVersion) {
      return { hasUpdate: false, remoteVersion: remoteVersion || null };
    }
    return { hasUpdate: true, remoteVersion };
  } catch {
    return { hasUpdate: false, remoteVersion: null };
  }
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
  if (typeof window !== 'undefined') {
    window.location.reload();
  }
}

export function subscribeToAppUpdates(
  onUpdateAvailable: (remoteVersion: string) => void,
  intervalMs = 30_000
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
  const onOnline = () => void runCheck();

  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('online', onOnline);

  return () => {
    stopped = true;
    window.clearInterval(timerId);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('online', onOnline);
  };
}
