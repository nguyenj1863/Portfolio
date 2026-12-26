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
    mouth      a skin just over the cream; the runtime draws the line on it
    helm, helm_dark, helm_lamp   what it steers its arm with; plug is where the cable begins
  berry        with seeds and leaves; bitten and flesh are what is left of it after a bite (it takes the seeds
               inside `bites` along: three balls, as x, y, z, radius)
"""
import math
import os
import sys

import bmesh
import bpy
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

# the middle of the mouth, and how large the skin is that it is drawn on
MOUTH = (0.003, 0.172, 0.128, 0.066)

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

at, facing = on(MOUTH[0], MOUTH[1])
print("MOUTH", [round(c, 4) for c in at], [round(c, 3) for c in facing])
with k.part("mouth", "own", parent="seal", smooth=180, at=[at.x, at.y, at.z]) as p:
    # as wide as the two halves of the muzzle; it lies on the cream below them
    def skin(u, v, x, y):
        hit, nrm = on(MOUTH[0] + x, MOUTH[1] + y)
        q = hit + nrm * 0.0016
        return (q.x, q.y, q.z)

    p.sheet(MOUTH[2], MOUTH[3], nx=30, ny=16, bend=skin)


# ---------------------------------------------------------------------------
# the helmet: it is made to fit the seal, never the other way round
# ---------------------------------------------------------------------------
HC, HR = Vector((-0.004, 0.300, -0.045)), Vector((0.346, 0.268, 0.324))


def step(x, a, b):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def rim(a):
    """How low it comes: open over the face, down over the temples, a little lower at the nape. a: round the head, 0 in front."""
    t = abs(math.degrees(math.atan2(math.sin(a), math.cos(a))))
    y = 0.394 - 0.006 * math.cos(math.pi * min(t, 56) / 56)
    y += (0.272 - y) * step(t, 50, 82)
    return y + (0.250 - y) * step(t, 112, 160)


def shell(q, off=0.0):
    """A point of the shell pushed out along how it faces."""
    n = Vector(((q.x - HC.x) / HR.x ** 2, (q.y - HC.y) / HR.y ** 2, (q.z - HC.z) / HR.z ** 2)).normalized()
    return q + n * off, n


def round_at(a, y):
    """On the shell: so far round, so high."""
    f = math.sqrt(max(0.0, 1 - ((y - HC.y) / HR.y) ** 2))
    return Vector((HC.x + HR.x * f * math.sin(a), y, HC.z + HR.z * f * math.cos(a)))


def over_at(x, t):
    """On the shell: so far to the side, so far over it (0 on top, positive to the front)."""
    g = math.sqrt(max(0.0, 1 - (x / HR.x) ** 2))
    return Vector((HC.x + x, HC.y + HR.y * g * math.cos(t), HC.z + HR.z * g * math.sin(t)))


def azimuth(q):
    return math.atan2((q.x - HC.x) / HR.x, (q.z - HC.z) / HR.z)


def panel(p, at, nu, nv, off, depth, inset, tone=1.0):
    """A plate that follows the shell: at(u, v) is a point on it; its edges are broken by `inset` (m)."""
    span = (at(1, 0.5) - at(0, 0.5)).length, (at(0.5, 1) - at(0.5, 0)).length
    du, dv = min(0.4, inset / max(1e-4, span[0])), min(0.4, inset / max(1e-4, span[1]))
    bm = bmesh.new()

    def vert(i, j, edge, o):
        u, v = du + (1 - 2 * du) * i / nu, dv + (1 - 2 * dv) * j / nv
        if edge:
            u = 0.0 if i == 0 else 1.0 if i == nu else u
            v = 0.0 if j == 0 else 1.0 if j == nv else v
        return bm.verts.new(shell(at(u, v), o)[0])

    top = [[vert(i, j, False, off) for i in range(nu + 1)] for j in range(nv + 1)]
    for j in range(nv):
        for i in range(nu):
            bm.faces.new((top[j][i], top[j][i + 1], top[j + 1][i + 1], top[j + 1][i]))
    ring = [(i, 0) for i in range(nu)] + [(nu, j) for j in range(nv)] + [(i, nv) for i in range(nu, 0, -1)] + [(0, j) for j in range(nv, 0, -1)]
    rows = [[top[j][i] for i, j in ring], [vert(i, j, True, off - inset * 0.8) for i, j in ring], [vert(i, j, True, off - depth) for i, j in ring]]
    for a, b in zip(rows, rows[1:]):
        for i in range(len(ring)):
            q = (i + 1) % len(ring)
            bm.faces.new((a[i], b[i], b[q], a[q]))
    bm.normal_update()
    mid = top[nv // 2][nu // 2]
    if mid.normal.dot(shell(mid.co)[1]) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    return p.add(bm, tone=tone)


BROW, NAPE, BAND, GAP = 53, 128, 0.050, 0.0042
# the round housings are let into the shell at its temples, where the brow ends (over the ears they would be headphones)
TEMPLE, HIGH = math.radians(62), 0.404


def housing(s):
    """Where one of them stands, which way it looks, and the frame of its lid (z out)."""
    at, way = shell(round_at(s * TEMPLE, HIGH), -0.014)
    return at, way, Matrix.Translation(at) @ way.to_track_quat("Z", "Y").to_matrix().to_4x4()


def brow_h(a):
    t = abs(math.degrees(a))
    return 0.066 - 0.024 * step(t, 18, BROW)


def nape_h(a):
    t = abs(math.degrees(a))
    return 0.088 * step(t, NAPE - 2, NAPE + 16)


def limit(x, way):
    """How far over the shell a plate may go at x before it meets the brow or the nape."""
    t = 0.0
    while t < math.pi:
        q = over_at(x, way * t)
        a = azimuth(q)
        deg = abs(math.degrees(a))
        low = rim(a) + (brow_h(a) + GAP if deg < BROW else 0.004) + (nape_h(a) + GAP if deg > NAPE - 2 else 0)
        if q.y <= low:
            return way * t
        t += 0.004
    return way * t


SIDE = 0.327
with k.part("helm", "silver", parent="seal", smooth=32) as p:
    for s in (-1, 1):
        xs = [BAND + GAP + (SIDE - BAND - GAP) * i / 40 for i in range(41)]
        ends = [(limit(s * x, -1), limit(s * x, 1)) for x in xs]

        def half(u, v):
            i = min(39, int(u * 40))
            f = u * 40 - i
            lo = ends[i][0] * (1 - f) + ends[i + 1][0] * f
            hi = ends[i][1] * (1 - f) + ends[i + 1][1] * f
            return over_at(s * (xs[i] * (1 - f) + xs[i + 1] * f), lo + (hi - lo) * v)

        panel(p, half, 14, 30, 0.0, 0.011, 0.0032)
        # what is behind the temples: a round housing with its lid let in
        at, way, _ = housing(s)
        prof = [(0.0, -0.02), (0.0665, -0.02), (0.0665, 0.0285), (0.0635, 0.0325), (0.0545, 0.0325), (0.0520, 0.030), (0.0520, 0.0235), (0.0315, 0.0235), (0.0315, 0.0315), (0.0285, 0.0345), (0.0175, 0.0345), (0.0160, 0.033), (0.0160, 0.0285), (0.0, 0.0285)]
        p.lathe(prof, at=tuple(at), axis=tuple(way), seg=56)
    # the band over the top, from the brow to the nape
    t0, t1 = limit(0.0, -1), limit(0.0, 1)
    panel(p, lambda u, v: over_at((u * 2 - 1) * (BAND - 0.012 * (1 - v)), t0 + (t1 - t0) * v), 6, 40, 0.0058, 0.016, 0.003)
    # the brow: one curved plate from temple to temple
    b = math.radians(BROW - 1.2)
    panel(p, lambda u, v: round_at((u * 2 - 1) * b, rim((u * 2 - 1) * b) + 0.004 + (brow_h((u * 2 - 1) * b) - 0.004) * v), 44, 6, 0.0115, 0.022, 0.0042)
    # the nape
    n0, n1 = math.radians(NAPE + 1), math.radians(360 - NAPE - 1)
    panel(p, lambda u, v: round_at(n0 + (n1 - n0) * u, rim(n0 + (n1 - n0) * u) + 0.004 + 0.080 * v), 26, 6, 0.0045, 0.015, 0.0036)
    # and the collar the cable leaves through
    PLUG, PN = shell(round_at(math.pi, 0.334), 0.0045)
    p.cyl(0.039, 0.02, PLUG + PN * 0.008, axis=tuple(PN), bevel=0.003, seg=40)

with k.part("helm_dark", "slate", parent="seal", smooth=34) as p:
    # what lies under the plates and shows between them
    bm = bmesh.new()
    na, ny = 88, 12
    rows = []
    for j in range(ny):
        row = []
        for i in range(na):
            a = 2 * math.pi * i / na
            e0 = math.asin((rim(a) - HC.y) / HR.y)
            e = e0 + (math.pi / 2 - e0) * j / ny
            row.append(bm.verts.new(shell(round_at(a, HC.y + HR.y * math.sin(e)), -0.0075)[0]))
        rows.append(row)
    pole = bm.verts.new((HC.x, HC.y + HR.y - 0.0075, HC.z))
    for u, v in zip(rows, rows[1:]):
        for i in range(na):
            bm.faces.new((u[i], u[(i + 1) % na], v[(i + 1) % na], v[i]))
    for i in range(na):
        bm.faces.new((rows[-1][i], rows[-1][(i + 1) % na], pole))
    p.add(bm)
    # its lower edge: a soft lip that lies on the cream
    bm = bmesh.new()
    rows, m = [], 12
    for i in range(na * 2):
        a = 2 * math.pi * i / (na * 2)
        q, n = shell(round_at(a, rim(a)), 0.0)
        up = Vector((0, 1, 0)) - n * n.y
        up.normalize()
        row = []
        for j in range(m):
            w = 2 * math.pi * j / m
            c, d = math.cos(w), math.sin(w)
            c, d = math.copysign(abs(c) ** 0.7, c), math.copysign(abs(d) ** 0.7, d)
            row.append(bm.verts.new(q + n * (-0.0145 + 0.0245 * c) + up * (0.0005 + 0.0105 * d)))
        rows.append(row)
    for i in range(na * 2):
        u, v = rows[i], rows[(i + 1) % (na * 2)]
        for j in range(m):
            bm.faces.new((u[j], u[(j + 1) % m], v[(j + 1) % m], v[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    p.add(bm)
    for s in (-1, 1):
        at, way, lid = housing(s)
        # the ring let into the lid, with fine fins
        p.cyl(0.0515, 0.002, tuple(at + way * 0.0243), axis=tuple(way), bevel=0, seg=48, tone=0.8)
        for i in range(20):
            a = 2 * math.pi * i / 20
            p.add(lib.round_box(0.0165, 0.0030, 0.0050, 0.0006, 1), base=lid @ Matrix.Rotation(a, 4, "Z") @ Matrix.Translation((0.0418, 0, 0.0265)))
        p.cyl(0.0158, 0.002, tuple(at + way * 0.0292), axis=tuple(way), bevel=0, seg=32, tone=0.8)
        # a fine channel in the brow, from the lamp to the housing
        a0, a1 = 0.172, math.radians(BROW - 1.5)
        panel(p, lambda u, v: round_at(s * (a0 + (a1 - a0) * u), rim(a0 + (a1 - a0) * u) + 0.041 * brow_h(a0 + (a1 - a0) * u) / 0.066 - 0.0021 + 0.0042 * v), 22, 1, 0.0121, 0.003, 0.0003, 0.7)
        # and what it hears goes to the back in a sleeve of its own
        run = [(74, 0.396), (90, 0.391), (108, 0.383), (126, 0.374), (144, 0.366), (160, 0.356), (172, 0.345)]
        p.tube([shell(round_at(s * math.radians(d), y), 0.0052)[0] for d, y in run], 0.0074, seg=10, samples=40)
        # and slots at the back of each half, cut at a slant
        for i in range(4):
            x0 = 0.112 + 0.026 * i
            panel(p, lambda u, v, x0=x0: over_at(s * (x0 + 0.007 * u + 0.012 * v), -0.86 + 0.30 * v), 1, 5, 0.0009, 0.003, 0.0006, 0.55)
    # air for the works under the band
    for i in range(6):
        t = -0.10 - 0.135 * i
        panel(p, lambda u, v, t=t: over_at((u * 2 - 1) * 0.0265, t + 0.040 * v), 5, 1, 0.0066, 0.004, 0.0006, 0.5)
    # a frame for the lamp
    f = 0.168
    panel(p, lambda u, v: round_at((u * 2 - 1) * f, rim((u * 2 - 1) * f) + 0.0315 + 0.0190 * v), 14, 1, 0.0128, 0.004, 0.0012, 0.8)
    # out of the collar: a ring, and the sleeve that keeps the cable from kinking
    p.cyl(0.0285, 0.018, PLUG + PN * 0.026, axis=tuple(PN), bevel=0.003, seg=32)
    for i in range(5):
        p.cyl(0.0205 - 0.0012 * i, 0.0072, PLUG + PN * (0.039 + 0.0092 * i), axis=tuple(PN), bevel=0.0018, seg=24, bseg=1)
    p.cyl(0.0125, 0.05, PLUG + PN * 0.058, axis=tuple(PN), bevel=0, seg=20)
with k.part("helm_lamp", "own", parent="seal", smooth=30) as p:
    f = 0.148
    panel(p, lambda u, v: round_at((u * 2 - 1) * f, rim((u * 2 - 1) * f) + 0.0372 + 0.0076 * v), 14, 1, 0.0148, 0.004, 0.0012)
k.pivot("plug", tuple(PLUG + PN * 0.075), parent="seal", out=[PN.x, PN.y, PN.z])

# does the cream stay inside? how far it is from the nearest plate, in all directions above the rim
least = 9.0
for i in range(120):
    a = 2 * math.pi * i / 120
    for j in range(24):
        y = rim(a) + 0.01 + (HC.y + HR.y - 0.004 - rim(a) - 0.01) * j / 23
        q = shell(round_at(a, y), -0.0075)[0]
        d = (q - HC)
        hit, _, _, far = tree.ray_cast(q + d.normalized() * 0.4, -d.normalized())
        if hit is not None:
            least = min(least, (q - HC).length - (hit - HC).length)
print("HELMET clears the cream by", round(least, 4))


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

PITS = np.array([(berry_r(u) * math.cos(a), berry_r(u) * math.sin(a), BH * u ** 1.02) for u, a in seeds])


def skin_at(u, a):
    """A point of its skin: so high, so far round; with a little irregularity, and a dimple for every seed."""
    q = np.array([berry_r(u) * math.cos(a), berry_r(u) * math.sin(a), BH * u ** 1.02])
    d = np.min(np.linalg.norm(PITS - q, axis=1))
    s = 1 + 0.022 * math.cos(3 * a + 0.7) + 0.012 * math.sin(5 * a + q[2] * 9) - 0.05 * math.exp(-(d / 0.0135) ** 2)
    # lathe angles run against the runtime's
    return Vector((q[0] * s, q[2], -q[1] * s))


ROUND, ROWS = 84, 44


def fruit(start=None):
    """Its skin from `start(a)` up (nothing: from the tip), and that edge."""
    bm = bmesh.new()
    rows, blend = [], 0.42
    for i in range(1 if start is None else 0, ROWS + 1):
        row = []
        for j in range(ROUND):
            a = 2 * math.pi * j / ROUND
            u = i / ROWS
            if start and u < blend:
                u = start(a) + (blend - start(a)) * u / blend
            row.append(bm.verts.new(skin_at(u, a)))
        rows.append(row)
    for u, v in zip(rows, rows[1:]):
        for j in range(ROUND):
            bm.faces.new((u[j], u[(j + 1) % ROUND], v[(j + 1) % ROUND], v[j]))
    if start is None:
        tip = bm.verts.new((0, 0, 0))
        for j in range(ROUND):
            bm.faces.new((tip, rows[0][(j + 1) % ROUND], rows[0][j]))
    top = bm.verts.new((0, BH * 0.965, 0))
    for j in range(ROUND):
        bm.faces.new((rows[-1][j], rows[-1][(j + 1) % ROUND], top))
    edge = [v.co.copy() for v in rows[0]]
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm, edge


with k.part("berry", "berry", pivot=BERRY, smooth=180) as p:
    p.add(fruit()[0])

# where the seal's mouth has been: its tip is gone, in three small round bites side by side
BITES = [((0.004, 0.004, 0.020), 0.074), ((-0.052, 0.018, 0.006), 0.057), ((0.055, 0.012, 0.010), 0.056)]


def gone(q):
    return any((q - Vector(c)).length < r for c, r in BITES)


def bitten_from(a):
    """Where the skin begins again."""
    lo = max(i / 400 for i in range(1, 200) if gone(skin_at(i / 400, a)))
    hi = lo + 1 / 400
    for _ in range(20):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if gone(skin_at(mid, a)) else (lo, mid)
    return hi


left, edge = fruit(bitten_from)
with k.part("bitten", "berry", parent="berry", smooth=180) as p:
    p.add(left)
with k.part("flesh", "own", parent="berry", smooth=30) as p:
    # the hollow: how deep the bites went, over the outline they left
    def deep(x, z):
        return max((c[1] + math.sqrt(max(0.0, r * r - (x - c[0]) ** 2 - (z - c[2]) ** 2)) if (x - c[0]) ** 2 + (z - c[2]) ** 2 < r * r else -1) for c, r in BITES)

    bm = bmesh.new()
    rings = 13
    rows = [[bm.verts.new((q.x * i / rings, q.y if i == rings else max(q.y - 0.05, deep(q.x * i / rings, q.z * i / rings)), q.z * i / rings)) for q in edge] for i in range(1, rings + 1)]
    mid = bm.verts.new((0, deep(0, 0), 0))
    for j in range(ROUND):
        bm.faces.new((mid, rows[0][j], rows[0][(j + 1) % ROUND]))
    for u, v in zip(rows, rows[1:]):
        for j in range(ROUND):
            bm.faces.new((u[j], v[j], v[(j + 1) % ROUND], u[(j + 1) % ROUND]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.normal_update()
    if sum(f.normal.y for f in bm.faces) > 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    p.add(bm)

with k.part("seeds", "seed", parent="berry", smooth=180, bites=[c for (x, y, z), r in BITES for c in (x, y, z, r)]) as p:
    for u, a in seeds:
        r0, r1 = berry_r(u - 0.02), berry_r(u + 0.02)
        s = 1 + 0.022 * math.cos(3 * a + 0.7) + 0.012 * math.sin(5 * a + BH * u * 9) - 0.038
        r = berry_r(u) * s
        slope = math.atan2(r1 - r0, 0.04 * BH)
        bm = lib.uv_sphere(1.0, 6, 4)
        bmesh.ops.scale(bm, vec=Vector((0.0052, 0.0096, 0.0036)), verts=bm.verts)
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


# what catches the pointer: the sugar and what lies on it
with k.part("stand", "stand") as p:
    p.cyl(INNER, 0.07, (0, SUGAR, 0), bevel=0, seg=28)
with k.part("dish", "stand") as p:
    p.cyl(R, H, (0, H / 2, 0), bevel=0, seg=28)

# how dark it is under the helmet, for the cream; kept beside the plain shadows (blue instead of red), so that it can go without
HELM = ["helm", "helm_dark", "helm_lamp"]
bpy.context.view_layer.update()
cream = k.objs["seal"]
lib.bake_ao([cream], [cream, *[k.objs[n] for n in ("caramel", "ramekin", *HELM)]], rays=48, dist=0.12, floor_z=0.0, strength=1.0)
under = [d.color[0] for d in cream.data.color_attributes["AO"].data]
# (the strawberry is carried about: what it darkens is up to the runtime)
k.bake(rays=40, dist=0.2, skip=("eye_l", "eye_r", "mouth", "whiskers", "freckles", "spots"), floor=True, apart=(HELM, ["berry", "seeds", "leaves"], ["bitten", "flesh"]))
for d, dark in zip(cream.data.color_attributes["AO"].data, under):
    r, g, _, a = d.color
    d.color = (r, g, min(r, dark), a)
# the skin that is left is shaded like the whole one, leaves and all: nobody should see one take the other's place
whole = {tuple(round(c, 4) for c in v.co): d.color[0] for v, d in zip(k.objs["berry"].data.vertices, k.objs["berry"].data.color_attributes["AO"].data)}
for v, d in zip(k.objs["bitten"].data.vertices, k.objs["bitten"].data.color_attributes["AO"].data):
    d.color = (whole.get(tuple(round(c, 4) for c in v.co), d.color[0]), *d.color[1:])
k.save()
