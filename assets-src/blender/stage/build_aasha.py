"""
Aasha: the travelling message. A small communication landscape: a basic
phone on a dock in front of two homes, a lattice cell tower, an internet
line on two poles whose cable is cut between them, and on the far side a
box of patient records, a guideline booklet open on a reading stand and a
health worker's tablet on a stand. Original geometry; no branding, no marks
of any organisation. The message (bubbles, envelope, paper plane), the
no-internet sign, the records' card, the pages' print and the screens are
made at runtime (src/lib/stage/scenes/aasha.ts).

  blender --background --factory-startup --python assets-src/blender/stage/build_aasha.py -- \
      --out public/models/stage/aasha.glb --renders <dir>

Modelled with Z up, the viewer at -Y (glTF +Z). Origins, and the extras the
scene reads (in the part's own frame, x right, y up, z toward the viewer):
  phone      the phone, leaning back on its dock, origin under the middle of its bottom edge;
             extras: screen (centre), screen_size, top
  dock       the phone's dock, on the floor
  homes      two small houses, placed in world space
  tower      a lattice cell tower, origin on the floor at its middle; extras: top (the beacon), antennas
  line       two utility poles and the cable between them, cut; world space; extras: cut_L, cut_R (the ends)
  records    a box of patient record cards with its lid open, on the floor; extras: slot (where a card
             rises from), card (w, h)
  stand      a reading stand
  guide_L, guide_R  a guideline booklet's halves on the stand, origin on the spine at the height of the
             pages (the left half turns about it to close); extras: page (w, height), gutter (dip, width), x0
  tablet     the tablet, origin at the screen's centre on its surface; extras: screen (w, h)
  easel      the tablet's stand
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402

# the landscape, in the stage's terms (x right, h up, z toward the viewer); B() converts to Blender
PHONE = (-0.72, 0.0, 0.04)
PHONE_TURN = 0.3
PH_W, PH_H, PH_D = 0.19, 0.42, 0.036
LEAN = math.radians(12)
DOCK_T = 0.018
SCR_C = 0.305                  # the screen's centre, up the phone from its bottom
SCR = (0.148, 0.118)
HOMES = [(-1.14, -0.18, 0.38, 1.0), (-1.0, -0.64, -0.14, 0.86)]   # x, z, turn, size
TOWER = (-0.62, 0.0, -0.92)
TOWER_H = 1.0
POLE_L = (-0.4, -0.22)
POLE_R = (0.26, -0.22)
POLE_H = 0.64
CUT_L = (-0.2, 0.37)           # where the cable ends, cut: (x, height)
CUT_R = (-0.04, 0.35)
RECORDS = (0.3, 0.0, 0.12)
RECORDS_TURN = -0.12
STAND = (0.66, 0.0, -0.02)
STAND_TURN = -0.28
BOARD_TILT = math.radians(24)  # the stand's board, back from upright
GPAGE = (0.2, 0.27)            # a booklet page: across, and up the board
GUTTER = (0.01, 0.03)
PAGE_X0 = 0.004
COVER_T = 0.004
BLOCK_T = 0.014
TABLET = (0.84, 0.6, -0.64)    # the screen's centre
TABLET_TURN = -0.36
TAB_LEAN = math.radians(8)
TAB_SCR = (0.86, 0.52)
TAB_BEZEL = 0.028
TAB_D = 0.024


def B(x, h, z):
    """stage coordinates (x, height, depth toward the viewer) to Blender's"""
    return (x, -z, h)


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


RX = R(math.pi / 2, "X")    # +Z -> -Y (to face the viewer)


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
    """a thin round bar from a to b"""
    a, b = Vector(a), Vector(b)
    d = b - a
    bm = lib.cylinder(r, r, d.length, seg)
    return moved(bm, T(*((a + b) / 2)) @ lib.aim(d))


