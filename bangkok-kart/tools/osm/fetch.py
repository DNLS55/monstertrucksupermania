"""Downloads the OpenStreetMap tiles (0.006° squares) that cover every course, into ./tiles (cached).
Uses the public OSM API gently: one request at a time, with a pause. Map data © OpenStreetMap contributors, ODbL."""
import urllib.request, os, time, math
T = 0.006
BOXES = {  # lon/lat min and max, with room for the city around each circuit
    "lumpini": (100.534, 13.723, 100.549, 13.736), "siam": (100.525, 13.737, 100.538, 13.749),
    "chatuchak": (100.544, 13.794, 100.557, 13.805), "sukhumvit": (100.551, 13.716, 100.576, 13.746),
    "silom": (100.514, 13.718, 100.543, 13.739), "yaowarat": (100.499, 13.734, 100.519, 13.749),
    "silomsathorn": (100.520, 13.712, 100.552, 13.737), "grandpalace": (100.482, 13.737, 100.504, 13.760),
    "ratchadamnoen": (100.488, 13.749, 100.520, 13.775), "charoenkrung": (100.503, 13.713, 100.525, 13.741),
}
tiles = set()
for a, b, c, d in BOXES.values():
    for i in range(math.floor(a / T), math.floor(c / T) + 1):
        for j in range(math.floor(b / T), math.floor(d / T) + 1):
            tiles.add((i, j))
os.makedirs("tiles", exist_ok=True)
todo = [t for t in sorted(tiles) if not (os.path.exists(f"tiles/{t[0]}_{t[1]}.osm") and os.path.getsize(f"tiles/{t[0]}_{t[1]}.osm") > 1000)]
print(len(tiles), "tiles,", len(todo), "to fetch", flush=True)
for i, j in todo:
    url = f"https://api.openstreetmap.org/api/0.6/map?bbox={i*T:.4f},{j*T:.4f},{(i+1)*T:.4f},{(j+1)*T:.4f}"
    for attempt in range(5):
        try:
            data = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "family-kart-game-builder/1.0"}), timeout=180).read()
            open(f"tiles/{i}_{j}.osm", "wb").write(data); print(i, j, len(data), flush=True); break
        except Exception as e:
            print("retry", i, j, e, flush=True); time.sleep(5)
    time.sleep(1)
