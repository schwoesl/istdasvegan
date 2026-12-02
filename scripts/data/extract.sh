#!/usr/bin/env bash
# Builds data/build/products.parquet from the raw OFF dump using extract.sql.
# Requires duckdb and a prior run of scripts/data/download.sh.
set -euo pipefail

log() { echo "$*" >&2; }
die() { log "error: $*"; exit 1; }

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
INPUT="$ROOT/data/raw/food.parquet"
OUT="$ROOT/data/build/products.parquet"
TMP="$OUT.tmp"

command -v duckdb >/dev/null || die "duckdb not found, please install it"
[[ -f "$INPUT" ]] || die "missing $INPUT, run scripts/data/download.sh first"

mkdir -p "$(dirname "$OUT")"
rm -f "$TMP"

log "extracting $INPUT ..."
duckdb -c "SET VARIABLE input = '$INPUT'; SET VARIABLE output = '$TMP';" \
  -c ".read $ROOT/scripts/data/extract.sql"

# Write to a temp file first so a failed run never leaves a half-written output.
mv -f "$TMP" "$OUT"
log "done: $OUT ($(wc -c <"$OUT" | tr -d ' ') bytes)"
