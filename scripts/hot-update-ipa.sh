#!/usr/bin/env bash
set -euo pipefail

# Local 10-second JS/TS hot-update for unsigned iOS IPA (no Xcode required).
# Usage:
#   bash scripts/hot-update-ipa.sh [base_ipa_path] [output_ipa_path]
# Example:
#   bash scripts/hot-update-ipa.sh ~/Downloads/lx-music-mobile-v1.9.4-ios-unsigned.ipa

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
BASE_IPA="${1:-$HOME/Downloads/lx-music-mobile-v1.9.4-ios-unsigned.ipa}"
OUT_IPA="${2:-$BASE_IPA}"
HERMESC="$ROOT_DIR/node_modules/react-native/sdks/hermesc/osx-bin/hermesc"

if [[ ! -f "$BASE_IPA" ]]; then
  echo "Error: base IPA not found: $BASE_IPA" >&2
  exit 1
fi
if [[ ! -x "$HERMESC" ]]; then
  echo "Error: hermesc not found or not executable: $HERMESC (run npm ci first)" >&2
  exit 1
fi

WORK_DIR="$(mktemp -d /tmp/lx-ios-hotupdate.XXXXXX)"
trap 'rm -rf "$WORK_DIR"' EXIT

echo "[1/4] Extracting base IPA..."
unzip -q "$BASE_IPA" -d "$WORK_DIR/ipa"
APP_DIR="$(find "$WORK_DIR/ipa/Payload" -maxdepth 1 -name '*.app' -print -quit)"
if [[ -z "$APP_DIR" ]]; then
  echo "Error: Payload/*.app not found in $BASE_IPA" >&2
  exit 1
fi

echo "[2/4] Bundling iOS Release JS with Metro..."
cd "$ROOT_DIR"
npx react-native bundle \
  --entry-file index.js \
  --platform ios \
  --dev false \
  --reset-cache \
  --bundle-output "$WORK_DIR/main.raw.jsbundle" \
  --assets-dest "$APP_DIR"

echo "[3/4] Compiling Hermes bytecode (HBC v96)..."
"$HERMESC" \
  -emit-binary \
  -max-diagnostic-width=80 \
  -O \
  -out "$APP_DIR/main.jsbundle" \
  "$WORK_DIR/main.raw.jsbundle"

echo "[4/4] Repacking unsigned IPA..."
TMP_OUT="$WORK_DIR/out.ipa"
(
  cd "$WORK_DIR/ipa"
  zip -qry "$TMP_OUT" Payload
)

mv "$TMP_OUT" "$OUT_IPA"
echo "Done! Updated IPA: $OUT_IPA"
ls -lh "$OUT_IPA"
unzip -p "$OUT_IPA" "Payload/$(basename "$APP_DIR")/main.jsbundle" | file -
