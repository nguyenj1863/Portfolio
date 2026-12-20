"""
Study Pet: a miniature desk for a desktop study assistant. A monitor on a
tall stand with an open textbook lying beneath it, a mechanical keyboard with
a coiled cable, a mouse, a stack of closed textbooks, loose notes with a
spiral notepad and a pencil, a small study timer and a box of flashcards.
Original geometry; no branding, no third-party assets. The companion, the
quiz window, the answer keys, the pointer and the pages' print are made at
runtime (src/lib/stage/scenes/studypet.ts).

  blender --background --factory-startup --python assets-src/blender/stage/build_studypet.py -- \
      --out public/models/stage/studypet.glb --renders <dir>

Modelled with Z up, the viewer at -Y (glTF +Z). Origins, and the extras the
scene reads (in the part's own frame, x right, y up, z toward the viewer):
  monitor   the screen's centre, on its surface; extras: screen (w, h), top (the panel's top edge, y)
  keyboard  on the floor under its centre; extras: answers (three key centres x, y of the key tops, z)
  mouse     on the floor under its centre
  book_L, book_R  the open textbook's halves, origin on the spine at the height of the pages
            (the left half turns about it to close); extras: page (w, depth), gutter (dip, width), x0
  stack     closed textbooks, on the floor
  notes     loose sheets, a notepad and a pencil, on the floor; extras: slip (where a card slides out)
  timer     on the floor; extras: display (centre), display_size
  cardbox   an index-card box on the floor; extras: slot (the newest card's centre), card (w, h), tilt
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402

# the desk, in the stage's terms (x right, h up, z toward the viewer); B() converts to Blender
MON = (0.0, 0.67, -0.38)       # the screen's centre, on its surface
SCREEN = (0.94, 0.52)
BEZEL, CHIN = 0.025, 0.05
PANEL_D = 0.03
BOOK = (0.0, 0.026, -0.08)     # the open textbook's spine, at the height of its pages
PAGE = (0.28, 0.38)            # one page: across, and front to back
GUTTER = (0.012, 0.035)        # how far the pages dip into the spine, and over what width
PAGE_X0 = 0.004
COVER_T = 0.005
BLOCK_T = 0.02
KB = (0.0, 0.0, 0.32)
U = 0.047                      # a key unit
KB_MARGIN = 0.017
MOUSE = (0.6, 0.0, 0.34)
PAD = (0.3, 0.24)              # the mouse pad
STACK = (-0.8, 0.0, -0.34)
NOTES = (-0.64, 0.0, 0.02)
TIMER = (0.62, 0.0, -0.02)
BOX = (0.82, 0.0, -0.3)
BOX_ROT = -0.32
# the small things, scaled up from their first sizes
MOUSE_S, TIMER_S, BOX_S = 1.9, 1.25, 1.2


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


def mirror_x(bm):
    bmesh.ops.scale(bm, vec=Vector((-1, 1, 1)), verts=bm.verts)
    bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


# --------------------------------------------------------------------------
# the computer
# --------------------------------------------------------------------------

def monitor():
    W = SCREEN[0] + 2 * BEZEL
    H = SCREEN[1] + BEZEL + CHIN
    zc = (BEZEL - CHIN) / 2
    panel = lib.round_box(W, PANEL_D, H, 0.012)
    moved(panel, T(0, PANEL_D / 2 + 0.001, zc))
    screen = lib.round_box(SCREEN[0] + 0.004, 0.004, SCREEN[1] + 0.004, 0.0015, seg=1)
    moved(screen, T(0, 0.002, 0))
    housing = lib.round_box(0.74, 0.05, 0.44, 0.022)
    moved(housing, T(0, PANEL_D + 0.025, zc + 0.02))
    hinge = lib.round_box(0.12, 0.05, 0.1, 0.012)
    moved(hinge, T(0, PANEL_D + 0.06, 0.0))
    floor = -MON[1]
    neck_y = PANEL_D + 0.095
    neck_l = -floor - 0.022
    neck = lib.round_box(0.08, 0.032, neck_l, 0.012)
    moved(neck, T(0, neck_y, (floor + 0.022) / 2))
    base = lib.round_box(0.38, 0.24, 0.022, 0.01)
    moved(base, T(0, neck_y - 0.02, floor + 0.011))
    cam = lib.round_cylinder(0.006, 0.004, 0.001, seg=16)
    moved(cam, T(0, -0.001, SCREEN[1] / 2 + BEZEL / 2) @ RX)
    led = lib.round_cylinder(0.0035, 0.003, 0.001, seg=12)
    moved(led, T(0.43, -0.001, -SCREEN[1] / 2 - CHIN / 2) @ RX)
    return lib.bm_merge([panel, screen, housing, hinge, neck, base, cam, led])


# the keyboard's rows, front to back, in key units (a negative width is a gap)
KEY_ROWS = [
    [1.25, 1.25, 1.25, 6.25, 1, 1, 1, 1, 1, 1],
    [2.25] + [1] * 10 + [1.75, 1, 1],
    [1.75] + [1] * 11 + [2.25, 1],
    [1.5] + [1] * 12 + [1.5, 1],
    [1] * 13 + [2, 1],
    [1, -0.5, 1, 1, 1, 1, -0.5, 1, 1, 1, 1, -0.5, 1, 1, 1, 1, -0.5, 1],
]
ROW_H = [0.012, 0.0125, 0.013, 0.014, 0.015, 0.015]
FN_GAP = 0.012
KB_W = 16 * U + 2 * KB_MARGIN
KB_D = 6 * U + FN_GAP + 2 * KB_MARGIN
CASE_H = 0.026
WELL = 0.006


def row_y(r):
    """a row's centre (Blender y, the front at -y)"""
    return -KB_D / 2 + KB_MARGIN + (r + 0.5) * U + (FN_GAP if r == 5 else 0)


