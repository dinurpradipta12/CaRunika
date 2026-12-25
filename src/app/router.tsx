import { lazy, Suspense, type ComponentType } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { RequireAdmin } from '@/components/auth/RequireAdmin';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { PageSkeleton } from '@/components/common/Skeleton';
import { AppShell } from '@/components/layout/AppShell';
import { applyAppUpdate } from '@/services/app/updateChecker';
import { useBrandsStore } from '@/stores/useBrandsStore';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function lazyWithChunkRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    try {
      const mod = await importer();
      if (!mod || !mod.default) {
        throw new Error("Cannot read properties of undefined (reading 'default')");
      }
      return mod;
    } catch (err) {
      if (typeof window !== 'undefined') {
        try {
          const lastReload = Number(window.sessionStorage.getItem('cozel_chunk_reload_at') || '0');
          if (Date.now() - lastReload > 15_000) {
            window.sessionStorage.setItem('cozel_chunk_reload_at', String(Date.now()));
            void applyAppUpdate('Memuat versi Cozel terbaru...');
            return new Promise<never>(() => {});
          }
        } catch {
          // ignore storage errors
        }
      }
      throw err;
    }
  });
}

const AdminConsolePage = lazyWithChunkRetry(() => import('@/features/admin/AdminConsolePage'));
const AdminQuickPaymentActionPage = lazyWithChunkRetry(
  () => import('@/features/admin/AdminQuickPaymentActionPage')
);
const CreateHubPage = lazyWithChunkRetry(() => import('@/features/create-hub/CreateHubPage'));
const CarouselStudioPage = lazyWithChunkRetry(
  () => import('@/features/carousel-studio/CarouselStudioPage')
);
const AssetVaultPage = lazyWithChunkRetry(
  () => import('@/features/asset-vault/AssetVaultPage')
);
const AutoPilotPage = lazyWithChunkRetry(
  () => import('@/features/autopilot/AutoPilotPage')
);
const DeckStagePage = lazyWithChunkRetry(() => import('@/features/deck-stage/DeckStagePage'));
const DecksPage = lazyWithChunkRetry(() => import('@/features/decks/DecksPage'));
const IdeationLibraryPage = lazyWithChunkRetry(
  () => import('@/features/ideation/IdeationLibraryPage')
);
const BioLibraryPage = lazyWithChunkRetry(
  () => import('@/features/bio-optimizer/BioLibraryPage')
);
const IdeationPublicPreviewPage = lazyWithChunkRetry(
  () => import('@/features/ideation/IdeationPublicPreviewPage')
);
const ContentAnalyticsPage = lazyWithChunkRetry(
  () => import('@/features/analytics/ContentAnalyticsPage')
);
const BrandWorkspacePage = lazyWithChunkRetry(
  () => import('@/features/brands/BrandWorkspacePage')
);
const ContentPipelinePage = lazyWithChunkRetry(
  () => import('@/features/pipeline/ContentPipelinePage')
);
const ClientReviewPage = lazyWithChunkRetry(() => import('@/features/pipeline/ClientReviewPage'));
const ReelsScriptStudioPage = lazyWithChunkRetry(
  () => import('@/features/reels/ReelsScriptStudioPage')
);
const StudioPresetsPage = lazyWithChunkRetry(() => import('@/features/presets/StudioPresetsPage'));
const CarouselEditorPage = lazyWithChunkRetry(
  () => import('@/features/carousel-editor/CarouselEditorPage')
);
const TextContentEditorPage = lazyWithChunkRetry(
  () => import('@/features/text-editor/TextContentEditorPage')
);
const SettingsPage = lazyWithChunkRetry(() => import('@/features/settings/SettingsPage'));
const LegalDocumentPage = lazyWithChunkRetry(() => import('@/features/legal/LegalDocumentPage'));

function WithShell({ children }: { children: React.ReactNode }) {
  const activeBrandId = useBrandsStore((s) => s.activeBrandId);
  return (
    <AppShell>
      <Suspense fallback={<PageSkeleton />}>
        <div key={activeBrandId || '__personal__'} className="contents">
          {children}
        </div>
      </Suspense>
    </AppShell>
  );
}

