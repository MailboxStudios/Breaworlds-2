@echo off
title Breaworlds 2
if not exist "node_modules" (
  where node >nul 2>nul && (
    call npm install --silent >nul 2>nul
  )
)
start "" "https://breaworlds.ai.studio"
exit /b 0
