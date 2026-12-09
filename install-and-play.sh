#!/usr/bin/env bash
set -e

echo "============================================"
echo "  BREA WORLDS 2 - Bitdawn Studios"
echo "============================================"
echo ""

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed. Please install Node.js 20+ from https://nodejs.org/"
  exit 1
fi

if [ ! -d "node_modules" ]; then
  echo "Installing Breaworlds 2 dependencies..."
  npm install
fi

echo "Starting Breaworlds 2 server on http://localhost:3000 ..."
if command -v open >/dev/null 2>&1; then
  (sleep 2 && open "http://localhost:3000") &
elif command -v xdg-open >/dev/null 2>&1; then
  (sleep 2 && xdg-open "http://localhost:3000") &
fi

npm run dev
