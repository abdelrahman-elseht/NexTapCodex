#!/bin/bash
# ./run.sh <photos-dir> <out.json> [src-root]   (src-root defaults to this repository's Worker source)
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$HERE/../.." && pwd)
SRC=$(realpath "${3:-$ROOT/workers/phase1-foundation/src}")
OUT=$(realpath -m "$2")
BUNDLE="$HERE/run/eval.bundle.$(basename "$2" .json).mjs"
mkdir -p "$HERE/run" "$(dirname "$OUT")"
cd "$ROOT"
npx esbuild "$HERE/${ENTRY:-eval.mjs}" --bundle --platform=node --format=esm --external:sharp --alias:SRC="$SRC" --outfile="$BUNDLE" --log-level=error
PHOTOS=$(realpath -m "$1") OUT="$OUT" NODE_USE_ENV_PROXY=1 OPENROUTER_API_KEY="${OPENROUTER_API_KEY:-proxy-injected}" AI_MODELS_ENABLED=true node "$BUNDLE"
