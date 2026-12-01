#!/usr/bin/env bash
# Downloads the pinned Open Food Facts Parquet dump into data/raw/.
# Source: https://huggingface.co/datasets/openfoodfacts/product-database
# The data is licensed under ODbL; see https://world.openfoodfacts.org/data
#
# The download resumes after interruptions and is verified against the pinned
# SHA-256. data/raw/<file> only exists once it is complete and verified.
set -euo pipefail

log() { echo "$*" >&2; }
die() { log "error: $*"; exit 1; }

# Resolve paths from the script location, not the caller's working directory.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PIN_FILE="$ROOT/data/source.env"
[[ -f "$PIN_FILE" ]] || die "missing version pin $PIN_FILE"

# Environment variables override the pin file (e.g. for tests). Capture them
# before sourcing, because sourcing would overwrite them.
REV="${OFF_REV:-}" FILE="${OFF_FILE:-}" SHA256="${OFF_SHA256:-}" SIZE="${OFF_SIZE:-}"
# shellcheck source=SCRIPTDIR/../../data/source.env
source "$PIN_FILE"
REV="${REV:-$OFF_REV}"
FILE="${FILE:-$OFF_FILE}"
SHA256="${SHA256:-$OFF_SHA256}"
SIZE="${SIZE:-$OFF_SIZE}"

URL="https://huggingface.co/datasets/openfoodfacts/product-database/resolve/$REV/$FILE"
USER_AGENT="veganchecker-data-fetch"
ATTEMPTS=5

TARGET_DIR="$ROOT/data/raw"
OUT="$TARGET_DIR/$FILE"
# The hash prefix keeps a leftover .part of another version from being resumed.
PART="$OUT.${SHA256:0:12}.part"

# Check prerequisites before touching the disk.
if ! command -v curl >/dev/null; then
  die "curl not found, please install it"
fi
# Linux ships sha256sum, macOS ships shasum.
if command -v sha256sum >/dev/null; then
  SHA_CMD=(sha256sum)
elif command -v shasum >/dev/null; then
  SHA_CMD=(shasum -a 256)
else
  die "neither sha256sum nor shasum found"
fi

sha256_of() { "${SHA_CMD[@]}" "$1" | cut -d' ' -f1; }
# wc instead of stat: stat flags differ between Linux and macOS; tr strips macOS padding.
file_size() { wc -c <"$1" | tr -d ' '; }

mkdir -p "$TARGET_DIR"
# shortcut: no lock; two parallel runs would clobber the same .part file.

# Already downloaded? Cheap size check first, hash only if the size matches.
if [[ -f "$OUT" ]]; then
  size="$(file_size "$OUT")"
  if [[ "$size" == "$SIZE" ]]; then
    log "verifying existing $OUT ..."
    hash="$(sha256_of "$OUT")"
    if [[ "$hash" == "$SHA256" ]]; then
      log "already present and verified: $OUT"
      exit 0
    fi
  fi
  log "existing $OUT does not match the pinned version, downloading again"
  rm -f "$OUT"
fi

# Resume state: a .part larger than the target is corrupt.
have=0
if [[ -f "$PART" ]]; then
  have="$(file_size "$PART")"
  if ((have > SIZE)); then
    log "discarding oversized $PART"
    rm -f "$PART"
    have=0
  fi
fi

# Disk space for the remaining bytes plus 100 MB margin, in KB.
need_kb=$(((SIZE - have) / 1024 + 100 * 1024))
avail_kb="$(df -Pk "$TARGET_DIR" | awk 'NR == 2 {print $4}')"
if ((avail_kb < need_kb)); then
  die "not enough disk space in $TARGET_DIR: need ${need_kb} KB, have ${avail_kb} KB"
fi

# A complete .part needs no request; resuming it would get HTTP 416.
if ((have < SIZE)); then
  # Outer loop instead of curl --retry: each run re-reads the .part size and
  # fetches a fresh signed CDN redirect.
  for ((attempt = 1; attempt <= ATTEMPTS; attempt++)); do
    log "downloading $FILE @ ${REV:0:12} (attempt $attempt/$ATTEMPTS, resuming at $have bytes)"
    if status="$(curl --fail --location --continue-at - \
      --user-agent "$USER_AGENT" --progress-bar \
      --output "$PART" --write-out '%{http_code}' "$URL")"; then
      break
    fi
    case "$status" in
      429) wait=300 ;; # Hugging Face asked for ~240 s in our tests
      4??) die "HTTP $status for $URL, not retrying" ;;
      *) wait=30 ;; # network error (000) or 5xx
    esac
    if ((attempt == ATTEMPTS)); then
      die "download failed after $ATTEMPTS attempts (last HTTP status: $status)"
    fi
    log "failed with HTTP $status, retrying in ${wait}s"
    sleep "$wait"
    have="$(file_size "$PART" 2>/dev/null || echo 0)"
  done
fi

log "verifying $PART ..."
actual="$(sha256_of "$PART")"
if [[ "$actual" != "$SHA256" ]]; then
  # A corrupt .part must not be resumed again.
  rm -f "$PART"
  die "checksum mismatch for $FILE: expected $SHA256, got $actual"
fi

# Atomic within one directory: the final name only ever holds verified data.
mv -f "$PART" "$OUT"
log "done: $OUT ($SIZE bytes, rev $REV)"