def prism(length, width, height):
    """a gable roof: a triangular prism along x, its base centred on the origin"""
    bm = bmesh.new()
    ends = []
    for x in (-length / 2, length / 2):
        ends.append([bm.verts.new((x, -width / 2, 0)), bm.verts.new((x, width / 2, 0)), bm.verts.new((x, 0, height))])
    a, b = ends
    bm.faces.new((a[0], a[2], a[1]))
    bm.faces.new((b[0], b[1], b[2]))
    for k in range(3):
        bm.faces.new((a[k], a[(k + 1) % 3], b[(k + 1) % 3], b[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


# --------------------------------------------------------------------------
# the phone side
# --------------------------------------------------------------------------

def phone():
    P = Painter()
    pieces = []
    body = lib.round_box(PH_W, PH_D, PH_H, 0.03, seg=5)
    pieces.append(P.add(moved(body, T(0, 0, PH_H / 2)), 0.5))
    front = -PH_D / 2
    sw, sh = SCR
    glass = lib.round_box(sw + 0.014, 0.004, sh + 0.014, 0.007, seg=2)
    pieces.append(P.add(moved(glass, T(0, front - 0.0006, SCR_C)), 0.12))
    # the display: a pale monochrome panel inside the dark glass
    lcd = lib.round_box(sw, 0.002, sh, 0.004, seg=1)
    pieces.append(P.add(moved(lcd, T(0, front - 0.0036, SCR_C)), 0.93))
    ear = lib.round_box(0.046, 0.004, 0.0075, 0.0035, seg=2)
    pieces.append(P.add(moved(ear, T(0, front - 0.0008, 0.393)), 0.14))
    # the navigation ring and its middle key
    ring = lib.torus(0.0235, 0.0062, seg=32, rseg=8, squash=0.7)
    pieces.append(P.add(moved(ring, T(0, front - 0.0018, 0.205) @ RX), 0.82))
    mid = lib.round_cylinder(0.0122, 0.006, 0.002, seg=24)
    pieces.append(P.add(moved(mid, T(0, front - 0.002, 0.205) @ RX), 0.95))
    for sx in (-1, 1):
        soft = lib.round_box(0.036, 0.006, 0.014, 0.0055, seg=2)
        pieces.append(P.add(moved(soft, T(sx * 0.064, front - 0.002, 0.224)), 0.88))
        call = lib.round_box(0.036, 0.006, 0.014, 0.0055, seg=2)
        pieces.append(P.add(moved(call, T(sx * 0.064, front - 0.002, 0.188)), 0.3))
    # the keypad: four rows of three
    for r in range(4):
        for c in range(3):
            key = lib.round_box(0.047, 0.008, 0.0245, 0.0085, seg=2)
            pieces.append(P.add(moved(key, T((c - 1) * 0.055, front - 0.0028, 0.152 - r * 0.032)), 0.9))
    mic = lib.round_box(0.02, 0.003, 0.004, 0.0018, seg=1)
    pieces.append(P.add(moved(mic, T(0, front - 0.0006, 0.022)), 0.15))
    return lib.bm_merge(pieces), P


def dock():
    P = Painter()
    pieces = []
    base = lib.round_box(0.25, 0.17, DOCK_T, 0.008, seg=3)
    pieces.append(P.add(moved(base, T(0, 0.012, DOCK_T / 2)), 0.74))
    lip = lib.round_box(0.23, 0.016, 0.026, 0.006, seg=2)
    pieces.append(P.add(moved(lip, T(0, -PH_D / 2 - 0.009, DOCK_T + 0.011)), 0.74))
    lean = T(0, 0, DOCK_T) @ R(-LEAN, "X") @ T(0, 0, -DOCK_T)
    back = lib.round_box(0.15, 0.02, 0.23, 0.008, seg=2)
    pieces.append(P.add(moved(back, lean @ T(0, PH_D / 2 + 0.0105, DOCK_T + 0.115)), 0.74))
    strut = lib.round_box(0.05, 0.075, 0.016, 0.005, seg=2)
    pieces.append(P.add(moved(strut, T(0, PH_D / 2 + 0.05, DOCK_T + 0.07) @ R(-0.95, "X")), 0.74))
    return lib.bm_merge(pieces), P


def house(P, w, d, hw, hr):
    pieces = []
    walls = lib.round_box(w, d, hw, 0.004, seg=2)
    pieces.append(P.add(moved(walls, T(0, 0, hw / 2)), 0.9))
    roof = prism(w + 0.03, d + 0.03, hr)
    pieces.append(P.add(moved(roof, T(0, 0, hw - 0.002)), 0.34))
    door = lib.round_box(0.036, 0.006, 0.064, 0.003, seg=1)
    pieces.append(P.add(moved(door, T(-w * 0.18, -d / 2 - 0.002, 0.032)), 0.28))
    win = lib.round_box(0.034, 0.006, 0.03, 0.003, seg=1)
    pieces.append(P.add(moved(win, T(w * 0.22, -d / 2 - 0.002, hw * 0.58)), 0.12))
    side = lib.round_box(0.006, 0.03, 0.03, 0.003, seg=1)
    pieces.append(P.add(moved(side, T(-w / 2 - 0.002, 0, hw * 0.58)), 0.12))
    chim = lib.round_box(0.022, 0.022, 0.06, 0.003, seg=1)
    pieces.append(P.add(moved(chim, T(w * 0.28, d * 0.18, hw + hr * 0.55)), 0.4))
    step = lib.round_box(0.06, 0.03, 0.01, 0.003, seg=1)
    pieces.append(P.add(moved(step, T(-w * 0.18, -d / 2 - 0.016, 0.005)), 0.7))
    return pieces


def homes():
    P = Painter()
    pieces = []
    for (x, z, turn, s) in HOMES:
        for p in house(P, 0.21 * s, 0.17 * s, 0.13 * s, 0.085 * s):
            # re-register after placing: the Painter remembers final positions
            tone = P.map[P.k(next(iter(p.verts)).co)]
            moved(p, T(*B(x, 0.0, z)) @ R(turn, "Z"))
            pieces.append(P.add(p, tone))
    return lib.bm_merge(pieces), P


# --------------------------------------------------------------------------
# the tower and the line
# --------------------------------------------------------------------------

def tower():
    P = Painter()
    pieces = []
    H = TOWER_H
    r0, r1 = 0.13, 0.036
    angles = [math.radians(a) for a in (90, 210, 330)]

    def leg(k, t):
        r = r0 + (r1 - r0) * t
        a = angles[k % 3]
        return Vector((r * math.cos(a), r * math.sin(a), H * t))

    for k in range(3):
        pieces.append(P.add(rod(leg(k, 0), leg(k, 1), 0.0085, 8), 0.36))
    levels = [0.0, 0.17, 0.32, 0.46, 0.59, 0.71, 0.82, 0.92, 1.0]
    for i, t in enumerate(levels):
        if i > 0:
            for k in range(3):
                pieces.append(P.add(rod(leg(k, t), leg(k + 1, t), 0.0042, 6), 0.36))
        if i < len(levels) - 1:
            t2 = levels[i + 1]
            for k in range(3):
                pieces.append(P.add(rod(leg(k, t), leg(k + 1, t2), 0.0032, 6), 0.36))
                pieces.append(P.add(rod(leg(k + 1, t), leg(k, t2), 0.0032, 6), 0.36))
    # the mast and its light
    pieces.append(P.add(rod((0, 0, H - 0.02), (0, 0, H + 0.2), 0.0075, 10), 0.36))
    beacon = lib.uv_sphere(0.016, 16, 8)
    pieces.append(P.add(moved(beacon, T(0, 0, H + 0.215)), 1.0))
    # three antenna panels round the top, facing out
    for a in (math.radians(270), math.radians(30), math.radians(150)):
        panel = lib.round_box(0.036, 0.016, 0.15, 0.006, seg=2)
        rr = r1 + 0.03
        pieces.append(P.add(moved(panel, T(rr * math.cos(a), rr * math.sin(a), H - 0.06) @ R(a + math.pi / 2, "Z")), 0.92))
        arm = rod((r1 * 0.6 * math.cos(a), r1 * 0.6 * math.sin(a), H - 0.06), ((rr - 0.008) * math.cos(a), (rr - 0.008) * math.sin(a), H - 0.06), 0.004, 6)
        pieces.append(P.add(arm, 0.36))
    # a ring of rail under them
    rail = lib.torus(0.07, 0.0035, seg=36, rseg=6)
    pieces.append(P.add(moved(rail, T(0, 0, H - 0.15)), 0.36))
    # a dish on the front left, looking out
    prof = [(0.0, 0.0), (0.02, 0.0015), (0.035, 0.0055), (0.047, 0.012), (0.05, 0.016), (0.047, 0.017), (0.0, 0.004)]
    dish = lib.lathe(prof, segments=32)
    a = math.radians(235)
    pieces.append(P.add(moved(dish, T(0.075 * math.cos(a), 0.075 * math.sin(a), 0.7) @ R(a - math.pi / 2, "Z") @ R(-math.pi / 2, "X")), 0.94))
    # a cabinet at its foot, on a concrete pad
    cab = lib.round_box(0.1, 0.07, 0.12, 0.006, seg=2)
    pieces.append(P.add(moved(cab, T(0.2, 0.02, 0.02 + 0.06)), 0.78))
    vent = lib.round_box(0.05, 0.004, 0.03, 0.002, seg=1)
    pieces.append(P.add(moved(vent, T(0.2, -0.037, 0.1)), 0.3))
    pad = lib.round_box(0.42, 0.34, 0.02, 0.006, seg=2)
    pieces.append(P.add(moved(pad, T(0.05, 0.0, 0.01)), 0.84))
    # the legs stand on it
    return moved(lib.bm_merge(pieces), T(0, 0, 0)), P


def pole(P, x, y):
    pieces = []
    p = lib.cylinder(0.016, 0.011, POLE_H, 12)
    pieces.append(P.add(moved(p, T(x, y, POLE_H / 2)), 0.44))
    arm = lib.round_box(0.022, 0.17, 0.02, 0.004, seg=1)
    pieces.append(P.add(moved(arm, T(x, y, POLE_H - 0.045)), 0.44))
    for sy in (-1, 1):
        ins = lib.round_cylinder(0.0075, 0.022, 0.002, seg=14)
        pieces.append(P.add(moved(ins, T(x, y + sy * 0.06, POLE_H - 0.035 + 0.011)), 0.96))
        pieces.append(P.add(rod((x, y + sy * 0.004, POLE_H - 0.13), (x, y + sy * 0.055, POLE_H - 0.055), 0.004, 6), 0.44))
    return pieces


def cable_end(P, end, back):
    """a cut end: a short sleeve and three wires splaying out of it"""
    end, back = Vector(end), Vector(back)
    d = (end - back).normalized()
    pieces = [P.add(rod(end - d * 0.016, end + d * 0.004, 0.0072, 10), 0.3)]
    side = d.cross(Vector((0, 1, 0))).normalized()
    up = d.cross(side).normalized()
    for k, (a, b) in enumerate(((1.0, 0.25), (-0.6, 0.8), (-0.4, -0.9))):
        tip = end + d * 0.026 + side * a * 0.009 + up * b * 0.009
        pieces.append(P.add(rod(end + d * 0.002, tip, 0.0017, 5), 0.85))
    return pieces


def line():
    """the poles and the cut cable, in world space (Blender coordinates)"""
    P = Painter()
    pieces = []
    (xl, zl), (xr, zr) = POLE_L, POLE_R
    yl, yr = -zl, -zr
    pieces += pole(P, xl, yl)
    pieces += pole(P, xr, yr)
    prof = lib.ellipse_profile(0.0056, 0.0056, 10)
    top = POLE_H - 0.035 + 0.024
    # the cable runs on the front insulators; from each pole it sags toward the other and stops short
    wy = yl - 0.06
    def hang(x0, end, sign):
        span = abs(end[0] - x0)
        return lib.catmull([(x0, wy, top), (x0 + sign * 0.35 * span, wy, top - 0.05), (x0 + sign * 0.7 * span, wy, top - 0.12),
                            (end[0] - sign * 0.02, wy, end[1] + 0.04), (end[0], wy, end[1])], 40)
    left = hang(xl, CUT_L, 1)
    right = hang(xr, CUT_R, -1)
    for pts in (left, right):
        bm, _ = lib.sweep(pts, prof)
        pieces.append(P.add(bm, 0.14))
        pieces += cable_end(P, pts[-1], pts[-3])
    # on the far side the line goes down the right pole and into the ground
    down = lib.catmull([(xr, wy, top), (xr + 0.03, wy + 0.01, top - 0.1), (xr + 0.02, wy + 0.012, 0.25), (xr + 0.017, wy + 0.012, 0.0)], 24)
    bm, _ = lib.sweep(down, lib.ellipse_profile(0.0048, 0.0048, 8))
    pieces.append(P.add(bm, 0.14))
    return lib.bm_merge(pieces), P, (left[-1], right[-1])


# --------------------------------------------------------------------------
# the far side: records, the booklet, the tablet
# --------------------------------------------------------------------------

REC_W, REC_D, REC_H, WALL = 0.27, 0.19, 0.085, 0.007
CARD = (0.235, 0.12)
CARD_TILT = 0.12
SLOT_Y = -0.055


def records():
    P = Painter()
    pieces = []
    bottom = lib.round_box(REC_W, REC_D, WALL, 0.002, seg=1)
    pieces.append(P.add(moved(bottom, T(0, 0, WALL / 2)), 0.5))
    for (sx, sy, sz, x, y) in (
        (REC_W, WALL, REC_H, 0, -REC_D / 2 + WALL / 2),
        (REC_W, WALL, REC_H, 0, REC_D / 2 - WALL / 2),
        (WALL, REC_D, REC_H, -REC_W / 2 + WALL / 2, 0),
        (WALL, REC_D, REC_H, REC_W / 2 - WALL / 2, 0),
    ):
        w = lib.round_box(sx, sy, sz, 0.0025, seg=2)
        pieces.append(P.add(moved(w, T(x, y, sz / 2)), 0.5))
    label = lib.round_box(0.08, 0.003, 0.03, 0.002, seg=1)
    pieces.append(P.add(moved(label, T(0, -REC_D / 2 - 0.0012, REC_H * 0.55)), 0.97))
    # the lid, open, leaning back from the back wall's top
    lid = lib.round_box(REC_W + 0.008, 0.008, REC_D + 0.006, 0.003, seg=2)
    pieces.append(P.add(moved(lid, T(0, REC_D / 2 + 0.004, REC_H) @ R(-0.32, "X") @ T(0, 0, (REC_D + 0.006) / 2)), 0.5))
    # record cards standing, a little apart, with tabbed dividers
    for k in range(14):
        y = -0.045 + k * 0.0085
        divider = k in (3, 9)
        h = CARD[1] if not divider else CARD[1] + 0.004
        c = lib.round_box(CARD[0] + (0.006 if divider else 0), 0.0024 if not divider else 0.003, h, 0.0008, seg=1)
        moved(c, T(0, 0, h / 2))
        parts = [c]
        if divider:
            tab = lib.round_box(0.05, 0.003, 0.02, 0.002, seg=1)
            parts.append(moved(tab, T(-0.07 if k == 3 else 0.06, 0, h + 0.009)))
        lean = 0.1 + 0.03 * math.sin(k * 1.7)
        for p in parts:
            moved(p, T(0, y, WALL) @ R(-lean, "X"))
            pieces.append(P.add(p, 0.97 if not divider else 0.6))
    return lib.bm_merge(pieces), P


def stand():
    P = Painter()
    pieces = []
    base = lib.round_box(0.5, 0.21, 0.016, 0.005, seg=2)
    pieces.append(P.add(moved(base, T(0, 0.03, 0.008)), 0.62))
    ledge = lib.round_box(0.5, 0.034, 0.03, 0.006, seg=2)
    pieces.append(P.add(moved(ledge, T(0, -0.068, 0.016 + 0.015)), 0.62))
    board = lib.round_box(0.48, 0.014, 0.36, 0.006, seg=2)
    pieces.append(P.add(moved(board, T(0, -0.045, 0.03) @ R(-BOARD_TILT, "X") @ T(0, 0, 0.18)), 0.62))
    for sx in (-1, 1):
        a = Vector((sx * 0.16, -0.045 + 0.4067 * 0.24 + 0.012, 0.03 + 0.9135 * 0.24))
        pieces.append(P.add(rod(a, (sx * 0.16, 0.12, 0.018), 0.008, 8), 0.62))
    return lib.bm_merge(pieces), P


def board_point(s, lift):
    """a point on the stand's board, s up it from its foot, lifted off its face (in the stand's frame)"""
    t = BOARD_TILT
    foot = Vector((0, -0.045, 0.03))
    up = Vector((0, math.sin(t), math.cos(t)))
    normal = Vector((0, -math.cos(t), math.sin(t)))
    return foot + up * s + normal * (0.007 + lift)


def gutter_z(u):
    return -GUTTER[0] * math.exp(-u / GUTTER[1])


def page_block(n=18):
    bm = bmesh.new()
    W, D = GPAGE
    cols = []
    for i in range(n + 1):
        x = PAGE_X0 + W * (i / n) ** 1.7
        top = gutter_z(x) - 0.0009
        bot = -BLOCK_T
        cols.append([bm.verts.new((x, -D / 2, bot)), bm.verts.new((x, D / 2, bot)),
                     bm.verts.new((x, D / 2, top)), bm.verts.new((x, -D / 2, top))])
    for a, b in zip(cols, cols[1:]):
        for k in range(4):
            bm.faces.new((a[k], b[k], b[(k + 1) % 4], a[(k + 1) % 4]))
    bm.faces.new(cols[0])
    bm.faces.new(list(reversed(cols[-1])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


def guide_half(mirror):
    P = Painter()
    W, D = GPAGE
    cover = lib.round_box(W + 0.012, D + 0.016, COVER_T, 0.002, seg=2)
    moved(cover, T((W + 0.012) / 2 + 0.001, 0, -BLOCK_T - COVER_T / 2))
    spine = lib.round_box(0.01, D + 0.016, 0.011, 0.0035, seg=2)
    moved(spine, T(0.0035, 0, -BLOCK_T - COVER_T + 0.0055))
    block = page_block()
    pieces = [cover, spine, block]
    if mirror:
        for p in pieces:
            bmesh.ops.scale(p, vec=Vector((-1, 1, 1)), verts=p.verts)
            bmesh.ops.reverse_faces(p, faces=p.faces[:])
            bmesh.ops.recalc_face_normals(p, faces=p.faces[:])
    P.add(cover, 0.3)
    P.add(spine, 0.3)
    P.add(block, 0.98)
    return lib.bm_merge(pieces), P


def tablet():
    P = Painter()
    W, H = TAB_SCR
    body = lib.round_box(W + 2 * TAB_BEZEL, TAB_D, H + 2 * TAB_BEZEL, 0.03, seg=4)
    pieces = [P.add(moved(body, T(0, TAB_D / 2 + 0.001, 0)), 0.3)]
    screen = lib.round_box(W + 0.004, 0.004, H + 0.004, 0.003, seg=1)
    pieces.append(P.add(moved(screen, T(0, 0.002, 0)), 0.97))
    cam = lib.round_cylinder(0.005, 0.003, 0.001, seg=12)
    pieces.append(P.add(moved(cam, T(0, -0.0005, H / 2 + TAB_BEZEL / 2) @ RX), 0.1))
    return lib.bm_merge(pieces), P


def easel():
    """the tablet's stand: a weighted foot, a post, and a cradle that holds the tablet's lower edge"""
    P = Painter()
    pieces = []
    H = TAB_SCR[1] + 2 * TAB_BEZEL
    # where the tablet's lower edge sits (the stand's frame: the tablet's centre is above its foot)
    lean = R(-TAB_LEAN, "X")
    low = lean @ Vector((0, 0.012, -H / 2))
    cy = TABLET[1] + low.z
    foot = lib.round_box(0.34, 0.24, 0.018, 0.008, seg=3)
    pieces.append(P.add(moved(foot, T(0, 0.05, 0.009)), 0.5))
    post = lib.round_box(0.036, 0.03, cy - 0.01, 0.01, seg=2)
    pieces.append(P.add(moved(post, T(0, 0.07, 0.018 + (cy - 0.028) / 2)), 0.5))
    cradle = lib.round_box(0.5, 0.05, 0.016, 0.006, seg=2)
    pieces.append(P.add(moved(cradle, T(0, low.y + 0.008, cy - 0.006)), 0.5))
    for sx in (-1, 1):
        hook = lib.round_box(0.04, 0.01, 0.03, 0.003, seg=1)
        pieces.append(P.add(moved(hook, T(sx * 0.2, low.y - 0.017, cy + 0.008)), 0.5))
    # a plate against the tablet's back, held by an arm from the post
    bp = lean @ Vector((0, TAB_D + 0.008, -0.16))
    back = lib.round_box(0.16, 0.014, 0.2, 0.006, seg=2)
    pieces.append(P.add(moved(back, T(0, bp.y, TABLET[1] + bp.z) @ lean), 0.5))
    pieces.append(P.add(rod((0, 0.07, cy - 0.03), (0, bp.y + 0.006, TABLET[1] + bp.z - 0.04), 0.011, 10), 0.5))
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

    # the phone on its dock
    px, ph, pz = PHONE
    d = add("dock", dock(), loc=B(px, 0.0, pz), rot=(0, 0, PHONE_TURN))
    lift = Matrix.Rotation(PHONE_TURN, 4, "Z") @ Vector((0, 0, DOCK_T))
    p = add("phone", phone(), loc=Vector(B(px, 0.0, pz)) + lift, rot=(-LEAN, 0, PHONE_TURN))
    p["screen"] = [0.0, SCR_C, PH_D / 2 + 0.0047]
    p["screen_size"] = [SCR[0], SCR[1]]
    p["top"] = [0.0, PH_H, 0.0]
    add("homes", homes())
    t = add("tower", tower(), loc=B(*TOWER), rot=(0, 0, 0.12))
    t["top"] = [0.0, TOWER_H + 0.215, 0.0]
    t["antennas"] = [0.0, TOWER_H - 0.06, 0.0]
    bm, P, (cl, cr) = line()
    ln = add("line", (bm, P))
    ln["cut_L"] = [cl.x, cl.z, -cl.y]
    ln["cut_R"] = [cr.x, cr.z, -cr.y]
    r = add("records", records(), loc=B(*RECORDS), rot=(0, 0, RECORDS_TURN))
    r["slot"] = [0.0, WALL + CARD[1] / 2, -SLOT_Y]
    r["card"] = [CARD[0], CARD[1]]
    r["tilt"] = 0.11
    add("stand", stand(), loc=B(*STAND), rot=(0, 0, STAND_TURN))
    # the booklet: its spine up the middle of the board, its pages' foot on the ledge
    s0 = 0.022 + (GPAGE[1] + 0.016) / 2
    origin = board_point(s0, COVER_T + BLOCK_T + 0.0005)
    turn = Matrix.Rotation(STAND_TURN, 4, "Z")
    at = Vector(B(*STAND)) + turn @ origin
    tilt = math.pi / 2 - BOARD_TILT
    for side in ("L", "R"):
        g = add("guide_" + side, guide_half(side == "L"), loc=at, rot=(tilt, 0, STAND_TURN))
        g["page"] = [GPAGE[0], GPAGE[1]]
        g["gutter"] = [GUTTER[0], GUTTER[1]]
        g["x0"] = PAGE_X0
    tb = add("tablet", tablet(), loc=B(*TABLET), rot=(-TAB_LEAN, 0, TABLET_TURN))
    tb["screen"] = [TAB_SCR[0], TAB_SCR[1]]
    turn = Matrix.Rotation(TABLET_TURN, 4, "Z")
    add("easel", easel(), loc=Vector(B(TABLET[0], 0.0, TABLET[2])), rot=(0, 0, TABLET_TURN))

    by = {o.name: o for o in objs}
    bpy.context.view_layer.update()
    for o in objs:
        lib.smooth_by_angle(o, 38)
    grounded = ["dock", "homes", "tower", "line", "records", "stand", "easel"]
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
        lib.render_turnaround(cam, args["renders"], "aa_all", Vector((0.0, -0.1, 0.45)), 2.7, yaws=(0, -25), elev=16, dist=9)


main()
