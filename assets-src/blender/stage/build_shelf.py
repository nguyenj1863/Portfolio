"""
Off the Clock: what a small personal collection stands on.

  blender --background --factory-startup --python assets-src/blender/stage/build_shelf.py

Three things take turns in the middle of the platform: records, a crème brûlée
and an island out of a game (that one is the windmill of the Roblox scene, as it
is). All of them have stands of the same satin silver, as slim as they can be.
Each is made in its own frame, standing on y = 0, and the scene decides where it
goes and how large (src/lib/stage/scenes/shelf.places.ts).

  stands              the two for whatever is waiting at the sides
  rack, ledge         eight record sleeves, each a step higher; one in front
                      (the same numbers are in music.flight.ts)
  easel               holds the dish out to the viewer
  plate               the dish's own pivot, tipped forward
    dish              the homepage's ramekin, cut low
    sugar             its caramel (the runtime's own material)
  mount               a rod that holds the spoon upright, as museums do
  spoon               pivot at its neck, its bowl up and facing the viewer
  mast                a rod for the island
"""
import math
import os
import sys

import bmesh
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402
from kit import Kit, fillet  # noqa: E402
from mathutils import Matrix  # noqa: E402

k = Kit("shelf")

# ---------------------------------------------------------------------------
# where things wait: a disc on a rod
# ---------------------------------------------------------------------------
SIDE, TOP = (1.2, -0.5), 0.52


def foot(p, r, at=(0, 0), h=0.013):
    """A thin round plate on the platform, its upper edge turned."""
    p.lathe([(0.0, h), (r - 0.012, h), (r - 0.005, h - 0.0015), (r, h - 0.006), (r, 0.0)], (at[0], 0, at[1]), seg=72)


with k.part("stands", "silver", smooth=34) as p:
    for s in (-1, 1):
        x, z = s * SIDE[0], SIDE[1]
        foot(p, 0.125, (x, z))
        p.cyl(0.0085, TOP - 0.02, (x, TOP / 2, z), bevel=0, seg=20)
        p.lathe([(0.0, TOP), (0.163, TOP), (0.168, TOP - 0.0015), (0.17, TOP - 0.005), (0.168, TOP - 0.0085), (0.05, TOP - 0.012), (0.018, TOP - 0.022), (0.0085, TOP - 0.05)], (x, 0, z), seg=80)

# ---------------------------------------------------------------------------
# the records' rack: two ribs with a slot for each sleeve, and three rods
# ---------------------------------------------------------------------------
THICK, SLOTS = 0.0152, 8
FY, FZ, DY, DZ, LEAN = 0.05, 0.25, 0.07, -0.062, math.radians(12)
RIB = 0.3


def notch(z, y, lean, deep, wide=THICK + 0.007):
    """The corners of a slot from the front to the back, as the outline of a plate across x sees them: (-z, y)."""
    n = (math.cos(lean), math.sin(lean))
    up = (-math.sin(lean), math.cos(lean))
    w = wide / 2
    a = (z + n[0] * w + up[0] * deep, y + n[1] * w + up[1] * deep)
    b = (z + n[0] * w, y + n[1] * w)
    c = (z - n[0] * w, y - n[1] * w)
    d = (z - n[0] * w + up[0] * deep, y - n[1] * w + up[1] * deep)
    return [(-q[0], q[1]) for q in (a, b, c, d)]


