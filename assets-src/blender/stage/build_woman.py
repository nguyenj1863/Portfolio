"""
Aasha: the woman the prototype is for. She stands beside the houses, expecting
a child, one hand on her belly, and looks at the phone in the other.

  blender --background --factory-startup --python assets-src/blender/stage/build_woman.py

A figure as an architect would put it into a model: a grown woman of seven and
a half heads, simplified, with only as much of a face as it takes to look down.
Everything here is in parts of her height (1 from her soles to the crown of her
head). S is how tall she stands on the land (m): larger than its houses would
have her, because she must be told at a glance. She faces +z, her left hand is on
the side of +x.

  woman
    dress         ivory, falls from under the bust over the belly
    skin          her upper arms, the arm on the belly, her legs
    shoes
    head          turns at the top of the neck: face, hair, brows
    fore          her left forearm turns at the elbow: hand, mobile, glow
"""
import math
import os
import sys

import numpy as np
from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sdf  # noqa: E402
from kit import Kit, rrect  # noqa: E402
from sdf import V, both, chain, cut, egg, join, pill  # noqa: E402

S = 0.31


def small(f):
    """a shape in parts of her height, at the size she has"""
    return lambda p: S * f(p / S)


def skin(p, f, lo, hi, cell, at=(0, 0, 0), adapt=0.0):
    a = np.array(at)
    g = lambda q: f(q + a)  # noqa: E731
    lo, hi = np.array(lo) - a, np.array(hi) - a
    p.add(sdf.mesh(small(g), lo * S, hi * S, cell * S, adapt=adapt))


def off(q, k=S):
    return tuple(c * k for c in q)


# ---------------------------------------------------------------------------
# where her joints are
# ---------------------------------------------------------------------------
NECK = (0.0, 0.858, -0.012)
SHOULDER_R, ELBOW_R, WRIST_R = (-0.087, 0.789, -0.016), (-0.148, 0.648, -0.066), (-0.094, 0.602, 0.056)
SHOULDER_L, ELBOW_L, WRIST_L = (0.087, 0.789, -0.016), (0.134, 0.648, 0.000), (0.066, 0.700, 0.124)
PHONE = (0.036, 0.752, 0.166)

# ---------------------------------------------------------------------------
# the dress: half widths, and how far it reaches forward and back from her middle
# ---------------------------------------------------------------------------
CUT = [  # height, to a side, forward, back, where her middle is
    (0.150, 0.099, 0.074, 0.076, -0.002),
    (0.220, 0.097, 0.075, 0.074, -0.001),
    (0.320, 0.095, 0.080, 0.072, 0.001),
    (0.420, 0.095, 0.094, 0.070, 0.003),
    (0.480, 0.097, 0.113, 0.070, 0.004),
    (0.530, 0.099, 0.133, 0.065, 0.004),
    (0.580, 0.095, 0.142, 0.056, 0.003),
    (0.630, 0.088, 0.128, 0.050, -0.001),
    (0.675, 0.081, 0.094, 0.049, -0.006),
    (0.705, 0.080, 0.079, 0.050, -0.010),
    (0.740, 0.083, 0.078, 0.051, -0.013),
    (0.775, 0.086, 0.062, 0.050, -0.015),
    (0.805, 0.082, 0.045, 0.043, -0.017),
    (0.830, 0.052, 0.034, 0.034, -0.017),
]
_t = np.array(CUT)
_y = np.linspace(_t[0, 0], _t[-1, 0], 240)


def _even(col):
    v = np.interp(_y, _t[:, 0], _t[:, col])
    k = np.exp(-0.5 * (np.arange(-16, 17) / 6.0) ** 2)
    return np.convolve(np.pad(v, 16, mode="edge"), k / k.sum(), mode="valid")


_cols = [_even(i) for i in range(1, 5)]


def body(p, more=0.0):
    y = np.clip(p[:, 1], _y[0], _y[-1])
    w, f, b, c = (np.interp(y, _y, col) for col in _cols)
    x, z = p[:, 0], p[:, 2] - c
    d = np.where(z > 0, f, b)
    # folds: none where it lies on her, more and more toward the hem
    a = np.arctan2(x / w, z / d)
    deep = 0.055 * sdf.smooth(0.50 - y, 0.0, 0.34)
    fold = 1 + deep * (0.62 * np.cos(9 * a + 0.7 + 1.2 * np.sin(a)) + 0.38 * np.cos(14 * a + 2.1)) + 0.02 * sdf.smooth(0.5 - y, 0, 0.3)
    w, d = (w * fold + more), (d * fold + more)
    k = np.sqrt((x / w) ** 2 + (z / d) ** 2)
    g = np.sqrt((x / (w * w)) ** 2 + (z / (d * d)) ** 2)
    return np.where(g > 1e-6, (k - 1) * k / np.maximum(g, 1e-6), -0.05)


