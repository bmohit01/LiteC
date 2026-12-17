# VoltC One-Click Desktop Launcher
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Root

Write-Host "=== VoltC Desktop Launcher ===" -ForegroundColor Yellow

# 1. Check prerequisites
$missing = @()
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { $missing += "Docker.DockerDesktop" }
if (-not (Get-Command go -ErrorAction SilentlyContinue))     { $missing += "GoLang.Go" }
if (-not (Get-Command node -ErrorAction SilentlyContinue))   { $missing += "OpenJS.NodeJS.LTS" }

if ($missing.Count -gt 0) {
    Write-Host "Missing tools: $($missing -join ', ')" -ForegroundColor Red
    $ans = Read-Host "Install missing tools with winget now? (y/n)"
    if ($ans -eq 'y' -or $ans -eq 'Y') {
        foreach ($pkg in $missing) {
            winget install --id $pkg --accept-source-agreements --accept-package-agreements
        }
        Write-Host "Installation complete! Please restart PowerShell (and start Docker Desktop), then run .\VoltC.bat again." -ForegroundColor Green
        exit 0
    } else {
        Write-Host "Please install the missing tools and re-run VoltC.bat." -ForegroundColor Yellow
        exit 1
    }
}

# 2. Build sandbox image if Docker daemon is running
$dockerOk = $false
try { docker info *> $null; if ($LASTEXITCODE -eq 0) { $dockerOk = $true } } catch {}
if ($dockerOk) {
    $imgExists = docker images -q voltc-sandbox:latest
    if (-not $imgExists) {
        Write-Host "[1/4] Building C sandbox Docker image..." -ForegroundColor Cyan
        docker build -t voltc-sandbox:latest ./sandbox
    } else {
        Write-Host "[1/4] Sandbox image ready." -ForegroundColor Green
    }
} else {
    Write-Host "[1/4] Docker not running - using Standalone Local C Compiler mode." -ForegroundColor Yellow
}

# 3. Build Go backend
if (-not (Test-Path "./backend/bin/voltc-server.exe")) {
    Write-Host "[2/4] Building Go backend..." -ForegroundColor Cyan
    New-Item -ItemType Directory -Force -Path "./backend/bin" | Out-Null
    Push-Location "./backend"
    go build -ldflags="-s -w" -o "./bin/voltc-server.exe" .
    Pop-Location
} else {
    Write-Host "[2/4] Go backend ready." -ForegroundColor Green
}

# 4. Build Frontend
if (-not (Test-Path "./frontend/dist/index.html")) {
    Write-Host "[3/4] Building React frontend..." -ForegroundColor Cyan
    Push-Location "./frontend"
    npm install
    npm run build
    Pop-Location
} else {
    Write-Host "[3/4] Frontend bundle ready." -ForegroundColor Green
}

# 5. Launch Electron Desktop App
Write-Host "[4/4] Launching VoltC Desktop App..." -ForegroundColor Cyan
Push-Location "./desktop"
if (-not (Test-Path "./node_modules")) {
    npm install
}
npm start
Pop-Location
