#!/usr/bin/env bash
set -e

echo "Starting Breaworlds 2..."
sleep 1
if command -v open >/dev/null 2>&1; then
  open "https://ais-pre-5ii74it4uyumlwco4ilz67-1032899516452.europe-west2.run.app" >/dev/null 2>&1 || true
elif command -v xdg-open >/dev/null 2>&1; then
  xdg-open "https://ais-pre-5ii74it4uyumlwco4ilz67-1032899516452.europe-west2.run.app" >/dev/null 2>&1 || true
fi
