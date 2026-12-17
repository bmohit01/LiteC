import React, { useEffect, useRef } from 'react';
import { EditorState, Compartment, StateEffect, StateField } from '@codemirror/state';
import { EditorView, Decoration, DecorationSet, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { cpp } from '@codemirror/lang-cpp';
import { autocompletion, closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { bracketMatching, indentOnInput, syntaxHighlighting, defaultHighlightStyle } from '@codemirror/language';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import { setDiagnostics, Diagnostic, lintGutter } from '@codemirror/lint';
import { oneDark } from '@codemirror/theme-one-dark';
import { X, Save, ChevronRight, FolderOpen, Play, BookOpen, Zap, Wand2 } from 'lucide-react';
import { FileIcon } from './FileIcon';
import { CompilerDiagnostic, WorkspaceFile } from '../types/voltc';
import { applyQuickFixes, computeQuickFixes } from '../utils/cAutoFix';
import { cCompletionSource } from '../utils/cCompletions';

interface EditorPaneProps {
  files: WorkspaceFile[];
  openTabs: string[];
  activePath: string;
  theme: 'dark' | 'light';
  diagnostics: CompilerDiagnostic[];
  onSelectTab: (path: string) => void;
  onCloseTab: (path: string) => void;
  onChangeContent: (path: string, content: string) => void;
  onSaveFile: (path: string) => void;
  onRunShortcut: () => void;
  onCursorChange?: (pos: { line: number; col: number }) => void;
  onOpenFolder?: () => void;
  onOpenComponents?: () => void;
  debugLine?: number | null;
}

const setDebugLineEffect = StateEffect.define<number | null>();
const debugLineField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(decos, tr) {
    for (const e of tr.effects) {
      if (e.is(setDebugLineEffect)) {
        if (e.value == null || e.value < 1 || e.value > tr.state.doc.lines) {
          return Decoration.none;
        }
        const line = tr.state.doc.line(e.value);
        return Decoration.set([Decoration.line({ class: 'cm-debug-line' }).range(line.from)]);
      }
    }
    return decos.map(tr.changes);
  },
  provide: (f) => EditorView.decorations.from(f),
});

