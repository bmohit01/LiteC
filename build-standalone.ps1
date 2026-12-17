`# Build VoltC as a standalone portable Windows .exe (no Docker/Go/Node needed to run the output)
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Root

Write-Host "=== Building Standalone VoltC Desktop App ===" -ForegroundColor Yellow

# 1. Build Go backend binary
Write-Host "[1/3] Compiling Go backend..." -ForegroundColor Cyan
New-Item -ItemType Directory -Force -Path "./backend/bin" | Out-Null
Push-Location "./backend"
go build -ldflags="-s -w" -o "./bin/voltc-server.exe" .
Pop-Location

# 2. Build React frontend
Write-Host "[2/3] Building React frontend..." -ForegroundColor Cyan
Push-Location "./frontend"
npm install
npm run build
Pop-Location

# 3. Package standalone Electron .exe
Write-Host "[3/3] Packaging standalone VoltC.exe..." -ForegroundColor Cyan
Push-Location "./desktop"
npm install
npm run dist:win
Pop-Location

Write-Host "Done! Standalone app created in: d:\C compiler\desktop\dist-app\" -ForegroundColor Green
