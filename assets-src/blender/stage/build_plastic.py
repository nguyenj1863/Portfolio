"""
Roblox: Plastic Island, after the second world of the game.

  blender --background --factory-startup --python assets-src/blender/stage/build_plastic.py

A piece of sea lifted out of the sea. The pink ground lies in steps under it
and rises in steps out of it, as it did in the game; in the middle a stem of
the same rock carries two green lobes, high above the water, and on them
stands a white house: three storeys that lean out to the right, the left and
the right again, on one round tower. Round it are the dock with its bandstand,
the crates, the lamp post and the palms of the game, a small lighthouse, and a
ship with dark sails.

Heights are measured from the water. `sea` is what floats; `ship` turns about
the place where it swims, `crown_*` about the top of its trunk.
"""

import math
import os
import random
import sys

import bmesh
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit, fillet, rrect  # noqa: E402
from sdf import ball, both, cone, egg, join, mesh, noise, pill  # noqa: E402

R = random.Random(8)

# --- where things are (roblox.plastic.ts) -------------------------------------
W = 0.55  # the water
SEA = (0.0, W, 0.0)
SHORE = ((0.0, 0.0), (0.43, 0.262))  # the lowest step: its middle and how far it goes (x, z)
LIGHT = (0.535, 0.15)  # the lighthouse on its rock
ROCK = 0.082


def wobble(a, seed=0.0):
    """How round nothing here is; the water's foam (roblox.plastic.ts) knows the one with seed 0."""
    return 1 + 0.05 * math.sin(2 * a + 0.6 + seed) + 0.035 * math.sin(3 * a + 2.0 + seed * 1.7) + 0.02 * math.sin(5 * a + seed * 2.9)


def blob(rx, rz, at=(0, 0), seed=0.0, n=72):
    """An outline for plate(axis='y'), whose own y is -z."""
    out = []
    for i in range(n):
        a = 2 * math.pi * i / n
        w = wobble(a, seed)
        out.append((at[0] + rx * w * math.cos(a), -(at[1] + rz * w * math.sin(a))))
    return out[::-1]


def oval(rx, rz, n=44, sq=2.3):
    out = []
    for i in range(n):
        a = 2 * math.pi * i / n
        c, s = math.cos(a), math.sin(a)
        out.append((rx * math.copysign(abs(c) ** (2 / sq), c), rz * math.copysign(abs(s) ** (2 / sq), s)))
    return out


STEPS = [  # the ground above the water: middle, size, its top
    ((0.0, 0.0), (0.43, 0.262), 0.03, 0.0),
    ((0.022, -0.016), (0.335, 0.2), 0.057, 0.9),
    ((0.03, -0.04), (0.236, 0.142), 0.084, 2.1),
]


def ground(x, z):
    """How high the ground is there."""
    h = 0.0
    for (cx, cz), (rx, rz), top, seed in STEPS:
        a = math.atan2((z - cz) / rz, (x - cx) / rx)
        if math.hypot((x - cx) / rx, (z - cz) / rz) < wobble(a, seed) - 0.02:
            h = top
    return h


k = Kit("plastic")
k.pivot("sea", at=SEA)

# ---------------------------------------------------------------------------
# the water, and the steps of rock it lies on
# ---------------------------------------------------------------------------
with k.part("water", "own", parent="sea", smooth=60) as p:
    N = 96
    prof = [(0.12, 0), (0.3, 0), (0.42, 0), (0.52, 0), (0.62, 0), (0.71, 0), (0.79, 0), (0.86, 0), (0.92, 0), (0.965, 0), (0.988, -0.002), (1.0, -0.011), (1.002, -0.026), (0.998, -0.05), (0.9, -0.05)]
    loops = []
    for f, y in prof:
        loops.append([(0.95 * f * wobble(a, 4.0) * math.cos(a), y, 0.545 * f * wobble(a, 4.0) * math.sin(a)) for a in [2 * math.pi * i / N for i in range(N)]][::-1])
    p.loft(loops[::-1])
