"""
The miniature city of the GreenShift scene, made from the City of Toronto's own
open data: the outlines of its 158 neighbourhoods, its green spaces, the rents
of the 2021 census and the development applications the city received. These are
the things the app weighs, so the sculpture shows the measured ones.

Contains information licensed under the Open Government Licence - Toronto.
https://open.toronto.ca  (Neighbourhoods, Green Spaces, Neighbourhood Profiles,
Development Applications)

    python assets-src/data/toronto.py <folder>

The folder holds the downloads: hoods.geojson and green.geojson (both in 4326),
profiles.xlsx (the 2021, 158 neighbourhood model) and dev.csv. Writes
public/data/toronto.json. Only needs Python's own library.

The map is turned so that the street grid is level, and scaled to 2.1 m across:
x to the right, z toward the viewer (the lake), as on the stage.
"""

import csv
import json
import math
import os
import random
import re
import sys
import zipfile
from xml.etree import ElementTree

SRC = sys.argv[1]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "public", "data", "toronto.json")

R = 111320.0
LON0, LAT0 = -79.38, 43.70
TURN = math.radians(16.6)
WIDTH = 2.1
UNIT = 1e4  # numbers in the file are tenths of a millimetre
SINCE = "2022-01-01"

# what counts as green: parks and open land, not verges, yards and traffic islands
GREEN = {
    "Park", "Open Green Space", "Golf Course", "Cemetery", "Hydro Field/Utility Corridor", "OTHER_CITY",
    "OTHER_CEMETERY", "OTHER_GOLFCOURSE", "OTHER_HYDRO", "OTHER_TRCA", "OTHER_PROVINCIAL_FEDERAL", "OTHER_UNKNOWN",
}

rnd = random.Random(1834)  # the year the city was incorporated


def metres(lon, lat):
    x = (lon - LON0) * R * math.cos(math.radians(LAT0))
    y = (lat - LAT0) * R
    c, s = math.cos(TURN), math.sin(TURN)
    return x * c + y * s, -x * s + y * c


def rings(geometry):
    polys = [geometry["coordinates"]] if geometry["type"] == "Polygon" else geometry["coordinates"]
    return [[[(p[0], p[1]) for p in ring] for ring in poly] for poly in polys]


hoods = json.load(open(os.path.join(SRC, "hoods.geojson"), encoding="utf-8"))["features"]
raw = [(f["properties"]["AREA_NAME"], rings(f["geometry"])[0][0]) for f in hoods]
xs, ys = zip(*[metres(*p) for _, ring in raw for p in ring])
CX, CY = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
K = WIDTH / (max(xs) - min(xs))


def place(lon, lat):
    x, y = metres(lon, lat)
    return (x - CX) * K, (CY - y) * K


# --- outlines -----------------------------------------------------------------

ISLANDS = "St Lawrence-East Bayfront-The Islands"
QUAY = 0.3625
# its boundary runs round the whole harbour; the islands themselves are this
ISLAND = [(-0.344, 0.394), (-0.326, 0.386), (-0.309, 0.402), (-0.300, 0.419), (-0.280, 0.425), (-0.260, 0.438), (-0.231, 0.447),
          (-0.209, 0.449), (-0.191, 0.434), (-0.165, 0.423), (-0.147, 0.426), (-0.143, 0.439), (-0.171, 0.456), (-0.203, 0.474),
          (-0.247, 0.490), (-0.293, 0.496), (-0.322, 0.492), (-0.333, 0.462), (-0.338, 0.429), (-0.355, 0.401)]


def above(ring, z):
    """the part of a ring north of a line"""
    out = []
    for i, b in enumerate(ring):
        a = ring[i - 1]
        if (a[1] < z) != (b[1] < z):
            t = (z - a[1]) / (b[1] - a[1])
            out.append((a[0] + (b[0] - a[0]) * t, z))
        if b[1] < z:
            out.append(b)
    return out


tiles = []
for name, ring in raw:
    pts = [tuple(round(c, 7) for c in place(*p)) for p in ring]
    if pts[0] == pts[-1]:
        pts.pop()
    polys = [pts]
    if name == ISLANDS:
        polys = [above(pts, QUAY), ISLAND]
    tiles.append({"name": re.sub(r"\.(?=[A-Z])", ". ", name).strip(), "polys": polys})

# borders are simplified once and used by both sides, so neighbours keep fitting
edges = {}
for t, tile in enumerate(tiles):
    for p, poly in enumerate(tile["polys"]):
        for i, b in enumerate(poly):
            a = poly[i - 1]
            edges.setdefault((min(a, b), max(a, b)), set()).add((t, p))


