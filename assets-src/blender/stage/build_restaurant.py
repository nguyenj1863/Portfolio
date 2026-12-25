"""
The opening: John's, a restaurant of felt no larger than a shoe box.

  blender --background --factory-startup --python assets-src/blender/stage/build_restaurant.py

Only its front and sides are ever seen (src/lib/stage/opening.ts moves the
camera up to the serving window and through it), so it has no back and no
inside. Its front wall is at z = FRONT.

  walls, roof, quilting, ridge, chimney, puff_0..2, lawn, pots, bushes
  hatch        the frame round the serving window, with its counter
  door, sign, letters (embroidered, with texture coordinates: along the stroke, across it)
  awning       pivot in its hinge; at rest it hangs straight out (+z)
    valance    pivot in its front edge
  plaque       the OPEN sign; pivot in the peg it hangs from
  lamp, bulb   in the window
  stitches     all the running stitches that stand still

`walls` carries the window: `hatch` = [x, y, width, height] and `front`.
"""
import math
import os
import sys

import bmesh
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402
from kit import Kit, rrect  # noqa: E402
from mathutils import Vector  # noqa: E402
from mathutils.bvhtree import BVHTree  # noqa: E402
from sdf import ball, block, cut, drum, handmade, join, mesh, noise, smooth  # noqa: E402

k = Kit("restaurant")
W, H, D = 1.56, 1.0, 0.96
FRONT = D / 2
HATCH = (-0.27, 0.5, 0.7, 0.42)
DOOR = (0.46, 0.33, 0.62)


def wool(p):
    return handmade(p, 0.0075, 0.0028, 12)


def dirt(seed):
    return lambda co: 1.0 - 0.045 * float(smooth(noise(np.array([co[:]]) * 3.4, seed), 0.1, 0.9)[0])


def front_only(bm, z=-0.2, y=0.004):
    """What nobody will ever see."""
    bm.normal_update()
    gone = [f for f in bm.faces if f.calc_center_median().z < z or f.calc_center_median().y < y]
    bmesh.ops.delete(bm, geom=gone, context="FACES")
    return bm


# ---------------------------------------------------------------------------
# walls, with a hatch cut through and a niche for the door
# ---------------------------------------------------------------------------
def walls(p):
    # stuffed: its sides are a little round
    q = p.copy()
    fat = 1 + 0.02 * np.cos(np.clip((p[:, 1] - 0.45) / 0.55, -1, 1) * math.pi / 2)
    q[:, 0] /= fat
    q[:, 2] /= fat
    d = block(q, (0, H / 2, 0), (W, H + 0.06, D), 0.075)
    x, y, w, h = HATCH
    d = cut(d, block(p, (x, y, FRONT - 0.06), (w, h, 0.36), 0.04), 0.022)
    dx, dw, dh = DOOR
    niche = np.minimum(block(p, (dx, dh / 2 - 0.05, FRONT + 0.02), (dw, dh - dw / 2 + 0.05, 0.12), 0.01), drum(p, (dx, dh - dw / 2, FRONT + 0.02), dw / 2, 0.12, 0.01, "z"))
    d = cut(d, niche, 0.018)
    return d - wool(p) * (0.35 + 0.65 * smooth(np.abs(p[:, 0] - x) + np.abs(p[:, 1] - y), 0.3, 0.6))


def open_hatch(bm):
    """Through the window one looks out of the back of the house: that is where the homepage is."""
    x, y, w, h = HATCH
    z = FRONT - 0.17
    # (cut along a straight line first: its edge is seen from close by)
    near = [f for f in bm.faces if abs(f.calc_center_median().x - x) < w / 2 + 0.03 and abs(f.calc_center_median().y - y) < h / 2 + 0.03]
    geom = near + list({e for f in near for e in f.edges}) + list({v for f in near for v in f.verts})
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0, 0, z), plane_no=(0, 0, 1), dist=1e-5)
    bm.normal_update()
    gone = [f for f in bm.faces if f.calc_center_median().z < z and abs(f.calc_center_median().x - x) < w / 2 + 0.03 and abs(f.calc_center_median().y - y) < h / 2 + 0.03]
    bmesh.ops.delete(bm, geom=gone, context="FACES")
    return bm


