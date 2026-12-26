"""
Code Ninjas: a ninja folded from paper, in a long low step.

  blender --background --factory-startup --python assets-src/blender/stage/build_codeninjas.py

It is made in its own frame, in which it faces +z and its left hand is at +x,
and then stands turned (TURN), so that the visitor sees it from the front and
from its right side. Every piece is a node of its own whose pivot lies on the
crease it is folded along; the scene opens them (codeninjas.fold.ts).
"""
import math
import os
import sys

from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit  # noqa: E402
from paper import fold, hull, kite, pleats  # noqa: E402

V = Vector
TURN = 55
k = Kit("codeninjas")
k.pivot("ninja", rot=(0, TURN, 0))
ABS = {"ninja": V((0, 0, 0))}


def rot(y=0.0, x=0.0, z=0.0):
    return (Matrix.Rotation(math.radians(y), 3, "Y") @ Matrix.Rotation(math.radians(x), 3, "X") @ Matrix.Rotation(math.radians(z), 3, "Z"))


def piece(name, look, at, parent="ninja", axis=None, smooth=16, **extras):
    """`at`: its pivot, in the ninja's frame like everything else here; `axis`: which way the crease runs that it turns about."""
    at = V(at)
    ABS[name] = at
    if axis is not None:
        extras["axis"] = [round(c, 4) for c in V(axis).normalized()]
    return k.part(name, look, pivot=tuple(at - ABS[parent]), parent=parent, smooth=smooth, **extras)


WAIST = V((0, 0.665, 0))
_T = rot(y=-22, x=5)
NECK = WAIST + _T @ V((0, 0.418, 0))
_H = rot(y=-38, x=3)


def T(x, y, z):
    """a point of the trunk: from the middle of the belt"""
    return WAIST + _T @ V((x, y, z))


def H(x, y, z):
    """a point of the head: from the neck"""
    return NECK + _H @ V((x, y, z))


def both(make):
    return [f for s in (-1, 1) for f in make(s)]


def oriented(faces, centre):
    """turn every face so that it looks away from a point"""
    out = []
    c = V(centre)
    for f in faces:
        f = [V(q) for q in f]
        n = sum(((f[i] - f[0]).cross(f[i + 1] - f[0]) for i in range(1, len(f) - 1)), V((0, 0, 0)))
        out.append(f if n.dot(sum(f, V((0, 0, 0))) / len(f) - c) > 0 else list(reversed(f)))
    return out


# ---------------------------------------------------------------------------
# the legs: pleated trousers, shins wound in dark paper, pointed feet
# ---------------------------------------------------------------------------
def across(n):
    """for a ring whose axis goes down along n: its two directions, the second one to the front"""
    n = V(n).normalized()
    e2 = (V((0, 0, 1)) - n * n.z).normalized()
    return e2.cross(n), e2


