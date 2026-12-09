@echo off
title Breaworlds 2 Installer ^& Web Launcher
echo ============================================
echo   BREA WORLDS 2 - Bitdawn Studios
echo   Web Portal: https://breaworlds.ai.studio
echo ============================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo Node.js is not installed!
  echo Please install Node.js 20+ from https://nodejs.org/ and run this file again.
  start "" "https://nodejs.org/"
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Installing Breaworlds 2 Node.js dependencies...
  call npm install
  if %errorlevel% neq 0 (
    echo Installation failed. Check your internet connection and try again.
    pause
    exit /b 1
  )
)

set "APP_URL=https://breaworlds.ai.studio"
echo Opening Breaworlds 2 in your browser at https://breaworlds.ai.studio ...
start "" "https://breaworlds.ai.studio"

echo Starting local Node.js server on http://localhost:3000 ...
call npm run dev
pause
