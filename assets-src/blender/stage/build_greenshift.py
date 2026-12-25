"""
GreenShift: a small downtown Toronto on the lake.

  blender --background --factory-startup --python assets-src/blender/stage/build_greenshift.py

Seven pieces of the city, each a block that can rise, with the buildings on
it: the CN Tower and the domed stadium, the bank towers, City Hall, Union
Station, and streets of houses. The railway round them and the building sites
belong to the runtime (scenes/greenshift.track.ts, scenes/greenshift.ts),
which also has the numbers marked "same there". Where trees can stand is
worked out here, from what is in the way, and goes along with the model.
"""

import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit, fillet  # noqa: E402

WATER, LAND, TOP = 0.085, 0.112, 0.128  # same there
LOOP = (0.97, 0.49, 3.0, (0.0, -0.295))  # the middle of the railway (same there)
STREET = 0.032
# building sites: block, middle, size (same there)
SITES = [("c", 0.77, -0.155, 0.084, 0.084), ("e", -0.297, -0.408, 0.08, 0.066), ("g", 0.7, -0.44, 0.088, 0.072)]

k = Kit("greenshift")


# -- shapes on the ground, given as (x, z) ------------------------------------
def ground(points):
    """for a plate along y"""
    return [(x, -z) for x, z in points]


def oval(a, b, n, at=(0.0, 0.0), count=120):
    out = []
    for i in range(count):
        t = 2 * math.pi * i / count
        r = (abs(math.cos(t) / a) ** n + abs(math.sin(t) / b) ** n) ** (-1 / n)
        out.append((at[0] + r * math.cos(t), at[1] + r * math.sin(t)))
    return out


def cut(poly, p, q, gap=0.0):
    """what lies to the left of the line from p to q, `gap` away from it"""
    dx, dz = q[0] - p[0], q[1] - p[1]
    m = math.hypot(dx, dz)
    nx, nz = -dz / m, dx / m
    side = [((x - p[0]) * nx + (z - p[1]) * nz) - gap for x, z in poly]
    out = []
    for i, a in enumerate(poly):
        j = (i + 1) % len(poly)
        if side[i] >= 0:
            out.append(a)
        if (side[i] > 0) != (side[j] > 0) and side[i] != side[j]:
            t = side[i] / (side[i] - side[j])
            out.append((a[0] + (poly[j][0] - a[0]) * t, a[1] + (poly[j][1] - a[1]) * t))
    return out


def inside(poly, x, z):
    hit = False
    for i, (x0, z0) in enumerate(poly):
        x1, z1 = poly[i - 1]
        if (z0 > z) != (z1 > z) and x < (x1 - x0) * (z - z0) / (z1 - z0) + x0:
            hit = not hit
    return hit


# ---------------------------------------------------------------------------
# the lake and the land
# ---------------------------------------------------------------------------
BASE = (1.11, 0.7, 2.5, (0.0, -0.2))
with k.part("lake", "lake", smooth=40) as p:
    p.plate(ground(oval(*BASE[:3], at=BASE[3])), WATER, at=(0, WATER / 2, 0), axis="y", bevel=0.012, bseg=4)

SHORE = [(-1.0, 0.185), (-0.86, 0.262), (-0.66, 0.262), (-0.65, 0.31), (-0.54, 0.31), (-0.53, 0.262), (-0.29, 0.262), (-0.28, 0.345), (-0.205, 0.345), (-0.195, 0.262),
         (0.13, 0.262), (0.14, 0.305), (0.27, 0.305), (0.28, 0.262), (0.5, 0.262), (0.51, 0.35), (0.57, 0.35), (0.58, 0.262), (0.82, 0.25), (1.03, 0.135)]
rim = oval(BASE[0] - 0.004, BASE[1] - 0.004, BASE[2], at=BASE[3], count=160)
# the whole outline but its front, and the shore instead
back = [q for q in rim if q[1] < (0.17 if q[0] < 0 else 0.12)]
back.sort(key=lambda q: math.atan2(q[0], -(q[1] + 0.2)))
LANDS = [*back, *reversed(SHORE)]
with k.part("land", "land", smooth=40, shore=[float(v) for q in SHORE for v in q]) as p:
    p.plate(ground(LANDS), LAND - WATER + 0.02, at=(0, (LAND + WATER - 0.02) / 2, 0), axis="y", bevel=0.004, bseg=2)

# ---------------------------------------------------------------------------
# the seven blocks
# ---------------------------------------------------------------------------
INNER = oval(LOOP[0] - 0.094, LOOP[1] - 0.094, LOOP[2], at=LOOP[3])
ROAD = ((-1.2, -0.352), (1.2, -0.318))  # Queen Street, more or less
g = STREET / 2


def front(poly):
    return cut(poly, *ROAD, g)


def rear(poly):
    return cut(poly, ROAD[1], ROAD[0], g)


def west(poly, a, b):
    return cut(poly, a, b, g)


def east(poly, a, b):
    return cut(poly, b, a, g)


