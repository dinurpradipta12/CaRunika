import { useEffect, useState, type ReactNode } from 'react';
import { SettingsDrawer } from '@/components/modals/SettingsDrawer';
import { WhatsNewModal } from '@/components/modals/WhatsNewModal';
import { TopBar } from '@/components/navigation/TopBar';

type SettingsDrawerTab = 'profile' | 'ai-sync' | 'export' | 'admin';

export function AppShell({ children }: { children: ReactNode }) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [initialTab, setInitialTab] = useState<SettingsDrawerTab>('profile');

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
