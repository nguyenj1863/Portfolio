"""
University of Guelph: a support headset, far too large, standing on its own ear
cups, and between them the workstation it belongs to, far too small.

  blender --background --factory-startup --python assets-src/blender/stage/build_guelph.py

The headset stands turned a little (TURN), so that the cup in front shows its
machined outside and the joint of the microphone, and the one behind its
cushion. In its own frame x goes from ear to ear.

  headset         turned about y
    band, pad     the sprung strap, and what lies on the head
    slide_*       where the arms are drawn out
    cup_l, cup_r  turned a little further, each about its own arm
      yoke_*      the fork that holds the cup at two points
      ...         shell, ring, disc, cushion, lining
  boom, mic, lamp the microphone, on the left cup's hub
  cable           from the right cup round the back to the workstation
  plinth, stand, monitor, glass, screen, keyboard, key (one; the scene sets them)
"""
import math
import os
import sys

from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402
from kit import Kit, along, rrect  # noqa: E402

TURN = 21                # degrees: the left cup comes to the front
EAR = 0.655              # from the middle to the middle of a cup
MID = 0.371              # how high that is
R = 0.33                 # a cup is this wide to either side, and
TALL = 1.1               # this much taller than wide
SWING = {"l": 15, "r": 17}   # the cups turned about their arms (degrees), so that each shows its better side

EXIT, OUT = (0.012, -0.236, 0.246), (0.34, -0.42, 0.84)   # where the cable leaves the right cup, in the cup's frame, and which way

k = Kit("guelph")
k.pivot("headset", rot=(0, TURN, 0))


# ---------------------------------------------------------------------------
# the band: an arch that is a little fuller than a circle
# ---------------------------------------------------------------------------
A, B, Y0, POW = 0.682, 0.615, 0.80, 2.18


def arch(n, a0=0.0, a1=180.0, inward=0.0):
    """Points along the arch from the right to the left, as far apart as each other, with the way outward."""
    raw = []
    for i in range(1201):
        w = math.pi * i / 1200
        c, s = math.cos(w), math.sin(w)
        raw.append(Vector((A * math.copysign(abs(c) ** (2 / POW), c), Y0 + B * abs(s) ** (2 / POW), 0)))
    long = [0.0]
    for p, q in zip(raw, raw[1:]):
        long.append(long[-1] + (q - p).length)
    out = []
    j = 0
    for i in range(n + 1):
        want = long[-1] * (a0 + (a1 - a0) * i / n) / 180
        while j < len(long) - 2 and long[j + 1] < want:
            j += 1
        t = (want - long[j]) / (long[j + 1] - long[j])
        p = raw[j].lerp(raw[j + 1], t)
        d = (raw[min(1200, j + 9)] - raw[max(0, j - 8)]).normalized()
        nrm = Vector((d.y, -d.x, 0))
        out.append((p - nrm * inward, nrm, i / n))
    return out


def belt(p, points, half, thick, crown=0.0, m=5):
    """A strap along points: half as wide as half(t), as thick as thick(t), its outside a little round."""
    loops = []
    for q, nrm, t in points:
        w, h = half(t), thick(t)
        r = min(0.46 * h, 0.012)
        loop = []
        for z, y in rrect(2 * w, h, r, m):
            loop.append(q + nrm * (y + (crown * (1 - (z / w) ** 2) if y > 0 else 0)) + Vector((0, 0, z)))
        loops.append(loop)
    p.loft(loops)


ends = lambda t, a, b: a + (b - a) * (math.sin(math.pi * t) ** 0.7)
with k.part("band", "silver", parent="headset", smooth=40) as p:
    belt(p, arch(84), lambda t: ends(t, 0.043, 0.070), lambda t: 0.019, crown=0.004)
