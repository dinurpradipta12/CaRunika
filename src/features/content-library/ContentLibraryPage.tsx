import { useMemo, useState } from 'react';
import { Copy, Plus, Search, Trash2 } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { ModalDialog } from '@/components/modals/ModalDialog';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { useToastStore } from '@/stores/useToastStore';
import type { ContentLibraryCategory } from '@/types/domain';

const LIBRARY_CATEGORIES: ContentLibraryCategory[] = [
  'Hooks',
  'Headlines',
  'CTAs',
  'Storylines',
  'Quotes',
  'Educational content',
  'Saved scripts',
  'Visual references',
];

export default function ContentLibraryPage() {
  const items = useLibraryStore((s) => s.items);
  const addItem = useLibraryStore((s) => s.addItem);
  const updateItem = useLibraryStore((s) => s.updateItem);
  const deleteItem = useLibraryStore((s) => s.deleteItem);
  const pushToast = useToastStore((s) => s.pushToast);

  const [category, setCategory] = useState<'All' | ContentLibraryCategory>('All');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formCategory, setFormCategory] = useState<ContentLibraryCategory>('Hooks');
  const [formTitle, setFormTitle] = useState('');
  const [formContent, setFormContent] = useState('');

  const filtered = useMemo(() => {
    return items
      .filter((i) => (category === 'All' ? true : i.category === category))
      .filter((i) =>
        search.trim()
          ? `${i.title} ${i.content} ${i.category}`.toLowerCase().includes(search.toLowerCase())
          : true
      );
  }, [items, category, search]);

  const openCreate = () => {
    setEditingId(null);
    setFormCategory('Hooks');
    setFormTitle('');
    setFormContent('');
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!formTitle.trim() || !formContent.trim()) return;
    if (editingId) {
      await updateItem(editingId, {
        category: formCategory,
        title: formTitle,
        content: formContent,
      });
      pushToast({ title: 'Updated library item', variant: 'success' });
    } else {
      await addItem({
        category: formCategory,
        title: formTitle,
        content: formContent,
      });
      pushToast({ title: 'Saved to Content Library', variant: 'success' });
    }
    setModalOpen(false);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--text-primary)]">Content Library</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Store reusable hooks, headlines, CTAs, storylines, quotes, scripts, and visual notes.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" />
          Add Content Item
        </Button>
      </div>

      <div className="space-y-3 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-muted)]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search saved hooks, headlines, scripts..."
            className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(['All', ...LIBRARY_CATEGORIES] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-full px-3 py-1 text-xs font-medium cursor-pointer ${
                category === cat
                  ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                  : 'bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {filtered.map((item) => (
          <article
            key={item.id}
            className="flex flex-col justify-between rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 space-y-3"
          >
            <div>
              <Badge tone="accent">{item.category}</Badge>
              <h2 className="mt-2 text-sm font-semibold text-[var(--text-primary)]">{item.title}</h2>
              <p className="mt-1.5 whitespace-pre-wrap text-xs text-[var(--text-secondary)]">{item.content}</p>
            </div>
            <div className="flex items-center justify-between border-t border-[var(--border-color)] pt-3">
              <Button
                size="xs"
                variant="outline"
                onClick={() => {
                  void navigator.clipboard?.writeText(item.content);
                  pushToast({ title: 'Copied to clipboard', variant: 'info' });
                }}
              >
                <Copy className="h-3.5 w-3.5" />
                Copy
              </Button>
              <div className="flex items-center gap-1">
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => {
                    setEditingId(item.id);
                    setFormCategory(item.category);
                    setFormTitle(item.title);
                    setFormContent(item.content);
                    setModalOpen(true);
                  }}
                >
                  Edit
                </Button>
                <button
                  type="button"
                  aria-label={`Delete ${item.title}`}
                  onClick={() => void deleteItem(item.id)}
                  className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--danger-color)] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>

      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Content Item' : 'Add to Content Library'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => void handleSave()}>Save Item</Button>
          </>
        }
      >
        <div className="space-y-3">
          <label className="block text-xs font-medium text-[var(--text-secondary)]">
            Category
            <select
              value={formCategory}
              onChange={(e) => setFormCategory(e.target.value as ContentLibraryCategory)}
              className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-sm"
            >
              {LIBRARY_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-medium text-[var(--text-secondary)]">
            Title
            <input
              type="text"
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-sm"
            />
          </label>
          <label className="block text-xs font-medium text-[var(--text-secondary)]">
            Content
            <textarea
              rows={5}
              value={formContent}
              onChange={(e) => setFormContent(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-sm"
            />
          </label>
        </div>
      </ModalDialog>
    </div>
  );
}
