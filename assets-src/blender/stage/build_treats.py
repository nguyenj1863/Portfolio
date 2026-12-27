"""
Off the Clock, baking and lattes: a turtle that is not pleased about it sits on
a cake and fishes for marshmallows in a latte.

  blender --background --factory-startup --python assets-src/blender/stage/build_treats.py

The turtle sits upright like a cushion, its shell round it like a cape, and its
head hardly out of it. The shell is matcha sponge, quilted, with a line of cream
piped along every seam; the belly is vanilla sponge in four layers with cream
between them; the eyes, the nostrils and the mouth are chocolate. All soft parts
are fields of distances (sdf.py), so whatever is laid on them lies on them.

Its parts are in the turtle's own frame (it faces +z and sits on y = 0), and
everything stands where it does in the scene, in the turtle's measure: how large
that is, the scene decides (src/lib/stage/scenes/shelf.ts). What moves, and how,
is in src/lib/stage/scenes/shelf.fishing.ts.

  turtle
    shell, rim            matcha sponge
    piping                cream along the seams of the shell
    belly, layers         vanilla sponge, and the cream between its layers
    limbs                 its feet and its tail
    head                  pivot at the neck
      face                the head itself, with its brows
      eyes, nostrils, mouth
    reach                 pivot: both shoulders
      flippers            the two front ones, round the grip of the rod
      rod                 pivot: where it is held; it points along +z and is bent by the scene
  sponge, filling, cream  the cake: three layers, matcha and cream between them, cream on top
  plate                   and a few crumbs on it
  latte
    cup                   with its handle, on its saucer
    milk                  what is in it (uv: seen from above, its handle to the right)
  mallow_0 .. 3           each round its own middle
  hook                    a small loop, and what hangs on it is stuck on the bend below
"""
import math
import os
import sys

import bmesh
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402
import sdf  # noqa: E402
from kit import Kit  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
from sdf import V, both, chain, cut, egg, join, pill  # noqa: E402

k = Kit("treats")


# ---------------------------------------------------------------------------
# the shell: an outline by height, and how far it reaches back from there
# ---------------------------------------------------------------------------
# (round, a little narrower toward the ground, and leaning forward over its head)
TOP, WIDEST = 0.925, 0.33
_y = np.linspace(-0.06, TOP - 1e-4, 900)
_u = np.clip((_y - WIDEST) / (TOP - WIDEST), 0, 1)
_low = np.clip((WIDEST - _y) / WIDEST, 0, 1.3)
_W = 0.512 * (1 - _u**2.1) ** 0.55 - 0.074 * _low**1.9
_D = 0.560 * (1 - _u**2.0) ** 0.62 - 0.110 * _low**1.7
# how full it is at the sides (2: an ellipse)
FULL = 2.5
_Z = -0.040 + 0.124 * (_y - WIDEST) / (TOP - WIDEST) - 0.02 * _low


def outline(y):
    y = np.clip(y, _y[0], _y[-1])
    return np.interp(y, _y, _W), np.interp(y, _y, _D), np.interp(y, _y, _Z)


# its seams, as somebody sees them who stands behind it (x, y): a row of large plates down the middle, three on either side, small ones along the rim
RIB_Y = [0.735, 0.545, 0.340, 0.130]
OUT_Y = [0.645, 0.445, 0.235, 0.015]
IN, OUT = 0.092, 0.172


def edge(t, share):
    """a point near the rim: t from -1 (at the ground, to the left) over the top (0) to 1"""
    a = np.linspace(0, math.pi / 2, 400)
    ys = np.concatenate([np.linspace(-0.02, WIDEST, 60)[:-1], WIDEST + (TOP - WIDEST) * np.sin(a)])
    w = np.interp(ys, _y, _W)
    w[-1] = 0.0
    s = np.concatenate([[0], np.cumsum(np.hypot(np.diff(w), np.diff(ys)))])
    at = (1 - abs(t)) * s[-1]
    y, x = np.interp(at, s, ys), np.interp(at, s, w)
    return (math.copysign(x, t) * share, 0.34 + (y - 0.34) * share)


RING, RIM = 0.735, 0.945
SEAMS = []
for s in (-1, 1):
    zig = []
    for a, b in zip(RIB_Y, OUT_Y):
        zig += [(s * IN * (0.86 if a == RIB_Y[0] else 1), a), (s * OUT, b)]
    SEAMS.append(zig)
    for b, t in zip(OUT_Y[:3], (0.36, 0.575, 0.79)):
        SEAMS.append([(s * OUT, b), edge(s * t, RING)])