with k.part("bed", "own", parent="sea", smooth=40) as p:
    y = -0.05
    for i, (dx, dz, h) in enumerate(((0.018, 0.016, 0.03), (0.075, 0.05, 0.036), (0.15, 0.093, 0.036), (0.25, 0.145, 0.04), (0.38, 0.215, 0.045), (0.55, 0.31, 0.06))):
        p.plate(blob(0.95 - dx, 0.545 - dz, (0.012 * i, -0.008 * i), 4.0 + 0.5 * i), h, (0, y - h / 2, 0), axis="y", bevel=0.007, bseg=2, tone=1.0 - 0.075 * i)
        y -= h - 0.002

# ---------------------------------------------------------------------------
# the ground, and what carries the house
# ---------------------------------------------------------------------------
with k.part("ground", "own", parent="sea", smooth=40) as p:
    for (cx, cz), (rx, rz), top, seed in STEPS:
        p.plate(blob(rx, rz, (cx, cz), seed), 0.034, (0, top - 0.017, 0), axis="y", bevel=0.0065, bseg=2)
LOBES = [((-0.205, 0.405, -0.075), (0.235, 0.105, 0.178), 0.462), ((0.215, 0.382, -0.075), (0.228, 0.1, 0.172), 0.437)]


def lumps(q, s=1.0):
    return s * (0.013 * noise(q * 17.0, 3) + 0.006 * noise(q * 41.0, 9))


def rock(q):
    stem = join(cone(q, (0.02, 0.05, -0.07), 0.185, 0.098, 0.15, 0.02), pill(q, (0.02, 0.12, -0.07), (0.008, 0.36, -0.075), 0.1, 0.13), 0.06)
    d = stem
    for c, r, _ in LOBES:
        d = join(d, egg(q, c, r), 0.085)
    # it hangs down in folds
    a = np.arctan2(q[:, 2] + 0.07, q[:, 0] - 0.01)
    folds = 0.0145 * np.sin(a * 9 + 1.2 * np.sin(a * 2)) * np.clip((0.44 - q[:, 1]) / 0.1, 0, 1)
    return d + folds + lumps(q)


def top_of(q):
    """Flat ground on each of the two lobes, one of them a little higher."""
    left = np.clip((0.03 - q[:, 0]) / 0.05 + 0.5, 0, 1)
    return LOBES[1][2] + (LOBES[0][2] - LOBES[1][2]) * left * left * (3 - 2 * left) + 0.006 * noise(q * 9.0, 5)


with k.part("rock", "own", parent="sea", smooth=180) as p:
    p.add(mesh(lambda q: both(rock(q), q[:, 1] - top_of(q) + 0.004, 0.01), (-0.5, 0.04, -0.32), (0.5, 0.5, 0.17), 0.0155, 0.15))
    # the lighthouse has a rock of its own
    f = lambda q: join(egg(q, (LIGHT[0], 0.0, LIGHT[1]), (ROCK, 0.05, ROCK * 0.9)), egg(q, (LIGHT[0] - 0.004, 0.035, LIGHT[1]), (0.052, 0.03, 0.05)), 0.02) + lumps(q, 0.55)
    p.add(mesh(f, (0.42, -0.02, 0.03), (0.65, 0.1, 0.27), 0.0115, 0.1))
with k.part("moss", "own", parent="sea", smooth=180) as p:
    # what grows on top runs over the edge here and there
    hem = lambda q: top_of(q) - 0.03 - 0.02 * noise(q * V3(15, 0, 15), 21) - 0.006 * noise(q * V3(40, 0, 40), 4)
    V3 = lambda *c: np.array(c, dtype=np.float64)
    p.add(mesh(lambda q: both(both(rock(q) - 0.0085, q[:, 1] - top_of(q) - 0.006, 0.014), hem(q) - q[:, 1], 0.008), (-0.5, 0.36, -0.32), (0.5, 0.52, 0.17), 0.0165, 0.12))

