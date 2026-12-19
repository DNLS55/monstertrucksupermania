#!/bin/bash
# Family Apps – install or update the family's apps on a Google TV from a Mac (or Linux) with adb.
# The first run puts Family Apps on the TV and allows it to install apps; after that the TV can update
# everything itself (open Family Apps), and this script is only needed as a fallback.
#
#   bash tv-update.sh 192.168.1.194            update what is out of date (":5555" is added)
#   bash tv-update.sh 192.168.1.194 --all      reinstall every app
#
# Needs adb (brew install android-platform-tools) and "USB debugging" on in the TV's Developer options.
set -eu
TV="${1:-${FAMILY_TV:-}}"
ALL="${2:-}"
[ -n "$TV" ] || { echo "Usage: bash tv-update.sh <TV IP address> [--all]"; exit 1; }
case "$TV" in *:*) ;; *) TV="$TV:5555" ;; esac
BASE="${FAMILY_APPS_URL:-https://raw.githubusercontent.com/DNLS55/monstertrucksupermania/claude/tender-shannon-vktfke/appstore}"
STORE=th.family.appstore

command -v adb >/dev/null 2>&1 || { echo "adb is missing. Install it with:  brew install android-platform-tools"; exit 1; }
if command -v shasum >/dev/null 2>&1; then SUM="shasum -a 256"; else SUM="sha256sum"; fi
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

echo "Connecting to the TV at $TV …"
adb connect "$TV" >/dev/null 2>&1 || true
STATE="$(adb -s "$TV" get-state 2>/dev/null || true)"
if [ "$STATE" != "device" ]; then
  echo "The TV is not ready (${STATE:-no answer})."
  echo " • If the TV asks “Allow USB debugging?”, choose “Always allow from this computer”, then run this again."
  echo " • Otherwise check that the TV is on, its IP address (Settings → Network & Internet),"
  echo "   and that Developer options → USB debugging is on."
  exit 1
fi

curl -fsSL "$BASE/catalog.tsv?t=$(date +%s)" -o "$TMP/catalog.tsv" || { echo "Could not download the app list from $BASE"; exit 1; }

FAILED=0
NEW_STORE=0
while IFS=$'\t' read -r PKG CODE VNAME SHA APK NAME <&3; do
  case "$PKG" in ''|'#'*) continue ;; esac
  HAVE="$(adb -s "$TV" shell dumpsys package "$PKG" </dev/null 2>/dev/null | grep -m1 -o 'versionCode=[0-9]*' | cut -d= -f2 || true)"
  if [ -n "$HAVE" ] && [ "$HAVE" -ge "$CODE" ] && [ "$ALL" != "--all" ]; then
    echo "✓ $NAME is up to date ($VNAME)"
    continue
  fi
  echo "↓ $NAME $VNAME (on the TV: ${HAVE:-not installed}) …"
  if ! curl -fsSL "$BASE/$APK?v=$CODE" -o "$TMP/$PKG.apk"; then
    echo "  ✗ download failed"; FAILED=1; continue
  fi
  GOT="$($SUM "$TMP/$PKG.apk" | cut -d' ' -f1)"
  if [ "$GOT" != "$SHA" ]; then
    echo "  ✗ the download does not match the app list (GitHub may still be updating its copy – try again in 5 minutes)"
    FAILED=1; continue
  fi
  OUT="$(adb -s "$TV" install -r "$TMP/$PKG.apk" </dev/null 2>&1 || true)"
  case "$OUT" in
    *Success*) echo "  ✓ installed"; [ "$PKG" = "$STORE" ] && [ -z "$HAVE" ] && NEW_STORE=1 ;;
    *UPDATE_INCOMPATIBLE*|*SIGNATURES*)
      echo "  ✗ the TV has a copy signed with a different key. Uninstall “$NAME” on the TV first"
      echo "    (this also removes its saved data), then run this again."; FAILED=1 ;;
    *) echo "  ✗ install failed: $OUT"; FAILED=1 ;;
  esac
done 3< "$TMP/catalog.tsv"

# Family Apps may install apps without asking for the "unknown apps" permission first.
if adb -s "$TV" shell pm path "$STORE" </dev/null 2>/dev/null | grep -q package:; then
  adb -s "$TV" shell appops set "$STORE" REQUEST_INSTALL_PACKAGES allow </dev/null >/dev/null 2>&1 \
    && echo "✓ Family Apps may install apps" || echo "! Could not allow Family Apps to install apps; it will ask on the TV"
  if [ "$NEW_STORE" = 1 ]; then
    adb -s "$TV" shell am start -n "$STORE/.MainActivity" </dev/null >/dev/null 2>&1 && echo "✓ Family Apps is open on the TV"
  fi
fi
[ "$FAILED" = 0 ] && echo "Done." || { echo "Finished with problems (see above)."; exit 1; }