def keycap(w, d, h):
    cap = lib.round_box(w, d, h, 0.0028, seg=2)
    inset = 0.0042
    for v in cap.verts:
        if v.co.z > 0:
            v.co.x -= math.copysign(inset, v.co.x) if abs(v.co.x) > inset else 0
            v.co.y -= math.copysign(inset * 0.8, v.co.y) if abs(v.co.y) > inset else 0
    return moved(cap, T(0, 0, h / 2))


def keyboard():
    pieces = []
    plate = lib.round_box(KB_W - 0.004, KB_D - 0.004, CASE_H, 0.006)
    pieces.append(moved(plate, T(0, 0, CASE_H / 2)))
    # a rim standing proud of the plate, the keys sitting in its well
    rim_t = 0.012
    for (sx, sy, x, y) in (
        (KB_W, rim_t, 0, -KB_D / 2 + rim_t / 2),
        (KB_W, rim_t, 0, KB_D / 2 - rim_t / 2),
        (rim_t, KB_D - 2 * rim_t, -KB_W / 2 + rim_t / 2, 0),
        (rim_t, KB_D - 2 * rim_t, KB_W / 2 - rim_t / 2, 0),
    ):
        bar = lib.round_box(sx, sy, CASE_H + WELL, 0.004, seg=2)
        pieces.append(moved(bar, T(x, y, (CASE_H + WELL) / 2)))
    knob_at = None
    for r, row in enumerate(KEY_ROWS):
        x = -8 * U
        for i, w in enumerate(row):
            if w < 0:
                x += -w * U
                continue
            cx = x + w * U / 2
            x += w * U
            if r == 5 and i == len(row) - 1:
                knob_at = (cx, row_y(r))
                continue
            cap = keycap(w * U - 0.0065, U - 0.0065, ROW_H[r])
            pieces.append(moved(cap, T(cx, row_y(r), CASE_H)))
    knob = lib.round_cylinder(0.016, 0.02, 0.004, seg=28)
    pieces.append(moved(knob, T(knob_at[0], knob_at[1], CASE_H + 0.01)))
    for k in range(14):
        a = 2 * math.pi * k / 14
        rib = lib.round_box(0.0026, 0.0026, 0.016, 0.0008, seg=1)
        pieces.append(moved(rib, T(knob_at[0] + math.cos(a) * 0.0163, knob_at[1] + math.sin(a) * 0.0163, CASE_H + 0.01)))
    pieces.append(cable())
    # the mouse pad, under where the mouse rests
    pad = lib.round_box(PAD[0], PAD[1], 0.004, 0.0018, seg=2)
    pieces.append(moved(pad, T(MOUSE[0] - KB[0], -(MOUSE[2] - KB[2]), 0.002) @ R(-0.08, "Z")))
    return lib.bm_merge(pieces)


