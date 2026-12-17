package sandbox

import (
	"bufio"
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/voltc/backend/internal/linker"
)

// LocalVar represents a live variable value during step-by-step execution.
type LocalVar struct {
	Name  string `json:"name"`
	Type  string `json:"type"`
	Value string `json:"value"`
}

// StepState describes the current paused execution line, variables, and explanation.
type StepState struct {
	File        string     `json:"file"`
	Line        int        `json:"line"`
	Function    string     `json:"function"`
	CodeLine    string     `json:"codeLine"`
	Explanation string     `json:"explanation"`
	Locals      []LocalVar `json:"locals"`
	Finished    bool       `json:"finished"`
}

// DebugCallbacks delivers step-by-step debugger events to the WebSocket handler.
type DebugCallbacks struct {
	OnOutput     func(stream string, data []byte)
	OnCompiled   func(compileMs int64, autoFlags []string, diags []CompilerDiagnostic)
	OnStep       func(state StepState)
	OnTerminated func(diag TerminationDiagnostic, telemetry Telemetry)
}

// DebugSession manages an interactive GDB/MI stepping session.
type DebugSession struct {
	cancel    context.CancelFunc
	cmdMu     sync.Mutex
	gdbStdin  io.WriteCloser
	inferiorRunning bool
}

// SendDebugCmd sends "next", "step", or "continue" to GDB.
func (d *DebugSession) SendDebugCmd(action string) error {
	d.cmdMu.Lock()
	defer d.cmdMu.Unlock()
	if d.gdbStdin == nil {
		return errors.New("debugger closed")
	}
	var miCmd string
	switch action {
	case "next":
		miCmd = "-exec-next\n"
	case "step":
		miCmd = "-exec-step\n"
	case "continue":
		miCmd = "-exec-continue\n"
	default:
		return fmt.Errorf("unknown debug action: %s", action)
	}
	d.inferiorRunning = true
	_, err := io.WriteString(d.gdbStdin, miCmd)
	return err
}

// WriteStdin forwards user input while the debugged program is running (e.g. scanf).
func (d *DebugSession) WriteStdin(data []byte) error {
	d.cmdMu.Lock()
	defer d.cmdMu.Unlock()
	if d.gdbStdin == nil {
		return errors.New("debugger closed")
	}
	_, err := d.gdbStdin.Write(data)
	return err
}

// Stop terminates the GDB session and cleans up.
func (d *DebugSession) Stop() {
	d.cmdMu.Lock()
	if d.gdbStdin != nil {
		_, _ = io.WriteString(d.gdbStdin, "-gdb-exit\n")
		_ = d.gdbStdin.Close()
		d.gdbStdin = nil
	}
	d.cmdMu.Unlock()
	if d.cancel != nil {
		d.cancel()
	}
}

// StartDebug compiles with -g -O0 and launches an interactive GDB/MI session.
func (m *Manager) StartDebug(parentCtx context.Context, req RunRequest, cb DebugCallbacks) (*DebugSession, error) {
	if len(req.Files) == 0 {
		return nil, errors.New("no source files provided")
	}

	ctx, cancel := context.WithCancel(parentCtx)
	ds := &DebugSession{cancel: cancel}

	go func() {
		defer cancel()
		m.runDebugPipeline(ctx, ds, req, cb)
	}()

	return ds, nil
}

