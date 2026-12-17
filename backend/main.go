package main

import (
	"encoding/json"
	"log"
	"net/http"
	"os"
	"sync"

	"github.com/gorilla/websocket"
	"github.com/voltc/backend/internal/sandbox"
)

var upgrader = websocket.Upgrader{
	ReadBufferSize:  4096,
	WriteBufferSize: 8192,
	CheckOrigin: func(r *http.Request) bool {
		return true
	},
}

type wsClientMsg struct {
	Type    string          `json:"type"` // "run" | "debug" | "debug_cmd" | "stdin" | "stop"
	Payload json.RawMessage `json:"payload,omitempty"`
	Data    string          `json:"data,omitempty"`
}

type wsServerMsg struct {
	Type        string                         `json:"type"` // "output" | "compiled" | "step_state" | "terminated" | "error"
	Stream      string                         `json:"stream,omitempty"`
	Data        string                         `json:"data,omitempty"`
	CompileMs   int64                          `json:"compileMs,omitempty"`
	AutoFlags   []string                       `json:"autoFlags,omitempty"`
	Diagnostics []sandbox.CompilerDiagnostic   `json:"diagnostics,omitempty"`
	StepState   *sandbox.StepState             `json:"stepState,omitempty"`
	Termination *sandbox.TerminationDiagnostic `json:"termination,omitempty"`
	Telemetry   *sandbox.Telemetry             `json:"telemetry,omitempty"`
}

func main() {
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	sandboxImage := os.Getenv("VOLTC_SANDBOX_IMAGE")
	seccompPath := os.Getenv("VOLTC_SECCOMP_PATH")

	mgr := sandbox.NewManager(sandboxImage, seccompPath)

	mux := http.NewServeMux()
	mux.HandleFunc("/api/health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{
			"status": "ok",
			"engine": "voltc-go-backend",
			"image":  mgr.Image,
		})
	})

	mux.HandleFunc("/api/components", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, []map[string]any{
			{
				"name":   "Compiler Engine",
				"config": "TinyCC (default <100ms) + GCC C99/C11/C17/C23",
				"status": "active",
			},
			{
				"name":   "Sandbox Isolation",
				"config": "Alpine Linux, --network=none, --read-only, --cap-drop=ALL, nobody (65534), 16MB tmpfs, seccomp",
				"status": "active",
			},
			{
				"name":   "Timeout Guard",
				"config": "Compile: 5s | Exec: 3s (1-10s) | Stdin Idle: 30s | PGID SIGKILL",
				"status": "active",
			},
			{
				"name":   "Output Flood Limiter",
				"config": "64 KB max combined stdout/stderr, 8 KB / 100ms burst throttle",
				"status": "active",
			},
			{
				"name":   "Resource Caps (cgroups & ulimit)",
				"config": "64 MB RAM, 0.5 CPU, 32 PIDs, 2 MB RLIMIT_FSIZE",
				"status": "active",
			},
		})
	})

	mux.HandleFunc("/ws/execute", func(w http.ResponseWriter, r *http.Request) {
		handleExecuteWS(w, r, mgr)
	})

	host := ""
	if os.Getenv("VOLTC_BIND_LOCAL") == "1" {
		host = "127.0.0.1"
	}
	log.Printf("VoltC backend listening on %s:%s (sandbox image: %s)", host, port, mgr.Image)
	if err := http.ListenAndServe(host+":"+port, withCORS(mux)); err != nil {
		log.Fatalf("server error: %v", err)
	}
}

