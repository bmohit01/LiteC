import React from 'react';
import { StepForward, CornerDownRight, FastForward, Square, Sparkles } from 'lucide-react';
import { StepState } from '../types/voltc';

interface StepPanelProps {
  stepState: StepState;
  onNext: () => void;
  onStepInto: () => void;
  onContinue: () => void;
  onStop: () => void;
}

export const StepPanel: React.FC<StepPanelProps> = ({
  stepState,
  onNext,
  onStepInto,
  onContinue,
  onStop,
}) => {
  return (
    <div className="bg-sky-500/10 border-t border-sky-500/30 px-3 py-2 flex flex-col gap-1.5 shrink-0">
      {/* Controls & Current Location */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-500/20 text-sky-600 dark:text-sky-300 font-semibold">
            <Sparkles className="w-3.5 h-3.5" />
            Step-by-Step
          </span>
          <span className="font-mono text-[11px] text-zinc-700 dark:text-zinc-200">
            {stepState.file}:{stepState.line} <span className="opacity-60">({stepState.function}())</span>
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={onNext}
            title="Execute current line and move to next"
            className="h-7 px-2.5 rounded bg-sky-500 hover:bg-sky-400 text-zinc-950 font-semibold text-xs flex items-center gap-1 gpu-transition"
          >
            <StepForward className="w-3.5 h-3.5" />
            Next Line
          </button>
          <button
            onClick={onStepInto}
            title="Step into function call"
            className="h-7 px-2.5 rounded bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-xs font-medium flex items-center gap-1 gpu-transition"
          >
            <CornerDownRight className="w-3.5 h-3.5" />
            Step Into
          </button>
          <button
            onClick={onContinue}
            title="Run to completion"
            className="h-7 px-2.5 rounded bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-xs font-medium flex items-center gap-1 gpu-transition"
          >
            <FastForward className="w-3.5 h-3.5" />
            Continue
          </button>
          <button
            onClick={onStop}
            title="Stop stepping"
            className="h-7 px-2 rounded bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium flex items-center gap-1 gpu-transition"
          >
            <Square className="w-3 h-3 fill-current" />
            Stop
          </button>
        </div>
      </div>

      {/* Plain-English Execution Explanation */}
      <div className="text-xs text-zinc-800 dark:text-zinc-100 bg-white/70 dark:bg-zinc-900/70 rounded px-2.5 py-1 border border-sky-500/20">
        <span className="font-semibold text-sky-600 dark:text-sky-400 mr-1.5">Explanation:</span>
        <span>{stepState.explanation}</span>
      </div>

      {/* Live Variables */}
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className="font-semibold text-zinc-500 dark:text-zinc-400 mr-1">Variables:</span>
        {stepState.locals.length === 0 ? (
          <span className="text-zinc-500 italic">none in scope</span>
        ) : (
          stepState.locals.map((v) => (
            <span
              key={v.name}
              className="px-2 py-0.5 rounded bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 font-mono"
            >
              <span className="text-amber-600 dark:text-amber-400">{v.name}</span>
              <span className="opacity-50"> = </span>
              <span className="text-emerald-600 dark:text-emerald-400">{v.value}</span>
            </span>
          ))
        )}
      </div>
    </div>
  );
};
