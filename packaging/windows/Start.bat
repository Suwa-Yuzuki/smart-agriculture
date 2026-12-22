@echo off
setlocal
chcp 65001 >nul
pushd "%~dp0"
if not exist "runtime\node.exe" (
    echo Extract the entire ZIP first, then double-click Start.bat.
    pause
    exit /b 1
)
set "NODE_OPTIONS="
set "NODE_PATH="
"runtime\node.exe" "backend\launch.cjs"
if errorlevel 1 pause
popd
