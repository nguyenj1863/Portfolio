"""
The homepage: what the seal (build_seal.py) needs to put one strawberry on a
crème brûlée.

  blender --background --factory-startup --python assets-src/blender/stage/build_home.py

A six-axis arm of cast white shells between graphite joints, taken apart where
it turns, every link along +y from its own joint, so that all angles are 0
when it stands straight up:

  arm          where it stands; base, pedestal (fixed)
    j1         turret, turns about y
      j2       upper arm, turns about x in the shoulder (LINKS.s above j1's foot)
        j3     forearm, about x in the elbow (LINKS.a on)
          j5   wrist, about x (LINKS.b on)
            j6     gripper, about y
              finger_l/r   slide along x; their pads meet LINKS.t from the wrist

  table        painted wood; ramekin, caramel, dollop, cup (holds the berry)
  berry        felt, with seeds and leaves; pivot at its tip
  band ...     the headset, in the seal's own frame (build_seal.py)

`arm` carries LINKS for the runtime.
"""
import math
import os
import sys

import bmesh
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402
from kit import Kit, fillet, rrect  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
from sdf import ball, block, both, cone, cut, drum, egg, handmade, join, mesh, noise, pill, ring  # noqa: E402

k = Kit("home")
LINKS = dict(s=0.215, a=0.46, b=0.4, t=0.226)
VOX = 0.0068


def soft(f, lo, hi, vox=VOX):
    return mesh(f, lo, hi, vox, adapt=0.02)


# ---------------------------------------------------------------------------
# the arm
# ---------------------------------------------------------------------------
k.pivot("arm", (0, 0, 0), links=[LINKS["s"], LINKS["a"], LINKS["b"], LINKS["t"]], foot=0.19)


def pedestal(p):
    d = drum(p, (0, 0.019, 0), 0.158, 0.034, 0.007)
    d = join(d, cone(p, (0, 0.02, 0), 0.128, 0.104, 0.155, 0.008), 0.026)
    d = join(d, block(p, (0, 0.075, -0.115), (0.105, 0.085, 0.07), 0.016), 0.014)
    # a ring cut into it
    return cut(d, ring(p, (0, 0.128, 0), 0.113, 0.0045), 0.003)


with k.part("base", "cast", parent="arm", smooth=50) as p:
    p.add(soft(pedestal, (-0.18, -0.01, -0.18), (0.18, 0.19, 0.18)))
with k.part("base_dark", "coal", parent="arm") as p:
    p.cyl(0.099, 0.022, (0, 0.183, 0), bevel=0.003, seg=48)
    for i in range(8):
        a = 2 * math.pi * (i + 0.5) / 8
        p.cyl(0.0085, 0.01, (0.141 * math.cos(a), 0.041, 0.141 * math.sin(a)), bevel=0.0018, seg=6, tone=0.8)
    # where the cable goes in
    p.cyl(0.027, 0.03, (0, 0.08, -0.158), axis="z", bevel=0.005, seg=24)
    p.cyl(0.019, 0.02, (0, 0.08, -0.177), axis="z", bevel=0.004, seg=20, tone=0.7)

k.pivot("j1", (0, 0.19, 0), parent="arm")
S = LINKS["s"]


def turret(p):
    d = drum(p, (0, 0.042, 0), 0.108, 0.076, 0.012)
    # two cheeks that hold the upper arm between them
    for sx in (-1, 1):
        cheek = drum(p, (sx * 0.083, S, 0), 0.079, 0.034, 0.009, "x")
        cheek = join(cheek, block(p, (sx * 0.083, S * 0.52, 0.0), (0.034, S * 0.92, 0.128), 0.012), 0.02)
        d = join(d, cheek, 0.022)
    # the motor behind
    d = join(d, drum(p, (0, 0.086, -0.108), 0.047, 0.115, 0.012, "z", (12, 0, 0)), 0.026)
    # room for the arm to swing in
    d = cut(d, both(drum(p, (0, S, 0), 0.094, 0.128, 0.004, "x"), block(p, (0, S + 0.02, 0), (0.128, 0.24, 0.3), 0.004)), 0.004)
    return d