wm = open_hatch(front_only(mesh(walls, (-0.86, -0.03, -0.25), (0.86, 1.06, 0.56), 0.029), z=-0.05))
wt = BVHTree.FromBMesh(wm)
with k.part("walls", "own", smooth=180, hatch=list(HATCH), front=FRONT) as p:
    p.add(wm, tone=dirt(4))


# ---------------------------------------------------------------------------
# running stitches: a thread that goes in and out along a line
# ---------------------------------------------------------------------------
class Sewing:
    def __init__(self):
        self.lines = []

    def run(self, points, long=0.036, gap=0.024, r=0.0052, out=(0, 0, 1), lift=0.003):
        pts = [Vector(q) for q in points]
        along = [0.0]
        for a, b in zip(pts, pts[1:]):
            along.append(along[-1] + (b - a).length)
        n = max(1, round(along[-1] / (long + gap)))
        step = along[-1] / n

        def at(s):
            s = max(0.0, min(along[-1], s))
            i = max(0, min(len(pts) - 2, next((j for j in range(len(pts) - 1) if along[j + 1] >= s), len(pts) - 2)))
            u = (s - along[i]) / max(1e-9, along[i + 1] - along[i])
            return pts[i].lerp(pts[i + 1], u)

        o = Vector(out).normalized()
        for i in range(n):
            s = (i + 0.5) * step
            a, m, b = at(s - long / 2), at(s), at(s + long / 2)
            self.lines.append([a - o * 0.002, m + o * lift, b - o * 0.002])
            self.lines[-1].append(r)
        return self

    def sew(self, part, tone=1.0):
        for a, m, b, r in self.lines:
            part.tube([a, m, b], r, seg=4, samples=4, tone=tone, taper=lambda t: max(0.4, math.sin(math.pi * (0.12 + 0.76 * t)) ** 0.5))
        self.lines = []


def on_wall(x, y):
    hit = wt.ray_cast(Vector((x, y, 2)), Vector((0, 0, -1)))[0]
    return hit if hit else Vector((x, y, FRONT))


def on_side(y, z, sx):
    hit = wt.ray_cast(Vector((sx * 3, y, z)), Vector((-sx, 0, 0)))[0]
    return hit if hit else Vector((sx * W / 2, y, z))


# ---------------------------------------------------------------------------
# the roof: thick felt laid over a ridge, its shingles quilted into it
# ---------------------------------------------------------------------------
EAVE, RIDGE, OUT, SIDE = 0.985, 1.4, 0.14, 0.12
RUN = FRONT + OUT
PITCH = (RIDGE - EAVE) / RUN


def slope_y(z):
    return RIDGE - PITCH * abs(z)


def roof(p):
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    # it sags a little between the gables, and its eaves turn up
    sag = 0.03 * np.cos(np.clip(x / (W / 2 + SIDE), -1, 1) * math.pi / 2)
    az = np.sqrt(z * z + 0.0012)
    top = RIDGE - sag - PITCH * az + 0.035 * np.clip((az - FRONT) / OUT, 0, 1.2) ** 2
    c = math.cos(math.atan(PITCH))
    up = (y - top) * c
    slab = np.abs(up + 0.034) - 0.012
    ends = np.maximum(np.abs(x) - (W / 2 + SIDE - 0.022), az - (RUN - 0.022))
    d = np.hypot(np.maximum(slab, 0), np.maximum(ends, 0)) + np.minimum(np.maximum(slab, ends), 0) - 0.024
    # the gables under it
    g = np.maximum(np.maximum(np.abs(x) - W / 2 + 0.012, up + 0.03), np.maximum(EAVE - 0.09 - y, az - FRONT + 0.03))
    d = np.minimum(d, np.maximum(g, 0.9 - y))
    return d - handmade(p, 0.006, 0.0026, 7)


rm = front_only(mesh(roof, (-0.95, 0.86, -0.12), (0.95, 1.46, 0.68), 0.029), z=-0.03)
rt = BVHTree.FromBMesh(rm)
with k.part("roof", "own", smooth=180) as p:
    p.add(rm, tone=dirt(9))


