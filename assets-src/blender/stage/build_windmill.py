"""
Roblox: Windmill Island, after the first world of the game (Gorillaz, 2017).

  blender --background --factory-startup --python assets-src/blender/stage/build_windmill.py

The island is made of blocks, as it was in the game: every square of the grid
that belongs to it has grass on top and a column of rock below. It is wide and
heavy where the mill stands and runs out into a long narrow end. `isle` turns
about the point it tips about when the blades push (scenes/roblox.wind.ts).

The clouds, the player and the portal belong to both islands (build_roblox.py).
"""

import math
import os
import random
import sys

import bmesh
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit, fillet, rrect  # noqa: E402
from sdf import egg, handmade, join, mesh  # noqa: E402

R = random.Random(17)

# --- where things are (roblox.windmill.ts) ------------------------------------
G = 0.86  # how high its grass is
TIPS = (0.2, G - 0.16, -0.05)  # the point it tips about
C = (0.32, -0.1)  # the middle of its wide end (x, z)
T = (-math.cos(math.radians(30)), math.sin(math.radians(30)))  # along its narrow end, away from the mill
N = (-T[1] * -1, -T[0])  # across it, toward the viewer
CELL = 0.056
EDGE = [(-0.43, 0.0), (-0.36, 0.2), (-0.2, 0.335), (0.0, 0.38), (0.2, 0.33), (0.38, 0.235), (0.56, 0.172), (0.75, 0.148), (0.95, 0.128), (1.12, 0.09), (1.22, 0.03)]
DOOR = math.radians(-46)
FACE = math.radians(-28)  # where the blades look


def bend(s):
    return 0.045 * math.sin(1.9 * s)


def half(s):
    for (a, p), (b, q) in zip(EDGE, EDGE[1:]):
        if a <= s <= b:
            return p + (q - p) * (s - a) / (b - a)
    return -1.0


def st(x, z):
    dx, dz = x - C[0], z - C[1]
    s = dx * T[0] + dz * T[1]
    return s, dx * N[0] + dz * N[1] - bend(s)


def xz(s, t):
    t += bend(s)
    return C[0] + s * T[0] + t * N[0], C[1] + s * T[1] + t * N[1]


def I(x, y, z):
    """From the stage to the island's own frame; y from the grass."""
    return (x - TIPS[0], y + G - TIPS[1], z - TIPS[2])


mask = set()
for i in range(-24, 25):
    for j in range(-24, 25):
        s, t = st(i * CELL, j * CELL)
        if abs(t) < half(s):
            mask.add((i, j))


def deep(x, z):
    """How far the rock goes down: to a point, off to one side, with a long slope toward the narrow end."""
    dx = (x - 0.34) / (0.4 if x > 0.34 else 0.76)
    dz = (z + 0.08) / 0.41
    d = min(1.0, math.hypot(dx, dz))
    return 0.05 + 0.62 * (1 - d) ** 1.32


k = Kit("windmill")
k.pivot("isle", at=TIPS)

# ---------------------------------------------------------------------------
# rock: a column for every square, some of them two or four in one
# ---------------------------------------------------------------------------
depth = {}
for (i, j) in mask:
    d = deep(i * CELL, j * CELL)
    depth[i, j] = max(0.042, round((d + R.uniform(-0.03, 0.036) * min(1, d * 4)) / 0.018) * 0.018)
taken, chunks = set(), []
for (i, j) in sorted(mask):
    if (i, j) in taken:
        continue
    w = h = 1
    pick = R.random()
    if pick < 0.42:
        w = 2 if pick < 0.27 else 1
        h = 2 if pick < 0.08 or pick >= 0.27 else 1
        own = [(i + a, j + b) for a in range(w) for b in range(h)]
        if any(c not in mask or c in taken for c in own) or max(depth[c] for c in own) > 2.2 * min(depth[c] for c in own):
            w = h = 1
    own = [(i + a, j + b) for a in range(w) for b in range(h)]
    d = sum(depth[c] for c in own) / len(own)
    for c in own:
        taken.add(c)
        depth[c] = d
    chunks.append((i, j, w, h, d))