SEAMS += [[(-IN * (0.86 if y == RIB_Y[0] else 1), y), (IN * (0.86 if y == RIB_Y[0] else 1), y)] for y in RIB_Y]
SEAMS.append([edge(t, RING) for t in np.linspace(-1, 1, 41)])
SEAMS += [[edge(s * t, RING), edge(s * t, RIM)] for s in (-1, 1) for t in (0.12, 0.29, 0.46, 0.63, 0.80, 0.95)]
SEAMS += [[(s * IN * 0.86, RIB_Y[0]), edge(s * 0.12, RING)] for s in (-1, 1)]
# (the last one is where the quilt meets the rim)
SEAMS.append([edge(t, RIM) for t in np.linspace(-1, 1, 49)])
_A = np.array([a for line in SEAMS for a in line[:-1]])
_B = np.array([b for line in SEAMS for b in line[1:]])


def seam(p):
    """how far a point is from the nearest of them, seen from behind"""
    q = p[:, :2]
    best = np.full(len(q), 9.0)
    for a, b in zip(_A, _B):
        ab = b - a
        t = np.clip(((q - a) @ ab) / (ab @ ab), 0, 1)
        best = np.minimum(best, np.hypot(*(q - a - t[:, None] * ab).T))
    return best


def dome(p, quilted=True):
    w, d, z0 = outline(p[:, 1])
    x, z = p[:, 0], z0 - p[:, 2]
    x, z = np.abs(x) + 1e-6, np.maximum(z, 0) + 1e-6
    r = ((x / w) ** FULL + (z / d) ** FULL) ** (1 / FULL)
    g = r ** (1 - FULL) * np.hypot(x ** (FULL - 1) / w**FULL, z ** (FULL - 1) / d**FULL)
    e = np.where(r > 0.2, (r - 1) / np.maximum(g, 1e-6), -0.2)
    # (it narrows toward the top: what is measured level there is too much)
    e = e / np.sqrt(1 + np.interp(p[:, 1], _y, np.minimum(np.gradient(_W, _y) ** 2, 5)))
    if quilted:
        s = seam(p)
        e = e + 0.020 * np.exp(-((s / 0.026) ** 2)) - 0.010 * sdf.smooth(s, 0.02, 0.10)
        e = e - sdf.handmade(p, 0.0045, 0.0022, 5)
    return np.maximum(e, p[:, 1] - TOP)


def shell(p):
    # (its open side is hollow: it lies round the belly)
    return both(dome(p), 0.004 - (outline(p[:, 1])[2] - p[:, 2]), 0.012)


def on_dome(x, y, up=0.0):
    """a place on the quilt, seen from behind, and `up` over it"""
    lo, hi = np.full(1, -0.72), np.array([outline(np.array([y]))[2][0]])
    for _ in range(40):
        mid = (lo + hi) / 2
        out = dome(np.array([[x, y, mid[0]]])) > 0
        lo, hi = np.where(out, mid, lo), np.where(out, hi, mid)
    q = np.array([[x, y, lo[0]]])
    n = sdf.gradient(dome, q, 4e-3)[0]
    n /= np.linalg.norm(n)
    return tuple(q[0] + n * up)


LAYERS = (0.140, 0.292, 0.438)


def seat(p):
    """how high above the plate, along the layers: they sag a little in the middle"""
    return p[:, 1] - 0.10 * (p[:, 0] ** 2) + 0.03


def trunk(p):
    d = egg(p, (0, 0.262, 0.020), (0.424, 0.316, 0.332))
    return join(d, egg(p, (0, 0.475, 0.045), (0.312, 0.215, 0.236)), 0.10)


k.pivot("turtle")
with k.part("shell", "matcha", parent="turtle", smooth=180) as p:
    p.add(sdf.mesh(shell, (-0.60, 0.0, -0.70), (0.60, 0.98, 0.10), 0.0245, floor=0.0))
    # (what the belly hides of its open side is left out)
    p.drop(lambda c, n: c.y < 0.0015 or (n.z > 0.5 and trunk(np.array([c[:]]))[0] < -0.03))


# the rim: a roll all the way round it, from the plate over its head and down again
def roll(t, up=0.0):
    x, y = edge(t, 1.0)
    z = outline(np.array([y]))[2][0]
    return Vector((x * 1.01, y + 0.002 + up, z + 0.014))


def lumps(bm, seed, big=0.0055, small=0.0022):
    bm.normal_update()
    co = np.array([v.co[:] for v in bm.verts])
    h = sdf.handmade(co, big, small, seed)
    for v, x in zip(bm.verts, h):
        v.co += v.normal * float(x)


with k.part("rim", "matcha", parent="turtle", smooth=180) as p:
    way = [roll(t) for t in np.linspace(-1, 1, 72)]
    bm, _ = lib.sweep(way, lib.ellipse_profile(0.056, 0.052, 16), up_fn=lambda i, q: (0, 0, 1))
    lumps(bm, 9)
    for v in bm.verts:
        v.co.y = max(v.co.y, 0.0)
    p.add(bm)

