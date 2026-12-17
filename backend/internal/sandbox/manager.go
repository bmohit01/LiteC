package sandbox

import (
	"archive/tar"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/voltc/backend/internal/linker"
)

const (
	DefaultSandboxImage  = "voltc-sandbox:latest"
	CompileTimeout       = 5 * time.Second
	DefaultExecTimeout   = 10 * time.Second
	MaxExecTimeout       = 15 * time.Second
	StdinIdleTimeout     = 30 * time.Second
	MemoryLimitMB        = 64
	PidsLimit            = 32
	MaxFileSizeBlocks    = 4096 // 4096 * 512B = 2 MB RLIMIT_FSIZE
)

// RunRequest describes a multi-file compile & execute job.
type RunRequest struct {
	Files        []linker.SourceFile `json:"files"`
	ActiveFile   string              `json:"activeFile"`
	Compiler     string              `json:"compiler"`     // "tcc", "gcc-c99", "gcc-c11", "gcc-c17", "gcc-c23"
	Optimization string              `json:"optimization"` // "-O0", "-O1", "-O2", "-O3"
	TimeoutSec   float64             `json:"timeoutSec"`   // 1..10
	EnableOpenCL bool                `json:"enableOpenCL"`
}

// Telemetry holds execution metrics returned to the frontend.
type Telemetry struct {
	CompileMs   int64   `json:"compileMs"`
	RunMs       int64   `json:"runMs"`
	PeakRamMB   float64 `json:"peakRamMb"`
	ExitCode    int     `json:"exitCode"`
	OutputBytes int     `json:"outputBytes"`
	AutoFlags   []string `json:"autoFlags"`
}

// StreamCallbacks delivers real-time output and status events to the WebSocket handler.
type StreamCallbacks struct {
	OnOutput      func(stream string, data []byte)
	OnCompiled    func(compileMs int64, autoFlags []string, diags []CompilerDiagnostic)
	OnTerminated  func(diag TerminationDiagnostic, telemetry Telemetry)
}

// Manager orchestrates ephemeral Docker sandbox containers.
type Manager struct {
	Image       string
	SeccompPath string
}

// NewManager creates a sandbox Manager with the given image and optional seccomp profile path.
func NewManager(image, seccompPath string) *Manager {
	if image == "" {
		image = DefaultSandboxImage
	}
	return &Manager{
		Image:       image,
		SeccompPath: seccompPath,
	}
}

// Session represents a running sandboxed execution that can receive stdin or be stopped.
type Session struct {
	containerName string
	cancel        context.CancelFunc
	stdinWriter   io.WriteCloser
	stdinMu       sync.Mutex
	onStdinTouch  func()
}

// WriteStdin forwards user terminal input to the running process.
func (s *Session) WriteStdin(data []byte) error {
	s.stdinMu.Lock()
	defer s.stdinMu.Unlock()
	if s.stdinWriter == nil {
		return errors.New("stdin closed")
	}
	if s.onStdinTouch != nil {
		s.onStdinTouch()
	}
	_, err := s.stdinWriter.Write(data)
	return err
}

// Stop immediately kills the container and cancels the execution context.
func (s *Session) Stop() {
	if s.cancel != nil {
		s.cancel()
	}
	if s.containerName != "" {
		destroyContainer(s.containerName)
	}
}

// Start compiles and executes the provided workspace files inside an isolated
// ephemeral Docker container (or standalone local temp workspace if Docker or the
// sandbox image is unavailable and mode is auto/local), streaming stdout/stderr in real time.
func (m *Manager) Start(parentCtx context.Context, req RunRequest, cb StreamCallbacks) (*Session, error) {
	mode := strings.ToLower(os.Getenv("VOLTC_SANDBOX_MODE"))
	if mode == "local" || (mode != "docker" && !HasDockerSandboxReady(m.Image)) {
		return m.StartLocal(parentCtx, req, cb)
	}

	if len(req.Files) == 0 {
		return nil, errors.New("no source files provided")
	}

	timeout := time.Duration(req.TimeoutSec * float64(time.Second))
	if timeout <= 0 {
		timeout = DefaultExecTimeout
	}
	if timeout > MaxExecTimeout {
		timeout = MaxExecTimeout
	}

	containerName := fmt.Sprintf("voltc-run-%d", time.Now().UnixNano())
	ctx, cancel := context.WithCancel(parentCtx)

	sess := &Session{
		containerName: containerName,
		cancel:        cancel,
	}

	go func() {
		defer cancel()
		defer destroyContainer(containerName)

		m.runPipeline(ctx, sess, req, timeout, cb)
	}()

	return sess, nil
}

