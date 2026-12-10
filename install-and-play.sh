#!/usr/bin/env bash
set -e

if command -v node >/dev/null 2>&1 && [ ! -d "node_modules" ]; then
  npm install --silent >/dev/null 2>&1 || true
fi

if command -v open >/dev/null 2>&1; then
  open "https://breaworlds.ai.studio" >/dev/null 2>&1 || true
elif command -v xdg-open >/dev/null 2>&1; then
  xdg-open "https://breaworlds.ai.studio" >/dev/null 2>&1 || true
fi
