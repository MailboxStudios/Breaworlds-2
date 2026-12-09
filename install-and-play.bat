@echo off
title Breaworlds 2 Installer & Launcher
echo ============================================
echo   BREA WORLDS 2 - Bitdawn Studios
echo ============================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo Node.js is not installed!
  echo Please install Node.js 20+ from https://nodejs.org/ and run this file again.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Installing Breaworlds 2 dependencies...
  call npm install
  if %errorlevel% neq 0 (
    echo Installation failed. Check your internet connection and try again.
    pause
    exit /b 1
  )
)

echo Starting Breaworlds 2 server on http://localhost:3000 ...
start "" http://localhost:3000
call npm run dev
pause
