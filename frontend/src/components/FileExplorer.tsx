import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderPlus,
  FilePlus,
  Trash2,
  Edit3,
  MoveRight,
  ChevronsDownUp,
  FolderX,
  X,
} from 'lucide-react';
import { WorkspaceFile } from '../types/voltc';
import { FileIcon } from './FileIcon';

interface FileExplorerProps {
  files: WorkspaceFile[];
  activePath: string;
  onSelectFile: (path: string) => void;
  onCreateFile: (path: string) => void;
  onRenameFile: (oldPath: string, newPath: string) => void;
  onDeleteFile: (path: string) => void;
  onCloseFolder: (folderPath: string) => void;
  onCloseWorkspace: () => void;
}

interface TreeNode {
  name: string;
  path: string;
  isDir: boolean;
  children: TreeNode[];
}

function buildTree(files: WorkspaceFile[]): TreeNode[] {
  const root: TreeNode[] = [];

  for (const f of files) {
    const parts = f.path.split('/').filter(Boolean);
    let level = root;
    let currentPath = '';

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      currentPath = currentPath ? `${currentPath}/${part}` : part;
      const isDir = i < parts.length - 1;
      let existing = level.find((n) => n.name === part && n.isDir === isDir);
      if (!existing) {
        existing = { name: part, path: currentPath, isDir, children: [] };
        level.push(existing);
      }
      level = existing.children;
    }
  }

  const sortNodes = (nodes: TreeNode[]) => {
    nodes.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    nodes.forEach((n) => sortNodes(n.children));
  };
  sortNodes(root);
  return root;
}

export const FileExplorer: React.FC<FileExplorerProps> = ({
  files,
  activePath,
  onSelectFile,
  onCreateFile,
  onRenameFile,
  onDeleteFile,
  onCloseFolder,
  onCloseWorkspace,
}) => {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [creating, setCreating] = useState<'file' | 'folder' | null>(null);
  const [newName, setNewName] = useState('');
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const tree = useMemo(() => buildTree(files), [files]);

  const toggleDir = (dirPath: string) => {
    setExpanded((prev) => ({ ...prev, [dirPath]: !prev[dirPath] }));
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim().replace(/^\/+/, '');
    if (!trimmed) {
      setCreating(null);
      return;
    }
    if (creating === 'folder') {
      // Create a placeholder .txt or main.c inside folder so the folder persists
      onCreateFile(`${trimmed}/README.txt`);
      setExpanded((prev) => ({ ...prev, [trimmed]: true }));
    } else {
      onCreateFile(trimmed);
    }
    setNewName('');
    setCreating(null);
  };

  const handleRenameSubmit = (e: React.FormEvent, oldPath: string) => {
    e.preventDefault();
    const trimmed = renameValue.trim().replace(/^\/+/, '');
    if (trimmed && trimmed !== oldPath) {
      onRenameFile(oldPath, trimmed);
    }
    setRenamingPath(null);
  };

  const renderNode = (node: TreeNode, depth: number) => {
    if (node.isDir) {
      const isOpen = expanded[node.path] ?? false;
      return (
        <div key={node.path}>
          <div
            onClick={() => toggleDir(node.path)}
            style={{ paddingLeft: `${depth * 12 + 8}px` }}
            className="group w-full flex items-center justify-between py-1 pr-1.5 text-xs text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-zinc-800/70 rounded cursor-pointer gpu-transition"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              {isOpen ? (
                <ChevronDown className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
              )}
              <Folder className="w-3.5 h-3.5 shrink-0 text-amber-500" />
              <span className="truncate font-medium">{node.name}</span>
            </div>
            <button
              title={`Close folder '${node.name}' from Explorer`}
              onClick={(e) => {
                e.stopPropagation();
                onCloseFolder(node.path);
              }}
              className="hidden group-hover:inline-flex p-0.5 rounded hover:bg-rose-500/20 hover:text-rose-500 shrink-0"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
          {isOpen && node.children.map((child) => renderNode(child, depth + 1))}
        </div>
      );
    }

    const isActive = node.path === activePath;
    const fileObj = files.find((f) => f.path === node.path);

    if (renamingPath === node.path) {
      return (
        <form
          key={node.path}
          onSubmit={(e) => handleRenameSubmit(e, node.path)}
          style={{ paddingLeft: `${depth * 12 + 12}px` }}
          className="py-0.5 pr-2"
        >
          <input
            autoFocus
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            onBlur={() => setRenamingPath(null)}
            className="w-full px-1.5 py-0.5 text-xs rounded bg-white dark:bg-zinc-950 border border-amber-500 focus:outline-none"
          />
        </form>
      );
    }

    return (
      <div
        key={node.path}
        style={{ paddingLeft: `${depth * 12 + 22}px` }}
        className={`group flex items-center justify-between py-1 pr-1.5 text-xs rounded cursor-pointer gpu-transition ${
          isActive
            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 font-medium'
            : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-zinc-800/70'
        }`}
        onClick={() => onSelectFile(node.path)}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <FileIcon name={node.name} />
          <span className="truncate">{node.name}</span>
          {fileObj?.dirty && <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />}
        </div>

        <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
          <button
            title="Rename / Move"
            onClick={(e) => {
              e.stopPropagation();
              setRenamingPath(node.path);
              setRenameValue(node.path);
            }}
            className="p-0.5 rounded hover:bg-zinc-300 dark:hover:bg-zinc-700"
          >
            {node.path.includes('/') ? <MoveRight className="w-3 h-3" /> : <Edit3 className="w-3 h-3" />}
          </button>
          <button
            title="Delete"
            onClick={(e) => {
              e.stopPropagation();
              onDeleteFile(node.path);
            }}
            className="p-0.5 rounded hover:bg-rose-500/20 hover:text-rose-500"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <aside className="h-full flex flex-col bg-zinc-50 dark:bg-zinc-900/80 border-r border-zinc-200 dark:border-zinc-800 select-none">
      <div className="h-9 px-3 flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          Explorer
        </span>
        <div className="flex items-center gap-1">
          <button
            title="New File (e.g. src/helper.c)"
            onClick={() => {
              setCreating('file');
              setNewName('src/new_file.c');
            }}
            className="p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-500 dark:text-zinc-400"
          >
            <FilePlus className="w-3.5 h-3.5" />
          </button>
          <button
            title="New Folder"
            onClick={() => {
              setCreating('folder');
              setNewName('utils');
            }}
            className="p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-500 dark:text-zinc-400"
          >
            <FolderPlus className="w-3.5 h-3.5" />
          </button>
          <button
            title="Collapse All Folders"
            onClick={() => setExpanded({})}
            className="p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-500 dark:text-zinc-400"
          >
            <ChevronsDownUp className="w-3.5 h-3.5" />
          </button>
          <button
            title="Close Opened Folder"
            onClick={onCloseWorkspace}
            className="p-1 rounded hover:bg-rose-500/15 hover:text-rose-500 text-zinc-500 dark:text-zinc-400"
          >
            <FolderX className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {creating && (
        <form onSubmit={handleCreateSubmit} className="p-2 border-b border-zinc-200 dark:border-zinc-800">
          <input
            autoFocus
            placeholder={creating === 'folder' ? 'folder name...' : 'path/file.c...'}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onBlur={() => setCreating(null)}
            className="w-full px-2 py-1 text-xs rounded bg-white dark:bg-zinc-950 border border-amber-500 focus:outline-none"
          />
        </form>
      )}

      <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
        {tree.map((node) => renderNode(node, 0))}
      </div>
    </aside>
  );
};
