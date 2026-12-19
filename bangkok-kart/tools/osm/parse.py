import xml.etree.ElementTree as ET, glob, pickle
nodes={}; ways={}; rels={}
for f in glob.glob("tiles/*.osm"):
    for ev,el in ET.iterparse(f):
        if el.tag=="node": nodes[int(el.get("id"))]=(float(el.get("lon")),float(el.get("lat")))
        elif el.tag=="way":
            wid=int(el.get("id"))
            if wid not in ways:
                ways[wid]=([int(n.get("ref")) for n in el.findall("nd")],{t.get("k"):t.get("v") for t in el.findall("tag")})
            el.clear()
        elif el.tag=="relation":
            rid=int(el.get("id"))
            rels[rid]=([(m.get("type"),int(m.get("ref")),m.get("role")) for m in el.findall("member")],{t.get("k"):t.get("v") for t in el.findall("tag")})
            el.clear()
pickle.dump((nodes,ways,rels),open("osm.pkl","wb"))
print(len(nodes),len(ways),len(rels))
