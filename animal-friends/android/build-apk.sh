#!/usr/bin/env bash
# Builds one animal friend for the Family Apps store:  FRIEND=adler|elefant|teddy|krake build-apk.sh [OUTDIR]
# Package th.family.<friend>, signed with the family sideload key. No Gradle.
# Needs JDK 17+ and ANDROID_HOME (platform android-34 or newer, build-tools).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
case "${FRIEND:-}" in
  adler) LABEL="Adi Adler" ;; elefant) LABEL="Blue Elephant" ;; teddy) LABEL="Paddy Teddy" ;; krake) LABEL="Krake, Lucas’ friend" ;;
  *) echo "Set FRIEND to adler, elefant, teddy or krake"; exit 1 ;;
esac
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"; [ -n "$SDK" ] || { echo "Set ANDROID_HOME to your Android SDK"; exit 1; }
BT="$(ls -d "$SDK"/build-tools/* | sort -V | tail -1)"; PLAT="$(ls -d "$SDK"/platforms/android-* | sort -V | tail -1)"; JAR="$PLAT/android.jar"
OUT="${1:-$HERE/build/$FRIEND}"; VC="${VERSION_CODE:-$(git -C "$HERE" rev-list --count HEAD)}"; VN="${VERSION_NAME:-1.0.$VC}"
KEY="${FAMILY_KEYSTORE:-$HERE/../../bangkok-kart/android/sideload.keystore}"
rm -rf "$OUT" && mkdir -p "$OUT/classes" "$OUT/assets" "$OUT/res/values"
python3 "$HERE/../tools/build-page.py" "$FRIEND" "$OUT/assets/www"
cp -R "$HERE/res/$FRIEND/." "$OUT/res/"
printf '<?xml version="1.0" encoding="utf-8"?>\n<resources><string name="app_name">%s</string></resources>\n' "$LABEL" > "$OUT/res/values/strings.xml"
"$BT/aapt2" compile --dir "$OUT/res" -o "$OUT/res.zip"
"$BT/aapt2" link -o "$OUT/unsigned.apk" -I "$JAR" --manifest "$HERE/AndroidManifest.xml" --rename-manifest-package "th.family.$FRIEND" \
  -A "$OUT/assets" --min-sdk-version 24 --target-sdk-version "$(basename "$PLAT" | sed 's/android-//')" --version-code "$VC" --version-name "$VN" "$OUT/res.zip"
javac -nowarn --release 11 -encoding UTF-8 -classpath "$JAR" -d "$OUT/classes" $(find "$HERE/src" -name '*.java')
"$BT/d8" --release --min-api 24 --lib "$JAR" --output "$OUT" $(find "$OUT/classes" -name '*.class')
(cd "$OUT" && zip -q -u unsigned.apk classes.dex)
"$BT/zipalign" -f -p 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"
"$BT/apksigner" sign --ks "$KEY" --ks-pass pass:bangkokkart --key-pass pass:bangkokkart --out "$OUT/$FRIEND.apk" "$OUT/aligned.apk"
"$BT/apksigner" verify "$OUT/$FRIEND.apk"
ls -l "$OUT/$FRIEND.apk"
