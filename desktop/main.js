const { app, BrowserWindow, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const net = require('net');
const { spawn } = require('child_process');

let PORT = process.env.VOLTC_PORT || '0';
let backendProc = null;
let mainWindow = null;

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close(() => resolve(String(addr.port)));
    });
  });
}

function resolveBackendBinary() {
  const exeName = process.platform === 'win32' ? 'voltc-server.exe' : 'voltc-server';
  const packagedPath = path.join(process.resourcesPath, 'bin', exeName);
  if (app.isPackaged && fs.existsSync(packagedPath)) {
    return packagedPath;
  }
  const devBinPath = path.join(__dirname, '..', 'backend', 'bin', exeName);
  if (fs.existsSync(devBinPath)) {
    return devBinPath;
  }
  return null;
}

function resolveSeccompPath() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'seccomp-voltc.json');
  }
  return path.join(__dirname, '..', 'sandbox', 'seccomp-voltc.json');
}

function startBackend() {
  const binPath = resolveBackendBinary();
  if (!binPath) {
    console.warn('[VoltC Desktop] Backend binary not found; assuming external backend or dev server.');
    return;
  }

  const env = {
    ...process.env,
    PORT,
    VOLTC_BIND_LOCAL: '1',
    VOLTC_SANDBOX_IMAGE: process.env.VOLTC_SANDBOX_IMAGE || 'voltc-sandbox:latest',
    VOLTC_SECCOMP_PATH: resolveSeccompPath(),
  };

  backendProc = spawn(binPath, [], { env, stdio: 'inherit', windowsHide: true });
  backendProc.on('exit', (code) => {
    console.log(`[VoltC Backend] exited with code ${code}`);
    backendProc = null;
  });
}

function waitForBackend(retries = 20) {
  return new Promise((resolve) => {
    const attempt = (n) => {
      const req = http.get(`http://127.0.0.1:${PORT}/api/health`, (res) => {
        res.resume();
        resolve(true);
      });
      req.on('error', () => {
        if (n <= 0) {
          resolve(false);
        } else {
          setTimeout(() => attempt(n - 1), 150);
        }
      });
    };
    attempt(retries);
  });
}

async function createWindow() {
  if (PORT === '0') {
    PORT = await getFreePort();
  }
  process.env.VOLTC_PORT = PORT;
  startBackend();
  await waitForBackend();

  mainWindow = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 900,
    minHeight: 600,
    title: 'LiteC v2 — Offline C Compiler & Multi-File IDE',
    icon: path.join(__dirname, 'litec.ico'),
    backgroundColor: '#09090b',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      additionalArguments: [`--voltc-port=${PORT}`],
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Zoom In (Ctrl++ / Ctrl+=), Zoom Out (Ctrl+-), Reset Zoom (Ctrl+0)
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if ((input.control || input.meta) && input.type === 'keyDown') {
      const wc = mainWindow.webContents;
      const cur = wc.getZoomFactor();
      if (input.key === '=' || input.key === '+') {
        event.preventDefault();
        wc.setZoomFactor(Math.min(2.0, Math.round((cur + 0.1) * 10) / 10));
      } else if (input.key === '-' || input.key === '_') {
        event.preventDefault();
        wc.setZoomFactor(Math.max(0.6, Math.round((cur - 0.1) * 10) / 10));
      } else if (input.key === '0') {
        event.preventDefault();
        wc.setZoomFactor(1.0);
      }
    }
  });

  // Open external links in default OS browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  if (process.env.VOLTC_DEV === '1') {
    await mainWindow.loadURL('http://localhost:5173');
  } else {
    const prodHtml = app.isPackaged
      ? path.join(__dirname, 'frontend', 'index.html')
      : path.join(__dirname, '..', 'frontend', 'dist', 'index.html');
    await mainWindow.loadFile(prodHtml);
  }
}

app.whenReady().then(createWindow);

app.on('before-quit', () => {
  if (backendProc) {
    backendProc.kill();
    backendProc = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