# ---------------------------------------------------------------------------
# the house
# ---------------------------------------------------------------------------
LEFT, RIGHT = LOBES[0][2], LOBES[1][2]
storeys = [  # middle (x, z), size, from, to
    ((0.072, -0.062), (0.122, 0.076), RIGHT - 0.004, RIGHT + 0.074),
    ((-0.128, -0.055), (0.12, 0.071), 0.588, 0.658),
    ((0.062, -0.07), (0.082, 0.058), 0.69, 0.75),
]
with k.part("house", "own", parent="sea", smooth=40) as p:
    p.plate(oval(0.05, 0.045, sq=2), 0.8 - 0.42, (-0.022, 0.61, -0.085), axis="y", bevel=0.004)
    p.plate(oval(0.059, 0.053, sq=2), 0.011, (-0.022, 0.8045, -0.085), axis="y", bevel=0.003)
    for (x, z), (rx, rz), a, b in storeys:
        p.plate(oval(rx, rz), b - a, (x, (a + b) / 2, z), axis="y", bevel=0.005)
        p.plate(oval(rx + 0.012, rz + 0.012), 0.0105, (x, b + 0.004, z), axis="y", bevel=0.0032)
        p.plate(oval(rx + 0.007, rz + 0.007), 0.008, (x, a + 0.004, z), axis="y", bevel=0.0025)
    # the terrace on the left stands on thin columns
    for x, z in ((-0.212, -0.02), (-0.212, -0.092), (-0.15, 0.002), (-0.09, 0.002)):
        p.cyl(0.0052, 0.588 - LEFT + 0.02, (x, (0.588 + LEFT) / 2, z), bevel=0.001, seg=14)
with k.part("bands", "own", parent="sea", smooth=40) as p:
    for (x, z), (rx, rz), a, b in storeys:
        p.plate(oval(rx + 0.0016, rz + 0.0016), 0.034, (x, (a + b) / 2 + 0.002, z), axis="y", bevel=0.0012, bseg=1)
    p.cyl(0.0185, 0.006, (-0.022, 0.768, -0.0405), axis="z", bevel=0.0015, seg=30)
    p.plate(fillet([(-0.013, 0), (0.013, 0), (0.013, 0.043), (-0.013, 0.043)], [0.001, 0.001, 0.0125, 0.0125], 6), 0.006, (-0.128 + 0.106, LEFT, -0.0405), bevel=0.001, bseg=1)
with k.part("mullions", "own", parent="sea", smooth=40) as p:
    for (x, z), (rx, rz), a, b in storeys:
        n = 15 if rx > 0.1 else 11
        pts = oval(rx + 0.002, rz + 0.002, 240)
        run = [0.0]
        for i in range(240):
            run.append(run[-1] + math.dist(pts[i], pts[(i + 1) % 240]))
        for j in range(n):
            i = next(i for i in range(241) if run[i] >= run[-1] * j / n)
            px, pz = pts[i % 240]
            if pz < -0.3 * rz:
                continue  # nobody sees the back of it
            p.box((0.0042, 0.035, 0.0042), (x + px, (a + b) / 2 + 0.002, z + pz), r=0.0008, seg=1)
    for s in ((0.034, 0.003), (0.003, 0.034)):
        p.box((s[0], s[1], 0.004), (-0.022, 0.768, -0.0365), r=0.0006, seg=1)
with k.part("rail", "own", parent="sea", smooth=60) as p:
    p.ring(0.046, 0.0015, (-0.022, 0.832, -0.085), seg=32, rseg=6, squash=1.0)
    for i in range(9):
        a = 2 * math.pi * i / 9
        p.cyl(0.0014, 0.024, (-0.022 + 0.046 * math.cos(a), 0.82, -0.085 + 0.046 * math.sin(a)), bevel=0, seg=6)

# ---------------------------------------------------------------------------
# palms: a bent trunk, and leaves cut from cloth
# ---------------------------------------------------------------------------
palms = [  # foot, where its head is, size
    ((0.335, RIGHT - 0.012, -0.1), (0.46, 0.755, -0.12), 1.0),
    ((0.285, RIGHT - 0.012, -0.03), (0.345, 0.69, 0.01), 0.86),
    ((-0.33, LEFT - 0.012, -0.12), (-0.41, 0.73, -0.14), 0.9),
    ((-0.335, 0.02, 0.0), (-0.475, 0.245, 0.02), 0.8),
    ((-0.31, 0.02, 0.062), (-0.375, 0.2, 0.125), 0.66),
]