def on_roof(x, z):
    hit = rt.ray_cast(Vector((x, 3, z)), Vector((0, -1, 0)))[0]
    return hit if hit else Vector((x, slope_y(z), z))


NRM = Vector((0, 1, PITCH)).normalized()
with k.part("quilting", "own", smooth=180) as p:
    # rows of scallops, each row between the two above it
    s = Sewing()
    rows = 4
    wide = 0.166
    for r in range(rows):
        z = RUN * (0.33 + 0.62 * r / (rows - 1)) - 0.035
        n = 11 if r % 2 else 10
        for i in range(n):
            x0 = (i - n / 2) * wide
            if abs(x0) > 0.9 or abs(x0 + wide) > 0.9:
                continue
            arc = []
            for j in range(8):
                u = j / 7
                arc.append(on_roof(x0 + wide * u, z + 0.052 * math.sin(math.pi * u)) + NRM * 0.001)
            s.run(arc, long=0.034, gap=0.02, r=0.0052, out=NRM)
    s.sew(p)

with k.part("ridge", "own", smooth=180) as p:
    # a roll of felt along the top, and one along the eave
    p.tube([(x, RIDGE - 0.03 * math.cos(x / (W / 2 + SIDE) * math.pi / 2) + 0.012, 0.0) for x in np.linspace(-0.89, 0.89, 9)], 0.036, seg=12, samples=24, taper=lambda t: 0.75 + 0.3 * math.sin(math.pi * t) ** 0.4)

# ---------------------------------------------------------------------------
# the chimney
# ---------------------------------------------------------------------------
CH = (0.5, -0.02)


def chimney(p):
    d = block(p, (CH[0], 1.42, CH[1]), (0.17, 0.34, 0.16), 0.03)
    d = join(d, block(p, (CH[0], 1.585, CH[1]), (0.215, 0.06, 0.205), 0.025), 0.016)
    d = cut(d, drum(p, (CH[0], 1.62, CH[1]), 0.055, 0.1, 0.01), 0.01)
    return d - handmade(p, 0.004, 0.002, 3)


with k.part("chimney", "own", smooth=180) as p:
    p.add(mesh(chimney, (0.36, 1.28, -0.15), (0.64, 1.64, 0.12), 0.024), tone=dirt(2))
for i, (r, x, y) in enumerate(((0.05, 0.0, 0.0), (0.066, 0.02, 0.0), (0.05, -0.01, 0.0))):
    with k.part(f"puff_{i}", "own", pivot=(CH[0], 1.66, CH[1]), smooth=180) as p:
        p.add(mesh(lambda q, r=r, i=i: join(ball(q, (0, 0, 0), r), ball(q, (r * 0.7, r * 0.3, 0), r * 0.68), 0.03) - handmade(q, 0.006, 0.003, 20 + i), (-0.09, -0.09, -0.09), (0.14, 0.12, 0.09), 0.022))

# ---------------------------------------------------------------------------
# the serving window
# ---------------------------------------------------------------------------
x, y, w, h = HATCH
with k.part("hatch", "own", smooth=45) as p:
    z = FRONT + 0.01
    t = 0.042
    p.box((w + 2 * t, t, 0.06), (x, y + h / 2 + t / 2 - 0.004, z), r=0.012, seg=2)
    for sx in (-1, 1):
        p.box((t, h + 0.01, 0.06), (x + sx * (w / 2 + t / 2 - 0.004), y, z), r=0.012, seg=2)
    # the counter, on two brackets
    p.box((w + 0.2, 0.04, 0.2), (x, y - h / 2 - 0.018, z + 0.055), r=0.014, seg=3)
    for sx in (-1, 1):
        p.plate([(0, 0), (0, -0.1), (0.1, 0)], 0.03, (x + sx * (w / 2 - 0.04), y - h / 2 - 0.036, FRONT + 0.012), axis="x", bevel=0.004, rot=(0, -90, 0))