func (m *Manager) runDebugPipeline(ctx context.Context, ds *DebugSession, req RunRequest, cb DebugCallbacks) {
	workDir, err := os.MkdirTemp("", "voltc-debug-*")
	if err != nil {
		cb.OnTerminated(TerminationDiagnostic{Code: TermSystemError, Message: err.Error()}, Telemetry{ExitCode: -1})
		return
	}
	defer os.RemoveAll(workDir)

	var cFiles []string
	includeSet := map[string]struct{}{".": {}}
	fileLines := make(map[string][]string)

	for _, f := range req.Files {
		clean := filepath.Clean(strings.ReplaceAll(f.Path, "\\", "/"))
		if clean == "." || clean == ".." || strings.HasPrefix(clean, "..") || filepath.IsAbs(clean) {
			cb.OnTerminated(TerminationDiagnostic{Code: TermSystemError, Message: "Illegal file path: " + f.Path}, Telemetry{ExitCode: -1})
			return
		}
		fullPath := filepath.Join(workDir, clean)
		_ = os.MkdirAll(filepath.Dir(fullPath), 0755)
		_ = os.WriteFile(fullPath, []byte(f.Content), 0644)

		normPath := filepath.ToSlash(clean)
		fileLines[normPath] = strings.Split(strings.ReplaceAll(f.Content, "\r\n", "\n"), "\n")

		dir := filepath.ToSlash(filepath.Dir(clean))
		if dir != "." {
			includeSet[dir] = struct{}{}
		}
		if strings.EqualFold(filepath.Ext(clean), ".c") {
			cFiles = append(cFiles, normPath)
		}
	}

	cFiles = linker.FilterCompilableCFiles(cFiles, req.Files, req.ActiveFile)
	if len(cFiles) == 0 {
		cb.OnTerminated(TerminationDiagnostic{Code: TermCompilationError, Message: "No .c source files found."}, Telemetry{ExitCode: 1})
		return
	}

	gccBin, _ := exec.LookPath("gcc")
	gdbBin, _ := exec.LookPath("gdb")
	if gccBin == "" || gdbBin == "" {
		cb.OnTerminated(TerminationDiagnostic{
			Code:    TermSystemError,
			Message: "Step-by-step debugging requires gcc and gdb on PATH.",
		}, Telemetry{ExitCode: -1})
		return
	}

	autoFlags, _ := linker.DetectFlags(req.Files, "gcc-c17")
	binOut := filepath.Join(workDir, "voltc_dbg")
	if runtime.GOOS == "windows" {
		binOut += ".exe"
	}

	unbufHeader := filepath.Join(workDir, "_voltc_unbuf.h")
	_ = os.WriteFile(unbufHeader, []byte("#include <stdio.h>\n__attribute__((constructor)) static void _voltc_unbuf_init(void) {\n  setvbuf(stdout, NULL, _IONBF, 0);\n  setvbuf(stderr, NULL, _IONBF, 0);\n}\n"), 0644)

	args := []string{"-g", "-O0", "-pipe", "-include", unbufHeader}
	for d := range includeSet {
		args = append(args, "-I"+d)
	}
	args = append(args, cFiles...)
	args = append(args, "-o", binOut)
	args = append(args, autoFlags...)

	compileStart := time.Now()
	compCmd := exec.CommandContext(ctx, gccBin, args...)
	compCmd.Dir = workDir
	var compOut bytes.Buffer
	compCmd.Stdout = &compOut
	compCmd.Stderr = &compOut
	compErr := compCmd.Run()
	compileMs := time.Since(compileStart).Milliseconds()

	if compErr != nil {
		stderrStr := compOut.String()
		diags := ParseCompilerDiagnostics(stderrStr)
		cb.OnCompiled(compileMs, autoFlags, diags)
		if len(stderrStr) > 0 {
			cb.OnOutput("stderr", []byte(stderrStr))
		}
		cb.OnTerminated(TerminationDiagnostic{
			Code:    TermCompilationError,
			Message: "Compilation failed. Fix errors before stepping.",
		}, Telemetry{CompileMs: compileMs, ExitCode: 1, AutoFlags: autoFlags})
		return
	}
	cb.OnCompiled(compileMs, autoFlags, ParseCompilerDiagnostics(compOut.String()))

	gdbCmd := exec.CommandContext(ctx, gdbBin, "--interpreter=mi2", "--quiet", binOut)
	gdbCmd.Dir = workDir
	stdinPipe, err := gdbCmd.StdinPipe()
	if err != nil {
		cb.OnTerminated(TerminationDiagnostic{Code: TermSystemError, Message: err.Error()}, Telemetry{ExitCode: -1})
		return
	}
	ds.cmdMu.Lock()
	ds.gdbStdin = stdinPipe
	ds.cmdMu.Unlock()

	stdoutPipe, _ := gdbCmd.StdoutPipe()
	stderrPipe, _ := gdbCmd.StderrPipe()

	runStart := time.Now()
	if err := gdbCmd.Start(); err != nil {
		cb.OnTerminated(TerminationDiagnostic{Code: TermSystemError, Message: err.Error()}, Telemetry{ExitCode: -1})
		return
	}

	// Start at main()
	_, _ = io.WriteString(stdinPipe, "-gdb-set mi-async off\n")
	_, _ = io.WriteString(stdinPipe, "-break-insert main\n")
	_, _ = io.WriteString(stdinPipe, "-exec-run\n")

	go func() {
		if stderrPipe == nil {
			return
		}
		buf := make([]byte, 2048)
		for {
			n, err := stderrPipe.Read(buf)
			if n > 0 {
				cb.OnOutput("stderr", buf[:n])
			}
			if err != nil {
				return
			}
		}
	}()

	var lastFile string
	var lastLine int
	var lastFunc string
	var awaitingVars bool
	var exitedNormally bool
	var exitCode int

	scanner := bufio.NewScanner(stdoutPipe)
	scanner.Buffer(make([]byte, 64*1024), 512*1024)

	for scanner.Scan() {
		line := scanner.Text()

		// Program console output (~"...") or raw stdout from inferior
		if strings.HasPrefix(line, "~\"") {
			txt := unescapeMI(strings.TrimSuffix(strings.TrimPrefix(line, `~"`), `"`))
			if !strings.HasPrefix(txt, "Breakpoint ") && !strings.HasPrefix(txt, "[New Thread") && !strings.HasPrefix(txt, "[Thread ") {
				cb.OnOutput("stdout", []byte(txt))
			}
			continue
		}
		if strings.HasPrefix(line, "&\"") {
			continue
		}
		if strings.HasPrefix(line, "=thread-") || strings.HasPrefix(line, "=library-") || strings.HasPrefix(line, "^running") || strings.HasPrefix(line, "*running") {
			continue
		}
		if strings.HasPrefix(line, "(gdb)") {
			continue
		}

		// Stopped event: *stopped,reason="...",frame={...}
		if strings.HasPrefix(line, "*stopped") {
			ds.cmdMu.Lock()
			ds.inferiorRunning = false
			ds.cmdMu.Unlock()

			if strings.Contains(line, `reason="exited-normally"`) || strings.Contains(line, `reason="exited"`) {
				exitedNormally = true
				if m := regexp.MustCompile(`exit-code="(\d+)"`).FindStringSubmatch(line); len(m) == 2 {
					exitCode, _ = strconv.Atoi(m[1])
				}
				_, _ = io.WriteString(stdinPipe, "-gdb-exit\n")
				break
			}

			if f, l, fn := parseMIFrame(line); l > 0 {
				lastFile = matchWorkspaceFile(f, fileLines, cFiles)
				lastLine = l
				lastFunc = fn
				awaitingVars = true
				_, _ = io.WriteString(stdinPipe, "-stack-list-variables --all-values\n")
			}
			continue
		}

		// Variable values response: ^done,variables=[...]
		if awaitingVars && strings.HasPrefix(line, "^done,variables=") {
			awaitingVars = false
			vars := parseMIVariables(line)
			codeLine := ""
			if ls, ok := fileLines[lastFile]; ok && lastLine >= 1 && lastLine <= len(ls) {
				codeLine = strings.TrimSpace(ls[lastLine-1])
			}
			cb.OnStep(StepState{
				File:        lastFile,
				Line:        lastLine,
				Function:    lastFunc,
				CodeLine:    codeLine,
				Explanation: explainCLine(codeLine, lastFunc, vars),
				Locals:      vars,
			})
			continue
		}

		// Non-MI raw stdout line from inferior program (Windows MinGW writes directly to stdout)
		if !strings.HasPrefix(line, "^") && !strings.HasPrefix(line, "*") && !strings.HasPrefix(line, "=") && !strings.HasPrefix(line, "@") {
			cb.OnOutput("stdout", []byte(line+"\n"))
		}
	}

	_ = gdbCmd.Wait()
	runMs := time.Since(runStart).Milliseconds()

	ds.cmdMu.Lock()
	ds.gdbStdin = nil
	ds.cmdMu.Unlock()

	diag := BuildTerminationDiagnostic(exitCode, false, 0, false, false, false)
	if !exitedNormally && ctx.Err() == context.Canceled {
		diag = TerminationDiagnostic{Code: TermSuccess, Message: "Step-by-step debugging stopped."}
	}
	cb.OnTerminated(diag, Telemetry{
		CompileMs: compileMs,
		RunMs:     runMs,
		ExitCode:  exitCode,
		AutoFlags: autoFlags,
	})
}

