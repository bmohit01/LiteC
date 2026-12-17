import React, { useMemo, useState } from 'react';
import { Search as SearchIcon } from 'lucide-react';
import { WorkspaceFile } from '../types/voltc';
import { FileIcon } from './FileIcon';

interface SidebarSearchProps {
  files: WorkspaceFile[];
  onSelectFile: (path: string) => void;
}

export const SidebarSearch: React.FC<SidebarSearchProps> = ({ files, onSelectFile }) => {
  const [query, setQuery] = useState('');

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const matches: { path: string; line: number; text: string }[] = [];
    for (const f of files) {
      const lines = f.content.split(/\r?\n/);
      lines.forEach((lineText, idx) => {
        if (lineText.toLowerCase().includes(q)) {
          matches.push({ path: f.path, line: idx + 1, text: lineText.trim() });
        }
      });
    }
    return matches.slice(0, 100);
  }, [files, query]);

  return (
    <aside className="h-full flex flex-col bg-zinc-50 dark:bg-zinc-900/80 border-r border-zinc-200 dark:border-zinc-800 select-none">
      <div className="h-9 px-3 flex items-center border-b border-zinc-200 dark:border-zinc-800">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          Search
        </span>
      </div>
      <div className="p-2 border-b border-zinc-200 dark:border-zinc-800">
        <div className="relative">
          <SearchIcon className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search in workspace..."
            className="w-full h-7 pl-8 pr-2 text-xs rounded bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 focus:outline-none focus:border-amber-500"
          />
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
        {query.trim() && results.length === 0 && (
          <p className="text-xs text-zinc-500 px-2 py-3">No matches found.</p>
        )}
        {results.map((r, i) => (
          <button
            key={`${r.path}:${r.line}:${i}`}
            onClick={() => onSelectFile(r.path)}
            className="w-full text-left px-2 py-1.5 rounded hover:bg-zinc-200/60 dark:hover:bg-zinc-800/70 gpu-transition"
          >
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-sky-600 dark:text-sky-400 truncate">
              <FileIcon name={r.path} />
              <span className="truncate">{r.path}</span>
              <span className="text-zinc-400 ml-auto shrink-0">:{r.line}</span>
            </div>
            <div className="text-[11px] font-mono text-zinc-600 dark:text-zinc-400 truncate mt-0.5">
              {r.text}
            </div>
          </button>
        ))}
      </div>
    </aside>
  );
};
