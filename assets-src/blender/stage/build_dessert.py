"""
The homepage: a crème brûlée with a seal of whipped cream on it.

  blender --background --factory-startup --python assets-src/blender/stage/build_dessert.py

Modelled after the dessert in John's reference video (a white fluted ramekin,
burnt sugar, a spoonful of cream with a face, an upright strawberry). The seal
is a real shape of cream: a field of soft lumps found by following rays inward,
folded the way cream folds, with a calmer place where the face is.

  ramekin      glazed, fluted under a plain band
  caramel      the sugar's surface; its colour and its cracks are the runtime's
  seal         body, flippers and tail in one; pivot on the sugar under it
    eye_l/r    beads; the runtime paints the lids on them
    nose, muzzle, freckles, spots over the eyes, whiskers
  berry        with seeds and leaves; pivot where it stands
  spoon        pivot where it lies on the rim; the bowl points to -x
"""
import math
import os
import sys

import bmesh
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402
from kit import Kit  # noqa: E402
from mathutils import Vector  # noqa: E402
from mathutils.bvhtree import BVHTree  # noqa: E402

R, H = 0.66, 0.6
SUGAR = 0.545          # how high the sugar lies
INNER = 0.592          # and how far it reaches
SEAL = (0.05, SUGAR, -0.12)

k = Kit("dessert")


# ---------------------------------------------------------------------------
# noise on arrays
# ---------------------------------------------------------------------------
def hash3(i, j, l, seed):
    h = (i * 374761393 + j * 668265263 + l * 2147483647 + seed * 1274126177) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFF) / 65535.0


def noise(p, seed=0):
    """Smooth value noise, -1..1."""
    p = np.asarray(p, dtype=np.float64)
    c = np.floor(p).astype(np.int64)
    f = p - c
    f = f * f * f * (f * (f * 6 - 15) + 10)
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                out = out + w * hash3(c[:, 0] + dx, c[:, 1] + dy, c[:, 2] + dz, seed)
    return out * 2 - 1


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------------------
# the ramekin
# ---------------------------------------------------------------------------
with k.part("ramekin", "china", smooth=40) as p:
    foot = R * 0.845
    prof = [(0.0, 0.016), (foot * 0.86, 0.016), (foot * 0.9, 0.0), (foot * 0.955, 0.0), (foot, 0.022)]
    prof += lib.densify([(foot + 0.003, 0.034), (R * 0.952, H * 0.765)], 0.03)
    # the band under the rim stands out a little
    prof += [(R * 0.96, H * 0.785), (R * 0.985, H * 0.8), (R * 0.992, H * 0.82)]
    prof += lib.densify([(R * 0.993, H * 0.83), (R, H * 0.955)], 0.04)
    prof += [(R * 0.998, H * 0.982), (R * 0.985, H * 0.997), (R * 0.965, H), (R * 0.942, H * 0.994), (R * 0.922, H * 0.978), (R * 0.914, H * 0.95)]
    prof += lib.densify([(R * 0.912, H * 0.93), (R * 0.895, H * 0.8)], 0.05)
    prof += [(0.0, H * 0.8)]
    bm = lib.lathe(prof, 192)
    for v in bm.verts:
        r, z = math.hypot(v.co.x, v.co.y), v.co.z
        if z < 0.03 or z > H * 0.79 or r < foot * 0.98:
            continue
        a = math.atan2(v.co.y, v.co.x)
        # flutes: round ribs with narrow valleys between, soft at both ends
        rib = abs(math.cos(a * 24)) ** 0.7
        ends = min(1.0, (z - 0.03) / 0.05) * min(1.0, (H * 0.79 - z) / 0.045)
        s = 1.0 - 0.021 * (1 - rib) * ends
        v.co.x *= s
        v.co.y *= s
    from mathutils import Matrix
    p.add(bm, base=Matrix.Rotation(-math.pi / 2, 4, "X"))


