import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CompilerDiagnostic,
  CompilerMode,
  OptLevel,
  StepState,
  Telemetry,
  TerminationDiagnostic,
  WorkspaceFile,
} from '../types/voltc';

interface RunOptions {
  files: WorkspaceFile[];
  activeFile: string;
  compiler: CompilerMode;
  optimization: OptLevel;
  timeoutSec: number;
}

interface UseCompilerWSOptions {
  onOutput: (stream: 'stdout' | 'stderr', text: string) => void;
}

export function useCompilerWS({ onOutput }: UseCompilerWSOptions) {
  const wsRef = useRef<WebSocket | null>(null);
  const [connected, setConnected] = useState(false);
  const [running, setRunning] = useState(false);
  const [diagnostics, setDiagnostics] = useState<CompilerDiagnostic[]>([]);
  const [termination, setTermination] = useState<TerminationDiagnostic | null>(null);
  const [telemetry, setTelemetry] = useState<Telemetry | null>(null);
  const [stepState, setStepState] = useState<StepState | null>(null);
  const onOutputRef = useRef(onOutput);
  onOutputRef.current = onOutput;

  const connect = useCallback(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      return Promise.resolve(wsRef.current);
    }

    return new Promise<WebSocket>((resolve, reject) => {
      const desktopWs = (window as unknown as { voltcDesktop?: { wsUrl?: string } }).voltcDesktop?.wsUrl;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = desktopWs || `${proto}//${window.location.host}/ws/execute`;
      const ws = new WebSocket(url);

      ws.onopen = () => {
        wsRef.current = ws;
        setConnected(true);
        resolve(ws);
      };

      ws.onerror = (err) => {
        setConnected(false);
        setRunning(false);
        reject(err);
      };

      ws.onclose = () => {
        wsRef.current = null;
        setConnected(false);
        setRunning(false);
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          switch (msg.type) {
            case 'output':
              onOutputRef.current(msg.stream === 'stderr' ? 'stderr' : 'stdout', msg.data || '');
              break;
            case 'compiled':
              setDiagnostics(msg.diagnostics || []);
              break;
            case 'step_state':
              if (msg.stepState) setStepState(msg.stepState);
              break;
            case 'terminated':
              setRunning(false);
              setStepState(null);
              if (msg.termination) setTermination(msg.termination);
              if (msg.telemetry) setTelemetry(msg.telemetry);
              break;
            case 'error':
              setRunning(false);
              onOutputRef.current('stderr', `\r\n[VoltC Error] ${msg.data}\r\n`);
              break;
          }
        } catch {
          // Ignore malformed frame
        }
      };
    });
  }, []);

  useEffect(() => {
    connect().catch(() => {
      // Lazy reconnect on Run if backend isn't up at mount
    });
    return () => {
      wsRef.current?.close();
    };
  }, [connect]);

  const run = useCallback(
    async (opts: RunOptions) => {
      setDiagnostics([]);
      setTermination(null);
      setStepState(null);
      setRunning(true);
      try {
        const ws = await connect();
        ws.send(
          JSON.stringify({
            type: 'run',
            payload: {
              files: opts.files.map((f) => ({ path: f.path, content: f.content })),
              activeFile: opts.activeFile,
              compiler: opts.compiler,
              optimization: opts.optimization,
              timeoutSec: opts.timeoutSec,
            },
          })
        );
      } catch {
        setRunning(false);
        onOutputRef.current('stderr', '\r\n[VoltC] Unable to connect to backend WebSocket.\r\n');
      }
    },
    [connect]
  );

  const startDebug = useCallback(
    async (opts: RunOptions) => {
      setDiagnostics([]);
      setTermination(null);
      setStepState(null);
      setRunning(true);
      try {
        const ws = await connect();
        ws.send(
          JSON.stringify({
            type: 'debug',
            payload: {
              files: opts.files.map((f) => ({ path: f.path, content: f.content })),
              activeFile: opts.activeFile,
              compiler: opts.compiler,
              optimization: '-O0',
              timeoutSec: opts.timeoutSec,
            },
          })
        );
      } catch {
        setRunning(false);
        onOutputRef.current('stderr', '\r\n[LiteC] Unable to connect to backend WebSocket.\r\n');
      }
    },
    [connect]
  );

  const sendDebugCmd = useCallback((cmd: 'next' | 'step' | 'continue') => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'debug_cmd', data: cmd }));
    }
  }, []);

  const sendStdin = useCallback((data: string) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'stdin', data }));
    }
  }, []);

  const stop = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'stop' }));
    }
    setRunning(false);
    setStepState(null);
  }, []);

  return {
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
  };
}