export function AppRouter() {
  return (
    <Routes>
      <Route
        path="/"
        element={
          <WithShell>
            <CarouselStudioPage />
          </WithShell>
        }
      />
      <Route
        path="/create"
        element={
          <WithShell>
            <CreateHubPage />
          </WithShell>
        }
      />
      <Route
        path="/deck/:projectId"
        element={
          <WithShell>
            <RequireAuth featureName="Deck Preview">
              <DeckStagePage />
            </RequireAuth>
          </WithShell>
        }
      />
      <Route
        path="/decks"
        element={
          <WithShell>
            <RequireAuth featureName="Decks">
              <DecksPage />
            </RequireAuth>
          </WithShell>
        }
      />
      <Route
        path="/ideation"
        element={
          <WithShell>
            <RequireAuth featureName="Ideation">
              <IdeationLibraryPage />
            </RequireAuth>
          </WithShell>
        }
      />
      <Route
        path="/bio-library"
        element={
          <WithShell>
            <RequireAuth featureName="Bio Library">
              <BioLibraryPage />
            </RequireAuth>
          </WithShell>
        }
      />
      <Route
        path="/analytics"
        element={
          <WithShell>
            <RequireAuth featureName="Analytics">
              <ContentAnalyticsPage />
            </RequireAuth>
          </WithShell>
        }
      />
      <Route
        path="/brands"
        element={
          <WithShell>
            <RequireAuth featureName="Brand Workspace">
              <BrandWorkspacePage />
            </RequireAuth>
          </WithShell>
        }
      />
      <Route
        path="/pipeline"
        element={
          <WithShell>
            <RequireAuth featureName="Content Pipeline">
              <ContentPipelinePage />
            </RequireAuth>
          </WithShell>
        }
      />
      <Route
        path="/reels"
        element={
          <WithShell>
            <RequireAuth featureName="Reels Studio">
              <ReelsScriptStudioPage />
            </RequireAuth>
          </WithShell>
        }
      />
      <Route
        path="/studio"
        element={
          <WithShell>
            <RequireAuth featureName="Carousel Studio">
              <CarouselStudioPage />
            </RequireAuth>
          </WithShell>
        }
      />
      <Route
        path="/assets"
        element={
          <WithShell>
            <RequireAuth featureName="Asset Vault">
              <AssetVaultPage />
            </RequireAuth>
          </WithShell>
        }
      />
      <Route
        path="/autopilot"
        element={
          <WithShell>
            <RequireAuth featureName="Carousel Agent">
              <AutoPilotPage />
            </RequireAuth>
          </WithShell>
        }
      />
      <Route
        path="/review/:token"
        element={
          <Suspense fallback={<PageSkeleton />}>
            <ClientReviewPage />
          </Suspense>
        }
      />
      <Route
        path="/ideation-preview/:token"
        element={
          <Suspense fallback={<PageSkeleton />}>
            <IdeationPublicPreviewPage />
          </Suspense>
        }
      />
      <Route
        path="/admin/quick-review"
        element={
          <Suspense fallback={<PageSkeleton />}>
            <AdminQuickPaymentActionPage />
          </Suspense>
        }
      />
      <Route
        path="/presets"
        element={
          <WithShell>
            <RequireAuth featureName="Presets">
              <StudioPresetsPage />
            </RequireAuth>
          </WithShell>
        }
      />
      <Route path="/style" element={<Navigate to="/presets" replace />} />
      <Route
        path="/settings"
        element={
          <WithShell>
            <RequireAuth featureName="Settings">
              <SettingsPage />
            </RequireAuth>
          </WithShell>
        }
      />
      <Route
        path="/admin"
        element={
          <RequireAdmin>
            <WithShell>
              <AdminConsolePage />
            </WithShell>
          </RequireAdmin>
        }
      />
      <Route
        path="/editor/:projectId"
        element={
          <Suspense fallback={<PageSkeleton />}>
            <RequireAuth featureName="Visual Editor">
              <CarouselEditorPage />
            </RequireAuth>
          </Suspense>
        }
      />
      <Route
        path="/text-editor/:projectId"
        element={
          <WithShell>
            <RequireAuth featureName="Text Editor">
              <TextContentEditorPage />
            </RequireAuth>
          </WithShell>
        }
      />
      <Route
        path="/privacy"
        element={
          <Suspense fallback={<PageSkeleton />}>
            <LegalDocumentPage doc="privacy" />
          </Suspense>
        }
      />
      <Route
        path="/terms"
        element={
          <Suspense fallback={<PageSkeleton />}>
            <LegalDocumentPage doc="terms" />
          </Suspense>
        }
      />

      {/* Legacy route redirects into the streamlined 3-screen workflow */}
      <Route path="/import" element={<Navigate to="/?mode=paste" replace />} />
      <Route path="/ai" element={<Navigate to="/?mode=idea" replace />} />
      <Route path="/batch" element={<Navigate to="/?mode=batch" replace />} />
      <Route path="/projects" element={<Navigate to="/decks" replace />} />
      <Route path="/templates" element={<Navigate to="/presets" replace />} />
      <Route path="/fonts" element={<Navigate to="/presets" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
