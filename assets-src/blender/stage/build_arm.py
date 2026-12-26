"""
The arm that feeds the seal: six joints, slim links of satin silver, dark
joints, white caps, and two curved fingers made to hold a strawberry.

  blender --background --factory-startup --python assets-src/blender/stage/build_arm.py

With every joint at nought it stands straight up (the runtime turns them:
src/lib/stage/scenes/arm.ts has the same lengths):

  arm            on the plate; `links` are its lengths
    base, base_dark, socket (where the cable ends)
    j1           turns about y:       turret, turret_dark, turret_cap
      j2         the shoulder, x:     upper, upper_dark, upper_cap
        j3       the elbow, x:        fore, fore_dark, fore_cap
          j4     rolls about y:       roll, roll_dark, lamp
            j5   the wrist, x:        knuckle
              j6 turns the hand, y:   palm, palm_dark
                finger_l, finger_r    they swing about z; pad_l, pad_r
"""
import math
import os
import sys

import bmesh
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402
import sdf  # noqa: E402
from kit import Kit  # noqa: E402

S = 0.34                 # the shoulder, above the plate
A, B = 0.56, 0.54        # shoulder to elbow, elbow to wrist
C = 0.235                # where the forearm is split: beyond this it rolls
T = 0.29                 # from the wrist to the middle of the pads
HOLD = 0.157             # half the way between the pads when the fingers are as they were modelled: a strawberry

k = Kit("arm")
k.pivot("arm", links=[S, A, B, T], hold=HOLD)

# ---------------------------------------------------------------------------
# the foot
# ---------------------------------------------------------------------------
with k.part("base", "silver", parent="arm", smooth=30) as p:
    p.lathe([(0.0, 0.046), (0.074, 0.046), (0.079, 0.0445), (0.103, 0.036), (0.1105, 0.0325), (0.1175, 0.0262), (0.1195, 0.0215), (0.1195, 0.0185), (0.0, 0.0185)], seg=88)
    for i in range(6):
        a = 2 * math.pi * (i + 0.5) / 6
        p.cyl(0.0066, 0.005, (0.0965 * math.cos(a), 0.0398, 0.0965 * math.sin(a)), bevel=0.0012, seg=14, bseg=1, tone=0.72)
with k.part("base_dark", "slate", parent="arm", smooth=30) as p:
    p.lathe([(0.0, 0.0), (0.1235, 0.0), (0.1262, 0.0025), (0.1262, 0.0145), (0.1236, 0.0175), (0.112, 0.0185), (0.0, 0.0185)], seg=88)
    p.cyl(0.0705, 0.016, (0, 0.052, 0), bevel=0.002, seg=64)
    # where the cable goes in: at the back
    d = Vector((0.36, 0.72, -0.62)).normalized()
    foot = Vector((0.054, 0.026, -0.093))
    p.cyl(0.0185, 0.036, foot + d * 0.012, axis=tuple(d), bevel=0.003, seg=28)
    for i in range(4):
        p.cyl(0.0148 - 0.0009 * i, 0.0066, foot + d * (0.034 + 0.0084 * i), axis=tuple(d), bevel=0.0016, seg=22, bseg=1)
    p.cyl(0.0102, 0.036, foot + d * 0.046, axis=tuple(d), bevel=0, seg=18)
    at = foot + d * 0.058
k.pivot("socket", tuple(at), parent="arm", out=[d.x, d.y, d.z])

# ---------------------------------------------------------------------------
# the turret, and the shoulder on top of it
# ---------------------------------------------------------------------------
Y1 = 0.06
k.pivot("j1", (0, Y1, 0), parent="arm")
with k.part("turret", "silver", parent="j1", smooth=60) as p:
    y = S - Y1

    def f(q):
        column = sdf.cone(q, (0, 0.0, 0), 0.0685, 0.0525, y, 0.005)
        house = sdf.drum(q, (0.004, y, 0), 0.0675, 0.118, 0.01, "x")
        d = sdf.join(column, house, 0.05)
        # a fine seam all round, where the cover comes off
        return sdf.cut(d, sdf.ring(q, (0, 0.034, 0), 0.0672, 0.0022), 0.0015)

    p.add(sdf.mesh(f, (-0.09, -0.01, -0.09), (0.09, y + 0.085, 0.09), 0.0078))
