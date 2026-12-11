#!/usr/bin/env bash
set -e

echo "Starting Breaworlds 2..."
sleep 1
if command -v open >/dev/null 2>&1; then
  open "https://breaworlds.ai.studio" >/dev/null 2>&1 || true
elif command -v xdg-open >/dev/null 2>&1; then
  xdg-open "https://breaworlds.ai.studio" >/dev/null 2>&1 || true
fi