with k.part("turret", "cast", parent="j1", smooth=50) as p:
    p.add(soft(turret, (-0.13, -0.005, -0.2), (0.13, 0.32, 0.13)))
with k.part("turret_dark", "coal", parent="j1") as p:
    for sx in (-1, 1):
        p.cyl(0.056, 0.014, (sx * 0.103, S, 0), axis="x", bevel=0.004, seg=40)
        for i in range(6):
            a = 2 * math.pi * i / 6
            p.cyl(0.0052, 0.006, (sx * 0.1115, S + 0.041 * math.sin(a), 0.041 * math.cos(a)), axis="x", bevel=0, seg=8, tone=0.45)
    p.cyl(0.036, 0.016, (0, 0.111, -0.166), axis="z", rot=(12, 0, 0), bevel=0.004, seg=30)
with k.part("turret_steel", "metal", parent="j1") as p:
    for sx in (-1, 1):
        p.ring(0.0635, 0.0045, (sx * 0.1005, S, 0), axis="x", seg=48, rseg=8)
        p.cyl(0.02, 0.01, (sx * 0.112, S, 0), axis="x", bevel=0.003, seg=24)

k.pivot("j2", (0, S, 0), parent="j1")
A = LINKS["a"]


def upper(p):
    d = drum(p, (0, 0, 0), 0.076, 0.116, 0.01, "x")
    top = drum(p, (0, A, 0), 0.063, 0.104, 0.01, "x")
    t = np.clip(p[:, 1] / A, 0, 1)
    # the beam: a flat box that narrows on its way up, bowed forward a little
    q = p.copy()
    q[:, 2] -= 0.012 * np.sin(math.pi * t)
    half = np.stack([np.full(len(p), 0.041), np.full(len(p), A / 2), 0.062 - 0.018 * t], 1)
    c = np.abs(q - np.array([0, A / 2, 0])) - (half - 0.016)
    beam = np.linalg.norm(np.maximum(c, 0), axis=1) + np.minimum(c.max(axis=1), 0) - 0.016
    d = join(join(d, beam, 0.03), top, 0.03)
    # a pocket on both sides
    for sx in (-1, 1):
        half2 = np.stack([np.full(len(p), 0.012), np.full(len(p), A * 0.255), 0.036 - 0.013 * t], 1)
        c = np.abs(q - np.array([sx * 0.045, A * 0.5, 0])) - (half2 - 0.01)
        d = cut(d, np.linalg.norm(np.maximum(c, 0), axis=1) + np.minimum(c.max(axis=1), 0) - 0.01, 0.006)
    return d


with k.part("upper", "cast", parent="j2", smooth=50) as p:
    p.add(soft(upper, (-0.075, -0.09, -0.09), (0.075, A + 0.08, 0.1)))
with k.part("upper_dark", "coal", parent="j2") as p:
    # its name plate, and two bolts
    for sx in (-1, 1):
        p.plate(rrect(0.03, 0.12, 0.006), 0.003, (sx * 0.0345, A * 0.5, 0.012), axis="x", bevel=0.0008, bseg=1)
        for y in (A * 0.27, A * 0.735):
            p.cyl(0.0052, 0.005, (sx * 0.036, y, 0.01), axis="x", bevel=0, seg=8, tone=0.6)

k.pivot("j3", (0, A, 0), parent="j2")
B_ = LINKS["b"]


def fore(p):
    d = None
    for sx in (-1, 1):
        cheek = drum(p, (sx * 0.071, 0, 0), 0.062, 0.03, 0.008, "x")
        cheek = join(cheek, block(p, (sx * 0.071, 0.055, 0.0), (0.03, 0.09, 0.1), 0.01), 0.016)
        d = cheek if d is None else np.minimum(d, cheek)
    hood = block(p, (0, 0.112, 0), (0.17, 0.062, 0.112), 0.02)
    d = join(d, hood, 0.02)
    # the tube
    tube = cone(p, (0, 0.13, 0), 0.05, 0.0395, 0.155, 0.006)
    d = join(d, tube, 0.034)
    # a motor on its back
    d = join(d, drum(p, (0, 0.13, -0.066), 0.03, 0.085, 0.01, "z"), 0.016)
    d = cut(d, drum(p, (0, 0, 0), 0.074, 0.113, 0.004, "x"), 0.004)
    return d