LEGS = {
    # the right one, stretched back: it is the one that is seen
    "r": dict(hip=(-0.06, 0.69, -0.005), knee=(-0.165, 0.395, -0.325), ankle=(-0.215, 0.085, -0.665), toe=(-0.62, 0, 0.78), n1=(-0.195, -0.56, -0.80), hem=(-0.198, 0.232, -0.505), n2=(-0.10, -0.76, -0.64), r1=(0.112, 0.125), r2=(0.138, 0.155)),
    # the left one, bent, in front
    "l": dict(hip=(0.06, 0.69, 0.005), knee=(0.150, 0.485, 0.375), ankle=(0.150, 0.085, 0.375), toe=(0.06, 0, 1), n1=(0.10, -0.80, 0.58), hem=(0.150, 0.265, 0.372), n2=(0, -0.985, -0.17), r1=(0.112, 0.122), r2=(0.132, 0.150)),
}
for s, g in LEGS.items():
    rings = [
        (g["hip"], (1, 0, 0), (0, 0, 1), 0.070, 0.088, 0.05),
        (g["knee"], *across(g["n1"]), *g["r1"], 0.10),
        (g["hem"], *across(g["n2"]), *g["r2"], 0.13),
    ]
    with piece(f"trouser_{s}", "porcelain", g["hip"], bone=[round(c, 4) for q in (g["knee"], g["hem"]) for c in V(q) - V(g["hip"])], ankle=[round(c, 4) for c in V(g["ankle"]) - V(g["hip"])]) as p:
        fold(p, pleats(rings, 9, start=0.2 if s == "r" else -0.1, lap=0.34), outward=True, origin=g["hip"], grain=0.045)
    knee, ankle, hem = V(g["knee"]), V(g["ankle"]), V(g["hem"])
    d = (ankle - hem).normalized()
    a1, a2 = across(d)
    top = hem - d * 0.05
    with piece(f"shin_{s}", "slate", top, parent=f"trouser_{s}") as p:
        ring = lambda c, r, m=6, o=0.3: [c + a1 * math.cos(o + 2 * math.pi * i / m) * r + a2 * math.sin(o + 2 * math.pi * i / m) * r for i in range(m)]
        fold(p, hull(ring(top, 0.064) + ring(ankle, 0.037)), t=0, outward=True, origin=top)
        for u in (0.40, 0.60, 0.80):
            c = top.lerp(ankle, u)
            r = 0.064 + (0.037 - 0.064) * u + 0.0035
            q = top.lerp(ankle, u + 0.085)
            r2 = 0.064 + (0.037 - 0.064) * (u + 0.085) + 0.0035
            A, B = ring(c, r), ring(q, r2)
            fold(p, [[A[i], B[i], B[(i + 1) % 6], A[(i + 1) % 6]] for i in range(6)], t=0.0035, outward=True, origin=top, crease=0.0008)
    t = V(g["toe"]).normalized()
    w = t.cross(V((0, 1, 0))).normalized()
    a = V((ankle.x, 0, ankle.z))
    with piece(f"foot_{s}", "porcelain", ankle, parent=f"trouser_{s}") as p:
        pts = [a - t * 0.062 - w * 0.026, a - t * 0.062 + w * 0.026, a + t * 0.085 - w * 0.050, a + t * 0.085 + w * 0.050, a + t * 0.200 + V((0, 0.014, 0)),
               a - t * 0.050 - w * 0.034 + V((0, 0.10, 0)), a - t * 0.050 + w * 0.034 + V((0, 0.10, 0)), a + t * 0.040 - w * 0.036 + V((0, 0.098, 0)), a + t * 0.040 + w * 0.036 + V((0, 0.098, 0)),
               a + t * 0.105 + V((0, 0.062, 0))]
        fold(p, hull(pts), t=0, outward=True, origin=ankle)

# ---------------------------------------------------------------------------
# the trunk: a jacket that is crossed in front, its collar, the shoulders, the belt
# ---------------------------------------------------------------------------
with piece("jacket", "porcelain", WAIST) as p:
    pts = [T(x, y, z) for x, y, z in (
        (-0.086, 0, 0.050), (0.086, 0, 0.050), (-0.092, 0, -0.045), (0.092, 0, -0.045), (0, 0, 0.076), (0, 0, -0.074),
        (-0.148, 0.232, 0.056), (0.148, 0.232, 0.056), (-0.156, 0.240, -0.052), (0.156, 0.240, -0.052), (0, 0.245, 0.106), (0, 0.262, -0.104),
        (-0.198, 0.362, -0.004), (0.198, 0.362, -0.004), (-0.058, 0.412, 0.012), (0.058, 0.412, 0.012), (0, 0.412, -0.058))]
    fold(p, hull(pts), t=0, outward=True, origin=WAIST, print_=(T(0.15, 0.325, -0.1), _T @ V((-1, 0.14, 0)), _T @ V((0.14, 1, 0)), lambda n: n.dot(_T @ V((0, 0, -1))) > 0.6))
# the left side goes over the right one
over = [(0.070, 0.418, 0.026), (0.156, 0.360, 0.036), (0.160, 0.232, 0.066), (0.094, -0.012, 0.060), (0.0, -0.012, 0.088), (-0.068, -0.012, 0.070), (-0.006, 0.232, 0.121)]
with piece("over", "porcelain", T(0.094, 0, 0.060), parent="jacket", axis=tuple(T(0.160, 0.232, 0.066) - T(0.094, -0.012, 0.060))) as p:
    q = [T(*c) for c in over]
    fold(p, [[q[0], q[6], q[2], q[1]], [q[6], q[4], q[3], q[2]], [q[6], q[5], q[4]]], origin=T(0.094, 0, 0.060), t=0.006)
under = [(-0.070, 0.418, 0.026), (-0.156, 0.360, 0.036), (-0.158, 0.232, 0.064), (-0.094, -0.012, 0.058), (-0.05, -0.012, 0.076), (0.02, 0.232, 0.113)]
with piece("under", "porcelain", T(-0.094, 0, 0.058), parent="jacket", axis=tuple(T(-0.158, 0.232, 0.064) - T(-0.094, -0.012, 0.058))) as p:
    q = [T(*c) for c in under]
    fold(p, [[q[0], q[1], q[2], q[5]], [q[5], q[2], q[3], q[4]]], origin=T(-0.094, 0, 0.058), t=0.005)
