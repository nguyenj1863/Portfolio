"""
Aasha: a phone, and out of its screen comes the land between a home and a clinic.

  blender --background --factory-startup --python assets-src/blender/stage/build_aasha.py

Everything stands in the phone's own frame: x along it (its top end is at -x),
y out of the glass, z toward the edge that is nearest to the viewer; the glass
is y = 0. The land is a contour model: sheets of one thickness (STEP), each cut
where the ground is higher than the last one (`ground`). The river is nothing
but the glass between two shores.

  phone           tilted toward the viewer
    frame, face, display, island, buttons, back, cameras ...
    land, road, bridge, houses, clinic, trees, poles
    panes_home, panes_clinic   their windows
    line          an empty node with the way of the thread as extras
    bubble, reply the two messages, each with its pivot at the tip of its tail
  stand
"""
import math
import os
import random
import sys

import bmesh
import numpy as np
from mathutils import Matrix, Vector
from mathutils.geometry import delaunay_2d_cdt

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402
from kit import Kit, fillet, rrect  # noqa: E402

V = Vector
LEN, WID, THICK, ROUND = 1.80, 0.86, 0.099, 0.168
TILT, YAW, ROLL, HIGH = 37, -17, 3, 0.68
BEZEL = 0.024
STEP = 0.026
rnd = random.Random(11)

k = Kit("aasha")
k.pivot("phone", at=(0, HIGH, 0), rot=(TILT, YAW, ROLL))