with k.part("fore", "cast", parent="j3", smooth=50) as p:
    p.add(soft(fore, (-0.1, -0.075, -0.125), (0.1, 0.3, 0.075)))


def fork(p):
    d = drum(p, (0, B_ - 0.093, 0), 0.0395, 0.034, 0.006)
    for sx in (-1, 1):
        cheek = drum(p, (sx * 0.0425, B_, 0), 0.0355, 0.02, 0.005, "x")
        cheek = join(cheek, block(p, (sx * 0.0425, B_ - 0.05, 0), (0.02, 0.085, 0.052), 0.007), 0.01)
        d = join(d, cheek, 0.014)
    return cut(d, drum(p, (0, B_, 0), 0.043, 0.062, 0.003, "x"), 0.003)


with k.part("fork", "cast", parent="j3", smooth=50) as p:
    p.add(soft(fork, (-0.06, B_ - 0.12, -0.05), (0.06, B_ + 0.045, 0.05), 0.0052))
with k.part("fore_dark", "coal", parent="j3") as p:
    p.cyl(0.0405, 0.024, (0, 0.2965, 0), bevel=0.003, seg=40)
    for sx in (-1, 1):
        p.cyl(0.043, 0.012, (sx * 0.0885, 0, 0), axis="x", bevel=0.004, seg=36)
        p.cyl(0.022, 0.008, (sx * 0.0535, B_, 0), axis="x", bevel=0.002, seg=24)
        for i in range(5):
            a = 2 * math.pi * (i + 0.25) / 5
            p.cyl(0.0042, 0.005, (sx * 0.0955, 0.031 * math.sin(a), 0.031 * math.cos(a)), axis="x", bevel=0, seg=8, tone=0.45)
    p.cyl(0.02, 0.012, (0, 0.13, -0.112), axis="z", bevel=0.003, seg=24)
with k.part("fore_steel", "metal", parent="j3") as p:
    for sx in (-1, 1):
        p.ring(0.0485, 0.0036, (sx * 0.0865, 0, 0), axis="x", seg=40, rseg=8)
        p.cyl(0.015, 0.008, (sx * 0.0955, 0, 0), axis="x", bevel=0.002, seg=20)
with k.part("fore_ring", "ink_green", parent="j3") as p:
    p.cyl(0.0425, 0.007, (0, 0.2965, 0), bevel=0.0015, seg=40)

k.pivot("j5", (0, B_, 0), parent="j3")


def wrist(p):
    d = drum(p, (0, 0, 0), 0.0365, 0.056, 0.006, "x")
    return join(d, drum(p, (0, 0.042, 0), 0.031, 0.05, 0.005), 0.018)


with k.part("wrist", "cast", parent="j5", smooth=50) as p:
    p.add(soft(wrist, (-0.04, -0.045, -0.045), (0.04, 0.075, 0.045), 0.0052))

k.pivot("j6", (0, 0.07, 0), parent="j5")
T = LINKS["t"] - 0.07
with k.part("hand", "cast", parent="j6", smooth=40) as p:
    p.box((0.132, 0.05, 0.062), (0, 0.041, 0), r=0.011, seg=3)
with k.part("hand_dark", "coal", parent="j6") as p:
    p.cyl(0.0335, 0.016, (0, 0.008, 0), bevel=0.003, seg=36)
    # the rail its fingers run on
    p.box((0.136, 0.011, 0.026), (0, 0.0705, 0), r=0.003, seg=1, tone=0.8)
    for sx in (-1, 1):
        p.cyl(0.0046, 0.004, (sx * 0.045, 0.041, 0.032), axis="z", bevel=0, seg=8, tone=0.5)