def cable():
    """a coiled cable from the keyboard's back, round the open book to the monitor's base"""
    pts = [(-0.3, KB_D / 2 - 0.004, 0.012), (-0.31, KB_D / 2 + 0.03, 0.009), (-0.335, 0.3, 0.008), (-0.345, 0.5, 0.004),
           (-0.33, 0.62, 0.004), (-0.27, 0.71, 0.004), (-0.2, 0.74, 0.008)]
    path = lib.catmull(pts, 260)
    fr = lib.frames(path, lambda i, p: (0, 0, 1))
    out = []
    # the coil: from just behind the keyboard for a stretch, then plain cable
    c0, c1 = 0.04, 0.3
    L = 0.0
    lens = [0.0]
    for a, b in zip(path, path[1:]):
        L += (b - a).length
        lens.append(L)
    for i, p in enumerate(path):
        u = lens[i] / L
        if c0 < u < c1:
            k = (u - c0) / (c1 - c0)
            env = math.sin(math.pi * min(1.0, k * 6, (1 - k) * 6) / 2)
            a = (lens[i] - c0 * L) / 0.0085 * 2 * math.pi
            t, n, b = fr[i]
            p = p + (n * math.cos(a) + b * math.sin(a)) * 0.0085 * env
        out.append(p)
    bm, _ = lib.sweep(out, lib.ellipse_profile(0.0032, 0.0032, 8))
    return bm


def mouse():
    bm = lib.uv_sphere(1.0, 28, 16)
    for v in bm.verts:
        x, y, z = v.co
        sx = 0.03 * (1 + 0.14 * y)
        h = 0.024 * (1 + 0.22 * y) if z > 0 else 0.004
        v.co = Vector((x * sx, y * 0.058, z * h + 0.004))
    wheel = lib.round_cylinder(0.0058, 0.0036, 0.0012, seg=16)
    moved(wheel, T(0, -0.026, 0.0236) @ R(math.pi / 2, "Y"))
    return moved(lib.bm_merge([bm, wheel]), Matrix.Scale(MOUSE_S, 4))


# --------------------------------------------------------------------------
# books and papers
# --------------------------------------------------------------------------

def gutter_y(u):
    return -GUTTER[0] * math.exp(-u / GUTTER[1])


def page_block(n=20):
    """the right half's pages: from the spine (x 0) out, their top dipping into the gutter"""
    bm = bmesh.new()
    W, D = PAGE
    cols = []
    for i in range(n + 1):
        x = PAGE_X0 + W * (i / n) ** 1.7
        top = gutter_y(x) - 0.0009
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


def book_half():
    W, D = PAGE
    cover = lib.round_box(W + 0.014, D + 0.02, COVER_T, 0.002, seg=2)
    moved(cover, T((W + 0.014) / 2 + 0.001, 0, -BLOCK_T - COVER_T / 2))
    # the spine's half, curving under the gutter
    spine = lib.round_box(0.012, D + 0.02, 0.013, 0.004, seg=2)
    moved(spine, T(0.004, 0, -BLOCK_T - COVER_T + 0.0065))
    return lib.bm_merge([cover, spine, page_block()])


# closed books on the left: (width, depth, thickness, centre x, centre y, turn), stacked
STACKED = [(0.27, 0.35, 0.052, 0.0, 0.0, 0.0), (0.245, 0.315, 0.044, 0.012, -0.006, -0.1), (0.21, 0.28, 0.038, -0.01, 0.004, 0.12)]


def closed_book(w, d, t):
    board = 0.0045
    pieces = []
    for z in (board / 2, t - board / 2):
        b = lib.round_box(w, d, board, 0.0018, seg=2)
        pieces.append(moved(b, T(0, 0, z)))
    pages = lib.round_box(w - 0.012, d - 0.01, t - 2 * board + 0.001, 0.001, seg=1)
    pieces.append(moved(pages, T(0.005, 0, t / 2)))
    spine = lib.round_box(0.012, d, t, 0.0055, seg=3)
    pieces.append(moved(spine, T(-w / 2 + 0.006, 0, t / 2)))
    return lib.bm_merge(pieces)