with k.part("piping", "cream", parent="turtle", smooth=180) as p:
    for i, line in enumerate(SEAMS):
        pts = []
        for a, b in zip(line, line[1:]):
            n = max(1, round(math.hypot(b[0] - a[0], b[1] - a[1]) / 0.034))
            pts += [(a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n) for j in range(n)]
        pts.append(line[-1])
        pts = [q for q in pts if q[1] > 0.004]
        if len(pts) < 2:
            continue
        way = [Vector(on_dome(x, y, 0.0035)) for x, y in pts]
        r = 0.0105 if line is not SEAMS[-1] else 0.0150
        bm, _ = lib.sweep(way, lib.ellipse_profile(r, r, 7), up_fn=lambda i, q: (0.13, 0.31, 0.94))
        lumps(bm, 21 + i, 0.0016, 0.0018)
        p.add(bm)


# ---------------------------------------------------------------------------
# the belly: four layers
# ---------------------------------------------------------------------------
def belly(p):
    d = trunk(p)
    h = seat(p) - 0.03
    for y in LAYERS:
        d = d + 0.0150 * np.exp(-(((h - y) / 0.021) ** 2))
    d = d - 0.006 * np.abs(np.sin(math.pi * h / 0.147))
    return both(d - sdf.handmade(p, 0.004, 0.0024, 12), -0.16 - p[:, 2], 0.01)


def ridge(level, a):
    """where a line of cream comes out between two layers: at this height, and this far round (0: at the front)"""
    x, z = math.sin(a), math.cos(a)
    lo, hi = 0.0, 0.6
    for _ in range(36):
        r = (lo + hi) / 2
        q = np.array([[r * x, level + 0.10 * (r * x) ** 2, r * z]])
        lo, hi = (r, hi) if trunk(q)[0] < 0 else (lo, r)
    lo -= 0.0055
    return Vector((lo * x, level + 0.10 * (lo * x) ** 2, lo * z))


with k.part("belly", "vanilla", parent="turtle", smooth=180) as p:
    p.add(sdf.mesh(belly, (-0.47, 0.0, -0.18), (0.47, 0.72, 0.40), 0.0235, floor=0.0))
    p.drop(lambda c, n: c.y < 0.0015 or c.z < -0.09)
with k.part("layers", "cream", parent="turtle", smooth=180) as p:
    for i, y in enumerate(LAYERS):
        way = [ridge(y, a) for a in np.linspace(-1.9, 1.9, 58)]
        # (soft, a little fuller here than there, where it was pressed out)
        full = 1 + 0.20 * sdf.noise(np.array([q[:] for q in way]) * 13.0, 40 + i)
        bm, _ = lib.sweep(way, lib.ellipse_profile(0.0170, 0.0150, 9), up_fn=lambda i, q: (0, 1, 0), scales=[(float(f),) * 2 for f in full])
        lumps(bm, 51 + i, 0.0016, 0.0016)
        p.add(bm)


# ---------------------------------------------------------------------------
# its flippers, its feet, its tail
# ---------------------------------------------------------------------------
FEET = [(s, V(s * 0.215, 0.098, 0.170), V(s * 0.318, 0.110, 0.418)) for s in (-1, 1)]


def limbs(p):
    d = np.full(len(p), 9.0)
    for s, a, b in FEET:
        e = pill(p, tuple(a), tuple(b + (b - a) * 0.3), 0.094, 0.108)
        ahead = (b - a) / np.linalg.norm(b - a)
        # the sole: cut flat
        e = both(e, (p - b) @ ahead - 0.012, 0.030)
        d = np.minimum(d, e)
    d = np.minimum(d, egg(p, (0.05, 0.056, -0.590), (0.048, 0.042, 0.075)))
    return d - sdf.handmade(p, 0.004, 0.0022, 17)


with k.part("limbs", "vanilla", parent="turtle", smooth=180) as p:
    p.add(sdf.mesh(limbs, (-0.56, 0.0, -0.70), (0.56, 0.30, 0.60), 0.0215, floor=0.0))
    # (its feet leave the cake when it pulls)
    p.drop(lambda c, n: (c.y < 0.0015 and c.z < 0.14) or (c.z < 0.20 and trunk(np.array([c[:]]))[0] < -0.02))

# both shoulders lie on one axis: about it the flippers lift the rod
SHOULDERS = V(0.0, 0.505, -0.030)
# where they hold it, and how steep it rests there (degrees)
GRIP = V(0.0, 0.398, 0.412)
REST = 37


def leaf(p, way, broad, thick, up):
    """a flipper along points: this broad and this thick at each of them, and flat toward `up`"""
    way, up = np.array(way, float), np.array(up, float)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(way, axis=0), axis=1))])
    d = None
    for t in np.linspace(0, s[-1], 15):
        at = lambda a: np.array([np.interp(t, s, np.asarray(a, float)[:, j]) for j in range(3)])
        c, n = at(way), at(up)
        ahead = np.array([np.interp(t + 0.02, s, way[:, j]) - np.interp(t - 0.02, s, way[:, j]) for j in range(3)])
        ahead /= np.linalg.norm(ahead)
        n = n - ahead * (n @ ahead)
        n /= np.linalg.norm(n)
        side = np.cross(ahead, n)
        q = p - c
        e = egg(np.stack([q @ ahead, q @ side, q @ n], 1), (0, 0, 0), (0.052, float(np.interp(t, s, broad)), float(np.interp(t, s, thick))))
        d = e if d is None else join(d, e, 0.030)
    return d


