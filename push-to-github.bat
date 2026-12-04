@echo off
setlocal
title Cadence — Push to GitHub
cd /d "%~dp0"

set "GIT=C:\Program Files\Git\cmd\git.exe"
if not exist "%GIT%" set "GIT=git"

echo.
echo   Cadence — Push to GitHub
echo   ------------------------
echo.

for /f "delims=" %%i in ('"%GIT%" status --porcelain') do set "HAS_CHANGES=1"

if defined HAS_CHANGES (
  echo   Found updated files to save.
  set /p "MSG=  Optional short note (or press Enter): "
  if not defined MSG set "MSG=Update Cadence"
  "%GIT%" add .
  "%GIT%" commit -m "%MSG%"
  echo.
)

echo   Pushing to GitHub (sign in via browser if prompted)...
echo.
"%GIT%" push -u origin main

if errorlevel 1 (
  echo.
  echo   Push did not finish. Check the message above and try again.
) else (
  echo.
  echo   Done! Your files are now on GitHub:
  echo   https://github.com/CriticalVuln/fitnesstracker
)

echo.
pause
