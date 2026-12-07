@echo off
chcp 65001 >nul
title Coliez AutoCut - Kurulum / Setup
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\install.ps1"
echo.
pause