def flippers(p):
    d = np.full(len(p), 9.0)
    for s in (-1, 1):
        # out from under the shell, round the belly, broadest where they close round the grip
        way = [(s * 0.246, 0.572, -0.030), (s * 0.340, 0.506, 0.082), (s * 0.318, 0.424, 0.226), (s * 0.188, 0.374, 0.356), (s * 0.056, 0.386, 0.412)]
        up = [(s, 0.45, -0.1), (s, 0.25, 0.35), (s * 0.8, 0.15, 0.7), (s * 0.55, 0.1, 1.0), (s * 0.95, 0.1, 0.55)]
        e = leaf(p, way, [0.052, 0.062, 0.074, 0.086, 0.084], [0.052, 0.054, 0.054, 0.052, 0.050], up)
        d = np.minimum(d, both(e, 0.0085 - s * p[:, 0], 0.012))
    return d - sdf.handmade(p, 0.0035, 0.0020, 17)


k.pivot("reach", at=tuple(SHOULDERS), parent="turtle")
with k.part("flippers", "vanilla", parent="reach", smooth=180) as p:
    bm = sdf.mesh(flippers, (-0.46, 0.25, -0.14), (0.46, 0.66, 0.50), 0.0190)
    bmesh.ops.translate(bm, verts=bm.verts[:], vec=Vector(-SHOULDERS))
    p.add(bm)
    p.drop(lambda c, n: trunk(np.array([c[:]]) + SHOULDERS)[0] < -0.03)

# the rod: a cork grip, a small reel under it, and a blank that thins out and hangs a little
LONG, HANGS = 0.92, 0.062


def blank(z):
    return Vector((0, -HANGS * max(0.0, z / LONG) ** 2.2, z))


with k.part("rod", "grip", parent="reach", pivot=tuple(GRIP - SHOULDERS), smooth=50, long=LONG) as p:
    n = 26
    way = [blank(0.05 + (LONG - 0.05) * i / n) for i in range(n + 1)]
    # (dark green as far as the first ring, graphite from there)
    p.tube(way, 0.0112, seg=9, smooth=False, taper=lambda u: 1 - 0.62 * u, tone=lambda c: ("green", 0.86) if c.z < 0.245 else 1.0)
    p.cyl(0.0190, 0.112, (0, 0, -0.002), "z", bevel=0.006, seg=20, tone=("white", 0.80))
    p.cyl(0.0165, 0.016, (0, 0, -0.062), "z", bevel=0.005, seg=18, tone="graphite")
    p.cyl(0.0160, 0.016, (0, 0, 0.061), "z", bevel=0.003, seg=18, tone="steel")
    p.cyl(0.0140, 0.010, (0, blank(0.25).y, 0.250), "z", bevel=0.002, seg=14, tone="steel")
    # the reel
    p.cyl(0.0065, 0.040, (0, -0.030, 0.088), "y", bevel=0, seg=8, tone="graphite")
    p.cyl(0.0390, 0.012, (-0.017, -0.066, 0.088), "x", bevel=0.003, seg=26, tone="graphite")
    p.cyl(0.0390, 0.012, (0.017, -0.066, 0.088), "x", bevel=0.003, seg=26, tone="graphite")
    p.cyl(0.0270, 0.026, (0, -0.066, 0.088), "x", bevel=0, seg=20, tone=("white", 0.86))
    p.cyl(0.0055, 0.022, (-0.032, -0.044, 0.088), "x", bevel=0.002, seg=8, tone="steel")
    # the rings the line runs through
    for z, r in ((0.34, 0.0130), (0.52, 0.0110), (0.70, 0.0092), (0.888, 0.0075)):
        q = blank(z)
        p.ring(r, 0.0024, (0, q.y - r - 0.004, z), "z", seg=14, rseg=5, tone="steel")


# ---------------------------------------------------------------------------
# the head
# ---------------------------------------------------------------------------
NECK = (0.0, 0.665, 0.115)
MID = V(0.0, 0.745, 0.205)
EYE = 0.0215


def skull(p):
    """without its small features"""
    q = p - MID
    d = egg(q, (0, 0.040, -0.030), (0.150, 0.142, 0.158))
    d = join(d, egg(q, (0, 0.012, -0.006), (0.186, 0.098, 0.146)), 0.060)
    # the muzzle, and the chin that sulks
    d = join(d, egg(q, (0, -0.062, 0.056), (0.122, 0.092, 0.118)), 0.060)
    d = join(d, egg(q, (0, -0.108, 0.084), (0.080, 0.050, 0.076)), 0.034)
    return d