def simplify(line, tol):
    if len(line) < 3:
        return line
    (ax, ay), (bx, by) = line[0], line[-1]
    dx, dy = bx - ax, by - ay
    l = math.hypot(dx, dy)
    far, at = -1, 0
    for i in range(1, len(line) - 1):
        x, y = line[i]
        d = abs((x - ax) * dy - (y - ay) * dx) / l if l > 1e-9 else math.hypot(x - ax, y - ay)
        if d > far:
            far, at = d, i
    if far < tol:
        return [line[0], line[-1]]
    return simplify(line[: at + 1], tol)[:-1] + simplify(line[at:], tol)


sys.setrecursionlimit(20000)
done = {}


def border(line):
    back = line[0] > line[-1] or (line[0] == line[-1] and line[1] > line[-2])
    key = tuple(reversed(line)) if back else tuple(line)
    if key not in done:
        done[key] = simplify(list(key), 0.004)
    out = done[key]
    return list(reversed(out)) if back else out


def area(poly):
    return sum(poly[i - 1][0] * poly[i][1] - poly[i][0] * poly[i - 1][1] for i in range(len(poly))) / 2


for tile in tiles:
    slim = []
    for poly in tile["polys"]:
        n = len(poly)
        side = [edges[(min(poly[i - 1], poly[i]), max(poly[i - 1], poly[i]))] for i in range(n)]
        turns = [i for i in range(n) if side[i] != side[(i + 1) % n]]
        if len(turns) < 2:
            # an outline of its own: cut it at its two ends
            lo = min(range(n), key=lambda i: poly[i])
            hi = max(range(n), key=lambda i: poly[i])
            turns = sorted((lo, hi))
        out = []
        for k, a in enumerate(turns):
            b = turns[(k + 1) % len(turns)]
            line = [poly[i % n] for i in range(a, (b if b > a else b + n) + 1)]
            out += border(line)[:-1]
        if area(out) < 0:
            out.reverse()
        slim.append(out)
    tile["slim"] = slim

# --- what covers what (25 m cells) ----------------------------------------------

CELL = 25 * K
X0, Z0 = -WIDTH / 2 - 0.01, -0.56
NX, NZ = int((WIDTH + 0.02) / CELL) + 1, int(1.12 / CELL) + 1


def fill(ring_list, put):
    """even-odd scanline fill"""
    segs = [(r[i - 1], r[i]) for r in ring_list for i in range(len(r))]
    lo = max(0, int((min(min(a[1], b[1]) for a, b in segs) - Z0) / CELL))
    hi = min(NZ - 1, int((max(max(a[1], b[1]) for a, b in segs) - Z0) / CELL) + 1)
    rows = [[] for _ in range(hi - lo + 1)]
    for a, b in segs:
        if a[1] == b[1]:
            continue
        if a[1] > b[1]:
            a, b = b, a
        j0 = max(lo, math.ceil((a[1] - Z0) / CELL - 0.5))
        j1 = min(hi, math.ceil((b[1] - Z0) / CELL - 0.5) - 1)
        for j in range(j0, j1 + 1):
            z = Z0 + (j + 0.5) * CELL
            rows[j - lo].append(a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]))
    for j, hits in enumerate(rows):
        hits.sort()
        for k in range(0, len(hits) - 1, 2):
            i0 = max(0, math.ceil((hits[k] - X0) / CELL - 0.5))
            i1 = min(NX, math.ceil((hits[k + 1] - X0) / CELL - 0.5))
            if i1 > i0:
                put(j + lo, i0, i1)


owner = [[-1] * NX for _ in range(NZ)]
for t, tile in enumerate(tiles):
    for poly in tile["polys"]:
        def own(j, a, b, t=t):
            owner[j][a:b] = [t] * (b - a)
        fill([poly], own)
green = [bytearray(NX) for _ in range(NZ)]
for f in json.load(open(os.path.join(SRC, "green.geojson"), encoding="utf-8"))["features"]:
    if not f["geometry"] or f["properties"]["AREA_CLASS"] not in GREEN:
        continue
    for poly in rings(f["geometry"]):
        def grow(j, a, b):
            green[j][a:b] = b"\1" * (b - a)
        fill([[place(*p) for p in ring] for ring in poly], grow)


def tile_at(x, z):
    i, j = int((x - X0) / CELL), int((z - Z0) / CELL)
    return owner[j][i] if 0 <= i < NX and 0 <= j < NZ else -1


