import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { MobileRightWorkspaceDrawer } from '@/components/mobile/MobileRightWorkspaceDrawer';
import { SettingsDrawer } from '@/components/modals/SettingsDrawer';
import { WhatsNewModal } from '@/components/modals/WhatsNewModal';
import { TopBar } from '@/components/navigation/TopBar';
import { isAdminAuthenticated } from '@/services/admin/adminService';
import { syncProviderKeysWithCloud } from '@/services/ai/byokStorage';
import { isGuestRestricted, useAuthStore } from '@/stores/useAuthStore';
import { useRemoteSyncStore } from '@/stores/useRemoteSyncStore';

type SettingsDrawerTab = 'profile' | 'ai-sync' | 'skills' | 'export';

export function AppShell({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [initialTab, setInitialTab] = useState<SettingsDrawerTab>('profile');
  const isGuestMode = useAuthStore(isGuestRestricted);
  const authUserId = useAuthStore((s) => s.user?.uid || null);
  const connectRemote = useRemoteSyncStore((s) => s.connect);
  const disconnectRemote = useRemoteSyncStore((s) => s.disconnect);

  // Connect HP <-> PC Supabase Realtime bridge & sync per-user BYOK AI keys whenever signed in
  useEffect(() => {
    if (!isGuestMode && authUserId) {
      connectRemote(authUserId);
      void syncProviderKeysWithCloud();
    } else {
      disconnectRemote();
    }
  }, [isGuestMode, authUserId, connectRemote, disconnectRemote]);

  // On PC, if a remote payload arrives from HP while on another route, navigate to CreateHub so Live Preview opens immediately
  useEffect(() => {
    const onRemotePayload = () => {
      if (window.innerWidth >= 1024 && location.pathname !== '/') {
        navigate('/');
      }
    };
    window.addEventListener('cozel:remote-payload-received', onRemotePayload);
    return () => window.removeEventListener('cozel:remote-payload-received', onRemotePayload);
  }, [location.pathname, navigate]);

  useEffect(() => {
    const onOpenAdmin = () => {
      if (isAdminAuthenticated()) {
        setSettingsOpen(false);
        navigate('/admin');
      }
    };
    const onOpenSettings = (event: Event) => {
      const detail = (event as CustomEvent<{ tab?: SettingsDrawerTab | 'admin' }>).detail;
      if (detail?.tab === 'admin') {
        onOpenAdmin();
        return;
      }
      setInitialTab(detail?.tab || 'profile');
      setSettingsOpen(true);
    };
    window.addEventListener('carousel:open-settings', onOpenSettings);
    window.addEventListener('carousel:open-admin', onOpenAdmin);
    return () => {
      window.removeEventListener('carousel:open-settings', onOpenSettings);
      window.removeEventListener('carousel:open-admin', onOpenAdmin);
    };
  }, [navigate]);

  const isCreateHubRoute = location.pathname === '/';
  const [mobileViewportStyle, setMobileViewportStyle] = useState<CSSProperties | undefined>(undefined);

  // Keep mobile chat header & composer pinned inside the visible area when iOS Safari keyboard opens
  useEffect(() => {
    if (!isCreateHubRoute || typeof window === 'undefined') {
      setMobileViewportStyle(undefined);
      return;
    }

    const syncViewport = () => {
      if (window.innerWidth >= 1024) {
        setMobileViewportStyle(undefined);
        return;
      }
      const vv = window.visualViewport;
      if (!vv) {
        setMobileViewportStyle(undefined);
        return;
      }
      setMobileViewportStyle({
        height: `${Math.round(vv.height)}px`,
        top: `${Math.max(0, Math.round(vv.offsetTop))}px`,
      });
    };

    syncViewport();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', syncViewport);
    vv?.addEventListener('scroll', syncViewport);
    window.addEventListener('resize', syncViewport);
    return () => {
      vv?.removeEventListener('resize', syncViewport);
      vv?.removeEventListener('scroll', syncViewport);
      window.removeEventListener('resize', syncViewport);
    };
  }, [isCreateHubRoute]);

  return (
    <div
      style={mobileViewportStyle}
      className={
        isCreateHubRoute
          ? 'fixed inset-x-0 top-0 flex h-[100dvh] w-full flex-col overflow-hidden overscroll-none bg-[var(--app-background)] text-[var(--text-primary)] lg:static lg:h-auto lg:min-h-screen lg:overflow-visible'
          : 'flex min-h-screen w-full flex-col bg-[var(--app-background)] text-[var(--text-primary)]'
      }
    >
      <TopBar
        settingsOpen={settingsOpen}
        onOpenSettings={() => {
          setInitialTab('profile');
          setSettingsOpen(true);
        }}
      />

      <main
        className={
          isCreateHubRoute
            ? 'flex min-h-0 flex-1 flex-col overflow-hidden lg:block lg:overflow-visible'
            : 'flex-1'
        }
      >
        {children}
      </main>

      {isGuestMode ? (
        <footer className="shrink-0 border-t border-[var(--border-color)]/60 bg-[var(--surface-primary)]/70 px-4 py-1.5 text-center text-[10.5px] text-[var(--text-muted)]">
          <span>Cozel App</span>
          <span className="mx-2">&bull;</span>
          <a href="/privacy" className="underline hover:text-[var(--text-primary)]">
            Privacy Policy
          </a>
          <span className="mx-2">&bull;</span>
          <a href="/terms" className="underline hover:text-[var(--text-primary)]">
            Terms of Service
          </a>
        </footer>
      ) : null}

      <SettingsDrawer
        open={settingsOpen}
        initialTab={initialTab}
        onClose={() => {
          setSettingsOpen(false);
          window.dispatchEvent(new CustomEvent('carousel:settings-closed'));
        }}
      />

      <WhatsNewModal />

      <MobileRightWorkspaceDrawer disabled={isGuestMode} />
    </div>
  );
}