def dress(p):
    d = np.maximum(body(p), p[:, 1] - 0.836)
    # sleeves to above the elbow
    for a, b in ((SHOULDER_R, ELBOW_R), (SHOULDER_L, ELBOW_L)):
        a, b = V(*a), V(*b)
        end = a + (b - a) * 0.66
        s = pill(p, a, end, 0.0325, 0.0345)
        s = cut(s, (end - p) @ ((b - a) / np.linalg.norm(b - a)), 0.007)
        d = join(d, s, 0.030)
    # a neckline, and a seam under the bust
    d = cut(d, egg(p, (0, 0.858, 0.030), (0.048, 0.062, 0.062)), 0.006)
    seam = 0.0022 * np.exp(-(((p[:, 1] - (0.692 - 0.10 * p[:, 2])) / 0.0052) ** 2))
    d = d + seam
    return both(d, 0.166 - p[:, 1], 0.012)


# ---------------------------------------------------------------------------
# her arms and hands
# ---------------------------------------------------------------------------
def fingers(p, tips, r=0.0068, w=0.0035):
    d = None
    for line in tips:
        e = chain(p, line, [r * 1.05, r, r * 0.86][: len(line)] if len(line) < 4 else [r * 1.05, r, r * 0.95, r * 0.8], 0.004)
        d = e if d is None else join(d, e, w)
    return d


def on_belly(x, y, up=0.006):
    """a place on the dress over her belly"""
    zs = np.linspace(0.02, 0.2, 400)
    q = np.stack([np.full(400, x), np.full(400, y), zs], 1)
    d = body(q)
    return (x, y, float(np.interp(0.0, d, zs)) + up)


# (the hand follows the curve it lies on)
palm = on_belly(-0.066, 0.601, 0.0085)
RIGHT = [[palm, on_belly(-0.036, 0.601 + dy * 0.9, 0.0075), on_belly(-0.010 - 0.004 * abs(i - 1), 0.598 + dy * 1.35, 0.0068)] for i, dy in enumerate((0.0165, 0.0055, -0.0055, -0.0155))]
THUMB = [palm, on_belly(-0.056, 0.624, 0.0085), on_belly(-0.040, 0.634, 0.0078)]


def between(a, b, t):
    return tuple(V(*a) + (V(*b) - V(*a)) * t)


# (what is inside her sleeves and under the hem is left out)
def right_arm(p):
    d = chain(p, [between(SHOULDER_R, ELBOW_R, 0.56), ELBOW_R], [0.0242, 0.0218])
    d = join(d, chain(p, [ELBOW_R, tuple((V(*ELBOW_R) * 0.6 + V(*WRIST_R) * 0.4)), WRIST_R], [0.0218, 0.0222, 0.0142], 0.01), 0.012)
    d = join(d, egg(p, tuple((V(*palm) + V(*WRIST_R)) / 2 + V(0.004, 0, 0.002)), (0.024, 0.0185, 0.0115), (0, -48, 0)), 0.014)
    d = join(d, fingers(p, RIGHT), 0.008)
    return join(d, fingers(p, [THUMB], 0.0072), 0.006)


def left_upper(p):
    return chain(p, [between(SHOULDER_L, ELBOW_L, 0.56), ELBOW_L], [0.0242, 0.0218])


# the phone looks at her face; its frame: across, along, out of its glass
EYES = V(0.0, 0.918, 0.052)
_n = EYES - V(*PHONE)
_n /= np.linalg.norm(_n)
_a = np.cross(V(0, 1, 0), _n)
_a /= np.linalg.norm(_a)
_u = np.cross(_n, _a)
FRAME = np.stack([_a, _u, _n])
W, H, D = 0.050, 0.098, 0.0085


def in_phone(p):
    return (p - V(*PHONE)) @ FRAME.T


def of_phone(x, y, z):
    return tuple(V(*PHONE) + V(x, y, z) @ FRAME)