def is_green(x, z):
    i, j = int((x - X0) / CELL), int((z - Z0) / CELL)
    return bool(green[j][i]) if 0 <= i < NX and 0 <= j < NZ else False


size = [0] * len(tiles)
lush = [0] * len(tiles)
cells = []
for j in range(NZ):
    for i in range(NX):
        t = owner[j][i]
        if t < 0:
            continue
        size[t] += 1
        if green[j][i]:
            lush[t] += 1
            cells.append((i, j))

# --- rent, from the census -------------------------------------------------------

NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
with zipfile.ZipFile(os.path.join(SRC, "profiles.xlsx")) as z:
    words = ["".join(t.text or "" for t in si.iter("{%s}t" % NS["m"])) for si in ElementTree.fromstring(z.read("xl/sharedStrings.xml")).findall("m:si", NS)]
    rows = ElementTree.fromstring(z.read("xl/worksheets/sheet1.xml")).find("m:sheetData", NS)


def text(c):
    v = c.find("m:v", NS)
    if v is None:
        return ""
    return words[int(v.text)] if c.get("t") == "s" else v.text


head = rent = None
for row in rows:
    c = row.findall("m:c", NS)
    if not c:
        continue
    what = text(c[0]).strip()
    if what == "Neighbourhood Name":
        head = [text(x) for x in c]
    elif what == "Average monthly shelter costs for rented dwellings ($)" and rent is None:
        rent = [text(x) for x in c]
flat = lambda s: re.sub(r"[^a-z]", "", s.lower())
rents = {flat(n): float(v) for n, v in zip(head[1:], rent[1:])}

# --- development applications ------------------------------------------------------


def from_mtm(x, y):
    """MTM zone 10 (central meridian 79.5 W, on the 1927 datum) to longitude and latitude"""
    a, f = 6378206.4, 1 / 294.9786982
    e2 = f * (2 - f)
    ep = e2 / (1 - e2)
    m = y / 0.9999
    mu = m / (a * (1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256))
    e1 = (1 - math.sqrt(1 - e2)) / (1 + math.sqrt(1 - e2))
    p = mu + (1.5 * e1 - 27 * e1 ** 3 / 32) * math.sin(2 * mu) + (21 * e1 ** 2 / 16) * math.sin(4 * mu) + (151 * e1 ** 3 / 96) * math.sin(6 * mu)
    n = a / math.sqrt(1 - e2 * math.sin(p) ** 2)
    r = a * (1 - e2) / (1 - e2 * math.sin(p) ** 2) ** 1.5
    d = (x - 304800.0) / (n * 0.9999)
    t, c = math.tan(p) ** 2, ep * math.cos(p) ** 2
    lat = p - (n * math.tan(p) / r) * (d * d / 2 - (5 + 3 * t + 10 * c - 4 * c * c - 9 * ep) * d ** 4 / 24)
    lon = (d - (1 + 2 * t + c) * d ** 3 / 6) / math.cos(p)
    return -79.5 + math.degrees(lon), math.degrees(lat)


built = [0] * len(tiles)
sites = []
seen = set()
missed = 0
check = None
with open(os.path.join(SRC, "dev.csv"), encoding="utf-8-sig", newline="") as fh:
    for row in csv.DictReader(fh):
        if row["STREET_NUM"] == "100" and row["STREET_NAME"] == "QUEEN" and row["X"]:
            check = from_mtm(float(row["X"]), float(row["Y"]))
        if row["DATE_SUBMITTED"] < SINCE or not row["X"] or not row["Y"]:
            continue
        # an application is listed once for every address it touches
        key = row["APPLICATION#"].strip() or row["FOLDERRSN"]
        if key in seen:
            continue
        seen.add(key)
        x, z = place(*from_mtm(float(row["X"]), float(row["Y"])))
        t = tile_at(x, z)
        if t < 0:
            missed += 1
            continue
        built[t] += 1
        sites.append((x, z, t))
print("City Hall is at -79.3839, 43.6534; the file puts it at", check)

# --- things that stand on it -----------------------------------------------------------


