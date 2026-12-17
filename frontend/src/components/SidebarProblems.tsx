import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { CompilerDiagnostic } from '../types/voltc';

interface SidebarProblemsProps {
  diagnostics: CompilerDiagnostic[];
  onSelectFile: (path: string) => void;
}

export const SidebarProblems: React.FC<SidebarProblemsProps> = ({ diagnostics, onSelectFile }) => {
  return (
    <aside className="h-full flex flex-col bg-zinc-50 dark:bg-zinc-900/80 border-r border-zinc-200 dark:border-zinc-800 select-none">
      <div className="h-9 px-3 flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          Problems
        </span>
        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
          {diagnostics.length}
        </span>
      </div>

      <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
        {diagnostics.length === 0 ? (
          <div className="flex flex-col items-center justify-center text-center py-10 px-3 text-zinc-500">
            <CheckCircle2 className="w-6 h-6 text-emerald-500 mb-2 opacity-80" />
            <p className="text-xs font-medium">No problems detected</p>
            <p className="text-[11px] opacity-75 mt-0.5">Run your code to check diagnostics.</p>
          </div>
        ) : (
          diagnostics.map((d, idx) => (
            <button
              key={`${d.file}:${d.line}:${idx}`}
              onClick={() => onSelectFile(d.file)}
              className="w-full text-left px-2 py-1.5 rounded hover:bg-zinc-200/60 dark:hover:bg-zinc-800/70 gpu-transition"
            >
              <div className="flex items-center gap-1.5 text-[11px] font-medium">
                {d.severity === 'error' ? (
                  <AlertCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                )}
                <span className="truncate text-zinc-800 dark:text-zinc-200">{d.file}</span>
                <span className="text-zinc-400 font-mono ml-auto shrink-0">
                  {d.line}:{d.column}
                </span>
              </div>
              <p className="text-[11px] text-zinc-600 dark:text-zinc-400 mt-0.5 line-clamp-2">
                {d.message}
              </p>
            </button>
          ))
        )}
      </div>
    </aside>
  );
};
