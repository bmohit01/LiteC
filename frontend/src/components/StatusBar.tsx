import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Cpu, WifiOff } from 'lucide-react';
import { CompilerDiagnostic, CompilerMode, FSMode } from '../types/voltc';

interface StatusBarProps {
  connected: boolean;
  compiler: CompilerMode;
  fsMode: FSMode;
  activePath: string;
  cursorPos: { line: number; col: number };
  diagnostics: CompilerDiagnostic[];
  rendererMode: string;
  onClickProblems: () => void;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  connected,
  compiler,
  fsMode,
  activePath,
  cursorPos,
  diagnostics,
  rendererMode,
  onClickProblems,
}) => {
  const errors = diagnostics.filter((d) => d.severity === 'error').length;
  const warnings = diagnostics.filter((d) => d.severity === 'warning').length;

  return (
    <footer className="h-6 px-2.5 bg-zinc-100 dark:bg-zinc-900 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between text-[11px] text-zinc-600 dark:text-zinc-400 select-none shrink-0">
      <div className="flex items-center gap-3 min-w-0">
        <span className="inline-flex items-center gap-1.5 font-medium">
          {connected ? (
            <>
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span className="text-zinc-800 dark:text-zinc-200">LiteC v2 Offline Ready</span>
            </>
          ) : (
            <>
              <WifiOff className="w-3 h-3 text-amber-500" />
              <span>Connecting...</span>
            </>
          )}
        </span>

        <button
          onClick={onClickProblems}
          className="inline-flex items-center gap-2 hover:text-zinc-900 dark:hover:text-zinc-100 gpu-transition"
        >
          <span className="inline-flex items-center gap-1">
            {errors > 0 ? (
              <AlertCircle className="w-3 h-3 text-rose-500" />
            ) : (
              <CheckCircle2 className="w-3 h-3 text-emerald-500" />
            )}
            {errors}
          </span>
          <span className="inline-flex items-center gap-1">
            <AlertTriangle className="w-3 h-3 text-amber-500" />
            {warnings}
          </span>
        </button>

        <span className="hidden sm:inline font-mono text-[10px] px-1.5 py-0.2 rounded bg-zinc-200/70 dark:bg-zinc-800">
          {fsMode === 'local-fs' ? 'Local Disk' : 'IndexedDB VFS'}
        </span>
      </div>

      <div className="flex items-center gap-3 font-mono text-[10px]">
        {activePath && (
          <span>
            Ln {cursorPos.line}, Col {cursorPos.col}
          </span>
        )}
        <span className="hidden md:inline">UTF-8</span>
        <span className="hidden sm:inline uppercase">{compiler}</span>
        <span className="hidden lg:inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
          <Cpu className="w-3 h-3" />
          {rendererMode}
        </span>
      </div>
    </footer>
  );
};