# the collar: a dark band round the neck that follows the two edges
with piece("collar", "slate", T(0, 0.418, -0.056), parent="jacket") as p:
    o = T(0, 0.418, -0.056)
    l = [(0.004, 0.436, -0.072), (0.058, 0.436, -0.028), (0.066, 0.428, 0.030), (0.001, 0.236, 0.1265), (-0.066, 0.004, 0.077)]
    l2 = [(0.004, 0.400, -0.080), (0.080, 0.400, -0.034), (0.096, 0.390, 0.035), (0.036, 0.228, 0.1230), (-0.026, -0.008, 0.088)]
    fold(p, oriented([[T(*l[i]), T(*l2[i]), T(*l2[i + 1]), T(*l[i + 1])] for i in range(4)], T(0, 0.3, 0)), origin=o, t=0.006)
    r = [(-0.004, 0.436, -0.072), (-0.058, 0.436, -0.028), (-0.066, 0.428, 0.030), (0.016, 0.228, 0.1170)]
    r2 = [(-0.004, 0.400, -0.080), (-0.080, 0.400, -0.034), (-0.096, 0.390, 0.035), (-0.022, 0.224, 0.1160)]
    fold(p, oriented([[T(*r[i]), T(*r2[i]), T(*r2[i + 1]), T(*r[i + 1])] for i in range(3)], T(0, 0.3, 0)), origin=o, t=0.005)
for s, n in ((-1, "r"), (1, "l")):
    root = T(s * 0.054, 0.415, 0.0)
    with piece(f"wing_{n}", "porcelain", root, parent="jacket", axis=tuple(_T @ V((0, 0, 1)))) as p:
        q = lambda x, y, z: T(s * x, y, z)
        ridge, tip = [q(0.054, 0.426, -0.004), q(0.160, 0.411, -0.004)], q(0.284, 0.336, -0.012)
        front = [q(0.074, 0.406, 0.056), q(0.172, 0.340, 0.080)]
        back = [q(0.074, 0.406, -0.064), q(0.172, 0.344, -0.090)]
        fold(p, oriented([[ridge[0], front[0], front[1], ridge[1]], [ridge[1], front[1], tip], [ridge[0], ridge[1], back[1], back[0]], [ridge[1], tip, back[1]]], T(s * 0.15, 0.25, 0)), origin=root, t=0.006)
with piece("belt", "slate", WAIST, parent="jacket") as p:
    ring = [(0, 0.092), (0.070, 0.078), (0.108, 0.030), (0.110, -0.036), (0.064, -0.080), (0, -0.086), (-0.064, -0.080), (-0.110, -0.036), (-0.108, 0.030), (-0.070, 0.078)]
    rows = [[T(x * f, y, z * f) for x, z in ring] for y, f in ((-0.032, 1.0), (0.0, 1.06), (0.034, 1.0))]
    fold(p, [[a[i], b[i], b[(i + 1) % 10], a[(i + 1) % 10]] for a, b in zip(rows, rows[1:]) for i in range(10)], outward=True, origin=WAIST, t=0.005)
    # its knot, at the side that is seen
    c = T(-0.056, 0.002, 0.093)
    n = (_T @ V((-0.40, 0, 0.92))).normalized()
    s = V((0, 1, 0)).cross(n).normalized()
    u = n.cross(s)
    fold(p, oriented([[c + u * 0.032, c + s * 0.034, c + n * 0.016], [c + s * 0.034, c - u * 0.032, c + n * 0.016], [c - u * 0.032, c - s * 0.034, c + n * 0.016], [c - s * 0.034, c + u * 0.032, c + n * 0.016]], c - n), origin=WAIST, t=0.004)
    for dx, long in ((-0.42, 0.165), (0.30, 0.135)):
        fold(p, kite(c - u * 0.012 + n * 0.004, c - u * long + s * dx * 0.12 + n * 0.020, s, 0.030, at=0.72, lift=0.005, up=n, narrow=0.72), origin=WAIST, t=0.004)