with k.part("turret_dark", "slate", parent="j1", smooth=30) as p:
    p.cyl(0.0575, 0.012, (-0.0585, y, 0), axis="x", bevel=0.002, seg=48)
with k.part("turret_cap", "porcelain", parent="j1", smooth=40) as p:
    p.lathe([(0.0, 0.0085), (0.034, 0.008), (0.0465, 0.0055), (0.0505, 0.0015), (0.0505, -0.004), (0.0, -0.004)], (0.0655, y, 0), axis="x", seg=56)


# ---------------------------------------------------------------------------
# the upper link: a slim rod beside the joints
# ---------------------------------------------------------------------------
def rod(r0, r1, long, waist, n=22):
    """Two eyes and what joins them, a little narrower in the middle (y along it)."""
    out = []
    for i in range(n + 1):
        a = math.pi + math.pi * i / n
        out.append((r0 * math.cos(a), r0 * math.sin(a)))
    side = []
    m = 18
    for i in range(1, m):
        t = i / m
        w = r0 + (r1 - r0) * t - waist * math.sin(math.pi * t) ** 0.8
        side.append((w, long * t))
    out += side
    for i in range(n + 1):
        a = math.pi * i / n
        out.append((r1 * math.cos(a), long + r1 * math.sin(a)))
    out += [(-w, y) for w, y in reversed(side)]
    return out


X2 = -0.0885             # the middle of the link, beside the turret
k.pivot("j2", (0, S - Y1, 0), parent="j1")
with k.part("upper", "silver", parent="j2", smooth=32) as p:
    p.plate(rod(0.0625, 0.0515, A, 0.0185), 0.044, (X2, 0, 0), axis="x", bevel=0.0105, bseg=4)
with k.part("upper_dark", "slate", parent="j2", smooth=32) as p:
    # a slot along it, let in on both sides
    p.plate([(0.0085 * c, y) for c, y in ((-1, 0.115), (-0.7, 0.1085), (0, 0.106), (0.7, 0.1085), (1, 0.115), (1, A - 0.107), (0.7, A - 0.1005), (0, A - 0.098), (-0.7, A - 0.1005), (-1, A - 0.107))],
            0.0452, (X2, 0, 0), axis="x", bevel=0.0004, bseg=0)
    # the ring round each joint
    for yy, r in ((0, 0.0475), (A, 0.0385)):
        p.cyl(r, 0.0475, (X2, yy, 0), axis="x", bevel=0.0012, seg=56, bseg=1)
    p.cyl(0.046, 0.019, (-0.0615, A, 0), axis="x", bevel=0.002, seg=48)
with k.part("upper_cap", "porcelain", parent="j2", smooth=40) as p:
    for yy, r in ((0, 0.0425), (A, 0.0335)):
        p.lathe([(0.0, -0.0062), (r * 0.7, -0.0056), (r * 0.93, -0.0036), (r, -0.0006), (r, 0.004), (0.0, 0.004)], (X2 - 0.0238, yy, 0), axis="x", seg=48)

# ---------------------------------------------------------------------------
# the elbow and the forearm
# ---------------------------------------------------------------------------
k.pivot("j3", (0, A, 0), parent="j2")
with k.part("fore", "silver", parent="j3", smooth=60) as p:

    def f(q):
        house = sdf.drum(q, (-0.0045, 0, 0), 0.0515, 0.095, 0.009, "x")
        tube = sdf.cone(q, (0, 0.0, 0), 0.0425, 0.0365, C - 0.006, 0.004)
        return sdf.join(house, tube, 0.034)

    p.add(sdf.mesh(f, (-0.075, -0.07, -0.07), (0.07, C + 0.02, 0.07), 0.0068))
