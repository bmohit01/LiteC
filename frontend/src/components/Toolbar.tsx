import React, { useRef } from 'react';
import {
  Play,
  Square,
  FolderOpen,
  Sun,
  Moon,
  Layers,
  Download,
  Upload,
  Zap,
  PanelLeft,
  StepForward,
} from 'lucide-react';
import { CompilerMode, FSMode, OptLevel } from '../types/voltc';

interface ToolbarProps {
  projectName: string;
  compiler: CompilerMode;
  onCompilerChange: (c: CompilerMode) => void;
  optimization: OptLevel;
  onOptimizationChange: (o: OptLevel) => void;
  running: boolean;
  onRun: () => void;
  onStepRun: () => void;
  onStop: () => void;
  onOpenFolder: () => void;
  onExportZip: () => void;
  onImportZip: (file: File) => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onOpenComponents: () => void;
  onToggleSidebar: () => void;
  onOpenQuickOpen?: () => void;
  fsMode: FSMode;
}

export const Toolbar: React.FC<ToolbarProps> = ({
  projectName,
  compiler,
  onCompilerChange,
  optimization,
  onOptimizationChange,
  running,
  onRun,
  onStepRun,
  onStop,
  onOpenFolder,
  onExportZip,
  onImportZip,
  theme,
  onToggleTheme,
  onOpenComponents,
  onToggleSidebar,
  onOpenQuickOpen,
  fsMode,
}) => {
  const zipInputRef = useRef<HTMLInputElement>(null);
  const isTCC = compiler === 'tcc';

  return (
    <header className="h-12 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 flex items-center justify-between gap-2 select-none shrink-0">
      {/* Left: Brand, Sidebar Toggle & Project */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          onClick={onToggleSidebar}
          title="Toggle Explorer"
          className="p-1.5 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300 gpu-transition"
        >
          <PanelLeft className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-1.5 font-semibold tracking-tight text-sm">
          <span className="w-6 h-6 rounded-md bg-amber-500 text-zinc-950 flex items-center justify-center">
            <Zap className="w-3.5 h-3.5 fill-current" />
          </span>
          <span className="hidden sm:inline">LiteC <span className="text-[10px] font-mono text-amber-500 ml-0.5">v2</span></span>
        </div>

        <span className="text-zinc-300 dark:text-zinc-700 hidden sm:inline">/</span>
        <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300 truncate max-w-[140px]">
          {projectName}
        </span>
        <span className="hidden md:inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400">
          {fsMode === 'local-fs' ? 'Local Disk' : 'IndexedDB VFS'}
        </span>

        {onOpenQuickOpen && (
          <button
            onClick={onOpenQuickOpen}
            title="Quick Open File (Ctrl+P)"
            className="hidden lg:flex items-center gap-2 h-7 px-2.5 rounded-md bg-zinc-100 dark:bg-zinc-800/80 hover:bg-zinc-200 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-700/80 text-[11px] text-zinc-500 dark:text-zinc-400 gpu-transition"
          >
            <span>Quick Open...</span>
            <kbd className="text-[10px] font-mono opacity-75">Ctrl+P</kbd>
          </button>
        )}
      </div>

      {/* Center: Compiler, Opt, Timeout, Run/Stop */}
      <div className="flex items-center gap-2 flex-wrap">
        <select
          aria-label="Compiler"
          value={compiler}
          onChange={(e) => onCompilerChange(e.target.value as CompilerMode)}
          className="h-8 px-2 rounded-md text-xs font-medium bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-amber-500"
        >
          <option value="tcc">TCC Fast (&lt;100ms)</option>
          <option value="gcc-c17">GCC C17</option>
          <option value="gcc-c11">GCC C11</option>
          <option value="gcc-c99">GCC C99</option>
          <option value="gcc-c23">GCC C23</option>
        </select>

        {!isTCC && (
          <select
            aria-label="Optimization"
            value={optimization}
            onChange={(e) => onOptimizationChange(e.target.value as OptLevel)}
            className="h-8 px-2 rounded-md text-xs font-medium bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-amber-500 hidden sm:block"
          >
            <option value="-O0">-O0</option>
            <option value="-O1">-O1</option>
            <option value="-O2">-O2</option>
            <option value="-O3">-O3</option>
          </select>
        )}

        {!running ? (
          <>
            <button
              onClick={onRun}
              title="Compile & Run (Ctrl+Enter)"
              className="h-8 px-3 rounded-md bg-amber-500 hover:bg-amber-400 active:scale-[0.98] text-zinc-950 font-semibold text-xs flex items-center gap-1.5 gpu-transition shadow-sm"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Run</span>
              <kbd className="hidden md:inline text-[10px] opacity-75 font-mono ml-0.5">Ctrl+↵</kbd>
            </button>
            <button
              onClick={onStepRun}
              title="Step-by-Step Execution & Explanation"
              className="h-8 px-2.5 rounded-md bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-600 dark:text-sky-300 font-semibold text-xs flex items-center gap-1.5 gpu-transition"
            >
              <StepForward className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Step &amp; Explain</span>
            </button>
          </>
        ) : (
          <button
            onClick={onStop}
            title="Stop Execution"
            className="h-8 px-3 rounded-md bg-rose-600 hover:bg-rose-500 active:scale-[0.98] text-white font-semibold text-xs flex items-center gap-1.5 gpu-transition"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            <span>Stop</span>
          </button>
        )}
      </div>

      {/* Right: Folder, ZIP, Components & Theme */}
      <div className="flex items-center gap-1">
        <button
          onClick={onOpenFolder}
          title="Open Local Folder"
          className="h-8 px-2.5 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium flex items-center gap-1.5 text-zinc-700 dark:text-zinc-200 gpu-transition"
        >
          <FolderOpen className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Open Folder</span>
        </button>

        <input
          ref={zipInputRef}
          type="file"
          accept=".zip"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onImportZip(file);
            e.target.value = '';
          }}
        />
        <button
          onClick={() => zipInputRef.current?.click()}
          title="Import ZIP"
          className="p-1.5 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300 gpu-transition hidden sm:inline-flex"
        >
          <Upload className="w-4 h-4" />
        </button>
        <button
          onClick={onExportZip}
          title="Export ZIP"
          className="p-1.5 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300 gpu-transition hidden sm:inline-flex"
        >
          <Download className="w-4 h-4" />
        </button>

        <button
          onClick={onOpenComponents}
          title="Components & Pre-installed Libraries"
          className="h-8 px-2.5 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium flex items-center gap-1.5 text-zinc-700 dark:text-zinc-200 gpu-transition"
        >
          <Layers className="w-3.5 h-3.5 text-amber-500" />
          <span className="hidden xl:inline">Components &amp; Libraries</span>
        </button>

        <button
          onClick={onToggleTheme}
          title="Toggle Light / Dark Theme"
          className="p-1.5 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300 gpu-transition"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>
    </header>
  );
};
