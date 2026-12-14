@echo off
chcp 65001 >nul
title Pose Studio CN
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -File "%~dp0deploy\studio\open-cn.ps1"
if errorlevel 1 pause