with k.part("fore_dark", "slate", parent="j3", smooth=30) as p:
    p.cyl(0.0322, 0.016, (0, C, 0), bevel=0.0015, seg=44)
with k.part("fore_cap", "porcelain", parent="j3", smooth=40) as p:
    p.lathe([(0.0, 0.0076), (0.027, 0.007), (0.0365, 0.0048), (0.0395, 0.0012), (0.0395, -0.004), (0.0, -0.004)], (0.0445, 0, 0), axis="x", seg=48)

k.pivot("j4", (0, C, 0), parent="j3")
W = B - C
with k.part("roll", "silver", parent="j4", smooth=60) as p:

    def f(q):
        tube = sdf.cone(q, (0, 0.006, 0), 0.0352, 0.027, W - 0.05, 0.0035)
        # it opens into two cheeks that hold the wrist
        cheeks = sdf.drum(q, (0, W, 0), 0.0315, 0.077, 0.006, "x")
        neck = sdf.block(q, (0, W - 0.036, 0), (0.077, 0.05, 0.05), 0.012)
        d = sdf.join(tube, sdf.join(cheeks, neck, 0.012), 0.03)
        room = sdf.join(sdf.drum(q, (0, W, 0), 0.036, 0.0535, 0.003, "x"), sdf.block(q, (0, W + 0.03, 0), (0.0535, 0.06, 0.12), 0.003), 0.004)
        return sdf.cut(d, room, 0.0025)

    p.add(sdf.mesh(f, (-0.05, -0.004, -0.05), (0.05, W + 0.05, 0.05), 0.0053))
with k.part("roll_dark", "slate", parent="j4", smooth=30) as p:
    for s in (-1, 1):
        p.cyl(0.0185, 0.006, (s * 0.0385, W, 0), axis="x", bevel=0.0014, seg=32, bseg=1)
    p.cyl(0.0335, 0.005, (0, 0.0815, 0), bevel=0.0006, seg=44, bseg=1)
    p.cyl(0.0333, 0.005, (0, 0.0945, 0), bevel=0.0006, seg=44, bseg=1)
with k.part("lamp", "own", parent="j4", smooth=30) as p:
    p.cyl(0.0337, 0.0082, (0, 0.088, 0), bevel=0.0008, seg=44, bseg=1)

# ---------------------------------------------------------------------------
# the wrist and the hand
# ---------------------------------------------------------------------------
k.pivot("j5", (0, W, 0), parent="j4")
with k.part("knuckle", "slate", parent="j5", smooth=40) as p:
    p.cyl(0.0268, 0.05, (0, 0, 0), axis="x", bevel=0.003, seg=40)
    p.lathe([(0.0195, 0.0), (0.0195, 0.034), (0.0215, 0.042), (0.0315, 0.047), (0.0325, 0.0495), (0.0325, 0.0535), (0.0, 0.0535)], seg=40)

k.pivot("j6", (0, 0, 0), parent="j5")
PX, PY = 0.041, 0.0785    # what a finger swings about
with k.part("palm", "silver", parent="j6", smooth=32) as p:
    p.lathe([(0.0, 0.0545), (0.034, 0.0545), (0.0362, 0.0565), (0.0362, 0.0605), (0.034, 0.0625), (0.0, 0.0625)], seg=48)
    # a slim bridge with a round end at each finger
    n = 14
    out = [(PX + 0.0185 * math.cos(-math.pi / 2 + math.pi * i / n), 0.0185 * math.sin(-math.pi / 2 + math.pi * i / n)) for i in range(n + 1)]
    out += [(-PX - 0.0185 * math.cos(-math.pi / 2 + math.pi * i / n), -0.0185 * math.sin(-math.pi / 2 + math.pi * i / n)) for i in range(n + 1)]
    for s in (-1, 1):
        p.plate(out, 0.0085, (0, PY - 0.002, s * 0.0250), axis="z", bevel=0.0022)