# ---------------------------------------------------------------------------
# the ground
# ---------------------------------------------------------------------------
def sm(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def river(z):
    return 0.015 + 0.075 * np.sin(5.4 * z + 0.7) - 0.05 * z


def inside(x, z, inset, r):
    """how far a place is within a rounded rectangle"""
    qx, qz = np.abs(x) - (LEN / 2 - inset - r), np.abs(z) - (WID / 2 - inset - r)
    return -(np.hypot(np.maximum(qx, 0), np.maximum(qz, 0)) + np.minimum(np.maximum(qx, qz), 0) - r)


HILLS = [  # x, z, how wide, how deep, how high
    (-0.400, -0.215, 0.175, 0.115, 0.215), (-0.215, -0.130, 0.090, 0.090, 0.060), (-0.600, 0.215, 0.120, 0.080, 0.040), (-0.185, 0.255, 0.090, 0.070, 0.050),
    (0.335, -0.225, 0.150, 0.110, 0.165), (0.610, -0.235, 0.140, 0.100, 0.115), (0.205, 0.215, 0.095, 0.080, 0.085), (0.740, 0.195, 0.090, 0.080, 0.040),
]
HOME, CLINIC = (-0.500, 0.085), (0.500, 0.050)
FLAT = [(*HOME, 0.105, 0.150, 0.086), (*CLINIC, 0.165, 0.225, 0.112)]   # where the ground is level: how far, and how high
ISLAND = (-LEN / 2 + BEZEL + 0.062, 0.0)


def ground(x, z):
    x, z = np.asarray(x, float), np.asarray(z, float)
    h = 0.070 + 0 * x
    for x0, z0, sx, sz, a in HILLS:
        h = h + a * np.exp(-(((x - x0) / sx) ** 2 + ((z - z0) / sz) ** 2))
    h = h + 0.012 * np.sin(9 * x + 4 * z + 1) * np.sin(11 * z - 3 * x)
    for x0, z0, r0, r1, a in FLAT:
        w = 1 - sm(np.hypot(x - x0, (z - z0) * 1.25), r0, r1)
        h = h * (1 - w) + a * w
    wide = 0.070 + 0.050 * z
    bank = sm(np.abs(x - river(z)) - wide, 0.0, 0.085)
    e = inside(x, z, 0.058 + 0.013 * np.sin(13 * x + 2) + 0.010 * np.sin(17 * z + 8 * x), 0.13)
    # the end of the phone where its camera sits stays free
    d = np.hypot(np.maximum(np.abs(z - ISLAND[1]) - 0.09, 0), x - ISLAND[0]) - 0.085
    rim = np.minimum(sm(e, 0.0, 0.075), sm(d, 0.0, 0.08))
    return h * np.minimum(bank, rim) - 0.0125


# ---------------------------------------------------------------------------
# contours
# ---------------------------------------------------------------------------
CELL = 0.0075
gx = np.arange(-LEN / 2, LEN / 2 + CELL, CELL)
gz = np.arange(-WID / 2, WID / 2 + CELL, CELL)
FIELD = ground(*np.meshgrid(gx, gz, indexing="ij"))


def contours(level):
    """closed loops [(x, z), ...] where the ground is as high as `level`; the higher side is on the left"""
    f = FIELD - level
    f = np.where(np.abs(f) < 1e-9, 1e-9, f)
    nx, nz = f.shape
    follow = {}

    def cut(i0, j0, i1, j1):
        a, b = f[i0, j0], f[i1, j1]
        t = a / (a - b)
        return (gx[i0] + (gx[i1] - gx[i0]) * t, gz[j0] + (gz[j1] - gz[j0]) * t)

    for i in range(nx - 1):
        for j in range(nz - 1):
            c = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
            up = [f[q] > 0 for q in c]
            if all(up) or not any(up):
                continue
            ends = []
            for e in range(4):
                if up[e] != up[(e + 1) % 4]:
                    a, b = c[e], c[(e + 1) % 4]
                    ends.append(((min(a, b), max(a, b)), up[e]))
            outs = [e for e in ends if e[1]]
            ins = [e for e in ends if not e[1]]
            for o, n in zip(outs, ins if len(outs) == 1 else list(reversed(ins))):
                follow[o[0]] = n[0]
    loops = []
    while follow:
        start, at = next(iter(follow.items()))
        chain = [start]
        del follow[start]
        while at != start:
            chain.append(at)
            at = follow.pop(at)
        pts = np.array([cut(*a, *b) for a, b in chain])
        loops.append(pts)
    return loops


def even(loop, step=0.0115, soften=3):
    """points on a loop as far apart as each other, with its corners rubbed off"""
    p = np.asarray(loop)
    for _ in range(soften):
        p = (np.roll(p, 1, 0) + 2 * p + np.roll(p, -1, 0)) / 4
    d = np.hypot(*(np.roll(p, -1, 0) - p).T)
    s = np.concatenate([[0], np.cumsum(d)])
    n = max(8, int(round(s[-1] / step)))
    q = np.concatenate([p, p[:1]])
    want = np.linspace(0, s[-1], n, endpoint=False)
    return np.stack([np.interp(want, s, q[:, 0]), np.interp(want, s, q[:, 1])], 1)


def area(p):
    x, y = p.T
    return 0.5 * np.sum(x * np.roll(y, -1) - np.roll(x, -1) * y)


def within(loops, pts):
    """even-odd"""
    pts = np.asarray(pts)
    hit = np.zeros(len(pts), bool)
    for p in loops:
        q = np.roll(p, -1, 0)
        for (x0, y0), (x1, y1) in zip(p, q):
            c = (y0 > pts[:, 1]) != (y1 > pts[:, 1])
            if c.any():
                hit[c] ^= pts[c, 0] < (x1 - x0) * (pts[c, 1] - y0) / (y1 - y0) + x0
    return hit


def inward(p, w):
    """a loop drawn in by w, toward the higher side"""
    t = np.roll(p, -1, 0) - np.roll(p, 1, 0)
    t = t / np.maximum(1e-9, np.hypot(*t.T))[:, None]
    n = np.stack([-t[:, 1], t[:, 0]], 1)
    probe = ground(*(p + n * 0.004).T).mean() - ground(*(p - n * 0.004).T).mean()
    return p + n * w * (1 if probe > 0 else -1)


def top_of(x, z):
    """how high the sheets lie at a place"""
    h = float(ground(x, z))
    return max(0, math.floor(h / STEP) + 1) * STEP if h > 0 else 0.0


# ---------------------------------------------------------------------------
# the road: a long way round, over a bridge at the far end of the valley
# ---------------------------------------------------------------------------
def curve(points, n=24):
    return lib.catmull([V((x, 0, z)) for x, z in points], n * (len(points) - 1))


BRIDGE = (-0.095, 0.115, -0.268)   # from x to x, at z
ROADS = [
    [(-0.462, 0.168), (-0.420, 0.232), (-0.320, 0.262), (-0.235, 0.205), (-0.235, 0.120), (-0.300, 0.045), (-0.290, -0.040), (-0.205, -0.075), (-0.130, -0.140), (-0.130, -0.225), (-0.092, -0.268)],
    [(0.112, -0.268), (0.165, -0.285), (0.205, -0.225), (0.190, -0.130), (0.245, -0.055), (0.225, 0.040), (0.275, 0.120), (0.370, 0.170), (0.450, 0.172), (0.500, 0.142)],
]
WAYS = [np.array([(p.x, p.z) for p in curve(r)]) for r in ROADS]
HALF = 0.0125


def road_at(pts):
    pts = np.asarray(pts)
    best = np.full(len(pts), 9.0)
    for w in WAYS:
        a, b = w[:-1], w[1:]
        ab = b - a
        for p0, d in zip(a, ab):
            t = np.clip(((pts - p0) @ d) / max(1e-12, d @ d), 0, 1)
            best = np.minimum(best, np.hypot(*(pts - p0 - t[:, None] * d).T))
    return best


def sides(way, w):
    t = np.gradient(way, axis=0)
    t = t / np.hypot(*t.T)[:, None]
    n = np.stack([-t[:, 1], t[:, 0]], 1)
    return way + n * w, way - n * w


levels = []
i = 0
while True:
    loops = [even(p) for p in contours(i * STEP) if len(p) > 14]
    if not loops:
        break
    levels.append(loops)
    i += 1
print("LAND", len(levels), "sheets")

EDGE = 0.0028
land, road = bmesh.new(), bmesh.new()


def quad(bm, a, b, c, d):
    vs = [bm.verts.new(q) for q in (a, b, c, d)]
    bm.faces.new(vs)


for i, loops in enumerate(levels):
    y = (i + 1) * STEP
    rims = [inward(p, EDGE) for p in loops]
    for p, r in zip(loops, rims):
        up = ground(*(p + (r - p) * 2).T).mean() > ground(*(p - (r - p) * 2).T).mean()
        n = len(p)
        rows = [[V((q[0], h, q[1])) for q in ring] for ring, h in ((p, y - STEP), (p, y - EDGE), (r, y))]
        flip = area(p) < 0
        for a, b in zip(rows, rows[1:]):
            vs = [[land.verts.new(q) for q in row] for row in (a, b)]
            for j in range(n):
                j1 = (j + 1) % n
                f = [vs[0][j], vs[0][j1], vs[1][j1], vs[1][j]]
                land.faces.new(f)
        del up, flip
    # what of this sheet can be seen: up to the foot of the next one
    nxt = levels[i + 1] if i + 1 < len(levels) else []
    pts, edges = [], []
    for ring in [*rims, *nxt]:
        a = len(pts)
        pts += [V(q) for q in ring]
        edges += [(a + j, a + (j + 1) % len(ring)) for j in range(len(ring))]
    for w in WAYS:
        for s in sides(w, HALF):
            a = len(pts)
            pts += [V(q) for q in s[::3]]
            edges += [(a + j, a + j + 1) for j in range(len(s[::3]) - 1)]
    more = []
    for ring in nxt:
        for off in (0.007, 0.018):
            more.append(inward(ring, -off)[::2])
    g = 0.026
    xs, zs = np.meshgrid(np.arange(-LEN / 2, LEN / 2, g), np.arange(-WID / 2, WID / 2, g), indexing="ij")
    jit = np.array([[rnd.uniform(-0.3, 0.3) * g, rnd.uniform(-0.3, 0.3) * g] for _ in range(xs.size)])
    more.append(np.stack([xs.ravel(), zs.ravel()], 1) + jit)
    more = np.concatenate(more)
    more = more[within(rims, more) & ~within(nxt, more)]
    pts += [V(q) for q in more]
    vs, _, faces, *_ = delaunay_2d_cdt(pts, edges, [], 0, 1e-5)
    c = np.array([[sum(vs[q].x for q in f) / 3, sum(vs[q].y for q in f) / 3] for f in faces])
    keep = within(rims, c) & ~within(nxt, c)
    on = road_at(c) < HALF
    for bm, which in ((land, keep & ~on), (road, keep & on)):
        made = {}
        for f, ok in zip(faces, which):
            if not ok:
                continue
            for q in f:
                if q not in made:
                    made[q] = bm.verts.new((vs[q].x, y, vs[q].y))
            tri = [made[q] for q in f]
            a, b, d = (v.co for v in tri)
            if (b - a).cross(d - a).y < 0:
                tri.reverse()
            bm.faces.new(tri)
bmesh.ops.remove_doubles(land, verts=land.verts[:], dist=2e-5)
# the walls look outward
land.normal_update()
for f in land.faces:
    if abs(f.normal.y) < 0.95:
        m = f.calc_center_median()
        d = 0.004
        nx_, nz_ = f.normal.x, f.normal.z
        if float(ground(m.x + nx_ * d, m.z + nz_ * d)) > float(ground(m.x - nx_ * d, m.z - nz_ * d)):
            f.normal_flip()
with k.part("land", "porcelain", parent="phone", smooth=26) as p:
    p.add(land)
with k.part("road", "slate", parent="phone", smooth=26) as p:
    p.add(road)
# the map goes on in the glass: lines round the shores, as on a chart
with k.part("chart", "slate", parent="phone", smooth=30) as p:
    bm = bmesh.new()
    for loop in levels[0]:
        for off, w in ((0.0125, 0.0016), (0.0275, 0.0013), (0.0455, 0.0010)):
            a, b = even(inward(loop, -off), 0.014, 2), None
            t = np.roll(a, -1, 0) - np.roll(a, 1, 0)
            t = t / np.hypot(*t.T)[:, None]
            nn = np.stack([-t[:, 1], t[:, 0]], 1) * (w / 2)
            ok = inside(a[:, 0], a[:, 1], BEZEL + 0.006, ROUND - BEZEL) > 0
            # not on the other shore's lines
            for other in levels[0]:
                if other is not loop:
                    d = np.min(np.hypot(a[:, None, 0] - other[None, :, 0], a[:, None, 1] - other[None, :, 1]), 1)
                    ok &= d > off - 0.002
            q = ISLAND[0]
            ok &= np.hypot(np.maximum(np.abs(a[:, 1]) - 0.09, 0), a[:, 0] - q) > 0.052
            v0 = [bm.verts.new((x, 0.0009, z)) for x, z in a + nn]
            v1 = [bm.verts.new((x, 0.0009, z)) for x, z in a - nn]
            for j in range(len(a)):
                j1 = (j + 1) % len(a)
                if ok[j] and ok[j1]:
                    f = bm.faces.new((v0[j], v0[j1], v1[j1], v1[j]))
                    f.normal_update()
                    if f.normal.y < 0:
                        f.normal_flip()
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    p.add(bm)
with k.part("bridge", "porcelain", parent="phone", smooth=30) as p:
    x0, x1, z = BRIDGE
    y = max(top_of(x0 - 0.012, z), top_of(x1 + 0.012, z), STEP) - 0.002
    p.box((x1 - x0 + 0.035, 0.007, 0.040), ((x0 + x1) / 2, y, z), r=0.0015, seg=1)
    for s in (-1, 1):
        p.box((x1 - x0 + 0.030, 0.0045, 0.0035), ((x0 + x1) / 2, y + 0.022, z + s * 0.0185), r=0.001, seg=1)
        for t in np.linspace(0.02, 0.98, 7):
            p.box((0.0035, 0.022, 0.0035), (x0 + (x1 - x0) * t, y + 0.011, z + s * 0.0185), r=0, seg=0)
    for t in (0.33, 0.67):
        p.box((0.009, y, 0.026), (x0 + (x1 - x0) * t, y / 2, z), r=0.001, seg=1)


# ---------------------------------------------------------------------------
# houses
# ---------------------------------------------------------------------------
def gable(p, at, w, d, h, roof, turned, over=0.010, tone=1.0):
    """a small house: walls, and a roof that is a folded sheet; -> its frame"""
    y = top_of(*at)
    m = Matrix.Translation(V((at[0], y, at[1]))) @ Matrix.Rotation(math.radians(turned), 4, "Y")
    out = [(-w / 2, 0), (w / 2, 0), (w / 2, h), (0, h + roof - 0.002), (-w / 2, h)]
    bm = bmesh.new()
    a, b = ([bm.verts.new((x, yy, z)) for x, yy in out] for z in (-d / 2, d / 2))
    bm.faces.new(list(reversed(a)))
    bm.faces.new(b)
    for i in range(5):
        j = (i + 1) % 5
        bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    p.add(bm, base=m)
    for s in (-1, 1):
        # the two halves of the roof, with their thickness
        e = V((s * (w / 2 + over), h - over * roof / (w / 2), 0))
        r = V((0, h + roof, 0))
        c, dir_ = (e + r) / 2, (r - e)
        q = Matrix.Translation(c) @ Matrix.Rotation(math.atan2(dir_.y, dir_.x), 4, "Z")
        p.add(lib.round_box(dir_.length + 0.003, 0.0062, d + 2 * over, 0.0012, 1), base=m @ q)
    return m


def pane(p, m, x, y, z, w, h, face="z"):
    p.add(lib.round_box(w, h, 0.004, 0, 0) if face == "z" else lib.round_box(0.004, h, w, 0, 0), base=m @ Matrix.Translation(V((x, y, z))))


with k.part("houses", "porcelain", parent="phone", smooth=24) as p:
    home = gable(p, HOME, 0.128, 0.112, 0.062, 0.050, 24)
    p.add(lib.round_box(0.016, 0.044, 0.016, 0.001, 1), base=home @ Matrix.Translation(V((0.034, 0.104, -0.026))))
    # a roof over the door, on two posts
    p.add(lib.round_box(0.128, 0.005, 0.046, 0.001, 1), base=home @ Matrix.Translation(V((0, 0.054, 0.076))) @ Matrix.Rotation(math.radians(13), 4, "X"))
    for s in (-1, 1):
        p.add(lib.round_box(0.005, 0.050, 0.005, 0, 0), base=home @ Matrix.Translation(V((s * 0.056, 0.025, 0.093))))
    other = [gable(p, (-0.640, 0.020), 0.084, 0.076, 0.044, 0.036, -18), gable(p, (-0.605, 0.180), 0.074, 0.066, 0.040, 0.032, 62), gable(p, (0.700, -0.045), 0.080, 0.070, 0.042, 0.034, -30)]
with k.part("dark", "slate", parent="phone", smooth=24) as p:
    pane(p, home, -0.030, 0.023, 0.0566, 0.024, 0.046)
    for m, w, d in zip(other, (0.084, 0.074, 0.080), (0.076, 0.066, 0.070)):
        pane(p, m, -0.016, 0.017, d / 2 + 0.0006, 0.017, 0.034)
        pane(p, m, 0.018, 0.022, d / 2 + 0.0006, 0.016, 0.015)
with k.part("panes_home", "own", parent="phone", smooth=24) as p:
    pane(p, home, 0.028, 0.030, 0.0566, 0.030, 0.026)
    pane(p, home, 0.0646, 0.032, 0.008, 0.028, 0.024, "x")

# the clinic: low and long, with a porch and its name over it
y = top_of(*CLINIC)
C = Matrix.Translation(V((CLINIC[0], y, CLINIC[1]))) @ Matrix.Rotation(math.radians(-8), 4, "Y")
at = lambda x, yy, z: C @ Matrix.Translation(V((x, yy, z)))
with k.part("clinic", "porcelain", parent="phone", smooth=24) as p:
    p.add(lib.round_box(0.270, 0.078, 0.118, 0.002, 1), base=at(0, 0.039, -0.012))
    p.add(lib.round_box(0.286, 0.0085, 0.136, 0.0015, 1), base=at(0, 0.0815, -0.010))
    p.add(lib.round_box(0.104, 0.046, 0.090, 0.002, 1), base=at(0, 0.103, -0.022))
    p.add(lib.round_box(0.116, 0.0075, 0.102, 0.0015, 1), base=at(0, 0.1295, -0.022))
    p.add(lib.round_box(0.120, 0.006, 0.052, 0.0012, 1), base=at(0, 0.060, 0.070))
    p.add(lib.round_box(0.132, 0.007, 0.060, 0.0012, 1), base=at(0, 0.0035, 0.072))
    for s in (-1, 1):
        p.add(lib.round_box(0.0055, 0.056, 0.0055, 0, 0), base=at(s * 0.055, 0.030, 0.090))
with k.part("clinic_dark", "slate", parent="phone", smooth=24) as p:
    pane(p, C, 0, 0.026, 0.0475, 0.034, 0.052)
    p.text("CLINIC", 0.0300, 0.004, tuple((C @ V((0, 0.1045, 0.0245)))), rot=(0, -8, 0), bevel=0.0004, spacing=1.12, res=3)
with k.part("panes_clinic", "own", parent="phone", smooth=24) as p:
    for x in (-0.108, -0.068, 0.068, 0.108):
        pane(p, C, x, 0.041, 0.0475, 0.026, 0.032)
    for z in (-0.040, 0.010):
        pane(p, C, 0.1355, 0.041, z, 0.026, 0.032, "x")
        pane(p, C, -0.1355, 0.041, z, 0.026, 0.032, "x")

# ---------------------------------------------------------------------------
# the line: posts across the land, and the way of the thread from one to the next
# ---------------------------------------------------------------------------
POSTS = [(-0.395, 0.040), (-0.250, 0.075), (-0.095, 0.040), (0.140, 0.020), (0.285, 0.055), (0.385, -0.030)]
TALL = 0.128
hooks = [home @ V((0.0, 0.118, 0.040))]
with k.part("posts", "slate", parent="phone", smooth=40) as p:
    for i, (x, z) in enumerate(POSTS):
        y = top_of(x, z)
        a, b = POSTS[max(0, i - 1)], POSTS[min(len(POSTS) - 1, i + 1)]
        yaw = -math.degrees(math.atan2(b[1] - a[1], b[0] - a[0])) + 90
        p.cyl(0.0034, TALL + 0.010, (x, y + (TALL + 0.010) / 2, z), bevel=0.0008, seg=10, bseg=1)
        p.box((0.042, 0.0042, 0.0042), (x, y + TALL - 0.012, z), r=0, seg=0, rot=(0, yaw, 0))
        hooks.append(V((x, y + TALL + 0.0105, z)))
    q = C @ V((-0.040, 0.133, -0.010))
    p.cyl(0.0030, 0.040, q + V((0, 0.020, 0)), bevel=0.0008, seg=10, bseg=1)
    hooks.append(q + V((0, 0.0415, 0)))
way = []
for a, b in zip(hooks, hooks[1:]):
    span = (b - a).length
    n = 14
    for j in range(n):
        t = j / n
        way.append(a.lerp(b, t) - V((0, 0.115 * span * 4 * t * (1 - t), 0)))
way.append(hooks[-1])
k.pivot("line", parent="phone", way=[round(c, 4) for q in way for c in q], hooks=[round(c, 4) for q in hooks for c in q])

# ---------------------------------------------------------------------------
# trees: small dark balls on pins, as on an architect's model
# ---------------------------------------------------------------------------
line2 = np.array([(q.x, q.z) for q in way])
trees = []
tries = 0
while len(trees) < 46 and tries < 6000:
    tries += 1
    x, z = rnd.uniform(-0.84, 0.84), rnd.uniform(-0.38, 0.38)
    h = float(ground(x, z))
    if h < 0.012:
        continue
    q = np.array([[x, z]])
    r = rnd.uniform(0.013, 0.024)
    if road_at(q)[0] < HALF + r * 0.7 or np.min(np.hypot(*(line2 - q).T)) < 0.045 + r:
        continue
    if np.hypot(x - HOME[0], z - HOME[1]) < 0.115 or abs(x - CLINIC[0]) < 0.17 and abs(z - CLINIC[1]) < 0.125:
        continue
    if any(np.hypot(x - a, z - b) < d for a, b, d in ((-0.640, 0.020, 0.075), (-0.605, 0.180, 0.065), (0.700, -0.045, 0.072))):
        continue
    near = [t for t in trees if math.hypot(t[0] - x, t[1] - z) < (t[2] + r) * 1.05]
    group = sum(1 for t in trees if math.hypot(t[0] - x, t[1] - z) < 0.09)
    if near or (trees and rnd.random() > 0.25 + 0.3 * group):
        continue
    trees.append((x, z, r))
with k.part("trees", "slate", parent="phone", smooth=60) as p:
    for x, z, r in trees:
        y = top_of(x, z)
        long = r * 1.15
        p.cyl(0.0022, long + r * 0.5, (x, y + (long + r * 0.5) / 2, z), bevel=0, seg=6)
        p.ball(r, (x, y + long + r * 0.82, z), seg=14)
print("TREES", len(trees))

# ---------------------------------------------------------------------------
# the two messages
# ---------------------------------------------------------------------------
TIP = home @ V((0.004, 0.150, 0.020))


def message(p, w, h, d, lift, tail):
    """a speech bubble standing on the tip of its tail (which is where it is grown from)"""
    r = h * 0.42
    out = rrect(w, h, r, 7, at=(tail * w * 0.30, lift + h / 2))
    p.plate(out, d, (0, 0, 0), bevel=d * 0.32, bseg=3)
    t = fillet([(-0.013, lift + 0.012), (0.0, 0.0), (0.016, lift + 0.012)], [0, 0.002, 0], 2)
    p.plate(t, d * 0.8, (0, 0, 0), bevel=d * 0.2, bseg=1)


with k.part("bubble", "ink_green", parent="phone", pivot=tuple(TIP), smooth=40) as p:
    message(p, 0.170, 0.092, 0.030, 0.026, 1)
with k.part("bubble_lines", "own", parent="bubble", smooth=30) as p:
    for y, w, x in ((0.086, 0.104, 0.049), (0.066, 0.074, 0.034)):
        p.plate(rrect(w, 0.0095, 0.0046, 4), 0.004, (x, y, 0.0152), bevel=0.0008, bseg=1)
TIP2 = home @ V((0.040, 0.126, 0.030))
with k.part("reply", "porcelain", parent="phone", pivot=tuple(TIP2), smooth=40) as p:
    message(p, 0.120, 0.070, 0.026, 0.022, 1)
with k.part("reply_lines", "slate", parent="reply", smooth=30) as p:
    p.plate(rrect(0.070, 0.0085, 0.0042, 4), 0.004, (0.034, 0.057, 0.0132), bevel=0.0008, bseg=1)

# ---------------------------------------------------------------------------
# the phone
# ---------------------------------------------------------------------------
with k.part("frame", "silver", parent="phone", smooth=34) as p:
    p.plate(rrect(LEN, WID, ROUND, 12), THICK - 0.004, (0, -THICK / 2 - 0.001, 0), axis="y", bevel=0.0125, bseg=4)
with k.part("face", "slate", parent="phone", smooth=34) as p:
    p.plate(rrect(LEN - 0.017, WID - 0.017, ROUND - 0.0085, 12), 0.006, (0, -0.0042, 0), axis="y", bevel=0.0028, bseg=2)
with k.part("display", "own", parent="phone", size=[LEN - 2 * BEZEL, WID - 2 * BEZEL]) as p:
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    w, d = LEN - 2 * BEZEL, WID - 2 * BEZEL
    f = bm.faces.new([bm.verts.new((x, -0.0002, -z)) for x, z in rrect(w, d, ROUND - BEZEL, 12)])
    if f.normal.y < 0 or True:
        bm.normal_update()
        if f.normal.y < 0:
            f.normal_flip()
    for loop in f.loops:
        q = loop.vert.co
        loop[uv].uv = (q.x / w + 0.5, 1 - (0.5 - q.z / d))
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    p.add(bm)
with k.part("island", "slate", parent="phone", smooth=34) as p:
    p.plate(rrect(0.073, 0.250, 0.0365, 9), 0.003, (*ISLAND[:1], 0.0008, ISLAND[1]), axis="y", bevel=0.0008, bseg=1)
with k.part("lens", "silver", parent="phone", smooth=40) as p:
    p.ring(0.0165, 0.0016, (ISLAND[0], 0.0024, ISLAND[1] - 0.080), seg=28, rseg=6)
with k.part("buttons", "silver", parent="phone", smooth=34) as p:
    y = -THICK / 2
    for x, long in ((-0.545, 0.078), (-0.385, 0.128), (-0.225, 0.128)):
        p.plate(rrect(long, 0.034, 0.0165, 6), 0.014, (x, y, WID / 2 + 0.002), axis="z", bevel=0.0032, bseg=2)
    p.plate(rrect(0.215, 0.034, 0.0165, 6), 0.014, (-0.310, y, -WID / 2 - 0.002), axis="z", bevel=0.0032, bseg=2)
    p.plate(rrect(0.170, 0.034, 0.0165, 6), 0.004, (0.330, y, -WID / 2 - 0.0005), axis="z", bevel=0.001, bseg=1)
with k.part("inlay", "slate", parent="phone", smooth=34) as p:
    # where the frame is parted for its aerials, the socket and the sound
    y = -THICK / 2
    for x in (-0.700, 0.700):
        for s in (-1, 1):
            p.box((0.0065, THICK - 0.026, 0.0026), (x, y, s * WID / 2), r=0, seg=0)
    for s in (-1, 1):
        p.box((0.0026, THICK - 0.026, 0.0065), (s * LEN / 2, y, 0.245 * s), r=0, seg=0)
    p.plate(rrect(0.104, 0.036, 0.0178, 7), 0.0025, (LEN / 2, y, 0), axis="x", bevel=0.0004, bseg=1, rot=(90, 0, 0))
    for s in (-1, 1):
        for i in range(5):
            p.cyl(0.0085, 0.0025, (LEN / 2, y, s * (0.090 + 0.028 * i)), axis="x", bevel=0, seg=14)
with k.part("back", "porcelain", parent="phone", smooth=34) as p:
    p.plate(rrect(LEN - 0.017, WID - 0.017, ROUND - 0.0085, 12), 0.006, (0, -THICK + 0.0022, 0), axis="y", bevel=0.0028, bseg=2)
CAM = (-LEN / 2 + 0.262, -WID / 2 + 0.262)
with k.part("plateau", "porcelain", parent="phone", smooth=34) as p:
    p.plate(rrect(0.440, 0.440, 0.118, 9), 0.030, (CAM[0], -THICK - 0.010, CAM[1]), axis="y", bevel=0.007, bseg=3)
with k.part("cameras", "silver", parent="phone", smooth=34) as p:
    for x, z in ((-0.100, -0.100), (-0.100, 0.100), (0.100, 0)):
        p.lathe([(0.0665, 0.0), (0.0665, 0.034), (0.0635, 0.0385), (0.0590, 0.0385), (0.0575, 0.031)], (CAM[0] + x, -THICK - 0.022, CAM[1] + z), axis=(0, -1, 0), seg=48)
with k.part("optics", "slate", parent="phone", smooth=34) as p:
    for x, z in ((-0.100, -0.100), (-0.100, 0.100), (0.100, 0)):
        p.lathe([(0.0, 0.026), (0.022, 0.0265), (0.040, 0.029), (0.0585, 0.0315)], (CAM[0] + x, -THICK - 0.022, CAM[1] + z), axis=(0, -1, 0), seg=40)
    p.cyl(0.021, 0.004, (CAM[0] + 0.105, -THICK - 0.0265, CAM[1] - 0.145), bevel=0.001, seg=24, bseg=1)

# ---------------------------------------------------------------------------
# what it stands on: a round foot and a slim neck, behind it
# ---------------------------------------------------------------------------
_R = (Matrix.Rotation(math.radians(ROLL), 4, "Z") @ Matrix.Rotation(math.radians(YAW), 4, "Y") @ Matrix.Rotation(math.radians(TILT), 4, "X"))
hold = V((0, HIGH, 0)) + _R @ V((0.10, -THICK - 0.012, 0.02))
with k.part("stand", "silver", smooth=36) as p:
    foot = V((hold.x + 0.02, 0, hold.z - 0.10))
    p.lathe([(0.0, 0.0195), (0.228, 0.0195), (0.2355, 0.0165), (0.238, 0.0125), (0.238, 0.0)], tuple(foot), seg=96)
    p.cyl(0.027, 0.040, foot + V((0, 0.036, 0)), bevel=0.004, seg=36)
    p.tube([foot + V((0, 0.03, 0)), foot + V((0, 0.20, 0)), foot.lerp(hold, 0.62) + V((0, 0.17, 0)) * 0.5 + V((0, 0.10, 0)), hold], 0.0175, seg=18, samples=40)
with k.part("mount", "slate", parent="phone", smooth=36) as p:
    p.cyl(0.074, 0.018, (0.10, -THICK - 0.006, 0.02), bevel=0.004, seg=48)

if __name__ == "__main__":
    k.export(rays=30, dist=0.115, floor=True, strength=1.1, apart=[("bubble", "bubble_lines"), ("reply", "reply_lines")])