with k.part("pad", "slate", parent="headset", smooth=60) as p:
    # what lies on the head: full in the middle, thin at both ends, with a few seams across it
    pts = arch(144, 30, 150, inward=0.0)
    soft = []
    for q, nrm, t in pts:
        full = math.sin(math.pi * t) ** 0.62
        seam = sum(math.exp(-(((t - c) / 0.0075) ** 2)) for c in (0.23, 0.41, 0.59, 0.77))
        h = 0.010 + 0.050 * full - 0.0075 * seam
        soft.append((q - nrm * (0.0115 + h / 2), nrm, t, h, 0.026 + 0.054 * full - 0.0022 * seam))
    loops = []
    for q, nrm, t, h, w in soft:
        loop = []
        for i in range(22):
            a = 2 * math.pi * i / 22
            c, s = math.cos(a), math.sin(a)
            z, y = math.copysign(abs(c) ** 0.55, c), math.copysign(abs(s) ** 0.55, s)
            # flat against the strap, round below
            loop.append(q + nrm * (h / 2 * (y if y > 0 else y * (1.0 + 0.18 * (1 - z * z)))) + Vector((0, 0, w * z)))
        loops.append(loop)
    p.loft(loops)

for side, s in (("l", -1), ("r", 1)):
    x = s * A
    with k.part(f"slide_{side}", "slate", parent="headset", smooth=36) as p:
        # the housing the strap ends in
        p.plate(rrect(0.108, 0.135, 0.03, 7), 0.04, (x, 0.812, 0), axis="x", bevel=0.008, bseg=3)
    with k.part(f"arm_{side}", "silver", parent="headset", smooth=36) as p:
        # what is drawn out of it, with its marks
        p.plate(rrect(0.046, 0.10, 0.008, 4), 0.013, (x, 0.752, 0), axis="x", bevel=0.003)
        p.cyl(0.017, 0.007, (x + s * 0.0225, 0.846, 0), axis="x", bevel=0.0018, seg=28, bseg=1, tone=0.8)
        p.cyl(0.017, 0.007, (x + s * 0.0225, 0.778, 0), axis="x", bevel=0.0018, seg=28, bseg=1, tone=0.8)


# ---------------------------------------------------------------------------
# a cup. Its own frame: x outward, away from the head; the middle of its rim is the origin
# ---------------------------------------------------------------------------
def spin(p, s, profile, seg=96, tone=1.0, tall=TALL):
    """[(radius, how far out)] round the cup's axis, a little taller than wide."""
    bm = lib.lathe(profile, seg)
    base = Matrix.Diagonal((s, 1, 1, 1)) @ Matrix.Diagonal((1, tall, 1, 1)) @ along("x")
    p.add(bm, base=base, tone=tone)


def bend(r, x, a, b, w0, w1, n=8, pw=1.0):
    """Part of an oval in a profile, from one angle to another (degrees; 0: away from the axis, 90: outward)."""
    out = []
    for i in range(n + 1):
        w = math.radians(w0 + (w1 - w0) * i / n)
        c, s = math.cos(w), math.sin(w)
        out.append((r + a * math.copysign(abs(c) ** pw, c), x + b * math.copysign(abs(s) ** pw, s)))
    return out


