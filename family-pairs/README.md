# Family Pairs

An original memory card game for **Google TV / Android TV** (and browsers, phones and tablets), for
**1 to 4 players** taking turns. Every card shows a member of the family or a friend with their
name, so a child learns who is who. Clean, modern look, drawn sharp at the TV’s full resolution (up to 4K).

- **Players:** choose up to four from the family list or two guests. One remote is enough: pass it on.
- **Cards:** easy (6 pairs, 4 × 3), medium (12, 6 × 4) or big (18, 6 × 6). The players’ own faces are
  always in the deck, and each game takes a different mix of everyone else (with 19 people, the
  big game leaves one out at random, never a player).
- **Real photos, kept private:** the family photos are packed into `web/photos.enc`, encrypted
  (AES-256-GCM, key from a family code with PBKDF2). The TV asks for the code once (menu: Family
  photos). Without the code the cards show each person’s initials on their colour. The source photos are never
  committed.
- **Music:** original soft music, or “Dikka on Spotify”, which opens the Spotify app on the TV and
  turns the game music off.

## Adding or changing the photos

1. Put one JPEG or PNG per person in a folder outside the repository, named by their id in
   `web/js/people.js` (`lucas.jpg`, `omasilvia.jpg`, `londoncat.jpg` …). Optional `crops.json` picks the face.
2. `node family-pairs/tools/add-photos.mjs <that folder>` (add `--code XXXX-XXXX-XXXX` to keep the
   existing family code). It prints the code.
3. Commit `family-pairs/web/photos.enc` and publish (see below). Type the code once on each TV.

## Build and publish

- Family Apps store: `PAIRS_CHANGES="…" appstore/tools/build-all.sh` on the store branch, then commit and push.
- APK only: `family-pairs/android/build-apk.sh` (Android SDK, JDK 17, the family sideload key).
- Tests: `node family-pairs/test/smoke.mjs [outDir] [photos.enc made with --code TESTTESTTEST]`.
- Icons and banner: `node family-pairs/tools/make-art.mjs`.
