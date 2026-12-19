#!/usr/bin/env python3
"""Adds an APK to the Family Apps catalogue, or checks the catalogue.

  publish.py APK [--summary TEXT] [--changes TEXT] [--banner PNG] [--name NAME]
      Reads the package name and version from the APK, copies it to appstore/apks/<package>.apk,
      and writes its entry (with SHA-256 and size) into appstore/catalog.json and catalog.tsv.
  publish.py --check
      Checks that every APK in the catalogue exists and matches its SHA-256, size and version.
  publish.py --same-source PACKAGE DIR...
      Exits 0 if the files in DIR... are the ones PACKAGE was last published from (build-all.sh uses this
      so that only apps that really changed get a new version).
  With --source DIR..., publish also records which files the APK was built from.

The TV app reads catalog.json; tools/tv-update.sh (adb from a Mac) reads catalog.tsv.
Needs ANDROID_HOME (for aapt2) when publishing; --check uses aapt2 too when it can find it.
"""
import argparse
import datetime
import glob
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys

STORE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CATALOG = os.path.join(STORE, 'catalog.json')
TSV = os.path.join(STORE, 'catalog.tsv')


def aapt2():
    sdk = os.environ.get('ANDROID_HOME') or os.environ.get('ANDROID_SDK_ROOT')
    if not sdk:
        return None
    tools = sorted(glob.glob(os.path.join(sdk, 'build-tools', '*', 'aapt2')),
                   key=lambda p: [int(x) if x.isdigit() else x for x in re.split(r'[.\-]', p.split(os.sep)[-2])])
    return tools[-1] if tools else None


def badging(apk):
    tool = aapt2()
    if not tool:
        sys.exit('Set ANDROID_HOME to your Android SDK (aapt2 is needed to read the APK).')
    out = subprocess.run([tool, 'dump', 'badging', apk], capture_output=True, text=True, check=True).stdout
    m = re.search(r"package: name='([^']+)' versionCode='(\d+)' versionName='([^']*)'", out)
    if not m:
        sys.exit('Could not read the package name and version from ' + apk)
    label = re.search(r"application-label:'([^']*)'", out)
    return {'id': m.group(1), 'versionCode': int(m.group(2)), 'versionName': m.group(3), 'label': label.group(1) if label else m.group(1)}


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for block in iter(lambda: f.read(1 << 20), b''):
            h.update(block)
    return h.hexdigest()


def source_hash(dirs):
    """SHA-256 over the git-visible files (tracked or new, not ignored) in dirs."""
    root = subprocess.run(['git', 'rev-parse', '--show-toplevel'], capture_output=True, text=True, check=True, cwd=STORE).stdout.strip()
    files = subprocess.run(['git', 'ls-files', '-co', '--exclude-standard', '--'] + [os.path.abspath(d) for d in dirs],
                           capture_output=True, text=True, check=True, cwd=root).stdout.split('\n')
    h = hashlib.sha256()
    for f in sorted(x for x in files if x):
        path = os.path.join(root, f)
        if os.path.isfile(path):
            h.update(f.encode() + b'\0' + sha256(path).encode() + b'\n')
    return h.hexdigest()


def load():
    if os.path.exists(CATALOG):
        with open(CATALOG, encoding='utf-8') as f:
            return json.load(f)
    return {'format': 'family-apps', 'version': 1, 'updated': '', 'apps': [], 'play': []}


def save(cat):
    cat['updated'] = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    with open(CATALOG, 'w', encoding='utf-8') as f:
        json.dump(cat, f, indent=2, ensure_ascii=False)
        f.write('\n')
    with open(TSV, 'w', encoding='utf-8') as f:
        f.write('# package\tversionCode\tversionName\tsha256\tapk\tname   (made by tools/publish.py from catalog.json)\n')
        for a in cat['apps']:
            f.write('\t'.join([a['id'], str(a['versionCode']), a['versionName'], a['sha256'], a['apk'], a['name'].replace('\t', ' ')]) + '\n')


