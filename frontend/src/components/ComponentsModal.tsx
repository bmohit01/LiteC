import React, { useMemo, useState } from 'react';
import { X, Search, Copy, Check, Code2, ShieldCheck, BookOpen } from 'lucide-react';
import { PREINSTALLED_LIBRARIES } from '../data/libraries';
import { CompilerMode, FSMode, Telemetry } from '../types/voltc';

interface ComponentsModalProps {
  open: boolean;
  onClose: () => void;
  compiler: CompilerMode;
  timeoutSec: number;
  rendererMode: string;
  fsMode: FSMode;
  wsConnected: boolean;
  telemetry: Telemetry | null;
  onLoadSample: (header: string, code: string) => void;
}

export const ComponentsModal: React.FC<ComponentsModalProps> = ({
  open,
  onClose,
  compiler,
  timeoutSec,
  rendererMode,
  fsMode,
  wsConnected,
  telemetry,
  onLoadSample,
}) => {
  const [tab, setTab] = useState<'components' | 'libraries'>('components');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('All');
  const [copiedHeader, setCopiedHeader] = useState<string | null>(null);

  const filteredLibs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return PREINSTALLED_LIBRARIES.filter((lib) => {
      const catMatch = category === 'All' || lib.category === category;
      const textMatch =
        !q ||
        lib.header.toLowerCase().includes(q) ||
        lib.purpose.toLowerCase().includes(q) ||
        lib.linkerFlag.toLowerCase().includes(q);
      return catMatch && textMatch;
    });
  }, [search, category]);

  if (!open) return null;

  const systemComponents = [
    {
      name: 'Compiler Engine',
      config:
        compiler === 'tcc'
          ? 'TinyCC (Instant <100ms mode)'
          : `GCC (${compiler.toUpperCase()}) with -Wall -Wextra`,
      status: wsConnected ? 'Connected' : 'Standby',
      ok: wsConnected,
      usage: telemetry ? `Last compile: ${telemetry.compileMs}ms` : 'Idle',
    },
    {
      name: 'Sandbox Isolation',
      config: 'Alpine Docker, --network=none, --read-only, --cap-drop=ALL, nobody, 16MB tmpfs, seccomp',
      status: 'Enforced',
      ok: true,
      usage: telemetry ? `Peak RAM: ${telemetry.peakRamMb.toFixed(1)} / 64 MB` : '0 / 64 MB',
    },
    {
      name: 'Timeout Guard',
      config: `Compile: 5.0s | Exec: ${timeoutSec.toFixed(1)}s | Stdin Idle: 30.0s | PGID SIGKILL`,
      status: 'Armed',
      ok: true,
      usage: telemetry ? `Last run: ${telemetry.runMs}ms` : 'Idle',
    },
    {
      name: 'Output Flood Limiter',
      config: '64 KB combined stdout/stderr cap, 8 KB / 100ms burst throttle',
      status: 'Active',
      ok: true,
      usage: telemetry ? `${(telemetry.outputBytes / 1024).toFixed(1)} / 64.0 KB` : '0 / 64.0 KB',
    },
    {
      name: 'GPU WebGL Renderer',
      config: 'xterm.js GPU-offloaded terminal + CSS transform/opacity compositing',
      status: rendererMode,
      ok: rendererMode.includes('WebGL'),
      usage: '60 FPS',
    },
    {
      name: 'File System Mode',
      config:
        fsMode === 'local-fs'
          ? 'Browser File System Access API (Direct Disk R/W)'
          : 'IndexedDB Virtual File System + ZIP Import/Export',
      status: fsMode === 'local-fs' ? 'Local Disk' : 'VFS Persisted',
      ok: true,
      usage: 'Multi-file -I.',
    },
  ];

  const handleCopyInclude = (header: string) => {
    navigator.clipboard.writeText(`#include <${header}>`);
    setCopiedHeader(header);
    setTimeout(() => setCopiedHeader(null), 1500);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-5xl max-h-[85vh] bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-2xl flex flex-col overflow-hidden gpu-transition">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-semibold">LiteC Architecture &amp; Libraries</h2>
            <div className="flex items-center bg-zinc-100 dark:bg-zinc-800 p-0.5 rounded-lg text-xs">
              <button
                onClick={() => setTab('components')}
                className={`px-3 py-1 rounded-md font-medium flex items-center gap-1.5 gpu-transition ${
                  tab === 'components'
                    ? 'bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-sm'
                    : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 text-amber-500" />
                System Components
              </button>
              <button
                onClick={() => setTab('libraries')}
                className={`px-3 py-1 rounded-md font-medium flex items-center gap-1.5 gpu-transition ${
                  tab === 'libraries'
                    ? 'bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-sm'
                    : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5 text-sky-500" />
                Pre-Installed Libraries ({PREINSTALLED_LIBRARIES.length})
              </button>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'components' ? (
            <div className="overflow-x-auto border border-zinc-200 dark:border-zinc-800 rounded-lg">
              <table className="w-full text-left text-xs">
                <thead className="bg-zinc-50 dark:bg-zinc-950/60 text-zinc-500 dark:text-zinc-400 uppercase text-[11px]">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Module</th>
                    <th className="px-4 py-2.5 font-semibold">Active Configuration</th>
                    <th className="px-4 py-2.5 font-semibold">Status</th>
                    <th className="px-4 py-2.5 font-semibold">Live Resource Usage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                  {systemComponents.map((c) => (
                    <tr key={c.name} className="hover:bg-zinc-50/70 dark:hover:bg-zinc-800/40">
                      <td className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                        {c.name}
                      </td>
                      <td className="px-4 py-3 text-zinc-600 dark:text-zinc-300 font-mono text-[11px]">
                        {c.config}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium ${
                            c.ok
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                              : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {c.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                        {c.usage}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Filter bar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search header, purpose, or linker flag..."
                    className="w-full h-8 pl-8 pr-3 text-xs rounded-lg bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 focus:outline-none focus:ring-1 focus:ring-amber-500"
                  />
                </div>
                <div className="flex items-center gap-1">
                  {['All', 'Standard C', 'System & Concurrency', 'Extended Utility'].map((cat) => (
                    <button
                      key={cat}
                      onClick={() => setCategory(cat)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium gpu-transition ${
                        category === cat
                          ? 'bg-amber-500 text-zinc-950'
                          : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {/* Libraries Table */}
              <div className="overflow-x-auto border border-zinc-200 dark:border-zinc-800 rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-50 dark:bg-zinc-950/60 text-zinc-500 dark:text-zinc-400 uppercase text-[11px]">
                    <tr>
                      <th className="px-3 py-2.5 font-semibold">Header</th>
                      <th className="px-3 py-2.5 font-semibold">Category</th>
                      <th className="px-3 py-2.5 font-semibold">Purpose</th>
                      <th className="px-3 py-2.5 font-semibold">Linker Flag</th>
                      <th className="px-3 py-2.5 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                    {filteredLibs.map((lib) => (
                      <tr key={lib.header} className="hover:bg-zinc-50/70 dark:hover:bg-zinc-800/40">
                        <td className="px-3 py-2.5 font-mono font-semibold text-sky-600 dark:text-sky-400 whitespace-nowrap">
                          &lt;{lib.header}&gt;
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-zinc-500 dark:text-zinc-400">
                          {lib.category}
                        </td>
                        <td className="px-3 py-2.5 text-zinc-700 dark:text-zinc-300">
                          {lib.purpose}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-mono text-[11px]">
                            {lib.linkerFlag}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              onClick={() => handleCopyInclude(lib.header)}
                              className="px-2 py-1 rounded bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-[11px] font-medium inline-flex items-center gap-1"
                            >
                              {copiedHeader === lib.header ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-500" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  Copy #include
                                </>
                              )}
                            </button>
                            <button
                              onClick={() => {
                                onLoadSample(lib.header, lib.sampleCode);
                                onClose();
                              }}
                              className="px-2 py-1 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 hover:bg-amber-500/25 text-[11px] font-medium inline-flex items-center gap-1"
                            >
                              <Code2 className="w-3 h-3" />
                              Load Sample
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
