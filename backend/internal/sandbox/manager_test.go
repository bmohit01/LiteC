package sandbox

import (
	"bytes"
	"context"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/voltc/backend/internal/linker"
)

func TestOutputLimiterCapsAt64KB(t *testing.T) {
	var hit bool
	limiter := NewOutputLimiter(func() { hit = true })

	chunk := bytes.Repeat([]byte("x"), 4096)
	total := 0
	for i := 0; i < 20; i++ {
		allowed, exceeded := limiter.Accept(chunk)
		total += len(allowed)
		if exceeded {
			break
		}
	}

	if total != MaxOutputBytes {
		t.Fatalf("expected total %d bytes, got %d", MaxOutputBytes, total)
	}
	if !limiter.Exceeded() {
		t.Fatalf("expected limiter.Exceeded() to be true")
	}
	time.Sleep(20 * time.Millisecond)
	if !hit {
		t.Fatalf("expected onLimitHit callback to fire")
	}
}

func TestParseCompilerDiagnostics(t *testing.T) {
	stderr := `/workspace/src/main.c:12:5: error: 'undeclared_var' undeclared (first use in this function)
include/utils.h:4:1: warning: no return statement in function returning non-void
`
	diags := ParseCompilerDiagnostics(stderr)
	if len(diags) != 2 {
		t.Fatalf("expected 2 diagnostics, got %d", len(diags))
	}
	if diags[0].File != "src/main.c" || diags[0].Line != 12 || diags[0].Column != 5 || diags[0].Severity != "error" {
		t.Fatalf("unexpected first diagnostic: %+v", diags[0])
	}
	if diags[1].File != "include/utils.h" || diags[1].Severity != "warning" {
		t.Fatalf("unexpected second diagnostic: %+v", diags[1])
	}
}

func TestBuildTerminationDiagnostic(t *testing.T) {
	if d := BuildTerminationDiagnostic(137, true, 3.0, false, false, false); d.Code != TermTimeLimitExceeded {
		t.Fatalf("expected TIME_LIMIT_EXCEEDED, got %+v", d)
	}
	if d := BuildTerminationDiagnostic(137, false, 3.0, true, false, false); d.Code != TermMemoryLimitExceeded {
		t.Fatalf("expected MEMORY_LIMIT_EXCEEDED, got %+v", d)
	}
	if d := BuildTerminationDiagnostic(137, false, 3.0, false, true, false); d.Code != TermOutputLimitExceeded {
		t.Fatalf("expected OUTPUT_LIMIT_EXCEEDED, got %+v", d)
	}
	if d := BuildTerminationDiagnostic(139, false, 3.0, false, false, false); d.Code != TermRuntimeError || d.Signal != "SIGSEGV" {
		t.Fatalf("expected RUNTIME_ERROR SIGSEGV, got %+v", d)
	}
}

