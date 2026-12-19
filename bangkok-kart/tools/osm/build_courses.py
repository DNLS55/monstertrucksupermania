"""Builds the race courses (web/courses/*.json) from OpenStreetMap data.

    python3 fetch.py tiles            # download the map tiles for every course (cached)
    python3 parse.py                  # -> osm.pkl (run in the folder with tiles/)
    python3 build_courses.py osm.pkl ../../web/courses [course ids]

Every course is a circuit. Park and square courses run round a park or block outline (offset
outwards or inwards); street courses run along real streets, routed through the waypoints by roads.py.
Map data © OpenStreetMap contributors, ODbL.
"""
import pickle, math, json, random, os, sys
import numpy as np
from roads import Roads, proj

DATA = None
def resample(pts,step,closed):
    P=np.array(pts,float)
    if closed: P=np.vstack([P,P[:1]])
    seg=np.linalg.norm(np.diff(P,axis=0),axis=1); s=np.concatenate([[0],np.cumsum(seg)])
    L=s[-1]; n=max(2,int(L/step)); t=np.linspace(0,L,n,endpoint=not closed)
    return np.stack([np.interp(t,s,P[:,0]),np.interp(t,s,P[:,1])],1)
def smooth(P,it,closed,a=0.5):
    P=P.copy()
    for _ in range(it):
        if closed: Q=(np.roll(P,1,0)+np.roll(P,-1,0))/2
        else:
            Q=P.copy(); Q[1:-1]=(P[:-2]+P[2:])/2
        P=P*(1-a)+Q*a
    return P
def area(P): return 0.5*np.sum(P[:,0]*np.roll(P[:,1],-1)-np.roll(P[:,0],-1)*P[:,1])
def offset_closed(P,d):
    # positive d = outward for CCW in x-right,z-down? compute via normals and test
    T=np.roll(P,-1,0)-np.roll(P,1,0); T/=np.linalg.norm(T,axis=1)[:,None]
    N=np.stack([T[:,1],-T[:,0]],1)
    return P+N*d
def poly_of_way(wid,o):
    nodes,ways,rels=DATA; nd,t=ways[wid]; return np.array([proj(*nodes[n],o) for n in nd[:-1]])
def circuit_from_poly(wid,o,d):
    P=poly_of_way(wid,o); P=resample(P,3,True)
    A=abs(area(P))
    Q=offset_closed(P,d)
    if abs(area(Q))>A and d<0 or abs(area(Q))<A and d>0: Q=offset_closed(P,-d)
    Q=resample(smooth(resample(Q,3,True),60,True),4,True)
    Q=resample(smooth(Q,40,True),4,True)
    return Q
