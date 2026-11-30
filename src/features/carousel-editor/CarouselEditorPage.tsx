import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/common/Button';
import { PageSkeleton } from '@/components/common/Skeleton';
import { FabricCanvasStage } from '@/features/carousel-editor/canvas/FabricCanvasStage';
import { LeftPanel } from '@/features/carousel-editor/LeftPanel';
import { PreviewModal } from '@/features/carousel-editor/PreviewModal';
import { RightPropertiesPanel } from '@/features/carousel-editor/properties/RightPropertiesPanel';
import { BottomSlideStrip } from '@/features/carousel-editor/slides/BottomSlideStrip';
import { DockedCanvasToolstrip, type CanvasToolMode } from '@/features/carousel-editor/toolbar/DockedCanvasToolstrip';
import { EditorToolbar } from '@/features/carousel-editor/toolbar/EditorToolbar';
import { VersionHistoryModal } from '@/features/carousel-editor/VersionHistoryModal';
import { ExportModal } from '@/features/export/ExportModal';
import { QualityCheckerDrawer } from '@/features/quality-checker/QualityCheckerDrawer';
import { hydrateUploadedFonts } from '@/services/fonts/fontService';
import { useEditorStore } from '@/stores/useEditorStore';
import { useProjectsStore } from '@/stores/useProjectsStore';
import { useToastStore } from '@/stores/useToastStore';
import { cn } from '@/utils/cn';

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return (
    el.tagName === 'INPUT' ||
    el.tagName === 'TEXTAREA' ||
    el.tagName === 'SELECT' ||
    el.isContentEditable
  );
}

export interface CarouselEditorPageProps {
  embeddedProjectId?: string;
  embeddedInitialSlide?: number;
  onExitEmbedded?: () => void;
}