S1 = ((-0.03, -0.6), (-0.018, 0.2))
S2 = ((0.55, -0.6), (0.535, 0.2))
S3 = ((-0.45, -1.0), (-0.475, -0.2))
S4 = ((0.012, -1.0), (0.002, -0.2))
S5 = ((0.488, -1.0), (0.5, -0.2))
BLOCKS = {
    "a": west(front(INNER), *S1),
    "b": east(west(front(INNER), *S2), *S1),
    "c": east(front(INNER), *S2),
    "d": west(rear(INNER), *S3),
    "e": east(west(rear(INNER), *S4), *S3),
    "f": east(west(rear(INNER), *S5), *S4),
    "g": east(rear(INNER), *S5),
}
DEEP = 0.25
for name, poly in BLOCKS.items():
    assert len(poly) > 3, name
    k.pivot(f"block_{name}")
    with k.part(f"tile_{name}", "tile", parent=f"block_{name}", smooth=40) as p:
        p.plate(ground(fillet(poly, 0.026, 4)), DEEP, at=(0, TOP - DEEP / 2, 0), axis="y", bevel=0.004, bseg=2)

# parks: a little of the ground, in green
LAWNS = {
    "a": [(-0.325, -0.295), (-0.06, -0.295), (-0.055, 0.05), (-0.325, 0.045)],
    "e": [(-0.41, -0.485), (-0.15, -0.47), (-0.155, -0.665), (-0.4, -0.655)],
    "g": [(0.625, -0.505), (0.8, -0.505), (0.745, -0.62), (0.625, -0.645)],
}
for name, poly in LAWNS.items():
    with k.part(f"lawn_{name}", "lawn", parent=f"block_{name}", smooth=40) as p:
        p.plate(ground(fillet(poly, 0.05, 6)), 0.007, at=(0, TOP + 0.0015, 0), axis="y", bevel=0.0015, bseg=1)


# ---------------------------------------------------------------------------
# buildings
# ---------------------------------------------------------------------------
def box(p, x, z, w, d, h, y=TOP, tone=1.0, r=0.0035, turn=0):
    p.box((w, h, d), (x, y + h / 2, z), r=r, seg=1 if r else 0, tone=tone, rot=(0, turn, 0) if turn else None)


def floors(p, x, z, w, d, y0, y1, n, tall=0.42, out=0.0011, tone="graphite", turn=0):
    """n rows of windows between two heights"""
    step = (y1 - y0) / n
    for i in range(n):
        p.box((w + 2 * out, step * tall, d + 2 * out), (x, y0 + step * (i + 0.5), z), r=0, seg=0, tone=tone, rot=(0, turn, 0) if turn else None)


def ribs(p, x, z, w, d, y0, y1, nx, nz, wide=0.4, out=0.0011, tone="graphite"):
    """windows that run from the bottom to the top"""
    for i in range(nx):
        s = w / nx
        for e in (-1, 1):
            p.box((s * wide, y1 - y0, 0.002), (x - w / 2 + s * (i + 0.5), (y0 + y1) / 2, z + e * (d / 2 + out - 0.001)), r=0, seg=0, tone=tone)
    for i in range(nz):
        s = d / nz
        for e in (-1, 1):
            p.box((0.002, y1 - y0, s * wide), (x + e * (w / 2 + out - 0.001), (y0 + y1) / 2, z - d / 2 + s * (i + 0.5)), r=0, seg=0, tone=tone)


def prism(p, outline, h, y=TOP, tone=1.0, bevel=0.0):
    p.plate(ground(outline), h, at=(0, y + h / 2, 0), axis="y", bevel=bevel, bseg=1, tone=tone)


# -- a: the tower and the stadium ----------------------------------------------
TOWER = (-0.19, -0.065)
DOME = (-0.525, -0.125)


def legs(r, w, c, y):
    """three legs round a core"""
    out = []
    for i in range(3):
        a = math.radians(-90 + 120 * i)
        ux, uz = math.cos(a), math.sin(a)
        b = a + math.radians(60)
        out += [(ux * r + uz * w, y, uz * r - ux * w), (ux * r - uz * w, y, uz * r + ux * w), (math.cos(b) * c, y, math.sin(b) * c)]
    return out


POD = 0.79
with k.part("cn", "city", pivot=(TOWER[0], TOP, TOWER[1]), parent="block_a", smooth=32) as p:
    rows = []
    for i in range(15):
        t = i / 14
        u = (1 - t) ** 2.3
        rows.append(legs(0.0335 + 0.058 * u, 0.0135 + 0.006 * u, 0.0195 + 0.012 * u, POD * t))
    p.loft(rows)
with k.part("cn_pod", "tower", pivot=(TOWER[0], TOP, TOWER[1]), parent="block_a", smooth=32) as p:
    p.lathe([(0.0, POD - 0.045), (0.03, POD - 0.042), (0.052, POD - 0.022), (0.064, POD - 0.008), (0.066, POD + 0.004), (0.06, POD + 0.013), (0.0, POD + 0.013)], seg=48)
    p.lathe([(0.0, POD + 0.028), (0.074, POD + 0.028), (0.077, POD + 0.033), (0.076, POD + 0.04), (0.058, POD + 0.046), (0.056, POD + 0.058), (0.044, POD + 0.064), (0.027, POD + 0.078), (0.0, POD + 0.08)], seg=48)
