import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { BookOpen, Check, Cloud, FileUp, Save, Search, ShieldCheck, Trash2 } from 'lucide-react';
import { Button } from '@/components/common/Button';
import {
  hydrateAgentSkillsFromCloud,
  loadAgentSkillsState,
  parseSkillMarkdown,
  syncAgentSkillsToCloud,
  type AgentSkillsState,
} from '@/services/ai/agentSkills';
import {
  ALL_CURATED_ROLE_SKILLS,
  CURATED_ROLE_SKILLS_MAP,
} from '@/services/ai/roleSkillLibrary';
import { isSupabaseConfigured } from '@/services/supabase/client';
import { useToastStore } from '@/stores/useToastStore';

/**
 * Manages AI Skills (Anti-Slop, Editorial Designer, Content Strategist, custom SKILL.md uploads)
 * and custom writing style instructions inside Settings, with explicit Save & Cloud Sync.
 */
export function AgentSkillsManager() {
  const pushToast = useToastStore((s) => s.pushToast);
  const skillFileInputRef = useRef<HTMLInputElement | null>(null);
  const [skillsState, setSkillsState] = useState<AgentSkillsState>(() => loadAgentSkillsState());
  const [draftWritingStyle, setDraftWritingStyle] = useState<string>(() => loadAgentSkillsState().customWritingStyle);
  const [saving, setSaving] = useState(false);
  const [cloudSynced, setCloudSynced] = useState(false);
  const [libraryRole, setLibraryRole] = useState<
    'social-media-specialist' | 'content-strategist' | 'editorial-copywriter'
  >('social-media-specialist');
  const [libraryQuery, setLibraryQuery] = useState('');

  const filteredRoleSkills = useMemo(() => {
    const list = CURATED_ROLE_SKILLS_MAP[libraryRole];
    const q = libraryQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.directive.toLowerCase().includes(q)
    );
  }, [libraryRole, libraryQuery]);

  useEffect(() => {
    const sync = () => {
      const latest = loadAgentSkillsState();
      setSkillsState(latest);
      setDraftWritingStyle(latest.customWritingStyle);
    };
    window.addEventListener('carousel:ai-skills-updated', sync);
    void hydrateAgentSkillsFromCloud().then((hydrated) => {
      setSkillsState(hydrated);
      setDraftWritingStyle(hydrated.customWritingStyle);
    });
    return () => window.removeEventListener('carousel:ai-skills-updated', sync);
  }, []);

  const updateSkills = (updater: (prev: AgentSkillsState) => AgentSkillsState) => {
    setSkillsState((prev) => {
      const next = updater({ ...prev, customWritingStyle: draftWritingStyle });
      void syncAgentSkillsToCloud(next).then((res) => setCloudSynced(res.cloudSynced));
      return next;
    });
  };

  const handleSaveWritingRules = async () => {
    setSaving(true);
    try {
      const nextState: AgentSkillsState = {
        ...skillsState,
        customWritingStyle: draftWritingStyle,
      };
      setSkillsState(nextState);
      const res = await syncAgentSkillsToCloud(nextState);
      setCloudSynced(res.cloudSynced);
      pushToast({
        title: res.cloudSynced ? 'Aturan tersimpan ke Cloud' : 'Aturan tersimpan',
        description: res.message,
        variant: 'success',
      });
    } finally {
      setSaving(false);
    }
  };

  const isDirty = draftWritingStyle !== skillsState.customWritingStyle;

  const handleUploadSkillFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const content = await file.text();
    const skill = parseSkillMarkdown(content, file.name);
    updateSkills((prev) => ({
      ...prev,
      skills: [...prev.skills, skill],
    }));
    pushToast({
      title: `Skill "${skill.name}" ditambahkan`,
      description: 'Cozel Assistant langsung menerapkan skill ini.',
      variant: 'success',
    });
  };

  const enabledCount = skillsState.skills.filter((s) => s.enabled).length;

  return (
    <div className="space-y-3 border-t border-[var(--border-color)] pt-3">
      <input
        ref={skillFileInputRef}
        type="file"
        accept=".md,.txt,text/markdown,text/plain"
        className="sr-only"
        onChange={handleUploadSkillFile}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-start gap-2">
          <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-[var(--editorial-highlight)]" />
          <div>
            <h4 className="text-xs font-semibold text-[var(--text-primary)]">
              AI Skills &amp; Gaya Kepenulisan ({enabledCount} aktif)
            </h4>
            <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
              Aktifkan skill bawaan (Anti-Slop, Editorial Designer, Content Strategist) atau unggah file SKILL.md kustom.
            </p>
          </div>
        </div>

        <Button
          size="xs"
          variant="outline"
          onClick={() => skillFileInputRef.current?.click()}
        >
          <FileUp className="h-3 w-3" />
          <span>Upload SKILL.md</span>
        </Button>
      </div>

      <div className="cs-scroller max-h-56 space-y-1.5 overflow-y-auto pr-0.5">
        {skillsState.skills.map((skill) => (
          <div
            key={skill.id}
            className="flex items-start justify-between gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-2.5 text-xs"
          >
            <label className="flex flex-1 cursor-pointer items-start gap-2">
              <input
                type="checkbox"
                checked={skill.enabled}
                onChange={(e) =>
                  updateSkills((prev) => ({
                    ...prev,
                    skills: prev.skills.map((s) =>
                      s.id === skill.id ? { ...s, enabled: e.target.checked } : s
                    ),
                  }))
                }
                className="mt-0.5 h-3.5 w-3.5 rounded accent-[var(--accent-color)]"
              />
              <span className="min-w-0">
                <span className="block font-semibold text-[var(--text-primary)]">
                  {skill.name}
                </span>
                <span className="block text-[11px] leading-snug text-[var(--text-muted)]">
                  {skill.description}
                </span>
              </span>
            </label>
            {!skill.builtIn ? (
              <button
                type="button"
                aria-label={`Hapus skill ${skill.name}`}
                onClick={() =>
                  updateSkills((prev) => ({
                    ...prev,
                    skills: prev.skills.filter((s) => s.id !== skill.id),
                  }))
                }
                className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--danger-color)] cs-focus cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
        ))}
      </div>

      {/* Curated GitHub Role Skill Libraries (32 per core role + Smart Auto-Router) */}
      <div className="space-y-2 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/45 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              <span>Library Skill Spesialis per Role ({ALL_CURATED_ROLE_SKILLS.length} Skill)</span>
            </p>
            <p className="text-[11px] text-[var(--text-muted)]">
              Terkurasi &amp; diaudit keamanannya dari ekosistem GitHub SKILL.md. Smart Auto-Router otomatis memilih 5 skill paling tajam tiap pesan.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-1 text-[11px]">
          {(
            [
              ['social-media-specialist', 'Socmed Specialist (32)'],
              ['content-strategist', 'Content Strategist (32)'],
              ['editorial-copywriter', 'Editorial Copywriter (32)'],
            ] as const
          ).map(([rk, label]) => (
            <button
              key={rk}
              type="button"
              onClick={() => setLibraryRole(rk)}
              className={`flex-1 rounded-lg px-2 py-1 font-semibold transition-colors cursor-pointer ${
                libraryRole === rk
                  ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            value={libraryQuery}
            onChange={(e) => setLibraryQuery(e.target.value)}
            placeholder="Cari skill (mis. hook, funnel, anti-slop, audit, CTA)..."
            className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] py-1.5 pl-8 pr-2.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
          />
        </div>

        <div className="cs-scroller max-h-56 space-y-1.5 overflow-y-auto pr-0.5">
          {filteredRoleSkills.map((s) => (
            <div
              key={s.id}
              className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] px-2.5 py-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11.5px] font-semibold text-[var(--text-primary)]">
                  {s.name}
                </span>
                <span className="shrink-0 rounded-full bg-[var(--surface-secondary)] px-2 py-0.5 text-[9.5px] font-medium text-[var(--text-muted)]">
                  {s.category}
                </span>
              </div>
              <p className="mt-0.5 text-[10.5px] leading-snug text-[var(--text-secondary)]">
                {s.directive}
              </p>
              <p className="mt-1 text-[9.5px] text-[var(--text-muted)]">
                Sumber teraudit: <span className="font-mono">{s.source}</span>
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-2 text-xs">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="custom-writing-rules-input" className="font-medium text-[var(--text-secondary)]">
            Aturan Kepenulisan Khusus / Credit Penulis
          </label>
          <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
            {isDirty ? (
              <span className="text-amber-600 dark:text-amber-400">Belum disimpan</span>
            ) : cloudSynced || isSupabaseConfigured() ? (
              <>
                <Cloud className="h-3 w-3 text-[var(--editorial-highlight)]" />
                <span>Sinkron Cloud</span>
              </>
            ) : (
              <>
                <Check className="h-3 w-3 text-emerald-600" />
                <span>Tersimpan</span>
              </>
            )}
          </span>
        </div>

        <textarea
          id="custom-writing-rules-input"
          rows={3}
          value={draftWritingStyle}
          onChange={(e) => setDraftWritingStyle(e.target.value)}
          placeholder="Mis. Pakai bahasa santai aku-kamu, hindari kata klise AI, cantumkan @dinur di slide akhir..."
          className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-2.5 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
        />

        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-[var(--text-muted)]">
            Berlaku otomatis saat generate konten AI &amp; tersimpan per akun.
          </span>
          <Button
            size="xs"
            variant={isDirty ? 'primary' : 'outline'}
            disabled={saving}
            onClick={() => void handleSaveWritingRules()}
          >
            <Save className="h-3 w-3" />
            <span>{saving ? 'Menyimpan...' : 'Simpan Aturan'}</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
