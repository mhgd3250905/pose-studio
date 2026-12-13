@echo off
setlocal DisableDelayedExpansion
set "PATH=%~dp0runtime;%PATH%"
set "CHROMIUM_PATH=%~dp0runtime\chromium\chrome.exe"
if not defined POSE_STUDIO_PROPS_DIR set "POSE_STUDIO_PROPS_DIR=%LOCALAPPDATA%\PoseStudio\props"
set "NODE_PATH="
set "NODE_OPTIONS="
"%~dp0runtime\node.exe" "%~dp0tools\pose-cli.mjs" %*
exit /b %errorlevel%