class Spread:
    """points that keep their distance"""

    def __init__(self, r):
        self.r, self.grid = r, {}

    def near(self, x, z):
        i, j = int(x // self.r), int(z // self.r)
        for a in (i - 1, i, i + 1):
            for b in (j - 1, j, j + 1):
                for p in self.grid.get((a, b), ()):
                    if (p[0] - x) ** 2 + (p[1] - z) ** 2 < self.r ** 2:
                        return True
        return False

    def add(self, x, z):
        self.grid.setdefault((int(x // self.r), int(z // self.r)), []).append((x, z))


def route(points):
    return [place(lon, lat) for lat, lon in points]


# the 501: Long Branch, Lake Shore, the Queensway, Queen Street, Neville Park
tram = route([
    (43.5921, -79.5432), (43.5966, -79.5240), (43.6011, -79.5050), (43.6093, -79.4895), (43.6190, -79.4830), (43.6303, -79.4775),
    (43.6365, -79.4640), (43.6387, -79.4467), (43.6419, -79.4311), (43.6457, -79.4125), (43.6500, -79.3916), (43.6528, -79.3790),
    (43.6551, -79.3690), (43.6577, -79.3560), (43.6607, -79.3425), (43.6637, -79.3290), (43.6668, -79.3150), (43.6697, -79.3010),
    (43.6720, -79.2900), (43.6737, -79.2815),
])


def off_route(x, z, d):
    for a, b in zip(tram, tram[1:]):
        dx, dz = b[0] - a[0], b[1] - a[1]
        k = max(0, min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)))
        if math.hypot(a[0] + dx * k - x, a[1] + dz * k - z) < d:
            return False
    return True


cn = place(-79.3871, 43.6426)
# next door in Toronto, but these two are not to scale
dome = (cn[0] - 0.098, cn[1] - 0.004)
# where the city is tall: latitude, longitude, how many, how far they spread, the tallest
CLUSTERS = [
    (43.6487, -79.3800, 26, 0.190, 0.42), (43.6700, -79.3860, 7, 0.075, 0.24), (43.7070, -79.3985, 7, 0.08, 0.25),
    (43.7650, -79.4115, 9, 0.095, 0.27), (43.6225, -79.4800, 5, 0.075, 0.26), (43.7750, -79.2570, 6, 0.075, 0.20),
    (43.6445, -79.5300, 5, 0.05, 0.19), (43.7780, -79.3450, 5, 0.05, 0.2), (43.7220, -79.3370, 4, 0.05, 0.17),
    (43.7060, -79.3440, 4, 0.045, 0.16), (43.7570, -79.5180, 4, 0.05, 0.15), (43.7270, -79.4800, 3, 0.04, 0.14),
    (43.7330, -79.2620, 3, 0.045, 0.14), (43.7170, -79.5560, 3, 0.04, 0.13), (43.7920, -79.4450, 3, 0.05, 0.15),
]
towers = []
for lat, lon, n, reach, top in CLUSTERS:
    cx, cz = place(lon, lat)
    got = 0
    for k in range(4000):
        if got >= n:
            break
        a, d = rnd.random() * math.tau, math.sqrt(rnd.random()) * reach * min(1, k / 60)
        x, z = cx + math.cos(a) * d, cz + math.sin(a) * d * 0.8
        w, l = 0.03 + rnd.random() * 0.014, 0.03 + rnd.random() * 0.01
        t = tile_at(x, z)
        if t < 0 or any(tile_at(x + sx * w / 2, z + sz * l / 2) < 0 for sx in (-1, 1) for sz in (-1, 1)):
            continue
        if not off_route(x, z, 0.009 + l / 2) or math.hypot(x - cn[0], z - cn[1]) < 0.056 or math.hypot(x - dome[0], z - dome[1]) < 0.062:
            continue
        if any(abs(x - q[0]) < (w + q[2]) / 2 + 0.005 and abs(z - q[1]) < (l + q[3]) / 2 + 0.005 for q in towers):
            continue
        h = top * (1 - 0.62 * (d / reach) ** 1.1) * (0.74 + 0.26 * rnd.random() if got else 1)
        towers.append((x, z, w, l, h, t))
        got += 1


def clear(x, z, d):
    return (
        all(abs(x - q[0]) > q[2] / 2 + d or abs(z - q[1]) > q[3] / 2 + d for q in towers)
        and math.hypot(x - cn[0], z - cn[1]) > 0.05 + d
        and math.hypot(x - dome[0], z - dome[1]) > 0.05 + d
        and off_route(x, z, 0.012 + d)
    )


def inside(x, z, d):
    """at least d away from the edge of its tile"""
    t = tile_at(x, z)
    return t >= 0 and all(tile_at(x + math.cos(a) * d, z + math.sin(a) * d) == t for a in [k * math.tau / 8 for k in range(8)])


rnd.shuffle(cells)
spots, trees = Spread(0.0078), Spread(0.036)
dots, wood = [], []
for i, j in cells:
    x, z = X0 + (i + rnd.random()) * CELL, Z0 + (j + rnd.random()) * CELL
    if not spots.near(x, z) and inside(x, z, 0.0035):
        spots.add(x, z)
        dots.append((x, z, tile_at(x, z)))
    if not trees.near(x, z) and inside(x, z, 0.008) and clear(x, z, 0.012):
        trees.add(x, z)
        wood.append((x, z, 0.72 + rnd.random() * 0.5, tile_at(x, z)))
homes, houses = Spread(0.05), []
plots = Spread(0.021)
for x, z, *_ in wood:
    plots.add(x, z)
for _ in range(60000):
    x, z = rnd.uniform(-WIDTH / 2, WIDTH / 2), rnd.uniform(-0.54, 0.54)
    if is_green(x, z) or lush[tile_at(x, z)] > 0.5 * size[tile_at(x, z)] or homes.near(x, z) or plots.near(x, z) or not inside(x, z, 0.014) or not clear(x, z, 0.016):
        continue
    homes.add(x, z)
    houses.append((x, z, rnd.choice((0, 1)), tile_at(x, z)))

# --- write it down ---------------------------------------------------------------------------

q = lambda v: round(v * UNIT)


def heart(poly):
    """a point well inside, for what stands on the tile"""
    lx, hx = min(p[0] for p in poly), max(p[0] for p in poly)
    lz, hz = min(p[1] for p in poly), max(p[1] for p in poly)
    best, at = -1, poly[0]
    for a in range(13):
        for b in range(13):
            x, z = lx + (hx - lx) * (a + 0.5) / 13, lz + (hz - lz) * (b + 0.5) / 13
            odd = False
            near = 9.0
            for i, p in enumerate(poly):
                o = poly[i - 1]
                if (o[1] > z) != (p[1] > z) and x < (p[0] - o[0]) * (z - o[1]) / (p[1] - o[1]) + o[0]:
                    odd = not odd
                dx, dz = p[0] - o[0], p[1] - o[1]
                k = max(0, min(1, ((x - o[0]) * dx + (z - o[1]) * dz) / (dx * dx + dz * dz or 1)))
                near = min(near, math.hypot(o[0] + dx * k - x, o[1] + dz * k - z))
            if odd and near > best:
                best, at = near, (x, z)
    return at


out = {
    "credit": "Contains information licensed under the Open Government Licence \u2013 Toronto.",
    "since": int(SINCE[:4]),
    "tiles": [],
}
km2 = lambda t: size[t] * 25 * 25 / 1e6
for t, tile in enumerate(tiles):
    key = flat(raw[t][0])
    if key not in rents:
        raise SystemExit(f"no rent for {tile['name']}")
    hx, hz = heart(max(tile["slim"], key=area))
    out["tiles"].append({
        "name": tile["name"],
        "at": [q(hx), q(hz)],
        "green": round(100 * lush[t] / size[t]),
        "rent": round(rents[key]),
        "new": built[t],
        "km2": round(km2(t), 2),
        "shape": [[c for p in poly for c in (q(p[0]), q(p[1]))] for poly in tile["slim"]],
    })
flatten = lambda rows: [v if isinstance(v, int) else q(v) for r in rows for v in r]
out["dots"] = flatten(dots)
out["trees"] = [v for x, z, s, t in wood for v in (q(x), q(z), round(s * 100), t)]
out["houses"] = flatten(houses)
out["towers"] = flatten(towers)
out["tram"] = flatten(tram)
out["cn"] = [q(cn[0]), q(cn[1])]
out["dome"] = [q(dome[0]), q(dome[1])]
with open(OUT, "w", encoding="utf-8", newline="\n") as fh:
    json.dump(out, fh, ensure_ascii=False, separators=(",", ":"))
    fh.write("\n")

n = sum(len(p) for tile in tiles for p in tile["slim"])
print(f"{len(tiles)} tiles, {n} corners, {len(dots)} dots, {len(wood)} trees, {len(houses)} houses, {len(towers)} towers; {missed} applications outside, {os.path.getsize(OUT) // 1024} KB")
for what, get in (("green", lambda t: t["green"]), ("rent", lambda t: t["rent"]), ("new", lambda t: t["new"]), ("new per km2", lambda t: round(t["new"] / t["km2"], 1))):
    order = sorted(out["tiles"], key=get)
    print(what, [f"{x['name']} {get(x)}" for x in order[:3] + order[-6:]])
