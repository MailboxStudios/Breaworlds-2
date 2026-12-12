#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
echo "Building Breaworlds 2.apk..."
gradle :app:assembleRelease
cp "app/build/outputs/apk/release/Breaworlds 2.apk" "../Breaworlds 2.apk"
echo "Built ../Breaworlds 2.apk!"
