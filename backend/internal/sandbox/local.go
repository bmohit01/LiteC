package sandbox

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"

	"github.com/voltc/backend/internal/linker"
)

var (
	dockerCacheMu    sync.Mutex
	dockerCacheVal   bool
	dockerCacheUntil time.Time
)

// HasDockerSandboxReady returns true only if Docker daemon is running AND the
// sandbox image exists locally (cached for 15s so Run clicks have zero overhead).
func HasDockerSandboxReady(image string) bool {
	if image == "" {
		image = DefaultSandboxImage
	}
	dockerCacheMu.Lock()
	if time.Now().Before(dockerCacheUntil) {
		val := dockerCacheVal
		dockerCacheMu.Unlock()
		return val
	}
	dockerCacheMu.Unlock()

	ok := false
	if _, err := exec.LookPath("docker"); err == nil {
		ctx, cancel := context.WithTimeout(context.Background(), 1500*time.Millisecond)
		defer cancel()
		if exec.CommandContext(ctx, "docker", "info").Run() == nil {
			if exec.CommandContext(ctx, "docker", "image", "inspect", image).Run() == nil {
				ok = true
			}
		}
	}

	dockerCacheMu.Lock()
	dockerCacheVal = ok
	dockerCacheUntil = time.Now().Add(15 * time.Second)
	dockerCacheMu.Unlock()
	return ok
}

// StartLocal compiles and runs user code directly on the host using a bundled or
// system TinyCC/GCC compiler inside an ephemeral temp directory. Used when
// running VoltC as a standalone individual desktop app without Docker.
func (m *Manager) StartLocal(parentCtx context.Context, req RunRequest, cb StreamCallbacks) (*Session, error) {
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

	ctx, cancel := context.WithCancel(parentCtx)
	sess := &Session{
		cancel: cancel,
	}

	go func() {
		defer cancel()
		m.runLocalPipeline(ctx, sess, req, timeout, cb)
	}()

	return sess, nil
}