func (m *Manager) runPipeline(ctx context.Context, sess *Session, req RunRequest, execTimeout time.Duration, cb StreamCallbacks) {
	// 1. Create hardened ephemeral container (paused/sleeping until we copy files and exec)
	createArgs := []string{
		"run", "-d",
		"--name", sess.containerName,
		"--network=none",
		"--read-only",
		"--cap-drop=ALL",
		"--security-opt=no-new-privileges",
		"--user=65534:65534",
		fmt.Sprintf("--memory=%dm", MemoryLimitMB),
		fmt.Sprintf("--memory-swap=%dm", MemoryLimitMB),
		"--cpus=0.5",
		fmt.Sprintf("--pids-limit=%d", PidsLimit),
		"--tmpfs", "/workspace:rw,nosuid,nodev,size=16m,uid=65534,gid=65534",
		"--tmpfs", "/tmp:rw,noexec,nosuid,nodev,size=4m,uid=65534,gid=65534",
	}
	if m.SeccompPath != "" {
		createArgs = append(createArgs, "--security-opt", fmt.Sprintf("seccomp=%s", m.SeccompPath))
	}
	createArgs = append(createArgs, m.Image, "sleep", "60")

	if out, err := exec.CommandContext(ctx, "docker", createArgs...).CombinedOutput(); err != nil {
		cb.OnTerminated(TerminationDiagnostic{
			Code:    TermSystemError,
			Message: fmt.Sprintf("Failed to initialize sandbox container: %v (%s)", err, strings.TrimSpace(string(out))),
		}, Telemetry{ExitCode: -1})
		return
	}

	// 2. Stream workspace files into /workspace via `docker cp - <container>:/workspace`
	tarBuf, cFiles, includeDirs, err := buildWorkspaceTar(req.Files)
	if err != nil {
		cb.OnTerminated(TerminationDiagnostic{
			Code:    TermSystemError,
			Message: fmt.Sprintf("Invalid workspace files: %v", err),
		}, Telemetry{ExitCode: -1})
		return
	}
	if len(cFiles) == 0 {
		cb.OnTerminated(TerminationDiagnostic{
			Code:    TermCompilationError,
			Message: "No .c source files found in workspace.",
		}, Telemetry{ExitCode: 1})
		return
	}

	cpCmd := exec.CommandContext(ctx, "docker", "cp", "-", sess.containerName+":/workspace")
	cpCmd.Stdin = tarBuf
	if out, err := cpCmd.CombinedOutput(); err != nil {
		cb.OnTerminated(TerminationDiagnostic{
			Code:    TermSystemError,
			Message: fmt.Sprintf("Failed to load workspace into sandbox: %v (%s)", err, strings.TrimSpace(string(out))),
		}, Telemetry{ExitCode: -1})
		return
	}

	// 3. Build compiler command with auto-linker flags
	cFiles = linker.FilterCompilableCFiles(cFiles, req.Files, req.ActiveFile)
	autoFlags, _ := linker.DetectFlags(req.Files, req.Compiler)
	compileCmdStr := buildCompileCommand(req.Compiler, req.Optimization, includeDirs, cFiles, autoFlags)

	compileStart := time.Now()
	compileCtx, compileCancel := context.WithTimeout(ctx, CompileTimeout)
	defer compileCancel()

	compExec := exec.CommandContext(compileCtx, "docker", "exec", sess.containerName, "/bin/sh", "-c", compileCmdStr)
	var compOut bytes.Buffer
	compExec.Stdout = &compOut
	compExec.Stderr = &compOut
	compErr := compExec.Run()
	compileMs := time.Since(compileStart).Milliseconds()

	if compileCtx.Err() == context.DeadlineExceeded {
		cb.OnTerminated(TerminationDiagnostic{
			Code:    TermTimeLimitExceeded,
			Message: "Compilation timed out after 5.0s.",
		}, Telemetry{CompileMs: compileMs, ExitCode: 124, AutoFlags: autoFlags})
		return
	}

	if compErr != nil {
		stderrStr := compOut.String()
		diags := ParseCompilerDiagnostics(stderrStr)
		cb.OnCompiled(compileMs, autoFlags, diags)
		if len(stderrStr) > 0 {
			cb.OnOutput("stderr", []byte(stderrStr))
		}
		cb.OnTerminated(TerminationDiagnostic{
			Code:    TermCompilationError,
			Message: "Compilation failed. Check inline diagnostics or terminal output.",
		}, Telemetry{CompileMs: compileMs, ExitCode: 1, AutoFlags: autoFlags})
		return
	}

	// Send any compiler warnings even on success
	compWarnings := ParseCompilerDiagnostics(compOut.String())
	cb.OnCompiled(compileMs, autoFlags, compWarnings)
	if compOut.Len() > 0 {
		cb.OnOutput("stderr", compOut.Bytes())
	}

	// 4. Execute compiled binary with strict ulimits, PGID isolation, output flood guard, and idle/exec timeouts
	runCtx, runCancel := context.WithCancel(ctx)
	defer runCancel()

	var timedOut bool
	var stdinIdleTimedOut bool
	var outputExceeded bool

	limiter := NewOutputLimiter(func() {
		outputExceeded = true
		runCancel()
		destroyContainer(sess.containerName)
	})

	// Execution timeout timer
	execTimer := time.AfterFunc(execTimeout, func() {
		timedOut = true
		runCancel()
		destroyContainer(sess.containerName)
	})
	defer execTimer.Stop()

	// Interactive stdin idle timeout (30s)
	idleTimer := time.AfterFunc(StdinIdleTimeout, func() {
		timedOut = true
		stdinIdleTimedOut = true
		runCancel()
		destroyContainer(sess.containerName)
	})
	defer idleTimer.Stop()

	sess.onStdinTouch = func() {
		idleTimer.Reset(StdinIdleTimeout)
		execTimer.Reset(execTimeout)
	}

	// Use `ulimit -f` (2 MB) and `ulimit -t` (CPU seconds) inside the container shell,
	// and measure peak RSS using `/usr/bin/time -f "%M"` if available or fallback.
	cpuSec := int(execTimeout.Seconds()) + 1
	runScript := fmt.Sprintf("ulimit -f %d && ulimit -t %d && exec /workspace/voltc_bin", MaxFileSizeBlocks, cpuSec)
	runCmd := exec.CommandContext(runCtx, "docker", "exec", "-i", sess.containerName, "/bin/sh", "-c", runScript)

	stdinPipe, err := runCmd.StdinPipe()
	if err == nil {
		sess.stdinMu.Lock()
		sess.stdinWriter = stdinPipe
		sess.stdinMu.Unlock()
	}

	stdoutPipe, _ := runCmd.StdoutPipe()
	stderrPipe, _ := runCmd.StderrPipe()

	runStart := time.Now()
	if err := runCmd.Start(); err != nil {
		cb.OnTerminated(TerminationDiagnostic{
			Code:    TermSystemError,
			Message: fmt.Sprintf("Failed to start binary: %v", err),
		}, Telemetry{CompileMs: compileMs, ExitCode: -1, AutoFlags: autoFlags})
		return
	}

	var wg sync.WaitGroup
	streamPipe := func(name string, r io.Reader) {
		defer wg.Done()
		if r == nil {
			return
		}
		buf := make([]byte, 4096)
		for {
			n, err := r.Read(buf)
			if n > 0 {
				allowed, exceeded := limiter.Accept(buf[:n])
				if len(allowed) > 0 {
					cb.OnOutput(name, allowed)
				}
				if exceeded {
					return
				}
			}
			if err != nil {
				return
			}
		}
	}

	wg.Add(2)
	go streamPipe("stdout", stdoutPipe)
	go streamPipe("stderr", stderrPipe)
	wg.Wait()

	waitErr := runCmd.Wait()
	runMs := time.Since(runStart).Milliseconds()

	sess.stdinMu.Lock()
	if sess.stdinWriter != nil {
		_ = sess.stdinWriter.Close()
		sess.stdinWriter = nil
	}
	sess.stdinMu.Unlock()

	exitCode := 0
	if waitErr != nil {
		var exitErr *exec.ExitError
		if errors.As(waitErr, &exitErr) {
			exitCode = exitErr.ExitCode()
		} else {
			exitCode = 1
		}
	}

	oomKilled, peakRamMB := inspectContainerMetrics(sess.containerName)
	diag := BuildTerminationDiagnostic(exitCode, timedOut, execTimeout.Seconds(), oomKilled, outputExceeded, stdinIdleTimedOut)

	cb.OnTerminated(diag, Telemetry{
		CompileMs:   compileMs,
		RunMs:       runMs,
		PeakRamMB:   peakRamMB,
		ExitCode:    exitCode,
		OutputBytes: limiter.TotalBytes(),
		AutoFlags:   autoFlags,
	})
}