with k.part("cn_mast", "mast", pivot=(TOWER[0], TOP, TOWER[1]), parent="block_a", smooth=32) as p:
    p.lathe([(0.021, POD + 0.06), (0.0175, POD + 0.27), (0.0, POD + 0.27)], seg=24)
    p.lathe([(0.0, POD + 0.255), (0.024, POD + 0.258), (0.031, POD + 0.268), (0.031, POD + 0.284), (0.024, POD + 0.292), (0.0125, POD + 0.302), (0.0115, POD + 0.375), (0.0085, POD + 0.378), (0.0075, POD + 0.45), (0.005, POD + 0.453), (0.0035, POD + 0.53), (0, POD + 0.534)], seg=20)
with k.part("cn_glass", "coal", pivot=(TOWER[0], TOP, TOWER[1]), parent="block_a", smooth=32) as p:
    p.lathe([(0.066, POD + 0.012), (0.0715, POD + 0.014), (0.0735, POD + 0.028), (0.06, POD + 0.0285)], seg=48)
    p.lathe([(0.0565, POD + 0.047), (0.0585, POD + 0.048), (0.0585, POD + 0.0555), (0.0565, POD + 0.0565)], seg=40)
    p.lathe([(0.031, POD + 0.27), (0.0322, POD + 0.271), (0.0322, POD + 0.281), (0.031, POD + 0.282)], seg=24)

R = 0.158


def shell(p, z0, z1, s, tone=1.0, n=26, m=7, tall=0.1):
    """a slice of the stadium's roof, a little larger or smaller than its neighbour"""
    bm = bmesh.new()
    rows = []
    for j in range(m + 1):
        z = z0 + (z1 - z0) * j / m
        half = math.sqrt(max(1e-6, R * R - z * z))
        rows.append([bm.verts.new((half * s * math.sin(a), tall * s * (half / R) * math.cos(a), z)) for a in [math.pi * (i / n - 0.5) for i in range(n + 1)]])
    for a, b in zip(rows, rows[1:]):
        for i in range(n):
            bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    for row in (rows[0], rows[-1]):
        if (row[0].co - row[-1].co).length > 0.02:
            bm.faces.new(row)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    p.add(bm, (0, 0.058, 0), None, tone)


def seam(p, z, s, tall=0.1, n=26, lift=0.0012):
    """the dark line where one slice of the roof slides over the next"""
    half = math.sqrt(R * R - z * z)
    p.tube([((half * s + lift) * math.sin(a), 0.058 + (tall * s * half / R + lift) * math.cos(a), z) for a in [math.pi * (i / n - 0.5) for i in range(n + 1)]], 0.0021, seg=6, smooth=False, tone="graphite")


with k.part("dome", "roof", pivot=(DOME[0], TOP, DOME[1]), parent="block_a", smooth=35) as p:
    p.lathe([(0.0, 0.0), (0.164, 0.0), (0.164, 0.042), (0.168, 0.046), (0.168, 0.058), (0.162, 0.062), (0.0, 0.062)], seg=64)
    shell(p, -R + 0.0005, -0.076, 0.95)
    shell(p, -0.079, 0.0, 1.0)
    shell(p, -0.003, 0.072, 0.95)
    shell(p, 0.069, R - 0.0005, 0.9)
    for z, s in ((-0.079, 1.0), (0.0, 1.0), (0.072, 0.95), (0.1165, 0.9)):
        seam(p, z, s)
with k.part("dome_glass", "coal", pivot=(DOME[0], TOP, DOME[1]), parent="block_a", smooth=35) as p:
    p.lathe([(0.163, 0.014), (0.1652, 0.015), (0.1652, 0.036), (0.163, 0.037)], seg=64)
with k.part("a_body", "city", parent="block_a", smooth=35) as p:
    for x, z, h in ((-0.768, -0.19, 0.25), (-0.757, -0.284, 0.34)):
        box(p, x, z, 0.05, 0.056, h)
        floors(p, x, z, 0.05, 0.056, TOP + 0.02, TOP + h - 0.012, round(h / 0.027), tall=0.4)

