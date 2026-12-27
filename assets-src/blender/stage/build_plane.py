"""
Off the Clock, games and 3D: a small black propeller plane that circles
Windmill Island (src/lib/stage/scenes/shelf.flight.ts), after a picture John
gave (not in the repository).

  blender --background --factory-startup --python assets-src/blender/stage/build_plane.py

What makes it that plane and no other: a long nose with a round, open engine
housing, five broad blades, wings that go down before they go up, a cockpit far
back that runs out into a ridge, a tall round fin, a thin mast behind the
cockpit and a green tank under the belly. The white skull on its sides, the
seams between its plates and their rivets are drawn by its material
(scenes/shelf.plane.ts).

It comes apart like the model kit it looks like, so there is an engine in its
housing, a seat under its glass, and pegs where the wings go in.

Everything here is in metres of the real thing, seen from its middle: nose
toward +z, up +y, so its left is +x. `SMALL` makes a model of it that suits the
island. Every part is made where it belongs: moved by nothing, all is whole.

  plane
    fuselage  with the engine, the seat, the mast
    cowl      the engine's housing
    wing_l, wing_r, tail_l, tail_r, fin
    frame, glass   the cockpit
    tank
    prop      pivot on the nose; it turns about z
      blades
      sweep   a disc: what one sees of blades that turn fast
"""

import math
import os
import sys

import bmesh
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit  # noqa: E402

SMALL = 0.035
k = Kit("plane")
k.pivot("plane", small=SMALL)


def V(x, y, z):
    return (x * SMALL, y * SMALL, z * SMALL)


def oval(z, w, up, down, y0, n=26, full=2.15):
    """a cross-section of the fuselage: so wide, so far up and down from y0, a little fuller than an ellipse"""
    out = []
    for i in range(n):
        a = 2 * math.pi * i / n
        c, s = math.cos(a), math.sin(a)
        q = 2 / full
        out.append(V(w * math.copysign(abs(c) ** q, c), y0 + (up if s > 0 else down) * math.copysign(abs(s) ** q, s), z))
    return out


def foil(at, chord, thick, n=9, stand=False):
    """a cross-section of a wing: `at` is its front edge (x, y, z), it lies along z (and across x, if it stands)"""
    u = 0.5 * (1 - np.cos(np.linspace(0, math.pi, n)))
    t = 5 * (0.2969 * np.sqrt(u) - 0.1260 * u - 0.3516 * u**2 + 0.2843 * u**3 - 0.1036 * u**4) * thick
    rim = [(a, b) for a, b in zip(u, t)] + [(a, -b * 0.8) for a, b in zip(u[-2:0:-1], t[-2:0:-1])]
    x, y, z = at
    return [V(x + b, y, z - a * chord) if stand else V(x, y + b, z - a * chord) for a, b in rim]


def spread(stations, more=2):
    """stations with others between them, on a smooth curve"""
    s = np.array(stations, float)
    t = np.arange(len(s))
    fine = np.linspace(0, len(s) - 1, (len(s) - 1) * more + 1)
    out = []
    for f in fine:
        i = min(len(s) - 2, int(f))
        u = f - i
        p0, p1, p2, p3 = s[max(0, i - 1)], s[i], s[i + 1], s[min(len(s) - 1, i + 2)]
        out.append(0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (3 * p1 - p0 - 3 * p2 + p3) * u**3))
    del t
    return out