# the skirts of the jacket
FLAPS = {
    # name: root, tip, side, how wide, where it looks, the print
    "front": (T(0.02, -0.02, 0.080), V((0.085, 0.395, 0.440)), (1, 0, 0), 0.190, (0, 0.8, 0.6)),
    "right": (T(-0.094, -0.02, 0.018), V((-0.330, 0.365, 0.045)), (0, 0, 1), 0.200, (-1, 0.55, 0.1)),
    "back": (T(-0.02, -0.02, -0.076), V((-0.125, 0.385, -0.430)), (-1, 0, 0), 0.190, (-0.1, 0.8, -0.6)),
    "left": (T(0.096, -0.02, -0.004), V((0.300, 0.360, -0.050)), (0, 0, 1), 0.190, (1, 0.55, 0)),
}
for name, (root, tip, side, wide, up) in FLAPS.items():
    with piece(f"skirt_{name}", "porcelain", root, axis=side) as p:
        d = (tip - root).normalized()
        across_ = V(side).normalized()
        fold(p, kite(root, tip, side, wide, at=0.42, lift=0.018, up=up), origin=root, t=0.006, print_=(root - across_ * 0.080 + d * 0.030, across_, -d, None))

# ---------------------------------------------------------------------------
# the arms. The right one is stretched back; the left hand makes a sign before the chest
# ---------------------------------------------------------------------------
SR, ER, WR = T(-0.198, 0.358, -0.006), V((-0.340, 0.905, -0.205)), V((-0.452, 0.800, -0.392))
with piece("sleeve_r", "porcelain", SR, parent="jacket") as p:
    pit = T(-0.142, 0.215, -0.004)
    hang = V((-0.470, 0.545, -0.380))
    inn = V((0.052, 0.0, -0.030))
    arm = (WR - SR).normalized()
    outer = [[SR, ER, pit], [ER, hang, pit], [ER, WR, hang]]
    fold(p, oriented(outer, (0.2, 0.8, -0.2)), origin=SR, t=0.006, print_=(WR + V((0, -0.028, 0)) + arm * 0.02, -arm, V((0, 1, 0)) - arm * arm.y, None))
    fold(p, oriented([[q + inn if q is hang else q for q in f] for f in outer], (-2, 0.8, -0.2)), origin=SR, t=0.005)


def round_arm(c, e, r0, r1, m=6):
    d = (V(e) - V(c)).normalized()
    a1, a2 = across(d)
    ring = lambda q, r: [q + a1 * math.cos(2 * math.pi * i / m) * r + a2 * math.sin(2 * math.pi * i / m) * r for i in range(m)]
    return hull(ring(V(c), r0) + ring(V(e), r1)), d, a1, a2


def fist(b, d, s, u):
    """a closed hand, folded as small as that: from the wrist along d; s is across the knuckles, u the back of the hand"""
    return hull([b + s * 0.024 + u * 0.014, b - s * 0.024 + u * 0.014, b + s * 0.022 - u * 0.016, b - s * 0.022 - u * 0.016,
                 b + d * 0.046 + s * 0.034 + u * 0.022, b + d * 0.046 - s * 0.030 + u * 0.022, b + d * 0.074 + s * 0.028 + u * 0.004, b + d * 0.074 - s * 0.026 + u * 0.004,
                 b + d * 0.060 + s * 0.030 - u * 0.026, b + d * 0.056 - s * 0.028 - u * 0.026])


with piece("wrist_r", "slate", ER, parent="sleeve_r") as p:
    c, e = ER.lerp(WR, 0.45) + V((0.018, -0.045, 0)), WR + (WR - ER).normalized() * 0.050 + V((0.010, -0.040, 0))
    faces, d, a1, a2 = round_arm(c, e, 0.036, 0.027)
    fold(p, faces, t=0, outward=True, origin=ER)
with piece("hand_r", "porcelain", WR, parent="sleeve_r") as p:
    fold(p, fist(e, d, V((0, 1, 0)) - d * d.y, V((-0.95, 0, 0.3))), t=0, outward=True, origin=WR)

SL, EL, WL = T(0.198, 0.358, -0.006), V((0.241, 0.840, 0.344)), V((0.030, 0.975, 0.322))
with piece("sleeve_l", "porcelain", SL, parent="jacket") as p:
    pit = T(0.142, 0.212, 0.012)
    low = V((0.262, 0.700, 0.352))
    hang = V((0.095, 0.655, 0.352))
    fold(p, oriented([[SL, EL, pit], [pit, EL, low]], T(0.6, 0.2, 0.9)), origin=SL, t=0.006)
    fold(p, oriented([[EL, WL, hang], [EL, hang, low]], (0.5, 0.8, 0.0)), origin=SL, t=0.006)
    far = V((0.030, 0.0, -0.050))
    fold(p, oriented([[EL, WL + far * 0.3, hang + far], [EL, hang + far, low + far * 0.4]], (-0.6, 0.8, 0.9)), origin=SL, t=0.006)
    fold(p, oriented([[SL, EL, low + far * 0.4, pit + V((0.02, -0.01, -0.03))]], T(-0.6, 0.2, 0.3)), origin=SL, t=0.006)
