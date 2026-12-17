#!/bin/sh
# Builds the guest template mockup into GT_OUT (default /tmp/nextap-guest-templates).
# Run from anywhere after `npm ci` in the repo root. Needs node and python3.
set -e
export PYTHONDONTWRITEBYTECODE=1
cd "$(dirname "$0")"
REPO=$(cd ../../../.. && pwd)
export GT_OUT="${GT_OUT:-/tmp/nextap-guest-templates}"
export GT_WORK="${GT_WORK:-$GT_OUT-work}"
mkdir -p "$GT_OUT" "$GT_WORK"
"$REPO/node_modules/.bin/esbuild" render.ts --bundle --platform=node --format=esm --outfile="$GT_WORK/render.mjs" --log-level=warning
node "$GT_WORK/render.mjs"
python3 build.py
python3 bt_images.py
python3 gen_index.py
python3 gen_apps.py
echo "Built: $GT_OUT/index.html (serve the folder, e.g. python3 -m http.server -d \"$GT_OUT\")"
