import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  ArrowRight,
  BookOpen,
  Briefcase,
  Check,
  CheckCircle2,
  Cloud,
  FileUp,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/common/Button';
import { SlidingPillTrack } from '@/components/common/SlidingPillTrack';
import {
  BUILTIN_AGENT_ROLES,
  hydrateAgentSkillsFromCloud,
  loadAgentSkillsState,
  parseSkillMarkdown,
  syncAgentSkillsToCloud,
  type AgentSkillsState,
} from '@/services/ai/agentSkills';
import {
  ALL_CURATED_ROLE_SKILLS,
  CURATED_ROLE_SKILLS_MAP,
  type CuratedSkillRoleId,
} from '@/services/ai/roleSkillLibrary';
import { isSupabaseConfigured } from '@/services/supabase/client';
import { useToastStore } from '@/stores/useToastStore';

/**
 * Manages AI Skills (active built-in/custom SKILL.md, custom writing style,
 * and the 96-skill Role Library) inside dedicated non-overlapping sub-tabs.
 */
export function AgentSkillsManager() {
  const pushToast = useToastStore((s) => s.pushToast);
  const skillFileInputRef = useRef<HTMLInputElement | null>(null);
  const [skillsState, setSkillsState] = useState<AgentSkillsState>(() => loadAgentSkillsState());
  const [draftWritingStyle, setDraftWritingStyle] = useState<string>(
    () => loadAgentSkillsState().customWritingStyle
  );
  const [saving, setSaving] = useState(false);
  const [cloudSynced, setCloudSynced] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<'active-skills' | 'role-guide' | 'role-library'>('active-skills');
  const [libraryRole, setLibraryRole] = useState<CuratedSkillRoleId>('social-media-specialist');
  const [libraryQuery, setLibraryQuery] = useState('');
  const [roleGuideQuery, setRoleGuideQuery] = useState('');

  const filteredRolesGuide = useMemo(() => {
    const q = roleGuideQuery.trim().toLowerCase();
    if (!q) return BUILTIN_AGENT_ROLES;
    return BUILTIN_AGENT_ROLES.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.tagline.toLowerCase().includes(q) ||
        r.roleSummary.toLowerCase().includes(q) ||
        r.scopeTasks.some((t) => t.toLowerCase().includes(q)) ||
        r.cozelUseCases.some((u) => u.toLowerCase().includes(q))
    );
  }, [roleGuideQuery]);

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
    <div className="space-y-4">
      <input
        ref={skillFileInputRef}
        type="file"
        accept=".md,.txt,text/markdown,text/plain"
        className="sr-only"
        onChange={handleUploadSkillFile}
      />

      {/* Clean Sub-Tab Switcher so Active Skills and 96 Role Library never stack/overlap */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SlidingPillTrack
          activeKey={activeSubTab}
          className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-1 text-xs"
          pillClassName="rounded-lg bg-[var(--surface-primary)] shadow-2xs"
        >
          <button
            type="button"
            data-pill-active={activeSubTab === 'active-skills' ? 'true' : undefined}
            onClick={() => setActiveSubTab('active-skills')}
            className={`relative z-10 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition-colors cursor-pointer ${
              activeSubTab === 'active-skills'
                ? 'text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span>Skill Aktif &amp; Gaya ({enabledCount})</span>
          </button>
          <button
            type="button"
            data-pill-active={activeSubTab === 'role-guide' ? 'true' : undefined}
            onClick={() => setActiveSubTab('role-guide')}
            className={`relative z-10 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition-colors cursor-pointer ${
              activeSubTab === 'role-guide'
                ? 'text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Briefcase className="h-3.5 w-3.5 text-[var(--editorial-highlight)]" />
            <span>Detail &amp; Scope Role ({BUILTIN_AGENT_ROLES.length})</span>
          </button>
          <button
            type="button"
            data-pill-active={activeSubTab === 'role-library' ? 'true' : undefined}
            onClick={() => setActiveSubTab('role-library')}
            className={`relative z-10 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition-colors cursor-pointer ${
              activeSubTab === 'role-library'
                ? 'text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            <span>Library Skill Role ({ALL_CURATED_ROLE_SKILLS.length})</span>
          </button>
        </SlidingPillTrack>

        {activeSubTab === 'active-skills' ? (
          <Button
            size="xs"
            variant="outline"
            onClick={() => skillFileInputRef.current?.click()}
          >
            <FileUp className="h-3 w-3" />
            <span>Upload SKILL.md</span>
          </Button>
        ) : null}
      </div>

      {activeSubTab === 'active-skills' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {skillsState.skills.map((skill) => (
              <div
                key={skill.id}
                className="flex items-start justify-between gap-2 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/55 p-3 text-xs"
              >
                <label className="flex flex-1 cursor-pointer items-start gap-2.5">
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
                    <span className="mt-0.5 block text-[11px] leading-snug text-[var(--text-muted)]">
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

          <div className="space-y-2 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/35 p-4 text-xs">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="custom-writing-rules-input" className="font-semibold text-[var(--text-primary)]">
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
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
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
      ) : activeSubTab === 'role-guide' ? (
        /* Dedicated Auto-Registered Role Guide: Every role in BUILTIN_AGENT_ROLES appears here automatically */
        <div className="space-y-3">
          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/55 px-3.5 py-2.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
            <strong className="text-[var(--text-primary)]">Panduan Role Otomatis:</strong> Setiap role yang tersedia di Cozel (termasuk role baru yang ditambahkan ke depannya) otomatis terdaftar di sini lengkap dengan karakter spesifik, scope tugas, dan fitur Cozel tempat role tersebut paling tajam dipakai.
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={roleGuideQuery}
              onChange={(e) => setRoleGuideQuery(e.target.value)}
              placeholder="Cari role, scope tugas, atau fitur Cozel (mis. Bio Optimizer, Affiliate, Funnel, Reels)..."
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] py-2 pl-9 pr-3 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
            />
          </div>

          <div className="space-y-3">
            {filteredRolesGuide.map((role) => {
              const curatedKey = role.id as CuratedSkillRoleId;
              const curatedSkills =
                curatedKey in CURATED_ROLE_SKILLS_MAP ? CURATED_ROLE_SKILLS_MAP[curatedKey] : null;

              return (
                <div
                  key={role.id}
                  className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-4 shadow-2xs space-y-3"
                >
                  {/* Card Header */}
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-sm font-bold text-[var(--text-primary)]">{role.name}</h4>
                        {curatedSkills ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                            <ShieldCheck className="h-3 w-3" />
                            <span>{curatedSkills.length} Skill Terkurasi</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
                            <span>Role Preset</span>
                          </span>
                        )}
                        <span className="rounded-full bg-[var(--surface-secondary)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
                          Gaya: {role.localTone}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] font-medium text-[var(--text-muted)]">
                        {role.tagline}
                      </p>
                    </div>

                    {curatedSkills ? (
                      <button
                        type="button"
                        onClick={() => {
                          setLibraryRole(curatedKey);
                          setLibraryQuery('');
                          setActiveSubTab('role-library');
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] cursor-pointer"
                      >
                        <span>Lihat {curatedSkills.length} Skill</span>
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    ) : null}
                  </div>

                  {/* Spesifik Role */}
                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                    {role.roleSummary}
                  </p>

                  {/* 2-Column Detail: Scope Tugas & Digunakan Untuk Apa di Cozel */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/45 p-3">
                      <p className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                        Scope &amp; Detail Tugas
                      </p>
                      <ul className="mt-2 space-y-1.5">
                        {role.scopeTasks.map((task, idx) => (
                          <li
                            key={idx}
                            className="flex items-start gap-1.5 text-[11px] leading-snug text-[var(--text-secondary)]"
                          >
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                            <span>{task}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/45 p-3">
                      <div>
                        <p className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                          Digunakan Untuk Apa di Cozel
                        </p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {role.cozelUseCases.map((uc) => (
                            <span
                              key={uc}
                              className="inline-flex items-center gap-1 rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] px-2.5 py-0.5 text-[10.5px] font-semibold text-[var(--text-primary)]"
                            >
                              <Sparkles className="h-2.5 w-2.5 text-[var(--editorial-highlight)]" />
                              <span>{uc}</span>
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="border-t border-[var(--border-color)]/70 pt-2">
                        <p className="text-[10.5px] leading-snug text-[var(--text-muted)]">
                          <strong className="text-[var(--text-primary)]">Paling pas saat:</strong>{' '}
                          {role.bestFor}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* Dedicated Non-Overlapping View: Curated GitHub Role Skill Libraries */
        <div className="space-y-3">
          <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2.5 text-[11px] text-emerald-900">
            <strong>Smart Auto-Router Aktif:</strong> Dari {ALL_CURATED_ROLE_SKILLS.length} skill terkurasi &amp; teraudit keamanan ini, Cozel otomatis memilih 5 skill paling tajam sesuai role &amp; konteks pesanmu — tanpa bikin prompt berat atau bahasa kaku.
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--surface-secondary)] p-1 text-[11px]">
            {(
              [
                ['social-media-specialist', 'Socmed Specialist (32)'],
                ['content-strategist', 'Content Strategist (32)'],
                ['editorial-copywriter', 'Editorial Copywriter (32)'],
                ['affiliator', 'Affiliator (32)'],
                ['content-creator', 'Content Creator (32)'],
              ] as const
            ).map(([rk, label]) => (
              <button
                key={rk}
                type="button"
                onClick={() => setLibraryRole(rk)}
                className={`rounded-lg px-2.5 py-1.5 font-semibold transition-colors cursor-pointer ${
                  libraryRole === rk
                    ? 'bg-[var(--accent-color)] text-[var(--accent-foreground)] shadow-2xs'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--surface-primary)]/70'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={libraryQuery}
              onChange={(e) => setLibraryQuery(e.target.value)}
              placeholder="Cari skill (mis. hook, funnel, anti-slop, audit, CTA)..."
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--surface-primary)] py-2 pl-9 pr-3 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
            />
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {filteredRoleSkills.map((s) => (
              <div
                key={s.id}
                className="rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/40 px-3 py-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    {s.name}
                  </span>
                  <span className="shrink-0 rounded-full border border-[var(--border-color)] bg-[var(--surface-primary)] px-2 py-0.5 text-[9.5px] font-medium text-[var(--text-muted)]">
                    {s.category}
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-snug text-[var(--text-secondary)]">
                  {s.directive}
                </p>
                <p className="mt-1.5 text-[9.5px] text-[var(--text-muted)]">
                  Teraudit: <span className="font-mono">{s.source}</span>
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