func buildWorkspaceTar(files []linker.SourceFile) (*bytes.Buffer, []string, []string, error) {
	buf := new(bytes.Buffer)
	tw := tar.NewWriter(buf)
	defer tw.Close()

	var cFiles []string
	dirSet := map[string]struct{}{".": {}}

	for _, f := range files {
		clean := path.Clean(strings.ReplaceAll(f.Path, "\\", "/"))
		clean = strings.TrimPrefix(clean, "/")
		if clean == "." || clean == ".." || strings.HasPrefix(clean, "../") {
			return nil, nil, nil, fmt.Errorf("illegal file path: %s", f.Path)
		}

		dir := path.Dir(clean)
		if dir != "." {
			dirSet[dir] = struct{}{}
		}

		ext := strings.ToLower(filepath.Ext(clean))
		if ext == ".c" {
			cFiles = append(cFiles, clean)
		}

		hdr := &tar.Header{
			Name: clean,
			Mode: 0644,
			Size: int64(len(f.Content)),
			Uid:  65534,
			Gid:  65534,
		}
		if err := tw.WriteHeader(hdr); err != nil {
			return nil, nil, nil, err
		}
		if _, err := tw.Write([]byte(f.Content)); err != nil {
			return nil, nil, nil, err
		}
	}

	// Inject unbuffered stdio helper so printf prompts stream immediately before scanf
	unbufCode := "#include <stdio.h>\n__attribute__((constructor)) static void _voltc_unbuf_init(void) {\n  setvbuf(stdout, NULL, _IONBF, 0);\n  setvbuf(stderr, NULL, _IONBF, 0);\n}\n"
	_ = tw.WriteHeader(&tar.Header{
		Name: "_voltc_unbuf.h",
		Mode: 0644,
		Size: int64(len(unbufCode)),
		Uid:  65534,
		Gid:  65534,
	})
	_, _ = tw.Write([]byte(unbufCode))

	if err := tw.Close(); err != nil {
		return nil, nil, nil, err
	}

	dirs := make([]string, 0, len(dirSet))
	for d := range dirSet {
		dirs = append(dirs, d)
	}
	return buf, cFiles, dirs, nil
}

