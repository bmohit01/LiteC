import React from 'react';
import {
  StepForward,
  CornerDownRight,
  FastForward,
  Square,
  Repeat,
  Clock,
  HardDrive,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import { LocalVar, StepState, Telemetry } from '../types/voltc';
import { ComplexityReport } from '../utils/complexityAnalyzer';

export interface StepTraceEntry {
  stepNum: number;
  file: string;
  line: number;
  func: string;
  codeLine: string;
  explanation: string;
  locals: LocalVar[];
  changes: { name: string; prev: string | null; next: string }[];
}

interface StepTraceTabProps {
  activeStep: StepState | null;
  history: StepTraceEntry[];
  loopCounts: Record<string, number>;
  finished: boolean;
  telemetry: Telemetry | null;
  complexity: ComplexityReport | null;
  onStartStep: () => void;
  onNext: () => void;
  onStepInto: () => void;
  onContinue: () => void;
  onStop: () => void;
}

export const StepTraceTab: React.FC<StepTraceTabProps> = ({
  activeStep,
  history,
  loopCounts,
  finished,
  telemetry,
  complexity,
  onStartStep,
  onNext,
  onStepInto,
  onContinue,
  onStop,
}) => {
  const totalLoopIterations = Object.values(loopCounts).reduce((a, b) => a + b, 0);
  const loopEntries = Object.entries(loopCounts);

  return (
    <div className="h-full flex flex-col bg-white dark:bg-zinc-950 overflow-hidden">
      {/* Top Controls Bar */}
      <div className="px-3 py-1.5 bg-zinc-50 dark:bg-zinc-900/90 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 text-xs">
          {activeStep ? (
            <>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-500/15 text-sky-600 dark:text-sky-300 font-semibold">
                <Sparkles className="w-3 h-3" />
                Paused at {activeStep.file}:{activeStep.line} ({activeStep.function}())
              </span>
            </>
          ) : finished ? (
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
              Execution Trace Complete ({history.length} steps)
            </span>
          ) : (
            <span className="text-zinc-500 dark:text-zinc-400">
              Click <b>Step &amp; Explain</b> to trace variable changes, loop iterations, and Big-O complexity.
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {activeStep ? (
            <>
              <button
                onClick={onNext}
                className="h-7 px-2.5 rounded bg-sky-500 hover:bg-sky-400 text-zinc-950 font-semibold text-xs flex items-center gap-1 gpu-transition"
              >
                <StepForward className="w-3.5 h-3.5" />
                Next Line
              </button>
              <button
                onClick={onStepInto}
                className="h-7 px-2.5 rounded bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-xs font-medium flex items-center gap-1 gpu-transition"
              >
                <CornerDownRight className="w-3.5 h-3.5" />
                Step Into
              </button>
              <button
                onClick={onContinue}
                className="h-7 px-2.5 rounded bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-xs font-medium flex items-center gap-1 gpu-transition"
              >
                <FastForward className="w-3.5 h-3.5" />
                Continue
              </button>
              <button
                onClick={onStop}
                className="h-7 px-2 rounded bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium flex items-center gap-1 gpu-transition"
              >
                <Square className="w-3 h-3 fill-current" />
                Stop
              </button>
            </>
          ) : (
            <button
              onClick={onStartStep}
              className="h-7 px-2.5 rounded bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-600 dark:text-sky-300 font-semibold text-xs flex items-center gap-1"
            >
              <StepForward className="w-3.5 h-3.5" />
              Start Step Trace
            </button>
          )}
        </div>
      </div>

      {/* Main Scrollable Trace Area */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {/* Loop Iteration Counter Strip */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 font-semibold">
            <Repeat className="w-3.5 h-3.5" />
            Total Loop Iterations: {totalLoopIterations}
          </span>
          {loopEntries.map(([loc, count]) => (
            <span
              key={loc}
              className="px-2 py-1 rounded-md bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 font-mono text-[11px]"
            >
              {loc}: <strong className="text-sky-500">{count}</strong>x
            </span>
          ))}
        </div>

        {/* Final Time & Space Complexity Summary (shown when execution finishes) */}
        {finished && complexity && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <div className="p-3 rounded-lg bg-sky-500/10 border border-sky-500/30">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-sky-600 dark:text-sky-400 flex items-center gap-1.5">
                  <Clock className="w-4 h-4" />
                  Time Complexity
                </span>
                <span className="text-sm font-mono font-bold text-sky-700 dark:text-sky-300">
                  {complexity.timeComplexity}
                </span>
              </div>
              <p className="text-[11px] text-zinc-600 dark:text-zinc-300 mt-1">
                {complexity.timeReason} ({history.length} steps, {totalLoopIterations} loop iterations
                {telemetry ? `, ${telemetry.runMs}ms` : ''})
              </p>
            </div>

            <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                  <HardDrive className="w-4 h-4" />
                  Space Complexity
                </span>
                <span className="text-sm font-mono font-bold text-emerald-700 dark:text-emerald-300">
                  {complexity.spaceComplexity}
                </span>
              </div>
              <p className="text-[11px] text-zinc-600 dark:text-zinc-300 mt-1">
                {complexity.spaceReason}
              </p>
            </div>
          </div>
        )}

        {/* Step-by-Step Variable Change Table */}
        {history.length > 0 && (
          <div className="border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-50 dark:bg-zinc-900 text-zinc-500 dark:text-zinc-400 text-[11px] uppercase">
                <tr>
                  <th className="px-3 py-2 font-semibold w-14">Step</th>
                  <th className="px-3 py-2 font-semibold w-20">Line</th>
                  <th className="px-3 py-2 font-semibold">Statement &amp; Explanation</th>
                  <th className="px-3 py-2 font-semibold">Variable Changes / Values</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {[...history].reverse().map((item) => (
                  <tr key={item.stepNum} className="hover:bg-zinc-50/70 dark:hover:bg-zinc-900/50 align-top">
                    <td className="px-3 py-2 font-mono text-zinc-500">#{item.stepNum}</td>
                    <td className="px-3 py-2 font-mono text-sky-600 dark:text-sky-400 whitespace-nowrap">
                      L{item.line}
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-mono text-[11px] text-zinc-900 dark:text-zinc-100">
                        {item.codeLine || '{}'}
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                        {item.explanation}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-1.5">
                        {item.changes.length > 0 ? (
                          item.changes.map((c) => (
                            <span
                              key={c.name}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 font-mono text-[11px]"
                            >
                              <span className="font-semibold text-amber-700 dark:text-amber-300">{c.name}:</span>
                              {c.prev !== null && (
                                <>
                                  <span className="opacity-60 line-through">{c.prev}</span>
                                  <ArrowRight className="w-2.5 h-2.5 opacity-60" />
                                </>
                              )}
                              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{c.next}</span>
                            </span>
                          ))
                        ) : (
                          item.locals.map((v) => (
                            <span
                              key={v.name}
                              className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 font-mono text-[11px] text-zinc-500"
                            >
                              {v.name}={v.value}
                            </span>
                          ))
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
