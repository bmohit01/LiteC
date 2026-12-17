package linker

import (
	"regexp"
	"sort"
	"strings"
)

// SourceFile represents a file in the user's compilation payload.
type SourceFile struct {
	Path    string `json:"path"`
	Content string `json:"content"`
}

// LibrarySpec describes a pre-installed library and its linker requirements.
type LibrarySpec struct {
	Header   string `json:"header"`
	Flag     string `json:"flag"`
	Category string `json:"category"`
	Purpose  string `json:"purpose"`
}

var includeRegex = regexp.MustCompile(`(?m)^\s*#\s*include\s*[<"]([^>"]+)[>"]`)
var mainFuncRegex = regexp.MustCompile(`(?m)\b(?:int|void)\s+main\s*\(`)

// FilterCompilableCFiles selects .c files to compile. If multiple .c files
// define main(), only the activeFile's main() is kept (or the first main()
// file if activeFile is not a .c file with main) so unrelated entrypoints or
// test runners in the same workspace do not cause "multiple definition of main".
func FilterCompilableCFiles(cFiles []string, files []SourceFile, activeFile string) []string {
	contentByPath := make(map[string]string, len(files))
	for _, f := range files {
		clean := strings.TrimPrefix(strings.ReplaceAll(f.Path, "\\", "/"), "/")
		contentByPath[clean] = f.Content
	}

	var mainFiles []string
	for _, cf := range cFiles {
		if mainFuncRegex.MatchString(contentByPath[cf]) {
			mainFiles = append(mainFiles, cf)
		}
	}
	if len(mainFiles) <= 1 {
		return cFiles
	}

	normActive := strings.TrimPrefix(strings.ReplaceAll(activeFile, "\\", "/"), "/")
	keepMain := mainFiles[0]
	for _, mf := range mainFiles {
		if mf == normActive {
			keepMain = mf
			break
		}
	}

	// If keepMain does not include any local "..." headers, compile it standalone
	// so unrelated helper .c files from other subprojects in the folder don't interfere.
	hasLocalInclude := false
	for _, m := range includeRegex.FindAllStringSubmatch(contentByPath[keepMain], -1) {
		if len(m) >= 2 && strings.Contains(m[0], `"`) {
			if _, isStd := headerToFlags[strings.TrimSpace(m[1])]; !isStd {
				hasLocalInclude = true
				break
			}
		}
	}
	if !hasLocalInclude {
		return []string{keepMain}
	}

	filtered := make([]string, 0, len(cFiles))
	for _, cf := range cFiles {
		if mainFuncRegex.MatchString(contentByPath[cf]) && cf != keepMain {
			continue
		}
		filtered = append(filtered, cf)
	}
	return filtered
}

// headerToFlags maps #include headers to their required compiler/linker flags.
var headerToFlags = map[string][]string{
	"math.h":         {"-lm"},
	"complex.h":      {"-lm"},
	"tgmath.h":       {"-lm"},
	"pthread.h":      {"-lpthread"},
	"omp.h":          {"-fopenmp"},
	"ncurses.h":      {"-lncurses"},
	"curses.h":       {"-lncurses"},
	"zlib.h":         {"-lz"},
	"gmp.h":          {"-lgmp"},
	"sqlite3.h":      {"-lsqlite3"},
	"gsl/gsl_math.h": {"-lgsl", "-lgslcblas", "-lm"},
	"CL/cl.h":        {"-lOpenCL"},
}

// prefixToFlags handles sub-headers like gsl/gsl_linalg.h or CL/opencl.h.
var prefixToFlags = map[string][]string{
	"gsl/": {"-lgsl", "-lgslcblas", "-lm"},
	"CL/":  {"-lOpenCL"},
}

// DetectFlags scans all C/H source files for #include directives and returns
// deduplicated linker flags in deterministic order, plus matched library headers.
func DetectFlags(files []SourceFile, compiler string) (flags []string, matchedHeaders []string) {
	flagSet := make(map[string]struct{})
	headerSet := make(map[string]struct{})
	isTCC := strings.HasPrefix(strings.ToLower(compiler), "tcc")

	for _, f := range files {
		matches := includeRegex.FindAllStringSubmatch(f.Content, -1)
		for _, m := range matches {
			if len(m) < 2 {
				continue
			}
			hdr := strings.TrimSpace(m[1])
			if mapped, ok := headerToFlags[hdr]; ok {
				headerSet[hdr] = struct{}{}
				for _, fl := range mapped {
					if isTCC && fl == "-fopenmp" {
						// TinyCC does not support OpenMP; skip flag if tcc is active
						continue
					}
					flagSet[fl] = struct{}{}
				}
				continue
			}
			for prefix, mapped := range prefixToFlags {
				if strings.HasPrefix(hdr, prefix) {
					headerSet[hdr] = struct{}{}
					for _, fl := range mapped {
						flagSet[fl] = struct{}{}
					}
					break
				}
			}
		}
	}

	for fl := range flagSet {
		flags = append(flags, fl)
	}
	for hdr := range headerSet {
		matchedHeaders = append(matchedHeaders, hdr)
	}
	sort.Strings(flags)
	sort.Strings(matchedHeaders)
	return flags, matchedHeaders
}