def book_stack():
    pieces = []
    z = 0.0
    for (w, d, t, x, y, turn) in STACKED:
        b = closed_book(w, d, t)
        pieces.append(moved(b, T(x, y, z) @ R(turn, "Z")))
        z += t
    return lib.bm_merge(pieces)


def stack_tone(co, n):
    z = 0.0
    for (w, d, t, x, y, turn) in STACKED:
        if co.z <= z + t + 1e-4:
            # into this book's frame
            c, s = math.cos(-turn), math.sin(-turn)
            lx = (co.x - x) * c - (co.y - y) * s
            ly = (co.x - x) * s + (co.y - y) * c
            if abs(ly) < d / 2 - 0.0049 and lx > -w / 2 + 0.0105:
                return 0.97  # the pages' edges
            return (0.35, 0.6, 0.45)[STACKED.index((w, d, t, x, y, turn))]
        z += t
    return 0.5


NOTE_SHEETS = [(0.17, 0.22, 0.0, 0.0, 0.14), (0.17, 0.22, 0.03, -0.012, -0.18)]
PAD = (0.15, 0.2, -0.012, 0.012, 0.05)
PENCIL = (-0.01, -0.02, 0.62, 0.16)  # centre x, y, turn, length


def notes():
    pieces = []
    z = 0.001
    for (w, d, x, y, turn) in NOTE_SHEETS:
        s = lib.round_box(w, d, 0.0018, 0.0006, seg=1)
        pieces.append(moved(s, T(x, y, z) @ R(turn, "Z")))
        z += 0.0019
    w, d, x, y, turn = PAD
    pad = lib.round_box(w, d, 0.008, 0.0016, seg=2)
    pieces.append(moved(pad, T(x, y, 0.0045 + 0.004) @ R(turn, "Z")))
    # the spiral binding along its far edge
    for k in range(11):
        ring = lib.torus(0.0052, 0.0011, seg=14, rseg=6)
        moved(ring, R(math.pi / 2, "Y"))
        lx = -w / 2 + 0.012 + k * (w - 0.024) / 10
        pieces.append(moved(ring, T(x, y, 0.0085) @ R(turn, "Z") @ T(lx, d / 2 - 0.004, 0)))
    px, py, pt, pl = PENCIL
    body = lib.cylinder(0.0046, 0.0046, pl, seg=6)
    tip = lib.cylinder(0.0046, 0.0006, 0.022, seg=6)
    moved(tip, T(0, 0, pl / 2 + 0.011))
    eraser = lib.round_cylinder(0.0047, 0.014, 0.0015, seg=12)
    moved(eraser, T(0, 0, -pl / 2 - 0.007))
    pencil = lib.bm_merge([body, tip, eraser])
    moved(pencil, T(px, py, 0.0125 + 0.0046) @ R(pt, "Z") @ R(math.pi / 2, "Y"))
    pieces.append(pencil)
    return lib.bm_merge(pieces)


def notes_tone(co, n):
    px, py, pt, pl = PENCIL
    # along the pencil's axis
    ax = Vector((math.cos(pt), math.sin(pt), 0))
    rel = Vector((co.x - px, co.y - py, 0))
    along = rel.dot(ax)
    off = (rel - ax * along).length
    if co.z > 0.0128 and off < 0.0062 and abs(along) < pl / 2 + 0.035:
        if along > pl / 2 + 0.004:
            return 0.85  # the sharpened wood
        if along < -pl / 2:
            return 0.6  # the eraser
        return 0.3
    if co.z > 0.0128:
        return 0.28  # the spiral
    if co.z > 0.0046:
        return 0.92  # the notepad
    return 1.0  # loose sheets


def timer():
    body = lib.round_box(0.095, 0.075, 0.085, 0.017, seg=4)
    moved(body, T(0, 0, 0.0425))
    disp = lib.round_box(0.07, 0.004, 0.032, 0.003, seg=1)
    moved(disp, T(0, -0.0375 - 0.0006, 0.052))
    pieces = [body, disp]
    for x in (-0.022, 0.022):
        b = lib.round_cylinder(0.0085, 0.007, 0.0022, seg=18)
        pieces.append(moved(b, T(x, 0.004, 0.085 + 0.0025)))
    return moved(lib.bm_merge(pieces), Matrix.Scale(TIMER_S, 4))