with piece("wrist_l", "slate", WL, parent="sleeve_l") as p:
    e2 = WL + (WL - EL).normalized() * 0.040 + V((0.0, -0.012, 0.0))
    faces, d, a1, a2 = round_arm(EL.lerp(WL, 0.55) + V((0.01, -0.050, -0.01)), e2, 0.036, 0.027)
    fold(p, faces, t=0, outward=True, origin=WL)
with piece("hand_l", "porcelain", WL, parent="sleeve_l") as p:
    # open and flat, held up before the chest
    face = V((-0.70, 0, 0.71))
    s = V((0, 1, 0)).cross(face).normalized()
    b = e2 - d * 0.004
    up_ = V((-0.10, 1, 0.03)).normalized()
    fold(p, hull([b + s * 0.020, b - s * 0.020, b + up_ * 0.056 + s * 0.030, b + up_ * 0.050 - s * 0.030, b + up_ * 0.142 + s * 0.012, b + up_ * 0.134 - s * 0.013, b + up_ * 0.150,
                  b + up_ * 0.050 + face * 0.014, b + up_ * 0.050 - face * 0.012]), t=0, outward=True, origin=WL)
    # the thumb lies close to it
    q = b + up_ * 0.022 - s * 0.024
    fold(p, hull([q, q + up_ * 0.030 + s * 0.006, q + up_ * 0.020 - s * 0.016, q + up_ * 0.066 - s * 0.016, q + up_ * 0.026 + face * 0.012 - s * 0.006, q + up_ * 0.026 - face * 0.008 - s * 0.006]), t=0, outward=True, origin=WL, crease=0.001)

# ---------------------------------------------------------------------------
# the head: a hood, a mask, and nothing but shade between them
# ---------------------------------------------------------------------------
F1, F2, F3, F4, F5, F6, F7 = (0, 0.212, 0.106), (0, 0.268, 0.060), (0, 0.290, -0.014), (0, 0.262, -0.088), (0, 0.192, -0.124), (0, 0.100, -0.114), (0, -0.004, -0.072)
side = lambda s: dict(S1=(s * 0.080, 0.206, 0.062), S2=(s * 0.066, 0.258, 0.026), S3=(s * 0.074, 0.250, -0.050), S4=(s * 0.092, 0.192, -0.046), S5=(s * 0.097, 0.138, 0.026), S6=(s * 0.092, 0.100, -0.052), S7=(s * 0.056, -0.004, -0.044), S8=(s * 0.066, 0.006, 0.026))
with piece("hood", "porcelain", NECK, parent="jacket") as p:
    faces = []
    for s in (-1, 1):
        q = side(s)
        S1, S2, S3, S4, S5, S6, S7, S8 = (q[f"S{i}"] for i in range(1, 9))
        faces += [[F1, S1, S2, F2], [F2, S2, F3], [S2, S3, F3], [F3, S3, F4], [S3, S4, F5, F4], [S1, S4, S3, S2], [S1, S5, S6, S4], [S4, S6, F6, F5], [S5, S8, S7, S6], [S6, S7, F7, F6]]
    fold(p, oriented([[H(*c) for c in f] for f in faces], H(0, 0.14, 0)), origin=NECK, t=0.005)
with piece("shade", "slate", NECK, parent="hood") as p:
    fold(p, oriented([[H(*c) for c in f] for f in both(lambda s: [[(0, 0.205, 0.096), (s * 0.076, 0.202, 0.044), (s * 0.084, 0.110, 0.030), (0, 0.110, 0.092)]])], H(0, 0.15, 0)), origin=NECK, t=0)
with piece("mask", "porcelain", H(0, 0.0, 0.05), parent="hood", axis=tuple(_H @ V((1, 0, 0)))) as p:
    NR, MC, CH = (0, 0.140, 0.138), (0, 0.066, 0.128), (0, -0.020, 0.086)
    faces = []
    for s in (-1, 1):
        CK, JM = (s * 0.1005, 0.139, 0.032), (s * 0.071, -0.002, 0.030)
        faces += [[NR, CK, MC], [CK, JM, MC], [MC, JM, CH]]
    fold(p, oriented([[H(*c) for c in f] for f in faces], H(0, 0.08, 0)), origin=H(0, 0.0, 0.05), t=0.005)
