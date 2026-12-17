import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Toolbar } from './components/Toolbar';
import { ActivityBar, ActivityTab } from './components/ActivityBar';
import { FileExplorer } from './components/FileExplorer';
import { SidebarSearch } from './components/SidebarSearch';
import { SidebarProblems } from './components/SidebarProblems';
import { EditorPane } from './components/EditorPane';
import { TerminalPane, TerminalHandle } from './components/TerminalPane';
import { StepTraceTab, StepTraceEntry } from './components/StepTraceTab';
import { StatusBar } from './components/StatusBar';
import { estimateComplexity } from './utils/complexityAnalyzer';
import { QuickOpenModal } from './components/QuickOpenModal';
import { ComponentsModal } from './components/ComponentsModal';
import { useCompilerWS } from './hooks/useCompilerWS';
import {
  deleteLocalFile,
  exportWorkspaceZip,
  importWorkspaceZip,
  loadVFSFiles,
  openLocalDirectory,
  saveVFSFiles,
  supportsFileSystemAccess,
  writeLocalFile,
} from './fs/fsProvider';
import { DEFAULT_FILES, DEFAULT_PROJECT_NAME } from './data/defaultProject';
import { CompilerMode, FSMode, OptLevel, WorkspaceFile } from './types/voltc';

export function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [projectName, setProjectName] = useState(DEFAULT_PROJECT_NAME);
  const [fsMode, setFsMode] = useState<FSMode>('indexeddb-vfs');
  const localDirRef = useRef<FileSystemDirectoryHandle | null>(null);

  const [files, setFiles] = useState<WorkspaceFile[]>(DEFAULT_FILES);
  const [openTabs, setOpenTabs] = useState<string[]>(['src/main.c', 'include/math_utils.h']);
  const [activePath, setActivePath] = useState<string>('src/main.c');

  const [compiler, setCompiler] = useState<CompilerMode>('tcc');
  const [optimization, setOptimization] = useState<OptLevel>('-O0');
  const DEFAULT_TIMEOUT_SEC = 10;

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [activityTab, setActivityTab] = useState<ActivityTab>('explorer');
  const [sidebarWidth, setSidebarWidth] = useState(235);
  const [terminalHeight, setTerminalHeight] = useState(230);
  const [rendererMode, setRendererMode] = useState('WebGL (GPU)');
  const [componentsOpen, setComponentsOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });
  const [bottomTab, setBottomTab] = useState<'terminal' | 'trace'>('terminal');
  const [traceHistory, setTraceHistory] = useState<StepTraceEntry[]>([]);
  const [loopCounts, setLoopCounts] = useState<Record<string, number>>({});
  const [traceFinished, setTraceFinished] = useState(false);
  const prevVarsRef = useRef<Record<string, string>>({});

  const termRef = useRef<TerminalHandle>(null);

  // Toggle dark class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  // Global Ctrl+P Quick Open shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setQuickOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Load persisted IndexedDB VFS on mount
  useEffect(() => {
    loadVFSFiles()
      .then((loaded) => {
        if (loaded.length > 0) {
          setFiles(loaded);
          const firstC = loaded.find((f) => f.path.endsWith('.c')) || loaded[0];
          setActivePath(firstC.path);
          setOpenTabs([firstC.path]);
        }
      })
      .catch(() => {
        // Fallback to DEFAULT_FILES already in state
      });
  }, []);

  // Persist VFS edits automatically when in indexeddb-vfs mode
  useEffect(() => {
    if (fsMode === 'indexeddb-vfs') {
      saveVFSFiles(files).catch(() => {});
    }
  }, [files, fsMode]);

  const {
    connected,
    running,
    diagnostics,
    termination,
    telemetry,
    stepState,
    run,
    startDebug,
    sendDebugCmd,
    sendStdin,
    stop,
  } = useCompilerWS({
    onOutput: (_stream, text) => {
      termRef.current?.write(text);
    },
  });

  // Auto-open file currently being stepped & record variable diffs / loop iterations
  useEffect(() => {
    if (!stepState) {
      if (traceHistory.length > 0 && !running) {
        setTraceFinished(true);
      }
      return;
    }
    if (stepState.file && files.some((f) => f.path === stepState.file)) {
      setActivePath(stepState.file);
      setOpenTabs((prev) => (prev.includes(stepState.file) ? prev : [...prev, stepState.file]));
    }

    const prevVars = prevVarsRef.current;
    const changes: { name: string; prev: string | null; next: string }[] = [];
    const nextVars: Record<string, string> = {};
    for (const v of stepState.locals) {
      nextVars[v.name] = v.value;
      if (!(v.name in prevVars)) {
        changes.push({ name: v.name, prev: null, next: v.value });
      } else if (prevVars[v.name] !== v.value) {
        changes.push({ name: v.name, prev: prevVars[v.name], next: v.value });
      }
    }
    prevVarsRef.current = nextVars;

    const trimmed = stepState.codeLine.trim();
    if (/^\b(for|while)\s*\(/.test(trimmed)) {
      const key = `${stepState.file}:L${stepState.line}`;
      setLoopCounts((prev) => ({ ...prev, [key]: (prev[key] || 0) + 1 }));
    }

    setTraceHistory((prev) => [
      ...prev,
      {
        stepNum: prev.length + 1,
        file: stepState.file,
        line: stepState.line,
        func: stepState.function,
        codeLine: stepState.codeLine,
        explanation: stepState.explanation,
        locals: stepState.locals,
        changes,
      },
    ]);
  }, [stepState]);

  const handleRun = useCallback(() => {
    setBottomTab('terminal');
    termRef.current?.clear();
    termRef.current?.write(`\x1b[90m$ compiling (${compiler})...\x1b[0m\r\n`);
    run({ files, activeFile: activePath, compiler, optimization, timeoutSec: DEFAULT_TIMEOUT_SEC });
    termRef.current?.focus();
  }, [compiler, optimization, files, activePath, run]);

  const handleStepRun = useCallback(() => {
    setBottomTab('trace');
    setTraceHistory([]);
    setLoopCounts({});
    setTraceFinished(false);
    prevVarsRef.current = {};
    termRef.current?.clear();
    termRef.current?.write(`\x1b[36m$ starting step-by-step execution (gcc -g)...\x1b[0m\r\n`);
    startDebug({ files, activeFile: activePath, compiler, optimization: '-O0', timeoutSec: DEFAULT_TIMEOUT_SEC });
  }, [compiler, files, activePath, startDebug]);

  const lastCompiledTargetRef = useRef<string>(activePath);
  const handleTerminalCommand = useCallback(
    (rawCmd: string) => {
      const term = termRef.current;
      if (!term) return;
      if (!rawCmd) {
        term.write('\x1b[33mlitec$\x1b[0m ');
        return;
      }

      const parts = rawCmd.split(/\s+/);
      const cmd = parts[0].toLowerCase();

      if (cmd === 'clear' || cmd === 'cls') {
        term.clear();
        term.write('\x1b[33mlitec$\x1b[0m ');
        return;
      }

      if (cmd === 'help') {
        term.write(
          'Available commands:\r\n' +
          '  run [file.c]        Compile & execute active (or specified) C file\r\n' +
          '  gcc <file.c> ...    Compile with GCC and run\r\n' +
          '  tcc <file.c>        Compile with TCC Fast and run\r\n' +
          '  ./<program>         Run last compiled program\r\n' +
          '  step [file.c]       Start Step-by-Step Execution & Explanation\r\n' +
          '  ls                  List workspace files\r\n' +
          '  cat <file>          Print file contents\r\n' +
          '  clear               Clear terminal\r\n' +
          '\x1b[33mlitec$\x1b[0m '
        );
        return;
      }

      if (cmd === 'ls') {
        term.write(files.map((f) => f.path).join('  ') + '\r\n\x1b[33mlitec$\x1b[0m ');
        return;
      }

      if (cmd === 'cat' && parts[1]) {
        const f = files.find((x) => x.path === parts[1] || x.path.endsWith('/' + parts[1]));
        if (!f) {
          term.write(`\x1b[31mcat: ${parts[1]}: No such file\x1b[0m\r\n\x1b[33mlitec$\x1b[0m `);
        } else {
          term.write(f.content + '\r\n\x1b[33mlitec$\x1b[0m ');
        }
        return;
      }

      if (cmd === 'step') {
        const target = parts[1]
          ? files.find((f) => f.path === parts[1] || f.path.endsWith('/' + parts[1]))?.path || activePath
          : activePath;
        startDebug({ files, activeFile: target, compiler: 'gcc-c17', optimization: '-O0', timeoutSec: DEFAULT_TIMEOUT_SEC });
        return;
      }

      if (cmd === 'run' || cmd === 'gcc' || cmd === 'tcc') {
        const cArg = parts.slice(1).find((p) => p.endsWith('.c'));
        const targetFile = cArg
          ? files.find((f) => f.path === cArg || f.path.endsWith('/' + cArg))?.path || activePath
          : activePath;
        lastCompiledTargetRef.current = targetFile;
        const chosenCompiler: CompilerMode = cmd === 'gcc' ? 'gcc-c17' : cmd === 'tcc' ? 'tcc' : compiler;
        run({ files, activeFile: targetFile, compiler: chosenCompiler, optimization, timeoutSec: DEFAULT_TIMEOUT_SEC });
        return;
      }

      if (cmd.startsWith('./') || cmd.endsWith('.exe')) {
        run({
          files,
          activeFile: lastCompiledTargetRef.current || activePath,
          compiler,
          optimization,
          timeoutSec: DEFAULT_TIMEOUT_SEC,
        });
        return;
      }

      term.write(`\x1b[31mUnknown command: ${cmd}\x1b[0m (type \x1b[1mhelp\x1b[0m)\r\n\x1b[33mlitec$\x1b[0m `);
    },
    [files, activePath, compiler, optimization, run, startDebug]
  );

  const handleSelectFile = (path: string) => {
    setActivePath(path);
    setOpenTabs((prev) => (prev.includes(path) ? prev : [...prev, path]));
  };

  const handleCloseTab = (path: string) => {
    setOpenTabs((prev) => {
      const next = prev.filter((p) => p !== path);
      if (activePath === path && next.length > 0) {
        setActivePath(next[next.length - 1]);
      }
      return next;
    });
  };

  const handleChangeContent = (path: string, content: string) => {
    setFiles((prev) =>
      prev.map((f) => (f.path === path ? { ...f, content, dirty: true } : f))
    );
  };

  const handleSaveFile = async (path: string) => {
    const target = files.find((f) => f.path === path);
    if (!target) return;
    if (fsMode === 'local-fs' && localDirRef.current) {
      await writeLocalFile(localDirRef.current, path, target.content);
    }
    setFiles((prev) => prev.map((f) => (f.path === path ? { ...f, dirty: false } : f)));
  };

  const handleCreateFile = async (path: string) => {
    if (files.some((f) => f.path === path)) {
      handleSelectFile(path);
      return;
    }
    const newFile: WorkspaceFile = { path, content: '', dirty: false };
    setFiles((prev) => [...prev, newFile]);
    handleSelectFile(path);
    if (fsMode === 'local-fs' && localDirRef.current) {
      await writeLocalFile(localDirRef.current, path, '');
    }
  };

  const handleRenameFile = async (oldPath: string, newPath: string) => {
    const target = files.find((f) => f.path === oldPath);
    if (!target) return;
    setFiles((prev) => prev.map((f) => (f.path === oldPath ? { ...f, path: newPath } : f)));
    setOpenTabs((prev) => prev.map((p) => (p === oldPath ? newPath : p)));
    if (activePath === oldPath) setActivePath(newPath);

    if (fsMode === 'local-fs' && localDirRef.current) {
      await writeLocalFile(localDirRef.current, newPath, target.content);
      await deleteLocalFile(localDirRef.current, oldPath);
    }
  };

  const handleDeleteFile = async (path: string) => {
    setFiles((prev) => prev.filter((f) => f.path !== path));
    handleCloseTab(path);
    if (fsMode === 'local-fs' && localDirRef.current) {
      await deleteLocalFile(localDirRef.current, path);
    }
  };

  const handleCloseFolder = (folderPath: string) => {
    const prefix = folderPath + '/';
    setFiles((prev) => prev.filter((f) => f.path !== folderPath && !f.path.startsWith(prefix)));
    setOpenTabs((prev) => {
      const next = prev.filter((p) => p !== folderPath && !p.startsWith(prefix));
      if ((activePath === folderPath || activePath.startsWith(prefix)) && next.length > 0) {
        setActivePath(next[next.length - 1]);
      } else if (next.length === 0) {
        setActivePath('');
      }
      return next;
    });
  };

  const handleCloseWorkspace = () => {
    localDirRef.current = null;
    setFsMode('indexeddb-vfs');
    setProjectName('untitled');
    const starter: WorkspaceFile = {
      path: 'main.c',
      content: '#include <stdio.h>\n\nint main(void) {\n    printf("Hello, LiteC!\\n");\n    return 0;\n}\n',
    };
    setFiles([starter]);
    setOpenTabs(['main.c']);
    setActivePath('main.c');
  };

  const handleOpenFolder = async () => {
    if (!supportsFileSystemAccess()) {
      alert(
        'File System Access API is not supported in this browser. Using IndexedDB Virtual File System — you can also Import/Export ZIP archives!'
      );
      return;
    }
    try {
      const res = await openLocalDirectory();
      localDirRef.current = res.dirHandle;
      setFsMode('local-fs');
      setProjectName(res.projectName);
      setFiles(res.files);
      const first = res.files.find((f) => f.path.endsWith('.c')) || res.files[0];
      if (first) {
        setActivePath(first.path);
        setOpenTabs([first.path]);
      }
    } catch {
      // User cancelled picker
    }
  };

  const handleImportZip = async (file: File) => {
    const imported = await importWorkspaceZip(file);
    if (imported.length === 0) return;
    localDirRef.current = null;
    setFsMode('indexeddb-vfs');
    setProjectName(file.name.replace(/\.zip$/i, ''));
    setFiles(imported);
    const first = imported.find((f) => f.path.endsWith('.c')) || imported[0];
    setActivePath(first.path);
    setOpenTabs([first.path]);
  };

  const handleLoadSample = (header: string, code: string) => {
    const samplePath = 'src/main.c';
    setFiles((prev) => {
      const exists = prev.some((f) => f.path === samplePath);
      if (exists) {
        return prev.map((f) => (f.path === samplePath ? { ...f, content: code, dirty: true } : f));
      }
      return [...prev, { path: samplePath, content: code, dirty: true }];
    });
    handleSelectFile(samplePath);
    if (header === 'omp.h' && compiler === 'tcc') {
      setCompiler('gcc-c17');
    }
  };

  // Drag-resize handlers
  const startSidebarResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = sidebarWidth;
    const onMove = (ev: MouseEvent) => {
      setSidebarWidth(Math.max(160, Math.min(420, startW + ev.clientX - startX)));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startTerminalResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = terminalHeight;
    const onMove = (ev: MouseEvent) => {
      setTerminalHeight(Math.max(140, Math.min(520, startH - (ev.clientY - startY))));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 overflow-hidden">
      <Toolbar
        projectName={projectName}
        compiler={compiler}
        onCompilerChange={setCompiler}
        optimization={optimization}
        onOptimizationChange={setOptimization}
        running={running}
        onRun={handleRun}
        onStepRun={handleStepRun}
        onStop={stop}
        onOpenFolder={handleOpenFolder}
        onExportZip={() => exportWorkspaceZip(projectName, files)}
        onImportZip={handleImportZip}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onOpenComponents={() => setComponentsOpen(true)}
        onToggleSidebar={() => setSidebarOpen((o) => !o)}
        onOpenQuickOpen={() => setQuickOpen(true)}
        fsMode={fsMode}
      />

      {/* VS Code-style Activity Bar + 3-Pane Resizable Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <ActivityBar
          activeTab={activityTab}
          sidebarOpen={sidebarOpen}
          onSelectTab={(tab) => {
            if (sidebarOpen && activityTab === tab) {
              setSidebarOpen(false);
            } else {
              setActivityTab(tab);
              setSidebarOpen(true);
            }
          }}
          problemCount={diagnostics.length}
          onOpenComponents={() => setComponentsOpen(true)}
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        />

        {sidebarOpen && (
          <>
            <div style={{ width: sidebarWidth }} className="shrink-0 h-full overflow-hidden">
              {activityTab === 'explorer' && (
                <FileExplorer
                  files={files}
                  activePath={activePath}
                  onSelectFile={handleSelectFile}
                  onCreateFile={handleCreateFile}
                  onRenameFile={handleRenameFile}
                  onDeleteFile={handleDeleteFile}
                  onCloseFolder={handleCloseFolder}
                  onCloseWorkspace={handleCloseWorkspace}
                />
              )}
              {activityTab === 'search' && (
                <SidebarSearch files={files} onSelectFile={handleSelectFile} />
              )}
              {activityTab === 'problems' && (
                <SidebarProblems diagnostics={diagnostics} onSelectFile={handleSelectFile} />
              )}
            </div>
            <div
              onMouseDown={startSidebarResize}
              className="w-1 cursor-col-resize bg-transparent hover:bg-amber-500/50 shrink-0 gpu-transition"
            />
          </>
        )}

        {/* Center Editor + Bottom Terminal */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          <div className="flex-1 min-h-0 overflow-hidden">
            <EditorPane
              files={files}
              openTabs={openTabs}
              activePath={activePath}
              theme={theme}
              diagnostics={diagnostics}
              onSelectTab={handleSelectFile}
              onCloseTab={handleCloseTab}
              onChangeContent={handleChangeContent}
              onSaveFile={handleSaveFile}
              onRunShortcut={handleRun}
              onCursorChange={setCursorPos}
              onOpenFolder={handleOpenFolder}
              onOpenComponents={() => setComponentsOpen(true)}
              debugLine={stepState && stepState.file === activePath ? stepState.line : null}
            />
          </div>

          <div
            onMouseDown={startTerminalResize}
            className="h-1 cursor-row-resize bg-transparent hover:bg-amber-500/50 shrink-0 gpu-transition"
          />

          <div style={{ height: terminalHeight }} className="shrink-0 flex flex-col overflow-hidden border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900">
            {/* Bottom Pane Tabs */}
            <div className="h-8 px-2 flex items-center gap-1 border-b border-zinc-200 dark:border-zinc-800 shrink-0 select-none">
              <button
                onClick={() => setBottomTab('terminal')}
                className={`px-2.5 py-1 rounded text-[11px] font-semibold gpu-transition ${
                  bottomTab === 'terminal'
                    ? 'bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-sm'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                }`}
              >
                Terminal
              </button>
              <button
                onClick={() => setBottomTab('trace')}
                className={`px-2.5 py-1 rounded text-[11px] font-semibold flex items-center gap-1.5 gpu-transition ${
                  bottomTab === 'trace'
                    ? 'bg-white dark:bg-zinc-950 text-sky-600 dark:text-sky-400 shadow-sm'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                }`}
              >
                <span>Step Trace &amp; Complexity</span>
                {traceHistory.length > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-sky-500/15 text-sky-600 dark:text-sky-300 font-mono">
                    {traceHistory.length}
                  </span>
                )}
              </button>
            </div>

            <div className={bottomTab === 'terminal' ? 'flex-1 min-h-0 overflow-hidden' : 'hidden'}>
              <TerminalPane
                ref={termRef}
                theme={theme}
                running={running}
                telemetry={telemetry}
                termination={termination}
                rendererMode={rendererMode}
                onRendererDetected={setRendererMode}
                onStdin={sendStdin}
                onTerminalCommand={handleTerminalCommand}
              />
            </div>

            {bottomTab === 'trace' && (
              <div className="flex-1 min-h-0 overflow-hidden">
                <StepTraceTab
                  activeStep={stepState}
                  history={traceHistory}
                  loopCounts={loopCounts}
                  finished={traceFinished}
                  telemetry={telemetry}
                  complexity={
                    traceFinished
                      ? estimateComplexity(files.find((f) => f.path === activePath)?.content || '')
                      : null
                  }
                  onStartStep={handleStepRun}
                  onNext={() => sendDebugCmd('next')}
                  onStepInto={() => sendDebugCmd('step')}
                  onContinue={() => sendDebugCmd('continue')}
                  onStop={stop}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      <StatusBar
        connected={connected}
        compiler={compiler}
        fsMode={fsMode}
        activePath={openTabs.length > 0 ? activePath : ''}
        cursorPos={cursorPos}
        diagnostics={diagnostics}
        rendererMode={rendererMode}
        onClickProblems={() => {
          setActivityTab('problems');
          setSidebarOpen(true);
        }}
      />

      <QuickOpenModal
        open={quickOpen}
        files={files}
        onClose={() => setQuickOpen(false)}
        onSelectFile={handleSelectFile}
      />

      <ComponentsModal
        open={componentsOpen}
        onClose={() => setComponentsOpen(false)}
        compiler={compiler}
        timeoutSec={DEFAULT_TIMEOUT_SEC}
        rendererMode={rendererMode}
        fsMode={fsMode}
        wsConnected={connected}
        telemetry={telemetry}
        onLoadSample={handleLoadSample}
      />
    </div>
  );
}

export default App;
