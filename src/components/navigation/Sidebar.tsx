import { NavLink, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Briefcase,
  Cloud,
  CloudOff,
  FileUp,
  FolderKanban,
  Home,
  Layers,
  LayoutGrid,
  Plus,
  Settings,
  Sparkles,
} from 'lucide-react';
import { BrandLogo } from '@/components/common/BrandLogo';
import { Button } from '@/components/common/Button';
import { cn } from '@/utils/cn';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { isSupabaseConfigured } from '@/services/supabase/client';

const PRIMARY_NAV = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/projects', label: 'Projects', icon: FolderKanban },
  { to: '/templates', label: 'Templates', icon: LayoutGrid },
  { to: '/library', label: 'Content Library', icon: BookOpen },
  { to: '/brands', label: 'Brand Workspace', icon: Briefcase },
];

const PRODUCTION_NAV = [
  { to: '/ai', label: 'AI Studio', icon: Sparkles },
  { to: '/import', label: 'Universal Import', icon: FileUp },
  { to: '/batch', label: 'Batch Generator', icon: Layers },
];

export function Sidebar({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}) {
  const navigate = useNavigate();
  const displayName = useSettingsStore((s) => s.settings.displayName);
  const cloudConfigured = isSupabaseConfigured();

  const renderLinks = (items: typeof PRIMARY_NAV) =>
    items.map((item) => {
      const Icon = item.icon;
      return (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          onClick={onCloseMobile}
          title={collapsed ? item.label : undefined}
          className={({ isActive }) =>
            cn(
              'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors cs-focus',
              isActive
                ? 'bg-[var(--accent-soft)] text-[var(--accent-color)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]',
              collapsed && 'justify-center px-2'
            )
          }
        >
          <Icon className="h-4 w-4 shrink-0" />
          {!collapsed ? <span className="truncate">{item.label}</span> : null}
        </NavLink>
      );
    });

  return (
    <>
      {mobileOpen ? (
        <div
          className="fixed inset-0 z-30 bg-black/30 lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      ) : null}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex flex-col border-r border-[var(--border-color)] bg-[var(--sidebar-background)] transition-all duration-200 lg:static lg:translate-x-0',
          collapsed ? 'w-[72px]' : 'w-64',
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="flex h-14 items-center justify-between border-b border-[var(--border-color)] px-3.5">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-2.5 text-left cs-focus rounded-lg cursor-pointer min-w-0"
          >
            <BrandLogo className="h-8 w-8 shrink-0" />
            {!collapsed ? (
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                  Cozel
                </p>
                <p className="truncate text-[11px] text-[var(--text-muted)]">
                  Content System Management
                </p>
              </div>
            ) : null}
          </button>
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden rounded-lg p-1.5 text-xs text-[var(--text-muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)] lg:inline-flex cursor-pointer"
          >
            {collapsed ? '»' : '«'}
          </button>
        </div>

        <div className="p-3">
          <Button
            size="md"
            className={cn('w-full', collapsed && 'px-0')}
            onClick={() => {
              onCloseMobile();
              navigate('/create');
            }}
          >
            <Plus className="h-4 w-4 shrink-0" />
            {!collapsed ? <span>New Carousel</span> : null}
          </Button>
        </div>

        <nav aria-label="Main navigation" className="cs-scroller flex-1 space-y-5 overflow-y-auto px-3 pb-4">
          <div className="space-y-1">{renderLinks(PRIMARY_NAV)}</div>

          <div>
            {!collapsed ? (
              <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Creation Tools
              </p>
            ) : null}
            <div className="space-y-1">{renderLinks(PRODUCTION_NAV)}</div>
          </div>
        </nav>

        <div className="border-t border-[var(--border-color)] p-3 space-y-2">
          <NavLink
            to="/settings"
            onClick={onCloseMobile}
            title={collapsed ? 'Settings' : undefined}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors cs-focus',
                isActive
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-color)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]',
                collapsed && 'justify-center px-2'
              )
            }
          >
            <Settings className="h-4 w-4 shrink-0" />
            {!collapsed ? <span>Settings</span> : null}
          </NavLink>

          {!collapsed ? (
            <div className="flex items-center justify-between rounded-xl bg-[var(--surface-primary)] px-3 py-2 border border-[var(--border-color)] text-xs">
              <div className="min-w-0">
                <p className="truncate font-medium text-[var(--text-primary)]">
                  {displayName || 'Creator'}
                </p>
                <p className="truncate text-[11px] text-[var(--text-muted)]">
                  {cloudConfigured ? 'Local + Cloud Sync' : 'Local-First Mode'}
                </p>
              </div>
              {cloudConfigured ? (
                <Cloud className="h-4 w-4 shrink-0 text-[var(--accent-color)]" />
              ) : (
                <CloudOff className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
              )}
            </div>
          ) : null}
        </div>
      </aside>
    </>
  );
}
