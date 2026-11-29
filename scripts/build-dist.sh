#!/usr/bin/env bash
# Build the static site Cloudflare serves (wrangler.jsonc -> assets.directory).
# Vectura is no-build: this only copies the runtime tree into dist/.
# Cloudflare rejects any static asset over 25 MiB, so an oversized file fails the build
# loudly instead of being dropped (a silently missing asset ships a broken feature).
set -euo pipefail

cd "$(dirname "$0")/.."
DIST="${DIST_DIR:-dist}"
MAX_BYTES=$((25 * 1024 * 1024))
INCLUDE=(index.html src assets patterns user-presets examples)

rm -rf "$DIST"
mkdir -p "$DIST"
cp -R "${INCLUDE[@]}" "$DIST/"
find "$DIST" \( -name '.DS_Store' -o -name '.gitkeep' \) -type f -delete

oversized="$(find "$DIST" -type f -size +"${MAX_BYTES}"c)"
if [ -n "$oversized" ]; then
  echo "build-dist: these files exceed Cloudflare's 25 MiB per-asset limit:" >&2
  echo "$oversized" >&2
  exit 1
fi

echo "build-dist: $(find "$DIST" -type f | wc -l | tr -d ' ') files, $(du -sh "$DIST" | cut -f1) in $DIST/"