for name, sx in (("l", -1), ("r", 1)):
    with k.part(f"finger_{name}", "metal", pivot=(0, 0, 0), parent="j6", smooth=35) as p:
        # x = 0 is where its pad meets the other one
        out = [(0.0, T + 0.026), (0.0, T - 0.026), (0.013, T - 0.036), (0.013, 0.094), (0.004, 0.084), (0.004, 0.074), (0.032, 0.074), (0.032, T - 0.05), (0.019, T - 0.006), (0.0145, T + 0.026)]
        pts = [(sx * (x + 0.007), y) for x, y in out]
        if sx < 0:
            pts.reverse()
        p.plate(fillet(pts, [0.002, 0.002, 0.008, 0.006, 0.002, 0.002, 0.004, 0.008, 0.01, 0.003], 3), 0.028, axis="z", bevel=0.0025)
    with k.part(f"pad_{name}", "coal", pivot=(0, 0, 0), parent=f"finger_{name}") as p:
        p.box((0.008, 0.05, 0.03), (sx * 0.004, T, 0), r=0.0028, seg=2)
        for i in range(4):
            p.box((0.0024, 0.0035, 0.03), (0.0, T - 0.018 + 0.012 * i, 0), r=0.001, seg=1, tone=0.7)

# ---------------------------------------------------------------------------
# the table and the dessert
# ---------------------------------------------------------------------------
TOP = 0.26
k.pivot("table", (0, 0, 0), top=TOP)
W, D = 0.86, 0.5
with k.part("top", "wood", parent="table", smooth=40) as p:
    p.plate(rrect(W, D, 0.11, 10), 0.036, (0, TOP - 0.018, 0), axis="y", bevel=0.011, bseg=3)
with k.part("legs", "wood", parent="table", smooth=60) as p:
    for sx in (-1, 1):
        for sz in (-1, 1):
            a = Vector((sx * (W / 2 - 0.115), TOP - 0.03, sz * (D / 2 - 0.1)))
            b = Vector((sx * (W / 2 - 0.062), 0.004, sz * (D / 2 - 0.052)))
            p.tube([a, b], 0.021, seg=16, samples=6, smooth=False, tone=0.92, taper=lambda t: 1.05 - 0.3 * t)
            p.ball(0.0165, tuple(b), seg=12, squash=(1, 0.4, 1), tone=0.8)
    p.box((W - 0.23, 0.03, 0.02), (0, TOP - 0.05, D / 2 - 0.09), r=0.005, seg=1, tone=0.8)
    p.box((W - 0.23, 0.03, 0.02), (0, TOP - 0.05, -D / 2 + 0.09), r=0.005, seg=1, tone=0.8)

# the dish: glazed, with flutes between a band and its foot
R, H = 0.198, 0.156
k.pivot("dish", (0, TOP, 0), parent="table")
with k.part("ramekin", "glaze", parent="dish", smooth=40) as p:
    foot = R * 0.86
    prof = [(0.0, 0.006), (foot * 0.86, 0.006), (foot * 0.9, 0.0), (foot * 0.96, 0.0), (foot, 0.007)]
    prof += lib.densify([(foot + 0.001, 0.011), (R * 0.957, H * 0.74)], 0.01)
    prof += [(R * 0.967, H * 0.765), (R * 0.988, H * 0.785), (R * 0.996, H * 0.81)]
    prof += lib.densify([(R * 0.997, H * 0.82), (R, H * 0.94)], 0.02)
    prof += [(R * 0.998, H * 0.975), (R * 0.985, H * 0.996), (R * 0.962, H), (R * 0.938, H * 0.993), (R * 0.92, H * 0.972), (R * 0.912, H * 0.94), (R * 0.9, H * 0.76), (0.0, H * 0.74)]
    bm = lib.lathe(prof, 144)
    for v in bm.verts:
        r, z = math.hypot(v.co.x, v.co.y), v.co.z
        if z < 0.01 or z > H * 0.765 or r < foot * 0.98:
            continue
        a = math.atan2(v.co.y, v.co.x)
        rib = abs(math.cos(a * 18)) ** 0.7
        ends = min(1.0, (z - 0.01) / 0.02) * min(1.0, (H * 0.765 - z) / 0.016)
        s = 1.0 - 0.03 * (1 - rib) * ends
        v.co.x *= s
        v.co.y *= s
    p.add(bm, base=Matrix.Rotation(-math.pi / 2, 4, "X"))

