# CiteForge One-Click Local Dev Launcher (Windows PowerShell)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "Starting CiteForge API (http://localhost:8000)..." -ForegroundColor Cyan
$apiProc = Start-Process -FilePath "$root\apps\api\.venv\Scripts\uvicorn.exe" `
    -ArgumentList "app.main:app", "--reload", "--port", "8000" `
    -WorkingDirectory "$root\apps\api" `
    -PassThru

Write-Host "Starting CiteForge Web (http://localhost:3000)..." -ForegroundColor Green
$webProc = Start-Process -FilePath "pnpm.cmd" `
    -ArgumentList "dev" `
    -WorkingDirectory "$root\apps\web" `
    -PassThru

Write-Host ""
Write-Host "CiteForge is running!" -ForegroundColor Yellow
Write-Host "  Web Workbench : http://localhost:3000"
Write-Host "  Swagger Docs  : http://localhost:8000/docs"
Write-Host "Press Ctrl+C to stop both services."

try {
    Wait-Process -Id $apiProc.Id, $webProc.Id
} finally {
    if (!$apiProc.HasExited) { Stop-Process -Id $apiProc.Id -Force -ErrorAction SilentlyContinue }
    if (!$webProc.HasExited) { Stop-Process -Id $webProc.Id -Force -ErrorAction SilentlyContinue }
}