def sprint_from_roads(names,guide,o,corr=120):
    G=np.array([proj(*g,o) for g in guide]); G=resample(G,5,False)
    gs=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(G,axis=0),axis=1))])
    pts=[]
    for wid,(nd,t) in ways.items():
        if t.get("highway") and (t.get("name:en") in names) and all(n in nodes for n in nd):
            Pw=resample(np.array([proj(*nodes[n],o) for n in nd]),3,False) if len(nd)>1 else None
            if Pw is not None: pts.extend(Pw.tolist())
    pts=np.array(pts); prj=[]
    for p in pts:
        d=np.linalg.norm(G-p,axis=1); i=int(np.argmin(d))
        if d[i]<corr and 0<i<len(G)-1: prj.append((gs[i],p))
    prj.sort(key=lambda x:x[0])
    bins={}
    for s,p in prj: bins.setdefault(int(s//12),[]).append(p)
    C=np.array([np.mean(bins[k],axis=0) for k in sorted(bins)])
    C=resample(C,4,False); C=resample(smooth(C,60,False),4,False)
    return C
def dist_to_line(P,C):
    # P (n,2), C (m,2) samples; approx min distance via grid
    from collections import defaultdict
    cell=25; g=defaultdict(list)
    for i,c in enumerate(C): g[(int(c[0]//cell),int(c[1]//cell))].append(c)
    out=[]
    for p in P:
        k=(int(p[0]//cell),int(p[1]//cell)); best=1e9
        for dx in (-2,-1,0,1,2):
            for dy in (-2,-1,0,1,2):
                for c in g.get((k[0]+dx,k[1]+dy),()):
                    dd=(c[0]-p[0])**2+(c[1]-p[1])**2
                    if dd<best: best=dd
        out.append(math.sqrt(best))
    return np.array(out)
def collect(C,o,half,radius=320,inside=None):
    nodes,ways,rels=DATA
    xmin,zmin=C.min(0)-radius; xmax,zmax=C.max(0)+radius
    rnd=random.Random(7)
    B=[];W=[];Gr=[];R=[]
    def closed_poly(nd):
        if nd[0]!=nd[-1] or not all(n in nodes for n in nd): return None
        P=np.array([proj(*nodes[n],o) for n in nd[:-1]])
        if len(P)<3: return None
        c=P.mean(0)
        if not(xmin<c[0]<xmax and zmin<c[1]<zmax): return None
        return P
    outers=[]
    for rid,(m,t) in rels.items():
        if t.get("type")=="multipolygon":
            for typ,ref,role in m:
                if typ=="way" and role=="outer" and ref in ways: outers.append((ways[ref][0],t))
    allw=[(nd,t) for nd,t in ways.values()]+outers
    for nd,t in allw:
        if "building" in t and t.get("building") not in ("roof","no") and "building:part" not in t:
            P=closed_poly(nd)
            if P is None: continue
            dmin=dist_to_line(P,C).min()
            if dmin<half+4: continue
            cc=P.mean(0)
            if np.min(np.sum((C-cc)**2,axis=1))>radius*radius: continue
            a=abs(area(P))
            if a<25: continue
            h=None
            try: h=float(str(t.get("height","")).replace("m","").strip())
            except: pass
            if not h:
                try: h=float(t.get("building:levels"))*3.4
                except: pass
            if not h:
                if a<150: h=rnd.choice([7,8,10,11,14])
                elif a<600: h=rnd.uniform(10,22)
                elif a<3000: h=rnd.uniform(14,40)
                else: h=rnd.uniform(12,30)
            h=max(4,min(h,330))
            if len(P)>40: P=P[::max(1,len(P)//40)]
            kind=t.get("building")
            B.append({"p":np.round(P,1).tolist(),"h":round(h,1),"k":("mall" if t.get("shop")=="mall" else "temple" if kind in("temple","shrine") or t.get("amenity")=="place_of_worship" else kind or "yes")})
        elif t.get("natural")=="water" or t.get("water") in ("lake","pond","reservoir") or t.get("landuse")=="reservoir":
            P=closed_poly(nd)
            if P is not None and abs(area(P))>80: W.append(np.round(P,1).tolist())
        elif t.get("leisure") in ("park","garden","pitch") or t.get("landuse") in ("grass","recreation_ground","village_green") or t.get("natural") in ("wood","scrub","grassland"):
            P=closed_poly(nd)
            if P is not None and abs(area(P))>150: Gr.append(np.round(P,1).tolist())
    for wid,(nd,t) in ways.items():
        if t.get("railway")=="subway" and t.get("bridge") in ("viaduct","yes") and all(n in nodes for n in nd):
            P=np.array([proj(*nodes[n],o) for n in nd])
            m=(P[:,0]>xmin)&(P[:,0]<xmax)&(P[:,1]>zmin)&(P[:,1]<zmax)
            if m.sum()>=2: R.append(np.round(P[m],1).tolist())
    return B,W,Gr,R

# id, names, how the circuit is made, road half-width (m), laps, theme
COURSES = [
 dict(id="lumpini", name="Lumpini Park", th="สวนลุมพินี", poly=23483299, off=-26, half=8, theme="park"),
 dict(id="siam", name="Siam Square", th="สยามสแควร์", poly=31972872, off=14, half=10, theme="city"),
 dict(id="chatuchak", name="Chatuchak Market", th="ตลาดนัดจตุจักร", poly=37911198, off=-14, half=8, theme="market"),
 # Sukhumvit: east from Asok to Phrom Phong, down Soi 24, west on Rama IV, up Ratchadaphisek past Benjakitti Park
 dict(id="sukhumvit", name="Sukhumvit Road", th="ถนนสุขุมวิท", half=11, theme="city", via=[
   (100.5622, 13.7360, "Sukhumvit Road"), (100.5668, 13.7330, "Sukhumvit Road"), (100.5688, 13.7280, "Soi Sukhumvit 24"),
   (100.5640, 13.7200, "Rama IV Road"), (100.5598, 13.7255, "Ratchadaphisek Road")]),
 # Silom: west along Si Lom, up Maha Set, back east along Surawong, down Narathiwat
 dict(id="silom", name="Silom Road", th="ถนนสีลม", half=10, theme="city", via=[
   (100.5262, 13.7258, "Si Lom Road"), (100.5215, 13.7254, "Si Lom Road"), (100.5185, 13.7285, "Maha Set Road"),
   (100.5230, 13.7290, "Surawong Road"), (100.5268, 13.7280, "Naradhiwas Rajanagarindra Road")]),
 # Chinatown: west along Yaowarat, across on Chakkrawat, back east along Charoen Krung
 dict(id="yaowarat", name="Chinatown – Yaowarat", th="เยาวราช", half=8, theme="chinatown", via=[
   (100.5112, 13.7387, "Yaowarat Road"), (100.5060, 13.7423, "Yaowarat Road"), (100.5035, 13.7442, "Chakkrawat Road"),
   (100.5070, 13.7442, "Charoen Krung Road"), (100.5120, 13.7408, "Charoen Krung Road")]),
 # Silom–Sathorn: Si Lom to Chong Nonsi, past Mahanakhon down Narathiwat, east on Sathorn, back up Rama IV
 dict(id="silomsathorn", name="Silom – Sathorn", th="สีลม – สาทร", half=10, theme="city", via=[
   (100.5335, 13.7284, "Si Lom Road"), (100.5300, 13.7268, "Si Lom Road"), (100.5283, 13.7238, "Naradhiwas Rajanagarindra Road"),
   (100.5360, 13.7236, "Sathon Tai Road"), (100.5420, 13.7268, "Rama IV Road")]),
 # Grand Palace: round the palace walls – Sanam Chai, Thai Wang (Wat Pho), Maha Rat, Na Phra Lan
 dict(id="grandpalace", name="Grand Palace", th="พระบรมมหาราชวัง", half=9, theme="royal", via=[
   (100.4943, 13.7505, "Sanam Chai Road"), (100.4942, 13.7478, "Sanam Chai Road"), (100.4925, 13.7471, "Thai Wang Road"),
   (100.4902, 13.7490, "Maha Rat Road"), (100.4915, 13.7525, "Na Phra Lan Road")]),
 # Ratchadamnoen: from Democracy Monument, up Ratchadamnoen Nok to the Royal Plaza, back down Prachathipatai
 dict(id="ratchadamnoen", name="Ratchadamnoen", th="ถนนราชดำเนิน", half=11, theme="royal", via=[
   (100.5035, 13.7563, "Ratchadamnoen Klang Avenue"), (100.5056, 13.7562, "Ratchadamnoen Klang Avenue"), (100.5085, 13.7615, "Ratchadamnoen Nok Avenue"),
   (100.5110, 13.7670, "Ratchadamnoen Nok Avenue"), (100.5050, 13.7640, "Prachathipatai Road")]),
 # Charoen Krung: by the river from the State Tower, down to Sathorn, Surasak and Mahesak, back along Si Lom
 dict(id="charoenkrung", name="Charoen Krung", th="เจริญกรุง", half=9, theme="chinatown", via=[
   (100.5158, 13.7214, "Charoen Krung Road"), (100.5154, 13.7196, "Charoen Krung Road"), (100.5175, 13.7186, "Sathon Tai Road"),
   (100.5195, 13.7215, "Surasak Road"), (100.5180, 13.7245, "Si Lom Road")]),
]


def circuit_from_route(R, via, o):
    ids = R.loop(via)
    P = np.array([proj(*R.nodes[n], o) for n in ids])
    keep = np.concatenate([[True], np.linalg.norm(np.diff(P, axis=0), axis=1) > 0.5])
    P = cut_detours(resample(P[keep], 3, True))
    P = resample(smooth(P, 40, True), 3, True)
    P = resample(smooth(P, 30, True), 4, True)
    return P


def cut_detours(P, near=25, longest=500):
    """Cuts spurs and small side loops: wherever the line comes back within `near` metres of an
    earlier point after a short way round (e.g. out on one side of a divided road and back on the other)."""
    n = len(P); step = 3; span = longest // step
    i = 0; out = []
    while i < n:
        out.append(P[i])
        j_cut = None
        for j in range(min(n - 1, i + span), i + 20, -1):  # the farthest return wins
            if np.hypot(*(P[j] - P[i])) < near:
                j_cut = j; break
        i = j_cut if j_cut else i + 1
    return np.array(out)


def self_gap(C, half):
    """Smallest distance between parts of the circuit that are far apart along it (must exceed a road width)."""
    n = len(C); best = 1e9
    for i in range(0, n, 2):
        d = np.linalg.norm(C - C[i], axis=1)
        k = np.arange(n); sep = np.minimum(abs(k - i), n - abs(k - i)) * 4
        d[sep < 120] = 1e9
        best = min(best, d.min())
    return best


def river_polys(C, o, margin=900):
    """The Chao Phraya as water polygons near the course. OSM keeps the river as a huge multipolygon
    that is cut off at the edge of the downloaded area, so walk its centre line instead and measure
    out to the nearest bank on each side."""
    nodes, ways, rels = DATA
    xmin, zmin = C.min(0) - margin; xmax, zmax = C.max(0) + margin
    bank = []
    for rid, (m, t) in rels.items():
        if t.get("natural") == "water" and t.get("water") == "river":
            for typ, ref, role in m:
                if typ == "way" and ref in ways:
                    bank += [proj(*nodes[n], o) for n in ways[ref][0] if n in nodes]
    if not bank:
        return []
    bank = np.array(bank)
    polys = []
    for wid, (nd, t) in ways.items():
        if t.get("waterway") != "river" or (t.get("name:en") or t.get("name") or "") != "Chao Phraya River":
            continue
        P = np.array([proj(*nodes[n], o) for n in nd if n in nodes])
        if len(P) < 2 or not ((P[:, 0] > xmin) & (P[:, 0] < xmax) & (P[:, 1] > zmin) & (P[:, 1] < zmax)).any():
            continue
        d0 = P[1] - P[0]; d1 = P[-1] - P[-2]  # overlap the next piece a little
        P = np.vstack([P[0] - d0 / np.linalg.norm(d0) * 25, P, P[-1] + d1 / np.linalg.norm(d1) * 25])
        P = resample(P, 15, False)
        L_, R_, N_ = [], [], []
        for i in range(len(P)):
            t_ = P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]; t_ = t_ / (np.linalg.norm(t_) + 1e-9); n_ = np.array([t_[1], -t_[0]])
            v = bank - P[i]; near = np.abs(v @ t_) < 25
            a = v[near] @ n_
            l = a[a > 0].min() if (a > 0).any() else 170; r = -a[a < 0].max() if (a < 0).any() else 170
            L_.append(min(max(l, 40), 450)); R_.append(min(max(r, 40), 450)); N_.append(n_)
        k = np.ones(5) / 5  # smooth the bank distances so the shore is not jagged
        L_ = np.convolve(np.pad(L_, 2, mode="edge"), k, "valid"); R_ = np.convolve(np.pad(R_, 2, mode="edge"), k, "valid")
        left = [P[i] + N_[i] * L_[i] for i in range(len(P))]; right = [P[i] - N_[i] * R_[i] for i in range(len(P))]
        polys.append(np.round(np.array(left + right[::-1]), 1).tolist())
    return polys


def inside(pt, poly):
    x, z = pt; c = False; n = len(poly)
    for i in range(n):
        x1, z1 = poly[i]; x2, z2 = poly[(i + 1) % n]
        if (z1 > z) != (z2 > z) and x < (x2 - x1) * (z - z1) / (z2 - z1 + 1e-12) + x1:
            c = not c
    return c


def laps_for(L):
    return 3 if L < 2600 else 2 if L < 4600 else 1


def main():
    global DATA
    DATA = pickle.load(open(sys.argv[1], 'rb'))
    nodes, ways, rels = DATA
    out = sys.argv[2]; only = set(sys.argv[3:])
    R = Roads(nodes, ways)
    os.makedirs(out, exist_ok=True)
    for c in COURSES:
        if only and c["id"] not in only:
            continue
        if "poly" in c:
            nd = ways[c["poly"]][0]; ll = np.array([nodes[n] for n in nd]); o = tuple(ll.mean(0))
            C = circuit_from_poly(c["poly"], o, c["off"])
        else:
            o = tuple(np.mean(np.array([v[:2] for v in c["via"]]), 0))
            C = circuit_from_route(R, c["via"], o)
        if area(C) < 0: C = C[::-1]  # clockwise on screen (x right, z down)
        if "via" in c:  # start at the first waypoint
            s = proj(*c["via"][0][:2], o); i0 = int(np.argmin(np.sum((C - np.array(s)) ** 2, axis=1))); C = np.roll(C, -i0, axis=0)
        L = float(np.sum(np.linalg.norm(np.diff(np.vstack([C, C[:1]]), axis=0), axis=1)))
        gap = self_gap(C, c["half"])
        B, W, G, Rl = collect(C, o, c["half"])
        rv = river_polys(C, o)
        if rv:
            W += rv
            B = [b for b in B if not any(inside(np.mean(b["p"], axis=0), r) for r in rv)]
        data = {k: c[k] for k in ("id", "name", "th", "half", "theme")}
        data.update(type="circuit", laps=laps_for(L), length=round(L), origin=[round(o[0], 6), round(o[1], 6)], path=np.round(C, 2).tolist(),
                    buildings=B, water=W, green=G, rail=Rl, attribution="Map data © OpenStreetMap contributors, ODbL")
        json.dump(data, open(f"{out}/{c['id']}.json", "w"), ensure_ascii=False, separators=(",", ":"))
        warn = "  <-- track comes close to itself" if gap < 2 * c["half"] + 4 else ""
        print(f'{c["id"]}: {round(L)} m, {data["laps"]} laps, {len(B)} buildings, closest pass {gap:.0f} m{warn}')


if __name__ == '__main__':
    main()