var (
	miFileRe = regexp.MustCompile(`file="([^"]+)"`)
	miLineRe = regexp.MustCompile(`line="(\d+)"`)
	miFuncRe = regexp.MustCompile(`func="([^"]+)"`)
	miVarRe  = regexp.MustCompile(`\{name="([^"]+)",value="((?:[^"\\]|\\.)*)"\}`)
)

func parseMIFrame(line string) (file string, lineNum int, fn string) {
	if m := miFileRe.FindStringSubmatch(line); len(m) == 2 {
		file = filepath.ToSlash(m[1])
	}
	if m := miLineRe.FindStringSubmatch(line); len(m) == 2 {
		lineNum, _ = strconv.Atoi(m[1])
	}
	if m := miFuncRe.FindStringSubmatch(line); len(m) == 2 {
		fn = m[1]
	}
	return file, lineNum, fn
}

func parseMIVariables(line string) []LocalVar {
	matches := miVarRe.FindAllStringSubmatch(line, -1)
	vars := make([]LocalVar, 0, len(matches))
	for _, m := range matches {
		if len(m) == 3 {
			vars = append(vars, LocalVar{
				Name:  m[1],
				Value: unescapeMI(m[2]),
			})
		}
	}
	return vars
}

func unescapeMI(s string) string {
	s = strings.ReplaceAll(s, `\"`, `"`)
	s = strings.ReplaceAll(s, `\n`, "\n")
	s = strings.ReplaceAll(s, `\t`, "\t")
	s = strings.ReplaceAll(s, `\\`, `\`)
	return s
}

func matchWorkspaceFile(gdbFile string, fileLines map[string][]string, cFiles []string) string {
	gdbFile = filepath.ToSlash(gdbFile)
	if _, ok := fileLines[gdbFile]; ok {
		return gdbFile
	}
	for k := range fileLines {
		if strings.HasSuffix(gdbFile, "/"+k) || gdbFile == k {
			return k
		}
	}
	if len(cFiles) > 0 {
		return cFiles[0]
	}
	return gdbFile
}

// explainCLine generates a clear, plain-English explanation of the current C statement.
func explainCLine(codeLine, fn string, vars []LocalVar) string {
	t := strings.TrimSpace(codeLine)
	if t == "" || t == "{" {
		return fmt.Sprintf("Entering function `%s()`.", fn)
	}
	if t == "}" {
		return fmt.Sprintf("End of block in `%s()`.", fn)
	}
	if strings.HasPrefix(t, "printf(") {
		return "Prints formatted text/values to the terminal output."
	}
	if strings.HasPrefix(t, "scanf(") || strings.HasPrefix(t, "fgets(") {
		return "Waits to read input from the user into variable(s)."
	}
	if strings.HasPrefix(t, "if ") || strings.HasPrefix(t, "if(") || strings.HasPrefix(t, "} else if") {
		return "Evaluates the condition to decide which branch to execute next."
	}
	if strings.HasPrefix(t, "else") || strings.HasPrefix(t, "} else") {
		return "Enters the fallback `else` branch because previous condition(s) were false."
	}
	if strings.HasPrefix(t, "for ") || strings.HasPrefix(t, "for(") {
		return "Updates/checks the `for` loop condition before running the loop body."
	}
	if strings.HasPrefix(t, "while ") || strings.HasPrefix(t, "while(") {
		return "Checks the `while` loop condition; repeats body while true."
	}
	if strings.HasPrefix(t, "return ") {
		return fmt.Sprintf("Returns from `%s()` and passes the result back to the caller.", fn)
	}
	if strings.Contains(t, "fopen(") {
		return "Opens a file stream on disk for reading or writing."
	}
	if strings.Contains(t, "fclose(") {
		return "Flushes and closes the open file stream."
	}
	if strings.Contains(t, "malloc(") || strings.Contains(t, "calloc(") {
		return "Allocates dynamic memory on the heap."
	}
	if strings.Contains(t, "free(") {
		return "Releases previously allocated heap memory."
	}
	if regexp.MustCompile(`^(int|float|double|char|long|short|bool|size_t|FILE)\b`).MatchString(t) {
		return "Declares and/or initializes local variable(s) in memory."
	}
	if strings.Contains(t, "=") && !strings.Contains(t, "==") {
		return "Computes the right-hand expression and stores the new value in the variable."
	}
	return fmt.Sprintf("Executes statement in `%s()`: %s", fn, t)
}
