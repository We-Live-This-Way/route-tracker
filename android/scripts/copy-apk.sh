#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/app/build/outputs/apk/debug/app-debug.apk"
DEST_DIR="$ROOT/out-apk"
DEST="$DEST_DIR/route-driver-debug.apk"
mkdir -p "$DEST_DIR"
cp -f "$SRC" "$DEST"
ls -lh "$DEST"
