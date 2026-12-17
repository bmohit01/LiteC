import React from 'react';
import { FileText, Database } from 'lucide-react';

interface FileIconProps {
  name: string;
  className?: string;
}

export const FileIcon: React.FC<FileIconProps> = ({ name, className = '' }) => {
  const lower = name.toLowerCase();

  if (lower.endsWith('.c')) {
    return (
      <span
        className={`inline-flex items-center justify-center w-3.5 h-3.5 rounded-[3px] bg-sky-500/20 text-sky-500 dark:text-sky-400 font-mono font-bold text-[9px] leading-none shrink-0 ${className}`}
      >
        C
      </span>
    );
  }

  if (lower.endsWith('.h')) {
    return (
      <span
        className={`inline-flex items-center justify-center w-3.5 h-3.5 rounded-[3px] bg-purple-500/20 text-purple-600 dark:text-purple-400 font-mono font-bold text-[9px] leading-none shrink-0 ${className}`}
      >
        H
      </span>
    );
  }

  if (lower.endsWith('.dat') || lower.endsWith('.csv') || lower.endsWith('.json')) {
    return <Database className={`w-3.5 h-3.5 shrink-0 text-emerald-500 ${className}`} />;
  }

  return <FileText className={`w-3.5 h-3.5 shrink-0 text-zinc-400 ${className}`} />;
};