def ahead(f, x, y, up=0.0):
    """a place on a face, seen from the front (from the head's middle)"""
    lo, hi = -0.02, 0.40
    for _ in range(44):
        mid = (lo + hi) / 2
        if f(np.array([MID + V(x, y, mid)]))[0] < 0:
            lo = mid
        else:
            hi = mid
    q = np.array([MID + V(x, y, lo)])
    n = sdf.gradient(f, q, 3e-3)[0]
    n /= np.linalg.norm(n)
    return q[0] + n * up, n


# (its eyes lie far apart and look at one from under their brows)
EYES = [ahead(skull, s * 0.112, 0.026, -0.003) for s in (-1, 1)]
BROWS = [[ahead(skull, s * x, y, h)[0] for x, y, h in ((0.066, 0.0440, 0.004), (0.111, 0.0610, 0.0125), (0.150, 0.0740, -0.002))] for s in (-1, 1)]
W = 0.082
MOUTH = [(t * W, -0.034 - 0.050 * abs(t) ** 2.3) for t in np.linspace(-1, 1, 25)]


def face(p):
    d = skull(p)
    q = p - MID
    for (at, n), brow in zip(EYES, BROWS):
        d = cut(d, egg(p, tuple(at + n * 0.012), (0.038, 0.032, 0.029)), 0.018)
        d = join(d, chain(p, [tuple(b) for b in brow], [0.0180, 0.0260, 0.0180]), 0.018)
    # a crease between the brows, and one along the mouth that ends in the cheeks
    d = d + 0.004 * np.exp(-((q[:, 0] / 0.013) ** 2) - ((q[:, 1] - 0.050) / 0.026) ** 2) * (q[:, 2] > 0)
    line = np.interp(np.abs(q[:, 0]), [x for x, _ in MOUTH[12:]], [y for _, y in MOUTH[12:]])
    off = (q[:, 1] - line) / 0.013
    d = d + 0.0085 * np.exp(-(off**2)) * sdf.smooth(W + 0.018 - np.abs(q[:, 0]), 0, 0.03) * (q[:, 2] > 0)
    # what the mouth pushes down at its ends
    for s in (-1, 1):
        d = join(d, egg(q, (s * 0.110, -0.068, 0.082), (0.030, 0.036, 0.034)), 0.030)
    return d - sdf.handmade(p, 0.0028, 0.0016, 23)


def neck(p):
    return join(face(p), egg(p, (0, 0.640, 0.080), (0.135, 0.110, 0.130)), 0.04)


k.pivot("head", at=NECK, parent="turtle", mid=[float(c) * 1.1 for c in (MID - V(*NECK))])
_n = V(*NECK)
# (everything of it a little larger than it was drawn: the face is what counts)
LARGE = 1.1


def bead(p, r, at, n, flat=0.8):
    """a drop of chocolate that lies on something"""
    bm = lib.uv_sphere(r * LARGE, *((20, 10) if r > 0.015 else (12, 7)))
    turn = Vector((0, 0, 1)).rotation_difference(Vector(n)).to_matrix().to_4x4()
    p.add(bm, tuple((np.array(at) - _n) * LARGE), None, 1.0, turn @ Matrix.Diagonal((1, 1, flat, 1)))


with k.part("face", "vanilla", parent="head", smooth=180) as p:
    bm = sdf.mesh(neck, (-0.26, 0.50, -0.06), (0.26, 0.96, 0.42), 0.0142)
    bmesh.ops.translate(bm, verts=bm.verts[:], vec=Vector(-_n))
    p.add(bm, base=Matrix.Scale(LARGE, 4))
    p.drop(lambda c, n: c.y < -0.112 or c.z < -0.15)
with k.part("eyes", "chocolate", parent="head", smooth=180) as p:
    for at, n in EYES:
        bead(p, EYE, at + n * 0.0035, n, 0.86)
with k.part("nostrils", "chocolate", parent="head", smooth=180) as p:
    for s in (-1, 1):
        at, n = ahead(face, s * 0.0255, 0.000)
        bead(p, 0.0088, at, n, 0.55)
with k.part("mouth", "chocolate", parent="head", smooth=180) as p:
    way = [Vector(ahead(face, x, y, 0.0012)[0] - _n) for x, y in MOUTH]
    # (thick where it was begun, thin where it was drawn off)
    bm, _ = lib.sweep(way, lib.ellipse_profile(0.0064, 0.0064, 8), up_fn=lambda i, q: (0, 0, 1), scales=[((0.52 + 0.48 * math.sin(math.pi * (0.08 + 0.84 * i / 24)) ** 0.6),) * 2 for i in range(25)])
    p.add(bm, base=Matrix.Scale(LARGE, 4))