SUGAR, INNER = H * 0.885, R * 0.912


def sugar_h(x, z):
    q = np.stack([x, np.zeros_like(x), z], 1)
    r = np.hypot(x, z)
    return noise(q * 17, 3) * 0.0024 + np.maximum(0, noise(q * 46, 4)) * 0.0024 + 0.006 * np.clip((r / INNER - 0.84) / 0.16, 0, 1) ** 2


with k.part("caramel", "own", pivot=(0, SUGAR, 0), parent="dish", smooth=180, inner=INNER) as p:
    bm = bmesh.new()
    rings, seg = 26, 72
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
            q = [(a, b, c), (b, d, c)] if i % 2 == 0 else [(a, d, c), (a, b, d)]
            for t in q:
                bm.faces.new([vs[n] for n in t])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.normal_update()
    if sum(f.normal.y for f in bm.faces) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    p.add(bm)


def whipped(p):
    """A spoonful of cream that the berry stands in: soft folds round a hollow."""
    a = np.arctan2(p[:, 0], p[:, 2])
    r = np.hypot(p[:, 0], p[:, 2])
    fold = 0.0045 * np.cos(a * 7 + r * 60)
    d = ring(p, (0, 0.0145, 0), 0.0445, 0.0205) + fold
    d = join(d, egg(p, (0, 0.004, 0), (0.056, 0.014, 0.056)), 0.012)
    return d


with k.part("dollop", "cream", pivot=(0, SUGAR, 0), parent="dish", smooth=180) as p:
    p.add(mesh(whipped, (-0.09, -0.004, -0.09), (0.09, 0.05, 0.09), 0.0052))

# what the berry waits in: three prongs on a foot
CUP = (0.0, TOP, 0.0)
with k.part("cup", "metal", pivot=CUP, parent="table", smooth=60) as p:
    p.cyl(0.05, 0.009, (0, 0.0045, 0), bevel=0.003, seg=40)
    p.cyl(0.009, 0.03, (0, 0.02, 0), bevel=0, seg=16)
    p.ring(0.04, 0.0042, (0, 0.074, 0), seg=40, rseg=10)
    for i in range(3):
        a = 2 * math.pi * i / 3 + 0.5
        c, s = math.cos(a), math.sin(a)
        p.tube([(0, 0.028, 0), (0.026 * c, 0.036, 0.026 * s), (0.04 * c, 0.074, 0.04 * s)], 0.0038, seg=8, samples=9)

# ---------------------------------------------------------------------------
# the strawberry: felt, with stitched seeds
# ---------------------------------------------------------------------------
BH, BR = 0.172, 0.0665


def fruit(p):
    y = p[:, 1] / BH
    a = np.arctan2(p[:, 0], p[:, 2])
    u = np.clip(y, 0, 1)
    r = BR * np.sin(math.pi * np.clip(u * 0.62, 0, 1)) ** 0.62
    r = np.where(u > 0.62, r * (1 - 0.62 * np.clip((u - 0.62) / 0.38, 0, 1) ** 2.2), r)
    r = r * (1 + 0.025 * np.cos(3 * a + 0.7)) + 0.002
    q = np.hypot(p[:, 0], p[:, 2])
    side = (q - r) * 0.82
    ends = np.maximum(-p[:, 1], p[:, 1] - BH * 0.97)
    return np.maximum(side, ends) - 0.002


def berry_r(u):
    r = BR * math.sin(math.pi * min(1, max(0, u * 0.62))) ** 0.62
    return r * (1 - 0.62 * max(0, (u - 0.62) / 0.38) ** 2.2) if u > 0.62 else r