# ---------------------------------------------------------------------------
# the sugar
# ---------------------------------------------------------------------------
def sugar_h(x, z):
    q = np.stack([x, np.zeros_like(x), z], 1)
    r = np.hypot(x, z)
    h = noise(q * 5.5, 3) * 0.0075 + noise(q * 13, 4) * 0.0042 + np.maximum(0, noise(q * 27, 5)) * 0.0045
    # it has crept up the wall while it was hot, and sank where it was burnt most
    h += 0.02 * smooth(r, INNER * 0.86, INNER * 1.0) - 0.012 * np.exp(-((x - 0.03) ** 2 + (z - 0.12) ** 2) / 0.07)
    return h


with k.part("caramel", "own", pivot=(0, SUGAR, 0), smooth=180) as p:
    bm = bmesh.new()
    rings, seg = 46, 120
    rr = [INNER * (i / rings) ** 0.92 for i in range(1, rings + 1)]
    pts = [(0.0, 0.0)] + [(r * math.cos(2 * math.pi * (j + 0.5 * (i % 2)) / seg), r * math.sin(2 * math.pi * (j + 0.5 * (i % 2)) / seg)) for i, r in enumerate(rr) for j in range(seg)]
    xy = np.array(pts)
    hh = sugar_h(xy[:, 0], xy[:, 1])
    vs = [bm.verts.new((x, h, z)) for (x, z), h in zip(pts, hh)]
    for j in range(seg):
        bm.faces.new((vs[0], vs[1 + (j + 1) % seg], vs[1 + j]))
    for i in range(rings - 1):
        for j in range(seg):
            a, b = 1 + i * seg + j, 1 + i * seg + (j + 1) % seg
            c, d = 1 + (i + 1) * seg + j, 1 + (i + 1) * seg + (j + 1) % seg
            if i % 2 == 0:
                bm.faces.new((vs[a], vs[b], vs[c]))
                bm.faces.new((vs[b], vs[d], vs[c]))
            else:
                bm.faces.new((vs[a], vs[d], vs[c]))
                bm.faces.new((vs[a], vs[b], vs[d]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.normal_update()
    if sum(f.normal.y for f in bm.faces) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    p.add(bm)


# ---------------------------------------------------------------------------
# the seal
# ---------------------------------------------------------------------------
def ell(p, c, r, yaw=0.0, roll=0.0):
    """Distance to an ellipsoid, near enough."""
    q = p - np.array(c)
    if yaw:
        s, co = math.sin(yaw), math.cos(yaw)
        q = np.stack([co * q[:, 0] - s * q[:, 2], q[:, 1], s * q[:, 0] + co * q[:, 2]], 1)
    if roll:
        s, co = math.sin(roll), math.cos(roll)
        q = np.stack([co * q[:, 0] + s * q[:, 1], -s * q[:, 0] + co * q[:, 1], q[:, 2]], 1)
    r = np.array(r)
    k0 = np.linalg.norm(q / r, axis=1)
    k1 = np.linalg.norm(q / (r * r), axis=1)
    return np.where(k1 > 1e-9, k0 * (k0 - 1) / np.maximum(k1, 1e-9), -np.min(r))


def join(a, b, w):
    h = np.clip(0.5 + 0.5 * (b - a) / w, 0, 1)
    return b * (1 - h) + a * h - w * h * (1 - h)


def body(p):
    d = ell(p, (0.0, 0.226, -0.025), (0.322, 0.252, 0.3))
    d = join(d, ell(p, (0.0, 0.1, -0.01), (0.292, 0.112, 0.28)), 0.07)          # it has settled, but it still stands
    d = join(d, ell(p, (-0.012, 0.405, -0.055), (0.205, 0.092, 0.19)), 0.09)    # the crown
    d = join(d, ell(p, (-0.052, 0.496, -0.088), (0.05, 0.036, 0.046), roll=-0.5), 0.045)  # where the spoon let go
    d = join(d, ell(p, (-0.1, 0.19, 0.2), (0.116, 0.092, 0.092)), 0.07)         # cheeks
    d = join(d, ell(p, (0.104, 0.194, 0.192), (0.114, 0.094, 0.092)), 0.07)
    d = join(d, ell(p, (-0.312, 0.05, 0.152), (0.104, 0.043, 0.06), yaw=0.62, roll=0.22), 0.03)   # flippers
    d = join(d, ell(p, (0.318, 0.046, 0.128), (0.1, 0.041, 0.058), yaw=-0.5, roll=-0.16), 0.03)
    d = join(d, ell(p, (0.0, 0.07, -0.29), (0.115, 0.066, 0.12)), 0.07)         # the tail
    d = join(d, ell(p, (-0.068, 0.062, -0.392), (0.078, 0.034, 0.06), yaw=0.6, roll=0.12), 0.03)
    d = join(d, ell(p, (0.076, 0.058, -0.386), (0.074, 0.034, 0.058), yaw=-0.7, roll=-0.12), 0.03)
    return d


def folds(p):
    """How far the cream stands out from its plain shape."""
    warp = noise(p * 4.1 + 5.2, 21)
    ang = np.arctan2(p[:, 0], p[:, 2])
    # it was laid on turning, so its folds climb round it, and break off where the spoon lifted
    phase = p[:, 1] * 84.0 + ang * 1.0 + warp * 6.2 + noise(p * 10.0, 22) * 2.2
    fold = np.abs(np.sin(phase * 0.5)) ** 0.75
    strong = smooth(noise(p * 5.2 + 9.1, 23), -0.75, 0.35)
    # small lumps, wider than they are high, with creases between them
    lumps = np.abs(noise(p * np.array([10.5, 19.0, 10.5]) + 2.7, 24)) ** 0.8
    big = noise(p * 3.4, 25) * 0.017
    face = np.exp(-((p[:, 0] / 0.19) ** 2 + ((p[:, 1] - 0.255) / 0.112) ** 2) ** 2) * (p[:, 2] > 0)
    low = smooth(p[:, 1], 0.0, 0.05)
    h = (fold - 0.6) * 0.021 * (0.25 + 0.75 * strong) + (lumps - 0.3) * 0.027 * (1.1 - 0.5 * strong)
    crease = np.minimum(fold + (1 - strong) * 0.5, lumps * 2.4)
    return (h * (1 - 0.86 * face) + big * (1 - 0.5 * face)) * (0.4 + 0.6 * low), crease, 1 - 0.9 * face


bm = bmesh.new()
bmesh.ops.create_cube(bm, size=2.0)
bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=57, use_grid_fill=True)
bm.verts.ensure_lookup_table()
n = len(bm.verts)
dirs = np.array([v.co[:] for v in bm.verts])
# corners of a cube bunch up on a sphere: spread them first
dirs = np.tan(dirs * math.pi / 4)
dirs /= np.linalg.norm(dirs, axis=1)[:, None]
C = np.array([0.0, 0.19, 0.0])
t = np.full(n, 0.85)
for _ in range(90):
    d = body(C + dirs * t[:, None])
    t -= np.clip(d, -0.02, 0.2) * 0.8
at = C + dirs * t[:, None]
eps = 1e-3
grad = np.stack([body(at + np.eye(3)[i] * eps) - body(at - np.eye(3)[i] * eps) for i in range(3)], 1)
grad /= np.linalg.norm(grad, axis=1)[:, None]
h, fold, strong = folds(at)
at = at + grad * h[:, None]
# flat where it lies, a little sunk in
at[:, 1] = np.maximum(at[:, 1], -0.012)
for v, q in zip(bm.verts, at):
    v.co = q
# a crease holds less light than its walls would say
shade = 1.0 - 0.2 * strong * (1 - smooth(fold, 0.0, 0.5))
order = {tuple(np.round(q, 6)): float(s) for q, s in zip(at, shade)}
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
bm.normal_update()
if sum((f.calc_center_median() - Vector(C)).dot(f.normal) for f in bm.faces) < 0:
    bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
tree = BVHTree.FromBMesh(bm)


def on(x, y):
    """The cream's surface in front of a point of the face, and how it lies."""
    hit, nrm, _, _ = tree.ray_cast(Vector((x, y, 2)), Vector((0, 0, -1)))
    return hit, nrm


def tone_at(co):
    return order.get(tuple(np.round((co.x, co.y, co.z), 6)), 1.0)


with k.part("seal", "own", pivot=SEAL, smooth=180) as p:
    p.add(bm, tone=tone_at)

EYES = {"l": (-0.112, 0.288), "r": (0.114, 0.284)}
for side, (x, y) in EYES.items():
    hit, nrm = on(x, y)
    c = hit - nrm * 0.0125
    out = math.degrees(math.atan2(nrm.x, nrm.z)) * 0.7
    up = -math.degrees(math.asin(max(-1, min(1, nrm.y)))) * 0.6
    with k.part(f"eye_{side}", "own", pivot=tuple(c), parent="seal", smooth=180, yaw=out, pitch=up, half=[0.036, 0.041, 0.02]) as p:
        p.ball(1.0, seg=26, squash=(0.036, 0.041, 0.02))
nose, nn = on(0.003, 0.247)
with k.part("nose", "bead", pivot=tuple(nose), parent="seal", smooth=180) as p:
    p.ball(1.0, seg=20, squash=(0.0205, 0.0142, 0.0125), at=(0, 0.0, 0.007))

MX, MY, MR = 0.037, 0.219, (0.04, 0.0285, 0.0205)
with k.part("muzzle", "own", pivot=(0, 0, 0), parent="seal", smooth=180) as p:
    for sx, dy in ((-1, 0.0), (1, 0.002)):
        hit, nrm = on(sx * MX + 0.003, MY + dy)
        p.ball(1.0, at=tuple(hit - nrm * 0.004), seg=22, squash=MR)



def bump(sx, u, v):
    """A point on one half of the muzzle."""
    hit, nrm = on(sx * MX + 0.003, MY)
    c = hit - nrm * 0.004
    z = math.sqrt(max(0.0, 1 - u * u - v * v))
    return Vector((c.x + u * MR[0], c.y + v * MR[1], c.z + z * MR[2]))


with k.part("freckles", "bead", parent="seal", smooth=180) as p:
    for sx in (-1, 1):
        for u, v in ((0.42 * sx, 0.18), (0.1 * sx, -0.3), (0.62 * sx, -0.32), (0.2 * sx, 0.42)):
            p.ball(1.0, at=tuple(bump(sx, u, v)), seg=8, squash=(0.0038, 0.0038, 0.0018))
with k.part("spots", "spot", parent="seal", smooth=180) as p:
    # the two over the eyes
    for x, y, r in ((-0.058, 0.362, 0.0108), (0.062, 0.356, 0.0102)):
        hit, _ = on(x, y)
        p.ball(1.0, at=tuple(hit), seg=12, squash=(r, r * 0.86, 0.003))

with k.part("whiskers", "hair", parent="seal", smooth=180) as p:
    for sx in (-1, 1):
        for i, (rise, long) in enumerate(((0.3, 0.088), (0.02, 0.1), (-0.28, 0.084))):
            a = bump(sx, 0.7 * sx, 0.3 - 0.3 * i)
            d = Vector((sx * 0.9, rise * 0.55, 0.42))
            b = a + d.normalized() * long * 0.55
            c = a + Vector((sx * 0.96, rise * 0.7, 0.18)).normalized() * long + Vector((0, -0.012, 0))
            p.tube([a, b, c], 0.0016, seg=5, samples=9, taper=lambda t: 1 - 0.62 * t)


# ---------------------------------------------------------------------------
# the strawberry
# ---------------------------------------------------------------------------
BERRY = (-0.345, SUGAR + 0.012, -0.26)
BH, BR = 0.37, 0.163


def berry_r(u):
    """Its outline, from the tip (0) to under the leaves (1)."""
    return BR * (math.sin(math.pi * min(1.0, u * 0.62 + 0.0)) ** 0.62 if u < 0.8 else 1) * (1.0 if u < 0.62 else 1 - 0.55 * ((u - 0.62) / 0.38) ** 2.4)


seeds = []
golden = math.pi * (3 - math.sqrt(5))
rows = 13
for r in range(1, rows):
    u = 0.06 + 0.86 * r / rows
    m = max(3, int(round(2 * math.pi * berry_r(u) / 0.066)))
    for j in range(m):
        seeds.append((u, 2 * math.pi * (j + 0.5 * (r % 2)) / m + 0.12 * math.sin(r * 2.4)))

with k.part("berry", "berry", pivot=BERRY, smooth=180) as p:
    prof = [(0.0, 0.0)] + [(max(0.004, berry_r(i / 44)), BH * (i / 44) ** 1.02) for i in range(1, 45)] + [(0.0, BH * 0.965)]
    bm = lib.lathe(prof, 84)
    pits = np.array([(berry_r(u) * math.cos(a), berry_r(u) * math.sin(a), BH * u ** 1.02) for u, a in seeds])
    for v in bm.verts:
        q = np.array(v.co[:])
        rad = math.hypot(q[0], q[1])
        if rad < 0.01:
            continue
        d = np.min(np.linalg.norm(pits - q, axis=1))
        a = math.atan2(q[1], q[0])
        s = 1 + 0.022 * math.cos(3 * a + 0.7) + 0.012 * math.sin(5 * a + q[2] * 9)
        s -= 0.05 * math.exp(-(d / 0.0135) ** 2)
        v.co.x *= s
        v.co.y *= s
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    p.add(bm, base=Matrix.Rotation(-math.pi / 2, 4, "X"))

with k.part("seeds", "seed", parent="berry", smooth=180) as p:
    for u, a in seeds:
        r0, r1 = berry_r(u - 0.02), berry_r(u + 0.02)
        s = 1 + 0.022 * math.cos(3 * a + 0.7) + 0.012 * math.sin(5 * a + BH * u * 9) - 0.038
        r = berry_r(u) * s
        slope = math.atan2(r1 - r0, 0.04 * BH)
        bm = lib.uv_sphere(1.0, 8, 6)
        bmesh.ops.scale(bm, vec=Vector((0.0052, 0.0096, 0.0036)), verts=bm.verts)
        # lathe angles run against the runtime's
        rot = Matrix.Rotation(math.pi / 2 + a, 4, "Y") @ Matrix.Rotation(slope, 4, "X")
        lib.xform(bm, Matrix.Translation(Vector((r * math.cos(a), BH * u ** 1.02, -r * math.sin(a)))) @ rot)
        p.add(bm)

with k.part("leaves", "leaf", pivot=(0, BH * 0.955, 0), parent="berry", smooth=180) as p:
    for i in range(8):
        a = 2 * math.pi * i / 8 + 0.17 * math.sin(i * 2.7)
        long = 0.132 + 0.024 * math.sin(i * 1.9 + 0.6)
        lift = 0.045 + 0.034 * math.sin(i * 2.3)
        bm = bmesh.new()
        nu, nv = 9, 4
        grid = []
        for u in range(nu + 1):
            t0 = u / nu
            w = 0.043 * math.sin(math.pi * (0.1 + 0.9 * t0) ** 0.86) * (1.0 if t0 < 1 else 0)
            # out over the fruit's shoulder, then up
            x = long * t0
            y = -0.012 * math.sin(math.pi * min(1, t0 * 1.3)) + lift * t0 ** 2.6
            row = []
            for v in range(nv + 1):
                s = v / nv * 2 - 1
                row.append(bm.verts.new((x, y + 0.016 * s * s * (0.5 + t0), w * s)))
            grid.append(row)
        for u in range(nu):
            for v in range(nv):
                bm.faces.new((grid[u][v], grid[u][v + 1], grid[u + 1][v + 1], grid[u + 1][v]))
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-4)
        g = bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.0045)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        lib.xform(bm, Matrix.Rotation(a, 4, "Y"))
        p.add(bm)
    p.tube([(0, 0.0, 0), (0.004, 0.035, 0.002), (0.016, 0.07, 0.006)], 0.0085, seg=10, samples=8, taper=lambda t: 1 - 0.25 * t)


