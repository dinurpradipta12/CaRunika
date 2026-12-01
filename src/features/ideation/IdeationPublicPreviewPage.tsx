import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Eye, GitBranch, Loader2 } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { ContentIdeationBoard } from '@/features/ideation/ContentIdeationBoard';
import {
  getPublicIdeationShareByToken,
  type IdeationShareLinkRecord,
} from '@/services/ideation/ideationShareService';

export default function IdeationPublicPreviewPage() {
  const { token } = useParams<{ token: string }>();
  const [record, setRecord] = useState<IdeationShareLinkRecord | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      try {
        const fetched = token ? await getPublicIdeationShareByToken(token) : null;
        if (!cancelled) {
          setRecord(fetched);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center gap-2 bg-[var(--app-background)] text-xs text-[var(--text-muted)]">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span>Memuat papan whiteboard ideation...</span>
      </div>
    );
  }

  if (!record || !record.treeSnapshot) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--app-background)] px-4 text-center">
        <div className="max-w-md space-y-2 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-6 shadow-xs">
          <GitBranch className="mx-auto h-8 w-8 text-[var(--text-muted)]" />
          <h1 className="text-base font-bold text-[var(--text-primary)]">
            Preview Ideation Tidak Ditemukan
          </h1>
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            Tautan preview ini mungkin sudah tidak aktif atau belum tersinkronisasi ke cloud. Minta pemilik workspace untuk membuat ulang link publiknya.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[var(--app-background)]">
      {/* Standalone Public Whiteboard Header */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] bg-[var(--surface-primary)] px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--editorial-highlight)]">
            <GitBranch className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--editorial-highlight)]">
                Cozel Ideation Whiteboard
              </span>
              {record.brandName ? <Badge tone="neutral">{record.brandName}</Badge> : null}
            </div>
            <h1 className="truncate text-sm font-bold text-[var(--text-primary)]">
              {record.treeSnapshot.mainNiche || record.title}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden text-[11px] text-[var(--text-muted)] sm:inline">
            Geser kanvas, zoom, atau klik chip ide untuk melihat detailnya
          </span>
          <Badge tone="neutral" className="gap-1">
            <Eye className="h-3 w-3" />
            <span>View-Only Preview</span>
          </Badge>
        </div>
      </header>

      {/* Full-Height Interactive View-Only Whiteboard */}
      <main className="flex flex-1 min-h-0 flex-col p-3">
        <ContentIdeationBoard tree={record.treeSnapshot} readOnly />
      </main>
    </div>
  );
}