export default function CarouselEditorPage({
  embeddedProjectId,
  embeddedInitialSlide,
  onExitEmbedded,
}: CarouselEditorPageProps = {}) {
  const { projectId: routeProjectId } = useParams<{ projectId: string }>();
  const isEmbedded = Boolean(embeddedProjectId);
  const projectId = embeddedProjectId ?? routeProjectId;
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const getProjectById = useProjectsStore((s) => s.getProjectById);
  const createVersionSnapshot = useProjectsStore((s) => s.createVersionSnapshot);
  const project = useEditorStore((s) => s.project);
  const setProjectSession = useEditorStore((s) => s.setProjectSession);
  const flushSave = useEditorStore((s) => s.flushSave);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const copySelectedElements = useEditorStore((s) => s.copySelectedElements);
  const pasteElements = useEditorStore((s) => s.pasteElements);
  const duplicateSelectedElements = useEditorStore((s) => s.duplicateSelectedElements);
  const deleteSelectedElements = useEditorStore((s) => s.deleteSelectedElements);
  const setActiveSlideIndex = useEditorStore((s) => s.setActiveSlideIndex);
  const activeLeftTab = useEditorStore((s) => s.activeLeftTab);
  const setActiveLeftTab = useEditorStore((s) => s.setActiveLeftTab);
  const pushToast = useToastStore((s) => s.pushToast);

  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [qualityOpen, setQualityOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [showLeftPanel, setShowLeftPanel] = useState(true);
  const [showRightPanel, setShowRightPanel] = useState(true);
  const [toolMode, setToolMode] = useState<CanvasToolMode>('select');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setNotFound(false);

    void hydrateUploadedFonts().then(async () => {
      if (!projectId) {
        if (active) {
          setNotFound(true);
          setLoading(false);
        }
        return;
      }
      const found = await getProjectById(projectId);
      if (!active) return;
      if (!found) {
        setNotFound(true);
      } else {
        setProjectSession(found);
        const slideParam =
          typeof embeddedInitialSlide === 'number'
            ? embeddedInitialSlide
            : Number(searchParams.get('slide'));
        if (Number.isInteger(slideParam) && slideParam >= 0 && slideParam < found.slides.length) {
          setActiveSlideIndex(slideParam);
        }
      }
      setLoading(false);
    });

    return () => {
      active = false;
      void useEditorStore.getState().flushSave();
    };
  }, [
    projectId,
    embeddedInitialSlide,
    getProjectById,
    setProjectSession,
    setActiveSlideIndex,
    searchParams,
  ]);

  // Flush pending autosave on page close / reload / background tab
  useEffect(() => {
    const handleFlush = () => {
      void flushSave();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        void flushSave();
      }
    };
    window.addEventListener('beforeunload', handleFlush);
    window.addEventListener('pagehide', handleFlush);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('beforeunload', handleFlush);
      window.removeEventListener('pagehide', handleFlush);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [flushSave]);

  // Editor Keyboard Shortcuts (strictly disabled while typing in form inputs or Fabric Textbox editing)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
        return;
      }
      if (mod && ((key === 'z' && e.shiftKey) || key === 'y')) {
        e.preventDefault();
        redo();
        return;
      }
      if (mod && key === 's') {
        e.preventDefault();
        void flushSave().then(async () => {
          const latest = useEditorStore.getState().project;
          if (latest) await createVersionSnapshot(latest, 'Quick Save (Shortcut)');
          pushToast({ title: 'Project saved', variant: 'success' });
        });
        return;
      }
      if (mod && key === 'c') {
        if (useEditorStore.getState().selectedElementIds.length > 0) {
          e.preventDefault();
          copySelectedElements();
        }
        return;
      }
      if (mod && key === 'v') {
        if (useEditorStore.getState().clipboardElements.length > 0) {
          e.preventDefault();
          pasteElements();
        }
        return;
      }
      if (mod && key === 'd') {
        if (useEditorStore.getState().selectedElementIds.length > 0) {
          e.preventDefault();
          duplicateSelectedElements();
        }
        return;
      }
      if (key === 'delete' || key === 'backspace') {
        if (useEditorStore.getState().selectedElementIds.length > 0) {
          e.preventDefault();
          deleteSelectedElements();
        }
        return;
      }
      if (e.key === 'ArrowLeft' && useEditorStore.getState().selectedElementIds.length === 0) {
        setActiveSlideIndex(useEditorStore.getState().activeSlideIndex - 1);
      } else if (e.key === 'ArrowRight' && useEditorStore.getState().selectedElementIds.length === 0) {
        setActiveSlideIndex(useEditorStore.getState().activeSlideIndex + 1);
      } else if (!mod && key === 'v') {
        setToolMode('select');
      } else if (!mod && key === 'h') {
        setToolMode('hand');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    undo,
    redo,
    flushSave,
    createVersionSnapshot,
    copySelectedElements,
    pasteElements,
    duplicateSelectedElements,
    deleteSelectedElements,
    setActiveSlideIndex,
    pushToast,
  ]);

  if (loading) return <PageSkeleton />;

  if (notFound || !project) {
    return (
      <div className="flex h-screen flex-col items-center justify-center bg-[var(--app-background)] p-6 text-center">
        <h1 className="text-lg font-semibold text-[var(--text-primary)]">Project not found</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          This project may have been deleted or moved.
        </p>
        <Button className="mt-4" onClick={() => navigate('/decks')}>
          Return to Decks
        </Button>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'flex flex-col overflow-hidden bg-[var(--app-background)] text-[var(--text-primary)]',
        isEmbedded ? 'h-full w-full' : 'h-screen w-screen'
      )}
    >
      <EditorToolbar
        embedded={isEmbedded}
        onExitEmbedded={onExitEmbedded}
        showLeftPanel={showLeftPanel}
        onToggleLeftPanel={() => setShowLeftPanel((v) => !v)}
        showRightPanel={showRightPanel}
        onToggleRightPanel={() => setShowRightPanel((v) => !v)}
        onOpenFullEditor={() => navigate(`/editor/${project.id}`)}
        onOpenPreview={() => setPreviewOpen(true)}
        onOpenExport={() => setExportOpen(true)}
        onOpenQuality={() => setQualityOpen(true)}
        onOpenHistory={() => setHistoryOpen(true)}
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {showLeftPanel ? <LeftPanel compact={isEmbedded} /> : null}
        {isEmbedded ? (
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            <DockedCanvasToolstrip
              activeTool={toolMode}
              setActiveTool={setToolMode}
              aiAssistActive={showLeftPanel && activeLeftTab === 'ai'}
              onOpenAiAssist={() => {
                setShowLeftPanel(true);
                setActiveLeftTab('ai');
              }}
            />
            <FabricCanvasStage toolMode={toolMode} />
            <BottomSlideStrip />
          </div>
        ) : (
          <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
            <DockedCanvasToolstrip
              activeTool={toolMode}
              setActiveTool={setToolMode}
              aiAssistActive={showLeftPanel && activeLeftTab === 'ai'}
              onOpenAiAssist={() => {
                setShowLeftPanel(true);
                setActiveLeftTab('ai');
              }}
            />
            <FabricCanvasStage toolMode={toolMode} />
            <BottomSlideStrip />
          </main>
        )}
        {showRightPanel ? <RightPropertiesPanel compact={isEmbedded} /> : null}
      </div>

      <PreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        project={project}
        initialSlideIndex={useEditorStore.getState().activeSlideIndex}
      />

      <ExportModal open={exportOpen} onClose={() => setExportOpen(false)} />

      <QualityCheckerDrawer
        open={qualityOpen}
        onClose={() => setQualityOpen(false)}
        onOpenExport={() => setExportOpen(true)}
      />

      <VersionHistoryModal
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        project={project}
        onRestored={(restored) => setProjectSession(restored)}
      />
    </div>
  );
}
