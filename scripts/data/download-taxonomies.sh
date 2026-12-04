#!/usr/bin/env bash
# Downloads the pinned Open Food Facts taxonomies (ingredients and additives)
# into data/raw/taxonomies/. They provide the ingredient knowledge for the
# vegan evaluator.
# Source: https://github.com/openfoodfacts/openfoodfacts-server
# Treated as ODbL, like the product database; see the README.
#
# Each file is verified against its pinned SHA-256 and only then renamed to
# its final name. The files are small, so there is no resume logic.
set -euo pipefail

log() { echo "$*" >&2; }
die() { log "error: $*"; exit 1; }

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PIN_FILE="$ROOT/data/source.env"
[[ -f "$PIN_FILE" ]] || die "missing version pin $PIN_FILE"
# shellcheck source=SCRIPTDIR/../../data/source.env
source "$PIN_FILE"

BASE_URL="https://raw.githubusercontent.com/openfoodfacts/openfoodfacts-server/$OFF_TAXONOMY_REV"
TARGET_DIR="$ROOT/data/raw/taxonomies"
USER_AGENT="veganchecker-data-fetch"

command -v curl >/dev/null || die "curl not found, please install it"
# Linux ships sha256sum, macOS ships shasum.
if command -v sha256sum >/dev/null; then
  SHA_CMD=(sha256sum)
elif command -v shasum >/dev/null; then
  SHA_CMD=(shasum -a 256)
else
  die "neither sha256sum nor shasum found"
fi
sha256_of() { "${SHA_CMD[@]}" "$1" | cut -d' ' -f1; }

mkdir -p "$TARGET_DIR"

# Downloads one file from the pinned commit and verifies it.
# Arguments: path in the repository, expected SHA-256.
fetch() {
  local path="$1" expected="$2"
  local out part hash
  out="$TARGET_DIR/$(basename "$path")"
  part="$out.part"

  if [[ -f "$out" ]]; then
    hash="$(sha256_of "$out")"
    if [[ "$hash" == "$expected" ]]; then
      log "already present and verified: $out"
      return
    fi
    log "existing $out does not match the pinned version, downloading again"
    rm -f "$out"
  fi

  log "downloading $path @ ${OFF_TAXONOMY_REV:0:12}"
  curl --fail --location --silent --show-error --retry 3 \
    --user-agent "$USER_AGENT" --output "$part" "$BASE_URL/$path"

  hash="$(sha256_of "$part")"
  if [[ "$hash" != "$expected" ]]; then
    rm -f "$part"
    die "checksum mismatch for $path: expected $expected, got $hash"
  fi
  mv -f "$part" "$out"
  log "done: $out"
}

fetch taxonomies/food/ingredients.txt "$OFF_INGREDIENTS_SHA256"
fetch taxonomies/additives.txt "$OFF_ADDITIVES_SHA256"
