# Family Apps – the family app store for the TV

Family Apps is a small app store for Google TV / Android TV. It lists the family’s own games (Bangkok Kart, Night Residents,
Junkyard Drop and whatever comes next), installs them and keeps them up to date, and shows everything else on the TV with a
shortcut to its Google Play page.

## One-time setup (from a Mac)

The TV needs **Developer options → USB debugging** switched on once (see `bangkok-kart/README.md`), and the Mac
needs adb (`brew install android-platform-tools`). Then, with the TV’s IP address:

```bash
cd ~/Downloads && curl -fsSL https://raw.githubusercontent.com/DNLS55/monstertrucksupermania/claude/tender-shannon-vktfke/appstore/tools/tv-update.sh -o tv-update.sh && bash tv-update.sh 192.168.1.194
```

This installs or updates every family app, puts Family Apps on the TV, allows it to install apps, and opens it.
After that the computer is not needed: open **Family Apps** on the TV and choose **Update all**.
The same command is a fallback updater at any time (`--all` reinstalls everything).

## On the TV

- **Family games & apps** – install, update or open. The TV asks for confirmation the first time Family Apps
  updates an app that was installed some other way; after that, newer TVs update without asking.
- **Everything on this TV** – every app on the home screen: open it, go to its Google Play page, or uninstall it.
- Family Apps checks for updates when it opens (and every few hours while open). **Check for updates** checks now.
- Every download is checked against the SHA-256 in the catalogue before it is installed, and Android only lets an
  update replace an app signed with the same key.

## How it works

| Path | What |
| --- | --- |
| `catalog.json` | the app list the TV reads: name, summary, banner, APK, versionCode, versionName, SHA-256, size, “What is new” |
| `catalog.tsv` | the same list for `tools/tv-update.sh` (made by `publish.py`; do not edit) |
| `apks/<package>.apk` | the newest APK of each app |
| `art/<package>.png` | 640 × 360 banners |
| `android/` | the TV app: a WebView screen (`web/`) with a `Store` bridge in `MainActivity.java` (PackageInstaller) |
| `tools/build-all.sh` | builds every app whose files changed and publishes it |
| `tools/publish.py` | adds one APK to the catalogue; `--check` verifies the catalogue |
| `tools/tv-update.sh` | adb installer and updater for the Mac |
| `tools/make-art.cjs` | draws the Family Apps icon and banners (Playwright) |

The TV reads the catalogue from this branch on raw.githubusercontent.com. If it ever moves, add
`"moved": "<new catalog.json URL>"` to the old catalogue and the TVs follow it.

### Releasing an update

```bash
cd ~/monstertrucksupermania && KART_CHANGES="New courses" appstore/tools/build-all.sh && git add appstore && git commit -m "Publish apps" && git push
```

Version codes come from the number of commits and are always higher than the published one, so every
published build is an update. Only apps whose files changed are rebuilt. GitHub serves a new file within about
five minutes.

### Adding a new app

Give it its own package name, sign it with `bangkok-kart/android/sideload.keystore`, add a 640 × 360 banner
to `art/`, and add a `build` line for it in `tools/build-all.sh`. Picks from Google Play can be listed in the
catalogue’s `play` array as `{ "id": "<package>", "name": "…", "summary": "…" }`; they appear in their own row.