with piece("scarf", "slate", NECK, parent="hood") as p:
    up_ = [(0, 0.004, 0.070), (0.062, 0.018, 0.026), (0.054, 0.010, -0.050), (0, 0.006, -0.076), (-0.054, 0.010, -0.050), (-0.062, 0.018, 0.026)]
    lo_ = [(0, -0.056, 0.090), (0.086, -0.026, 0.032), (0.072, -0.022, -0.060), (0, -0.034, -0.094), (-0.072, -0.022, -0.060), (-0.086, -0.026, 0.032)]
    fold(p, [[H(*up_[i]), H(*lo_[i]), H(*lo_[(i + 1) % 6]), H(*up_[(i + 1) % 6])] for i in range(6)], outward=True, origin=NECK, t=0.005)

# ---------------------------------------------------------------------------
# the headband
# ---------------------------------------------------------------------------
with piece("band", "ink_green", NECK, parent="hood") as p:
    top = [(0, 0.226, 0.120), (0.088, 0.220, 0.064), (0.101, 0.204, -0.050), (0, 0.202, -0.137), (-0.101, 0.204, -0.050), (-0.088, 0.220, 0.064)]
    low = [(0, 0.176, 0.128), (0.098, 0.172, 0.058), (0.105, 0.154, -0.052), (0, 0.150, -0.135), (-0.105, 0.154, -0.052), (-0.098, 0.172, 0.058)]
    fold(p, [[H(*top[i]), H(*low[i]), H(*low[(i + 1) % 6]), H(*top[(i + 1) % 6])] for i in range(6)], outward=True, origin=NECK, t=0.005)
KNOT = H(0, 0.177, -0.142)
with piece("knot", "ink_green", KNOT, parent="hood") as p:
    n = _H @ V((0, 0, -1))
    s, u = _H @ V((1, 0, 0)), V((0, 1, 0))
    fold(p, oriented([[KNOT + u * 0.034, KNOT + s * 0.032, KNOT + n * 0.026], [KNOT + s * 0.032, KNOT - u * 0.034, KNOT + n * 0.026], [KNOT - u * 0.034, KNOT - s * 0.032, KNOT + n * 0.026], [KNOT - s * 0.032, KNOT + u * 0.034, KNOT + n * 0.026]], KNOT - n), origin=KNOT, t=0.004)


def ribbon(pts, wide):
    """[(point, how far its width leans)] -> the faces of a creased band"""
    rows = []
    for i, (q, lean) in enumerate(pts):
        a, b = V(pts[max(0, i - 1)][0]), V(pts[min(len(pts) - 1, i + 1)][0])
        d = (b - a).normalized()
        s = d.cross(V((0, 1, 0))).normalized()
        u = s.cross(d)
        w = (u * math.cos(math.radians(lean)) + s * math.sin(math.radians(lean))) * wide(i / (len(pts) - 1)) / 2
        rows.append((V(q) + w, V(q) - w))
    return [[a[0], a[1], b[1], b[0]] for a, b in zip(rows, rows[1:])]


TAILS = {
    "a": [((0, 0, 0), 10), ((-0.045, 0.030, -0.110), -38), ((-0.020, 0.052, -0.235), 34), ((-0.085, 0.020, -0.350), -36), ((-0.060, 0.045, -0.475), 32), ((-0.120, 0.012, -0.580), -20)],
    "b": [((0, -0.010, 0), -14), ((-0.075, -0.035, -0.085), 36), ((-0.070, -0.085, -0.190), -34), ((-0.130, -0.110, -0.285), 32), ((-0.125, -0.165, -0.380), -18)],
}
for n, pts in TAILS.items():
    for i in range(len(pts) - 1):
        q0 = KNOT + V(pts[i][0])
        with piece(f"tail_{n}{i}", "ink_green", q0, parent="hood" if i == 0 else f"tail_{n}{i - 1}") as p:
            f = ribbon([(KNOT + V(q), a) for q, a in pts], lambda t: 0.050 + 0.030 * t)[i]
            fold(p, [f], origin=q0, t=0.005)

k.export(rays=30, dist=0.30, floor=True, strength=1.0)