with k.part("rock", "own", parent="isle", smooth=24) as p:
    for i, j, w, h, d in chunks:
        def covered(cells):
            return all(depth.get(c, 0) >= d - 0.004 for c in cells)

        shut = {(1, 0): covered([(i + w, j + b) for b in range(h)]), (-1, 0): covered([(i - 1, j + b) for b in range(h)]),
                (0, 1): covered([(i + a, j + h) for a in range(w)]), (0, -1): covered([(i + a, j - 1) for a in range(w)])}
        x, z = (i + (w - 1) / 2) * CELL, (j + (h - 1) / 2) * CELL
        sx, sz = w * CELL - 0.0015, h * CELL - 0.0015
        p.box((sx, d - 0.012, sz), I(x + R.uniform(-1, 1) * 0.0022, -(d + 0.012) / 2, z + R.uniform(-1, 1) * 0.0022), r=0.0062, seg=1,
              rot=(0, R.uniform(-1.6, 1.6), 0), tone=R.uniform(0.62, 1.0) * (1.0 - 0.28 * min(1, d / 0.6)))
        p.drop(lambda c, n: n.y > 0.9 or (abs(n.x) > 0.9 and shut[(1 if n.x > 0 else -1, 0)]) or (abs(n.z) > 0.9 and shut[(0, 1 if n.z > 0 else -1)]))

# ---------------------------------------------------------------------------
# grass: one cloth over all of it, its edge in steps
# ---------------------------------------------------------------------------
with k.part("grass", "own", parent="isle", smooth=180) as p:
    bm = bmesh.new()
    top = {}

    def corner(a, b):
        if (a, b) not in top:
            around = [(a + da, b + db) in mask for da, db in ((-1, -1), (0, -1), (-1, 0), (0, 0))]
            # it hangs over a little
            ox = (around[0] + around[2]) - (around[1] + around[3])
            oz = (around[0] + around[1]) - (around[2] + around[3])
            out = 0 if all(around) else 0.009
            hump = 0.0035 * math.sin(a * 1.7 + b * 0.6) * math.sin(b * 1.3 - a * 0.4)
            top[a, b] = bm.verts.new(I((a - 0.5) * CELL + out * np.sign(ox), hump, (b - 0.5) * CELL + out * np.sign(oz)))
        return top[a, b]

    for (i, j) in sorted(mask):
        bm.faces.new((corner(i, j), corner(i, j + 1), corner(i + 1, j + 1), corner(i + 1, j)))
    rim = [e for e in bm.edges if len(e.link_faces) == 1]
    low = bmesh.ops.extrude_edge_only(bm, edges=rim)
    for v in low["geom"]:
        if isinstance(v, bmesh.types.BMVert):
            v.co.y -= 0.027
    bmesh.ops.bevel(bm, geom=rim, offset=0.0085, segments=2, profile=0.6, affect="EDGES")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    p.add(bm)
with k.part("path", "own", parent="isle", smooth=40) as p:
    # flat stones from the door to the end of it
    for n in range(12):
        s = 0.225 + n * 0.077
        x, z = xz(s, 0.012 * math.sin(n * 2.4) + 0.07 * max(0, 1 - n / 3.2))
        p.box((0.056 + R.uniform(-0.008, 0.008), 0.012, 0.072 + R.uniform(-0.012, 0.012)), I(x, 0.0055, z), r=0.004, seg=1, rot=(0, 30 + R.uniform(-9, 9), 0), tone=R.uniform(0.86, 1.0))

# ---------------------------------------------------------------------------
# the mill: five rings of narrow boards, none quite as far out as the next
# ---------------------------------------------------------------------------
BAND = 0.113
wide = [0.163, 0.157, 0.152, 0.147, 0.143]


def ring_of_boards(r, n=32):
    pts = []
    for i in range(n):
        q = r * (1 + R.uniform(-0.024, 0.024))
        for t in (0.0, 1.0):
            a = 2 * math.pi * (i + t) / n
            pts.append((q * math.cos(a), q * math.sin(a)))
    return pts


for name, rows in (("red", (0, 2, 4)), ("white", (1, 3))):
    with k.part(name, "own", parent="isle", smooth=20) as p:
        for b in rows:
            p.plate(ring_of_boards(wide[b]), BAND - 0.001, I(C[0], BAND * (b + 0.5), C[1]), axis="y", bevel=0.0024, bseg=1)
HAT = BAND * 5
with k.part("hat", "own", parent="isle", smooth=24) as p:
    # a wide brim and a blunt point, out of fourteen sides
    p.lathe([(0.0, -0.012), (0.14, -0.012), (0.222, -0.018), (0.232, -0.013), (0.231, -0.004), (0.216, 0.004), (0.15, 0.034), (0.07, 0.092), (0.026, 0.118), (0.0, 0.122)], I(C[0], HAT + 0.006, C[1]), seg=14)
    p.ball(0.0165, I(C[0], HAT + 0.134, C[1]), seg=18)


def wall(a, y, r=0.0):
    """A place on the outside of the mill, and the turn of what is on it."""
    q = wide[min(4, int(y / BAND))] + r
    return I(C[0] + q * math.sin(a), y, C[1] + q * math.cos(a)), (0, math.degrees(a), 0)


