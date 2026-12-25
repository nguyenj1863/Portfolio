"""
Contact: a receipt printer, and what is left of the homepage's dessert.

  blender --background --factory-startup --python assets-src/blender/stage/build_contact.py

The paper is made by the scene (src/lib/stage/scenes/contact.paper.ts) and
comes out of the slot behind the tear bar. The seal and the spoon are the
homepage's (build_dessert.py), and so is the glass (build_glass.py).

  printer            the pivot of the printer, turned a little to the left
    pr_body, pr_lid  the housing, and the cover over the paper
    pr_dark          its foot, the slot, and the seam between the two
    pr_bar           the tear bar
    pr_key, pr_led   the feed key and the light
  dish               the pivot of the ramekin, which is the homepage's, smaller
    bowl             glazed, fluted under a plain band, and open
    custard          what the spoon has left, with the sugar on its top
    shards           bits of that sugar
"""
import math
import os
import random
import sys

import bmesh

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402
from kit import Kit, fillet, rrect  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

k = Kit("contact")


def side(points):
    """(z, y) of a silhouette seen from the right, for a plate across the printer"""
    return [(-z, y) for z, y in points]


# ---------------------------------------------------------------------------
# the printer
# ---------------------------------------------------------------------------
# an outline's corner is either sharp or rounder than the bevel: anything between crosses itself
W = 0.84
SLOT = (0.142, 0.478)
k.pivot("printer", at=(0.5, 0, -0.14), rot=(0, -18, 0), slot=[0, SLOT[1], SLOT[0]], w=W)

with k.part("pr_body", "night", parent="printer", smooth=34, flat=True) as p:
    # a tray, and the shell on it
    pts = [(-0.385, 0.04), (0.372, 0.04), (0.38, 0.138), (-0.385, 0.138)]
    p.plate(side(fillet(pts, [0.02, 0.02, 0, 0], 6)), W, axis="x", bevel=0.012, bseg=4)
    pts = [(-0.385, 0.15), (0.381, 0.15), (0.392, 0.31), (0.206, 0.466), (0.166, 0.466), (0.166, 0.37), (-0.385, 0.37)]
    rad = [0, 0, 0.06, 0.014, 0, 0, 0]
    p.plate(side(fillet(pts, rad, 8)), W, axis="x", bevel=0.012, bseg=4)

with k.part("pr_lid", "night", parent="printer", smooth=34, flat=True) as p:
    pts = [(0.108, 0.378), (0.108, 0.478), (-0.02, 0.506), (-0.2, 0.498), (-0.388, 0.43), (-0.388, 0.378)]
    rad = [0, 0.014, 0.12, 0.12, 0.05, 0]
    p.plate(side(fillet(pts, rad, 8)), W, axis="x", bevel=0.012, bseg=4)

with k.part("pr_dark", "rubber", parent="printer") as p:
    p.box((W - 0.07, 0.05, 0.69), (0, 0.027, 0), r=0.01, seg=2)
    p.box((W - 0.03, 0.03, 0.73), (0, 0.144, -0.004), r=0, seg=1)
    p.box((W - 0.03, 0.02, 0.46), (0, 0.374, -0.14), r=0, seg=1)
    p.box((0.68, 0.03, 0.06), (0, 0.43, 0.137), r=0, seg=1)

with k.part("pr_bar", "steel", parent="printer", smooth=34) as p:
    n, w = 46, 0.68
    teeth = [(-w / 2, -0.03), (w / 2, -0.03)]
    for i in range(n):
        a = w / 2 - w * i / n
        teeth += [(a, 0.0), (a - w / n / 2, 0.0105)]
    teeth += [(-w / 2, 0.0)]
    p.plate(teeth, 0.006, (0, 0.476, 0.172), "z", bevel=0, bseg=1)

# on the slope behind the front edge
SLOPE = math.degrees(math.atan2(0.466 - 0.31, 0.392 - 0.2))
KZ, KY = 0.282, 0.4
with k.part("pr_key", "ink_green", pivot=(0.285, KY + 0.006, KZ + 0.004), parent="printer", smooth=40) as p:
    p.plate(rrect(0.108, 0.056, 0.026, 6), 0.018, axis="z", bevel=0.005, rot=(-90 + SLOPE, 0, 0), bseg=3)
with k.part("pr_led", "own", pivot=(0.185, KY + 0.005, KZ + 0.004), parent="printer", smooth=60) as p:
    p.ball(0.0115, seg=18, squash=(1, 0.7, 1))

with k.part("hit_printer", "stand", parent="printer") as p:
    p.box((W, 0.48, 0.76), (0, 0.24, 0), r=0, seg=1)

# ---------------------------------------------------------------------------
# the ramekin: the homepage's, at a little over half its size
# ---------------------------------------------------------------------------
Q = 0.54
R, H = 0.66 * Q, 0.6 * Q
FLOOR, WALL, LIP = H * 0.12, R * 0.838, R * 0.91
k.pivot("dish", at=(-0.47, 0, -0.05), r=R, h=H, floor=FLOOR, q=Q)

