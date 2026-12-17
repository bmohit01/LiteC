export interface ComplexityReport {
  timeComplexity: string;
  timeReason: string;
  spaceComplexity: string;
  spaceReason: string;
}

/**
 * Estimates Time & Space complexity of C source code offline using loop nesting,
 * logarithmic step detection (i *= 2 / i /= 2), recursion, and array/malloc usage.
 */
export function estimateComplexity(code: string): ComplexityReport {
  const lines = code.split(/\r?\n/);
  let braceDepth = 0;
  const loopDepths: number[] = [];
  let maxLoopNesting = 0;
  let hasLogLoop = false;

  for (const raw of lines) {
    const line = raw.replace(/\/\/.*$/, '').trim();
    if (!line) continue;

    const isLoop = /\b(for|while)\s*\(/.test(line);
    if (isLoop) {
      loopDepths.push(braceDepth);
      if (loopDepths.length > maxLoopNesting) {
        maxLoopNesting = loopDepths.length;
      }
      if (/(\*=|\/=|>>=|<<=)/.test(line)) {
        hasLogLoop = true;
      }
    }

    for (const ch of line) {
      if (ch === '{') braceDepth++;
      else if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
        while (loopDepths.length > 0 && loopDepths[loopDepths.length - 1] >= braceDepth) {
          loopDepths.pop();
        }
      }
    }
  }

  // Detect recursion (function calling itself)
  let hasRecursion = false;
  let branchingRecursion = false;
  const fnRegex = /\b(?:int|float|double|char|void|long|short|bool|size_t)\s+\**\s*([a-zA-Z_]\w*)\s*\([^)]*\)\s*\{/g;
  for (const m of code.matchAll(fnRegex)) {
    const fnName = m[1];
    if (fnName === 'main') continue;
    const bodyStart = (m.index ?? 0) + m[0].length;
    const snippet = code.slice(bodyStart, bodyStart + 600);
    const calls = snippet.match(new RegExp(`\\b${fnName}\\s*\\(`, 'g')) || [];
    if (calls.length >= 2) branchingRecursion = true;
    else if (calls.length === 1) hasRecursion = true;
  }

  let timeComplexity = 'O(1)';
  let timeReason = 'No loops or recursion detected (constant-time statements).';

  if (branchingRecursion) {
    timeComplexity = 'O(2^n)';
    timeReason = 'Branching recursive calls detected.';
  } else if (maxLoopNesting >= 3) {
    timeComplexity = `O(n^${maxLoopNesting})`;
    timeReason = `${maxLoopNesting} levels of nested loops detected.`;
  } else if (maxLoopNesting === 2) {
    timeComplexity = hasLogLoop ? 'O(n log n)' : 'O(n^2)';
    timeReason = hasLogLoop
      ? 'Nested loop with multiplicative/divisive step detected.'
      : '2 levels of nested loops detected.';
  } else if (maxLoopNesting === 1) {
    timeComplexity = hasLogLoop ? 'O(log n)' : 'O(n)';
    timeReason = hasLogLoop
      ? 'Single loop with logarithmic (*= or /=) step detected.'
      : 'Single loop iterating linearly.';
  } else if (hasRecursion) {
    timeComplexity = 'O(n)';
    timeReason = 'Linear recursive function call detected.';
  }

  // Space complexity
  const has2DArray = /\b[a-zA-Z_]\w*\s*\[[^\]]+\]\s*\[[^\]]+\]/.test(code);
  const has1DArray = /\b[a-zA-Z_]\w*\s*\[[^\]]+\]/.test(code);
  const hasMalloc = /\b(malloc|calloc|realloc)\s*\(/.test(code);

  let spaceComplexity = 'O(1)';
  let spaceReason = 'Only fixed-size scalar local variables used.';

  if (has2DArray) {
    spaceComplexity = 'O(n * m)';
    spaceReason = '2D array / matrix allocation detected.';
  } else if (has1DArray || hasMalloc) {
    spaceComplexity = 'O(n)';
    spaceReason = hasMalloc
      ? 'Dynamic heap allocation (malloc/calloc) detected.'
      : '1D array allocation detected.';
  } else if (hasRecursion || branchingRecursion) {
    spaceComplexity = 'O(n)';
    spaceReason = 'Recursive call stack frames scale with input depth.';
  }

  return { timeComplexity, timeReason, spaceComplexity, spaceReason };
}