with k.part("frames", "own", parent="isle", smooth=36) as p:
    at, rot = wall(DOOR, 0.062, 0.002)
    p.box((0.083, 0.124, 0.016), at, r=0.004, seg=1, rot=rot)
    for a, y in ((DOOR, BAND * 1.55), (DOOR, BAND * 3.5), (math.radians(34), BAND * 1.5), (math.radians(20), BAND * 3.5)):
        at, rot = wall(a, y, 0.001)
        p.box((0.05, 0.057, 0.014), at, r=0.003, seg=1, rot=rot)
with k.part("door", "own", parent="isle", smooth=36) as p:
    at, rot = wall(DOOR, 0.056, 0.0075)
    p.box((0.059, 0.1, 0.012), at, r=0.003, seg=1, rot=rot)
    q = wide[0] + 0.0175
    p.ball(0.0048, I(C[0] + q * math.sin(DOOR + 0.12), 0.056, C[1] + q * math.cos(DOOR + 0.12)), seg=10, tone=0.3)
with k.part("panes", "own", parent="isle", smooth=36) as p:
    for a, y in ((DOOR, BAND * 1.55), (DOOR, BAND * 3.5), (math.radians(34), BAND * 1.5), (math.radians(20), BAND * 3.5)):
        at, rot = wall(a, y, 0.006)
        p.box((0.032, 0.039, 0.008), at, r=0.002, seg=1, rot=rot)

# the blades: planks with rungs between them, on an axle under the hat
HUB = 0.485
fx, fz = math.sin(FACE), math.cos(FACE)
with k.part("axle", "own", parent="isle", smooth=40) as p:
    p.cyl(0.017, 0.13, I(C[0] + fx * 0.18, HUB, C[1] + fz * 0.18), axis=(fx, 0, fz), bevel=0.003, seg=20)
k.pivot("rotor", I(C[0] + fx * 0.238, HUB, C[1] + fz * 0.238), parent="isle", rot=(0, math.degrees(FACE), 0))
with k.part("blades", "own", parent="rotor", smooth=30) as p:
    from mathutils import Euler, Vector  # noqa: E402

    for q in range(4):
        a = 90 * q

        def put(size, x, y, z, tone):
            # along the arm, across it, and out; every blade is turned a little into the wind
            v = Euler((0, 0, math.radians(a))).to_matrix() @ (Euler((math.radians(13), 0, 0)).to_matrix() @ Vector((0, y, z)) + Vector((x, 0, 0)))
            m = (Euler((0, 0, math.radians(a))).to_matrix() @ Euler((math.radians(13), 0, 0)).to_matrix()).to_euler("XYZ")
            p.box(size, tuple(v), r=0.0016, seg=1, rot=tuple(math.degrees(c) for c in m), tone=tone)

        put((0.345, 0.0125, 0.012), 0.182, -0.019, 0.0, 0.9)
        put((0.335, 0.0125, 0.012), 0.177, 0.019, 0.0, 1.0)
        for n in range(8):
            put((0.011, 0.079 if n else 0.056, 0.0065), 0.1 + n * 0.033 + R.uniform(-0.002, 0.002), R.uniform(-0.002, 0.002), 0.0085, R.uniform(0.78, 1.0))
with k.part("hub", "own", parent="rotor", smooth=50) as p:
    p.cyl(0.0265, 0.034, (0, 0, 0.002), axis="z", bevel=0.005, seg=28)
    p.ball(0.0135, (0, 0, 0.021), seg=18)

# ---------------------------------------------------------------------------
# what grows there, and what people put there
# ---------------------------------------------------------------------------
big = [((0.6, -0.03), 1.0, 6), ((0.12, -0.36), 1.12, -5), ((0.5, -0.33), 0.84, 4)]
small = [((0.08, 0.18), 1.0), ((-0.13, 0.02), 1.15), ((-0.4, 0.42), 0.95), ((0.5, 0.17), 0.9)]
for i, ((x, z), s, tilt) in enumerate(big):
    # (a tree bends about its foot)
    k.pivot(f"tree_{i}", I(x, 0, z), parent="isle", rot=(0, R.uniform(-60, 60), tilt * 0.5))
    with k.part(f"trunk_{i}", "own", parent=f"tree_{i}", smooth=50) as p:
        p.tube([(0, -0.01, 0), (0.004 * s, 0.07 * s, 0.002), (-0.003 * s, 0.15 * s, 0)], 0.0175 * s, seg=12, samples=8, taper=lambda t: 1.15 - 0.4 * t)
    with k.part(f"crown_{i}", "own", parent=f"tree_{i}", smooth=180) as p:
        f = lambda q, s=s: join(egg(q, (0, 0.205 * s, 0), (0.088 * s, 0.092 * s, 0.086 * s)), egg(q, (0.012 * s, 0.318 * s, 0.004), (0.07 * s, 0.084 * s, 0.069 * s)), 0.012) + handmade(q, 0.004, 0.0012, 5 + i)
        p.add(mesh(f, (-0.13, 0.05, -0.13), (0.13, 0.48, 0.13), 0.0145))
