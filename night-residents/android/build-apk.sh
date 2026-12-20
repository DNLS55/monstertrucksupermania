#!/usr/bin/env bash
# Builds NightResidents.apk for Google TV / Android TV with the Android SDK command-line tools only (no Gradle).
# Needs: JDK 17+, ANDROID_HOME (or ANDROID_SDK_ROOT) with a platform (android-35) and build-tools installed.
# Version: VERSION_CODE defaults to the number of commits (always grows), VERSION_NAME to 3.0.<code>.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
WEB="$HERE/../web"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
[ -n "$SDK" ] || { echo "Set ANDROID_HOME to your Android SDK"; exit 1; }
BT="$(ls -d "$SDK"/build-tools/* | sort -V | tail -1)"
PLAT="$(ls -d "$SDK"/platforms/android-* | sort -V | tail -1)"
ANDROID_JAR="$PLAT/android.jar"
OUT="${1:-$HERE/build}"
VC="${VERSION_CODE:-$(git -C "$HERE" rev-list --count HEAD)}"
VN="${VERSION_NAME:-1.0.$VC}"
rm -rf "$OUT" && mkdir -p "$OUT/res" "$OUT/gen" "$OUT/classes" "$OUT/assets"
echo "Night Residents $VN ($VC) with $(basename "$BT") and $(basename "$PLAT")"

# game files go in assets/web
cp -r "$WEB" "$OUT/assets/web"

"$BT/aapt2" compile --dir "$HERE/res" -o "$OUT/res/res.zip"
"$BT/aapt2" link -o "$OUT/unsigned.apk" -I "$ANDROID_JAR" --manifest "$HERE/AndroidManifest.xml" \
  -A "$OUT/assets" --java "$OUT/gen" --min-sdk-version 24 --target-sdk-version 35 \
  --version-code "$VC" --version-name "$VN" -0 json -0 js -0 mjs \
  "$OUT/res/res.zip"
javac -nowarn --release 11 -encoding UTF-8 -classpath "$ANDROID_JAR" -d "$OUT/classes" \
  $(find "$HERE/src" "$OUT/gen" -name '*.java')
"$BT/d8" --release --min-api 24 --lib "$ANDROID_JAR" --output "$OUT" $(find "$OUT/classes" -name '*.class')
(cd "$OUT" && zip -q -u unsigned.apk classes.dex)
"$BT/zipalign" -f -p 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"
# Fixed sideload key (not secret) so every build can update the app on the TV and keep its saved games.
"$BT/apksigner" sign --ks "$HERE/sideload.keystore" --ks-pass pass:bangkokkart --key-pass pass:bangkokkart \
  --out "$OUT/NightResidents.apk" "$OUT/aligned.apk"
"$BT/apksigner" verify "$OUT/NightResidents.apk"
ls -l "$OUT/NightResidents.apk"