# the card box: outer size, wall
BOX_W, BOX_D, BOX_H, WALL = 0.22, 0.15, 0.09, 0.006
CARD = (0.19, 0.1)
CARD_TILT = 0.14
SLOT_Y = -0.05


def cardbox():
    pieces = []
    bottom = lib.round_box(BOX_W, BOX_D, WALL, 0.002, seg=1)
    pieces.append(moved(bottom, T(0, 0, WALL / 2)))
    front_h = BOX_H * 0.72
    for (sx, sy, sz, x, y) in (
        (BOX_W, WALL, front_h, 0, -BOX_D / 2 + WALL / 2),
        (BOX_W, WALL, BOX_H, 0, BOX_D / 2 - WALL / 2),
        (WALL, BOX_D, BOX_H, -BOX_W / 2 + WALL / 2, 0),
        (WALL, BOX_D, BOX_H, BOX_W / 2 - WALL / 2, 0),
    ):
        w = lib.round_box(sx, sy, sz, 0.0025, seg=2)
        pieces.append(moved(w, T(x, y, sz / 2)))
    # the side walls slope down to the front
    # (cut by moving their front-top corners down)
    # the collection: cards standing, leaning back, two dividers with tabs
    for k in range(13):
        y = -0.03 + k * 0.0072
        divider = k in (4, 10)
        h = 0.105 if not divider else 0.108
        c = lib.round_box(CARD[0] + (0.006 if divider else 0), 0.0024 if not divider else 0.003, h, 0.0008, seg=1)
        moved(c, T(0, 0, h / 2))
        if divider:
            tab = lib.round_box(0.05, 0.003, 0.018, 0.002, seg=1)
            moved(tab, T(-0.06 if k == 4 else 0.05, 0, h + 0.008))
            c = lib.bm_merge([c, tab])
        lean = 0.1 + 0.03 * math.sin(k * 1.7)
        pieces.append(moved(c, T(0, y, WALL) @ R(-lean, "X")))
    bm = lib.bm_merge(pieces)
    for v in bm.verts:
        if abs(abs(v.co.x) - (BOX_W / 2 - WALL / 2)) < WALL and v.co.z > front_h - 0.001:
            # slope the side walls' tops from the back wall's height to the front's
            k = (v.co.y + BOX_D / 2) / BOX_D
            v.co.z = front_h + (BOX_H - front_h) * min(1.0, max(0.0, k)) ** 0.8
    return moved(bm, Matrix.Scale(BOX_S, 4))


def box_tone(co, n):
    co = co / BOX_S
    inner_x = BOX_W / 2 - WALL - 1e-4
    if abs(co.x) < inner_x and -0.045 < co.y < BOX_D / 2 - WALL - 1e-4 and co.z > WALL + 1e-4:
        return 0.97  # the cards
    return 0.42


# --------------------------------------------------------------------------

def paint(by):
    S = SCREEN

    def mon_tone(co, n):
        if abs(co.x) <= S[0] / 2 + 0.003 and abs(co.z) <= S[1] / 2 + 0.003 and co.y <= 0.0045:
            return 0.035  # the screen
        if co.y < 0.0006 and abs(co.z - (S[1] / 2 + BEZEL / 2)) < 0.008 and abs(co.x) < 0.008:
            return 0.06  # the camera
        if co.y < 0.0006 and abs(co.z + S[1] / 2 + CHIN / 2) < 0.006 and abs(co.x - 0.43) < 0.006:
            return 1.0  # the power light
        if co.z < -MON[1] + 0.023:
            return 0.55  # the base
        if co.y < 0.004:
            return 0.32  # the bezel
        return 0.46
    lib.paint_tone(by["monitor"], mon_tone)

    def kb_tone(co, n):
        if co.x > KB_W / 2 + 0.03 and co.z < 0.0045:
            return 0.2  # the mouse pad
        if co.z > CASE_H + 0.0002 and abs(co.x) < KB_W / 2 - 0.0125 and abs(co.y) < KB_D / 2 - 0.0125:
            return 0.95  # keycaps and the knob
        if abs(co.y) > KB_D / 2 + 0.002 or abs(co.x) > KB_W / 2 + 0.002:
            return 0.4  # the cable
        return 0.36
    lib.paint_tone(by["keyboard"], kb_tone)
    lib.paint_tone(by["mouse"], lambda co, n: 0.2 if (abs(co.x) < 0.006 * MOUSE_S and co.z > 0.02 * MOUSE_S and co.y < -0.012 * MOUSE_S) else 0.9)
    def page_tone(co, n):
        x = abs(co.x)
        if PAGE_X0 - 1e-4 <= x <= PAGE_X0 + PAGE[0] + 1e-4 and abs(co.y) <= PAGE[1] / 2 + 1e-4 and co.z >= -BLOCK_T - 1e-4:
            return 0.98  # the pages
        return 0.38
    for name in ("book_L", "book_R"):
        lib.paint_tone(by[name], page_tone)
    lib.paint_tone(by["stack"], stack_tone)
    lib.paint_tone(by["notes"], notes_tone)
    def timer_tone(co, n):
        co = co / TIMER_S
        if co.y < -0.0377 and abs(co.x) < 0.036 and abs(co.z - 0.052) < 0.017:
            return 0.04  # the display
        return 0.3 if co.z > 0.0855 else 0.62
    lib.paint_tone(by["timer"], timer_tone)
    lib.paint_tone(by["cardbox"], box_tone)