seeds = []
rows = 9
for r in range(1, rows):
    u = 0.1 + 0.8 * r / rows
    m = max(4, int(round(2 * math.pi * berry_r(u) / 0.044)))
    for j in range(m):
        seeds.append((u, 2 * math.pi * (j + 0.5 * (r % 2)) / m + 0.14 * math.sin(r * 2.4)))
pits = np.array([(berry_r(u) * math.sin(a), BH * u, berry_r(u) * math.cos(a)) for u, a in seeds])


def dimpled(p):
    d = np.min(np.linalg.norm(p[:, None, :] - pits[None, :, :], axis=2), axis=1)
    return fruit(p) + 0.0034 * np.exp(-((d / 0.0095) ** 2)) - handmade(p, 0.0012, 0.0007, 5)


with k.part("berry", "wool_red", smooth=180, height=BH, radius=BR) as p:
    p.add(mesh(dimpled, (-0.09, -0.01, -0.09), (0.09, 0.185, 0.09), 0.0052))
with k.part("seeds", "wool_seed", parent="berry", smooth=180) as p:
    for u, a in seeds:
        r0, r1 = berry_r(u - 0.03), berry_r(u + 0.03)
        slope = math.atan2(r1 - r0, 0.06 * BH)
        r = berry_r(u) * (1 + 0.025 * math.cos(3 * a + 0.7)) + 0.0012
        out = Vector((math.sin(a), 0, math.cos(a)))
        up = (Vector((0, 1, 0)) * math.cos(slope) + out * math.sin(slope)).normalized()
        c = out * r + Vector((0, BH * u, 0))
        p.tube([c - up * 0.0058, c + out * 0.0016, c + up * 0.0058], 0.0018, seg=6, samples=5, taper=lambda t: max(0.3, math.sin(math.pi * (0.1 + 0.8 * t))))
with k.part("leaves", "wool_leaf", pivot=(0, BH * 0.955, 0), parent="berry", smooth=180) as p:
    for i in range(7):
        a = 2 * math.pi * i / 7 + 0.2 * math.sin(i * 2.7)
        long = 0.07 + 0.008 * math.sin(i * 1.9 + 0.6)
        bm = bmesh.new()
        nu, nv = 9, 4
        grid = []
        for u in range(nu + 1):
            t = u / nu
            w = 0.0185 * math.sin(math.pi * (0.12 + 0.88 * t) ** 0.8) if t < 1 else 0
            x = long * t
            # over the shoulder, close to the fruit, the tip turned up again
            y = 0.013 * math.sin(math.pi * min(1, t * 1.25)) - 0.012 * t ** 2 + 0.02 * t ** 5
            row = []
            for v in range(nv + 1):
                s = v / nv * 2 - 1
                row.append(bm.verts.new((x, y - 0.004 * s * s, w * s)))
            grid.append(row)
        for u in range(nu):
            for v in range(nv):
                bm.faces.new((grid[u][v], grid[u][v + 1], grid[u + 1][v + 1], grid[u + 1][v]))
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.0038)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        lib.xform(bm, Matrix.Rotation(a, 4, "Y"))
        p.add(bm)
    p.tube([(0, 0.004, 0), (0.002, 0.02, 0.001), (0.008, 0.036, 0.003)], 0.0062, seg=10, samples=8, taper=lambda t: 1 - 0.2 * t)

# ---------------------------------------------------------------------------
# the headset, on the seal's head (its own frame, 1 m high)
# ---------------------------------------------------------------------------
HC, HR = np.array((0.0, 0.7, 0.05)), np.array((0.333, 0.262, 0.292))


def round_head(a, off, back=0.0):
    """A point over the head: a from its right ear (-90) over the top (0) to the left one (90 degrees)."""
    a = math.radians(a)
    x = (HR[0] + off) * math.sin(a)
    y = (HR[1] + off) * math.cos(a)
    return Vector((HC[0] + x, HC[1] + y, HC[2] - 0.02 + back))