func handleExecuteWS(w http.ResponseWriter, r *http.Request, mgr *sandbox.Manager) {
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Printf("websocket upgrade failed: %v", err)
		return
	}
	defer conn.Close()

	var writeMu sync.Mutex
	send := func(msg wsServerMsg) {
		writeMu.Lock()
		defer writeMu.Unlock()
		_ = conn.WriteJSON(msg)
	}

	var activeSess *sandbox.Session
	var activeDebug *sandbox.DebugSession
	var sessMu sync.Mutex

	stopAll := func() {
		if activeSess != nil {
			activeSess.Stop()
			activeSess = nil
		}
		if activeDebug != nil {
			activeDebug.Stop()
			activeDebug = nil
		}
	}

	defer func() {
		sessMu.Lock()
		stopAll()
		sessMu.Unlock()
	}()

	for {
		var msg wsClientMsg
		if err := conn.ReadJSON(&msg); err != nil {
			return
		}

		switch msg.Type {
		case "run":
			var req sandbox.RunRequest
			if err := json.Unmarshal(msg.Payload, &req); err != nil {
				send(wsServerMsg{Type: "error", Data: "Invalid run payload: " + err.Error()})
				continue
			}

			sessMu.Lock()
			stopAll()
			sessMu.Unlock()

			sess, err := mgr.Start(r.Context(), req, sandbox.StreamCallbacks{
				OnOutput: func(stream string, data []byte) {
					send(wsServerMsg{Type: "output", Stream: stream, Data: string(data)})
				},
				OnCompiled: func(compileMs int64, autoFlags []string, diags []sandbox.CompilerDiagnostic) {
					send(wsServerMsg{
						Type:        "compiled",
						CompileMs:   compileMs,
						AutoFlags:   autoFlags,
						Diagnostics: diags,
					})
				},
				OnTerminated: func(diag sandbox.TerminationDiagnostic, tel sandbox.Telemetry) {
					send(wsServerMsg{
						Type:        "terminated",
						Termination: &diag,
						Telemetry:   &tel,
					})
				},
			})
			if err != nil {
				send(wsServerMsg{Type: "error", Data: err.Error()})
				continue
			}

			sessMu.Lock()
			activeSess = sess
			sessMu.Unlock()

		case "debug":
			var req sandbox.RunRequest
			if err := json.Unmarshal(msg.Payload, &req); err != nil {
				send(wsServerMsg{Type: "error", Data: "Invalid debug payload: " + err.Error()})
				continue
			}

			sessMu.Lock()
			stopAll()
			sessMu.Unlock()

			ds, err := mgr.StartDebug(r.Context(), req, sandbox.DebugCallbacks{
				OnOutput: func(stream string, data []byte) {
					send(wsServerMsg{Type: "output", Stream: stream, Data: string(data)})
				},
				OnCompiled: func(compileMs int64, autoFlags []string, diags []sandbox.CompilerDiagnostic) {
					send(wsServerMsg{
						Type:        "compiled",
						CompileMs:   compileMs,
						AutoFlags:   autoFlags,
						Diagnostics: diags,
					})
				},
				OnStep: func(st sandbox.StepState) {
					send(wsServerMsg{
						Type:      "step_state",
						StepState: &st,
					})
				},
				OnTerminated: func(diag sandbox.TerminationDiagnostic, tel sandbox.Telemetry) {
					send(wsServerMsg{
						Type:        "terminated",
						Termination: &diag,
						Telemetry:   &tel,
					})
				},
			})
			if err != nil {
				send(wsServerMsg{Type: "error", Data: err.Error()})
				continue
			}

			sessMu.Lock()
			activeDebug = ds
			sessMu.Unlock()

		case "debug_cmd":
			sessMu.Lock()
			d := activeDebug
			sessMu.Unlock()
			if d != nil {
				_ = d.SendDebugCmd(msg.Data)
			}

		case "stdin":
			sessMu.Lock()
			s := activeSess
			d := activeDebug
			sessMu.Unlock()
			if s != nil {
				_ = s.WriteStdin([]byte(msg.Data))
			} else if d != nil {
				_ = d.WriteStdin([]byte(msg.Data))
			}

		case "stop":
			sessMu.Lock()
			stopAll()
			sessMu.Unlock()
		}
	}
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}
