import { useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/common/Button';
import { db } from '@/services/storage/db';
import type { CreateScript } from '@/services/studio/createScripts';

export function ScriptDocument({ script, onClose }: { script: CreateScript; onClose: () => void }) {
  const [document, setDocument] = useState(script);
  const [status, setStatus] = useState('Tersimpan di perangkat ini');
  const revision = useRef(0);
  const pending = useRef<Record<string, string>>({});
  async function save(next: CreateScript, changes: Record<string, string> = {}) {
    Object.assign(pending.current, changes);
    const patch = { ...pending.current };
    const version = ++revision.current;
    setDocument(next);
    setStatus('Menyimpan…');
    try {
      const updated = await db.createScripts.update(next.id, {
        ...patch,
        updatedAt: new Date().toISOString(),
      });
      if (!updated) throw new Error('Naskah sudah dihapus.');
      for (const [key, value] of Object.entries(patch)) {
        if (pending.current[key] === value) delete pending.current[key];
      }
      if (version === revision.current) setStatus('Tersimpan di perangkat ini');
    } catch {
      if (version === revision.current) setStatus('Gagal menyimpan');
    }
  }
  function editPart(index: number, field: 'headline' | 'body', value: string) {
    void save(
      {
        ...document,
        slides: document.slides.map((s, i) => (i === index ? { ...s, [field]: value } : s)),
      },
      { ['slides.' + index + '.' + field]: value }
    );
  }
  const field =
    'w-full resize-none rounded bg-transparent outline-none focus-visible:ring-1 focus-visible:ring-[var(--editorial-highlight)] [field-sizing:content]';
  return (
    <aside
      aria-label="Dokumen naskah"
      className="absolute inset-0 z-10 flex min-h-0 flex-col bg-[var(--surface-primary)] lg:static lg:w-1/2 lg:border-l lg:border-[var(--border-color)]"
    >
      <header className="flex items-center justify-between border-b border-[var(--border-color)] px-5 py-3">
        <span className="text-sm font-semibold">Dokumen naskah</span>
        <div className="flex items-center gap-2">
          <span role="status" className="text-xs text-[var(--text-secondary)]">
            {status}
          </span>
          {status === 'Gagal menyimpan' && (
            <Button size="xs" onClick={() => void save(document)}>
              Coba lagi
            </Button>
          )}
          <Button size="xs" variant="ghost" aria-label="Tutup dokumen" onClick={onClose}>
            <X size={16} />
          </Button>
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <article className="mx-auto max-w-2xl space-y-8 px-6 py-10 sm:px-10">
          <textarea
            aria-label="Judul naskah"
            placeholder="Judul naskah"
            rows={1}
            className={field + ' text-3xl font-bold tracking-tight'}
            value={document.title}
            onChange={(e) =>
              void save({ ...document, title: e.target.value }, { title: e.target.value })
            }
          />
          {document.slides.map((part, i) => (
            <section key={i} className="space-y-2">
              <p className="text-xs text-[var(--text-muted)]">Bagian {i + 1}</p>
              <textarea
                aria-label={'Judul bagian ' + (i + 1)}
                placeholder="Judul bagian"
                className={field + ' text-xl font-semibold'}
                rows={1}
                value={part.headline}
                onChange={(e) => editPart(i, 'headline', e.target.value)}
              />
              <textarea
                aria-label={'Isi bagian ' + (i + 1)}
                placeholder="Tulis isi bagian…"
                className={field + ' text-base leading-relaxed'}
                rows={2}
                value={part.body}
                onChange={(e) => editPart(i, 'body', e.target.value)}
              />
            </section>
          ))}
        </article>
      </div>
    </aside>
  );
}
