import JSZip from 'jszip';
import { FSMode, WorkspaceFile } from '../types/voltc';
import { DEFAULT_FILES } from '../data/defaultProject';

const DB_NAME = 'voltc-vfs';
const STORE_NAME = 'files';
const DB_VERSION = 1;

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'path' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadVFSFiles(): Promise<WorkspaceFile[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      const items = (req.result as WorkspaceFile[]) || [];
      if (items.length === 0) {
        resolve(DEFAULT_FILES.map((f) => ({ ...f })));
      } else {
        resolve(items);
      }
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveVFSFiles(files: WorkspaceFile[]): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.clear();
    for (const f of files) {
      store.put({ path: f.path, content: f.content });
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function supportsFileSystemAccess(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
}

const ALLOWED_EXTS = ['.c', '.h', '.txt', '.md', '.dat', '.csv', '.json', '.in', '.out', '.log'];

function isAllowedFile(name: string): boolean {
  const lower = name.toLowerCase();
  return ALLOWED_EXTS.some((ext) => lower.endsWith(ext));
}

export async function openLocalDirectory(): Promise<{
  mode: FSMode;
  projectName: string;
  dirHandle: FileSystemDirectoryHandle;
  files: WorkspaceFile[];
}> {
  const picker = (window as unknown as {
    showDirectoryPicker: (opts?: { mode?: string }) => Promise<FileSystemDirectoryHandle>;
  }).showDirectoryPicker;

  const dirHandle = await picker({ mode: 'readwrite' });
  const files: WorkspaceFile[] = [];

  async function walk(handle: FileSystemDirectoryHandle, prefix: string) {
    const entries = (handle as unknown as {
      entries: () => AsyncIterable<[string, FileSystemHandle]>;
    }).entries();

const IGNORED_DIRS = new Set([
  'node_modules', 'build', 'dist', 'dist-app', 'bin', 'obj', 'target', '__pycache__', 'venv', '.venv',
]);

    for await (const [name, entry] of entries) {
      if (name.startsWith('.') || IGNORED_DIRS.has(name)) {
        continue;
      }
      const relPath = prefix ? `${prefix}/${name}` : name;
      if (entry.kind === 'directory') {
        await walk(entry as FileSystemDirectoryHandle, relPath);
      } else if (entry.kind === 'file' && isAllowedFile(name)) {
        const file = await (entry as FileSystemFileHandle).getFile();
        const content = await file.text();
        files.push({ path: relPath, content, dirty: false });
      }
    }
  }

  await walk(dirHandle, '');
  files.sort((a, b) => a.path.localeCompare(b.path));

  return {
    mode: 'local-fs',
    projectName: dirHandle.name,
    dirHandle,
    files,
  };
}

export async function writeLocalFile(
  root: FileSystemDirectoryHandle,
  relPath: string,
  content: string
): Promise<void> {
  const parts = relPath.split('/').filter(Boolean);
  if (parts.length === 0) return;

  let dir = root;
  for (let i = 0; i < parts.length - 1; i++) {
    dir = await dir.getDirectoryHandle(parts[i], { create: true });
  }
  const fileHandle = await dir.getFileHandle(parts[parts.length - 1], { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(content);
  await writable.close();
}

export async function deleteLocalFile(
  root: FileSystemDirectoryHandle,
  relPath: string
): Promise<void> {
  const parts = relPath.split('/').filter(Boolean);
  if (parts.length === 0) return;

  let dir = root;
  for (let i = 0; i < parts.length - 1; i++) {
    dir = await dir.getDirectoryHandle(parts[i]);
  }
  await dir.removeEntry(parts[parts.length - 1], { recursive: true });
}

export async function exportWorkspaceZip(
  projectName: string,
  files: WorkspaceFile[]
): Promise<void> {
  const zip = new JSZip();
  for (const f of files) {
    zip.file(f.path, f.content);
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${projectName || 'voltc-project'}.zip`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function importWorkspaceZip(file: File): Promise<WorkspaceFile[]> {
  const zip = await JSZip.loadAsync(file);
  const files: WorkspaceFile[] = [];

  for (const [relPath, entry] of Object.entries(zip.files)) {
    if (entry.dir) continue;
    const cleanPath = relPath.replace(/^\/+/, '');
    if (!isAllowedFile(cleanPath)) continue;
    const content = await entry.async('string');
    files.push({ path: cleanPath, content, dirty: false });
  }
  files.sort((a, b) => a.path.localeCompare(b.path));
  return files;
}