k.pivot("headset", (0, 0, 0))
with k.part("band", "case", parent="headset", smooth=40) as p:
    pts = [round_head(a, 0.019) for a in range(-92, 93, 8)]
    tan = [(pts[min(len(pts) - 1, i + 1)] - pts[max(0, i - 1)]).normalized() for i in range(len(pts))]
    bm, _ = lib.sweep(pts, lib.rrect_profile(0.066, 0.018, 0.007, 3), up_fn=lambda i, q: Vector((0, 0, 1)).cross(tan[i]))
    p.add(bm)
with k.part("pods", "case", parent="headset", smooth=50) as p:
    for sx in (-1, 1):
        c = round_head(sx * 95, 0.024)
        p.cyl(0.072, 0.034, tuple(c), axis="x", bevel=0.011, seg=44, bseg=3)
        # an arm to the forehead on each side, with a pad at its end
        a = c + Vector((sx * 0.006, 0.05, 0.03))
        m1 = Vector((sx * 0.322, 0.835, 0.185))
        e = Vector((sx * 0.182, 0.873, 0.262))
        p.strip([tuple(a), tuple(m1), tuple(e)], 0.022, 0.009, side=(0, 0.75, 0.66), samples=16)
with k.part("pads", "coal", parent="headset", smooth=50) as p:
    for sx in (-1, 1):
        c = round_head(sx * 95, 0.024)
        # the cushion inside, a disc outside
        p.ring(0.052, 0.016, tuple(c - Vector((sx * 0.018, 0, 0))), axis="x", seg=36, rseg=10)
        p.cyl(0.046, 0.01, tuple(c + Vector((sx * 0.018, 0, 0))), axis="x", bevel=0.004, seg=36)
        e = Vector((sx * 0.178, 0.87, 0.262))
        nrm = Vector(((e.x - HC[0]) / HR[0] ** 2, (e.y - HC[1]) / HR[1] ** 2, (e.z - HC[2]) / HR[2] ** 2)).normalized()
        p.cyl(0.026, 0.02, tuple(e - nrm * 0.002), axis=tuple(nrm), bevel=0.006, seg=28)
    # two more on the band itself
    for a in (-42, 42):
        q = round_head(a, 0.006)
        nrm = (q - Vector((0, 0.7, q.z))).normalized()
        p.cyl(0.023, 0.03, tuple(q), axis=tuple(nrm), bevel=0.005, seg=24)
with k.part("bolts", "metal", parent="headset", smooth=50) as p:
    for sx in (-1, 1):
        c = round_head(sx * 95, 0.024)
        p.ring(0.05, 0.0036, tuple(c + Vector((sx * 0.0215, 0, 0))), axis="x", seg=36, rseg=8)
        e = Vector((sx * 0.178, 0.87, 0.262))
        nrm = Vector(((e.x - HC[0]) / HR[0] ** 2, (e.y - HC[1]) / HR[1] ** 2, (e.z - HC[2]) / HR[2] ** 2)).normalized()
        p.cyl(0.014, 0.008, tuple(e + nrm * 0.012), axis=tuple(nrm), bevel=0.003, seg=20)
# the box on top, with its light, and where the cable leaves
BOX = round_head(0, 0.05)
with k.part("box", "case", pivot=tuple(BOX), parent="headset", smooth=40) as p:
    p.box((0.15, 0.052, 0.1), (0, 0, 0), r=0.018, seg=4)
with k.part("box_dark", "coal", pivot=tuple(BOX), parent="headset") as p:
    p.box((0.098, 0.026, 0.008), (0, 0.001, 0.049), r=0.0035, seg=2)
    p.cyl(0.0155, 0.026, (0.086, -0.004, -0.018), axis="x", bevel=0.004, seg=20)
with k.part("lamp", "own", pivot=(BOX.x, BOX.y + 0.001, BOX.z + 0.053), parent="headset", smooth=180) as p:
    p.ball(0.0115, (0.028, 0, 0), seg=20, squash=(1, 1, 0.6))

k.export(rays=36, dist=0.11, skip=("lamp", "seeds"), floor=False,
         apart=(("berry", "seeds", "leaves"), ("cup",), ("band", "pods", "pads", "bolts", "box", "box_dark"),
                ("top", "legs", "ramekin", "caramel", "dollop")))
del ball, pill, both