def main():
    args = parse_args()
    lib.reset_scene()
    objs = []

    def add(name, bm, loc=(0, 0, 0), rot_z=0.0, mat="Ceramic"):
        o = lib.to_object(name, bm, mat)
        o.location = loc
        o.rotation_euler = (0, 0, rot_z)
        objs.append(o)
        return o

    m = add("monitor", monitor(), loc=B(*MON))
    m["screen"] = [SCREEN[0], SCREEN[1]]
    m["top"] = SCREEN[1] / 2 + BEZEL
    k = add("keyboard", keyboard(), loc=B(*KB))
    caps = row_y(2)
    k["answers"] = [[x, CASE_H + ROW_H[2], -caps] for x in (-0.17, 0.0, 0.17)]
    add("mouse", mouse(), loc=B(*MOUSE), rot_z=-0.5)
    for side in ("L", "R"):
        bm = book_half()
        if side == "L":
            mirror_x(bm)
        b = add("book_" + side, bm, loc=B(*BOOK))
        b["page"] = [PAGE[0], PAGE[1]]
        b["gutter"] = [GUTTER[0], GUTTER[1]]
        b["x0"] = PAGE_X0
    add("stack", book_stack(), loc=B(*STACK), rot_z=0.22)
    n = add("notes", notes(), loc=B(*NOTES), rot_z=-0.1)
    n["slip"] = [0.0, 0.004, 0.0]
    t = add("timer", timer(), loc=B(*TIMER), rot_z=0.32)
    t["display"] = [0.0, 0.052 * TIMER_S, (0.0375 + 0.0027) * TIMER_S]
    t["display_size"] = [0.064 * TIMER_S, 0.026 * TIMER_S]
    c = add("cardbox", cardbox(), loc=B(*BOX), rot_z=BOX_ROT)
    c["slot"] = [0.0, (WALL + CARD[1] / 2) * BOX_S, -SLOT_Y * BOX_S]
    c["card"] = [CARD[0] * BOX_S, CARD[1] * BOX_S]
    c["tilt"] = CARD_TILT

    by = {o.name: o for o in objs}
    bpy.context.view_layer.update()
    for o in objs:
        lib.smooth_by_angle(o, 38)
    grounded = ["keyboard", "mouse", "stack", "notes", "timer", "cardbox"]
    for name in by:
        if name in grounded:
            lib.bake_ao([by[name]], [by[name]], rays=12, dist=0.03, floor_z=0.0)
        else:
            lib.bake_ao([by[name]], [by[name]], rays=10, dist=0.03)
    paint(by)
    for o in objs:
        print("PART", o.name, len(o.data.vertices), "verts")
    if args["out"]:
        lib.export_objects(args["out"], objs)
    if args["renders"]:
        cam = lib.preview_setup((1400, 800), (0.11, 0.11, 0.115))
        lib.render_turnaround(cam, args["renders"], "sp_all", Vector((0.0, 0.0, 0.42)), 2.6, yaws=(0, -25), elev=16, dist=9)


main()