# -- b: the banks --------------------------------------------------------------
with k.part("b_body", "city", parent="block_b", smooth=35) as p:
    # First Canadian Place: white, its corners cut in
    x, z, h = 0.12, -0.24, 0.72
    box(p, x, z, 0.115, 0.092, h)
    box(p, x, z, 0.092, 0.115, h)
    floors(p, x, z, 0.115, 0.092, TOP + 0.03, TOP + h - 0.03, 24, tall=0.4)
    floors(p, x, z, 0.092, 0.115, TOP + 0.03, TOP + h - 0.03, 24, tall=0.4)
    # Brookfield Place: steps toward its mast
    x, z = 0.448, -0.2
    for w, y0, y1 in ((0.11, 0, 0.43), (0.088, 0.43, 0.515), (0.062, 0.515, 0.57), (0.036, 0.57, 0.6)):
        box(p, x, z, w, w, y1 - y0, TOP + y0)
        n = max(2, round(w / 0.0185))
        ribs(p, x, z, w * 0.94, w * 0.94, TOP + y0 + (0.02 if y0 == 0 else 0.004), TOP + y1 - 0.008, n, n, wide=0.42, out=0.0025 + w * 0.03)
    p.cyl(0.0042, 0.15, (x, TOP + 0.665, z), bevel=0, seg=8, r2=0.0015)
    # Union Station: long and low, a row of columns in front
    x, z = 0.262, 0.036
    box(p, x, z - 0.004, 0.36, 0.046, 0.046)
    box(p, x, z - 0.002, 0.14, 0.057, 0.057)
    prism(p, [(x - 0.18, z - 0.03), (x + 0.18, z - 0.03), (x + 0.18, z - 0.01), (x - 0.18, z - 0.01)], 0.053)
    for i in range(12):
        p.cyl(0.0032, 0.037, (x - 0.0561 + i * 0.0102, TOP + 0.022, z + 0.03), bevel=0, seg=8)
    box(p, x, z + 0.03, 0.14, 0.011, 0.011, TOP + 0.0405, r=0.002)
    for s in (-1, 1):
        for i in range(6):
            p.box((0.0075, 0.02, 0.002), (x + s * (0.082 + i * 0.0165), TOP + 0.024, z + 0.0195), r=0, seg=0, tone="graphite")
with k.part("b_grey", "stone", parent="block_b", smooth=35) as p:
    # Scotia Plaza: a slot down its face, and a stepped top
    x, z, h = 0.287, -0.245, 0.64
    box(p, x - 0.0245, z, 0.045, 0.106, h)
    box(p, x + 0.0245, z + 0.006, 0.045, 0.094, h - 0.055)
    box(p, x, z - 0.004, 0.027, 0.09, h - 0.03)
    box(p, x - 0.032, z, 0.029, 0.08, 0.026, TOP + h)
    floors(p, x - 0.0245, z, 0.045, 0.106, TOP + 0.03, TOP + h - 0.02, 26, tall=0.34)
    floors(p, x + 0.0245, z + 0.006, 0.045, 0.094, TOP + 0.03, TOP + h - 0.075, 24, tall=0.34)
    # Royal Bank Plaza: pleated like a curtain
    x, z, h = 0.365, -0.078, 0.31
    pts = []
    for i in range(20):
        a = i / 20
        side = int(a * 4)
        f = (a * 4) % 1
        half = 0.043 if i % 2 else 0.034
        cx = [(-half + 2 * half * f, half), (half, half - 2 * half * f), (half - 2 * half * f, -half), (-half, -half + 2 * half * f)][side]
        pts.append((x + cx[0], z + cx[1]))
    prism(p, list(reversed(pts)), h)
with k.part("b_coal", "coal", parent="block_b", smooth=35) as p:
    # the TD Centre: plain black slabs
    for x, z, w, d, h in ((0.09, -0.092, 0.1, 0.056, 0.48), (0.225, -0.102, 0.056, 0.09, 0.385)):
        box(p, x, z, w, d, h, r=0.003)
        box(p, x, z, w * 0.86, d * 0.8, 0.008, TOP + h, r=0)
        ribs(p, x, z, w, d, TOP + 0.024, TOP + h - 0.02, round(w / 0.0125), round(d / 0.0125), wide=0.3, out=0.0008, tone=("steel", 0.7))