with k.part("rack", "silver", smooth=34) as p:
    feet = [(FZ + i * DZ, FY + i * DY) for i in range(SLOTS)]
    z7, y7 = feet[-1]
    pts, rad = [(-(FZ + 0.05), 0.0), (-(FZ + 0.05), FY + 0.03)], [0.004, 0.02]
    for z, y in feet:
        pts += notch(z, y, LEAN, 0.05)
        rad += [0.004, 0.001, 0.001, 0.004]
    pts += [(-(z7 - 0.055), y7 + 0.03), (-(z7 - 0.055), 0.0)]
    rad += [0.02, 0.004]
    hole = [(-(FZ - 0.055), 0.036), (-(z7 - 0.022), 0.036), (-(z7 - 0.022), y7 - 0.052)]
    for s in (-1, 1):
        p.plate(fillet(pts, rad, 3), 0.011, (s * RIB, 0, 0), "x", bevel=0.0022, holes=[list(reversed(fillet(hole, 0.016, 4)))], bseg=1)
    for z, y in ((FZ + 0.03, 0.022), (z7 - 0.038, 0.022), (z7 - 0.038, y7 - 0.02)):
        p.cyl(0.0075, 2 * RIB, (0, y, z), "x", bevel=0, seg=16)

# the one in front: two fins with one slot each
LY, LLEAN = 0.105, math.radians(8)
with k.part("ledge", "silver", smooth=34) as p:
    pts = [(-0.05, 0.0), (-0.036, LY + 0.022)] + notch(0.0, LY, LLEAN, 0.05) + [(0.024, LY + 0.04), (0.21, 0.0)]
    rad = [0.004, 0.012, 0.004, 0.001, 0.001, 0.004, 0.02, 0.004]
    for s in (-1, 1):
        p.plate(fillet(pts, rad, 3), 0.011, (s * 0.2, 0, 0), "x", bevel=0.0022, bseg=1)
    for z, y in ((0.02, 0.022), (-0.165, 0.012)):
        p.cyl(0.0065, 0.4, (0, y, z), "x", bevel=0, seg=14)

# ---------------------------------------------------------------------------
# the dish: the homepage's ramekin (build_dessert.py), cut low; the same flutes, the same band
# ---------------------------------------------------------------------------
R, H, INNER = 0.66, 0.19, 0.592
SUGAR = 0.142
TIP = 42
MID = (0, 0.66, -0.02)

k.pivot("plate", at=MID, rot=(TIP, 0, 0))
with k.part("dish", "china", parent="plate", smooth=40) as p:
    base = R * 0.88
    prof = [(0.0, 0.012), (base * 0.9, 0.012), (base * 0.93, 0.0), (base * 0.97, 0.0), (base, 0.014)]
    prof += lib.densify([(base + 0.003, 0.022), (R * 0.962, H * 0.6)], 0.032)
    prof += [(R * 0.968, H * 0.64), (R * 0.988, H * 0.67), (R * 0.995, H * 0.72), (R, H * 0.9)]
    prof += [(R * 0.998, H * 0.955), (R * 0.985, H * 0.99), (R * 0.965, H), (R * 0.942, H * 0.99), (R * 0.922, H * 0.955), (R * 0.908, H * 0.84), (R * 0.895, H * 0.68)]
    bm = lib.lathe(prof, 144)
    for v in bm.verts:
        r, z = math.hypot(v.co.x, v.co.y), v.co.z
        if z < 0.018 or z > H * 0.63 or r < base * 0.985:
            continue
        a = math.atan2(v.co.y, v.co.x)
        rib = abs(math.cos(a * 18)) ** 0.7
        ends = min(1.0, (z - 0.018) / 0.025) * min(1.0, (H * 0.63 - z) / 0.022)
        s = 1.0 - 0.021 * (1 - rib) * ends
        v.co.x *= s
        v.co.y *= s
    p.add(bm, base=Matrix.Rotation(-math.pi / 2, 4, "X"))


def hash3(i, j, l, seed):
    h = (i * 374761393 + j * 668265263 + l * 2147483647 + seed * 1274126177) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFF) / 65535.0


def noise(q, seed):
    q = np.asarray(q, dtype=np.float64)
    c = np.floor(q).astype(np.int64)
    f = q - c
    f = f * f * f * (f * (f * 6 - 15) + 10)
    out = 0
    for dx in (0, 1):
        for dz in (0, 1):
            w = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dz else 1 - f[:, 1])
            out = out + w * hash3(c[:, 0] + dx, 0 * c[:, 0], c[:, 1] + dz, seed)
    return out * 2 - 1