for side, s in (("l", -1), ("r", 1)):
    k.pivot(f"cup_{side}", (s * EAR, MID, 0), parent="headset", rot=(0, SWING[side] * (1 if side == "l" else -1) * (1 if side == "l" else 1), 0))
    cup = f"cup_{side}"
    with k.part(f"yoke_{side}", "silver", parent=cup, smooth=40) as p:
        # a fork: half round the cup, from one joint to the other
        ry, rz, mx = R * TALL + 0.026, R + 0.026, s * 0.052
        loops = []
        n = 56
        for i in range(n + 1):
            a = math.radians(-7 + 194 * i / n)
            c = Vector((mx, ry * math.sin(a), rz * math.cos(a)))
            out = Vector((0, math.sin(a) / ry, math.cos(a) / rz)).normalized()
            t = abs(math.cos(a))
            half = 0.016 + 0.017 * (1 - t) ** 0.8
            loops.append([c + out * y + Vector((x, 0, 0)) for x, y in rrect(2 * half, 0.0175, 0.0055, 4)])
        p.loft(loops)
        # where the arm turns in it
        p.cyl(0.0265, 0.032, (mx, ry + 0.017, 0), bevel=0.004, seg=40)
    with k.part(f"joint_{side}", "slate", parent=cup, smooth=40) as p:
        for z in (-1, 1):
            p.cyl(0.0285, 0.044, (mx, -0.012, z * (rz + 0.001)), axis="z", bevel=0.004, seg=40)
        p.cyl(0.0185, 0.012, (mx, ry + 0.036, 0), bevel=0.002, seg=32)
    with k.part(f"cap_{side}", "silver", parent=cup, smooth=40) as p:
        for z in (-1, 1):
            p.lathe([(0.0, 0.0045), (0.012, 0.0042), (0.0168, 0.0026), (0.0182, 0.0), (0.0182, -0.004), (0.0, -0.004)], (mx, -0.012, z * (rz + 0.0232)), axis=(0, 0, z), seg=36)
    with k.part(f"cushion_{side}", "slate", parent=cup, smooth=70) as p:
        # soft all round, with a seam near the cup, and thicker below than above as they are
        ring = []
        for i in range(41):
            a = 2 * math.pi * i / 40
            c, d = math.cos(a), math.sin(a)
            x = math.copysign(abs(d) ** 0.72, d)
            r = math.copysign(abs(c) ** 0.78, c)
            ring.append((0.2455 + 0.0835 * r, -0.0655 + 0.0605 * x))
        seam = math.radians(34)
        ring = [(r - (0.0035 * math.exp(-((math.atan2(x + 0.0655, r - 0.2455) - seam) / 0.09) ** 2)), x) for r, x in ring]
        spin(p, s, list(reversed(ring)), 112)
    with k.part(f"lining_{side}", "slate", parent=cup, smooth=30) as p:
        spin(p, s, [(0.0, -0.034), (0.10, -0.0345), (0.176, -0.037), (0.186, -0.03), (0.0, -0.03)], 72)
    with k.part(f"frame_{side}", "slate", parent=cup, smooth=36) as p:
        spin(p, s, [(0.20, -0.0085), (0.322, -0.0085), (0.3265, -0.004), (0.3265, 0.015), (0.3225, 0.019), (0.30, 0.0205)], 112)
        # a groove, and what holds the disc
        spin(p, s, [(0.262, 0.0905), (0.2515, 0.0975), (0.2425, 0.1005), (0.2405, 0.094)], 96)
        if side == "r":
            # the letter that says which ear it is for
            p.text("R", 0.135, 0.004, (-0.0365, 0, 0), rot=(0, -90, 0), bevel=0.0008, tone=1.0, narrow=True)
            # where the cable leaves: low, and toward the viewer
            d = Vector(OUT).normalized()
            at = Vector(EXIT)
            p.cyl(0.019, 0.05, at + d * 0.004, axis=tuple(d), bevel=0.003, seg=28)
            for i in range(4):
                p.cyl(0.0155 - 0.0011 * i, 0.0072, at + d * (0.034 + 0.0092 * i), axis=tuple(d), bevel=0.0018, seg=24, bseg=1)
    with k.part(f"shell_{side}", "silver", parent=cup, smooth=50) as p:
        spin(p, s, [(0.300, 0.0205), (0.3135, 0.0205), (0.3165, 0.0235), *bend(0.262, 0.0245, 0.0545, 0.066, 0, 78, 12, 0.92), (0.262, 0.0895)], 112)
    with k.part(f"disc_{side}", "silver", parent=cup, smooth=30) as p:
        # the outside: turned on a lathe, a little hollow
        rim = 0.2405
        spin(p, s, [(rim, 0.095), (rim, 0.1005), (rim - 0.003, 0.1032), (rim - 0.008, 0.1032), (0.20, 0.0985), (0.14, 0.0955), (0.102, 0.0948)], 112)
    if side == "r":
        with k.part("boss_r", "slate", parent=cup, smooth=40) as p:
            spin(p, s, [(0.104, 0.0935), (0.102, 0.1005), (0.0985, 0.103), (0.092, 0.1035), (0.0, 0.1015)], 72, tall=1.0)

# ---------------------------------------------------------------------------
# the microphone: a hub on the left cup, and a slim arm that comes round to the front
# ---------------------------------------------------------------------------
with k.part("hub", "slate", parent="cup_l", smooth=40) as p:
    spin(p, -1, [(0.104, 0.0935), (0.102, 0.104), (0.098, 0.1075), (0.079, 0.1085), (0.0775, 0.112), (0.0, 0.112)], 72, tall=1.0)
