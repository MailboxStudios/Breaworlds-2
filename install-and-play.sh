#!/usr/bin/env bash
set -e

echo "============================================"
echo "  BREA WORLDS 2 - Bitdawn Studios"
echo "  Web Portal: https://breaworlds.ai.studio"
echo "============================================"
echo ""

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed. Please install Node.js 20+ from https://nodejs.org/"
  exit 1
fi

if [ ! -d "node_modules" ]; then
  echo "Installing Breaworlds 2 Node.js dependencies..."
  npm install
fi

export APP_URL="https://breaworlds.ai.studio"
echo "Opening Breaworlds 2 in your browser at https://breaworlds.ai.studio ..."
if command -v open >/dev/null 2>&1; then
  open "https://breaworlds.ai.studio" || true
elif command -v xdg-open >/dev/null 2>&1; then
  xdg-open "https://breaworlds.ai.studio" || true
fi

echo "Starting local Node.js server on http://localhost:3000 ..."
npm run dev
