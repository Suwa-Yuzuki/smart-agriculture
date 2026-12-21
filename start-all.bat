@echo off
setlocal
cd /d "%~dp0"
title Smart Agriculture 2.1 - Preflight

set "NO_PAUSE=0"
if /I "%~1"=="--no-pause" set "NO_PAUSE=1"
if /I "%~2"=="--no-pause" set "NO_PAUSE=1"

echo ============================================================
echo   Smart Agriculture Information Management Platform 2.1
echo   Preflight check, then open the launcher dashboard
echo ============================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js was not found in PATH. Install Node.js 18 or later first.
  if "%NO_PAUSE%"=="0" pause
  exit /b 1
)
where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] npm was not found in PATH. Reinstall Node.js with npm included.
  if "%NO_PAUSE%"=="0" pause
  exit /b 1
)
where powershell.exe >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Windows PowerShell was not found. This launcher requires Windows PowerShell 5.1 or later.
  if "%NO_PAUSE%"=="0" pause
  exit /b 1
)

if not exist "backend\.env" (
  if exist "backend\.env.example" (
    copy /Y "backend\.env.example" "backend\.env" >nul
    echo [SETUP] Created backend\.env from backend\.env.example. Review database settings if needed.
  )
)
if not exist "frontend\.env" (
  if exist "frontend\.env.example" (
    copy /Y "frontend\.env.example" "frontend\.env" >nul
    echo [SETUP] Created frontend\.env from frontend\.env.example.
  )
)

if not exist "backend\node_modules\express" (
  echo [SETUP] Installing backend dependencies. This can take a few minutes...
  pushd "backend"
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    popd
    echo [ERROR] Backend dependency installation failed.
    if "%NO_PAUSE%"=="0" pause
    exit /b 1
  )
  popd
)

if not exist "frontend\node_modules\vite\bin\vite.js" (
  echo [SETUP] Installing frontend dependencies. This can take a few minutes...
  pushd "frontend"
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    popd
    echo [ERROR] Frontend dependency installation failed.
    if "%NO_PAUSE%"=="0" pause
    exit /b 1
  )
  popd
)

if not exist "start-all.ps1" (
  echo [ERROR] start-all.ps1 was not found next to this script.
  if "%NO_PAUSE%"=="0" pause
  exit /b 1
)

rem Windows PowerShell 5.1 reads UTF-8 scripts correctly only when they carry a BOM.
rem Repair the BOM automatically if an editor stripped it from start-all.ps1.
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference = 'Stop'; $p = Join-Path '%~dp0' 'start-all.ps1'; $b = [System.IO.File]::ReadAllBytes($p); if ($b.Length -lt 3 -or $b[0] -ne 0xEF -or $b[1] -ne 0xBB -or $b[2] -ne 0xBF) { $t = [System.IO.File]::ReadAllText($p, [System.Text.Encoding]::UTF8); [System.IO.File]::WriteAllText($p, $t, (New-Object System.Text.UTF8Encoding($true))) }"
if errorlevel 1 (
  echo [ERROR] start-all.ps1 must be saved as UTF-8 with BOM for Windows PowerShell 5.1.
  if "%NO_PAUSE%"=="0" pause
  exit /b 1
)

echo [LAUNCH] Opening the launcher dashboard...
start "" powershell.exe -NoProfile -STA -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0start-all.ps1" %*
endlocal
