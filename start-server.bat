@echo off
title Cadence Local Server (127.0.0.1:4173)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1" -Port 4173 -Open
if errorlevel 1 pause