# ---------------------------------------------------------------------------
# the spoon
# ---------------------------------------------------------------------------
LEN, BOWL = 1.0, 0.27
with k.part("spoon", "metal", pivot=(0.575, H + 0.016, 0.2), smooth=60, bowl=BOWL, reach=0.0) as p:
    # s runs from the bowl's tip to the end of the handle; x = 0 is where it lies on the rim
    X0 = -0.43
    bm = bmesh.new()
    nu, nv = 92, 14
    loops = []
    for i in range(nu + 1):
        s = i / nu
        x = s * LEN
        if x < BOWL:
            u = x / BOWL
            w = 0.082 * math.sqrt(max(0.0, 1 - (2 * (u ** 0.86) - 1) ** 2)) ** 0.92
            w = max(w, 0.013 * u ** 0.5) if u > 0.5 else w
            deep = 0.036 * math.sin(math.pi * u) ** 0.8
        else:
            u = (x - BOWL) / (LEN - BOWL)
            w = 0.0125 + 0.0175 * lib_s if (lib_s := max(0.0, min(1.0, (u - 0.45) / 0.5))) >= 0 else 0.0125
            w = 0.0128 + 0.0165 * (lib_s * lib_s * (3 - 2 * lib_s))
            if u > 0.955:
                w *= math.sqrt(max(0.0, 1 - ((u - 0.955) / 0.045) ** 2))
            deep = 0.0
        # the neck rises out of the bowl, the handle bows down again toward its end
        y = 0.0
        if x > BOWL * 0.8:
            v = (x - BOWL * 0.8) / (LEN - BOWL * 0.8)
            y = 0.05 * math.sin(math.pi * min(1, v * 1.25) * 0.5) - 0.03 * v * v
        thick = 0.0085 if x < BOWL else 0.0105 - 0.003 * (x - BOWL) / (LEN - BOWL)
        w = max(w, 0.0006)
        ring = []
        for j in range(nv + 1):
            c = j / nv * 2 - 1
            ring.append((x + X0, y - deep * (1 - abs(c) ** 2.2) + thick * 0.5 * (1 - c * c) * (0 if x < BOWL else 1), w * c))
        for j in range(nv - 1, 0, -1):
            c = j / nv * 2 - 1
            ring.append((x + X0, y - deep * (1 - abs(c) ** 2.2) - thick * (1 - c ** 6) ** 0.5, w * c * 0.985))
        loops.append([bm.verts.new(q) for q in ring])
    m = len(loops[0])
    for a, b in zip(loops, loops[1:]):
        for j in range(m):
            bm.faces.new((a[j], a[(j + 1) % m], b[(j + 1) % m], b[j]))
    bm.faces.new(loops[0])
    bm.faces.new(loops[-1])
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=2e-4)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.normal_update()
    p.add(bm)

# what catches the pointer: the sugar and what lies on it
with k.part("stand", "stand") as p:
    p.cyl(INNER, 0.07, (0, SUGAR, 0), bevel=0, seg=28)
with k.part("dish", "stand") as p:
    p.cyl(R, H, (0, H / 2, 0), bevel=0, seg=28)

k.export(rays=40, dist=0.2, skip=("eye_l", "eye_r", "whiskers", "freckles", "spots", "spoon"), floor=True)
