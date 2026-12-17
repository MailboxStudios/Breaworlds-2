@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"
title Breaworlds 2

set "GAME_URL=https://breaworlds.ai.studio"

echo ============================================
echo   BREA WORLDS 2 - Launcher ^& Installer
echo ============================================
echo.
echo Downloading.....

if exist "package.json" (
  if not exist "node_modules" (
    where npm >nul 2>nul
    if !errorlevel! equ 0 (
      call npm install --no-audit --no-fund --prefer-offline >nul 2>nul
    )
  )
)

if not exist "Breaworlds 2.exe" (
  if exist "desktop\Breaworlds2.cs" (
    set "CSC_BIN="
    if exist "%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" (
      set "CSC_BIN=%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
    ) else if exist "%SystemRoot%\Microsoft.NET\Framework\v4.0.30319\csc.exe" (
      set "CSC_BIN=%SystemRoot%\Microsoft.NET\Framework\v4.0.30319\csc.exe"
    )
    if defined CSC_BIN (
      call "!CSC_BIN!" /nologo /target:winexe /optimize+ /out:"Breaworlds 2.exe" "desktop\Breaworlds2.cs" >nul 2>nul
    ) else if exist "desktop\build-exe.ps1" (
      powershell -NoProfile -ExecutionPolicy Bypass -File "desktop\build-exe.ps1" >nul 2>nul
    )
  )
)

if not exist "Breaworlds 2.exe" (
  powershell -NoProfile -Command "try { Invoke-WebRequest -Uri '%GAME_URL%/api/download/exe' -OutFile 'Breaworlds 2.exe' -UseBasicParsing } catch {}" >nul 2>nul
)

echo Downloaded! Starting Breaworlds 2...
timeout /t 1 /nobreak >nul 2>nul

if exist "Breaworlds 2.exe" (
  start "" "Breaworlds 2.exe"
) else (
  start "" "%GAME_URL%"
)

exit /b 0