with k.part("fuselage", "coal", parent="plane", smooth=48) as p:
    # behind the cockpit it has a ridge that falls to the tail
    p.loft([oval(*q) for q in spread([(2.06, 0.690, 0.690, 0.700, 0.0), (1.10, 0.690, 0.720, 0.760, 0.0), (0.20, 0.660, 0.760, 0.800, 0.0), (-0.70, 0.610, 0.830, 0.790, 0.0), (-1.55, 0.545, 1.010, 0.740, 0.0), (-2.30, 0.470, 0.900, 0.650, 0.02), (-3.10, 0.375, 0.700, 0.500, 0.06), (-3.95, 0.270, 0.500, 0.340, 0.11), (-4.80, 0.165, 0.310, 0.200, 0.17), (-5.35, 0.075, 0.140, 0.095, 0.22), (-5.52, 0.018, 0.035, 0.030, 0.235)])])
    # the engine: nine cylinders round a case, and the shaft the propeller is on
    p.cyl(0.300 * SMALL, 0.62 * SMALL, V(0, 0, 2.36), "z", bevel=0, seg=16, tone=("steel", 0.5))
    p.cyl(0.250 * SMALL, 0.42 * SMALL, V(0, 0, 2.86), "z", r2=0.130 * SMALL, bevel=0, seg=16, tone=("steel", 0.8))
    p.cyl(0.075 * SMALL, 0.60 * SMALL, V(0, 0, 3.32), "z", bevel=0, seg=10, tone=("steel", 1.0))
    for i in range(9):
        a = 2 * math.pi * i / 9 + math.pi / 2
        out = (math.cos(a), math.sin(a), 0)
        p.cyl(0.118 * SMALL, 0.36 * SMALL, V(0.440 * out[0], 0.440 * out[1], 2.52), axis=out, bevel=0, seg=9, tone=("steel", 0.95))
        p.cyl(0.085 * SMALL, 0.09 * SMALL, V(0.655 * out[0], 0.655 * out[1], 2.52), axis=out, bevel=0, seg=8, tone=("steel", 0.6))
    # where it breathes out, close to the wing
    for s in (-1, 1):
        for i in range(3):
            p.cyl(0.062 * SMALL, 0.26 * SMALL, V(s * 0.690, -0.360 - 0.135 * i, 1.62 - 0.05 * i), axis=(s * 0.45, -0.25, -0.86), bevel=0, seg=8, tone=("steel", 0.8))
    # what is under the glass: a dark hollow, and a seat
    p.ball(1.0 * SMALL, V(0, 0.770, -0.70), seg=18, squash=(0.350, 0.090, 0.820), tone=0.12)
    p.box((0.36 * SMALL, 0.40 * SMALL, 0.09 * SMALL), V(0, 0.940, -1.02), r=0.0008, seg=1, rot=(-12, 0, 0), tone=("steel", 0.55))
    p.box((0.30 * SMALL, 0.16 * SMALL, 0.05 * SMALL), V(0, 0.900, -0.20), r=0.0006, seg=1, rot=(-24, 0, 0), tone=("steel", 0.4))
    # a mast
    p.cyl(0.028 * SMALL, 0.82 * SMALL, V(0, 1.28, -2.12), "y", bevel=0, seg=6, r2=0.018 * SMALL)

with k.part("cowl", "coal", parent="plane", smooth=48) as p:
    # a round lip, open in front and behind, and dark inside
    p.lathe([(r * SMALL, z * SMALL) for r, z in ((0.690, 2.075), (0.690, 2.60), (0.660, 3.02), (0.560, 3.28), (0.530, 3.42), (0.560, 3.53), (0.610, 3.585), (0.665, 3.55), (0.712, 3.42), (0.742, 3.18), (0.757, 2.80), (0.757, 2.30), (0.750, 2.10), (0.722, 2.045), (0.690, 2.075))], axis="z", seg=36, tone=lambda c: 0.2 if math.hypot(c.x, c.y) < 0.695 * SMALL and c.z < 3.40 * SMALL else 1.0)

for s, side in ((1, "l"), (-1, "r")):
    # the wings: down as far as the bend, and up from there; two pegs hold each of them
    with k.part(f"wing_{side}", "coal", parent="plane", smooth=48) as p:
        rows = spread([(0.30, -0.400, 1.30, 2.85, 0.150), (0.80, -0.530, 1.30, 2.78, 0.150), (1.38, -0.810, 1.26, 2.66, 0.146), (1.95, -0.960, 1.20, 2.54, 0.140), (2.55, -0.905, 1.13, 2.42, 0.132), (3.60, -0.715, 0.98, 2.12, 0.122), (4.75, -0.505, 0.77, 1.72, 0.114), (5.60, -0.350, 0.54, 1.27, 0.106), (6.08, -0.262, 0.28, 0.80, 0.100), (6.27, -0.227, 0.02, 0.30, 0.095)])
        p.loft([foil((s * x, y, z), c, t * c) for x, y, z, c, t in rows])
        for z in (0.72, -0.42):
            p.cyl(0.085 * SMALL, 0.62 * SMALL, V(s * 0.06, -0.385, z), "x", bevel=0, seg=9, tone=("steel", 0.95))
    with k.part(f"tail_{side}", "coal", parent="plane", smooth=48) as p:
        rows = spread([(0.10, 0.360, -3.98, 1.42, 0.085), (1.10, 0.372, -4.12, 1.20, 0.080), (2.00, 0.384, -4.30, 0.90, 0.075), (2.36, 0.389, -4.48, 0.52, 0.070), (2.48, 0.390, -4.66, 0.18, 0.070)])
        p.loft([foil((s * x, y, z), c, t * c, 7) for x, y, z, c, t in rows])