def frond(bm, turn, long, wide, lift):
    """A leaf from the head outward: it rises, bends over and hangs; toothed along both edges."""
    n = 11
    rows = []
    c, s = math.cos(turn), math.sin(turn)
    x = y = 0.0
    a = lift
    for i in range(n + 1):
        t = i / n
        w = wide * math.sin(math.pi * min(1, 0.12 + 0.88 * t) ** 0.8) ** 0.75 * (1.0 if i % 2 else 0.66) if 0 < i < n else 0.0016
        fold = 0.32 * w
        rows.append(((x, y, 0.0), (x - 0.35 * w, y - fold, w), (x - 0.35 * w, y - fold, -w)))
        a -= (1.9 + 0.5 * t) / n
        x += long / n * math.cos(a)
        y += long / n * math.sin(a)
    for off, flip in ((0.0011, False), (-0.0011, True)):
        vs = [[bm.verts.new((q[0] * c - q[2] * s, q[1] + off, q[0] * s + q[2] * c)) for q in row] for row in rows]
        for i in range(n):
            for u, v in ((0, 1), (2, 0)):
                f = [vs[i][u], vs[i][v], vs[i + 1][v], vs[i + 1][u]]
                bm.faces.new(f if flip else f[::-1])


for i, (foot, head, s) in enumerate(palms):
    f, h = np.array(foot), np.array(head)
    k.pivot(f"palm_{i}", tuple(foot), parent="sea")
    d = h - f
    with k.part(f"trunk_{i}", "own", parent=f"palm_{i}", smooth=50) as p:
        path = [(0, 0, 0), (d[0] * 0.16, d[1] * 0.36, d[2] * 0.16), (d[0] * 0.5, d[1] * 0.72, d[2] * 0.5), tuple(d)]
        p.tube([tuple(float(c) for c in q) for q in path], 0.0125 * s, seg=10, samples=13, taper=lambda t: 1.2 - 0.55 * t)
        p.ball(0.0125 * s, tuple(float(c) for c in d), seg=12)
    with k.part(f"crown_{i}", "own", pivot=tuple(float(c) for c in d), parent=f"palm_{i}", smooth=180) as p:
        bm = bmesh.new()
        n = 8
        for j in range(n):
            frond(bm, 2 * math.pi * (j + R.uniform(-0.2, 0.2)) / n, (0.165 + R.uniform(-0.02, 0.02)) * s, 0.0245 * s, R.uniform(0.35, 0.75))
        p.add(bm)

shrubs = [((-0.315, 0.03), LEFT, 1.0), ((-0.265, 0.068), LEFT, 0.76), ((0.2, 0.042), RIGHT, 0.95), ((0.36, 0.0), RIGHT, 0.78), ((0.15, 0.062), RIGHT, 0.6), ((-0.4, -0.05), LEFT, 0.7)]
with k.part("stalks", "own", parent="sea", smooth=50) as p:
    for (x, z), y, s in shrubs:
        p.tube([(x, y - 0.012, z), (x + 0.003, y + 0.028 * s, z), (x, y + 0.055 * s, z)], 0.0055 * s, seg=8, samples=5)
with k.part("shrubs", "own", parent="sea", smooth=180) as p:
    for (x, z), y, s in shrubs:
        p.ball(0.031 * s, (x, y + 0.075 * s, z), seg=20, squash=(1, 0.9, 1))
        p.ball(0.017 * s, (x + 0.03 * s, y + 0.052 * s, z + 0.007 * s), seg=14)

# ---------------------------------------------------------------------------
# the dock and its bandstand, crates, the lamp post, stones
# ---------------------------------------------------------------------------
OUT = math.radians(165)  # which way the dock goes
ox, oz = math.cos(OUT), math.sin(OUT)
D0 = (-0.27, 0.118)
DECK = 0.052
dturn = -math.degrees(OUT)


def dock(s, t, y=DECK):
    return (D0[0] + s * ox - t * oz, y, D0[1] + s * oz + t * ox)


with k.part("dock", "own", parent="sea", smooth=30) as p:
    s = 0.0
    while s < 0.305:
        wide = 0.068 if s < 0.165 else 0.142
        p.box((0.0165, 0.0085, wide + R.uniform(-0.004, 0.004)), dock(s, 0, DECK + R.uniform(-0.0008, 0.0008)), r=0.0013, seg=1, rot=(0, dturn + R.uniform(-1, 1), 0), tone=R.uniform(0.8, 1.0))
        s += 0.0185
    for s, t in ((0.035, 0.028), (0.035, -0.028), (0.11, 0.028), (0.11, -0.028), (0.18, 0.062), (0.18, -0.062), (0.285, 0.062), (0.285, -0.062)):
        p.cyl(0.0062, 0.1, dock(s, t, 0.018), bevel=0.001, seg=10, tone=0.74)