func buildCompileCommand(compiler, opt string, includeDirs, cFiles, autoFlags []string) string {
	var args []string

	switch strings.ToLower(compiler) {
	case "gcc-c99":
		args = append(args, "gcc", "-std=c99", "-Wall", "-Wextra")
	case "gcc-c11":
		args = append(args, "gcc", "-std=c11", "-Wall", "-Wextra")
	case "gcc-c17":
		args = append(args, "gcc", "-std=c17", "-Wall", "-Wextra")
	case "gcc-c23":
		args = append(args, "gcc", "-std=c23", "-Wall", "-Wextra")
	default:
		args = append(args, "tcc", "-Wall")
	}

	if !strings.HasPrefix(strings.ToLower(compiler), "tcc") {
		switch opt {
		case "-O0", "-O1", "-O2", "-O3":
			args = append(args, opt)
		default:
			args = append(args, "-O0")
		}
	}

	args = append(args, "-include", "/workspace/_voltc_unbuf.h")
	for _, d := range includeDirs {
		args = append(args, "-I"+shellQuote(d))
	}
	for _, f := range cFiles {
		args = append(args, shellQuote(f))
	}
	args = append(args, "-o", "/workspace/voltc_bin")
	args = append(args, autoFlags...)

	return strings.Join(args, " ")
}

func shellQuote(s string) string {
	return "'" + strings.ReplaceAll(s, "'", "'\"'\"'") + "'"
}

func destroyContainer(name string) {
	if name == "" {
		return
	}
	_ = exec.Command("docker", "rm", "-f", name).Run()
}

func inspectContainerMetrics(name string) (oomKilled bool, peakRamMB float64) {
	// Check OOMKilled via docker inspect
	out, err := exec.Command("docker", "inspect", "--format", "{{.State.OOMKilled}}", name).Output()
	if err == nil {
		oomKilled = strings.TrimSpace(string(out)) == "true"
	}

	// Best-effort memory usage read via docker stats --no-stream
	statOut, err := exec.Command("docker", "stats", "--no-stream", "--format", "{{json .}}", name).Output()
	if err == nil {
		var s struct {
			MemUsage string `json:"MemUsage"`
		}
		if json.Unmarshal(statOut, &s) == nil && s.MemUsage != "" {
			parts := strings.Split(s.MemUsage, "/")
			if len(parts) > 0 {
				peakRamMB = parseMemMB(strings.TrimSpace(parts[0]))
			}
		}
	}
	if peakRamMB == 0 && oomKilled {
		peakRamMB = float64(MemoryLimitMB)
	}
	return oomKilled, peakRamMB
}

func parseMemMB(val string) float64 {
	val = strings.TrimSpace(val)
	switch {
	case strings.HasSuffix(val, "MiB"):
		f, _ := strconv.ParseFloat(strings.TrimSuffix(val, "MiB"), 64)
		return f
	case strings.HasSuffix(val, "MB"):
		f, _ := strconv.ParseFloat(strings.TrimSuffix(val, "MB"), 64)
		return f
	case strings.HasSuffix(val, "KiB"):
		f, _ := strconv.ParseFloat(strings.TrimSuffix(val, "KiB"), 64)
		return f / 1024.0
	case strings.HasSuffix(val, "kB"):
		f, _ := strconv.ParseFloat(strings.TrimSuffix(val, "kB"), 64)
		return f / 1024.0
	default:
		return 0
	}
}