LAMP = x - 0.235
with k.part("lamp", "own", smooth=60) as p:
    p.cyl(0.0045, 0.12, (LAMP, y + h / 2 - 0.05, FRONT - 0.12), bevel=0, seg=8)
    p.lathe([(0.012, 0.055), (0.02, 0.052), (0.034, 0.036), (0.066, 0.006), (0.078, 0.0), (0.074, 0.0), (0.06, 0.006), (0.03, 0.03)], (LAMP, y + h / 2 - 0.15, FRONT - 0.12), seg=40)
with k.part("bulb", "own", pivot=(LAMP, y + h / 2 - 0.148, FRONT - 0.12), smooth=180) as p:
    p.ball(0.027, seg=20)

# ---------------------------------------------------------------------------
# the door
# ---------------------------------------------------------------------------
dx, dw, dh = DOOR
IN = 0.026


def leaf(p):
    d = np.minimum(block(p, (dx, (dh - dw / 2) / 2, FRONT - 0.026), (dw - IN, dh - dw / 2, 0.036), 0.012), both_top(p))
    return cut(d, drum(p, (dx, dh - dw / 2 - 0.02, FRONT + 0.01), 0.068, 0.09, 0.006, "z"), 0.006) - handmade(p, 0.003, 0.0018, 15)


def both_top(p):
    return np.maximum(drum(p, (dx, dh - dw / 2, FRONT - 0.026), (dw - IN) / 2, 0.036, 0.012, "z"), dh - dw / 2 - 0.02 - p[:, 1])


with k.part("door", "own", smooth=180) as p:
    p.add(front_only(mesh(leaf, (dx - 0.18, -0.02, FRONT - 0.07), (dx + 0.18, dh + 0.02, FRONT + 0.02), 0.019), z=FRONT - 0.034), tone=dirt(6))
with k.part("porthole", "own", smooth=180) as p:
    p.cyl(0.066, 0.01, (dx, dh - dw / 2 - 0.02, FRONT - 0.03), axis="z", bevel=0, seg=28)
with k.part("brass", "bronze", smooth=60) as p:
    p.ring(0.07, 0.0085, (dx, dh - dw / 2 - 0.02, FRONT - 0.006), axis="z", seg=36, rseg=8)
    p.ball(0.018, (dx - 0.1, dh * 0.42, FRONT + 0.008), seg=16)
with k.part("step", "own", smooth=45) as p:
    p.box((dw + 0.1, 0.05, 0.16), (dx, 0.022, FRONT + 0.075), r=0.018, seg=3)

# ---------------------------------------------------------------------------
# the awning: a striped cloth with a scalloped edge
# ---------------------------------------------------------------------------
AW, AL, N = w + 0.3, 0.3, 9
HINGE = (x, y + h / 2 + 0.165, FRONT + 0.012)


