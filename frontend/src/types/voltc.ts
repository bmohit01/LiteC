export type CompilerMode = 'tcc' | 'gcc-c99' | 'gcc-c11' | 'gcc-c17' | 'gcc-c23';
export type OptLevel = '-O0' | '-O1' | '-O2' | '-O3';
export type FSMode = 'local-fs' | 'indexeddb-vfs';

export interface WorkspaceFile {
  path: string;
  content: string;
  dirty?: boolean;
}

export interface CompilerDiagnostic {
  file: string;
  line: number;
  column: number;
  severity: 'error' | 'warning';
  message: string;
}

export interface TerminationDiagnostic {
  code:
    | 'SUCCESS'
    | 'COMPILATION_ERROR'
    | 'TIME_LIMIT_EXCEEDED'
    | 'MEMORY_LIMIT_EXCEEDED'
    | 'OUTPUT_LIMIT_EXCEEDED'
    | 'RUNTIME_ERROR'
    | 'SYSTEM_ERROR';
  message: string;
  signal?: string;
}

export interface Telemetry {
  compileMs: number;
  runMs: number;
  peakRamMb: number;
  exitCode: number;
  outputBytes: number;
  autoFlags: string[];
}

export interface LibraryEntry {
  header: string;
  category: 'Standard C' | 'System & Concurrency' | 'Extended Utility';
  purpose: string;
  linkerFlag: string;
  autoLinked: boolean;
  sampleCode: string;
}

export interface LocalVar {
  name: string;
  type?: string;
  value: string;
}

export interface StepState {
  file: string;
  line: number;
  function: string;
  codeLine: string;
  explanation: string;
  locals: LocalVar[];
  finished?: boolean;
}
