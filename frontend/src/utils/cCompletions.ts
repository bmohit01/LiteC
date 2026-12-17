import {
  Completion,
  CompletionContext,
  CompletionResult,
  snippetCompletion,
} from '@codemirror/autocomplete';

const C_KEYWORDS: Completion[] = [
  'int', 'char', 'float', 'double', 'void', 'long', 'short', 'unsigned',
  'signed', 'const', 'static', 'extern', 'volatile', 'register', 'inline',
  'struct', 'union', 'enum', 'typedef', 'sizeof', 'return', 'if', 'else',
  'for', 'while', 'do', 'switch', 'case', 'break', 'continue', 'default',
  'goto', 'NULL', 'true', 'false', 'bool', 'size_t', 'FILE',
].map((kw) => ({ label: kw, type: 'keyword', detail: 'keyword', boost: 2 }));

const C_STDLIB: Completion[] = [
  snippetCompletion('printf("${1:%s\\n}"${2});', {
    label: 'printf',
    type: 'function',
    detail: '(const char *fmt, ...)',
    info: 'Print formatted output to stdout',
    boost: 5,
  }),
  snippetCompletion('scanf("${1:%d}", &${2:var});', {
    label: 'scanf',
    type: 'function',
    detail: '(const char *fmt, ...)',
    info: 'Read formatted input from stdin',
    boost: 5,
  }),
  snippetCompletion('fgets(${1:buf}, sizeof(${1:buf}), ${2:stdin});', {
    label: 'fgets',
    type: 'function',
    detail: '(char *s, int size, FILE *stream)',
    info: 'Read a line safely from stream',
  }),
  snippetCompletion('fopen("${1:file.txt}", "${2:r}")', {
    label: 'fopen',
    type: 'function',
    detail: '(const char *path, const char *mode)',
    info: 'Open a file stream ("r", "w", "a", "rb", "wb")',
  }),
  snippetCompletion('fclose(${1:fp});', {
    label: 'fclose',
    type: 'function',
    detail: '(FILE *stream)',
    info: 'Close an open file stream',
  }),
  snippetCompletion('fprintf(${1:fp}, "${2:%s\\n}"${3});', {
    label: 'fprintf',
    type: 'function',
    detail: '(FILE *stream, const char *fmt, ...)',
    info: 'Write formatted output to a file stream',
  }),
  snippetCompletion('fscanf(${1:fp}, "${2:%d}", &${3:var})', {
    label: 'fscanf',
    type: 'function',
    detail: '(FILE *stream, const char *fmt, ...)',
    info: 'Read formatted input from a file stream',
  }),
  snippetCompletion('malloc(${1:size})', {
    label: 'malloc',
    type: 'function',
    detail: '(size_t size)',
    info: 'Allocate uninitialized heap memory',
  }),
  snippetCompletion('calloc(${1:count}, sizeof(${2:int}))', {
    label: 'calloc',
    type: 'function',
    detail: '(size_t nmemb, size_t size)',
    info: 'Allocate zero-initialized heap memory',
  }),
  snippetCompletion('realloc(${1:ptr}, ${2:new_size})', {
    label: 'realloc',
    type: 'function',
    detail: '(void *ptr, size_t size)',
    info: 'Resize allocated heap memory',
  }),
  snippetCompletion('free(${1:ptr});', {
    label: 'free',
    type: 'function',
    detail: '(void *ptr)',
    info: 'Free allocated heap memory',
  }),
  { label: 'strlen', type: 'function', detail: '(const char *s)' },
  { label: 'strcpy', type: 'function', detail: '(char *dst, const char *src)' },
  { label: 'strcmp', type: 'function', detail: '(const char *a, const char *b)' },
  { label: 'strcat', type: 'function', detail: '(char *dst, const char *src)' },
  { label: 'memcpy', type: 'function', detail: '(void *dst, const void *src, size_t n)' },
  { label: 'memset', type: 'function', detail: '(void *s, int c, size_t n)' },
  { label: 'sqrt', type: 'function', detail: '(double x)' },
  { label: 'pow', type: 'function', detail: '(double base, double exp)' },
  { label: 'abs', type: 'function', detail: '(int x)' },
  { label: 'fabs', type: 'function', detail: '(double x)' },
  { label: 'atoi', type: 'function', detail: '(const char *nptr)' },
  { label: 'exit', type: 'function', detail: '(int status)' },
  { label: 'puts', type: 'function', detail: '(const char *s)' },
  { label: 'getchar', type: 'function', detail: '(void)' },
  { label: 'putchar', type: 'function', detail: '(int c)' },
];