with k.part("hub_cap", "silver", parent="cup_l", smooth=40) as p:
    spin(p, -1, [(0.0745, 0.111), (0.0745, 0.1265), (0.0725, 0.1295), (0.0675, 0.1310), (0.03, 0.1325), (0.0, 0.1325)], 72, tall=1.0)
# (its own frame: x outward is to the left of the picture here, so the way in front of the face is +x)
WAY = [(-0.128, -0.004, 0.045), (-0.1395, -0.012, 0.125), (-0.144, -0.027, 0.235), (-0.134, -0.047, 0.355), (-0.100, -0.066, 0.465), (-0.040, -0.080, 0.552), (0.040, -0.088, 0.612), (0.128, -0.091, 0.645)]
path = lib.catmull([Vector(q) for q in WAY], 72)
with k.part("boom", "silver", parent="cup_l", smooth=50) as p:
    p.tube(path, 0.0112, seg=16, smooth=False, taper=lambda t: 1.55 - 0.62 * min(1.0, t * 4.2) if t < 0.24 else 0.93)
    # where it is clamped in the hub
    d0 = (path[1] - path[0]).normalized()
    p.cyl(0.0205, 0.05, path[0] + d0 * 0.012, axis=tuple(d0), bevel=0.004, seg=30)
tip, dt = path[-1], (path[-1] - path[-3]).normalized()
with k.part("mic", "slate", parent="cup_l", smooth=60) as p:
    p.lathe([(0.0, 0.002), (0.0135, 0.0025), (0.0155, 0.0055), (0.0165, 0.012), (0.0175, 0.0185)], tuple(tip), axis=tuple(dt), seg=36)
    p.lathe([(0.0195, 0.0315), (0.0262, 0.036), (0.0296, 0.0465), (0.0305, 0.0635), (0.0300, 0.0835), (0.0268, 0.1005), (0.0195, 0.1115), (0.0095, 0.1165), (0.0, 0.1172)], tuple(tip), axis=tuple(dt), seg=40)
with k.part("lamp", "slate", parent="cup_l", smooth=40) as p:
    p.lathe([(0.0175, 0.0185), (0.0212, 0.0192), (0.0216, 0.0208), (0.0216, 0.0295), (0.0212, 0.0312), (0.0195, 0.0318)], tuple(tip), axis=tuple(dt), seg=40)

# ---------------------------------------------------------------------------
# the workstation, on a low round plinth
# ---------------------------------------------------------------------------
PX, PZ, PR, PH = 0.018, 0.0, 0.452, 0.118
with k.part("plinth", "porcelain", smooth=30) as p:
    p.lathe([(0.0, PH), (PR - 0.010, PH), (PR - 0.003, PH - 0.0035), (PR, PH - 0.010), (PR, 0.0165), (PR - 0.010, 0.0125), (PR - 0.010, 0.0), (0.0, 0.0)], (PX, 0, PZ), seg=128)
W, H = 0.742, 0.440
MY, MZ = PH + 0.118 + H / 2, -0.055
with k.part("stand", "silver", smooth=34) as p:
    p.plate(rrect(0.246, 0.178, 0.022, 6), 0.0105, (PX, PH + 0.0053, MZ - 0.052), axis="y", bevel=0.0028)
    # the neck: a plate that leans back and carries the screen
    p.plate(rrect(0.132, 0.30, 0.012, 4), 0.0125, (PX, PH + 0.146, MZ - 0.092), axis="z", bevel=0.003, rot=(-9, 0, 0))
    p.box((0.13, 0.13, 0.034), (PX, MY - 0.02, MZ - 0.034), r=0.008, seg=2)
with k.part("monitor", "silver", smooth=34) as p:
    p.plate(rrect(W, H, 0.0285, 8), 0.0215, (PX, MY, MZ), bevel=0.0058, bseg=3)
with k.part("glass", "slate", smooth=30) as p:
    p.plate(rrect(W - 0.0085, H - 0.0085, 0.0245, 8), 0.004, (PX, MY, MZ + 0.0102), bevel=0.0012, bseg=1)
SW, SH = W - 0.036, H - 0.036
with k.part("screen", "own", size=[SW, SH]) as p:
    p.sheet(SW, SH, (PX, MY, MZ + 0.0126))
