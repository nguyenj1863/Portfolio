"""
Off the Clock, baking and lattes: a cake in the shape of a turtle that is not
pleased about it, on a white plate, and a small latte.

  blender --background --factory-startup --python assets-src/blender/stage/build_treats.py

The turtle sits upright like a cushion, its shell round it like a cape, and its
head hardly out of it. The shell is matcha sponge, quilted, with a line of cream
piped along every seam; the belly is vanilla sponge in four layers with cream
between them; the eyes, the nostrils and the mouth are chocolate. All soft parts
are fields of distances (sdf.py), so whatever is laid on them lies on them.

Everything is in the turtle's own frame: it faces +z and sits on y = 0. The
scene puts it on its plate, and turns it (src/lib/stage/scenes/shelf.turtle.ts).

  turtle
    shell, rim            matcha sponge
    piping                cream along the seams of the shell
    belly, layers         vanilla sponge, and the cream between its layers
    limbs, soles          two flippers, two feet, a tail; what is cut flat of the feet
    head                  pivot at the neck
      face                the head itself, with its brows
      eyes, nostrils, mouth
  plate                   and a few crumbs on it
  latte
    cup                   with its handle, on its saucer
    milk                  what is in it (uv: seen from above, its handle to the right)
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
    # flippers that hang down over the belly, broad at the end
    for a, b, turn in (((-0.330, 0.505, -0.030), (-0.402, 0.338, 0.240), (34, 0, -22)), ((0.330, 0.505, -0.030), (0.436, 0.356, 0.205), (28, 0, 34))):
        e = pill(p, a, b, 0.060, 0.062)
        e = join(e, egg(p, b, (0.070, 0.088, 0.056), turn), 0.08)
        d = np.minimum(d, e)
    d = np.minimum(d, egg(p, (0.05, 0.056, -0.590), (0.048, 0.042, 0.075)))
    return d - sdf.handmade(p, 0.004, 0.0022, 17)


with k.part("limbs", "vanilla", parent="turtle", smooth=180) as p:
    p.add(sdf.mesh(limbs, (-0.56, 0.0, -0.70), (0.56, 0.62, 0.60), 0.0215, floor=0.0))
    p.drop(lambda c, n: c.y < 0.0015 or (c.z < 0.20 and trunk(np.array([c[:]]))[0] < -0.02))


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
# the plate
# ---------------------------------------------------------------------------
R = 0.665
with k.part("plate", "china", smooth=50) as p:
    prof = [(0.0, 0.020), (0.480, 0.020), (0.498, 0.0215), (0.518, 0.0270), (0.560, 0.0380), (R - 0.024, 0.0530), (R - 0.009, 0.0555), (R - 0.002, 0.0540), (R, 0.0505), (R - 0.004, 0.0470), (0.570, 0.0280), (0.510, 0.0120), (0.470, 0.0060), (0.452, 0.0), (0.432, 0.0), (0.425, 0.006), (0.0, 0.006)]
    p.lathe(lib.densify(prof[:4], 0.12) + prof[4:], seg=84)
    p.drop(lambda c, n: n.y < -0.9 and math.hypot(c.x, c.z) < 0.42)

with k.part("crumbs", "matcha", smooth=180) as p:
    rnd = np.random.default_rng(4)
    for a, r, s in ((58, 0.500, 0.0130), (64, 0.535, 0.0080), (51, 0.560, 0.0060), (118, 0.500, 0.0085), (126, 0.525, 0.0060), (70, 0.495, 0.0065), (-52, 0.520, 0.0095), (-58, 0.560, 0.0060)):
        x, z = r * math.sin(math.radians(a)), r * math.cos(math.radians(a))
        y = float(np.interp(r, [q[0] for q in prof[:6]], [q[1] for q in prof[:6]]))
        bm = lib.uv_sphere(s, 9, 6)
        for v in bm.verts:
            v.co *= 1 + 0.35 * (rnd.random() - 0.5)
        p.add(bm, (x, y + s * 0.7, z))


# ---------------------------------------------------------------------------
# the latte: a wide cup on its saucer
# ---------------------------------------------------------------------------
k.pivot("latte")
CUP, TALL = 0.200, 0.196
BASE = 0.026
with k.part("cup", "china", parent="latte", smooth=50) as p:
    # the saucer, with the ring the cup stands in
    p.lathe([(0.0, 0.0185), (0.112, 0.0185), (0.120, 0.0205), (0.132, 0.0215), (0.150, 0.0235), (0.240, 0.0440), (0.288, 0.0560), (0.296, 0.0560), (0.299, 0.0530), (0.296, 0.0495), (0.200, 0.0240), (0.140, 0.0060), (0.134, 0.0), (0.122, 0.0), (0.118, 0.005), (0.0, 0.005)], seg=64)
    p.drop(lambda c, n: n.y < -0.9 and math.hypot(c.x, c.z) < 0.115)
    wall = 0.011
    out = [(0.092, 0.0), (0.098, 0.002), (0.101, 0.012), (0.122, 0.030), (0.150, 0.058), (0.174, 0.095), (0.190, 0.137), (0.198, 0.176), (CUP, TALL - 0.004)]
    rim = [(CUP - 0.0015, TALL - 0.0005), (CUP - 0.0055, TALL + 0.0010), (CUP - 0.0095, TALL - 0.0005)]
    inside = [(CUP - wall, TALL - 0.005), (0.198 - wall, 0.176), (0.189 - wall, 0.140)]
    p.lathe([(0.0, 0.004), (0.080, 0.004), (0.084, 0.0), *lib.densify(out, 0.03), *rim, *inside], (0, BASE - 0.004, 0), seg=64)
    p.drop(lambda c, n: n.y < -0.9 and c.y < BASE + 0.004)
    # its handle: a strap, thicker where it joins, with a rest for a thumb
    way = [(0.1885, BASE + 0.150, 0), (0.222, BASE + 0.166, 0), (0.272, BASE + 0.152, 0), (0.286, BASE + 0.108, 0), (0.256, BASE + 0.066, 0), (0.200, BASE + 0.049, 0), (0.144, BASE + 0.057, 0)]
    pts = lib.catmull([Vector(q) for q in way], 34)
    bm, _ = lib.sweep(pts, lib.rrect_profile(0.030, 0.0165, 0.0075, 3), up_fn=lambda i, q: (0, 0, 1), scales=[(1.0 + 0.55 * max(0, 1 - i / 5, 1 - (len(pts) - 1 - i) / 6) ** 2,) * 2 for i in range(len(pts))])
    p.add(bm)

LEVEL = BASE + 0.166
with k.part("milk", "own", parent="latte", smooth=180, level=LEVEL, r=0.185) as p:
    # it stands a little higher at the edge, where it clings to the cup
    bm = lib.lathe([(0.0, 0.0), *[(0.185 * i / 9, 0.0006 * (i / 9) ** 2 + (0.0035 if i == 9 else 0.0012 if i == 8 else 0)) for i in range(1, 10)]], 48)
    uv = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        for lp in f.loops:
            lp[uv].uv = (0.5 + lp.vert.co.x / 0.37, 0.5 + lp.vert.co.y / 0.37)
    bm.normal_update()
    if sum(f.normal.z for f in bm.faces) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    p.add(bm, (0, LEVEL, 0), None, 1.0, Matrix.Rotation(-math.pi / 2, 4, "X"))

if __name__ == "__main__":
    k.export(rays=40, dist=0.13, strength=1.1, apart=[["plate", "crumbs"], ["cup", "milk"]], skip=("crumbs", "milk"))
