@echo off
title Cadence — Save App Backup
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0backup-tools.ps1" -Action backup
pause