def publish(args):
    info = badging(args.apk)
    pkg = info['id']
    os.makedirs(os.path.join(STORE, 'apks'), exist_ok=True)
    rel = 'apks/%s.apk' % pkg
    digest = sha256(args.apk)
    cat = load()
    entry = next((a for a in cat['apps'] if a['id'] == pkg), None)
    old_code = entry['versionCode'] if entry else None
    if entry is None:
        entry = {'id': pkg}
        cat['apps'].append(entry)
    if old_code is not None and info['versionCode'] < old_code:
        sys.exit('%s: versionCode %d is lower than the published %d; the TV would refuse it.' % (pkg, info['versionCode'], old_code))
    if old_code == info['versionCode'] and entry.get('sha256') and entry['sha256'] != digest:
        sys.exit('%s: a different APK with the same versionCode %d is already published; the TV would not see it as an update.'
                 % (pkg, old_code))
    if os.path.abspath(args.apk) != os.path.join(STORE, rel):
        shutil.copyfile(args.apk, os.path.join(STORE, rel))
    banner = entry.get('banner', '')
    if args.banner:
        banner = 'art/%s.png' % pkg
        if os.path.abspath(args.banner) != os.path.join(STORE, banner):
            shutil.copyfile(args.banner, os.path.join(STORE, banner))
    changes = args.changes if args.changes is not None else (entry.get('changes', '') if old_code == info['versionCode'] else '')
    new = {
        'id': pkg,
        'name': args.name or entry.get('name') or info['label'],
        'summary': args.summary if args.summary is not None else entry.get('summary', ''),
        'banner': banner,
        'apk': rel,
        'versionCode': info['versionCode'],
        'versionName': info['versionName'],
        'sha256': digest,
        'size': os.path.getsize(os.path.join(STORE, rel)),
        'changes': changes,
        'source': source_hash(args.source) if args.source else entry.get('source', ''),
        'published': datetime.date.today().isoformat() if old_code != info['versionCode'] else entry.get('published', datetime.date.today().isoformat()),
    }
    entry.clear()
    entry.update(new)
    save(cat)
    print('Published %s %s (%d), %.1f MB' % (new['name'], new['versionName'], new['versionCode'], new['size'] / 1048576))


def check():
    cat = load()
    bad = 0
    have_aapt = aapt2() is not None
    if cat.get('format') != 'family-apps':
        print('catalog.json: format is not family-apps')
        bad += 1
    for a in cat.get('apps', []):
        path = os.path.join(STORE, a['apk'])
        if not os.path.exists(path):
            print('%s: missing %s' % (a['id'], a['apk']))
            bad += 1
            continue
        if sha256(path) != a['sha256'] or os.path.getsize(path) != a['size']:
            print('%s: %s does not match its SHA-256 or size in catalog.json' % (a['id'], a['apk']))
            bad += 1
        if have_aapt:
            b = badging(path)
            if (b['id'], b['versionCode'], b['versionName']) != (a['id'], a['versionCode'], a['versionName']):
                print('%s: the APK says %s %s (%d)' % (a['id'], b['id'], b['versionName'], b['versionCode']))
                bad += 1
        if a.get('banner') and not os.path.exists(os.path.join(STORE, a['banner'])):
            print('%s: missing %s' % (a['id'], a['banner']))
            bad += 1
    with open(TSV, encoding='utf-8') as f:
        rows = [l.rstrip('\n').split('\t') for l in f if l.strip() and not l.startswith('#')]
    want = [[a['id'], str(a['versionCode']), a['versionName'], a['sha256'], a['apk'], a['name']] for a in cat.get('apps', [])]
    if rows != want:
        print('catalog.tsv is out of date: run tools/publish.py on an APK again')
        bad += 1
    print('Catalogue OK: %d apps' % len(cat.get('apps', [])) if not bad else '%d problem(s)' % bad)
    return 1 if bad else 0


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('apk', nargs='?')
    p.add_argument('--check', action='store_true')
    p.add_argument('--name')
    p.add_argument('--summary')
    p.add_argument('--changes')
    p.add_argument('--banner')
    p.add_argument('--source', nargs='+', metavar='DIR')
    p.add_argument('--same-source', nargs='+', metavar=('PACKAGE', 'DIR'))
    a = p.parse_args()
    if a.same_source:
        e = next((x for x in load()['apps'] if x['id'] == a.same_source[0]), None)
        sys.exit(0 if e and e.get('source') and e['source'] == source_hash(a.same_source[1:]) else 1)
    if a.check:
        sys.exit(check())
    if not a.apk:
        p.error('give an APK, or --check')
    publish(a)


if __name__ == '__main__':
    main()