B = dock(0.235, 0.0)
with k.part("stand", "own", parent="sea", smooth=30) as p:
    p.cyl(0.0535, 0.008, (B[0], DECK + 0.008, B[2]), bevel=0.001, seg=8, tone=0.9)
    for i in range(8):
        a = 2 * math.pi * (i + 0.5) / 8
        p.cyl(0.0034, 0.072, (B[0] + 0.045 * math.cos(a), DECK + 0.046, B[2] + 0.045 * math.sin(a)), bevel=0, seg=8)
    for i in range(7):
        a, b = 2 * math.pi * (i + 0.5) / 8 + 0.9, 2 * math.pi * (i + 1.5) / 8 + 0.9
        a, b = 2 * math.pi * (i + 2.5) / 8, 2 * math.pi * (i + 3.5) / 8
        m = ((math.cos(a) + math.cos(b)) / 2 * 0.045, (math.sin(a) + math.sin(b)) / 2 * 0.045)
        p.box((0.034, 0.0045, 0.0035), (B[0] + m[0], DECK + 0.032, B[2] + m[1]), r=0.0006, seg=1, rot=(0, 90 - math.degrees((a + b) / 2), 0))
with k.part("awning", "own", parent="sea", smooth=30) as p:
    p.cyl(0.0655, 0.0165, (B[0], DECK + 0.088, B[2]), bevel=0.003, seg=8)
    p.box((0.021, 0.012, 0.021), (B[0], DECK + 0.115, B[2]), r=0.002, seg=1, rot=(0, 22, 0))
with k.part("canopy", "own", parent="sea", smooth=30) as p:
    p.lathe([(0.0, 0.0165), (0.02, 0.0145), (0.052, 0.0045), (0.0545, 0.0), (0.0, 0.0)], (B[0], DECK + 0.095, B[2]), seg=8)

crates = [((0.262, 0.055), 0.066, 14), ((0.33, 0.098), 0.041, -22)]
with k.part("crates", "own", parent="sea", smooth=30) as p:
    for (x, z), s, r in crates:
        p.box((s * 0.95, s * 0.95, s * 0.95), (x, ground(x, z) + s / 2, z), r=0.001, seg=1, rot=(0, r, 0))
with k.part("braces", "own", parent="sea", smooth=30) as p:
    for (x, z), s, r in crates:
        y = ground(x, z) + s / 2
        a = math.radians(r)
        w = s * 0.13

        def on(v):
            return (x + v[0] * math.cos(a) + v[2] * math.sin(a), y + v[1], z - v[0] * math.sin(a) + v[2] * math.cos(a))

        h = s / 2 - w / 2 + 0.001
        for u in (-1, 1):
            for v in (-1, 1):
                p.box((w, s, w), on((u * h, 0, v * h)), r=0.001, seg=1, rot=(0, r, 0))
                p.box((s, w, w), on((0, u * h, v * h)), r=0.001, seg=1, rot=(0, r, 0))
                p.box((w, w, s), on((u * h, v * h, 0)), r=0.001, seg=1, rot=(0, r, 0))
        for u, turned in ((1, 0), (-1, 90)):
            q = on((0, 0, h - 0.0005)) if not turned else on((-h + 0.0005, 0, 0))
            p.box((s * 1.18, w * 0.9, w * 0.8), q, r=0.001, seg=1, rot=(0, r + turned, 45))
POST = (0.215, 0.148)
with k.part("post", "own", parent="sea", smooth=40) as p:
    y = ground(*POST)
    p.cyl(0.0085, 0.012, (POST[0], y + 0.006, POST[1]), bevel=0.002, seg=14)
    p.cyl(0.0032, 0.15, (POST[0], y + 0.075, POST[1]), bevel=0, seg=10)
    p.cyl(0.0095, 0.004, (POST[0], y + 0.151, POST[1]), bevel=0.0008, seg=12)
    p.lathe([(0.0, 0.017), (0.004, 0.0135), (0.0125, 0.004), (0.0125, 0.0), (0.0, 0.0)], (POST[0], y + 0.177, POST[1]), seg=12)