const C_SNIPPETS: Completion[] = [
  snippetCompletion('int main(void) {\n    ${1}\n    return 0;\n}', {
    label: 'main',
    type: 'snippet',
    detail: 'C entry point',
    boost: 6,
  }),
  snippetCompletion('for (int ${1:i} = 0; ${1:i} < ${2:n}; ${1:i}++) {\n    ${3}\n}', {
    label: 'for',
    type: 'snippet',
    detail: 'for loop',
    boost: 4,
  }),
  snippetCompletion('while (${1:cond}) {\n    ${2}\n}', {
    label: 'while',
    type: 'snippet',
    detail: 'while loop',
    boost: 4,
  }),
  snippetCompletion('if (${1:cond}) {\n    ${2}\n}', {
    label: 'if',
    type: 'snippet',
    detail: 'if block',
    boost: 4,
  }),
  snippetCompletion('typedef struct ${1:Name} {\n    ${2:int val;}\n} ${1:Name};', {
    label: 'typedef struct',
    type: 'snippet',
    detail: 'struct definition',
  }),
  snippetCompletion('#include <${1:stdio.h}>', {
    label: '#include',
    type: 'keyword',
    detail: 'include header',
    boost: 5,
  }),
];

const C_HEADERS = [
  'stdio.h', 'stdlib.h', 'string.h', 'math.h', 'ctype.h', 'time.h',
  'stdbool.h', 'stdint.h', 'limits.h', 'float.h', 'errno.h', 'assert.h',
  'pthread.h', 'unistd.h', 'fcntl.h', 'signal.h', 'zlib.h', 'sqlite3.h',
];

const VAR_NAME_SUGGESTIONS: Record<string, string[]> = {
  int: ['count', 'index', 'sum', 'total', 'n', 'i', 'j', 'k', 'temp', 'result', 'flag', 'size'],
  float: ['avg', 'total', 'ratio', 'val', 'result', 'temp', 'rate', 'sum'],
  double: ['avg', 'total', 'dist', 'val', 'result', 'temp', 'sum', 'area'],
  char: ['ch', 'c', 'buf', 'str', 'name', 'line', 'choice', 'key'],
  bool: ['found', 'valid', 'done', 'ok', 'is_ready', 'has_cycle'],
  FILE: ['fp', 'in_file', 'out_file', 'file'],
  size_t: ['len', 'size', 'cap', 'count', 'idx'],
  ptr: ['ptr', 'head', 'tail', 'curr', 'next', 'prev', 'node', 'arr'],
};

const KEYWORD_SET = new Set(C_KEYWORDS.map((k) => k.label));
const STDLIB_SET = new Set(C_STDLIB.map((k) => k.label));

function extractDeclaredSymbols(docText: string): Map<string, Completion> {
  const symbols = new Map<string, Completion>();

  // Match function definitions/declarations: e.g. float cur(int v, int r)
  const fnRegex = /\b(int|float|double|char|void|long|short|bool|size_t|unsigned\s+int)\s+\**\s*([a-zA-Z_]\w*)\s*\(/g;
  for (const m of docText.matchAll(fnRegex)) {
    const typeName = m[1];
    const fnName = m[2];
    if (!KEYWORD_SET.has(fnName) && !STDLIB_SET.has(fnName)) {
      symbols.set(fnName, {
        label: fnName,
        type: 'function',
        detail: `${typeName} fn(...)`,
        boost: 8,
      });
    }
  }

  // Match variable declarations: e.g. int n, v, c, tr = 0; or FILE *fp;
  const varLineRegex = /\b(int|float|double|char|long|short|bool|size_t|FILE|unsigned\s+int)\b([^;{}\n()]+);/g;
  for (const m of docText.matchAll(varLineRegex)) {
    const baseType = m[1].trim();
    const rest = m[2];
    const parts = rest.split(',');
    for (const part of parts) {
      const cleaned = part.split('=')[0].trim();
      const nameMatch = cleaned.match(/\*?\s*([a-zA-Z_]\w*)(?:\s*\[[^\]]*\])?$/);
      if (nameMatch) {
        const varName = nameMatch[1];
        if (!KEYWORD_SET.has(varName) && !STDLIB_SET.has(varName) && !symbols.has(varName)) {
          const isPtr = cleaned.includes('*');
          symbols.set(varName, {
            label: varName,
            type: 'variable',
            detail: isPtr ? `${baseType}*` : baseType,
            boost: 9,
          });
        }
      }
    }
  }

  return symbols;
}

