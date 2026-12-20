#!/usr/bin/env bash
# Builds JunkyardDrop.apk for the Family Apps store on Google TV / Android TV, with the Android SDK
# command-line tools only (no Gradle), like the other family games. Package: th.family.junkyarddrop,
# signed with the family sideload key so every build can update the app on the TV.
# (The Gradle project in this folder builds the Google Play version, io.github.dnls55.junkyarddrop.)
# Needs: JDK 17+, ANDROID_HOME (or ANDROID_SDK_ROOT) with a platform (android-35 or newer) and build-tools.
# Version: VERSION_CODE defaults to the number of commits (always grows), VERSION_NAME to 1.0.<code>.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
MAIN="$HERE/app/src/main"
WEB="$HERE/../web"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
[ -n "$SDK" ] || { echo "Set ANDROID_HOME to your Android SDK"; exit 1; }
BT="$(ls -d "$SDK"/build-tools/* | sort -V | tail -1)"
PLAT="$(ls -d "$SDK"/platforms/android-* | sort -V | tail -1)"
ANDROID_JAR="$PLAT/android.jar"
OUT="${1:-$HERE/build-family}"
VC="${VERSION_CODE:-$(git -C "$HERE" rev-list --count HEAD)}"
VN="${VERSION_NAME:-1.0.$VC}"
KEY="${FAMILY_KEYSTORE:-$HERE/../../bangkok-kart/android/sideload.keystore}"
[ -f "$KEY" ] || { echo "Family sideload key not found: $KEY"; exit 1; }
rm -rf "$OUT" && mkdir -p "$OUT/res" "$OUT/classes" "$OUT/assets"
echo "Junkyard Drop $VN ($VC) with $(basename "$BT") and $(basename "$PLAT")"

# game files go in assets/web
cp -r "$WEB" "$OUT/assets/web"

# the Gradle manifest has no package attribute; give it the source package, then rename the app
sed 's|<manifest xmlns:android="http://schemas.android.com/apk/res/android">|<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="io.github.dnls55.junkyarddrop">|' \
  "$MAIN/AndroidManifest.xml" > "$OUT/AndroidManifest.xml"

"$BT/aapt2" compile --dir "$MAIN/res" -o "$OUT/res/res.zip"
"$BT/aapt2" link -o "$OUT/unsigned.apk" -I "$ANDROID_JAR" --manifest "$OUT/AndroidManifest.xml" \
  --rename-manifest-package th.family.junkyarddrop \
  -A "$OUT/assets" --min-sdk-version 24 --target-sdk-version "$(basename "$PLAT" | sed 's/android-//')" \
  --version-code "$VC" --version-name "$VN" -0 json -0 js \
  "$OUT/res/res.zip"
javac -nowarn --release 11 -encoding UTF-8 -classpath "$ANDROID_JAR" -d "$OUT/classes" \
  $(find "$MAIN/java" -name '*.java')
"$BT/d8" --release --min-api 24 --lib "$ANDROID_JAR" --output "$OUT" $(find "$OUT/classes" -name '*.class')
(cd "$OUT" && zip -q -u unsigned.apk classes.dex)
"$BT/zipalign" -f -p 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"
# Fixed sideload key (not secret) so every build can update the app on the TV and keep its high scores.
"$BT/apksigner" sign --ks "$KEY" --ks-pass pass:bangkokkart --key-pass pass:bangkokkart \
  --out "$OUT/JunkyardDrop.apk" "$OUT/aligned.apk"
"$BT/apksigner" verify "$OUT/JunkyardDrop.apk"
ls -l "$OUT/JunkyardDrop.apk"
