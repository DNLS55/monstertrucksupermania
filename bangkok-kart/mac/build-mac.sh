#!/bin/bash
# Builds "Bangkok Kart.app" (Apple silicon and Intel) and a zip of it. Needs macOS with the
# Xcode command-line tools (xcode-select --install). Usage: ./build-mac.sh [outdir]
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="${1:-$HERE/build}"; mkdir -p "$OUT"; OUT="$(cd "$OUT" && pwd)"
APP="$OUT/Bangkok Kart.app"; TMP="$OUT/tmp"
rm -rf "$APP" "$TMP" "$OUT/BangkokKart-mac.zip"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources" "$TMP"

swiftc -O -target arm64-apple-macos12 "$HERE/main.swift" -o "$TMP/arm64"
swiftc -O -target x86_64-apple-macos12 "$HERE/main.swift" -o "$TMP/x86_64"
lipo -create "$TMP/arm64" "$TMP/x86_64" -output "$APP/Contents/MacOS/BangkokKart"

cp "$HERE/Info.plist" "$APP/Contents/Info.plist"
cp -R "$HERE/../web" "$APP/Contents/Resources/web"
rm -f "$APP/Contents/Resources/web/upload.html" "$APP/Contents/Resources/web/js/upload.js"

ICONSET="$TMP/AppIcon.iconset"; mkdir -p "$ICONSET"
for s in 16 32 128 256 512; do
  sips -z $s $s "$HERE/AppIcon.png" --out "$ICONSET/icon_${s}x${s}.png" >/dev/null
  sips -z $((s * 2)) $((s * 2)) "$HERE/AppIcon.png" --out "$ICONSET/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET" -o "$APP/Contents/Resources/AppIcon.icns"

codesign --force --deep --sign - "$APP"
(cd "$OUT" && ditto -c -k --keepParent "Bangkok Kart.app" BangkokKart-mac.zip)
rm -rf "$TMP"
ls -l "$OUT/BangkokKart-mac.zip"
