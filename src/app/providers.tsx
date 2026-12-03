import { useEffect, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { AuthModal } from '@/components/auth/AuthModal';
import { AuthSplashOverlay } from '@/components/auth/AuthSplashOverlay';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { EarlyAccessGate } from '@/components/modals/EarlyAccessGate';
import { SetupTutorialModal } from '@/components/modals/SetupTutorialModal';
import { WelcomeModal } from '@/components/modals/WelcomeModal';
import { ProActivatedModal } from '@/components/monetization/ProActivatedModal';
import { UpgradeProModal } from '@/components/monetization/UpgradeProModal';
import { ToastContainer } from '@/components/notifications/ToastContainer';
import { hydrateUploadedFonts } from '@/services/fonts/fontService';
import { isSupabaseConfigured } from '@/services/supabase/client';
import { useAuthStore } from '@/stores/useAuthStore';
import { useBrandsStore } from '@/stores/useBrandsStore';
import { useCustomThemesStore } from '@/stores/useCustomThemesStore';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { useMonetizationStore } from '@/stores/useMonetizationStore';
import { useProjectsStore } from '@/stores/useProjectsStore';
import { useSettingsStore } from '@/stores/useSettingsStore';

export function AppProviders({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const isPublicStandaloneRoute =
    pathname.startsWith('/review/') ||
    pathname.startsWith('/ideation-preview/') ||
    pathname.startsWith('/admin/quick-review') ||
    pathname === '/privacy' ||
    pathname === '/terms';
  const hydrateSettings = useSettingsStore((s) => s.hydrateSettings);
  const loadBrands = useBrandsStore((s) => s.loadBrands);
  const loadCustomThemes = useCustomThemesStore((s) => s.loadCustomThemes);
  const loadProjects = useProjectsStore((s) => s.loadProjects);
  const loadItems = useLibraryStore((s) => s.loadItems);
  const hydrateMonetization = useMonetizationStore((s) => s.hydrateMonetization);
  const initAuth = useAuthStore((s) => s.initAuth);
  const authStatus = useAuthStore((s) => s.status);

  const allowWelcomeModal = !isSupabaseConfigured() || authStatus === 'authenticated';

  useEffect(() => {
    // Public Client Review & Legal pages only need theme settings without auth/early-access modals
    if (isPublicStandaloneRoute) {
      void hydrateSettings();
      return;
    }
    // Priority 1 — settings & permanent auth session
    void Promise.all([hydrateSettings(), initAuth()]).then(() => {
      // Priority 2 — projects & server-authoritative Pro monetization state
      void loadProjects();
      void hydrateMonetization();
    });
    // Priority 3 — deferred heavy reads so they don't contend with the first paint
    const timer = setTimeout(() => {
      void Promise.all([
        loadBrands(),
        loadCustomThemes(),
        loadItems(),
        hydrateUploadedFonts(),
      ]);
    }, 400);
    return () => clearTimeout(timer);
  }, [
    hydrateSettings,
    initAuth,
    loadBrands,
    loadCustomThemes,
    loadProjects,
    loadItems,
    hydrateMonetization,
    isPublicStandaloneRoute,
  ]);

  useEffect(() => {
    if (!isPublicStandaloneRoute && authStatus === 'authenticated') {
      void hydrateMonetization();
      void loadCustomThemes();
    }
  }, [authStatus, isPublicStandaloneRoute, hydrateMonetization, loadCustomThemes]);

  return (
    <ErrorBoundary fallbackTitle="Cozel encountered a display issue">
      {children}
      {!isPublicStandaloneRoute ? (
        <>
          {allowWelcomeModal ? <WelcomeModal /> : null}
          <SetupTutorialModal />
          <EarlyAccessGate />
          <AuthModal />
          <AuthSplashOverlay />
          <UpgradeProModal />
          <ProActivatedModal />
        </>
      ) : null}
      <ToastContainer />
    </ErrorBoundary>
  );
}
