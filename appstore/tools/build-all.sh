#!/usr/bin/env bash
# Builds every family app whose files changed since it was last published, and puts it in the catalogue.
# Then commit and push appstore/ — the TVs see the update the next time Family Apps checks.
#   appstore/tools/build-all.sh                 only apps that changed
#   FORCE=1 appstore/tools/build-all.sh         rebuild everything
#   KART_CHANGES="New course" HORROR_CHANGES="..." JUNK_CHANGES="..." PAIRS_CHANGES="..." FRIENDS_CHANGES="..." STORE_CHANGES="..." appstore/tools/build-all.sh   text for "What is new"
# Needs ANDROID_HOME (Android SDK with build-tools and platform 35) and JDK 17+.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PUB="$ROOT/appstore/tools/publish.py"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# app: package, build script, built APK name, source folders, summary, changes
build() {
  local pkg="$1" script="$2" apk="$3" summary="$4" changes="$5"; shift 5
  if [ -z "${FORCE:-}" ] && python3 "$PUB" --same-source "$pkg" "$@"; then
    echo "== $pkg: unchanged, skipped"
    return
  fi
  # version code: the commit count, but always above what was published before
  local count published
  count="$(git -C "$ROOT" rev-list --count HEAD)"
  published="$(python3 -c 'import json,sys; print(next((a["versionCode"] for a in json.load(open(sys.argv[1]))["apps"] if a["id"]==sys.argv[2]), 0))' "$ROOT/appstore/catalog.json" "$pkg" 2>/dev/null || echo 0)"
  export VERSION_CODE=$(( count > published ? count : published + 1 ))
  echo "== $pkg: building version $VERSION_CODE"
  "$script" "$TMP/$pkg" > "$TMP/$pkg.log" 2>&1 || { cat "$TMP/$pkg.log"; exit 1; }
  unset VERSION_CODE
  python3 "$PUB" "$TMP/$pkg/$apk" --source "$@" --summary "$summary" \
    --banner "$ROOT/appstore/art/$pkg.png" ${changes:+--changes "$changes"}
}

build th.family.bangkokkart "$ROOT/bangkok-kart/android/build-apk.sh" BangkokKart.apk \
  "Kart racing round ten real Bangkok circuits with the family as 3D drivers: Lumpini, Siam, Chatuchak, Sukhumvit, Silom, Silom–Sathorn, Yaowarat, Charoen Krung, the Grand Palace and Ratchadamnoen. Up to 4 players." \
  "${KART_CHANGES:-}" "$ROOT/bangkok-kart/web" "$ROOT/bangkok-kart/android"

build th.family.nightresidents "$ROOT/night-residents/android/build-apk.sh" NightResidents.apk \
  "Survival horror in Manila’s grand old hotel on a typhoon night. Fixed cameras, scarce ammunition, locked doors, and a Night Manager who will not stop. Best with a PS5 or other controller." \
  "${HORROR_CHANGES:-}" "$ROOT/night-residents/web" "$ROOT/night-residents/android"

build th.family.junkyarddrop "$ROOT/junkyard-drop/android/build-apk.sh" JunkyardDrop.apk \
  "Old-school falling-crate puzzle: stack the crates to fill whole rows, and a monster truck flattens them. 1 player, or 2 players head to head (remote plus a gamepad)." \
  "${JUNK_CHANGES:-}" "$ROOT/junkyard-drop/web" "$ROOT/junkyard-drop/android/app/src/main" "$ROOT/junkyard-drop/android/build-apk.sh"

build th.family.familypairs "$ROOT/family-pairs/android/build-apk.sh" FamilyPairs.apk \
  "Memory card game for 1 to 4 players: turn over two cards and find the pairs. Every card is a member of the family or a friend with their name, so Lucas learns who is who. Up to 18 pairs on a 6 × 6 grid. One remote is enough." \
  "${PAIRS_CHANGES:-}" "$ROOT/family-pairs/web" "$ROOT/family-pairs/android/app/src/main" "$ROOT/family-pairs/android/build-apk.sh"

# the four animal friends share one source folder
FRIEND=adler build th.family.adler "$ROOT/animal-friends/android/build-apk.sh" adler.apk \
  "Adi Adler, a cheerful eagle from the mountains, teaches German words and phrases to little ones and grown-ups, and chats in German." \
  "${FRIENDS_CHANGES:-}" "$ROOT/animal-friends/web" "$ROOT/animal-friends/android" "$ROOT/animal-friends/tools"

FRIEND=elefant build th.family.elefant "$ROOT/animal-friends/android/build-apk.sh" elefant.apk \
  "Blue Elephant teaches Thai words and phrases with pronunciation, for little ones and grown-ups, and chats in Thai." \
  "${FRIENDS_CHANGES:-}" "$ROOT/animal-friends/web" "$ROOT/animal-friends/android" "$ROOT/animal-friends/tools"

FRIEND=teddy build th.family.teddy "$ROOT/animal-friends/android/build-apk.sh" teddy.apk \
  "Paddy Teddy, a London bear with a bowler hat, teaches English words to little ones and chats in British English." \
  "${FRIENDS_CHANGES:-}" "$ROOT/animal-friends/web" "$ROOT/animal-friends/android" "$ROOT/animal-friends/tools"

FRIEND=krake build th.family.krake "$ROOT/animal-friends/android/build-apk.sh" krake.apk \
  "Krake the turquoise octopus is always up for a game: hide and seek, counting and colours. She also loves to chat. In German." \
  "${FRIENDS_CHANGES:-}" "$ROOT/animal-friends/web" "$ROOT/animal-friends/android" "$ROOT/animal-friends/tools"

build th.family.appstore "$ROOT/appstore/android/build-apk.sh" FamilyApps.apk \
  "This app: installs and updates the family's games on the TV." \
  "${STORE_CHANGES:-}" "$ROOT/appstore/android"

python3 "$PUB" --check
