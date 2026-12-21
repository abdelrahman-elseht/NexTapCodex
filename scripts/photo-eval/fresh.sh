#!/bin/bash
# ./fresh.sh <photos-dir> <key.json> <out.json> [src-root]   (src-root defaults to this repository's Worker source)
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$HERE/../.." && pwd)
SRC=$(realpath "${4:-$ROOT/workers/phase1-foundation/src}")
OUT=$(realpath -m "$3")
BUNDLE="$HERE/run/fresh.bundle.$(basename "$3" .json).mjs"
mkdir -p "$HERE/run" "$(dirname "$OUT")"
cd "$ROOT"
npx esbuild "$HERE/fresh.mjs" --bundle --platform=node --format=esm --alias:SRC="$SRC" --outfile="$BUNDLE" --log-level=error
PHOTOS=$(realpath "$1") KEY=$(realpath "$2") OUT="$OUT" NODE_USE_ENV_PROXY=1 OPENROUTER_API_KEY="${OPENROUTER_API_KEY:-proxy-injected}" AI_MODELS_ENABLED=true SEED="${SEED:-a}" FAKE="${FAKE:-}" node "$BUNDLE"