KW, KD, KZ, TILT = 0.468, 0.172, 0.262, 5.5
k.pivot("keys", (PX, PH, KZ), rot=(TILT, 0, 0), size=[KW, KD])
with k.part("keyboard", "silver", parent="keys", smooth=34) as p:
    p.plate(rrect(KW, KD, 0.0165, 6), 0.0125, (0, 0.0145, 0), axis="y", bevel=0.0035)
    p.box((KW - 0.05, 0.012, 0.014), (0, 0.006, -KD / 2 + 0.028), r=0.003, seg=1, tone=0.6)
with k.part("key", "slate", parent="keys", smooth=34) as p:
    # one of them, a square of one unit; the scene puts it everywhere
    p.plate(rrect(0.0262, 0.0262, 0.0042, 3), 0.0095, (0, 0, 0), axis="y", bevel=0.0022, bseg=1)

# ---------------------------------------------------------------------------
# the cable: smooth where it leaves the cup, coiled where it lies, and in at the back of the plinth
# ---------------------------------------------------------------------------
yaw = math.radians(TURN)
wid = math.radians(TURN - SWING["r"])


def turn_y(v, a):
    return Vector((v.x * math.cos(a) + v.z * math.sin(a), v.y, -v.x * math.sin(a) + v.z * math.cos(a)))


cup_at = turn_y(Vector((EAR, MID, 0)), yaw)
d = Vector(OUT).normalized()
start = cup_at + turn_y(Vector(EXIT) + d * 0.066, wid)
out = turn_y(d, wid)
print("CABLE from", tuple(round(c, 3) for c in start), "along", tuple(round(c, 3) for c in out))
LIE = 0.0425
way = [start, start + out * 0.045, Vector((0.795, LIE, 0.235)), Vector((0.875, LIE, 0.262)), Vector((0.952, LIE, 0.198)), Vector((0.985, LIE, 0.06)), Vector((0.985, LIE, -0.10)), Vector((0.955, LIE, -0.27)), Vector((0.875, LIE, -0.44)),
       Vector((0.745, LIE, -0.575)), Vector((0.575, LIE, -0.655)), Vector((0.40, LIE, -0.645)), Vector((0.27, LIE, -0.575)), Vector((0.198, 0.055, -0.495)), Vector((0.175, 0.06, -0.425))]
line = lib.catmull(way, 520)
long = [0.0]
for a, b in zip(line, line[1:]):
    long.append(long[-1] + (b - a).length)
total = long[-1]
C0, C1 = 0.235, total - 0.20
PITCH, COIL, THIN = 0.0262, 0.0325, 0.0088


def at(s):
    s = max(0.0, min(total, s))
    lo, hi = 0, len(long) - 1
    while hi - lo > 1:
        m = (lo + hi) // 2
        if long[m] <= s:
            lo = m
        else:
            hi = m
    t = (s - long[lo]) / max(1e-9, long[hi] - long[lo])
    return line[lo].lerp(line[hi], t), (line[min(len(line) - 1, hi + 2)] - line[max(0, lo - 2)]).normalized()


pts = []
s = 0.0
while s < total:
    p0, tan = at(s)
    swell = min(1.0, max(0.0, (s - C0) / 0.05)) * min(1.0, max(0.0, (C1 - s) / 0.05))
    swell = swell * swell * (3 - 2 * swell)
    side = tan.cross(Vector((0, 1, 0))).normalized()
    up = side.cross(tan).normalized()
    a = 2 * math.pi * (s - C0) / PITCH
    # smooth ends lie lower than a coil's middle
    drop = Vector((0, -(LIE - THIN - 0.001) * (1 - swell) * min(1.0, max(0.0, (s - 0.06) / 0.08)) * min(1.0, max(0.0, (total - 0.10 - s) / 0.06)), 0))
    pts.append(p0 + drop + (side * math.cos(a) + up * math.sin(a)) * COIL * swell)
    s += PITCH / 13 if swell > 0.01 else 0.011
with k.part("cable", "slate", smooth=60) as p:
    p.tube(pts, THIN, seg=7, smooth=False)
with k.part("jack", "slate", smooth=34) as p:
    p.cyl(0.0165, 0.05, (0.172, 0.06, -0.437), axis=(-0.05, 0, 1), bevel=0.0035, seg=28)

k.export(rays=28, dist=0.13, floor=True, apart=[("key",)])
