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
    // Priority 1 — settings & session (needed immediately for UI)
    void Promise.all([hydrateSettings(), ensureAnonymousSession()]).then(() => {
      // Priority 2 — projects (needed as soon as app shell renders)
      void loadProjects();
    });
    // Priority 3 — deferred heavy reads so they don't contend with the first paint
    const timer = setTimeout(() => {
      void Promise.all([loadBrands(), loadItems(), hydrateUploadedFonts()]);
    }, 400);
    return () => clearTimeout(timer);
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
