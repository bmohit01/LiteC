<<<<<<< HEAD
# VoltC — Ultra-Fast, Lightweight Online C Compiler & Multi-File IDE

VoltC is a cross-platform online C compiler and multi-file IDE engineered for low-end laptops, desktops, tablets, and mobile browsers. It combines **CodeMirror 6**, GPU-accelerated **xterm.js (WebGL + Canvas fallback)**, a **Go 1.22+ WebSocket backend**, and hardened ephemeral **Alpine Linux** Docker sandboxes powered by **TinyCC (`tcc`)** and **GCC**.

---

## Architecture & Monorepo Layout

- `/frontend` — Vite + React + TypeScript + Tailwind CSS IDE with CodeMirror 6, `xterm.js` WebGL terminal, VS Code-style Directory Explorer (File System Access API + IndexedDB VFS + ZIP import/export), and the **Components & Libraries** modal.
- `/backend` — Go 1.22+ server with Gorilla WebSockets (`/ws/execute`), auto-linker (`internal/linker/autolinker.go`), 64 KB output flood guard (`internal/sandbox/limiter.go`), structured diagnostics (`internal/sandbox/diagnostics.go`), and ephemeral Docker sandbox manager (`internal/sandbox/manager.go`).
- `/sandbox` — Hardened Alpine Linux `Dockerfile` (`tcc`, `gcc`, `musl-dev`, `ncurses`, `zlib`, `gmp`, `sqlite3`, `gsl`, `opencl-headers`, `libgomp`) and restrictive `seccomp-voltc.json` profile.
- `/desktop` — Cross-platform Electron desktop application wrapper (`main.js`, `preload.js`, `electron-builder` for Windows `.exe`/portable, macOS `.dmg`, and Linux `.AppImage`) that auto-launches the Go backend alongside the Vite UI.
- `docker-compose.yml` — One-command full-stack orchestration.

---

## Quick Start (One-Command Startup)

```bash
docker-compose up --build
```

Then open **http://localhost:3000** in your browser.

### Local Development (Without Docker for Frontend/Backend)

1. Build the sandbox image:
   ```bash
   docker build -t voltc-sandbox:latest ./sandbox
   ```
2. Start the Go backend:
   ```bash
   cd backend
   go run .
   ```
3. Start the Vite frontend:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

### Desktop Application (Windows / macOS / Linux)

1. Build the sandbox image, Go backend binary, and frontend bundle:
   ```powershell
   docker build -t voltc-sandbox:latest ./sandbox
   cd backend; go build -ldflags="-s -w" -o bin/voltc-server.exe .; cd ..
   cd frontend; npm install; npm run build; cd ..
   ```
2. Launch or package the Electron desktop app:
   ```powershell
   cd desktop
   npm install
   npm start        # Run desktop app immediately
   npm run dist:win # Build Windows installer (.exe) & portable executable
   ```

---

## Security & Sandboxing Controls

Every compile-and-run session executes in a fresh, disposable container with:
- `--network=none`, `--read-only` root filesystem, `--cap-drop=ALL`, `--security-opt=no-new-privileges`, unprivileged user `nobody` (`65534:65534`), and `seccomp-voltc.json`.
- Ephemeral `16 MB` `tmpfs` at `/workspace` wiped immediately after execution.
- Resource caps: `--memory=64m --memory-swap=64m`, `--cpus=0.5`, `--pids-limit=32`, `RLIMIT_FSIZE=2MB`, `RLIMIT_CPU`.
- Hard timeouts: **5s** compile max, **3s** default run (1s–10s configurable), **30s** interactive `stdin` idle timeout, followed by container destruction.
- Output flood guard: **64 KB** combined `stdout`/`stderr` cap with **8 KB / 100ms** burst throttling.

---

## Automated Tests & Security Verification

Run unit tests (auto-linker, 64 KB output flood limiter, compiler & signal diagnostics):

```bash
cd backend
go test -v ./...
```

Run the full Docker sandbox security integration suite (verifies **infinite loops**, **fork bombs**, **memory bombs**, **output floods**, and **multi-file directory compilation**):

```bash
docker build -t voltc-sandbox:latest ./sandbox
cd backend
VOLTC_INTEGRATION=1 go test -v ./internal/sandbox/...
```
=======
# LiteC
VoltC is a cross-platform online C compiler and multi-file IDE engineered for low-end laptops, desktops, tablets, and mobile browsers. It combines **CodeMirror 6**, GPU-accelerated **xterm.js (WebGL + Canvas fallback)**, a **Go 1.22+ WebSocket backend**.
>>>>>>> 1c4e6bde244278fb30cc1806594c6a7b6514d3fd
