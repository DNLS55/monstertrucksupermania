# Downloads the loading-screen photos chosen in picks.json from Wikimedia Commons, crops them to 16:9 and
# colour-grades them in the game's synthwave style, writing web/img/places/<course>.jpg and credits.json.
# To change a photo: edit its entry in picks.json (title, thumb URL, licence, author, page), then run
#   python3 -I tools/places/grade.py
import json, os, re, time, urllib.request, urllib.error
from PIL import Image, ImageEnhance, ImageChops, ImageDraw, ImageFilter
UA = {'User-Agent': 'BangkokKartBuild/1.0 (family game; contact via project)'}
HERE = os.path.dirname(os.path.abspath(__file__))
P = json.load(open(os.path.join(HERE, 'picks.json')))
OUT = os.path.join(HERE, '..', '..', 'web', 'img', 'places')
BIG = os.path.join(HERE, 'downloads'); os.makedirs(BIG, exist_ok=True)
def lerp(a, b, t): return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))
credits = {}
for cid, x in P.items():
    fn = os.path.join(BIG, f'{cid}.jpg')
    if not os.path.exists(fn):
        url = re.sub(r'/\d+px-', '/1920px-', x['thumb'])
        for k in range(6):
            try: open(fn, 'wb').write(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60).read()); break
            except urllib.error.HTTPError as e: time.sleep(5 * (k + 1))
        time.sleep(1)
    im = Image.open(fn).convert('RGB')
    W, H = 1280, 720; s = max(W / im.width, H / im.height); im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    l = (im.width - W) // 2; t = (im.height - H) // 3; im = im.crop((l, t, l + W, t + H))
    im = ImageEnhance.Color(im).enhance(1.35); im = ImageEnhance.Contrast(im).enhance(1.12)
    # split tone: shadows towards deep violet, highlights towards hot pink / sunset orange
    g = im.convert('L')
    sh = Image.new('RGB', (W, H), (46, 10, 90)); hi = Image.new('RGB', (W, H), (255, 110, 199))
    shadowMask = g.point(lambda v: int(max(0, 150 - v) * 0.75)); hiMask = g.point(lambda v: int(max(0, v - 150) * 0.45))
    im = Image.composite(sh, im, shadowMask); im = Image.composite(hi, im, hiMask)
    # gentle glow on the bright parts
    glow = im.filter(ImageFilter.GaussianBlur(12)); im = ImageChops.screen(im, ImageEnhance.Brightness(glow).enhance(0.28))
    # fade to the game's night purple at the bottom and left, where the text sits
    ov = Image.new('RGBA', (W, H)); d = ImageDraw.Draw(ov)
    for y in range(H):
        a = max(0, (y - H * 0.45) / (H * 0.55)); d.line([(0, y), (W, y)], fill=(18, 5, 31, int(235 * a ** 1.3)))
    im = Image.alpha_composite(im.convert('RGBA'), ov)
    sl = Image.new('RGBA', (W, H)); d = ImageDraw.Draw(sl)
    for y in range(0, H, 3): d.line([(0, y), (W, y)], fill=(0, 0, 0, 22))
    im = Image.alpha_composite(im, sl).convert('RGB')
    im.save(f'{OUT}/{cid}.jpg', quality=78, optimize=True, progressive=True)
    artist = 'Supanut Arunoprayote' if 'Supanut' in x['artist'] else x['artist']
    credits[cid] = {'title': x['title'].replace('File:', ''), 'author': artist, 'licence': x['lic'], 'source': x['page']}
json.dump(credits, open(f'{OUT}/credits.json', 'w'), indent=1, ensure_ascii=False)
