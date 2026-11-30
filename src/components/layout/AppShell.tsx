import { useEffect, useState, type ReactNode } from 'react';
import { SettingsDrawer } from '@/components/modals/SettingsDrawer';
import { WhatsNewModal } from '@/components/modals/WhatsNewModal';
import { TopBar } from '@/components/navigation/TopBar';
import { isGuestRestricted, useAuthStore } from '@/stores/useAuthStore';

type SettingsDrawerTab = 'profile' | 'ai-sync' | 'export' | 'admin';

export function AppShell({ children }: { children: ReactNode }) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [initialTab, setInitialTab] = useState<SettingsDrawerTab>('profile');
  const isGuestMode = useAuthStore(isGuestRestricted);

  useEffect(() => {
    const onOpenSettings = (event: Event) => {
      const detail = (event as CustomEvent<{ tab?: SettingsDrawerTab }>).detail;
      setInitialTab(detail?.tab || 'profile');
      setSettingsOpen(true);
    };
    window.addEventListener('carousel:open-settings', onOpenSettings);
    return () => {
      window.removeEventListener('carousel:open-settings', onOpenSettings);
    };
  }, []);

  return (
    <div className="flex min-h-screen w-full flex-col bg-[var(--app-background)] text-[var(--text-primary)]">
      <TopBar
        settingsOpen={settingsOpen}
        onOpenSettings={() => {
          setInitialTab('profile');
          setSettingsOpen(true);
        }}
      />

      <main className="flex-1">{children}</main>

      {isGuestMode ? (
        <footer className="border-t border-[var(--border-color)]/60 bg-[var(--surface-primary)]/70 px-4 py-2 text-center text-[11px] text-[var(--text-muted)]">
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
    </div>
  );
}
