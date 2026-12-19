"""Road network from OpenStreetMap data, and a router for building race circuits along real streets.

A circuit is given as waypoints (lon, lat[, road name]); the router links each waypoint to the next
(and the last back to the first) by the best path on drivable roads, then the result is smoothed into
a race line. One-way rules are ignored (these are karts), long flyovers are avoided, and a road the
loop has already used costs extra, so a loop does not come back the way it went out.
"""
import heapq, math
import numpy as np

COST = {'trunk': 1.0, 'primary': 1.0, 'secondary': 1.05, 'tertiary': 1.15, 'unclassified': 1.5, 'residential': 1.7,
        'trunk_link': 1.4, 'primary_link': 1.3, 'secondary_link': 1.3, 'tertiary_link': 1.3, 'living_street': 3.0, 'service': 4.0}


def proj(lon, lat, o):
    return ((lon - o[0]) * 111320 * math.cos(math.radians(o[1])), -(lat - o[1]) * 110540)


def name_of(t):
    return t.get('name:en') or t.get('name') or ''


class Roads:
    def __init__(self, nodes, ways):
        self.nodes = nodes
        self.adj = {}       # node -> [(next node, metres, cost factor, way id)]
        self.names = {}     # node -> set of road names through it
        self.way_names = {}
        for wid, (nd, t) in ways.items():
            hw = t.get('highway')
            if hw not in COST or t.get('area') == 'yes' or t.get('access') in ('no', 'private'):
                continue
            if not all(n in nodes for n in nd):
                continue
            f = COST[hw]
            nm = name_of(t); self.way_names[wid] = nm
            for a, b in zip(nd, nd[1:]):
                d = self.dist(a, b)
                if t.get('bridge') and t.get('layer', '1') not in ('0',) and d > 0:
                    f2 = f * (6 if t.get('layer') in ('2', '3', '4') or hw.endswith('_link') else 1.2)  # flyovers, not canal bridges
                else:
                    f2 = f
                self.adj.setdefault(a, []).append((b, d, f2, wid))
                self.adj.setdefault(b, []).append((a, d, f2, wid))
            for n in nd:
                self.names.setdefault(n, set()).add(nm)

    def dist(self, a, b):
        (x1, y1), (x2, y2) = self.nodes[a], self.nodes[b]
        return math.hypot((x2 - x1) * 111320 * math.cos(math.radians(y1)), (y2 - y1) * 110540)

    def snap(self, lon, lat, road=None):
        """The road node nearest to (lon, lat), on the named road if one is given."""
        best, bd = None, 1e18
        k = math.cos(math.radians(lat))
        for n in self.adj:
            if road and road not in self.names.get(n, ()):
                continue
            x, y = self.nodes[n]
            d = ((x - lon) * k) ** 2 + (y - lat) ** 2
            if d < bd:
                best, bd = n, d
        if best is None:
            raise ValueError(f'no road {road!r} near {lon},{lat}')
        return best

    def path(self, a, b, used, prefer=None):
        dist = {a: 0.0}; prev = {}
        q = [(0.0, a)]
        while q:
            d, n = heapq.heappop(q)
            if n == b:
                break
            if d > dist.get(n, 1e18):
                continue
            for m, l, f, wid in self.adj.get(n, ()):
                e = (min(n, m), max(n, m))
                c = l * f * (6 if e in used else 1) * (0.7 if prefer and self.way_names.get(wid) == prefer else 1)
                nd = d + c
                if nd < dist.get(m, 1e18):
                    dist[m] = nd; prev[m] = n; heapq.heappush(q, (nd, m))
        if b not in prev and a != b:
            raise ValueError('no path')
        out = [b]
        while out[-1] != a:
            out.append(prev[out[-1]])
        return out[::-1]

    def loop(self, waypoints):
        """Node ids of a closed loop through the waypoints (lon, lat[, road name])."""
        snaps = [(self.snap(w[0], w[1], w[2] if len(w) > 2 else None), w[2] if len(w) > 2 else None) for w in waypoints]
        used, out = set(), []
        for i, (a, ra) in enumerate(snaps):
            b, rb = snaps[(i + 1) % len(snaps)]
            p = self.path(a, b, used, prefer=rb if rb == ra else None)
            for x, y in zip(p, p[1:]):
                used.add((min(x, y), max(x, y)))
            out.extend(p[:-1])
        return self.unspike(out)

    def unspike(self, seq):
        """Removes out-and-back spurs (a waypoint that snapped just past a junction) and small side loops."""
        changed = True
        while changed and len(seq) > 3:
            changed = False
            n = len(seq)
            for i in range(n):  # a, b, a -> a
                if seq[(i - 1) % n] == seq[(i + 1) % n]:
                    j = (i + 1) % n
                    seq = [x for k, x in enumerate(seq) if k not in (i, j)]
                    changed = True
                    break
        # a node visited twice: drop the shorter of the two loops it closes, if it is a small detour
        total = sum(self.dist(a, b) for a, b in zip(seq, seq[1:] + seq[:1]))
        first = {}
        for i, x in enumerate(seq):
            if x in first:
                a = first[x]; inner = sum(self.dist(seq[k], seq[k + 1]) for k in range(a, i))
                if inner < total * 0.3:
                    return self.unspike(seq[:a] + seq[i:])
                if total - inner < total * 0.3:
                    return self.unspike(seq[a:i])
            first[x] = i
        return seq

    def roads_near(self, lon, lat, r=250):
        """Named roads within r metres (for picking waypoints)."""
        k = math.cos(math.radians(lat)); found = {}
        for n, nm in self.names.items():
            x, y = self.nodes[n]
            d = math.hypot((x - lon) * k * 111320, (y - lat) * 110540)
            if d < r:
                for s in nm:
                    if s and d < found.get(s, 1e9):
                        found[s] = d
        return sorted(found.items(), key=lambda kv: kv[1])
