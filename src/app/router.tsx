import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { PageSkeleton } from '@/components/common/Skeleton';
import { AppShell } from '@/components/layout/AppShell';

const CreateHubPage = lazy(() => import('@/features/create-hub/CreateHubPage'));
const DeckStagePage = lazy(() => import('@/features/deck-stage/DeckStagePage'));
const DecksPage = lazy(() => import('@/features/decks/DecksPage'));
const IdeationLibraryPage = lazy(() => import('@/features/ideation/IdeationLibraryPage'));
const ContentAnalyticsPage = lazy(() => import('@/features/analytics/ContentAnalyticsPage'));
const BrandWorkspacePage = lazy(() => import('@/features/brands/BrandWorkspacePage'));
const ContentPipelinePage = lazy(() => import('@/features/pipeline/ContentPipelinePage'));
const ClientReviewPage = lazy(() => import('@/features/pipeline/ClientReviewPage'));
const ReelsScriptStudioPage = lazy(() => import('@/features/reels/ReelsScriptStudioPage'));
const StyleStudioPage = lazy(() => import('@/features/style-studio/StyleStudioPage'));
const CarouselEditorPage = lazy(() => import('@/features/carousel-editor/CarouselEditorPage'));
const TextContentEditorPage = lazy(() => import('@/features/text-editor/TextContentEditorPage'));
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage'));

function WithShell({ children }: { children: React.ReactNode }) {
  return (
    <AppShell>
      <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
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
            <CreateHubPage />
          </WithShell>
        }
      />
      <Route
        path="/deck/:projectId"
        element={
          <WithShell>
            <DeckStagePage />
          </WithShell>
        }
      />
      <Route
        path="/decks"
        element={
          <WithShell>
            <DecksPage />
          </WithShell>
        }
      />
      <Route
        path="/ideation"
        element={
          <WithShell>
            <IdeationLibraryPage />
          </WithShell>
        }
      />
      <Route
        path="/analytics"
        element={
          <WithShell>
            <ContentAnalyticsPage />
          </WithShell>
        }
      />
      <Route
        path="/brands"
        element={
          <WithShell>
            <BrandWorkspacePage />
          </WithShell>
        }
      />
      <Route
        path="/pipeline"
        element={
          <WithShell>
            <ContentPipelinePage />
          </WithShell>
        }
      />
      <Route
        path="/reels"
        element={
          <WithShell>
            <ReelsScriptStudioPage />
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
        path="/style"
        element={
          <WithShell>
            <StyleStudioPage />
          </WithShell>
        }
      />
      <Route
        path="/settings"
        element={
          <WithShell>
            <SettingsPage />
          </WithShell>
        }
      />
      <Route
        path="/editor/:projectId"
        element={
          <Suspense fallback={<PageSkeleton />}>
            <CarouselEditorPage />
          </Suspense>
        }
      />
      <Route
        path="/text-editor/:projectId"
        element={
          <WithShell>
            <TextContentEditorPage />
          </WithShell>
        }
      />

      {/* Legacy route redirects into the streamlined 3-screen workflow */}
      <Route path="/create" element={<Navigate to="/" replace />} />
      <Route path="/import" element={<Navigate to="/?mode=paste" replace />} />
      <Route path="/ai" element={<Navigate to="/?mode=idea" replace />} />
      <Route path="/batch" element={<Navigate to="/?mode=batch" replace />} />
      <Route path="/projects" element={<Navigate to="/decks" replace />} />
      <Route path="/templates" element={<Navigate to="/style?tab=templates" replace />} />
      <Route path="/fonts" element={<Navigate to="/style?tab=fonts" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
