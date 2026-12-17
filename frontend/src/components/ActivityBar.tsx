import React from 'react';
import { Files, Search, AlertCircle, Layers, Sun, Moon } from 'lucide-react';

export type ActivityTab = 'explorer' | 'search' | 'problems';

interface ActivityBarProps {
  activeTab: ActivityTab;
  sidebarOpen: boolean;
  onSelectTab: (tab: ActivityTab) => void;
  problemCount: number;
  onOpenComponents: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

export const ActivityBar: React.FC<ActivityBarProps> = ({
  activeTab,
  sidebarOpen,
  onSelectTab,
  problemCount,
  onOpenComponents,
  theme,
  onToggleTheme,
}) => {
  const itemClass = (tab: ActivityTab) => {
    const active = sidebarOpen && activeTab === tab;
    return `relative w-11 h-11 flex items-center justify-center gpu-transition cursor-pointer ${
      active
        ? 'text-amber-500 before:absolute before:left-0 before:top-2 before:bottom-2 before:w-0.5 before:bg-amber-500 before:rounded-r'
        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
    }`;
  };

  return (
    <nav className="w-11 shrink-0 h-full bg-zinc-100 dark:bg-zinc-950 border-r border-zinc-200 dark:border-zinc-800 flex flex-col justify-between items-center py-1 select-none">
      <div className="flex flex-col items-center">
        <button
          onClick={() => onSelectTab('explorer')}
          title="Explorer (Files)"
          className={itemClass('explorer')}
        >
          <Files className="w-5 h-5" />
        </button>

        <button
          onClick={() => onSelectTab('search')}
          title="Search Across Files"
          className={itemClass('search')}
        >
          <Search className="w-5 h-5" />
        </button>

        <button
          onClick={() => onSelectTab('problems')}
          title="Problems & Compiler Diagnostics"
          className={itemClass('problems')}
        >
          <AlertCircle className="w-5 h-5" />
          {problemCount > 0 && (
            <span className="absolute top-1.5 right-1.5 min-w-[15px] h-[15px] px-1 rounded-full bg-rose-600 text-white text-[9px] font-bold flex items-center justify-center">
              {problemCount}
            </span>
          )}
        </button>

        <button
          onClick={onOpenComponents}
          title="Components & Pre-Installed Libraries"
          className="w-11 h-11 flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-amber-500 gpu-transition"
        >
          <Layers className="w-5 h-5" />
        </button>
      </div>

      <div className="flex flex-col items-center">
        <button
          onClick={onToggleTheme}
          title="Toggle Light / Dark Theme"
          className="w-11 h-11 flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 gpu-transition"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>
    </nav>
  );
};
