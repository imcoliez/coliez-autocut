@echo off
chcp 65001 >nul
title Coliez Studio - Kurulum / Setup
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\install.ps1"
echo.
pause
