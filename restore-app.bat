@echo off
title Cadence — Restore App Backup
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0backup-tools.ps1" -Action restore
pause
