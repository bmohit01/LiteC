import { CompilerDiagnostic } from '../types/voltc';

export interface QuickFix {
  id: string;
  title: string;
  line: number;
  apply: (lines: string[]) => string[];
}

const FUNC_TO_HEADER: Record<string, string> = {
  printf: 'stdio.h',
  scanf: 'stdio.h',
  fgets: 'stdio.h',
  puts: 'stdio.h',
  getchar: 'stdio.h',
  malloc: 'stdlib.h',
  calloc: 'stdlib.h',
  realloc: 'stdlib.h',
  free: 'stdlib.h',
  atoi: 'stdlib.h',
  exit: 'stdlib.h',
  strlen: 'string.h',
  strcpy: 'string.h',
  strcmp: 'string.h',
  strcat: 'string.h',
  memcpy: 'string.h',
  memset: 'string.h',
  sqrt: 'math.h',
  pow: 'math.h',
  sin: 'math.h',
  cos: 'math.h',
  fabs: 'math.h',
  isdigit: 'ctype.h',
  isalpha: 'ctype.h',
  toupper: 'ctype.h',
  time: 'time.h',
  assert: 'assert.h',
};

const TYPO_MAP: Record<string, string> = {
  prinf: 'printf',
  pritnf: 'printf',
  scnaf: 'scanf',
  sacnf: 'scanf',
  retrun: 'return',
  reutrn: 'return',
  viod: 'void',
  mian: 'main',
  inlcude: 'include',
};

export function computeQuickFixes(
  code: string,
  diagnostics: CompilerDiagnostic[],
  activePath: string
): QuickFix[] {
  const fileDiags = diagnostics.filter(
    (d) =>
      d.file === activePath ||
      activePath.endsWith('/' + d.file) ||
      d.file.endsWith('/' + activePath)
  );
  if (fileDiags.length === 0) return [];

  const fixes: QuickFix[] = [];
  const seenIds = new Set<string>();
  const lines = code.split(/\r?\n/);

  const addFix = (fix: QuickFix) => {
    if (!seenIds.has(fix.id)) {
      seenIds.add(fix.id);
      fixes.push(fix);
    }
  };

  for (const d of fileDiags) {
    const msg = d.message;
    const lineIdx = Math.max(0, Math.min(d.line - 1, lines.length - 1));

    // 1. Missing semicolon: "expected ';' before ..."
    if (msg.includes("expected ';'") || msg.includes("expected ',' or ';'")) {
      // Usually the missing ';' is at the end of the previous non-empty line
      let targetIdx = lineIdx;
      if (msg.includes("before '}'")) {
        for (let i = lineIdx - 1; i >= 0; i--) {
          if (lines[i].trim() !== '') {
            targetIdx = i;
            break;
          }
        }
      } else if (lineIdx > 0 && !lines[lineIdx].trim().startsWith(';')) {
        // Check if previous line lacks ';'
        for (let i = lineIdx - 1; i >= 0; i--) {
          const t = lines[i].trim();
          if (t !== '' && !t.startsWith('//') && !t.startsWith('#')) {
            if (!t.endsWith(';') && !t.endsWith('{') && !t.endsWith('}')) {
              targetIdx = i;
            }
            break;
          }
        }
      }

      const idxCopy = targetIdx;
      addFix({
        id: `semi-${idxCopy}`,
        title: `Add missing ';' on line ${idxCopy + 1}`,
        line: idxCopy + 1,
        apply: (ls) => {
          const next = [...ls];
          const raw = next[idxCopy] ?? '';
          const commentIdx = raw.indexOf('//');
          if (commentIdx >= 0) {
            const before = raw.slice(0, commentIdx).trimEnd();
            const after = raw.slice(commentIdx);
            if (!before.endsWith(';')) {
              next[idxCopy] = `${before}; ${after}`;
            }
          } else if (!raw.trimEnd().endsWith(';')) {
            next[idxCopy] = raw.trimEnd() + ';';
          }
          return next;
        },
      });
    }

    // 2. Implicit declaration of standard library function -> add #include
    const implMatch = msg.match(/implicit declaration of function '([a-zA-Z0-9_]+)'/);
    if (implMatch) {
      const fn = implMatch[1];
      if (TYPO_MAP[fn]) {
        const right = TYPO_MAP[fn];
        addFix({
          id: `typo-${lineIdx}-${fn}`,
          title: `Replace typo '${fn}' with '${right}' on line ${lineIdx + 1}`,
          line: lineIdx + 1,
          apply: (ls) => {
            const next = [...ls];
            next[lineIdx] = next[lineIdx].replace(new RegExp(`\\b${fn}\\b`, 'g'), right);
            return next;
          },
        });
      } else if (FUNC_TO_HEADER[fn]) {
        const hdr = FUNC_TO_HEADER[fn];
        if (!code.includes(`<${hdr}>`) && !code.includes(`"${hdr}"`)) {
          addFix({
            id: `inc-${hdr}`,
            title: `Add #include <${hdr}> for '${fn}'`,
            line: 1,
            apply: (ls) => [`#include <${hdr}>`, ...ls],
          });
        }
      }
    }

    // 3. Common keyword/identifier typos anywhere on the line
    for (const [bad, good] of Object.entries(TYPO_MAP)) {
      if (new RegExp(`\\b${bad}\\b`).test(lines[lineIdx] || '')) {
        addFix({
          id: `typo-${lineIdx}-${bad}`,
          title: `Fix typo '${bad}' → '${good}' on line ${lineIdx + 1}`,
          line: lineIdx + 1,
          apply: (ls) => {
            const next = [...ls];
            next[lineIdx] = next[lineIdx].replace(new RegExp(`\\b${bad}\\b`, 'g'), good);
            return next;
          },
        });
      }
    }

    // 4. Missing closing brace at EOF
    if (msg.includes('expected declaration or statement at end of input')) {
      addFix({
        id: 'eof-brace',
        title: "Add missing closing '}' at end of file",
        line: lines.length,
        apply: (ls) => [...ls, '}'],
      });
    }

    // 5. Malformed #include without <...> or "..." (e.g. #include stdio.h)
    if (msg.includes('#include expects "FILENAME" or <FILENAME>')) {
      const rawLine = lines[lineIdx] || '';
      const bareMatch = rawLine.match(/^\s*#\s*include\s+([a-zA-Z0-9_./\\-]+\.h)\s*$/);
      if (bareMatch) {
        const hdr = bareMatch[1];
        addFix({
          id: `inc-wrap-${lineIdx}`,
          title: `Wrap '${hdr}' in <${hdr}> on line ${lineIdx + 1}`,
          line: lineIdx + 1,
          apply: (ls) => {
            const next = [...ls];
            next[lineIdx] = `#include <${hdr}>`;
            return next;
          },
        });
      }
    }
  }

  return fixes;
}

export function applyQuickFixes(code: string, fixes: QuickFix[]): string {
  let lines = code.split(/\r?\n/);
  for (const fix of fixes) {
    lines = fix.apply(lines);
  }
  return lines.join('\n');
}