export const EditorPane: React.FC<EditorPaneProps> = ({
  files,
  openTabs,
  activePath,
  theme,
  diagnostics,
  onSelectTab,
  onCloseTab,
  onChangeContent,
  onSaveFile,
  onRunShortcut,
  onCursorChange,
  onOpenFolder,
  onOpenComponents,
  debugLine,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const themeCompRef = useRef(new Compartment());

  const activeFile = files.find((f) => f.path === activePath);
  const quickFixes = activeFile ? computeQuickFixes(activeFile.content, diagnostics, activePath) : [];
  const callbacksRef = useRef({ onChangeContent, onSaveFile, onRunShortcut, onCursorChange, activePath });
  callbacksRef.current = { onChangeContent, onSaveFile, onRunShortcut, onCursorChange, activePath };

  // Mount CodeMirror once
  useEffect(() => {
    if (!containerRef.current) return;

    const runKeymap = keymap.of([
      {
        key: 'Mod-Enter',
        run: () => {
          callbacksRef.current.onRunShortcut();
          return true;
        },
      },
      {
        key: 'Mod-s',
        run: () => {
          callbacksRef.current.onSaveFile(callbacksRef.current.activePath);
          return true;
        },
      },
    ]);

    const state = EditorState.create({
      doc: activeFile?.content ?? '',
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        history(),
        indentOnInput(),
        bracketMatching(),
        closeBrackets(),
        autocompletion({
          override: [cCompletionSource],
          activateOnTyping: true,
        }),
        highlightSelectionMatches(),
        lintGutter(),
        debugLineField,
        cpp(),
        syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
        themeCompRef.current.of(theme === 'dark' ? oneDark : []),
        runKeymap,
        keymap.of([
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...searchKeymap,
          ...historyKeymap,
          indentWithTab,
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            callbacksRef.current.onChangeContent(
              callbacksRef.current.activePath,
              update.state.doc.toString()
            );
          }
          if (update.selectionSet || update.docChanged) {
            const head = update.state.selection.main.head;
            const lineObj = update.state.doc.lineAt(head);
            callbacksRef.current.onCursorChange?.({
              line: lineObj.number,
              col: head - lineObj.from + 1,
            });
          }
        }),
      ],
    });

    const view = new EditorView({ state, parent: containerRef.current });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  // Sync theme
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: themeCompRef.current.reconfigure(theme === 'dark' ? oneDark : []),
    });
  }, [theme]);

  // Sync active file content when switching tabs or loading sample code
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !activeFile) return;
    const current = view.state.doc.toString();
    if (current !== activeFile.content) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: activeFile.content },
      });
    }
  }, [activePath, activeFile?.content]);

  // Sync inline compiler error/warning underlines
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;

    const fileDiags = diagnostics.filter(
      (d) => d.file === activePath || activePath.endsWith('/' + d.file) || d.file.endsWith('/' + activePath)
    );

    const cmDiags: Diagnostic[] = [];
    const doc = view.state.doc;

    for (const d of fileDiags) {
      const lineNum = Math.max(1, Math.min(d.line, doc.lines));
      const lineInfo = doc.line(lineNum);
      const colOffset = Math.max(0, Math.min((d.column || 1) - 1, lineInfo.length));
      const from = lineInfo.from + colOffset;
      const to = Math.max(from + 1, Math.min(lineInfo.to, from + 12));
      cmDiags.push({
        from: Math.min(from, doc.length),
        to: Math.min(to, doc.length),
        severity: d.severity === 'error' ? 'error' : 'warning',
        message: d.message,
      });
    }

    view.dispatch(setDiagnostics(view.state, cmDiags));
  }, [diagnostics, activePath]);

  // Highlight currently stepped execution line
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({ effects: setDebugLineEffect.of(debugLine ?? null) });
    if (debugLine && debugLine >= 1 && debugLine <= view.state.doc.lines) {
      const line = view.state.doc.line(debugLine);
      view.dispatch({ effects: EditorView.scrollIntoView(line.from, { y: 'center' }) });
    }
  }, [debugLine, activePath]);

  return (
    <div className="h-full flex flex-col bg-white dark:bg-zinc-950 min-w-0">
      {/* Tabs Bar */}
      <div className="h-9 flex items-center justify-between bg-zinc-100 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 px-1 overflow-x-auto shrink-0">
        <div className="flex items-center gap-0.5 min-w-0">
          {openTabs.map((tabPath) => {
            const file = files.find((f) => f.path === tabPath);
            if (!file) return null;
            const active = tabPath === activePath;
            const name = tabPath.split('/').pop() || tabPath;

            return (
              <div
                key={tabPath}
                onClick={() => onSelectTab(tabPath)}
                title={tabPath}
                className={`group flex items-center gap-1.5 h-8 px-2.5 rounded-t-md text-xs cursor-pointer gpu-transition border-b-2 ${
                  active
                    ? 'bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border-amber-500 font-medium'
                    : 'text-zinc-500 dark:text-zinc-400 border-transparent hover:bg-zinc-200/60 dark:hover:bg-zinc-800/60'
                }`}
              >
                <FileIcon name={name} />
                <span className="truncate max-w-[130px]">{name}</span>
                {file.dirty && <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tabPath);
                  }}
                  className="p-0.5 rounded opacity-60 hover:opacity-100 hover:bg-zinc-300 dark:hover:bg-zinc-700"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>

        {activeFile?.dirty && (
          <button
            onClick={() => onSaveFile(activePath)}
            title="Save File (Ctrl+S)"
            className="px-2 py-1 mr-1 rounded text-[11px] font-medium bg-amber-500/15 text-amber-600 dark:text-amber-400 hover:bg-amber-500/25 flex items-center gap-1 shrink-0"
          >
            <Save className="w-3 h-3" />
            <span>Save</span>
          </button>
        )}
      </div>

      {/* VS Code Breadcrumbs */}
      {openTabs.length > 0 && activeFile && (
        <div className="h-6 px-3 flex items-center gap-1 text-[11px] text-zinc-500 dark:text-zinc-400 bg-white dark:bg-zinc-950 border-b border-zinc-100 dark:border-zinc-900 select-none shrink-0">
          {activeFile.path.split('/').map((seg, idx, arr) => (
            <React.Fragment key={`${seg}-${idx}`}>
              {idx > 0 && <ChevronRight className="w-3 h-3 opacity-50" />}
              <span className={idx === arr.length - 1 ? 'text-zinc-800 dark:text-zinc-200 font-medium flex items-center gap-1' : ''}>
                {idx === arr.length - 1 && <FileIcon name={seg} />}
                {seg}
              </span>
            </React.Fragment>
          ))}
        </div>
      )}

      {/* Offline C Syntax Auto-Fix Bar */}
      {openTabs.length > 0 && activeFile && quickFixes.length > 0 && (
        <div className="px-3 py-1.5 bg-amber-500/10 border-b border-amber-500/30 flex items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex items-center gap-2 min-w-0 text-amber-600 dark:text-amber-400">
            <Wand2 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate font-medium">
              {quickFixes.length === 1
                ? quickFixes[0].title
                : `${quickFixes.length} syntax fixes available (${quickFixes.map((f) => f.title).join('; ')})`}
            </span>
          </div>
          <button
            onClick={() => {
              const fixed = applyQuickFixes(activeFile.content, quickFixes);
              onChangeContent(activePath, fixed);
            }}
            className="px-2.5 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-[11px] shrink-0 gpu-transition"
          >
            Auto-Fix Syntax
          </button>
        </div>
      )}

      {/* CodeMirror Host or Welcome Screen */}
      {openTabs.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center select-none">
          <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center mb-4">
            <Zap className="w-6 h-6 fill-current" />
          </div>
          <h3 className="text-base font-semibold text-zinc-800 dark:text-zinc-100">LiteC Offline C IDE</h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 max-w-sm">
            Select a file from the Explorer, open a local C project folder, or browse pre-installed libraries.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 mt-5">
            {onOpenFolder && (
              <button
                onClick={onOpenFolder}
                className="px-3 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 text-xs font-medium flex items-center gap-1.5"
              >
                <FolderOpen className="w-3.5 h-3.5 text-amber-500" />
                Open Local Folder
              </button>
            )}
            {onOpenComponents && (
              <button
                onClick={onOpenComponents}
                className="px-3 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 text-xs font-medium flex items-center gap-1.5"
              >
                <BookOpen className="w-3.5 h-3.5 text-sky-500" />
                Browse C Libraries
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 mt-6 text-[11px] text-zinc-500 font-mono">
            <span>Compile &amp; Run</span><span className="text-zinc-300">Ctrl + Enter</span>
            <span>Quick Open File</span><span className="text-zinc-300">Ctrl + P</span>
            <span>Save File</span><span className="text-zinc-300">Ctrl + S</span>
            <span>Run Active File</span><span className="text-zinc-300 flex items-center gap-1"><Play className="w-2.5 h-2.5" /> Toolbar</span>
          </div>
        </div>
      ) : (
        <div ref={containerRef} className="flex-1 min-h-0 overflow-hidden" />
      )}
    </div>
  );
};