with k.part("sugar", "own", pivot=(0, SUGAR, 0), parent="plate", smooth=180) as p:
    bm = bmesh.new()
    rings, seg = 20, 76
    rr = [INNER * (i / rings) ** 0.9 for i in range(1, rings + 1)]
    xz = np.array([(0.0, 0.0)] + [(r * math.cos(2 * math.pi * (j + 0.5 * (i % 2)) / seg), r * math.sin(2 * math.pi * (j + 0.5 * (i % 2)) / seg)) for i, r in enumerate(rr) for j in range(seg)])
    r = np.hypot(xz[:, 0], xz[:, 1])
    u = np.clip((r / INNER - 0.86) / 0.14, 0, 1)
    h = noise(xz * 5.5, 3) * 0.008 + noise(xz * 11, 4) * 0.004 + 0.018 * u * u * (3 - 2 * u)
    vs = [bm.verts.new((x, y, z)) for (x, z), y in zip(xz, h)]
    for j in range(seg):
        bm.faces.new((vs[0], vs[1 + (j + 1) % seg], vs[1 + j]))
    for i in range(rings - 1):
        for j in range(seg):
            a, b = 1 + i * seg + j, 1 + i * seg + (j + 1) % seg
            c, d = a + seg, b + seg
            # (every other ring is half a step on)
            if i % 2 == 0:
                bm.faces.new((vs[a], vs[b], vs[c]))
                bm.faces.new((vs[b], vs[d], vs[c]))
            else:
                bm.faces.new((vs[a], vs[d], vs[c]))
                bm.faces.new((vs[a], vs[b], vs[d]))
    bm.normal_update()
    if sum(f.normal.y for f in bm.faces) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    p.add(bm)

# what holds it: a foot, a stem that leans back a little, a small plate under the dish and two hooks for its lower edge
t = math.radians(TIP)
UP, DOWN = np.array([0, math.cos(t), math.sin(t)]), np.array([0, -math.sin(t), math.cos(t)])
C = np.array(MID, dtype=float)
with k.part("easel", "silver", smooth=34) as p:
    foot(p, 0.27, (0, -0.1))
    at = C - UP * 0.012
    p.tube([(0, 0.01, -0.1), (0, 0.3, -0.105), tuple(at - UP * 0.1), tuple(at)], 0.0125, seg=16, samples=26)
    p.cyl(0.21, 0.012, tuple(at + UP * 0.004), axis=tuple(UP), bevel=0.003, seg=64)
    for s in (-1, 1):
        a = math.radians(24) * s
        side = np.array([1.0, 0, 0])
        way = side * math.sin(a) + DOWN * math.cos(a)
        pts = [at + UP * 0.002 + way * 0.17, at + UP * -0.004 + way * 0.45, at + UP * 0.002 + way * 0.66, at + UP * 0.06 + way * 0.705, at + UP * 0.17 + way * 0.7, at + UP * 0.222 + way * 0.672, at + UP * 0.222 + way * 0.635]
        p.tube([tuple(q) for q in pts], 0.0085, seg=12, samples=36)
        p.ball(0.0115, tuple(pts[-1]), seg=14)

# ---------------------------------------------------------------------------
# the spoon: its bowl up, facing the viewer; the pivot is at its neck
# ---------------------------------------------------------------------------
LONG, NECK = 1.16, 0.7
SPOON = (0.86, 0.72, 0.02)