func (m *Manager) runLocalPipeline(ctx context.Context, sess *Session, req RunRequest, execTimeout time.Duration, cb StreamCallbacks) {
	workDir, err := os.MkdirTemp("", "voltc-local-*")
	if err != nil {
		cb.OnTerminated(TerminationDiagnostic{
			Code:    TermSystemError,
			Message: fmt.Sprintf("Failed to create temp workspace: %v", err),
		}, Telemetry{ExitCode: -1})
		return
	}
	defer os.RemoveAll(workDir)

	var cFiles []string
	includeSet := map[string]struct{}{".": {}}

	for _, f := range req.Files {
		clean := filepath.Clean(strings.ReplaceAll(f.Path, "\\", "/"))
		if clean == "." || clean == ".." || strings.HasPrefix(clean, "..") || filepath.IsAbs(clean) {
			cb.OnTerminated(TerminationDiagnostic{
				Code:    TermSystemError,
				Message: fmt.Sprintf("Illegal file path: %s", f.Path),
			}, Telemetry{ExitCode: -1})
			return
		}
		fullPath := filepath.Join(workDir, clean)
		if err := os.MkdirAll(filepath.Dir(fullPath), 0755); err != nil {
			cb.OnTerminated(TerminationDiagnostic{
				Code:    TermSystemError,
				Message: fmt.Sprintf("Failed to write file: %v", err),
			}, Telemetry{ExitCode: -1})
			return
		}
		if err := os.WriteFile(fullPath, []byte(f.Content), 0644); err != nil {
			cb.OnTerminated(TerminationDiagnostic{
				Code:    TermSystemError,
				Message: fmt.Sprintf("Failed to write file: %v", err),
			}, Telemetry{ExitCode: -1})
			return
		}

		dir := filepath.ToSlash(filepath.Dir(clean))
		if dir != "." {
			includeSet[dir] = struct{}{}
		}
		if strings.EqualFold(filepath.Ext(clean), ".c") {
			cFiles = append(cFiles, filepath.ToSlash(clean))
		}
	}

	if len(cFiles) == 0 {
		cb.OnTerminated(TerminationDiagnostic{
			Code:    TermCompilationError,
			Message: "No .c source files found in workspace.",
		}, Telemetry{ExitCode: 1})
		return
	}
	cFiles = linker.FilterCompilableCFiles(cFiles, req.Files, req.ActiveFile)

	compilerBin, compilerArgs := resolveLocalCompiler(req.Compiler, req.Optimization)
	if compilerBin == "" {
		cb.OnTerminated(TerminationDiagnostic{
			Code:    TermSystemError,
			Message: "No C compiler (tcc or gcc) found on this machine and Docker is not running.",
		}, Telemetry{ExitCode: -1})
		return
	}

	autoFlags, _ := linker.DetectFlags(req.Files, req.Compiler)
	binOut := filepath.Join(workDir, "voltc_bin")
	if runtime.GOOS == "windows" {
		binOut += ".exe"
	}

	// Force unbuffered stdout/stderr so printf() prompts without \n or fflush()
	// appear immediately in the terminal before scanf()/fgets().
	unbufHeader := filepath.Join(workDir, "_voltc_unbuf.h")
	_ = os.WriteFile(unbufHeader, []byte("#include <stdio.h>\n__attribute__((constructor)) static void _voltc_unbuf_init(void) {\n  setvbuf(stdout, NULL, _IONBF, 0);\n  setvbuf(stderr, NULL, _IONBF, 0);\n}\n"), 0644)

	args := append([]string{}, compilerArgs...)
	args = append(args, "-include", unbufHeader)
	for d := range includeSet {
		args = append(args, "-I"+d)
	}
	args = append(args, cFiles...)
	args = append(args, "-o", binOut)
	args = append(args, autoFlags...)

	compileStart := time.Now()
	compileCtx, compileCancel := context.WithTimeout(ctx, CompileTimeout)
	defer compileCancel()

	compCmd := exec.CommandContext(compileCtx, compilerBin, args...)
	compCmd.Dir = workDir
	var compOut bytes.Buffer
	compCmd.Stdout = &compOut
	compCmd.Stderr = &compOut
	compErr := compCmd.Run()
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

	compWarnings := ParseCompilerDiagnostics(compOut.String())
	cb.OnCompiled(compileMs, autoFlags, compWarnings)
	if compOut.Len() > 0 {
		cb.OnOutput("stderr", compOut.Bytes())
	}

	// Execute compiled binary with timeout + output flood guard
	runCtx, runCancel := context.WithCancel(ctx)
	defer runCancel()

	var timedOut bool
	var stdinIdleTimedOut bool
	var outputExceeded bool

	limiter := NewOutputLimiter(func() {
		outputExceeded = true
		runCancel()
	})

	execTimer := time.AfterFunc(execTimeout, func() {
		timedOut = true
		runCancel()
	})
	defer execTimer.Stop()

	idleTimer := time.AfterFunc(StdinIdleTimeout, func() {
		timedOut = true
		stdinIdleTimedOut = true
		runCancel()
	})
	defer idleTimer.Stop()

	sess.onStdinTouch = func() {
		idleTimer.Reset(StdinIdleTimeout)
		execTimer.Reset(execTimeout)
	}

	runCmd := exec.CommandContext(runCtx, binOut)
	runCmd.Dir = workDir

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

	diag := BuildTerminationDiagnostic(exitCode, timedOut, execTimeout.Seconds(), false, outputExceeded, stdinIdleTimedOut)
	cb.OnTerminated(diag, Telemetry{
		CompileMs:   compileMs,
		RunMs:       runMs,
		PeakRamMB:   0,
		ExitCode:    exitCode,
		OutputBytes: limiter.TotalBytes(),
		AutoFlags:   autoFlags,
	})
}

func resolveLocalCompiler(compiler, opt string) (string, []string) {
	wantGCC := strings.HasPrefix(strings.ToLower(compiler), "gcc")

	findBin := func(names ...string) string {
		// 1. Check bundled compiler next to voltc-server executable
		if exe, err := os.Executable(); err == nil {
			exeDir := filepath.Dir(exe)
			for _, n := range names {
				candidate := filepath.Join(exeDir, "compiler", n)
				if runtime.GOOS == "windows" && !strings.HasSuffix(candidate, ".exe") {
					candidate += ".exe"
				}
				if _, err := os.Stat(candidate); err == nil {
					return candidate
				}
			}
		}
		// 2. Fallback to system PATH
		for _, n := range names {
			if p, err := exec.LookPath(n); err == nil {
				return p
			}
		}
		return ""
	}

	if wantGCC {
		if bin := findBin("gcc"); bin != "" {
			std := "-std=c17"
			switch strings.ToLower(compiler) {
			case "gcc-c99":
				std = "-std=c99"
			case "gcc-c11":
				std = "-std=c11"
			case "gcc-c23":
				std = "-std=c23"
			}
			args := []string{std, "-pipe", "-Wall", "-Wextra"}
			if opt == "-O1" || opt == "-O2" || opt == "-O3" {
				args = append(args, opt)
			} else {
				args = append(args, "-O0")
			}
			return bin, args
		}
	}

	if bin := findBin("tcc"); bin != "" {
		return bin, []string{"-Wall"}
	}
	if bin := findBin("gcc"); bin != "" {
		return bin, []string{"-pipe", "-O0"}
	}
	return "", nil
}
