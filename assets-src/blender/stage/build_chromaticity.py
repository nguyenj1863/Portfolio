"""
Chromaticity: a miniature arcade boss battle. An original small runner on a
movement deck, a webcam on a tripod that watches them, a tiled lane running
back to a pixel gate where a blocky arcade opponent floats, obstacles that
come down the lane, floating targets, and a bronze trophy on a pedestal. The
runner is built from rigid parts that the runtime poses
(src/lib/stage/scenes/chromaticity.ts).

  blender --background --factory-startup --python assets-src/blender/stage/build_chromaticity.py -- \
      --out public/models/stage/chromaticity.glb --renders <dir>

Modelled with Z up, the viewer at -Y (glTF +Z). Parts, in their own frames (glTF: x right, y up,
z toward the viewer):
  body        the runner's torso and shorts, origin at the pelvis; the runner stands at the origin
              facing +z. extras: shoulder [x, y], hip [x, y], upper, fore, thigh, shin, neck
  head        origin at the top of the neck; hair and the face share it:
  hair, eye_L, eye_R, brow_L, brow_R, mouth_smile, mouth_o, mouth_grin   origins at their centres
  tail        the ponytail, origin at its root on the back of the head
  arm_L/R     shoulders (hanging down -y); fore_L/R elbows (the fist at the end); thigh_L/R hips;
              shin_L/R knees (the shoe at the end, its sole on the floor when standing)
  controller  the handheld, origin at the grip, pointing on down the forearm (-y), its button on +z;
              extras: muzzle
  deck        the movement deck, in place, turned along the course; extras: belt [top, half length,
              half width]
  lane        the tiled lane, in place (same frame as the deck: x along the course); extras: s0, step,
              count, width, top
  gate        the pixel gate at the lane's far end, in place
  boss        the opponent, in place, origin at its centre, facing down the course; extras: sockets
  boss_eye_L/R, fist_L/R   in place, origins at their centres
  tripod      in place; webcam: origin at its pivot on the tripod, at rest looking at the runner;
              extras: lens, led
  rock_a, rock_b, hurdle   obstacles, origin on the floor at their middle, x along the course
  crystal, lantern         targets, origin at their centre
  trophy      origin at the bottom of its base (drawn solid in bronze); extras: plaque [y, z, w, h]
  pedestal    origin on the floor; extras: top, plaque [y, z, w, h]
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402

# the course, in the stage's terms (x right, h up, z toward the viewer)
DECK = (-0.66, 0.0, 0.16)
AXIS = 0.3525                         # the course runs along +x turned back by this much (about up)
UX, UZ = math.cos(AXIS), -math.sin(AXIS)
NX, NZ = math.sin(AXIS), math.cos(AXIS)
DECK_L, DECK_W = 0.62, 0.28
BELT_TOP = 0.067
LANE = (0.37, 0.1, 12)                # first tile's centre along the course, step, count
LANE_W = 0.2
LANE_TOP = 0.014
GATE_S = 1.66
BOSS_S, BOSS_H = 1.88, 0.8
BOSS_TURN = 0.8                       # the opponent faces between the runner and the viewer
GATE_TURN = 0.55
WEBCAM = (0.5, -0.36)                 # along, across the course
TRIPOD_H = 0.25
PEDESTAL = (0.26, 0.0, 0.46)

# the runner
HIP = 0.262
KNEE = 0.148
ANKLE = 0.034
NECK = 0.452
HEAD_C = 0.108
HEAD = (0.16, 0.146, 0.148)
SHOULDER = (0.09, 0.43)
UPPER = 0.092
FORE = 0.086
HIP_X = 0.047
SKIN, SHIRT, SHORTS, HAIR, SHOE, WHITE, DARK = 0.8, 0.94, 0.34, 0.3, 0.52, 0.96, 0.03


def C(s, n=0.0, h=0.0):
    """a point on the course (along it from the deck's middle, across it toward the viewer), in Blender"""
    x = DECK[0] + s * UX + n * NX
    z = DECK[2] + s * UZ + n * NZ
    return Vector((x, -z, h))


def B(x, h, z):
    return Vector((x, -z, h))


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    out = {"out": None, "renders": None}
    for i, a in enumerate(argv):
        if a in ("--out", "--renders") and i + 1 < len(argv):
            out[a[2:]] = argv[i + 1]
    return out


def moved(bm, m):
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    return bm


def T(x, y, z):
    return Matrix.Translation((x, y, z))


def R(angle, axis):
    return Matrix.Rotation(angle, 4, axis)


RX = R(math.pi / 2, "X")    # +Z -> -Y
RY = R(math.pi / 2, "Y")    # +Z -> +X


def gl(v):
    """Blender to glTF"""
    return [round(v[0], 5), round(v[2], 5), round(-v[1], 5)]


class Painter:
    """Each piece's tone, remembered by the exact place of its vertices (so pieces may overlap)."""

    def __init__(self):
        self.map = {}

    @staticmethod
    def k(co):
        return (round(co.x, 5), round(co.y, 5), round(co.z, 5))

    def add(self, bm, tone):
        for v in bm.verts:
            self.map[self.k(v.co)] = tone
        return bm

    def fn(self, default=0.6):
        def f(co, n):
            return self.map.get(self.k(co), default)
        return f


def rod(a, b, r, seg=8):
    a, b = Vector(a), Vector(b)
    d = b - a
    bm = lib.cylinder(r, r, d.length, seg)
    return moved(bm, T(*((a + b) / 2)) @ lib.aim(d))


def cube(s, r=None):
    """a pixel block, a little rounded"""
    return lib.round_box(s, s, s, r if r is not None else s * 0.14, seg=1)


def tube(points, r, n=8):
    return lib.sweep([Vector(p) for p in points], lib.ellipse_profile(r, r, n))[0]


# --------------------------------------------------------------------------
# the runner (standing at the origin, facing the viewer)
# --------------------------------------------------------------------------

def body():
    P = Painter()
    shorts = lib.round_box(0.148, 0.104, 0.082, 0.03, seg=3)
    moved(shorts, T(0, 0, HIP))
    shirt = lib.round_box(0.138, 0.094, 0.17, 0.04, seg=3)
    for v in shirt.verts:
        k = (v.co.z + 0.085) / 0.17
        v.co.x *= 1.0 + 0.16 * k
    moved(shirt, T(0, 0, 0.292 + 0.085))
    # a stripe across the chest, and the number of the stop on the back
    stripe = lib.round_box(0.162, 0.098, 0.016, 0.006, seg=1)
    moved(stripe, T(0, 0, 0.392))
    neck = lib.cylinder(0.021, 0.021, 0.04, 12)
    moved(neck, T(0, 0.004, NECK - 0.012))
    pieces = [P.add(shorts, SHORTS), P.add(shirt, SHIRT), P.add(stripe, 0.5), P.add(neck, SKIN)]
    return lib.bm_merge(pieces), P


def head():
    P = Painter()
    c = Vector((0, 0, NECK + HEAD_C))
    skull = lib.round_box(HEAD[0], HEAD[1], HEAD[2], 0.06, seg=4)
    moved(skull, T(*c))
    pieces = [P.add(skull, SKIN)]
    for sx in (-1, 1):
        e = lib.uv_sphere(0.022, 12, 8)
        bmesh.ops.scale(e, vec=Vector((0.55, 1.0, 1.15)), verts=e.verts)
        moved(e, T(sx * HEAD[0] / 2, 0.008, c.z - 0.008))
        pieces.append(P.add(e, SKIN - 0.08))
    band = lib.torus(0.0812, 0.0125, 40, 10, squash=1.15)
    bmesh.ops.scale(band, vec=Vector((1.0, HEAD[1] / HEAD[0] * 1.02, 1.0)), verts=band.verts)
    moved(band, T(c.x, c.y, c.z + 0.04))
    pieces.append(P.add(band, 0.45))
    return lib.bm_merge(pieces), P


def hair():
    P = Painter()
    c = Vector((0, 0, NECK + HEAD_C))
    top = lib.round_box(HEAD[0] + 0.014, HEAD[1] + 0.014, 0.07, 0.04, seg=4)
    moved(top, T(c.x, c.y + 0.002, c.z + 0.05))
    back = lib.round_box(HEAD[0] + 0.01, 0.05, 0.11, 0.024, seg=3)
    moved(back, T(c.x, c.y + HEAD[1] / 2 - 0.016, c.z + 0.012))
    return lib.bm_merge([P.add(top, HAIR), P.add(back, HAIR)]), P


TAIL_ROOT = (0.0, HEAD[1] / 2 + 0.012, NECK + HEAD_C + 0.03)


def tail():
    P = Painter()
    r = Vector(TAIL_ROOT)
    knot = lib.uv_sphere(0.017, 12, 8)
    moved(knot, T(*r))
    # a short tapering tail that curves back and then falls (three pieces along the curve)
    pts = [r + Vector(v) for v in ((0, 0.006, 0.002), (0, 0.04, -0.01), (0, 0.058, -0.042), (0, 0.056, -0.078))]
    rad = (0.02, 0.018, 0.013, 0.006)
    pieces = [P.add(knot, 0.5)]
    for i in range(3):
        pieces.append(P.add(lib.capsule(pts[i], pts[i + 1], rad[i], rad[i + 1], 12, 6), HAIR))
    return lib.bm_merge(pieces), P


# the face sits on the head's rounded front (its surface curves back away from the middle)
EYE = (0.034, -0.0743, NECK + HEAD_C - 0.004)
BROW = (0.036, -0.0725, NECK + HEAD_C + 0.024)
MOUTH = (0.0, -0.069, NECK + HEAD_C - 0.04)


def eye():
    P = Painter()
    e = lib.capsule((0, 0, -0.008), (0, 0, 0.008), 0.0088, 0.0088, 12, 5)
    bmesh.ops.scale(e, vec=Vector((1.0, 0.45, 1.0)), verts=e.verts)
    return P.add(e, DARK), P


def brow():
    P = Painter()
    b = lib.round_box(0.03, 0.007, 0.0075, 0.0034, seg=2)
    return P.add(b, 0.12), P


def mouth_smile():
    P = Painter()
    pts = [(x, 0, 0.008 * (x / 0.018) ** 2) for x in [i * 0.006 - 0.018 for i in range(7)]]
    m = tube(pts, 0.0034, 8)
    return P.add(m, DARK), P


def mouth_o():
    P = Painter()
    m = lib.uv_sphere(1.0, 14, 8)
    bmesh.ops.scale(m, vec=Vector((0.0075, 0.004, 0.0095)), verts=m.verts)
    return P.add(m, DARK), P


def mouth_grin():
    P = Painter()
    m = lib.uv_sphere(1.0, 16, 10)
    bmesh.ops.scale(m, vec=Vector((0.02, 0.0045, 0.014)), verts=m.verts)
    for v in m.verts:
        if v.co.z > 0.002:
            v.co.z = 0.002 + (v.co.z - 0.002) * 0.15
    return P.add(m, DARK), P


def upper_arm():
    P = Painter()
    arm = lib.capsule((0, 0, 0), (0, 0, -UPPER), 0.023, 0.019, 14, 6)
    sleeve = lib.capsule((0, 0, 0.004), (0, 0, -0.044), 0.029, 0.0275, 14, 6)
    return lib.bm_merge([P.add(arm, SKIN), P.add(sleeve, SHIRT)]), P


def forearm():
    P = Painter()
    f = lib.capsule((0, 0, 0), (0, 0, -FORE + 0.012), 0.019, 0.0165, 14, 6)
    fist = lib.round_box(0.036, 0.04, 0.042, 0.015, seg=3)
    moved(fist, T(0, -0.002, -FORE))
    band = lib.capsule((0, 0, -FORE + 0.03), (0, 0, -FORE + 0.018), 0.0205, 0.0205, 14, 3)
    return lib.bm_merge([P.add(f, SKIN), P.add(fist, SKIN), P.add(band, 0.45)]), P


def thigh():
    P = Painter()
    leg = lib.capsule((0, 0, 0), (0, 0, -(HIP - KNEE)), 0.03, 0.024, 14, 6)
    short = lib.capsule((0, 0, 0.012), (0, 0, -0.052), 0.038, 0.036, 14, 6)
    return lib.bm_merge([P.add(leg, SKIN), P.add(short, SHORTS)]), P


def shin():
    P = Painter()
    L = KNEE - ANKLE
    leg = lib.capsule((0, 0, 0), (0, 0, -L), 0.023, 0.018, 14, 6)
    sock = lib.capsule((0, 0, -L + 0.032), (0, 0, -L - 0.004), 0.0212, 0.0212, 14, 4)
    shoe = lib.round_box(0.05, 0.098, 0.042, 0.017, seg=3)
    moved(shoe, T(0, -0.021, -KNEE + 0.023))
    sole = lib.round_box(0.054, 0.104, 0.012, 0.005, seg=2)
    moved(sole, T(0, -0.021, -KNEE + 0.006))
    lace = lib.round_box(0.026, 0.03, 0.006, 0.0025, seg=1)
    moved(lace, T(0, -0.04, -KNEE + 0.044))
    pieces = [P.add(leg, SKIN), P.add(sock, WHITE), P.add(shoe, SHOE), P.add(sole, WHITE), P.add(lace, 0.9)]
    return lib.bm_merge(pieces), P


def controller():
    """a chunky handheld held in the fist, pointing on down the forearm (-z); not shaped like anything that shoots"""
    P = Painter()
    body = lib.round_box(0.036, 0.046, 0.12, 0.016, seg=3)
    moved(body, T(0, 0.002, -0.044))
    pad = lib.round_cylinder(0.012, 0.006, 0.0022, seg=20)
    moved(pad, T(0, -0.0225, -0.062) @ RX)
    strip = lib.round_box(0.007, 0.004, 0.044, 0.002, seg=1)
    moved(strip, T(0, -0.0235, -0.018))
    ring = lib.round_cylinder(0.0175, 0.012, 0.003, seg=24)
    moved(ring, T(0, 0.002, -0.106))
    lens = lib.round_cylinder(0.011, 0.004, 0.0015, seg=20)
    moved(lens, T(0, 0.002, -0.113))
    pieces = [P.add(body, 0.58), P.add(pad, 0.9), P.add(strip, 0.98), P.add(ring, 0.4), P.add(lens, 0.98)]
    return lib.bm_merge(pieces), P


# --------------------------------------------------------------------------
# the course
# --------------------------------------------------------------------------

def deck():
    P = Painter()
    L, W = DECK_L, DECK_W
    pieces = []
    base = lib.round_box(L, W, 0.046, 0.018, seg=3)
    pieces.append(P.add(moved(base, T(0, 0, 0.012 + 0.023)), 0.56))
    belt = lib.round_box(L - 0.08, W - 0.08, 0.012, 0.005, seg=2)
    pieces.append(P.add(moved(belt, T(0, 0, BELT_TOP - 0.006)), 0.16))
    for sy in (-1, 1):
        rail = lib.round_box(L - 0.02, 0.026, 0.02, 0.008, seg=2)
        pieces.append(P.add(moved(rail, T(0, sy * (W / 2 - 0.02), 0.066)), 0.74))
    for sx in (-1, 1):
        roll = lib.round_cylinder(0.022, W - 0.07, 0.004, seg=20)
        pieces.append(P.add(moved(roll, T(sx * (L / 2 - 0.034), 0, 0.054) @ R(math.pi / 2, "X")), 0.42))
        for sy in (-1, 1):
            foot = lib.round_cylinder(0.016, 0.014, 0.004, seg=14)
            pieces.append(P.add(moved(foot, T(sx * (L / 2 - 0.05), sy * (W / 2 - 0.05), 0.007)), 0.3))
    # the port at the front where the lane takes the energy
    port = lib.round_box(0.03, 0.11, 0.03, 0.008, seg=2)
    pieces.append(P.add(moved(port, T(L / 2 + 0.006, 0, 0.04)), 0.85))
    return lib.bm_merge(pieces), P


def lane():
    P = Painter()
    s0, step, n = LANE
    pieces = []
    for i in range(n):
        t = lib.round_box(step - 0.008, LANE_W, LANE_TOP, 0.004, seg=1)
        pieces.append(P.add(moved(t, T(s0 + i * step, 0, LANE_TOP / 2)), 0.46 if i % 2 else 0.56))
    for sy in (-1, 1):
        for i in range(n * 2):
            stud = cube(0.018, 0.003)
            x = s0 - step / 2 + (i + 0.5) * step / 2
            pieces.append(P.add(moved(stud, T(x, sy * (LANE_W / 2 + 0.016), 0.009)), 0.8 if i % 2 else 0.34))
    return lib.bm_merge(pieces), P


def gate():
    """a pixel arch across the course, its opening toward the runner"""
    P = Painter()
    k = 0.058
    pieces = []
    for sy in (-1, 1):
        for j in range(6):
            b = cube(k)
            pieces.append(P.add(moved(b, T(0, sy * 0.15, k / 2 + j * k)), 0.62 if (j % 2) else 0.48))
            if j < 2:
                f = cube(k * 0.8)
                pieces.append(P.add(moved(f, T(0, sy * 0.15 + sy * k * 0.9, k * 0.4 + j * k * 0.8)), 0.4))
    for i in range(7):
        b = cube(k)
        y = (i - 3) * k
        pieces.append(P.add(moved(b, T(0, y, k / 2 + 6 * k)), 0.7 if i % 2 else 0.52))
    for y in (-0.5 * k, 0.5 * k):
        b = cube(k * 0.9)
        pieces.append(P.add(moved(b, T(0, y, 7.4 * k)), 0.8))
    # the dark of the opening
    back = lib.round_box(0.012, 0.24, 0.34, 0.004, seg=1)
    pieces.append(P.add(moved(back, T(k * 0.3, 0, 0.17)), 0.06))
    return lib.bm_merge(pieces), P


def boss():
    """a blocky arcade opponent: a floating head with heavy brows, four empty sockets on its crown"""
    P = Painter()
    pieces = []
    hd = lib.round_box(0.4, 0.34, 0.34, 0.05, seg=3)
    pieces.append(P.add(hd, 0.5))
    face = lib.round_box(0.3, 0.02, 0.21, 0.025, seg=2)
    pieces.append(P.add(moved(face, T(0, -0.165, -0.025)), 0.28))
    for sx in (-1, 1):
        brow = lib.round_box(0.1, 0.04, 0.03, 0.01, seg=2)
        pieces.append(P.add(moved(brow, T(sx * 0.074, -0.18, 0.09) @ R(-sx * 0.3, "Y")), 0.75))
        fin = lib.round_box(0.05, 0.18, 0.14, 0.016, seg=2)
        pieces.append(P.add(moved(fin, T(sx * 0.215, 0.0, 0.0)), 0.36))
    mouth = lib.round_box(0.13, 0.02, 0.03, 0.01, seg=2)
    pieces.append(P.add(moved(mouth, T(0, -0.18, -0.085)), 0.05))
    for sx in (-1, 1):
        tooth = lib.round_box(0.022, 0.012, 0.018, 0.004, seg=1)
        pieces.append(P.add(moved(tooth, T(sx * 0.035, -0.188, -0.078)), 0.95))
    for i in range(4):
        x = (i - 1.5) * 0.08
        sock = lib.round_box(0.058, 0.05, 0.05, 0.012, seg=2)
        pieces.append(P.add(moved(sock, T(x, -0.11, 0.175)), 0.7))
        hole = lib.round_box(0.036, 0.02, 0.034, 0.008, seg=1)
        pieces.append(P.add(moved(hole, T(x, -0.136, 0.178)), 0.04))
    return lib.bm_merge(pieces), P


SOCKETS = [((i - 1.5) * 0.08, -0.145, 0.178) for i in range(4)]
BOSS_EYE = (0.074, -0.18, 0.03)
FIST = (0.33, -0.02, -0.1)


def boss_eye():
    P = Painter()
    w = lib.round_box(0.078, 0.03, 0.072, 0.014, seg=2)
    p = lib.round_box(0.032, 0.012, 0.034, 0.006, seg=1)
    moved(p, T(0, -0.017, -0.006))
    return lib.bm_merge([P.add(w, 0.96), P.add(p, 0.03)]), P


def fist():
    P = Painter()
    f = lib.round_box(0.11, 0.1, 0.1, 0.03, seg=2)
    pieces = [P.add(f, 0.52)]
    for i in range(3):
        g = lib.round_box(0.005, 0.104, 0.07, 0.002, seg=1)
        pieces.append(P.add(moved(g, T((i - 1) * 0.026, 0, -0.004)), 0.12))
    return lib.bm_merge(pieces), P


def tripod():
    P = Painter()
    pieces = []
    top = Vector((0, 0, TRIPOD_H - 0.05))
    for k in range(3):
        a = math.radians(90 + 120 * k)
        foot = Vector((0.085 * math.cos(a), 0.085 * math.sin(a), 0.004))
        pieces.append(P.add(rod(foot, top, 0.0055, 8), 0.5))
        tip = lib.uv_sphere(0.009, 10, 6)
        pieces.append(P.add(moved(tip, T(*foot)), 0.3))
    hub = lib.round_cylinder(0.016, 0.022, 0.004, seg=16)
    pieces.append(P.add(moved(hub, T(*top)), 0.4))
    pieces.append(P.add(rod(top, (0, 0, TRIPOD_H - 0.008), 0.006, 10), 0.62))
    ball = lib.uv_sphere(0.011, 12, 8)
    pieces.append(P.add(moved(ball, T(0, 0, TRIPOD_H - 0.006)), 0.75))
    return lib.bm_merge(pieces), P


def webcam():
    """a desk webcam on a small mount, facing -y, origin at the pivot under the mount"""
    P = Painter()
    pieces = []
    mount = lib.round_box(0.03, 0.026, 0.026, 0.008, seg=2)
    pieces.append(P.add(moved(mount, T(0, 0.006, 0.013)), 0.45))
    body = lib.round_box(0.108, 0.05, 0.054, 0.022, seg=3)
    pieces.append(P.add(moved(body, T(0, 0, 0.026 + 0.027)), 0.62))
    bezel = lib.round_cylinder(0.022, 0.012, 0.003, seg=24)
    pieces.append(P.add(moved(bezel, T(0, -0.024, 0.053) @ RX), 0.3))
    glass = lib.round_cylinder(0.014, 0.006, 0.002, seg=20)
    pieces.append(P.add(moved(glass, T(0, -0.0295, 0.053) @ RX), 0.04))
    led = lib.round_cylinder(0.0035, 0.004, 0.001, seg=10)
    pieces.append(P.add(moved(led, T(0.038, -0.0255, 0.062) @ RX), 0.9))
    grille = lib.round_box(0.016, 0.004, 0.006, 0.002, seg=1)
    pieces.append(P.add(moved(grille, T(-0.038, -0.0255, 0.062)), 0.2))
    return lib.bm_merge(pieces), P


LENS = (0.0, -0.0325, 0.053)
LED = (0.038, -0.0275, 0.062)


def rock(shape):
    """a voxel rock: blocks heaped round the origin, x along the course"""
    P = Painter()
    pieces = []
    for (x, y, z, s, t) in shape:
        b = cube(s, s * 0.18)
        pieces.append(P.add(moved(b, T(x, y, z + s / 2)), t))
    return lib.bm_merge(pieces), P


ROCK_A = [(0, 0, 0, 0.07, 0.5), (0.03, 0.035, 0, 0.055, 0.42), (-0.032, -0.03, 0, 0.05, 0.6),
          (0.004, 0.005, 0.06, 0.048, 0.66), (-0.03, 0.03, 0, 0.04, 0.36), (0.035, -0.032, 0, 0.042, 0.55)]
ROCK_B = [(0, 0, 0, 0.06, 0.46), (0, 0.055, 0, 0.055, 0.6), (0, -0.055, 0, 0.05, 0.38),
          (0.004, 0.02, 0.052, 0.045, 0.66), (0.0, -0.03, 0.045, 0.04, 0.52), (0.03, 0.09, 0, 0.035, 0.42)]


def hurdle():
    P = Painter()
    pieces = []
    for sy in (-1, 1):
        post = lib.round_box(0.024, 0.024, 0.1, 0.006, seg=1)
        pieces.append(P.add(moved(post, T(0, sy * 0.085, 0.05)), 0.5))
        foot = lib.round_box(0.07, 0.03, 0.014, 0.005, seg=1)
        pieces.append(P.add(moved(foot, T(0, sy * 0.085, 0.007)), 0.36))
    for i in range(6):
        seg = lib.round_box(0.03, 0.034, 0.03, 0.005, seg=1)
        pieces.append(P.add(moved(seg, T(0, -0.0875 + (i + 0.5) * 0.035, 0.09)), 0.92 if i % 2 else 0.3))
    return lib.bm_merge(pieces), P


def crystal():
    """a cluster of three pointed hexagonal crystals on a small voxel base, origin at its middle"""
    P = Painter()
    pieces = []
    base = lib.round_box(0.08, 0.06, 0.03, 0.008, seg=1)
    pieces.append(P.add(moved(base, T(0, 0, -0.055)), 0.4))

    def prism(r, h, tip):
        return lib.lathe([(0, 0), (r, 0.0), (r, h), (0, h + tip)], segments=6)

    for (x, y, tilt, r, h, t) in ((0, 0, 0.0, 0.022, 0.08, 0.95), (-0.03, 0.01, 0.42, 0.016, 0.05, 0.84),
                                  (0.03, -0.006, -0.38, 0.017, 0.058, 0.9)):
        c = prism(r, h, r * 1.3)
        pieces.append(P.add(moved(c, T(x, y, -0.042) @ R(tilt, "Y")), t))
    return lib.bm_merge(pieces), P


def lantern():
    """a pixel lantern: a hexagonal body of bright panels between dark caps, a ring to hang it by"""
    P = Painter()
    pieces = []
    bodyp = lib.lathe([(0, -0.045), (0.04, -0.045), (0.046, 0.0), (0.04, 0.045), (0, 0.045)], segments=6)
    pieces.append(P.add(bodyp, 0.96))
    for k in range(6):
        a = math.radians(30 + 60 * k)
        pieces.append(P.add(rod((0.041 * math.cos(a), 0.041 * math.sin(a), -0.046),
                                (0.047 * math.cos(a), 0.047 * math.sin(a), 0.0), 0.0035, 6), 0.3))
        pieces.append(P.add(rod((0.047 * math.cos(a), 0.047 * math.sin(a), 0.0),
                                (0.041 * math.cos(a), 0.041 * math.sin(a), 0.046), 0.0035, 6), 0.3))
    cap = lib.lathe([(0, 0.07), (0.022, 0.06), (0.05, 0.046), (0.05, 0.04), (0, 0.04)], segments=6)
    pieces.append(P.add(cap, 0.32))
    bot = lib.lathe([(0, -0.04), (0.046, -0.04), (0.046, -0.05), (0.02, -0.058), (0, -0.06)], segments=6)
    pieces.append(P.add(bot, 0.32))
    ring = lib.torus(0.014, 0.0035, 20, 6)
    pieces.append(P.add(moved(ring, T(0, 0, 0.082) @ R(math.pi / 2, "X")), 0.5))
    return lib.bm_merge(pieces), P


def trophy():
    """a cup on a stem over a two-step base; drawn solid in bronze by the runtime"""
    P = Painter()
    prof = [(0, 0), (0.07, 0), (0.07, 0.026), (0.058, 0.03), (0.058, 0.05), (0.03, 0.056), (0.016, 0.064),
            (0.012, 0.09), (0.02, 0.1), (0.014, 0.11), (0.018, 0.126), (0.05, 0.15), (0.066, 0.19),
            (0.07, 0.222), (0.074, 0.226), (0.07, 0.23), (0.06, 0.226), (0.0, 0.18)]
    cup = lib.lathe(prof, segments=40)
    pieces = [P.add(cup, 0.8)]
    for sx in (-1, 1):
        h = lib.torus(0.034, 0.0065, 24, 8)
        moved(h, T(sx * 0.07, 0, 0.188) @ R(math.pi / 2, "X"))
        # keep the outer half of each handle
        bmesh.ops.delete(h, geom=[v for v in h.verts if v.co.x * sx < 0.07 - 0.002], context="VERTS")
        pieces.append(P.add(h, 0.8))
    plaque = lib.round_box(0.064, 0.006, 0.02, 0.003, seg=1)
    pieces.append(P.add(moved(plaque, T(0, -0.059, 0.04)), 0.9))
    return lib.bm_merge(pieces), P


def pedestal():
    P = Painter()
    pieces = []
    p = lib.round_cylinder(0.105, 0.07, 0.01, seg=40)
    pieces.append(P.add(moved(p, T(0, 0, 0.035)), 0.6))
    rim = lib.torus(0.105, 0.006, 40, 6)
    pieces.append(P.add(moved(rim, T(0, 0, 0.066)), 0.82))
    plate = lib.round_box(0.09, 0.006, 0.036, 0.004, seg=1)
    pieces.append(P.add(moved(plate, T(0, -0.104, 0.034)), 0.2))
    return lib.bm_merge(pieces), P


# --------------------------------------------------------------------------

def main():
    args = parse_args()
    lib.reset_scene()
    objs = []
    painters = {}

    def add(name, made, loc=(0, 0, 0), rot=(0.0, 0.0, 0.0), mat="Ceramic"):
        bm, P = made[0], made[1]
        o = lib.to_object(name, bm, mat)
        o.location = loc
        o.rotation_euler = rot
        objs.append(o)
        painters[name] = P
        return o

    def part(name, made, joint):
        """a runner part whose origin is its joint (the mesh was built in place)"""
        bm, P = made
        j = Vector(joint)
        moved(bm, T(*(-j)))
        P2 = Painter()
        for k, t in P.map.items():
            P2.map[(round(k[0] - j.x, 5), round(k[1] - j.y, 5), round(k[2] - j.z, 5))] = t
        return add(name, (bm, P2), loc=j)

    # the runner, standing at the origin facing the viewer
    b = part("body", body(), (0, 0, HIP))
    b["shoulder"] = [SHOULDER[0], SHOULDER[1]]
    b["hip"] = [HIP_X, HIP]
    b["upper"] = UPPER
    b["fore"] = FORE
    b["thigh"] = HIP - KNEE
    b["shin"] = KNEE
    b["neck"] = NECK
    part("head", head(), (0, 0, NECK))
    part("hair", hair(), (0, 0, NECK))
    part("tail", tail(), TAIL_ROOT)
    for s, sx in (("L", 1), ("R", -1)):
        # the runner faces the viewer: their left is the viewer's right (+x)
        add(f"eye_{s}", eye(), loc=(sx * EYE[0], EYE[1], EYE[2]))
        add(f"brow_{s}", brow(), loc=(sx * BROW[0], BROW[1], BROW[2]))
        add(f"arm_{s}", upper_arm(), loc=(sx * SHOULDER[0], 0, SHOULDER[1]))
        add(f"fore_{s}", forearm(), loc=(sx * SHOULDER[0], 0, SHOULDER[1] - UPPER))
        add(f"thigh_{s}", thigh(), loc=(sx * HIP_X, 0, HIP))
        add(f"shin_{s}", shin(), loc=(sx * HIP_X, 0, KNEE))
    add("mouth_smile", mouth_smile(), loc=MOUTH)
    add("mouth_o", mouth_o(), loc=MOUTH)
    add("mouth_grin", mouth_grin(), loc=MOUTH)
    c = add("controller", controller(), loc=(0.6, 0, 0.3))
    c["muzzle"] = gl((0, 0.002, -0.116))

    # the course
    d = add("deck", deck(), loc=C(0), rot=(0, 0, AXIS))
    d["belt"] = [BELT_TOP, (DECK_L - 0.08) / 2, (DECK_W - 0.08) / 2]
    ln = add("lane", lane(), loc=C(0), rot=(0, 0, AXIS))
    ln["s0"], ln["step"], ln["count"] = LANE[0], LANE[1], LANE[2]
    ln["width"], ln["top"] = LANE_W, LANE_TOP
    add("gate", gate(), loc=C(GATE_S), rot=(0, 0, AXIS + GATE_TURN))
    face = AXIS - math.pi / 2 + BOSS_TURN
    turn = Matrix.Rotation(face, 4, "Z")
    at = C(BOSS_S, 0.0, BOSS_H)
    bo = add("boss", boss(), loc=at, rot=(0, 0, face))
    bo["sockets"] = [gl(s) for s in SOCKETS]
    for s, sx in (("L", 1), ("R", -1)):
        add(f"boss_eye_{s}", boss_eye(), loc=at + turn @ Vector((sx * BOSS_EYE[0], BOSS_EYE[1], BOSS_EYE[2])), rot=(0, 0, face))
        add(f"fist_{s}", fist(), loc=at + turn @ Vector((sx * FIST[0], FIST[1], FIST[2])), rot=(0, 0, face))

    # the webcam on its tripod, looking at the runner
    tp = C(*WEBCAM)
    add("tripod", tripod(), loc=tp)
    look = C(0.0, 0.0, 0.45) - (tp + Vector((0, 0, TRIPOD_H)))
    yaw = math.atan2(look.x, -look.y)   # turns -Y toward the runner
    tilt = -math.atan2(look.z, math.hypot(look.x, look.y))
    w = add("webcam", webcam(), loc=tp + Vector((0, 0, TRIPOD_H)), rot=(tilt, 0, yaw))
    w["lens"] = gl(LENS)
    w["led"] = gl(LED)

    # obstacles and targets wait at the origin; the runtime puts them on the course
    add("rock_a", rock(ROCK_A), loc=(1.6, 0.8, 0))
    add("rock_b", rock(ROCK_B), loc=(1.8, 0.8, 0))
    add("hurdle", hurdle(), loc=(2.0, 0.8, 0))
    add("crystal", crystal(), loc=(1.6, 1.2, 0.3))
    add("lantern", lantern(), loc=(1.9, 1.2, 0.3))
    tr = add("trophy", trophy(), loc=B(*PEDESTAL) + Vector((0, 0, 0.07)))
    tr["plaque"] = [0.04, 0.062, 0.064, 0.02]
    pd = add("pedestal", pedestal(), loc=B(*PEDESTAL))
    pd["top"] = 0.07
    pd["plaque"] = [0.034, 0.107, 0.09, 0.036]

    by = {o.name: o for o in objs}
    bpy.context.view_layer.update()
    for o in objs:
        lib.smooth_by_angle(o, 38)
    grounded = ["deck", "lane", "gate", "tripod", "pedestal"]
    for name in by:
        if name in grounded:
            lib.bake_ao([by[name]], [by[name]], rays=12, dist=0.03, floor_z=0.0)
        else:
            lib.bake_ao([by[name]], [by[name]], rays=10, dist=0.03)
    for name, o in by.items():
        lib.paint_tone(o, painters[name].fn(0.6))
    for o in objs:
        print("PART", o.name, len(o.data.vertices), "verts")
    if args["out"]:
        lib.export_objects(args["out"], objs)
    if args["renders"]:
        cam = lib.preview_setup((1400, 800), (0.11, 0.11, 0.115))
        lib.render_turnaround(cam, args["renders"], "cr_all", Vector((0.1, 0.0, 0.4)), 2.8, yaws=(0, -30), elev=16, dist=9)


main()