# ---------------------------------------------------------------------------
# where everything stands
# ---------------------------------------------------------------------------
CAKE = V(-0.430, 0.0, -0.370)
CUP_AT = V(0.480, 0.0, 0.430)
_way = CUP_AT - CAKE
TURN = math.degrees(math.atan2(_way[0], _way[2]))
_way /= np.linalg.norm(_way)
# (it sits a little nearer to the latte than the cake's middle, and a little in the cream)
WELL, TOP_OF_CAKE = 0.020, 0.386
k.move("turtle", at=tuple(CAKE + _way * 0.055 + V(0, TOP_OF_CAKE - 0.012, 0)), rot=(0, TURN, 0))


# ---------------------------------------------------------------------------
# the plate
# ---------------------------------------------------------------------------
R = 0.660
with k.part("plate", "china", pivot=tuple(CAKE), smooth=50) as p:
    prof = [(0.0, WELL), (0.470, WELL), (0.560, WELL), (0.575, 0.0215), (0.592, 0.0262), (0.618, 0.0360), (R - 0.024, 0.0455), (R - 0.009, 0.0485), (R - 0.002, 0.0470), (R, 0.0435), (R - 0.004, 0.0400), (0.590, 0.0195), (0.545, 0.0085), (0.515, 0.0050), (0.497, 0.0), (0.476, 0.0), (0.468, 0.006), (0.0, 0.006)]
    p.lathe(prof, seg=88)
    p.drop(lambda c, n: (n.y < -0.9 and math.hypot(c.x, c.z) < 0.46) or (n.y > 0.9 and math.hypot(c.x, c.z) < 0.30))

with k.part("crumbs", "sponge", pivot=tuple(CAKE), smooth=180) as p:
    rnd = np.random.default_rng(4)
    for a, r, s in ((18, 0.572, 0.0120), (24, 0.590, 0.0075), (9, 0.585, 0.0060), (-31, 0.580, 0.0095), (-37, 0.600, 0.0060), (96, 0.578, 0.0085), (-74, 0.584, 0.0070)):
        x, z = r * math.sin(math.radians(a)), r * math.cos(math.radians(a))
        y = float(np.interp(r, [q[0] for q in prof[:7]], [q[1] for q in prof[:7]]))
        bm = lib.uv_sphere(s, 9, 6)
        for v in bm.verts:
            v.co *= 1 + 0.35 * (rnd.random() - 0.5)
        p.add(bm, (x, y + s * 0.7, z))


# ---------------------------------------------------------------------------
# the cake: three layers of sponge, with matcha and cream between them, and cream on top
# ---------------------------------------------------------------------------
WIDE = 0.540
SPONGE, MATCHA, WHIPPED = 0.088, 0.020, 0.022
SEG = 112


def band(p, prof, seed, out, small=0.0018, long=5.0):
    """something round, with an edge that comes out a little further here than there (`out`), as it was spread by hand"""
    p.lathe(prof, seg=SEG)
    bm = p.pieces[-1][0]
    bm.normal_update()
    co = np.array([v.co[:] for v in bm.verts])
    r = np.hypot(co[:, 0], co[:, 2])
    there = np.clip((r - WIDE + 0.03) / 0.03, 0, 1)
    ring = np.stack([co[:, 0] / np.maximum(r, 1e-6), co[:, 1] * 0.4, co[:, 2] / np.maximum(r, 1e-6)], 1)
    wave = sdf.noise(ring * long + seed, seed) * out + sdf.noise(co * 26.0 + seed, seed + 1) * small
    for v, w, x, z, q in zip(bm.verts, wave * there, co[:, 0], co[:, 2], r):
        if q > 1e-6:
            v.co.x += x / q * float(w)
            v.co.z += z / q * float(w)
    return bm


LEVELS = []
y = WELL
for i in range(3):
    LEVELS.append(y)
    y += SPONGE + (MATCHA + WHIPPED if i < 2 else 0)
UPPER = LEVELS[2] + SPONGE

with k.part("sponge", "sponge", pivot=tuple(CAKE), smooth=180, layers=[float(q) for q in (*LEVELS, SPONGE)]) as p:
    for i, y0 in enumerate(LEVELS):
        w = WIDE - (0.0, 0.004, 0.001)[i]
        y1 = y0 + SPONGE
        # (a knife cut them level: only their sides are baked)
        band(p, [(w - 0.045, y0 + 0.001), (w - 0.010, y0 + 0.001), (w - 0.002, y0 + 0.009), (w + 0.003, y0 + 0.026), (w + 0.004, (y0 + y1) / 2), (w + 0.003, y1 - 0.026), (w - 0.002, y1 - 0.009), (w - 0.010, y1 - 0.001), (w - 0.045, y1 - 0.001)], 31 + i, 0.0055, 0.0034)