# -- c: along the lake to the east ---------------------------------------------
with k.part("c_body", "city", parent="block_c", smooth=1) as p:
    # CIBC Square: cut like a crystal
    x, z, w, h, n = 0.632, -0.1, 0.048, 0.47, 7
    rows = []
    for j in range(n + 1):
        y = TOP + h * j / n
        ring = []
        for i in range(12):
            a = (i / 12) * 4
            s, f = int(a) % 4, a % 1
            q = [(-1 + 2 * f, 1), (1, 1 - 2 * f), (1 - 2 * f, -1), (-1, -1 + 2 * f)][s]
            deep = 0.0088 if (i + j) % 2 and 0.1 < f < 0.9 else 0.0
            ring.append((x + q[0] * w - (deep * q[0] if abs(q[0]) == 1 else 0), y, z + q[1] * w - (deep * q[1] if abs(q[1]) == 1 else 0)))
        rows.append(ring)
    bm = bmesh.new()
    vs = [[bm.verts.new(q) for q in r] for r in rows]
    for j, (a, b) in enumerate(zip(vs, vs[1:])):
        for i in range(12):
            i2 = (i + 1) % 12
            quad = (a[i], a[i2], b[i2], b[i])
            if (i + j) % 2:
                bm.faces.new((quad[0], quad[1], quad[2]))
                bm.faces.new((quad[0], quad[2], quad[3]))
            else:
                bm.faces.new((quad[0], quad[1], quad[3]))
                bm.faces.new((quad[1], quad[2], quad[3]))
    bm.faces.new(vs[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    # the panes meet in thin dark lines
    edges = [(tuple(e.verts[0].co), tuple(e.verts[1].co)) for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle() > 0.12 and abs(e.verts[0].co.y - e.verts[1].co.y) > 0.01]
    p.add(bm)
    for q0, q1 in edges:
        p.tube([q0, q1], 0.0011, seg=4, samples=1, smooth=False, tone=("steel", 0.9))
with k.part("c_more", "city", parent="block_c", smooth=35) as p:
    # the L Tower: its back leans over in one long curve
    x, z, w = 0.625, -0.248, 0.082
    side = [(0.036, 0.0)] + [(0.036 - 0.056 * (t / 14) ** 2.6, 0.43 * t / 14) for t in range(1, 15)] + [(-0.031, 0.405), (-0.033, 0.0)]
    p.plate([(a, y) for a, y in side], w, at=(x, TOP, z), axis="x", bevel=0.0, bseg=1)
    for i in range(14):
        y = 0.03 + i * 0.0265
        d0 = 0.036 - 0.056 * (y / 0.43) ** 2.6
        p.box((w + 0.0024, 0.0095, d0 + 0.0355), (x, TOP + y, z - (d0 - 0.033) / 2 + 0.0002), r=0, seg=0, tone="graphite")

# -- houses --------------------------------------------------------------------


def house(p, x, z, s=1.0, turn=0):
    w, d, h = 0.046 * s, 0.056 * s, 0.036 * s
    p.box((w, h, d), (x, TOP + h / 2, z), r=0, seg=0, rot=(0, turn, 0))
    c, n = math.cos(math.radians(turn)), math.sin(math.radians(turn))
    p.box((0.008 * s, 0.012 * s, 0.002), (x + n * d / 2 + c * 0.01 * s, TOP + h * 0.56, z + c * d / 2 - n * 0.01 * s), r=0, seg=0, tone="graphite", rot=(0, turn, 0))


def roof(p, x, z, s=1.0, turn=0):
    w, d, h, t = 0.05 * s, 0.06 * s, 0.036 * s, 0.026 * s
    p.plate([(-w / 2, 0), (w / 2, 0), (0, t)], d, at=(x, TOP + h - 0.0005, z), axis="z", bevel=0.0, rot=(0, turn, 0))


HOUSES = {
    "d": [(-0.785 + i * 0.056, -0.408, 0.96, 0) for i in range(6)] + [(-0.72 + i * 0.056, -0.53, 0.96, 180) for i in range(4)],
    "g": [(0.555 + i * 0.056, -0.625 - 0.012 * i, 0.96, 0) for i in range(1)] + [(0.556, -0.56, 0.96, 90), (0.556, -0.503, 0.96, 90)],
}
for name, rows in HOUSES.items():
    with k.part(f"{name}_body", "city", parent=f"block_{name}", smooth=30) as p:
        for h in rows:
            house(p, *h)
        if name == "g":
            box(p, 0.572, -0.4, 0.062, 0.06, 0.19)
            floors(p, 0.572, -0.4, 0.062, 0.06, TOP + 0.018, TOP + 0.18, 7, tall=0.4)
    with k.part(f"{name}_roof", "coal", parent=f"block_{name}", smooth=30) as p:
        for h in rows:
            roof(p, *h)

# -- e: a few middling ones ------------------------------------------------------
with k.part("e_body", "city", parent="block_e", smooth=35) as p:
    for x, z, w, d, h in ((-0.392, -0.41, 0.07, 0.056, 0.14), (-0.075, -0.42, 0.064, 0.07, 0.22), (-0.085, -0.605, 0.07, 0.09, 0.13)):
        box(p, x, z, w, d, h)
        floors(p, x, z, w, d, TOP + 0.016, TOP + h - 0.01, round(h / 0.025), tall=0.4)

# -- f: City Hall and a tall one behind it ---------------------------------------
HALL = (0.185, -0.545)
with k.part("f_body", "city", parent="block_f", smooth=35) as p:
    x, z = HALL
    r, t = 0.09, 0.02
    for a0, a1, h in ((118, 262, 0.27), (-78, 58, 0.21)):
        out = [(x + r * math.cos(math.radians(a)), z + r * math.sin(math.radians(a))) for a in [a0 + (a1 - a0) * i / 16 for i in range(17)]]
        inn = [(x + (r - t) * math.cos(math.radians(a)), z + (r - t) * math.sin(math.radians(a))) for a in [a1 - 5 + (a0 - a1 + 10) * i / 16 for i in range(17)]]
        prism(p, list(reversed(out + inn)), h, bevel=0.0)
        # windows on the inside, plain on the outside
        for i in range(round(h / 0.0245)):
            face = [(x + (r - t - 0.0012) * math.cos(math.radians(a)), z + (r - t - 0.0012) * math.sin(math.radians(a))) for a in [a0 + 7 + (a1 - a0 - 14) * j / 14 for j in range(15)]]
            back_ = [(x + (r - t + 0.002) * math.cos(math.radians(a)), z + (r - t + 0.002) * math.sin(math.radians(a))) for a in [a1 - 7 + (a0 - a1 + 14) * j / 14 for j in range(15)]]
            prism(p, list(reversed(face + back_)), 0.0105, TOP + 0.014 + i * 0.0245, tone="graphite")
    p.lathe([(0.0, 0.0), (0.015, 0.0), (0.015, 0.028), (0.042, 0.044), (0.046, 0.052), (0.042, 0.06), (0.018, 0.069), (0.0, 0.071)], at=(x, TOP, z), seg=36)
    # a slanted roof
    x, z, w, h = 0.4, -0.575, 0.074, 0.55
    p.loft([[(x - w / 2, TOP, z + w / 2), (x + w / 2, TOP, z + w / 2), (x + w / 2, TOP, z - w / 2), (x - w / 2, TOP, z - w / 2)],
            [(x - w / 2, TOP + h, z + w / 2), (x + w / 2, TOP + h - 0.06, z + w / 2), (x + w / 2, TOP + h - 0.06, z - w / 2), (x - w / 2, TOP + h, z - w / 2)]])
    floors(p, x, z, w, w, TOP + 0.02, TOP + h - 0.075, 18, tall=0.4)

# ---------------------------------------------------------------------------
# single pieces the runtime puts in their places
# ---------------------------------------------------------------------------
# a floor of a building site: a slab on posts, 1 x 1 x 1
with k.part("floor", "slab", pivot=(0, 0, 2.2), smooth=35) as p:
    p.box((1, 0.16, 1), (0, 0.92, 0), r=0, seg=0)
    p.box((0.62, 0.84, 0.62), (0, 0.42, 0), r=0, seg=0, tone="graphite")
    for sx in (-1, 0, 1):
        for sz in (-1, 0, 1):
            if sx or sz:
                p.box((0.07, 0.86, 0.07), (sx * 0.42, 0.43, sz * 0.42), r=0, seg=0)
for i in range(3):
    k.pivot(f"crane_{i}", at=(-0.4 + i * 0.4, 0, 2.8))
    with k.part(f"mast_{i}", "coal", parent=f"crane_{i}", smooth=30) as p:
        for s in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            p.box((0.0032, 1, 0.0032), (s[0] * 0.0062, 0.5, s[1] * 0.0062), r=0, seg=0)
        for j in range(22):
            y = (j + 0.5) / 22
            p.box((0.0145, 0.006, 0.0022), (0, y, 0.0062 * (1 if j % 2 else -1)), r=0, seg=0)
            p.box((0.0022, 0.006, 0.0145), (0.0062 * (1 if j % 2 else -1), y, 0), r=0, seg=0)
    with k.part(f"jib_{i}", "coal", parent=f"crane_{i}", smooth=30) as p:
        p.box((0.02, 0.022, 0.02), (0, 0.011, 0), r=0.002, seg=1)
        for y in (0.024, 0.036):
            p.box((0.3, 0.0034, 0.0034), (0.094, y, 0), r=0, seg=0)
        for j in range(15):
            p.box((0.0024, 0.012, 0.0024), (-0.052 + j * 0.021, 0.03, 0), r=0, seg=0)
        p.box((0.03, 0.022, 0.018), (-0.052, 0.02, 0), r=0.002, seg=1)
        p.box((0.004, 0.044, 0.004), (0, 0.05, 0), r=0, seg=0)
        p.tube([(0, 0.071, 0), (0.17, 0.038, 0)], 0.0012, seg=5, smooth=False)
        p.tube([(0, 0.071, 0), (-0.052, 0.036, 0)], 0.0012, seg=5, smooth=False)
    with k.part(f"hook_{i}", "ink_green", pivot=(0.18, 0.024, 0), parent=f"crane_{i}", smooth=30) as p:
        p.box((0.0018, 0.1, 0.0018), (0, -0.05, 0), r=0, seg=0)
        p.box((0.034, 0.012, 0.02), (0, -0.106, 0), r=0.002, seg=1)

# trees: a round one and a tall one, about one unit high
with k.part("tree_round", "crown", pivot=(0.6, 0, 2.2), smooth=60) as p:
    p.cyl(0.045, 0.36, (0, 0.18, 0), bevel=0, seg=8, tone="graphite")
    p.ball(0.36, (0, 0.64, 0), seg=18, squash=(1, 1.0, 1))
    p.ball(0.2, (0.2, 0.5, 0.1), seg=12)
with k.part("tree_tall", "crown", pivot=(1.2, 0, 2.2), smooth=60) as p:
    p.cyl(0.04, 0.3, (0, 0.15, 0), bevel=0, seg=8, tone="graphite")
    p.lathe([(0.0, 0.16), (0.22, 0.2), (0.29, 0.34), (0.26, 0.55), (0.17, 0.8), (0.07, 1.02), (0.0, 1.1)], seg=16)

# what things cost, in the sign everybody knows: about one unit high, its back at z = 0
with k.part("dollar", "sign", pivot=(1.8, 0, 2.2), smooth=30) as p:
    p.text("$", 1.0, 0.09, at=(0, 0, 0.045), bevel=0.012, res=5)

# the train: an engine and the double-deck coach that follows it, along z, on top of the rails
OUT = [(-0.019, 0.0), (0.019, 0.0), (0.029, 0.013), (0.029, 0.05), (0.018, 0.07), (-0.018, 0.07), (-0.029, 0.05), (-0.029, 0.013)]
with k.part("coach", "coach", pivot=(-0.7, 0, 2.2), smooth=30) as p:
    p.plate(fillet(OUT, 0.004, 3), 0.186, at=(0, 0.013, 0), axis="z", bevel=0.005, bseg=2)
    for s in (-1, 1):
        p.box((0.0024, 0.0115, 0.142), (s * 0.0288, 0.05, 0), r=0, seg=0, tone="rubber")
        p.box((0.0024, 0.0105, 0.142), (s * 0.0288, 0.031, 0), r=0, seg=0, tone="rubber")
        p.box((0.0032, 0.0062, 0.18), (s * 0.0288, 0.0405, 0), r=0, seg=0, tone="green")
        p.box((0.02, 0.026, 0.0024), (0, 0.044, s * 0.093), r=0, seg=0, tone="rubber")
        p.box((0.034, 0.015, 0.04), (0, 0.0075, s * 0.0625), r=0.002, seg=1, tone="rubber")
    p.box((0.014, 0.008, 0.21), (0, 0.016, 0), r=0, seg=0, tone="rubber")
with k.part("engine", "coach", pivot=(-1.2, 0, 2.2), smooth=30) as p:
    p.plate(fillet([(-0.024, 0), (0.024, 0), (0.026, 0.012), (0.026, 0.05), (0.02, 0.06), (-0.02, 0.06), (-0.026, 0.05), (-0.026, 0.012)], 0.004, 3), 0.13, at=(0, 0.013, -0.026), axis="z", bevel=0.004, bseg=2)
    # the cab, its nose sloping
    p.plate([(-0.095, 0.013), (-0.036, 0.013), (-0.036, 0.081), (-0.066, 0.081), (-0.079, 0.056), (-0.095, 0.045)], 0.055, axis="x", bevel=0.004, bseg=2)
    p.box((0.044, 0.018, 0.003), (0, 0.0695, 0.0735), r=0, seg=0, tone="rubber", rot=(-27, 0, 0))
    for s in (-1, 1):
        p.box((0.0024, 0.017, 0.02), (s * 0.0278, 0.068, 0.051), r=0, seg=0, tone="rubber")
        p.box((0.0028, 0.013, 0.183), (s * 0.0268, 0.031, 0.0), r=0, seg=0, tone="green")
        p.box((0.034, 0.015, 0.042), (0, 0.0075, s * 0.058), r=0.002, seg=1, tone="rubber")
        p.cyl(0.0042, 0.003, (s * 0.013, 0.036, 0.0955), axis="z", bevel=0, seg=10, tone="rubber")
    for i in range(3):
        p.cyl(0.011, 0.004, (0, 0.0745, -0.07 + i * 0.03), bevel=0, seg=14, tone="graphite")
    p.box((0.014, 0.008, 0.21), (0, 0.016, 0), r=0, seg=0, tone="rubber")

# on the lake
with k.part("ferry", "city", pivot=(0.02, WATER, 0.41), smooth=35) as p:
    p.plate(ground(fillet([(-0.075, 0), (-0.05, -0.026), (0.05, -0.026), (0.075, 0), (0.05, 0.026), (-0.05, 0.026)], 0.02, 4)), 0.016, at=(0, 0.008, 0), axis="y", bevel=0.003, tone="rubber")
    for i, (w, d) in enumerate(((0.11, 0.042), (0.088, 0.036))):
        p.box((w, 0.014, d), (0, 0.024 + i * 0.017, 0), r=0.002, seg=1)
        p.box((w * 0.94, 0.007, d + 0.0016), (0, 0.025 + i * 0.017, 0), r=0, seg=0, tone="graphite")
    p.cyl(0.006, 0.02, (-0.012, 0.057, 0), bevel=0, seg=12, tone="green")
for i in range(2):
    with k.part(f"sail_{i}", "city", pivot=((-0.76, WATER, 0.33) if i == 0 else (0.72, WATER, 0.345)), smooth=35) as p:
        p.plate(ground(fillet([(-0.03, -0.007), (0.012, -0.01), (0.036, 0), (0.012, 0.01), (-0.03, 0.007)], 0.004, 3)), 0.008, at=(0, 0.004, 0), axis="y", bevel=0.002, tone="rubber")
        p.cyl(0.0012, 0.084, (0.004, 0.046, 0), bevel=0, seg=6, tone="rubber")
        p.plate([(0.001, 0.014), (0.001, 0.084), (-0.03, 0.017)], 0.0016, axis="z", bevel=0)
        p.plate([(0.007, 0.014), (0.007, 0.07), (0.032, 0.012)], 0.0016, axis="z", bevel=0)

# ---------------------------------------------------------------------------
# where trees can stand
# ---------------------------------------------------------------------------
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
TALL = [BVHTree.FromObject(k.objs[n], dg) for n in k.order if n[2:] in ("body", "grey", "coal", "more", "roof") or n in ("cn", "dome")]


def taken(x, z, r):
    """something stands there, or is being built there, or it would hide the stadium"""
    if z > DOME[1] and abs(x - DOME[0]) < 0.17:
        return True
    for block, sx, sz, w, d in SITES:
        if abs(x - sx) < w / 2 + r + 0.008 and abs(z - sz) < d / 2 + r + 0.008:
            return True
    for i in range(9):
        a = i * math.pi / 4
        q = 0 if i == 8 else r
        o = Vector((x + q * math.cos(a), -(z + q * math.sin(a)), 3.0))
        for t in TALL:
            # Blender's own frame: z up
            hit = t.ray_cast(o, Vector((0, 0, -1)))
            if hit[0] is not None and hit[0].z > TOP + 0.004:
                return True
    return False


def along(poly, inset, step):
    """places in a row that follows an outline"""
    c = (sum(p[0] for p in poly) / len(poly), sum(p[1] for p in poly) / len(poly))
    row = fillet(poly, 0.026, 4)
    ring = []
    n = len(row)
    for i, q in enumerate(row):
        a, b = row[i - 1], row[(i + 1) % n]
        tx, tz = b[0] - a[0], b[1] - a[1]
        m = math.hypot(tx, tz) or 1
        nx, nz = -tz / m, tx / m
        if (c[0] - q[0]) * nx + (c[1] - q[1]) * nz < 0:
            nx, nz = -nx, -nz
        ring.append((q[0] + nx * inset, q[1] + nz * inset))
    total = [0.0]
    for i, q in enumerate(ring):
        r = ring[(i + 1) % n]
        total.append(total[-1] + math.hypot(r[0] - q[0], r[1] - q[1]))
    count = max(1, round(total[-1] / step))
    for j in range(count):
        s = total[-1] * j / count
        i = max(i for i in range(n) if total[i] <= s)
        f = (s - total[i]) / max(1e-9, total[i + 1] - total[i])
        a, b = ring[i], ring[(i + 1) % n]
        yield a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f


rnd = random.Random(11)
TREES = []  # x, z, height, kind, which block (-1: none), in a park


RAILS = oval(*LOOP[:3], at=LOOP[3], count=720)


def plant(x, z, size, kind, block, park, apart):
    # (half a carriage, what its ends swing out in a curve, and a little air)
    if min(math.hypot(x - q[0], z - q[1]) for q in RAILS) < 0.049 + size * 0.28:
        return
    if any(math.hypot(x - t[0], z - t[1]) < apart for t in TREES) or taken(x, z, size * 0.27):
        return
    TREES.append((x, z, size, kind, block, park))


names = list(BLOCKS)
for name, poly in LAWNS.items():
    xs, zs = [q[0] for q in poly], [q[1] for q in poly]
    for _ in range(1200):
        x, z = rnd.uniform(min(xs), max(xs)), rnd.uniform(min(zs), max(zs))
        if not inside(cut_in := poly, x, z) or min(math.hypot(x - q[0], z - q[1]) for q in poly) < 0.035:
            continue
        # the tower has room round it
        if math.hypot(x - TOWER[0], z - TOWER[1]) < 0.115:
            continue
        size = rnd.uniform(0.072, 0.105)
        plant(x, z, size, 1 if rnd.random() < 0.3 else 0, names.index(name), 1, 0.062)
for name, poly in BLOCKS.items():
    for x, z in along(poly, 0.03, 0.072):
        if math.hypot(x - TOWER[0], z - TOWER[1]) > 0.12:
            plant(x, z, rnd.uniform(0.062, 0.078), 0, names.index(name), 0, 0.058)
# round the railway, at the back and at the sides
for x, z in along(oval(*BASE[:3], at=BASE[3], count=90), 0.04, 0.085):
    if z < 0.12:
        plant(x, z, rnd.uniform(0.06, 0.08), 1 if rnd.random() < 0.5 else 0, -1, 0, 0.05)
park = [(sum(q[0] for q in p) / len(p), sum(q[1] for q in p) / len(p)) for p in LAWNS.values()]
flat = []
for x, z, size, kind, block, there in TREES:
    late = min(math.hypot(x - px, z - pz) for px, pz in park)
    flat += [round(v, 4) for v in (x, z, size, kind, block, there, late)]
k.pivot("trees", places=[float(v) for v in flat])
print("KIT trees", len(TREES), "in parks", sum(t[5] for t in TREES))

k.export(rays=18, dist=0.09, skip=[f"{n}_{i}" for i in range(3) for n in ("mast", "jib", "hook")] + ["dollar"], apart=[(n,) for n in ("floor", "tree_round", "tree_tall", "coach", "engine")])