// Integration security tests against the built voltc-sandbox Docker image.
// Run with: VOLTC_INTEGRATION=1 go test -v ./internal/sandbox/...
func TestSecuritySandboxSuite(t *testing.T) {
	if os.Getenv("VOLTC_INTEGRATION") != "1" {
		t.Skip("skipping Docker sandbox integration tests; set VOLTC_INTEGRATION=1 to run")
	}

	mgr := NewManager(DefaultSandboxImage, "")

	runCase := func(name string, req RunRequest) (TerminationDiagnostic, Telemetry, string) {
		t.Helper()
		var outBuf bytes.Buffer
		var diag TerminationDiagnostic
		var tel Telemetry
		var wg sync.WaitGroup
		wg.Add(1)

		_, err := mgr.Start(context.Background(), req, StreamCallbacks{
			OnOutput: func(_ string, data []byte) {
				outBuf.Write(data)
			},
			OnCompiled: func(_ int64, _ []string, _ []CompilerDiagnostic) {},
			OnTerminated: func(d TerminationDiagnostic, tl Telemetry) {
				diag = d
				tel = tl
				wg.Done()
			},
		})
		if err != nil {
			t.Fatalf("%s: failed to start: %v", name, err)
		}
		wg.Wait()
		return diag, tel, outBuf.String()
	}

	t.Run("InfiniteLoop", func(t *testing.T) {
		diag, _, _ := runCase("InfiniteLoop", RunRequest{
			Compiler:   "tcc",
			TimeoutSec: 2,
			Files: []linker.SourceFile{{
				Path:    "main.c",
				Content: `int main(void) { while(1) {} return 0; }`,
			}},
		})
		if diag.Code != TermTimeLimitExceeded {
			t.Fatalf("expected TIME_LIMIT_EXCEEDED, got %+v", diag)
		}
	})

	t.Run("ForkBomb", func(t *testing.T) {
		diag, _, _ := runCase("ForkBomb", RunRequest{
			Compiler:   "tcc",
			TimeoutSec: 2,
			Files: []linker.SourceFile{{
				Path:    "main.c",
				Content: `#include <unistd.h>` + "\n" + `int main(void) { while(1) { fork(); } return 0; }`,
			}},
		})
		if diag.Code != TermTimeLimitExceeded && diag.Code != TermRuntimeError {
			t.Fatalf("expected fork bomb to be stopped cleanly, got %+v", diag)
		}
	})

	t.Run("MemoryBomb", func(t *testing.T) {
		diag, _, _ := runCase("MemoryBomb", RunRequest{
			Compiler:   "gcc-c17",
			TimeoutSec: 3,
			Files: []linker.SourceFile{{
				Path: "main.c",
				Content: `#include <stdlib.h>
#include <string.h>
int main(void) {
  for (int i = 0; i < 200; i++) {
    void *p = malloc(1024 * 1024);
    if (!p) break;
    memset(p, 1, 1024 * 1024);
  }
  return 0;
}`,
			}},
		})
		if diag.Code != TermMemoryLimitExceeded && diag.Code != TermRuntimeError {
			t.Fatalf("expected memory bomb termination, got %+v", diag)
		}
	})

	t.Run("OutputFlood", func(t *testing.T) {
		diag, tel, _ := runCase("OutputFlood", RunRequest{
			Compiler:   "tcc",
			TimeoutSec: 5,
			Files: []linker.SourceFile{{
				Path:    "main.c",
				Content: `#include <stdio.h>` + "\n" + `int main(void) { while(1) printf("xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx\n"); return 0; }`,
			}},
		})
		if diag.Code != TermOutputLimitExceeded {
			t.Fatalf("expected OUTPUT_LIMIT_EXCEEDED, got %+v", diag)
		}
		if tel.OutputBytes > MaxOutputBytes {
			t.Fatalf("output exceeded 64 KB cap: %d", tel.OutputBytes)
		}
	})

	t.Run("MultiFileCompilation", func(t *testing.T) {
		diag, tel, out := runCase("MultiFileCompilation", RunRequest{
			Compiler:   "tcc",
			TimeoutSec: 3,
			Files: []linker.SourceFile{
				{Path: "include/calc.h", Content: `#ifndef CALC_H` + "\n" + `#define CALC_H` + "\n" + `int add(int a, int b);` + "\n" + `#endif`},
				{Path: "src/calc.c", Content: `#include "calc.h"` + "\n" + `int add(int a, int b) { return a + b; }`},
				{Path: "src/main.c", Content: `#include <stdio.h>` + "\n" + `#include "calc.h"` + "\n" + `int main(void) { printf("SUM=%d\n", add(20, 22)); return 0; }`},
			},
		})
		if diag.Code != TermSuccess || tel.ExitCode != 0 {
			t.Fatalf("expected SUCCESS, got %+v (tel: %+v, out: %s)", diag, tel, out)
		}
		if !strings.Contains(out, "SUM=42") {
			t.Fatalf("expected SUM=42 in output, got %q", out)
		}
	})
}