with k.part("fin", "coal", parent="plane", smooth=48) as p:
    rows = spread([(0.20, -3.42, 2.05, 0.075), (0.70, -3.76, 1.72, 0.078), (1.25, -4.05, 1.40, 0.078), (1.70, -4.33, 1.06, 0.078), (1.93, -4.60, 0.68, 0.078), (2.02, -4.86, 0.26, 0.078)])
    p.loft([foil((0, y, z), c, t * c, 8, True) for y, z, c, t in rows])

with k.part("frame", "coal", parent="plane", smooth=48) as p:
    for z, r in ((-0.10, 0.040), (-0.62, 0.034), (-1.10, 0.034)):
        q = math.sqrt(max(0.0, 1 - ((z + 0.72) / 0.98) ** 2))
        p.tube([V(0.400 * q * math.cos(a), 0.760 + 0.505 * q * math.sin(a), z - (0.0 if z < -0.2 else 0.22 * math.sin(a))) for a in np.linspace(0, math.pi, 13)], r * SMALL, seg=5, smooth=False)
with k.part("glass", "bead", parent="plane", smooth=180) as p:
    p.ball(1.0 * SMALL, V(0, 0.760, -0.72), seg=26, squash=(0.385, 0.490, 0.965))
    p.drop(lambda c, n: c.y < 0.70 * SMALL)

with k.part("tank", "coal", parent="plane", smooth=48) as p:
    p.lathe([(r * SMALL, z * SMALL) for r, z in ((0.0, 1.62), (0.10, 1.585), (0.225, 1.45), (0.335, 1.20), (0.400, 0.85), (0.415, 0.45), (0.395, 0.0), (0.330, -0.45), (0.215, -0.85), (0.095, -1.10), (0.0, -1.18))], V(0, -1.215, 0), "z", seg=22, tone="green")
    p.box((0.10 * SMALL, 0.26 * SMALL, 0.90 * SMALL), V(0, -0.84, 0.35), r=0.001, seg=1)

k.pivot("prop", at=V(0, 0, 3.92), parent="plane")
with k.part("blades", "coal", parent="prop", smooth=60) as p:
    p.ball(0.205 * SMALL, V(0, 0, 0), seg=18, squash=(1, 1, 1.15), tone=("white", 0.86))
    p.cyl(0.110 * SMALL, 0.30 * SMALL, V(0, 0, 0.27), "z", bevel=0.0012, seg=16, tone=("white", 0.86))
    for i in range(5):
        a = 2 * math.pi * i / 5 + math.pi / 2
        rows = []
        for r, w, t, turn in ((0.12, 0.13, 0.075, 58), (0.34, 0.20, 0.060, 52), (0.62, 0.335, 0.046, 42), (0.95, 0.385, 0.036, 33), (1.25, 0.350, 0.028, 27), (1.44, 0.235, 0.020, 24), (1.52, 0.090, 0.014, 23)):
            loop = []
            for j in range(8):
                b = 2 * math.pi * j / 8
                u, v = w / 2 * math.cos(b), t / 2 * math.sin(b)
                g = math.radians(90 - turn)
                across, out = u * math.sin(g) - v * math.cos(g), u * math.cos(g) + v * math.sin(g)
                loop.append(V(r * math.cos(a) - across * math.sin(a), r * math.sin(a) + across * math.cos(a), out))
            rows.append(loop)
        p.loft(rows)
with k.part("sweep", "own", parent="prop", smooth=180, r=1.53 * SMALL) as p:
    bm = bmesh.new()
    n = 48
    mid = [bm.verts.new((0.16 * SMALL * math.cos(2 * math.pi * i / n), 0.16 * SMALL * math.sin(2 * math.pi * i / n), 0)) for i in range(n)]
    rim = [bm.verts.new((1.53 * SMALL * math.cos(2 * math.pi * i / n), 1.53 * SMALL * math.sin(2 * math.pi * i / n), 0)) for i in range(n)]
    for i in range(n):
        bm.faces.new((mid[i], rim[i], rim[(i + 1) % n], mid[(i + 1) % n]))
    p.add(bm)

# (each part is shaded by itself: what covers it at first may be taken off)
k.export(rays=24, dist=0.035, floor=False, skip=("sweep", "glass"), apart=tuple((n,) for n in ("fuselage", "cowl", "wing_l", "wing_r", "tail_l", "tail_r", "fin", "frame", "tank", "blades")))
