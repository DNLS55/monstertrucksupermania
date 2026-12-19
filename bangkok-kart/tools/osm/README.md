# Course builder

Builds `web/courses/*.json` from OpenStreetMap. Every course is a circuit: parks and squares run round
an outline, street courses are routed along real streets through waypoints (`build_courses.py`, `roads.py`).

```bash
cd bangkok-kart/tools/osm
python3 fetch.py                     # downloads the map tiles into ./tiles (cached, not committed)
python3 parse.py                     # -> osm.pkl
python3 build_courses.py osm.pkl ../../web/courses
```

Map data © OpenStreetMap contributors, available under the Open Database Licence (ODbL).
