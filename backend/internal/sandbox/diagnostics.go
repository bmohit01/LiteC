package sandbox

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"
)

// TerminationCode represents structured execution termination reasons.
type TerminationCode string

const (
	TermSuccess            TerminationCode = "SUCCESS"
	TermCompilationError   TerminationCode = "COMPILATION_ERROR"
	TermTimeLimitExceeded  TerminationCode = "TIME_LIMIT_EXCEEDED"
	TermMemoryLimitExceeded TerminationCode = "MEMORY_LIMIT_EXCEEDED"
	TermOutputLimitExceeded TerminationCode = "OUTPUT_LIMIT_EXCEEDED"
	TermRuntimeError       TerminationCode = "RUNTIME_ERROR"
	TermSystemError        TerminationCode = "SYSTEM_ERROR"
)

// TerminationDiagnostic provides structured failure/exit details to the UI.
type TerminationDiagnostic struct {
	Code    TerminationCode `json:"code"`
	Message string          `json:"message"`
	Signal  string          `json:"signal,omitempty"`
}

// CompilerDiagnostic represents an inline error or warning for CodeMirror.
type CompilerDiagnostic struct {
	File     string `json:"file"`
	Line     int    `json:"line"`
	Column   int    `json:"column"`
	Severity string `json:"severity"` // "error" | "warning"
	Message  string `json:"message"`
}

// gccDiagRegex matches GCC/TCC style diagnostics: path:line:col: error: msg OR path:line: error: msg
var gccDiagRegex = regexp.MustCompile(`(?m)^(?:/workspace/)?([^:\n]+\.(?:c|h)):(\d+):(?:(\d+):)?\s*(error|warning|fatal error):\s*(.+)$`)

// ParseCompilerDiagnostics extracts structured line/column diagnostics from gcc/tcc stderr.
func ParseCompilerDiagnostics(stderr string) []CompilerDiagnostic {
	matches := gccDiagRegex.FindAllStringSubmatch(stderr, -1)
	diags := make([]CompilerDiagnostic, 0, len(matches))
	for _, m := range matches {
		if len(m) < 6 {
			continue
		}
		line, _ := strconv.Atoi(m[2])
		col := 1
		if m[3] != "" {
			if parsedCol, err := strconv.Atoi(m[3]); err == nil && parsedCol > 0 {
				col = parsedCol
			}
		}
		sev := "warning"
		if strings.Contains(m[4], "error") {
			sev = "error"
		}
		diags = append(diags, CompilerDiagnostic{
			File:     strings.TrimPrefix(m[1], "./"),
			Line:     line,
			Column:   col,
			Severity: sev,
			Message:  strings.TrimSpace(m[5]),
		})
	}
	return diags
}

// DecodeSignal returns a human-readable signal description for POSIX (>128) and Windows NTSTATUS exit codes.
func DecodeSignal(exitCode int) (signalName string, description string) {
	switch uint32(exitCode) {
	case 0xC0000005:
		return "SIGSEGV", "SIGSEGV - Access Violation / Segmentation Fault (invalid memory access)"
	case 0xC0000094, 0xC000008E:
		return "SIGFPE", "SIGFPE - Division by Zero / Arithmetic Exception"
	case 0xC00000FD:
		return "STACK_OVERFLOW", "Stack Overflow (excessive recursion or stack allocation)"
	case 0xC000001D:
		return "SIGILL", "SIGILL - Illegal Instruction"
	}

	switch exitCode {
	case 134:
		return "SIGABRT", "SIGABRT - Aborted (assertion failure or heap corruption)"
	case 135:
		return "SIGBUS", "SIGBUS - Bus Error (invalid memory alignment)"
	case 136:
		return "SIGFPE", "SIGFPE - Floating Point Exception (e.g., division by zero)"
	case 137:
		return "SIGKILL", "SIGKILL - Killed (resource limit or timeout)"
	case 139:
		return "SIGSEGV", "SIGSEGV - Segmentation Fault (invalid memory access)"
	case 132:
		return "SIGILL", "SIGILL - Illegal Instruction"
	case 141:
		return "SIGPIPE", "SIGPIPE - Broken Pipe"
	case 153:
		return "SIGXFSZ", "SIGXFSZ - File Size Limit Exceeded (2 MB max)"
	case 152:
		return "SIGXCPU", "SIGXCPU - CPU Time Limit Exceeded"
	default:
		if exitCode > 128 {
			sig := exitCode - 128
			return fmt.Sprintf("SIG%d", sig), fmt.Sprintf("Terminated by signal %d", sig)
		}
		return "", fmt.Sprintf("Exited with non-zero status %d", exitCode)
	}
}

// BuildTerminationDiagnostic creates the structured diagnostic payload for the UI.
func BuildTerminationDiagnostic(exitCode int, timedOut bool, timeoutSec float64, oomKilled bool, outputExceeded bool, stdinIdle bool) TerminationDiagnostic {
	if outputExceeded {
		return TerminationDiagnostic{
			Code:    TermOutputLimitExceeded,
			Message: "Execution stopped — exceeded 64 KB output limit.",
		}
	}
	if oomKilled {
		return TerminationDiagnostic{
			Code:    TermMemoryLimitExceeded,
			Message: "Execution stopped — exceeded 64 MB RAM limit.",
			Signal:  "SIGKILL",
		}
	}
	if timedOut {
		if stdinIdle {
			return TerminationDiagnostic{
				Code:    TermTimeLimitExceeded,
				Message: "Execution stopped — interactive stdin idle timeout (30.0s) reached.",
				Signal:  "SIGKILL",
			}
		}
		return TerminationDiagnostic{
			Code:    TermTimeLimitExceeded,
			Message: fmt.Sprintf("Execution stopped after %.1fs — possible infinite loop detected.", timeoutSec),
			Signal:  "SIGKILL",
		}
	}
	if exitCode == 0 {
		return TerminationDiagnostic{
			Code:    TermSuccess,
			Message: "Program exited cleanly (code 0).",
		}
	}
	sig, desc := DecodeSignal(exitCode)
	return TerminationDiagnostic{
		Code:    TermRuntimeError,
		Message: fmt.Sprintf("Runtime error: %s", desc),
		Signal:  sig,
	}
}