with k.part("lantern", "own", parent="sea", smooth=40) as p:
    p.cyl(0.0082, 0.024, (POST[0], ground(*POST) + 0.165, POST[1]), bevel=0.002, seg=14)
with k.part("stones", "own", parent="sea", smooth=24) as p:
    for x, z, s in ((-0.17, 0.205, 0.032), (-0.135, 0.222, 0.02), (0.36, -0.1, 0.04)):
        y = ground(x, z)
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=s)
        for v in bm.verts:
            v.co *= 1 + R.uniform(-0.09, 0.09)
            v.co.z *= 0.62
        for v in bm.verts:
            v.co = (v.co.x, v.co.z, -v.co.y)
        p.add(bm, (x, y + s * 0.3, z))

# ---------------------------------------------------------------------------
# the lighthouse
# ---------------------------------------------------------------------------
LX, LZ = LIGHT
FOOT = 0.05
with k.part("tower", "own", parent="sea", smooth=40) as p:
    p.lathe([(0.0, 0.26), (0.0235, 0.26), (0.0245, 0.255), (0.036, 0.016), (0.042, 0.012), (0.043, 0.0), (0.043, -0.012), (0.0, -0.012)], (LX, FOOT, LZ), seg=36)
with k.part("sash", "own", parent="sea", smooth=40) as p:
    # one red ring, a door and two windows
    p.lathe([(0.0, 0.176), (0.0288, 0.176), (0.0326, 0.111), (0.0, 0.111)], (LX, FOOT, LZ), seg=36)
with k.part("iron", "own", parent="sea", smooth=40) as p:
    p.cyl(0.0345, 0.0065, (LX, FOOT + 0.263, LZ), bevel=0.0015, seg=30)
    p.ring(0.0325, 0.0012, (LX, FOOT + 0.284, LZ), seg=28, rseg=6)
    for i in range(9):
        a = 2 * math.pi * i / 9
        p.cyl(0.0012, 0.02, (LX + 0.0325 * math.cos(a), FOOT + 0.275, LZ + 0.0325 * math.sin(a)), bevel=0, seg=6)
    p.lathe([(0.0, 0.048), (0.0045, 0.043), (0.0075, 0.031), (0.0225, 0.007), (0.0245, 0.0), (0.0, 0.0)], (LX, FOOT + 0.304, LZ), seg=28)
    p.ball(0.0048, (LX, FOOT + 0.354, LZ), seg=12)
    for y, w, h in ((0.012 + 0.016, 0.017, 0.034), (0.09, 0.0105, 0.015), (0.212, 0.0105, 0.015)):
        r = 0.036 - (0.036 - 0.0245) * (y - 0.016) / 0.24
        p.box((w, h, 0.005), (LX - r * 0.42, FOOT + y, LZ + r * 0.905), r=0.0012, seg=1, rot=(-2.5, -25, 0))
with k.part("lamp", "own", parent="sea", smooth=40) as p:
    p.cyl(0.0165, 0.036, (LX, FOOT + 0.285, LZ), bevel=0.004, seg=24)

# ---------------------------------------------------------------------------
# the ship, bow toward +x, swimming in the origin of its pivot
# ---------------------------------------------------------------------------
k.pivot("ship", (-0.77, 0.0, -0.12), parent="sea")
with k.part("hull", "own", parent="ship", smooth=40) as p:
    # its sides, station by station from the stern: x, half width, keel, rail
    st = [(-0.112, 0.021, -0.004, 0.058), (-0.104, 0.027, -0.02, 0.0565), (-0.07, 0.0315, -0.028, 0.044), (-0.02, 0.0335, -0.03, 0.036), (0.035, 0.0315, -0.03, 0.036), (0.075, 0.0225, -0.026, 0.0405), (0.1, 0.0105, -0.016, 0.046), (0.114, 0.0015, 0.004, 0.05)]
    loops = []
    for x, w, a, b in st:
        loop = []
        for t in np.linspace(0, 1, 7):
            loop.append((x - 0.006 * (1 - t), a + (b - a) * t, w * (0.18 + 0.82 * math.sin(t * math.pi / 2) ** 0.7) * (1.0 - 0.1 * t * t)))
        loops.append(loop + [(q[0], q[1], -q[2]) for q in loop[::-1]])
    p.loft(loops)
    p.tube([(0.102, 0.045, 0), (0.158, 0.072, 0)], 0.0028, seg=8, samples=2, tone=0.8)
