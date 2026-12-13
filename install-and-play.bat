@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"
title Breaworlds 2

echo ============================================
echo   BREA WORLDS 2 - Windows Launcher
echo ============================================
echo.

if not exist "Breaworlds 2.exe" (
  if exist "desktop\Breaworlds2.cs" (
    set "CSC_BIN="
    if exist "%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" (
      set "CSC_BIN=%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
    ) else if exist "%SystemRoot%\Microsoft.NET\Framework\v4.0.30319\csc.exe" (
      set "CSC_BIN=%SystemRoot%\Microsoft.NET\Framework\v4.0.30319\csc.exe"
    )
    if defined CSC_BIN (
      echo Building Breaworlds 2.exe...
      call "!CSC_BIN!" /nologo /target:winexe /optimize+ /out:"Breaworlds 2.exe" "desktop\Breaworlds2.cs"
    ) else if exist "desktop\build-exe.ps1" (
      powershell -NoProfile -ExecutionPolicy Bypass -File "desktop\build-exe.ps1" >nul 2>nul
    )
  )
)

if exist "Breaworlds 2.exe" (
  echo Launching Breaworlds 2.exe...
  start "" "Breaworlds 2.exe"
) else (
  echo Launching Breaworlds 2...
  start "" "https://ais-pre-5ii74it4uyumlwco4ilz67-1032899516452.europe-west2.run.app"
)

if exist "package.json" (
  if not exist "node_modules" (
    where npm >nul 2>nul
    if !errorlevel! equ 0 (
      start "" /min cmd /c "npm install --no-audit --no-fund --prefer-offline"
    )
  )
)

exit /b 0