export function cCompletionSource(context: CompletionContext): CompletionResult | null {
  // 1. Header names inside #include <...> or #include "..."
  const incMatch = context.matchBefore(/#\s*include\s*[<"][a-zA-Z0-9_./-]*/);
  if (incMatch) {
    const afterBracket = incMatch.text.replace(/^#\s*include\s*[<"]/, '');
    const from = incMatch.to - afterBracket.length;
    return {
      from,
      options: C_HEADERS.map((h) => ({ label: h, type: 'text', detail: 'C header' })),
    };
  }

  // 2. Preprocessor directives (#include, #define, ...)
  const hashMatch = context.matchBefore(/#[a-zA-Z]*/);
  if (hashMatch) {
    return {
      from: hashMatch.from,
      options: [
        snippetCompletion('#include <${1:stdio.h}>', { label: '#include', type: 'keyword', boost: 5 }),
        snippetCompletion('#define ${1:NAME} ${2:VALUE}', { label: '#define', type: 'keyword', boost: 4 }),
        { label: '#ifndef', type: 'keyword' },
        { label: '#ifdef', type: 'keyword' },
        { label: '#endif', type: 'keyword' },
      ],
    };
  }

  const docText = context.state.doc.toString();
  const declared = extractDeclaredSymbols(docText);

  // 3. Variable name recommendations right after typing a C type (e.g. "int ", "float ", "FILE *")
  const typeDeclMatch = context.matchBefore(/\b(int|float|double|char|bool|FILE|size_t)\s+\*?[a-zA-Z_]*$/);
  if (typeDeclMatch) {
    const baseType = typeDeclMatch.text.match(/^(int|float|double|char|bool|FILE|size_t)/)?.[1] || 'int';
    const isPtr = typeDeclMatch.text.includes('*');
    const suggestions = isPtr && baseType !== 'FILE'
      ? VAR_NAME_SUGGESTIONS.ptr
      : (VAR_NAME_SUGGESTIONS[baseType] || VAR_NAME_SUGGESTIONS.int);
    const typedPrefix = typeDeclMatch.text.match(/[a-zA-Z_]\w*$/)?.[0] || '';
    const from = typeDeclMatch.to - typedPrefix.length;

    return {
      from,
      options: suggestions.map((name, idx) => ({
        label: name,
        type: 'variable',
        detail: `suggested ${baseType}${isPtr ? '*' : ''} name`,
        boost: 10 - idx * 0.1,
      })),
      validFor: /^\w*$/,
    };
  }

  // 4. Next-word guessing right after "return "
  const returnMatch = context.matchBefore(/\breturn\s+[a-zA-Z0-9_]*$/);
  if (returnMatch) {
    const typed = returnMatch.text.replace(/^return\s+/, '');
    const from = returnMatch.to - typed.length;
    const retOpts: Completion[] = [
      { label: '0;', type: 'constant', detail: 'success exit', boost: 10 },
      { label: '1;', type: 'constant', detail: 'error exit', boost: 9 },
      { label: '-1;', type: 'constant', detail: 'failure code', boost: 8 },
      { label: 'NULL;', type: 'constant', detail: 'null pointer', boost: 7 },
      ...Array.from(declared.values()),
    ];
    return { from, options: retOpts, validFor: /^[\w;-]*$/ };
  }

  // 5. General word completion: declared variables + functions + snippets + stdlib + keywords + doc words
  const word = context.matchBefore(/[a-zA-Z_]\w*/);
  if (!word || (word.from === word.to && !context.explicit)) return null;

  const docWords: Completion[] = [];
  const seen = new Set<string>(declared.keys());
  for (const m of docText.matchAll(/\b[a-zA-Z_]\w{1,}\b/g)) {
    const w = m[0];
    if (w !== word.text && !seen.has(w) && !KEYWORD_SET.has(w) && !STDLIB_SET.has(w)) {
      seen.add(w);
      docWords.push({ label: w, type: 'text', detail: 'symbol', boost: 1 });
    }
  }

  return {
    from: word.from,
    options: [
      ...Array.from(declared.values()),
      ...C_SNIPPETS,
      ...C_STDLIB,
      ...C_KEYWORDS,
      ...docWords,
    ],
    validFor: /^\w*$/,
  };
}