with k.part("deck", "own", parent="ship", smooth=40) as p:
    p.plate([(-0.108, -0.018), (-0.07, -0.027), (-0.02, -0.029), (0.035, -0.027), (0.075, -0.018), (0.1, -0.006), (0.1, 0.006), (0.075, 0.018), (0.035, 0.027), (-0.02, 0.029), (-0.07, 0.027), (-0.108, 0.018)], 0.004, (0, 0.0385, 0), axis="y", bevel=0.0006, bseg=1)
    p.box((0.046, 0.022, 0.04), (-0.085, 0.056, 0), r=0.002, seg=1)
    for z in (-0.031, 0.031):
        p.strip([(-0.106, 0.05, z * 0.8), (-0.07, 0.0385, z), (-0.02, 0.0315, z * 1.06), (0.035, 0.0315, z), (0.075, 0.0355, z * 0.72), (0.108, 0.043, z * 0.2)], 0.005, 0.0024, samples=18, side=(0, 1, 0))
with k.part("masts", "own", parent="ship", smooth=40) as p:
    for x, top in ((0.058, 0.178), (0.002, 0.208), (-0.056, 0.166)):
        p.cyl(0.0032, top - 0.03, (x, (top + 0.03) / 2, 0), bevel=0, seg=9, r2=0.0018)
        for y, w in ((0.42, 0.074), (0.78, 0.054)):
            p.cyl(0.0016, w, (x + 0.0025, 0.04 + (top - 0.04) * (y + 0.17), 0), axis="z", bevel=0, seg=6)
with k.part("sails", "own", parent="ship", smooth=180) as p:
    from mathutils import Vector  # noqa: E402

    def sail(corners, belly, nx=6, ny=6):
        """Cloth between four corners, blown out to the front."""
        bm = bmesh.new()
        a, b, c, d = [Vector(q) for q in corners]
        for off, flip in ((0.0007, False), (-0.0007, True)):
            vs = []
            for i in range(nx + 1):
                u = i / nx
                col = []
                for j in range(ny + 1):
                    v = j / ny
                    q = a.lerp(b, u).lerp(d.lerp(c, u), v)
                    q.x += belly * math.sin(math.pi * u) * math.sin(math.pi * min(1, v * 0.8 + 0.1)) + off
                    col.append(bm.verts.new(q))
                vs.append(col)
            for i in range(nx):
                for j in range(ny):
                    f = [vs[i][j], vs[i + 1][j], vs[i + 1][j + 1], vs[i][j + 1]]
                    bm.faces.new(f if flip else f[::-1])
        p.add(bm)

    for x, top in ((0.058, 0.178), (0.002, 0.208), (-0.056, 0.166)):
        h = top - 0.04
        for lo, hi, w0, w1 in ((0.16, 0.57, 0.037, 0.034), (0.61, 0.93, 0.0285, 0.023)):
            y0, y1 = 0.04 + h * lo, 0.04 + h * hi
            sail([(x + 0.005, y0, -w0), (x + 0.005, y0, w0), (x + 0.005, y1, w1), (x + 0.005, y1, -w1)], 0.017)
    # two triangles at the bow
    for x0, y0, x1 in ((0.148, 0.069, 0.066), (0.122, 0.058, 0.064)):
        bm = bmesh.new()
        for z, flip in ((0.0008, False), (-0.0008, True)):
            f = [bm.verts.new(q) for q in ((x0, y0, z), (x1, 0.15 if x0 > 0.13 else 0.118, z), (x1 + 0.012, 0.064, z + 0.006))]
            bm.faces.new(f[::-1] if flip else f)
        p.add(bm)
with k.part("flag", "own", parent="ship", smooth=60) as p:
    p.sheet(0.03, 0.013, (-0.0135, 0.213, 0), nx=5, thick=0.0012, bend=lambda u, v, x, y: (x, y, 0.004 * math.sin(x * 210)))

k.export(rays=26, dist=0.13, floor=False, skip=("lamp", "lantern", "rail"),
         apart=(("water",), ("hull", "deck", "masts", "sails", "flag"), *[(f"crown_{i}",) for i in range(len(palms))]))