def cloth(wide, long, nx, ny, fn, thick=0.012):
    """A soft sheet: fn(u -1..1, v 0..1) -> its middle; closed, with thickness."""
    bm = bmesh.new()
    sides = []
    for s in (1, -1):
        g = []
        for j in range(ny + 1):
            row = []
            for i in range(nx + 1):
                u, v = i / nx * 2 - 1, j / ny
                c = Vector(fn(u, v))
                e = 1e-3
                du = Vector(fn(u + e, v)) - Vector(fn(u - e, v))
                dv = Vector(fn(u, min(1, v + e))) - Vector(fn(u, max(0, v - e)))
                n = dv.cross(du)
                n = n.normalized() if n.length > 1e-9 else Vector((0, 1, 0))
                edge = min(1.0, (1 - abs(u)) * nx / 1.4, 0.35 + v * ny / 1.6, 0.35 + (1 - v) * ny / 1.6)
                row.append(bm.verts.new(c + n * s * thick / 2 * max(0.25, edge)))
            g.append(row)
        for j in range(ny):
            for i in range(nx):
                q = (g[j][i], g[j][i + 1], g[j + 1][i + 1], g[j + 1][i])
                bm.faces.new(q if s < 0 else tuple(reversed(q)))
        sides.append(g)
    a, b = sides
    rim = [(0, i) for i in range(nx)] + [(j, nx) for j in range(ny)] + [(ny, i) for i in range(nx, 0, -1)] + [(j, 0) for j in range(ny, 0, -1)]
    for q, r in zip(rim, rim[1:] + rim[:1]):
        bm.faces.new((a[q[0]][q[1]], a[r[0]][r[1]], b[r[0]][r[1]], b[q[0]][q[1]]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


def canopy(u, v):
    # each stripe is a shallow fold of its own
    f = abs(math.sin((u + 1) / 2 * N * math.pi))
    return (u * AW / 2, 0.016 * f * (0.3 + 0.7 * v) + 0.014 * math.sin(math.pi * v), v * AL)


def flap(u, v):
    f = abs(math.sin((u + 1) / 2 * N * math.pi))
    return (u * AW / 2, -v * (0.034 + 0.04 * f ** 0.7) + 0.016 * f * (1 - v), 0.006 * math.sin(math.pi * v))


with k.part("awning", "own", pivot=HINGE, smooth=180, wide=AW, stripes=N) as p:
    p.add(cloth(AW, AL, N * 4, 5, canopy))
with k.part("valance", "own", pivot=(0, 0, AL), parent="awning", smooth=180) as p:
    p.add(cloth(AW, 0.09, N * 6, 2, flap))
with k.part("valance_stitches", "own", parent="valance", smooth=180) as p:
    s = Sewing()
    s.run([Vector(flap(u, 0.12)) + Vector((0, 0, 0.007)) for u in np.linspace(-0.97, 0.97, 90)], long=0.026, gap=0.02, r=0.0042)
    s.sew(p)

# ---------------------------------------------------------------------------
# the sign over the front: John's
# ---------------------------------------------------------------------------
SIGN = (0.0, 1.1, FRONT + 0.165)
SW, SH = 0.98, 0.29


def board(p):
    q = p - np.array(SIGN)
    d = block(p, SIGN, (SW, SH, 0.052), 0.024)
    # swollen a little in the middle
    return d - 0.006 * np.exp(-((q[:, 0] / 0.4) ** 2) - (q[:, 1] / 0.13) ** 2) - handmade(p, 0.003, 0.0018, 25)


bm = front_only(mesh(board, (-0.54, SIGN[1] - 0.18, SIGN[2] - 0.05), (0.54, SIGN[1] + 0.18, SIGN[2] + 0.06), 0.022), z=SIGN[2] - 0.028)
bt = BVHTree.FromBMesh(bm)
with k.part("sign", "own", smooth=180) as p:
    p.add(bm, tone=dirt(8))


def on_board(px, py):
    hit = bt.ray_cast(Vector((px, py, 3)), Vector((0, 0, -1)))[0]
    return hit if hit else Vector((px, py, SIGN[2] + 0.03))


# one line for each letter, as a hand would sew them
SCRIPT = [
    [(0.13, 1.0), (0.44, 1.0)],
    [(0.31, 0.97), (0.31, 0.6), (0.305, 0.28), (0.24, 0.08), (0.11, 0.02), (0.0, 0.1), (-0.03, 0.24)],
    [(0.72, 0.52), (0.58, 0.44), (0.54, 0.26), (0.6, 0.08), (0.74, 0.01), (0.88, 0.09), (0.93, 0.27), (0.87, 0.45), (0.72, 0.52)],
    [(1.11, 1.0), (1.11, 0.5), (1.11, 0.02)],
    [(1.12, 0.3), (1.19, 0.45), (1.31, 0.52), (1.42, 0.45), (1.44, 0.28), (1.44, 0.02)],
    [(1.66, 0.52), (1.66, 0.28), (1.66, 0.02)],
    [(1.67, 0.3), (1.74, 0.45), (1.86, 0.52), (1.97, 0.45), (1.99, 0.28), (1.99, 0.02)],
    [(2.2, 1.02), (2.17, 0.8)],
    [(2.66, 0.43), (2.55, 0.52), (2.41, 0.48), (2.38, 0.36), (2.5, 0.27), (2.62, 0.2), (2.64, 0.08), (2.52, 0.0), (2.39, 0.03), (2.33, 0.12)],
]
EM = 0.194
LEFT, RIGHT = -0.03, 2.66
with k.part("letters", "own", smooth=180) as p:
    for line in SCRIPT:
        pts = lib.catmull([Vector((a, b, 0)) for a, b in line], 6 * (len(line) - 1)) if len(line) > 2 else [Vector((a, b, 0)) for a, b in line]
        if len(line) == 2:
            pts = [pts[0].lerp(pts[1], i / 5) for i in range(6)]
        mid = (LEFT + RIGHT) / 2
        flat = [Vector((SIGN[0] + (q.x - mid) * EM, SIGN[1] + (q.y - 0.5) * EM, 0)) for q in pts]
        bm = bmesh.new()
        uv = bm.loops.layers.uv.new("UVMap")
        ACROSS = 4
        rows, long = [], 0.0
        for i, q in enumerate(flat):
            t = (flat[min(len(flat) - 1, i + 1)] - flat[max(0, i - 1)]).normalized()
            n = Vector((-t.y, t.x, 0))
            if i:
                long += (q - flat[i - 1]).length
            end = min(1.0, 0.62 + 0.38 * min(i, len(flat) - 1 - i) / 1.5)
            row = []
            for j in range(ACROSS + 1):
                v = j / ACROSS * 2 - 1
                c = q + n * v * 0.0165 * end
                z = on_board(c.x, c.y).z + 0.0125 * math.sqrt(max(0.0, 1 - v * v)) * end - 0.001
                row.append((bm.verts.new((c.x, c.y, z)), (long, v)))
            rows.append(row)
        for a, b in zip(rows, rows[1:]):
            for j in range(ACROSS):
                q = [a[j], b[j], b[j + 1], a[j + 1]]
                f = bm.faces.new([c[0] for c in q])
                for loop, c in zip(f.loops, q):
                    loop[uv].uv = (c[1][0], c[1][1])
        bm.normal_update()
        if sum(f.normal.z for f in bm.faces) < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
        p.add(bm)

# ---------------------------------------------------------------------------
# the plaque in the door
# ---------------------------------------------------------------------------
PEG = (dx, dh - dw / 2 - 0.125, FRONT + 0.022)
with k.part("peg", "bronze", smooth=60) as p:
    p.cyl(0.009, 0.05, (PEG[0], PEG[1], PEG[2] - 0.02), axis="z", bevel=0.003, seg=14)
with k.part("plaque", "own", pivot=PEG, smooth=45) as p:
    p.plate(rrect(0.225, 0.108, 0.02, 4), 0.014, (0, -0.1, 0.004), axis="z", bevel=0.004)
with k.part("string", "own", parent="plaque", smooth=180) as p:
    for sx in (-1, 1):
        p.tube([(0, 0.004, 0.004), (sx * 0.076, -0.052, 0.006)], 0.0032, seg=6, samples=2, smooth=False)
with k.part("open", "own", pivot=(0, -0.1, 0.0118), parent="plaque", smooth=40) as p:
    p.text("OPEN", 0.066, 0.004, bevel=0.0006, res=2, spacing=1.06)

# ---------------------------------------------------------------------------
# what grows round it
# ---------------------------------------------------------------------------
with k.part("lawn", "own", smooth=180) as p:
    # a rag of felt, thick at the edge, not quite round
    bm = bmesh.new()
    rings, seg = 11, 72
    mid = Vector((0.03, 0, 0.1))
    rows = []
    for i in range(rings + 1):
        u = i / rings
        row = []
        for j in range(seg):
            a = 2 * math.pi * j / seg
            r = (1 + 0.035 * math.sin(a * 3 + 0.8) + 0.025 * math.sin(a * 5 + 2.1) + 0.012 * math.sin(a * 11)) * min(1.0, u * 1.06)
            q = Vector((1.16 * r * math.cos(a), 0, 0.86 * r * math.sin(a)))
            lump = 0.008 * float(noise(np.array([[q.x * 5, 0.3, q.z * 5]]), 30)[0])
            q.y = -0.012 + 0.042 * math.sqrt(max(0.0, 1 - u ** 7)) + lump * (1 - u ** 5)
            row.append(bm.verts.new(q + mid) if i else None)
        rows.append(row)
    top = bm.verts.new(mid + Vector((0, 0.03, 0)))
    for j in range(seg):
        n = (j + 1) % seg
        bm.faces.new((top, rows[1][n], rows[1][j]))
        for i in range(1, rings):
            bm.faces.new((rows[i][j], rows[i][n], rows[i + 1][n], rows[i + 1][j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.normal_update()
    if sum(f.normal.y for f in bm.faces) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    p.add(front_only(bm, z=-0.3, y=-1), tone=dirt(17))
with k.part("pots", "own", smooth=60) as p:
    for px, pz, s in ((0.84, FRONT + 0.12, 1.0), (-0.86, FRONT + 0.1, 0.82)):
        p.lathe([(0.0, 0.012), (0.062 * s, 0.012), (0.066 * s, 0.02), (0.082 * s, 0.105 * s), (0.094 * s, 0.107 * s), (0.095 * s, 0.135 * s), (0.082 * s, 0.137 * s), (0.076 * s, 0.11 * s), (0.0, 0.11 * s)], (px, 0.01, pz), seg=32)


def bush(px, py, pz, r, seed):
    return lambda p: ball(p, (px, py, pz), r) - 0.007 * noise(p * 9, seed) - handmade(p, 0.004, 0.003, seed)


with k.part("bushes", "own", smooth=180) as p:
    p.add(mesh(bush(0.84, 0.275, FRONT + 0.12, 0.135, 41), (0.66, 0.1, FRONT - 0.06), (1.02, 0.46, FRONT + 0.3), 0.029), tone=dirt(3))
    p.add(mesh(bush(-0.86, 0.225, FRONT + 0.1, 0.108, 47), (-1.02, 0.08, FRONT - 0.05), (-0.7, 0.38, FRONT + 0.25), 0.028), tone=dirt(5))

# ---------------------------------------------------------------------------
# every stitch that stays where it is
# ---------------------------------------------------------------------------
with k.part("stitches_dark", "own", smooth=180) as p:
    s = Sewing()
    # down both front corners and along the foot of the wall
    for sx in (-1, 1):
        s.run([on_wall(sx * (W / 2 - 0.085), v) for v in np.linspace(0.09, 0.9, 12)])
    s.run([on_wall(v, 0.075) for v in np.linspace(-0.66, dx - dw / 2 - 0.08, 14)])
    # round the hatch
    e = 0.085
    s.run([on_wall(HATCH[0] + sx * (HATCH[2] / 2 + e), v) for sx in (1,) for v in np.linspace(HATCH[1] - 0.12, HATCH[1] + HATCH[3] / 2 + 0.05, 6)])
    s.sew(p)
with k.part("stitches_light", "own", smooth=180) as p:
    s = Sewing()
    # round the sign and the door
    ring_ = rrect(SW - 0.06, SH - 0.06, 0.03, 4)
    s.run([on_board(SIGN[0] + a, SIGN[1] + b) for a, b in ring_ + ring_[:1]], long=0.03, gap=0.02, r=0.0045)
    r = (dw - IN) / 2 - 0.028
    arch = [Vector((dx - r, 0.05, FRONT - 0.006)), Vector((dx - r, dh - dw / 2, FRONT - 0.006))]
    arch += [Vector((dx - r * math.cos(a), dh - dw / 2 + r * math.sin(a), FRONT - 0.006)) for a in np.linspace(0.15, math.pi - 0.15, 12)]
    arch += [Vector((dx + r, dh - dw / 2, FRONT - 0.006)), Vector((dx + r, 0.05, FRONT - 0.006))]
    s.run(arch, long=0.03, gap=0.02, r=0.0042)
    s.sew(p)

k.export(rays=30, dist=0.24, floor=False, strength=1.05,
         skip=("bulb", "quilting", "stitches_dark", "stitches_light", "valance_stitches", "letters", "open", "string", "puff_0", "puff_1", "puff_2"))