def left_hand(p):
    d = chain(p, [ELBOW_L, tuple(V(*ELBOW_L) * 0.6 + V(*WRIST_L) * 0.4), WRIST_L], [0.0218, 0.0222, 0.0142], 0.01)
    heel = of_phone(0.012, -0.034, -0.017)
    d = join(d, egg(p, heel, (0.017, 0.019, 0.013), (20, 0, 0)), 0.018)
    d = join(d, chain(p, [WRIST_L, heel], [0.0142, 0.0135]), 0.010)
    # four fingers behind it and round its edge, the thumb along the other one
    hold = [[of_phone(0.014, y0, -0.015), of_phone(-0.016, y0 + 0.004, -0.0125), of_phone(-0.0305, y0 + 0.006, -0.002)] for y0 in (-0.028, -0.014, 0.000, 0.013)]
    d = join(d, fingers(p, hold, 0.0066, 0.003), 0.008)
    return join(d, fingers(p, [[heel, of_phone(0.0305, -0.022, -0.004), of_phone(0.0275, 0.002, 0.006)]], 0.0074), 0.007)


# ---------------------------------------------------------------------------
# her head, as it is when she looks straight ahead
# ---------------------------------------------------------------------------
def face(p):
    d = egg(p, (0, 0.936, -0.002), (0.0465, 0.056, 0.0555))
    d = join(d, egg(p, (0, 0.905, 0.018), (0.0345, 0.040, 0.0335)), 0.026)
    d = join(d, egg(p, (0, 0.8765, 0.034), (0.0145, 0.0115, 0.0125)), 0.018)
    # the sockets, the nose, the lips
    for s in (-1, 1):
        d = cut(d, egg(p, (s * 0.0205, 0.924, 0.0625), (0.0145, 0.0095, 0.0115)), 0.010)
        d = join(d, egg(p, (s * 0.0195, 0.9205, 0.0445), (0.0105, 0.0072, 0.0095)), 0.004)
        d = join(d, egg(p, (s * 0.0455, 0.915, -0.004), (0.0065, 0.0135, 0.0095)), 0.005)
    d = join(d, chain(p, [(0, 0.926, 0.0535), (0, 0.9075, 0.0625)], [0.0042, 0.0058]), 0.008)
    d = join(d, egg(p, (0, 0.9055, 0.0585), (0.0092, 0.0045, 0.0050)), 0.005)
    d = join(d, egg(p, (0, 0.8925, 0.0500), (0.0125, 0.0036, 0.0052)), 0.004)
    d = join(d, egg(p, (0, 0.8868, 0.0485), (0.0100, 0.0036, 0.0050)), 0.004)
    return join(d, chain(p, [(0, 0.905, -0.012), (0, 0.800, -0.022)], [0.0255, 0.0272]), 0.014)


def hair(p):
    d = egg(p, (0, 0.941, -0.0065), (0.0525, 0.0605, 0.0605))
    # down to the nape
    d = join(d, egg(p, (0, 0.905, -0.034), (0.041, 0.038, 0.030)), 0.020)
    # parted in the middle, drawn back over the ears
    front = egg(p, (0, 0.901, 0.072), (0.0415, 0.0665, 0.062))
    d = cut(d, front, 0.006)
    side = np.abs(p[:, 0])
    d = both(d, (0.873 - 0.62 * (p[:, 2] + 0.034) - p[:, 1]) * 0.85, 0.008)
    part = 0.0036 * np.exp(-((side / 0.0028) ** 2)) * sdf.smooth(p[:, 1], 0.955, 0.975) * sdf.smooth(p[:, 2], -0.035, -0.005)
    # combed: shallow furrows from the parting to the knot
    a = np.arctan2(p[:, 1] - 0.905, p[:, 2] + 0.078)
    comb = 0.0011 * np.sin(a * 46 + 9 * side / 0.05)
    # the knot low at the back
    knot = egg(p, (0, 0.902, -0.0815), (0.0345, 0.0320, 0.0265))
    b = np.arctan2(p[:, 1] - 0.902, p[:, 0])
    turn = 0.0013 * np.sin(b * 3 + np.hypot(p[:, 0], p[:, 1] - 0.902) * 520)
    return join(d + part + comb, knot + turn, 0.007)


# ---------------------------------------------------------------------------
# her legs and shoes: she stands on one leg a little more than on the other
# ---------------------------------------------------------------------------
FEET = [(-0.044, 0.012, 7), (0.043, -0.016, 12)]  # to a side, forward, turned out


