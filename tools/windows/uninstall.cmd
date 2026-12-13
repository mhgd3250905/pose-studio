@echo off
setlocal DisableDelayedExpansion
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0register.ps1" -Uninstall
if errorlevel 1 (
  pause
  exit /b 1
)
echo Restart your terminal and Codex.
pause
