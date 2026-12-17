import React, { useEffect, useImperativeHandle, useRef, forwardRef, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebglAddon } from '@xterm/addon-webgl';
import { CanvasAddon } from '@xterm/addon-canvas';
import '@xterm/xterm/css/xterm.css';
import { Trash2, Cpu, AlertTriangle, CheckCircle2, CornerDownLeft } from 'lucide-react';
import { Telemetry, TerminationDiagnostic } from '../types/voltc';

export interface TerminalHandle {
  write: (data: string) => void;
  clear: () => void;
  focus: () => void;
}

interface TerminalPaneProps {
  theme: 'dark' | 'light';
  running: boolean;
  telemetry: Telemetry | null;
  termination: TerminationDiagnostic | null;
  rendererMode: string;
  onRendererDetected: (mode: 'WebGL (GPU)' | 'Canvas (Fallback)') => void;
  onStdin: (data: string) => void;
  onTerminalCommand?: (cmd: string) => void;
}

export const TerminalPane = forwardRef<TerminalHandle, TerminalPaneProps>(
  ({ theme, running, telemetry, termination, rendererMode, onRendererDetected, onStdin, onTerminalCommand }, ref) => {
    const hostRef = useRef<HTMLDivElement>(null);
    const termRef = useRef<Terminal | null>(null);
    const fitRef = useRef<FitAddon | null>(null);
    const lineBufRef = useRef<string>('');
    const [stdinInput, setStdinInput] = useState('');
    const onStdinRef = useRef(onStdin);
    onStdinRef.current = onStdin;
    const onCmdRef = useRef(onTerminalCommand);
    onCmdRef.current = onTerminalCommand;
    const runningRef = useRef(running);
    runningRef.current = running;

    useImperativeHandle(ref, () => ({
      write: (data: string) => {
        // Normalize bare \n to \r\n for xterm
        const normalized = data.replace(/\r?\n/g, '\r\n');
        termRef.current?.write(normalized);
      },
      clear: () => {
        termRef.current?.clear();
      },
      focus: () => {
        termRef.current?.focus();
      },
    }));

    useEffect(() => {
      if (!hostRef.current) return;

      const term = new Terminal({
        cursorBlink: true,
        fontSize: 13,
        fontFamily: "'JetBrains Mono', 'Fira Code', Consolas, monospace",
        scrollback: 2000,
        convertEol: true,
        theme:
          theme === 'dark'
            ? { background: '#09090b', foreground: '#e4e4e7', cursor: '#f59e0b' }
            : { background: '#ffffff', foreground: '#18181b', cursor: '#d97706' },
      });

      const fitAddon = new FitAddon();
      term.loadAddon(fitAddon);
      term.open(hostRef.current);

      // Try GPU-accelerated WebGL first, fall back to Canvas if unavailable
      try {
        const webgl = new WebglAddon();
        webgl.onContextLoss(() => {
          webgl.dispose();
          term.loadAddon(new CanvasAddon());
          onRendererDetected('Canvas (Fallback)');
        });
        term.loadAddon(webgl);
        onRendererDetected('WebGL (GPU)');
      } catch {
        term.loadAddon(new CanvasAddon());
        onRendererDetected('Canvas (Fallback)');
      }

      fitAddon.fit();
      term.writeln('\x1b[33mLiteC Terminal Ready\x1b[0m — Type \x1b[1mrun\x1b[0m, \x1b[1mgcc main.c\x1b[0m, \x1b[1mstep\x1b[0m, or \x1b[1mhelp\x1b[0m (or press \x1b[1mCtrl+Enter\x1b[0m).');
      term.write('\x1b[33mlitec$\x1b[0m ');

      const dataDisp = term.onData((chunk) => {
        for (const ch of chunk) {
          if (ch === '\r' || ch === '\n') {
            term.write('\r\n');
            const rawLine = lineBufRef.current;
            lineBufRef.current = '';
            if (runningRef.current) {
              onStdinRef.current(rawLine + '\n');
            } else {
              onCmdRef.current?.(rawLine.trim());
            }
          } else if (ch === '\x7f' || ch === '\b') {
            if (lineBufRef.current.length > 0) {
              lineBufRef.current = lineBufRef.current.slice(0, -1);
              term.write('\b \b');
            }
          } else if (ch >= ' ' || ch === '\t') {
            lineBufRef.current += ch;
            term.write(ch);
          }
        }
      });

      const resizeObs = new ResizeObserver(() => {
        try {
          fitAddon.fit();
        } catch {
          // Ignore resize during unmount
        }
      });
      resizeObs.observe(hostRef.current);

      termRef.current = term;
      fitRef.current = fitAddon;

      return () => {
        resizeObs.disconnect();
        dataDisp.dispose();
        term.dispose();
        termRef.current = null;
      };
    }, []);

    useEffect(() => {
      if (!termRef.current) return;
      termRef.current.options.theme =
        theme === 'dark'
          ? { background: '#09090b', foreground: '#e4e4e7', cursor: '#f59e0b' }
          : { background: '#ffffff', foreground: '#18181b', cursor: '#d97706' };
    }, [theme]);

    const prevRunningRef = useRef(running);
    useEffect(() => {
      if (prevRunningRef.current && !running) {
        termRef.current?.write('\r\n\x1b[33mlitec$\x1b[0m ');
      }
      prevRunningRef.current = running;
    }, [running]);

    const isErrorTerm = termination && termination.code !== 'SUCCESS';

    return (
      <div className="h-full flex flex-col bg-white dark:bg-zinc-950 border-t border-zinc-200 dark:border-zinc-800">
        {/* Terminal Header + Live Telemetry Pill */}
        <div className="h-9 px-3 flex items-center justify-between gap-2 bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Terminal
            </span>
            <span className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <Cpu className="w-3 h-3" />
              {rendererMode}
            </span>
            {running && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-500/15 text-amber-500 animate-pulse">
                Running...
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {telemetry && (
              <div className="hidden md:flex items-center gap-2 px-2.5 py-0.5 rounded-full text-[11px] font-mono bg-zinc-200/70 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
                <span>Compile: {telemetry.compileMs}ms</span>
                <span className="opacity-40">|</span>
                <span>Run: {telemetry.runMs}ms</span>
                <span className="opacity-40">|</span>
                <span>RAM: {telemetry.peakRamMb.toFixed(1)} MB</span>
                <span className="opacity-40">|</span>
                <span className={telemetry.exitCode === 0 ? 'text-emerald-500' : 'text-rose-500'}>
                  Exit: {telemetry.exitCode}
                </span>
              </div>
            )}

            <button
              onClick={() => termRef.current?.clear()}
              title="Clear Terminal"
              className="p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-500 dark:text-zinc-400"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Structured Termination Diagnostic Banner */}
        {termination && (
          <div
            className={`px-3 py-1.5 text-xs flex items-center justify-between gap-2 border-b shrink-0 ${
              isErrorTerm
                ? 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-400'
                : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-400'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {isErrorTerm ? (
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="font-mono font-semibold shrink-0">{termination.code}:</span>
              <span className="truncate">{termination.message}</span>
            </div>
            {telemetry?.autoFlags && telemetry.autoFlags.length > 0 && (
              <span className="hidden lg:inline text-[10px] font-mono opacity-80 shrink-0">
                Auto-linked: {telemetry.autoFlags.join(' ')}
              </span>
            )}
          </div>
        )}

        {/* xterm.js Canvas / WebGL Host */}
        <div ref={hostRef} className="flex-1 min-h-0 p-1.5 overflow-hidden" />

        {/* Interactive Stdin Input Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!running) return;
            termRef.current?.write(stdinInput + '\r\n');
            onStdin(stdinInput + '\n');
            setStdinInput('');
          }}
          className="h-8 px-2.5 flex items-center gap-2 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/90 shrink-0"
        >
          <span className="text-[11px] font-mono text-amber-500 select-none">stdin &gt;</span>
          <input
            type="text"
            value={stdinInput}
            onChange={(e) => setStdinInput(e.target.value)}
            disabled={!running}
            placeholder={running ? 'Type input here and press Enter (or type directly in terminal)...' : 'Run a program to send stdin...'}
            className="flex-1 bg-transparent text-xs font-mono text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-600 focus:outline-none disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!running}
            className="px-2 py-0.5 rounded text-[11px] font-medium bg-amber-500/15 text-amber-600 dark:text-amber-400 hover:bg-amber-500/25 disabled:opacity-40 flex items-center gap-1"
          >
            <span>Send</span>
            <CornerDownLeft className="w-3 h-3" />
          </button>
        </form>
      </div>
    );
  }
);
