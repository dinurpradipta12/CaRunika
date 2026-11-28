import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FileCode2,
  FileSpreadsheet,
  FileText,
  LayoutGrid,
  NotebookPen,
  PlusSquare,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/common/Button';
import { useBrandsStore } from '@/stores/useBrandsStore';
import { useProjectsStore } from '@/stores/useProjectsStore';
import { useSettingsStore } from '@/stores/useSettingsStore';
import type { AspectRatioKey } from '@/types/project';

export default function CreateProjectPage() {
  const navigate = useNavigate();
  const createBlankProject = useProjectsStore((s) => s.createBlankProject);
  const brands = useBrandsStore((s) => s.brands);
  const defaultBrandId = useSettingsStore((s) => s.settings.defaultBrandId);

  const [title, setTitle] = useState('New Editorial Carousel');
  const [platform, setPlatform] = useState('Instagram');
  const [aspectRatio, setAspectRatio] = useState<AspectRatioKey>('4:5');
  const [slideCount, setSlideCount] = useState(5);
  const [brandId, setBrandId] = useState<string>(defaultBrandId || brands[0]?.id || '');

  const handleStartBlank = async () => {
    const brand = brands.find((b) => b.id === brandId) || null;
    const proj = await createBlankProject({
      title,
      platform,
      aspectRatio,
      slideCount,
      brand,
    });
    navigate(`/editor/${proj.id}`);
  };

  const methods = [
    {
      title: 'Start from Template',
      desc: 'Browse 11 categories of editorial, educational, corporate, and pastel templates.',
      icon: LayoutGrid,
      action: () => navigate('/templates'),
      cta: 'Open Templates',
    },
    {
      title: 'Generate with AI',
      desc: 'Build ideas, hooks, storylines, and full scripts via Gemini, OpenAI, Grok, or Prompt Mode.',
      icon: Sparkles,
      action: () => navigate('/ai'),
      cta: 'Open AI Studio',
    },
    {
      title: 'Import CSV',
      desc: 'Upload or paste structured CSV spreadsheets with custom column mapping.',
      icon: FileSpreadsheet,
      action: () => navigate('/import?mode=csv'),
      cta: 'Import CSV',
    },
    {
      title: 'Import TXT',
      desc: 'Import PROJECT / SLIDE structured plain-text scripts or v1 layout scripts.',
      icon: FileText,
      action: () => navigate('/import?mode=txt'),
      cta: 'Import TXT',
    },
    {
      title: 'Import JSON',
      desc: 'Import canonical Carousel Studio JSON output validated automatically by Zod.',
      icon: FileCode2,
      action: () => navigate('/import?mode=json'),
      cta: 'Import JSON',
    },
    {
      title: 'Paste Script',
      desc: 'Paste output directly from ChatGPT, Gemini, Grok, or notes and preview before creating.',
      icon: NotebookPen,
      action: () => navigate('/import?mode=paste'),
      cta: 'Paste Script',
    },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-8 p-6 md:p-8">
      <div>
        <h1 className="text-2xl font-semibold text-[var(--text-primary)]">Create New Carousel</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Choose how you want to start — from a blank canvas, curated template, AI workflow, or script import.
        </p>
      </div>

      {/* Start from Blank Configuration Card */}
      <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-color)]">
            <PlusSquare className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">Start from Blank</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Configure title, platform dimensions, slide count, and optional Brand Kit.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-xs font-medium text-[var(--text-secondary)]">
            Project Title
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-sm text-[var(--text-primary)]"
            />
          </label>

          <label className="block text-xs font-medium text-[var(--text-secondary)]">
            Aspect Ratio
            <select
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value as AspectRatioKey)}
              className="mt-1.5 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-sm text-[var(--text-primary)]"
            >
              <option value="4:5">Instagram Portrait (1080×1350)</option>
              <option value="1:1">Instagram Square (1080×1080)</option>
              <option value="9:16">Story (1080×1920)</option>
            </select>
          </label>

          <label className="block text-xs font-medium text-[var(--text-secondary)]">
            Initial Slides
            <input
              type="number"
              min={1}
              max={20}
              value={slideCount}
              onChange={(e) => setSlideCount(Number(e.target.value) || 5)}
              className="mt-1.5 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-sm text-[var(--text-primary)]"
            />
          </label>

          <label className="block text-xs font-medium text-[var(--text-secondary)]">
            Brand Kit
            <select
              value={brandId}
              onChange={(e) => setBrandId(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-sm text-[var(--text-primary)]"
            >
              <option value="">No Brand</option>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
            <span>Platform:</span>
            {['Instagram', 'LinkedIn', 'TikTok'].map((plat) => (
              <button
                key={plat}
                type="button"
                onClick={() => setPlatform(plat)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  platform === plat
                    ? 'border-[var(--accent-color)] bg-[var(--accent-soft)] text-[var(--accent-color)]'
                    : 'border-[var(--border-color)] bg-[var(--surface-secondary)]'
                }`}
              >
                {plat}
              </button>
            ))}
          </div>
          <Button onClick={() => void handleStartBlank()}>Create & Open Editor</Button>
        </div>
      </section>

      {/* Remaining 6 Creation Methods */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {methods.map((m) => {
          const Icon = m.icon;
          return (
            <div
              key={m.title}
              className="flex flex-col justify-between rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-5"
            >
              <div>
                <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-color)]">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">{m.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">{m.desc}</p>
              </div>
              <Button variant="outline" size="sm" className="mt-4 w-full" onClick={m.action}>
                {m.cta}
              </Button>
            </div>
          );
        })}
      </section>
    </div>
  );
}