def legs(p):
    d = None
    for x, z, _ in FEET:
        e = chain(p, [(x * 0.98, 0.195, z * 0.7 - 0.014), (x, 0.140, z - 0.020), (x, 0.045, z - 0.030)], [0.0275, 0.0275, 0.0178], 0.01)
        d = e if d is None else np.minimum(d, e)
    return d


def shoes(p):
    d = None
    for x, z, out in FEET:
        a = math.radians(out) * (1 if x > 0 else -1)
        ahead = V(math.sin(a), 0, math.cos(a))
        c = V(x, 0, z - 0.030)
        q = p.copy()
        q[:, 1] = q[:, 1] * 1.42
        heel, ball, toe = c + V(0, 0.030, 0) - ahead * 0.010, c + V(0, 0.026, 0) + ahead * 0.050, c + V(0, 0.022, 0) + ahead * 0.078
        e = chain(q, [tuple(heel), tuple(ball), tuple(toe)], [0.0225, 0.0230, 0.0165], 0.012)
        # low at the front, open round the ankle
        e = cut(e, egg(p, tuple(c + V(0, 0.046, 0) + ahead * 0.016), (0.0205, 0.0170, 0.040), (0, math.degrees(a), 0)), 0.003)
        d = e if d is None else np.minimum(d, e)
    return np.maximum(d, 0.0005 - p[:, 1])


# ---------------------------------------------------------------------------
k = Kit("woman")
k.pivot("woman")
with k.part("dress", "porcelain", parent="woman", smooth=60) as p:
    skin(p, dress, (-0.21, 0.14, -0.14), (0.21, 0.87, 0.18), 0.0142)
with k.part("skin", "body", parent="woman", smooth=60) as p:
    skin(p, right_arm, (-0.19, 0.55, -0.11), (0.03, 0.77, 0.19), 0.0078)
    skin(p, left_upper, (0.05, 0.60, -0.06), (0.18, 0.77, 0.05), 0.0130)
    skin(p, legs, (-0.09, 0.02, -0.08), (0.09, 0.24, 0.05), 0.0130)
with k.part("shoes", "coal", parent="woman", smooth=60) as p:
    skin(p, shoes, (-0.10, -0.02, -0.09), (0.12, 0.07, 0.12), 0.0105)

k.pivot("head", at=off(NECK), parent="woman")
with k.part("face", "body", parent="head", smooth=60) as p:
    skin(p, face, (-0.07, 0.77, -0.08), (0.07, 1.01, 0.09), 0.0084, NECK)
with k.part("hair", "coal", parent="head", smooth=60) as p:
    skin(p, hair, (-0.07, 0.84, -0.13), (0.07, 1.02, 0.08), 0.0088, NECK)
with k.part("brows", "coal", parent="head", smooth=60) as p:
    n = V(*NECK)
    for s in (-1, 1):
        for y, z, r, w in ((0.9405, 0.0525, 0.0019, 0.013), (0.9195, 0.0535, 0.0017, 0.0095)):
            line = [(V(s * (0.0195 + t * w), y - 0.0035 * t * t, z - 0.0052 * t * t - 0.0018 * t) - n) * S for t in (-1, -0.5, 0, 0.5, 1)]
            p.tube([tuple(q) for q in line], r * S, seg=5, samples=6)

k.pivot("fore", at=off(ELBOW_L), parent="woman")
with k.part("hand", "body", parent="fore", smooth=60) as p:
    skin(p, left_hand, (-0.03, 0.60, -0.04), (0.18, 0.82, 0.22), 0.0074, ELBOW_L)


def phone(p, w, h, d, z, r):
    turned = Matrix([[*(float(FRAME[j][i]) for j in range(3)), 0] for i in range(3)] + [[0, 0, 0, 1]])
    at = off(V(*of_phone(0, 0, z)) - V(*ELBOW_L))
    p.plate(rrect(w * S, h * S, r * S, 4), d * S, bevel=min(0.0012, d / 4) * S, bseg=1)
    bm, tone = p.pieces.pop()
    p.add(bm, at, None, tone, turned)


with k.part("mobile", "coal", parent="fore", smooth=40) as p:
    phone(p, W, H, D, 0, 0.0085)
with k.part("glow", "body", parent="fore", smooth=40) as p:
    phone(p, W - 0.006, H - 0.007, 0.002, D / 2 + 0.001, 0.0062)

if __name__ == "__main__":
    k.export(rays=40, dist=0.045, floor=True, strength=1.1, skip=("glow",))