for i, ((x, z), s) in enumerate(small):
    k.pivot(f"tree_{i + 3}", I(x, 0, z), parent="isle", rot=(0, R.uniform(0, 360), 0))
    with k.part(f"trunk_{i + 3}", "own", parent=f"tree_{i + 3}", smooth=50) as p:
        p.tube([(0, -0.006, 0), (0.001, 0.03 * s, 0), (0, 0.058 * s, 0)], 0.0072 * s, seg=9, samples=5)
        p.tube([(0, 0.026 * s, 0), (0.016 * s, 0.038 * s, 0.004), (0.026 * s, 0.05 * s, 0.006)], 0.0045 * s, seg=7, samples=5)
    with k.part(f"crown_{i + 3}", "own", parent=f"tree_{i + 3}", smooth=180) as p:
        p.ball(0.034 * s, (0, 0.082 * s, 0), seg=20, squash=(1, 0.95, 1))
        p.ball(0.0185 * s, (0.031 * s, 0.058 * s, 0.007 * s), seg=16)
        p.ball(0.015 * s, (-0.029 * s, 0.064 * s, 0.009 * s), seg=14)
with k.part("bushes", "own", parent="isle", smooth=180) as p:
    for x, z, s in ((0.19, 0.115, 1.0), (0.235, 0.135, 0.78), (0.55, 0.075, 0.9), (0.09, -0.19, 1.0), (0.41, 0.16, 0.7), (-0.52, 0.36, 0.6)):
        p.ball(0.027 * s, I(x, 0.012 * s, z), seg=18, squash=(1.15, 0.78, 1))
with k.part("fences", "own", parent="isle", smooth=30) as p:
    for s, t, n in ((0.36, 0.2, 3), (0.86, 0.1, 3), (0.74, -0.118, 2), (1.02, -0.082, 2)):
        for i in range(n):
            x, z = xz(s + (i - (n - 1) / 2) * 0.07, t)
            p.box((0.0115, 0.052, 0.0115), I(x, 0.02, z), r=0.0016, seg=1, rot=(R.uniform(-3, 3), 30, R.uniform(-3, 3)), tone=R.uniform(0.8, 1.0))
        x, z = xz(s, t)
        for y in (0.019, 0.035):
            p.box((0.07 * (n - 1) + 0.034, 0.0095, 0.0065), I(x + 0.004, y, z + 0.007), r=0.0014, seg=1, rot=(0, 30 + R.uniform(-1.5, 1.5), R.uniform(-2.2, 2.2)), tone=R.uniform(0.84, 1.0))

# ---------------------------------------------------------------------------
# the anchor on its line; both turn about where they are tied
# ---------------------------------------------------------------------------
k.pivot("line", I(0.655, -0.05, 0.035), parent="isle")
L = 0.36
with k.part("rope", "own", parent="line", smooth=60) as p:
    p.cyl(0.0034, L, (0, -L / 2, 0), bevel=0, seg=8)
    p.ball(0.0085, (0, -0.002, 0), seg=12)
k.pivot("hangs", (0, -L, 0), parent="line", rot=(0, 24, 0))
with k.part("anchor", "own", parent="hangs", smooth=46) as p:
    p.ring(0.0115, 0.0032, (0, -0.009, 0), axis="z", seg=20, rseg=8)
    p.cyl(0.0058, 0.118, (0, -0.076, 0), bevel=0.001, seg=14)
    p.cyl(0.0046, 0.075, (0, -0.034, 0), axis="x", bevel=0.001, seg=12)
    for s in (-1, 1):
        p.ball(0.0068, (s * 0.0385, -0.034, 0), seg=12)
    arc = [(0.055 * math.sin(a), -0.083 - 0.055 * math.cos(a), 0) for a in [math.radians(d) for d in range(-68, 69, 17)]]
    p.tube(arc, 0.0066, seg=10, samples=26, taper=lambda t: 0.8 + 0.35 * math.sin(math.pi * t))
    for s in (-1, 1):
        x, y = s * 0.055 * math.sin(math.radians(68)), -0.083 - 0.055 * math.cos(math.radians(68))
        p.plate([(-0.013, -0.006), (0.0, 0.024), (0.013, -0.006), (0, -0.001)], 0.009, (x, y + 0.004, 0), bevel=0.0014, rot=(0, 0, s * -24), bseg=1)

k.export(rays=26, dist=0.13, floor=False, skip=("rope", "blades", "hub"), apart=(("anchor",),))
