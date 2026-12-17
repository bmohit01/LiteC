import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { WorkspaceFile } from '../types/voltc';
import { FileIcon } from './FileIcon';

interface QuickOpenModalProps {
  open: boolean;
  files: WorkspaceFile[];
  onClose: () => void;
  onSelectFile: (path: string) => void;
}

export const QuickOpenModal: React.FC<QuickOpenModalProps> = ({
  open,
  files,
  onClose,
  onSelectFile,
}) => {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return files;
    return files.filter((f) => f.path.toLowerCase().includes(q));
  }, [files, query]);

  if (!open) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-start justify-center pt-16 px-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-xl shadow-2xl overflow-hidden gpu-transition"
      >
        <div className="p-2.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center gap-2">
          <Search className="w-4 h-4 text-zinc-400 shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'Enter' && filtered.length > 0) {
                onSelectFile(filtered[0].path);
                setQuery('');
                onClose();
              }
            }}
            placeholder="Quick Open file by name (Enter to open, Esc to close)..."
            className="flex-1 bg-transparent text-xs focus:outline-none"
          />
        </div>
        <div className="max-h-72 overflow-y-auto p-1.5 space-y-0.5">
          {filtered.length === 0 ? (
            <p className="text-xs text-zinc-500 px-3 py-4 text-center">No matching files.</p>
          ) : (
            filtered.map((f) => {
              return (
                <button
                  key={f.path}
                  onClick={() => {
                    onSelectFile(f.path);
                    setQuery('');
                    onClose();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-xs text-left hover:bg-amber-500/15 hover:text-amber-600 dark:hover:text-amber-400 gpu-transition"
                >
                  <FileIcon name={f.path} />
                  <span className="font-mono truncate">{f.path}</span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