with k.part("palm_dark", "slate", parent="j6", smooth=32) as p:
    p.box((0.05, 0.030, 0.0405), (0, PY - 0.003, 0), r=0.003, seg=2)
    for s in (-1, 1):
        p.cyl(0.0085, 0.0625, (s * PX, PY, 0), axis="z", bevel=0.0012, seg=22, bseg=1)

# a finger: out over the fruit's shoulder and down its side (x outward from the middle of the hand, y along it)
CURVE = [(PX, PY), (0.098, 0.0855), (0.150, 0.123), (0.1775, 0.180), (0.1835, 0.236), (0.1755, T - 0.006), (0.1665, T + 0.034)]


def finger(p, s):
    pts = lib.catmull([Vector((x, y, 0)) for x, y in CURVE], 46)
    n = len(pts) - 1
    loops = []
    for i, q in enumerate(pts):
        t = i / n
        d = (pts[min(n, i + 1)] - pts[max(0, i - 1)]).normalized()
        out = Vector((d.y, -d.x, 0))      # away from the fruit
        w = 0.0188 * (1 - 0.16 * t)       # half as broad as this (z)
        h = 0.0088 * (1 - 0.30 * t)       # half as thick
        if t > 0.93:
            e = math.sqrt(max(0.0, 1 - ((t - 0.93) / 0.07) ** 2))
            w, h = w * (0.45 + 0.55 * e), h * (0.45 + 0.55 * e)
        loop = []
        for j in range(16):
            a = 2 * math.pi * j / 16
            c, z = math.cos(a), math.sin(a)
            c, z = math.copysign(abs(c) ** 0.62, c), math.copysign(abs(z) ** 0.62, z)
            v = q + out * (h * c) + Vector((0, 0, w * z)) - Vector((PX, PY, 0))
            loop.append((s * v.x, v.y, v.z))
        loops.append(loop)
    p.loft(loops)
    # the eye it swings in
    p.cyl(0.0165, 0.0385, (0, 0, 0), axis="z", bevel=0.003, seg=28)


def pad(p, s):
    """A soft shell that lies against the fruit."""
    bm = bmesh.new()
    na, nh, half, tall = 10, 7, math.radians(11.5), 0.029
    rows = []
    for inner in (True, False):
        for j in range(nh + 1):
            v = j / nh * 2 - 1
            # like the fruit it follows: a little narrower toward its tip
            r0 = HOLD + 0.0012 - 0.011 * max(0.0, v) ** 2 - 0.006 * max(0.0, -v) ** 2
            for i in range(na + 1):
                u = i / na * 2 - 1
                e = max(0.0, 1 - max(abs(u) ** 5, abs(v) ** 5))
                r = r0 if inner else r0 + 0.0022 + 0.0056 * e ** 0.5
                sh = 1 - 0.16 * abs(v) ** 4
                a = u * half * sh
                rows.append(bm.verts.new((s * (r * math.cos(a) - PX), T + 0.002 + v * tall * (1 - 0.14 * abs(u) ** 4) - PY, r * math.sin(a))))
    m, off = na + 1, (na + 1) * (nh + 1)
    for j in range(nh):
        for i in range(na):
            a = j * m + i
            bm.faces.new((rows[a], rows[a + 1], rows[a + m + 1], rows[a + m]))
            bm.faces.new((rows[off + a], rows[off + a + m], rows[off + a + m + 1], rows[off + a + 1]))
    edge = [i for i in range(na)] + [j * m + na for j in range(nh)] + [nh * m + i for i in range(na, 0, -1)] + [j * m for j in range(nh, 0, -1)]
    for a, b in zip(edge, edge[1:] + edge[:1]):
        bm.faces.new((rows[a], rows[off + a], rows[off + b], rows[b]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    p.add(bm)


for name, s in (("l", -1), ("r", 1)):
    with k.part(f"finger_{name}", "silver", pivot=(s * PX, PY, 0), parent="j6", smooth=50) as p:
        finger(p, s)
    with k.part(f"pad_{name}", "slate", parent=f"finger_{name}", smooth=50) as p:
        pad(p, s)

k.export(rays=32, dist=0.09, floor=True)