with k.part("bowl", "china", parent="dish", smooth=40) as p:
    foot = R * 0.845
    prof = [(0.0, 0.016 * Q), (foot * 0.86, 0.016 * Q), (foot * 0.9, 0.0), (foot * 0.955, 0.0), (foot, 0.022 * Q)]
    prof += lib.densify([(foot + 0.003 * Q, 0.034 * Q), (R * 0.952, H * 0.765)], 0.03 * Q)
    prof += [(R * 0.96, H * 0.785), (R * 0.985, H * 0.8), (R * 0.992, H * 0.82)]
    prof += lib.densify([(R * 0.993, H * 0.83), (R, H * 0.955)], 0.04 * Q)
    prof += [(R * 0.998, H * 0.982), (R * 0.985, H * 0.997), (R * 0.965, H), (R * 0.942, H * 0.994), (R * 0.922, H * 0.978), (R * 0.914, H * 0.95)]
    prof += lib.densify([(LIP, H * 0.9), (WALL, H * 0.26)], 0.05 * Q)
    prof += [(WALL - R * 0.012, H * 0.19), (WALL - R * 0.05, H * 0.14), (WALL - R * 0.12, FLOOR), (R * 0.4, FLOOR), (0.0, FLOOR)]
    bm = lib.lathe(prof, 144)
    for v in bm.verts:
        r, z = math.hypot(v.co.x, v.co.y), v.co.z
        if z < 0.03 * Q or z > H * 0.79 or r < foot * 0.98:
            continue
        a = math.atan2(v.co.y, v.co.x)
        rib = abs(math.cos(a * 24)) ** 0.7
        ends = min(1.0, (z - 0.03 * Q) / (0.05 * Q)) * min(1.0, (H * 0.79 - z) / (0.045 * Q))
        s = 1.0 - 0.021 * (1 - rib) * ends
        v.co.x *= s
        v.co.y *= s
    p.add(bm, base=Matrix.Rotation(-math.pi / 2, 4, "X"))

# what is left: a piece along the far wall that the spoon has gone round, and a thin smear on the bottom
TOP = H * 0.72


def ease(x, a, b):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def left(x, z):
    """how high the custard stands here"""
    r = math.hypot(x, z)
    # the hole that was eaten: a round one toward the visitor, and three bites at its edge
    d = math.hypot(x - 0.12 * R, z - 0.3 * R) / R
    for bx, bz, br in ((-0.5, -0.12, 0.27), (-0.12, -0.52, 0.25), (0.33, -0.6, 0.24)):
        d = min(d, 0.96 - max(0.0, br - math.hypot(x / R - bx, z / R - bz)) * 1.5) if math.hypot(x / R - bx, z / R - bz) < br else d
    h = (TOP - FLOOR) * ease(d, 0.8, 0.99)
    h = min(h, TOP - FLOOR)
    n = lib.vnoise((x * 34, 0.3, z * 34), 5)
    if h > 0.01:
        h += 0.004 * n * (1 - ease(h, (TOP - FLOOR) * 0.8, TOP - FLOOR))
    smear = 0.007 * ease(0.62 - math.hypot(x / R + 0.1, (z / R + 0.05) * 1.25) + 0.22 * n, 0.0, 0.16)
    return max(h, smear) if r < WALL * 0.995 else max(h, 0)


with k.part("custard", "own", pivot=(0, FLOOR, 0), parent="dish", smooth=70, top=TOP - FLOOR) as p:
    bm = bmesh.new()
    rings, seg = 40, 132
    grid = []
    for i in range(1, rings + 1):
        t = i / rings
        row = []
        for j in range(seg):
            a = 2 * math.pi * (j + 0.5 * (i % 2)) / seg
            r = WALL * 0.994 * t
            x, z = r * math.cos(a), r * math.sin(a)
            y = left(x, z)
            # the wall leans out: what stands high goes with it
            s = 1 + (LIP / WALL - 1) * max(0.0, (y + FLOOR - H * 0.26) / (H * 0.64)) * (t ** 6)
            row.append(bm.verts.new((x * s, y, z * s)))
        grid.append(row)
    for i in range(rings - 1):
        for j in range(seg):
            a, b = grid[i][j], grid[i][(j + 1) % seg]
            c, d = grid[i + 1][j], grid[i + 1][(j + 1) % seg]
            for f in ((a, b, c), (b, d, c)) if i % 2 else ((a, d, c), (a, b, d)):
                if max(v.co.y for v in f) > 0.0012:
                    bm.faces.new(f)
    for v in [v for v in bm.verts if not v.link_faces]:
        bm.verts.remove(v)
    bm.normal_update()
    if sum(f.normal.y for f in bm.faces) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    p.add(bm)

random.seed(5)
with k.part("shards", "bronze", pivot=(0, FLOOR, 0), parent="dish", smooth=30) as p:
    for x, z, r, turn, tilt in ((0.3, -0.12, 0.13, 20, 8), (-0.2, 0.14, 0.1, 130, -6), (0.12, 0.3, 0.085, 250, 5)):
        n = 5
        pts = []
        for i in range(n):
            a = 2 * math.pi * (i + 0.36 * random.random()) / n
            d = R * r * (0.72 + 0.5 * random.random())
            pts.append((d * math.cos(a) * 1.25, d * math.sin(a)))
        p.plate(pts, 0.009, (x * R, 0.0125, z * R), "y", bevel=0.0018, bseg=1, rot=(tilt, turn, tilt * 0.6))

k.export(dist=0.12, skip=("hit_printer",))