with k.part("filling", "matcha", pivot=tuple(CAKE), smooth=180) as p:
    for i in (0, 1):
        y0, w = LEVELS[i] + SPONGE, WIDE - 0.009
        band(p, [(w - 0.05, y0), (w - 0.004, y0 + 0.001), (w + 0.003, y0 + 0.006), (w + 0.003, y0 + 0.014), (w - 0.004, y0 + MATCHA), (w - 0.05, y0 + MATCHA)], 41 + i, 0.0050)

with k.part("cream", "cream", pivot=tuple(CAKE), smooth=180) as p:
    for i in (0, 1):
        y0, w = LEVELS[i] + SPONGE + MATCHA, WIDE - 0.004
        band(p, [(w - 0.05, y0), (w - 0.006, y0), (w + 0.006, y0 + 0.005), (w + 0.009, y0 + 0.012), (w + 0.005, y0 + 0.019), (w - 0.006, y0 + WHIPPED), (w - 0.05, y0 + WHIPPED)], 51 + i, 0.0090)
    # what lies on top is soft: it has a round edge, and here and there it has begun to come down
    bm = bmesh.new()
    rows = []
    turnings = np.linspace(0, 2 * math.pi, SEG, endpoint=False)
    circle = np.stack([np.sin(turnings), np.zeros(SEG), np.cos(turnings)], 1)
    slow = sdf.noise(circle * 1.9 + 7.0, 61)
    fast = sdf.noise(circle * 5.2 + 3.0, 62)
    drape = 0.022 + 0.030 * np.clip(slow + 0.55 * fast, 0, 1.2) ** 1.4
    full = 0.012 + 0.004 * fast
    T = TOP_OF_CAKE
    # (radius, height) from the middle outward, then over the edge: `d` how far it comes down there, `f` how far it stands out
    side = [lambda d, f: (WIDE - 0.150, T), lambda d, f: (WIDE - 0.085, T + 0.001), lambda d, f: (WIDE - 0.042, T), lambda d, f: (WIDE - 0.016, T - 0.004), lambda d, f: (WIDE + f * 0.55, T - 0.012), lambda d, f: (WIDE + f, T - 0.026), lambda d, f: (WIDE + f, UPPER - d * 0.45), lambda d, f: (WIDE + f * 0.92, UPPER - d * 0.80), lambda d, f: (WIDE + f * 0.55, UPPER - d), lambda d, f: (WIDE - 0.004, UPPER - d * 0.98)]
    for r, h in ((0.0, T), (0.16, T), (0.29, T)):
        rows.append([bm.verts.new((r * c[0], h, r * c[2])) for c in circle] if r else [bm.verts.new((0, h, 0))])
    for g in side:
        rows.append([bm.verts.new((g(d, f)[0] * c[0], g(d, f)[1], g(d, f)[0] * c[2])) for c, d, f in zip(circle, drape, full)])
    for j in range(SEG):
        j2 = (j + 1) % SEG
        bm.faces.new((rows[0][0], rows[1][j], rows[1][j2]))
        for a, b in zip(rows[1:], rows[2:]):
            bm.faces.new((a[j], b[j], b[j2], a[j2]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.normal_update()
    if sum(f.normal.y for f in bm.faces) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    # (a palette knife went round on it once)
    co = np.array([v.co[:] for v in bm.verts])
    r = np.hypot(co[:, 0], co[:, 2])
    marks = 0.0034 * np.sin(r * 88.0 + np.arctan2(co[:, 0], co[:, 2]) * 1.0) * np.clip((WIDE - 0.02 - r) / 0.03, 0, 1) * (r > 0.3)
    for v, h, q in zip(bm.verts, marks, sdf.handmade(co, 0.0035, 0.0018, 63)):
        v.co += v.normal * float(q)
        v.co.y += float(h)
    p.add(bm)


# ---------------------------------------------------------------------------
# the latte: a wide cup on its saucer, as large as a pond
# ---------------------------------------------------------------------------
HANDLE = -26
k.pivot("latte", at=tuple(CUP_AT), rot=(0, HANDLE, 0))
CUP, TALL = 0.430, 0.318
BASE = 0.034
SAUCER = 0.535
with k.part("cup", "china", parent="latte", smooth=50) as p:
    # the saucer, with the ring the cup stands in
    p.lathe([(0.0, 0.0260), (0.196, 0.0260), (0.232, 0.0260), (0.242, 0.0290), (0.262, 0.0300), (0.300, 0.0330), (0.440, 0.0600), (SAUCER - 0.018, 0.0755), (SAUCER - 0.006, 0.0762), (SAUCER, 0.0725), (SAUCER - 0.005, 0.0675), (0.380, 0.0330), (0.290, 0.0090), (0.276, 0.0), (0.252, 0.0), (0.244, 0.007), (0.0, 0.007)], seg=80)
    p.drop(lambda c, n: (n.y < -0.9 and math.hypot(c.x, c.z) < 0.24) or (n.y > 0.9 and math.hypot(c.x, c.z) < 0.12))
    wall = 0.021
    out = [(0.200, 0.0), (0.212, 0.003), (0.218, 0.020), (0.264, 0.050), (0.324, 0.096), (0.374, 0.156), (0.408, 0.222), (0.425, 0.286), (CUP, TALL - 0.007)]
    rim = [(CUP - 0.0025, TALL - 0.0010), (CUP - 0.0105, TALL + 0.0018), (CUP - 0.0185, TALL - 0.0010)]
    inside = [(CUP - wall, TALL - 0.009), (0.425 - wall, 0.286), (0.415 - wall, 0.246)]
    p.lathe([(0.0, 0.006), (0.176, 0.006), (0.184, 0.0), *lib.densify(out, 0.05), *rim, *inside], (0, BASE - 0.006, 0), seg=80)
    p.drop(lambda c, n: n.y < -0.9 and c.y < BASE + 0.006)
    # its handle: a strap, thicker where it joins, with a rest for a thumb
    way = [(0.408, BASE + 0.236, 0), (0.468, BASE + 0.264, 0), (0.552, BASE + 0.246, 0), (0.582, BASE + 0.176, 0), (0.534, BASE + 0.108, 0), (0.432, BASE + 0.080, 0), (0.322, BASE + 0.092, 0)]
    pts = lib.catmull([Vector(q) for q in way], 38)
    bm, _ = lib.sweep(pts, lib.rrect_profile(0.056, 0.030, 0.0135, 3), up_fn=lambda i, q: (0, 0, 1), scales=[(1.0 + 0.50 * max(0, 1 - i / 5, 1 - (len(pts) - 1 - i) / 6) ** 2,) * 2 for i in range(len(pts))])
    p.add(bm)

LEVEL, POND = BASE + 0.272, 0.4015
with k.part("milk", "own", parent="latte", smooth=180, level=LEVEL, r=POND) as p:
    # it stands a little higher at the edge, where it clings to the cup
    bm = lib.lathe([(0.0, 0.0), *[(POND * i / 9, 0.0012 * (i / 9) ** 2 + (0.0065 if i == 9 else 0.0022 if i == 8 else 0)) for i in range(1, 10)]], 64)
    uv = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        for lp in f.loops:
            lp[uv].uv = (0.5 + lp.vert.co.x / (2 * POND), 0.5 + lp.vert.co.y / (2 * POND))
    bm.normal_update()
    if sum(f.normal.z for f in bm.faces) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    p.add(bm, (0, LEVEL, 0), None, 1.0, Matrix.Rotation(-math.pi / 2, 4, "X"))


# ---------------------------------------------------------------------------
# what it fishes for, and with
# ---------------------------------------------------------------------------
for i, (r, h, e, lean) in enumerate(((0.0600, 0.0780, 0.0230, 0.10), (0.0560, 0.0700, 0.0215, -0.08), (0.0585, 0.0660, 0.0225, 0.05), (0.0530, 0.0740, 0.0200, -0.12))):

    def puff(p, r=r, h=h, e=e, lean=lean, i=i):
        # cut a little askew, and no two of them quite round
        q = p.copy()
        q[:, 0] = q[:, 0] - lean * q[:, 1]
        q[:, 2] = q[:, 2] * (1 + 0.05 * (i % 2)) + 0.05 * q[:, 1]
        waist = 0.0022 * np.cos(q[:, 1] / h * 2 * math.pi)
        return sdf.drum(q, (0, 0, 0), r, h, e) + waist - sdf.handmade(p * 2.4, 0.0026, 0.0012, 71 + i)

    with k.part(f"mallow_{i}", "mallow", (CUP_AT[0] + 0.2 * math.cos(1.6 * i), LEVEL, CUP_AT[2] + 0.2 * math.sin(1.6 * i)), smooth=180, tall=h, wide=r) as p:
        p.add(sdf.mesh(puff, (-0.09, -0.06, -0.09), (0.09, 0.06, 0.09), 0.0150))

with k.part("hook", "slate", (CUP_AT[0], LEVEL + 0.3, CUP_AT[2]), smooth=180) as p:
    p.ring(0.0165, 0.0046, (0, 0, 0), "z", seg=20, rseg=7)
    bend = [(0, -0.018, 0), (0, -0.040, 0), (0, -0.062, 0), (0.007, -0.080, 0), (0.024, -0.086, 0), (0.038, -0.074, 0), (0.041, -0.056, 0)]
    p.tube(bend, 0.0044, seg=7, samples=22)

if __name__ == "__main__":
    # (the flippers move: the shade they lay on the belly is the scene's)
    loose = [f"mallow_{i}" for i in range(4)] + ["hook"]
    k.export(rays=40, dist=0.13, strength=1.1, apart=[["cup"], ["flippers"]], skip=("crumbs", "milk", "rod", *loose))
