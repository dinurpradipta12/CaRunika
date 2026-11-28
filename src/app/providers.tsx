import { useEffect, type ReactNode } from 'react';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { EarlyAccessGate } from '@/components/modals/EarlyAccessGate';
import { SetupTutorialModal } from '@/components/modals/SetupTutorialModal';
import { WelcomeModal } from '@/components/modals/WelcomeModal';
import { ToastContainer } from '@/components/notifications/ToastContainer';
import { hydrateUploadedFonts } from '@/services/fonts/fontService';
import { ensureAnonymousSession } from '@/services/supabase/client';
import { useBrandsStore } from '@/stores/useBrandsStore';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { useProjectsStore } from '@/stores/useProjectsStore';
import { useSettingsStore } from '@/stores/useSettingsStore';

export function AppProviders({ children }: { children: ReactNode }) {
  const hydrateSettings = useSettingsStore((s) => s.hydrateSettings);
  const loadBrands = useBrandsStore((s) => s.loadBrands);
  const loadProjects = useProjectsStore((s) => s.loadProjects);
  const loadItems = useLibraryStore((s) => s.loadItems);

  useEffect(() => {
    void Promise.all([
      hydrateSettings(),
      hydrateUploadedFonts(),
      loadBrands(),
      loadProjects(),
      loadItems(),
      ensureAnonymousSession(),
    ]);
  }, [hydrateSettings, loadBrands, loadProjects, loadItems]);

  return (
    <ErrorBoundary fallbackTitle="Cozel encountered a display issue">
      {children}
      <WelcomeModal />
      <SetupTutorialModal />
      <EarlyAccessGate />
      <ToastContainer />
    </ErrorBoundary>
  );
}