def spoon():
    """A grid along the spoon and across it, a front and a back, sewn together at the edge."""
    nv = 10
    bm = bmesh.new()
    sides = [[], []]
    # from the end of the handle to the tip of the bowl, closer together where the outline turns
    n0, n1 = 22, 30
    ys = [NECK * LONG * (i / n0) ** 1.35 for i in range(n0)]
    ys += [NECK * LONG + (1 - NECK) * LONG * 0.5 * (1 - math.cos(math.pi * i / n1)) for i in range(n1 + 1)]
    nu = len(ys) - 1
    for y in ys:
        b = (y - NECK * LONG) / ((1 - NECK) * LONG)
        if b <= 0:
            q = y / (NECK * LONG)
            # the handle: broad and round at its end, slender at the neck
            w = 0.047 - 0.027 * min(1, q / 0.75) ** 0.8
            w *= math.sqrt(max(0.0, 1 - max(0.0, 1 - q / 0.055) ** 2)) or 0.02
            deep, th = 0.0, 0.0085 + 0.006 * max(0.0, (q - 0.4) / 0.6)
            z = 0.055 * math.sin(math.pi * min(1, q * 0.9)) * (1 - 0.4 * q)
        else:
            # the bowl: an egg, wider toward the neck
            e = 2 * b - 1
            w = 0.142 * math.sqrt(max(0.0, 1 - e * e)) * (1 - 0.12 * e)
            w = max(w, 0.02 * (1 - b) ** 6 if b < 0.5 else 0.0)
            deep, th = 0.075 * (1 - e * e) ** 0.8, 0.0075 + 0.007 * (1 - min(1, b / 0.12))
            z = 0.055 * math.sin(math.pi * 0.9) * 0.6 * (1 - min(1, b / 0.3)) ** 2
        for f, row in enumerate(sides):
            line = []
            for j in range(nv + 1):
                v = 2 * j / nv - 1
                x = w * math.sin(v * math.pi / 2)
                edge = 1 - (x / w) ** 2 if w > 1e-6 else 0
                hollow = -deep * edge
                body = th * math.sqrt(max(0.0, edge)) if b <= 0 else th * min(1.0, edge * 6) ** 0.5
                line.append(bm.verts.new((x, y - NECK * LONG, z + hollow + (body if f == 0 else -body) * 0.5)))
            row.append(line)
    for f, row in enumerate(sides):
        for i in range(nu):
            for j in range(nv):
                q = [row[i][j], row[i][j + 1], row[i + 1][j + 1], row[i + 1][j]]
                bm.faces.new(q if f == 0 else q[::-1])
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=2e-5)
    gone = [f for f in bm.faces if f.calc_area() < 1e-10]
    bmesh.ops.delete(bm, geom=gone, context="FACES")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


with k.part("spoon", "silver", pivot=SPOON, smooth=60) as p:
    p.add(spoon())

# the rod behind it, with a foot and two prongs that hold it at the neck
with k.part("mount", "silver", smooth=34) as p:
    x, y, z = SPOON
    foot(p, 0.09, (x, z - 0.03))
    p.cyl(0.006, y - 0.1, (x, (y - 0.1) / 2 + 0.005, z - 0.03), bevel=0, seg=14)
    for s in (-1, 1):
        p.tube([(x, y - 0.1, z - 0.03), (x + s * 0.016, y - 0.085, z - 0.02), (x + s * 0.031, y - 0.07, z + 0.012), (x + s * 0.02, y - 0.062, z + 0.045)], 0.0042, seg=8, samples=14)
    # and a rest for the end of its handle
    p.box((0.06, 0.008, 0.05), (x, 0.035, z - 0.004), r=0.003, seg=2)

# ---------------------------------------------------------------------------
# the island's rod: up into the tip of its rock (the island's own frame, raised by RAISED: shelf.places.ts)
# ---------------------------------------------------------------------------
with k.part("mast", "silver", smooth=34) as p:
    foot(p, 0.24, (0.31, -0.163))
    p.cyl(0.0125, 0.42, (0.31, 0.215, -0.163), bevel=0, seg=20)
    p.lathe([(0.0125, 0.05), (0.018, 0.02), (0.045, 0.0125)], (0.31, 0, -0.163), seg=32)

k.export(dist=0.16, apart=[("rack", "ledge"), ("dish", "sugar", "easel", "spoon", "mount"), ("mast",)])
