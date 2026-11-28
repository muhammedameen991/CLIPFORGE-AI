import React, { useState } from 'react';
import {
  LayoutDashboard,
  FolderPlus,
  Upload,
  Video,
  Sparkles,
  Film,
  Sliders,
  Subtitles,
  Download,
  History,
  Settings,
  ShieldCheck,
  Menu,
  X,
  ArrowLeft,
} from 'lucide-react';
import type { PageId } from '../types';
import { useStudio } from '../context/StudioContext';

interface NavGroup {
  label: string;
  items: Array<{
    id: PageId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Workspace',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'new-project', label: 'New Project', icon: FolderPlus },
      { id: 'upload', label: 'Video Upload', icon: Upload },
      { id: 'recorder', label: 'Recording Studio', icon: Video },
    ],
  },
  {
    label: 'Pipeline',
    items: [
      { id: 'analysis', label: 'AI Analysis', icon: Sparkles },
      { id: 'clips', label: 'Generated Clips', icon: Film },
      { id: 'editor', label: 'Clip Editor', icon: Sliders },
      { id: 'subtitles', label: 'Subtitle Editor', icon: Subtitles },
      { id: 'export', label: 'Export Center', icon: Download },
    ],
  },
  {
    label: 'System',
    items: [
      { id: 'history', label: 'Project History', icon: History },
      { id: 'settings', label: 'Settings', icon: Settings },
      { id: 'privacy', label: 'About & Privacy', icon: ShieldCheck },
    ],
  },
];

interface StudioLayoutProps {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

export function StudioLayout({ title, subtitle, actions, children }: StudioLayoutProps) {
  const { currentPage, navigate, activeProject, settings } = useStudio();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (page: PageId) => {
    navigate(page);
    setMobileOpen(false);
  };

  const SidebarContent = (
    <div className="flex flex-col h-full bg-[#10141D] dark:bg-[#10141D] bg-slate-50 border-r border-black/10 dark:border-white/[0.08]">
      <div className="h-14 px-5 flex items-center justify-between border-b border-black/10 dark:border-white/[0.08] shrink-0">
        <button
          type="button"
          onClick={() => handleNav('landing')}
          className="font-display font-bold text-base tracking-tight text-[#111625] dark:text-[#F5F7FF] whitespace-nowrap hover:opacity-80 transition-opacity"
        >
          FreeClipMaker
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation drawer"
          className="lg:hidden p-1.5 rounded-lg text-[#929BAD] hover:text-[#F5F7FF]"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {activeProject && (
        <div className="px-5 py-3.5 border-b border-black/10 dark:border-white/[0.08] shrink-0">
          <p className="text-[11px] font-medium text-[#525D73] dark:text-[#929BAD]">
            Active Project
          </p>
          <p className="text-sm font-semibold text-[#111625] dark:text-[#F5F7FF] truncate mt-0.5">
            {activeProject.title}
          </p>
          <p className="text-xs text-[#525D73] dark:text-[#929BAD] mt-0.5 truncate">
            {activeProject.videoMeta
              ? `${activeProject.clips.length} clips · ${Math.round(activeProject.videoMeta.duration)}s`
              : 'No video attached'}
          </p>
        </div>
      )}

      <nav aria-label="Studio navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <p className="px-3 mb-1.5 text-[11px] font-semibold tracking-wider text-[#525D73] dark:text-[#929BAD]/80">
              {group.label}
            </p>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = currentPage === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => handleNav(item.id)}
                      aria-current={active ? 'page' : undefined}
                      className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#7965FF]/15 text-[#6852F5] dark:text-[#F5F7FF]'
                          : 'text-[#525D73] dark:text-[#929BAD] hover:text-[#111625] dark:hover:text-[#F5F7FF] hover:bg-black/5 dark:hover:bg-white/[0.04]'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          active ? 'text-[#7965FF]' : 'text-[#929BAD]'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="p-4 border-t border-black/10 dark:border-white/[0.08] space-y-2 shrink-0">
        {settings.lowMemoryMode && (
          <p className="text-xs text-[#24D6A5] font-medium px-1">
            Low-Memory Mode Enabled
          </p>
        )}
        <button
          type="button"
          onClick={() => handleNav('landing')}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[#525D73] dark:text-[#929BAD] hover:text-[#111625] dark:hover:text-[#F5F7FF] hover:bg-black/5 dark:hover:bg-white/[0.04] transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Back to Home</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F6F8FC] dark:bg-[#090B10] text-[#111625] dark:text-[#F5F7FF]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[248px] shrink-0 sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-[264px] max-w-[85vw] h-full">
            {SidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 px-4 sm:px-6 border-b border-black/10 dark:border-white/[0.08] bg-[#FFFFFF]/85 dark:bg-[#090B10]/90 backdrop-blur-md sticky top-0 z-30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-[#525D73] dark:text-[#929BAD] hover:bg-black/5 dark:hover:bg-white/[0.06]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display font-bold text-base sm:text-lg tracking-tight truncate">
                {title}
              </h1>
              {subtitle && (
                <p className="hidden sm:block text-xs text-[#525D73] dark:text-[#929BAD] truncate">
                  {subtitle}
                </p>
              )}
            </div>
          </div>
          {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
