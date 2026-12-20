"""
Code Ninjas: the infinite-loop inventor. An original small inventor in a lab
coat and oversized safety goggles, built from rigid parts that the runtime
poses (src/lib/stage/scenes/codeninjas.ts), and the workshop around them: a
studded baseplate for the program, a crate of blocks, curly braces, a loop
arrow, a variable box, a desk with a little computer, and electronics.

  blender --background --factory-startup --python assets-src/blender/stage/build_codeninjas.py -- \
      --out public/models/stage/codeninjas.glb --renders <dir>

Modelled with Z up, the viewer at -Y (glTF +Z). The inventor stands at the
origin facing the viewer; each of its parts has its origin at its joint:
  body        pelvis (the coat hangs from it)
  head        top of the neck; extras: eye (eye centre height above it)
  hair, goggles, lens   share the head's origin
  eye_L, eye_R          eyeball centres (the pupil faces -Y)
  brow_L, brow_R        their centres
  mouth_smile, mouth_o, mouth_grin, mouth_wavy   the mouth's centre
  arm_L, arm_R          shoulders (hanging down -Z)
  fore_L, fore_R        elbows (hanging down -Z; the hand at the end)
  leg_L, leg_R          hip joints
  body extras: shoulder (x, z of the right shoulder), elbow (upper arm length), hand (forearm length to the hand's centre), hip (x, z of the right hip)
Props are where they stand on the plinth:
  baseplate (extras: top, studs), crate (extras: pick), desk, monitor (extras: screen centre and size, local),
  keyboard, breadboard, led, resistor, chip, battery, brace_open, brace_close,
  loop (origin at its centre), varbox (origin at its bottom centre)
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402

HIP = 0.17
NECK = HIP + 0.255
HEAD_C = 0.16           # the head's centre above the neck
HEAD = (0.165, 0.155, 0.153)
EYE_X = 0.068
EYE_Z = HEAD_C + 0.012
SHOULDER = (0.112, HIP + 0.212)
UPPER = 0.1
FORE = 0.108
HIP_X = 0.052

BASE_AT = (0.33, -0.02)
CRATE_AT = (-0.3, -0.1)
DESK_AT = (0.86, 0.36)
DESK_TOP = 0.3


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


RX = R(math.pi / 2, "X")   # +Z -> -Y (to face the viewer)
RY = R(math.pi / 2, "Y")   # +Z -> +X


def gltf(v):
    return [round(v[0], 5), round(v[2], 5), round(-v[1], 5)]


def head_y(x, zr):
    """the front of the head (y, negative) at x and height zr above the head's centre"""
    a, b, c = HEAD
    k = 1 - (x / a) ** 2 - (zr / c) ** 2
    return -b * math.sqrt(max(0.0, k))


def tube(points, r, n=8, up=(0, 1, 0)):
    prof = [(r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n)) for i in range(n)]
    bm, _ = lib.sweep(points, prof, up_fn=lambda i, p: up)
    return bm


# --------------------------------------------------------------------------
# the inventor
# --------------------------------------------------------------------------
def leg():
    pants = lib.capsule(Vector((0, 0, 0)), Vector((0, 0, -0.095)), 0.034)
    shoe = lib.round_box(0.074, 0.12, 0.05, 0.022)
    moved(shoe, T(0, -0.02, -0.135))
    return lib.bm_merge([pants, shoe])


def body():
    prof = [(0.0, -0.045), (0.126, -0.045), (0.133, -0.03), (0.123, 0.04), (0.115, 0.12), (0.104, 0.18),
            (0.082, 0.222), (0.05, 0.25), (0.0, 0.256)]
    coat = lib.lathe(lib.densify(prof, 0.012), segments=48)
    for v in coat.verts:
        v.co.y *= 0.88
    pieces = [coat]
    # lapels, a pocket with pens, buttons, a collar
    for s in (-1, 1):
        lap = lib.round_box(0.046, 0.008, 0.085, 0.003, seg=2)
        moved(lap, R(s * 0.38, "Y"))
        pieces.append(moved(lap, T(s * 0.03, -0.097, 0.175)))
    pocket = lib.round_box(0.048, 0.008, 0.04, 0.004, seg=2)
    pieces.append(moved(pocket, T(0.062, -0.1, 0.1)))
    for k, x in enumerate((0.052, 0.068)):
        pen = lib.round_cylinder(0.0055, 0.05, 0.002, seg=10)
        pieces.append(moved(pen, T(x, -0.104, 0.122 + k * 0.004)))
    for z in (0.065, 0.0):
        b = lib.round_cylinder(0.009, 0.006, 0.002, seg=12)
        pieces.append(moved(b, T(0, -0.103 if z > 0.03 else -0.11, z) @ RX))
    collar = lib.torus(0.052, 0.013, seg=32, rseg=10)
    pieces.append(moved(collar, T(0, 0, 0.238)))
    return lib.bm_merge(pieces)


def head():
    h = lib.uv_sphere(1.0, 44, 26)
    for v in h.verts:
        v.co = Vector((v.co.x * HEAD[0], v.co.y * HEAD[1], v.co.z * HEAD[2] + HEAD_C))
    pieces = [h]
    for s in (-1, 1):
        ear = lib.uv_sphere(0.03, 16, 10)
        for v in ear.verts:
            v.co.x *= 0.6
        pieces.append(moved(ear, T(s * 0.162, 0.012, HEAD_C - 0.01)))
    nose = lib.uv_sphere(0.02, 16, 10)
    pieces.append(moved(nose, T(0, head_y(0, -0.058) - 0.004, HEAD_C - 0.058)))
    neck = lib.round_cylinder(0.04, 0.06, 0.004, seg=20)
    pieces.append(moved(neck, T(0, 0, 0.0)))
    return lib.bm_merge(pieces)


def hair():
    """a cap over the top and back of the head (a clean edge: everything within an angle of a tilted axis), and tufts"""
    # the hairline sits above the brows, and the brows above the goggles
    tilt, alpha = 0.5, 1.2
    n = Vector((0, math.sin(tilt), math.cos(tilt)))
    side = n.cross(Vector((1, 0, 0))).normalized()
    other = n.cross(side).normalized()
    rings, segs = 16, 48
    bm = bmesh.new()
    grid = []
    for i in range(rings + 1):
        th = alpha * i / rings
        row = []
        for j in range(segs if i else 1):
            ph = 2 * math.pi * j / segs
            d = n * math.cos(th) + (side * math.cos(ph) + other * math.sin(ph)) * math.sin(th)
            row.append(bm.verts.new((d.x * HEAD[0] * 1.05, d.y * HEAD[1] * 1.05, d.z * HEAD[2] * 1.05 + HEAD_C)))
        grid.append(row)
    for i in range(rings):
        a, b = grid[i], grid[i + 1]
        for j in range(segs):
            if len(a) == 1:
                bm.faces.new((a[0], b[j], b[(j + 1) % segs]))
            else:
                bm.faces.new((a[j], b[j], b[(j + 1) % segs], a[(j + 1) % segs]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    pieces = [bm]
    # chunky tufts, leaning back and out: an inventor who forgot to comb it
    tufts = [(-20, 70, 0.075, 0.05), (25, 66, 0.08, 0.05), (0, 86, 0.07, 0.05), (180, 55, 0.08, 0.05),
             (-120, 45, 0.07, 0.045), (120, 47, 0.072, 0.045), (-70, 52, 0.07, 0.046), (70, 55, 0.075, 0.046),
             (-155, 28, 0.06, 0.04), (155, 30, 0.06, 0.04)]
    c = Vector((0, 0, HEAD_C))
    ring = [(math.cos(2 * math.pi * k / 12), math.sin(2 * math.pi * k / 12)) for k in range(12)]
    for i, (az, el, length, w) in enumerate(tufts):
        a, e = math.radians(az), math.radians(el)
        d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
        root = c + Vector((d.x * HEAD[0], d.y * HEAD[1], d.z * HEAD[2])) * 0.84
        # out from the scalp, then curling back and to one side
        curl = Vector((0.4 * (1 if i % 2 else -1) * (0.5 if abs(az) < 60 else 0.2), 0.55, 0.25))
        p1 = root + d * (length * 0.55)
        p2 = p1 + (d * 0.6 + curl).normalized() * (length * 0.55)
        p3 = p2 + (curl + Vector((0, 0.2, -0.15))).normalized() * (length * 0.35)
        path = lib.catmull([root, p1, p2, p3], 14)
        scales = [(w * (1 - 0.82 * (k / 13) ** 0.8),) * 2 for k in range(14)]
        bm, _ = lib.sweep(path, ring, up_fn=lambda k, p: (0, 0, 1), scales=scales)
        pieces.append(bm)
    return lib.bm_merge(pieces)


def eye_centre(s):
    return Vector((s * EYE_X, head_y(EYE_X, EYE_Z - HEAD_C) + 0.017, EYE_Z))


def eyepiece_frame(s):
    """where an eyepiece sits: at the eye, turned out a little with the head's curve"""
    e = eye_centre(s)
    return T(e.x, e.y - 0.012, e.z) @ R(-s * 0.28, "Z") @ RX


def goggles():
    """oversized safety goggles: two cups with thick front rims, meeting over the nose, and a wide band"""
    pieces = []
    for s in (-1, 1):
        prof = [(0.06, -0.01), (0.066, 0.0), (0.07, 0.03), (0.08, 0.034), (0.082, 0.042), (0.077, 0.05), (0.064, 0.05), (0.061, 0.044)]
        # shallow, so the eyes still show when the head is turned
        prof = [(r * 0.92, z * 0.6) for r, z in prof]
        cup = lib.lathe(lib.densify(prof, 0.006), segments=48)
        pieces.append(moved(cup, eyepiece_frame(s)))
        clip = lib.round_box(0.034, 0.05, 0.044, 0.01)
        pieces.append(moved(clip, T(s * 0.142, eye_centre(s).y + 0.012, EYE_Z)))
    # no bridge: the cups meet over the nose (a bar between them reads as a closed eye)
    band = lib.torus(0.17, 0.011, seg=60, rseg=10, squash=2.2)
    for v in band.verts:
        v.co.y *= 0.96
    bmesh.ops.delete(band, geom=[v for v in band.verts if v.co.y < -0.06 and abs(v.co.x) < 0.145], context="VERTS")
    pieces.append(moved(band, T(0, 0.006, EYE_Z)))
    return lib.bm_merge(pieces)


def lens():
    pieces = []
    for s in (-1, 1):
        d = lib.round_cylinder(0.06, 0.004, 0.0015, seg=40)
        moved(d, T(0, 0, 0.029))
        pieces.append(moved(d, eyepiece_frame(s)))
    return lib.bm_merge(pieces)


def eyeball():
    return lib.uv_sphere(0.038, 28, 16)


def brow():
    return lib.capsule(Vector((-0.026, 0, 0)), Vector((0.026, 0, 0)), 0.0112, seg=12, rings=6)


def mouth_line(fn, r):
    pts = []
    for i in range(13):
        x = -0.03 + 0.06 * i / 12
        pts.append(Vector((x, 0.011 * (x / 0.03) ** 2, fn(x))))
    return tube(pts, r)


def mouth_smile():
    return mouth_line(lambda x: 0.014 * (x / 0.03) ** 2 - 0.004, 0.0088)


def mouth_wavy():
    return mouth_line(lambda x: 0.0055 * math.sin(x / 0.03 * 2 * math.pi), 0.0082)


def mouth_o():
    o = lib.round_cylinder(0.0165, 0.009, 0.003, seg=24)
    for v in o.verts:
        v.co.y *= 1.3
    moved(o, RX)
    return o


def mouth_grin():
    bm = bmesh.new()
    pts = [(-0.036 + 0.072 * i / 16, 0.007) for i in range(17)]
    pts += [(0.036 * math.cos(math.pi * i / 16), -0.03 * math.sin(math.pi * i / 16)) for i in range(1, 16)]
    vs = [bm.verts.new((x, 0.0, z)) for x, z in pts]
    f = bm.faces.new(vs)
    ext = bmesh.ops.extrude_face_region(bm, geom=[f])
    moved_verts = [e for e in ext["geom"] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=(0, 0.008, 0), verts=moved_verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    for v in bm.verts:
        v.co.y += 0.011 * (v.co.x / 0.03) ** 2
    return bm


def upper_arm():
    return lib.capsule(Vector((0, 0, 0)), Vector((0, 0, -UPPER)), 0.031)


def forearm():
    sleeve = lib.capsule(Vector((0, 0, 0)), Vector((0, 0, -0.068)), 0.029)
    cuff = lib.torus(0.027, 0.008, seg=24, rseg=8)
    moved(cuff, T(0, 0, -0.07))
    hand = lib.uv_sphere(1.0, 22, 14)
    for v in hand.verts:
        v.co = Vector((v.co.x * 0.032, v.co.y * 0.026, v.co.z * 0.037 - FORE))
    thumb = lib.capsule(Vector((0, -0.012, -0.094)), Vector((0, -0.032, -0.084)), 0.011, 0.009, seg=10, rings=5)
    return lib.bm_merge([sleeve, cuff, hand, thumb])


# --------------------------------------------------------------------------
# the workshop
# --------------------------------------------------------------------------
def baseplate():
    w, d, h = 0.5, 0.36, 0.022
    plate = lib.round_box(w, d, h, 0.008)
    moved(plate, T(0, 0, h / 2))
    pieces = [plate]
    for i in range(6):
        for j in range(4):
            s = lib.round_cylinder(0.016, 0.011, 0.003, seg=16)
            pieces.append(moved(s, T(-w / 2 + 0.05 + i * (w - 0.1) / 5, -d / 2 + 0.05 + j * (d - 0.1) / 3, h + 0.0055)))
    return lib.bm_merge(pieces)


def crate():
    w, d, h = 0.2, 0.16, 0.11
    pieces = []
    for k in range(3):
        z = 0.018 + k * 0.037
        for sy in (-1, 1):
            s = lib.round_box(w, 0.012, 0.028, 0.004, seg=2)
            pieces.append(moved(s, T(0, sy * (d / 2 - 0.006), z)))
        for sx in (-1, 1):
            s = lib.round_box(0.012, d, 0.028, 0.004, seg=2)
            pieces.append(moved(s, T(sx * (w / 2 - 0.006), 0, z)))
    for sx in (-1, 1):
        for sy in (-1, 1):
            p = lib.round_box(0.02, 0.02, h, 0.004, seg=2)
            pieces.append(moved(p, T(sx * (w / 2 - 0.01), sy * (d / 2 - 0.01), h / 2)))
    floor = lib.round_box(w - 0.01, d - 0.01, 0.012, 0.003, seg=2)
    pieces.append(moved(floor, T(0, 0, 0.006)))
    # spare blocks inside
    for k, (x, z, a) in enumerate([(-0.02, 0.06, 0.2), (0.025, 0.09, -0.35)]):
        b = lib.round_box(0.15, 0.06, 0.05, 0.01)
        moved(b, R(a, "Y") @ R(0.4 * k - 0.2, "Z"))
        pieces.append(moved(b, T(x, 0.0, z)))
    return lib.bm_merge(pieces)


def desk():
    w, d = 0.42, 0.26
    top = lib.round_box(w, d, 0.022, 0.006)
    pieces = [moved(top, T(0, 0, DESK_TOP - 0.011))]
    for sx in (-1, 1):
        for sy in (-1, 1):
            leg_ = lib.round_box(0.022, 0.022, DESK_TOP - 0.022, 0.005, seg=2)
            pieces.append(moved(leg_, T(sx * (w / 2 - 0.025), sy * (d / 2 - 0.025), (DESK_TOP - 0.022) / 2)))
    rail = lib.round_box(w - 0.06, 0.014, 0.03, 0.004, seg=2)
    pieces.append(moved(rail, T(0, d / 2 - 0.025, DESK_TOP - 0.04)))
    return lib.bm_merge(pieces)


SCREEN = (0.168, 0.124)


def monitor():
    pieces = []
    bezel = lib.round_box(0.22, 0.03, 0.19, 0.016)
    pieces.append(moved(bezel, T(0, 0, 0.13)))
    back = lib.lathe([(0.0, 0.0), (0.1, 0.0), (0.075, 0.14), (0.0, 0.14)], segments=4)
    moved(back, R(math.pi / 4, "Z"))
    for v in back.verts:
        v.co.x *= 1.0
    moved(back, R(-math.pi / 2, "X"))
    pieces.append(moved(back, T(0, 0.012, 0.13)))
    screen = lib.round_box(SCREEN[0] + 0.01, 0.012, SCREEN[1] + 0.01, 0.012)
    pieces.append(moved(screen, T(0, -0.016, 0.135)))
    stand = lib.round_box(0.12, 0.1, 0.03, 0.01)
    pieces.append(moved(stand, T(0, 0.04, 0.015)))
    knob = lib.round_cylinder(0.008, 0.008, 0.002, seg=12)
    pieces.append(moved(knob, T(0.085, -0.016, 0.055) @ RX))
    return lib.bm_merge(pieces)


def keyboard():
    slab = lib.round_box(0.2, 0.075, 0.014, 0.005)
    pieces = [moved(slab, T(0, 0, 0.007))]
    for r in range(4):
        for c in range(12):
            k = lib.round_box(0.0125, 0.0125, 0.007, 0.002, seg=1)
            pieces.append(moved(k, T(-0.09 + c * 0.0163, -0.026 + r * 0.0165, 0.016)))
    return lib.bm_merge(pieces)


def breadboard():
    b = lib.round_box(0.15, 0.065, 0.012, 0.003)
    return moved(b, T(0, 0, 0.006))


def led():
    dome = lib.uv_sphere(0.012, 16, 10)
    bmesh.ops.delete(dome, geom=[v for v in dome.verts if v.co.z < -0.001], context="VERTS")
    body_ = lib.round_cylinder(0.012, 0.014, 0.001, seg=16)
    rim = lib.round_cylinder(0.0145, 0.004, 0.001, seg=16)
    legs = [moved(lib.round_box(0.003, 0.003, 0.03, 0.0005, seg=1), T(sx * 0.005, 0, -0.022)) for sx in (-1, 1)]
    return lib.bm_merge([moved(dome, T(0, 0, 0.007)), body_, moved(rim, T(0, 0, -0.006))] + legs)


def resistor():
    body_ = lib.capsule(Vector((-0.02, 0, 0)), Vector((0.02, 0, 0)), 0.008, seg=12, rings=6)
    wire = tube([Vector((-0.04, 0, -0.012)), Vector((-0.036, 0, 0)), Vector((-0.02, 0, 0))], 0.0018, 6)
    wire2 = tube([Vector((0.02, 0, 0)), Vector((0.036, 0, 0)), Vector((0.04, 0, -0.012))], 0.0018, 6)
    return lib.bm_merge([body_, wire, wire2])


def chip():
    b = lib.round_box(0.05, 0.022, 0.01, 0.002)
    pieces = [b]
    for i in range(6):
        for sy in (-1, 1):
            p = lib.round_box(0.003, 0.008, 0.002, 0.0005, seg=1)
            pieces.append(moved(p, T(-0.02 + i * 0.008, sy * 0.014, -0.002)))
            q = lib.round_box(0.003, 0.002, 0.01, 0.0005, seg=1)
            pieces.append(moved(q, T(-0.02 + i * 0.008, sy * 0.018, -0.007)))
    return lib.bm_merge(pieces)


def battery():
    b = lib.round_cylinder(0.02, 0.07, 0.004, seg=24)
    nub = lib.round_cylinder(0.007, 0.008, 0.002, seg=12)
    return moved(lib.bm_merge([b, moved(nub, T(0, 0, 0.038))]), RY)


def brace(sign):
    """a curly brace standing up, its point toward -sign (sign 1 opens: '{')"""
    s = sign
    pts = [(0.035, 0.46), (0.0, 0.43), (-0.004, 0.34), (-0.008, 0.27), (-0.045, 0.235), (-0.008, 0.2), (-0.004, 0.13), (0.0, 0.04), (0.035, 0.012)]
    p = [Vector((s * x, 0, z)) for x, z in pts]
    bm = tube(lib.catmull(p, 48), 0.017, 10)
    return bm


def loop_arrow():
    r = 0.07
    pts = [Vector((math.cos(a) * r, 0, math.sin(a) * r)) for a in [math.radians(110 - 300 * i / 40) for i in range(41)]]
    ring = tube(pts, 0.013, 10)
    # the arrowhead at the end, along the tangent
    end = pts[-1]
    tan = (pts[-1] - pts[-2]).normalized()
    head_ = lib.cylinder(0.03, 0.0, 0.05, seg=16)
    q = Vector((0, 0, 1)).rotation_difference(tan).to_matrix().to_4x4()
    moved(head_, T(end.x, end.y, end.z) @ q @ T(0, 0, 0.018))
    return lib.bm_merge([ring, head_])


def varbox():
    w = 0.12
    box = lib.round_box(w, w, 0.09, 0.006)
    pieces = [moved(box, T(0, 0, 0.045))]
    for k, (dx, dy, ax, ang) in enumerate([(0, -1, "X", 0.9), (0, 1, "X", -0.8), (-1, 0, "Y", -0.7), (1, 0, "Y", 0.85)]):
        flap = lib.round_box(w if dx == 0 else 0.05, 0.05 if dx == 0 else w, 0.004, 0.001, seg=1)
        moved(flap, T(0 if dx == 0 else dx * 0.025, 0 if dy == 0 else dy * 0.025, 0))
        moved(flap, R(ang, ax))
        pieces.append(moved(flap, T(dx * w / 2, dy * w / 2, 0.09)))
    return lib.bm_merge(pieces)


def paint(by):
    lib.paint_tone(by["leg_L"], lambda co, n: 0.3 if co.z < -0.11 else 0.55)
    lib.paint_tone(by["leg_R"], lambda co, n: 0.3 if co.z < -0.11 else 0.55)
    lib.paint_tone(by["body"], lambda co, n: 0.35 if (abs(co.x - 0.06) < 0.012 and co.z > 0.12 and co.y < -0.09) else (0.62 if (co.y < -0.1 and co.z < 0.08 and abs(co.x) < 0.012) else 1.0))
    lib.paint_tone(by["hair"], lambda co, n: 0.22)
    lib.paint_tone(by["goggles"], lambda co, n: 0.42)
    for s in ("L", "R"):
        # the pupil (a big dark iris with a catch light left out)
        def eye_t(co, n):
            if n.y < -0.7:
                return 1.0 if (co.x + 0.012) ** 2 + (co.z - 0.013) ** 2 < 0.008 ** 2 else 0.08
            return 1.0
        lib.paint_tone(by[f"eye_{s}"], eye_t)
        lib.paint_tone(by[f"brow_{s}"], lambda co, n: 0.12)
        lib.paint_tone(by[f"fore_{s}"], lambda co, n: 0.92 if co.z < -0.074 else 1.0)
    for m in ("mouth_smile", "mouth_o", "mouth_grin", "mouth_wavy"):
        lib.paint_tone(by[m], lambda co, n: 0.1)
    lib.paint_tone(by["monitor"], lambda co, n: 1.0 if (co.y < -0.021 and abs(co.x) < SCREEN[0] / 2 and abs(co.z - 0.135) < SCREEN[1] / 2) else 0.8)
    lib.paint_tone(by["keyboard"], lambda co, n: 1.0 if co.z > 0.0125 else 0.55)
    lib.paint_tone(by["breadboard"], lambda co, n: 0.55 if (n.z > 0.9 and (round(co.x / 0.01) + round(co.y / 0.01)) % 2 == 0 and abs(co.y) > 0.006) else 1.0)
    lib.paint_tone(by["resistor"], lambda co, n: 0.3 if abs(co.x) < 0.02 and any(abs(co.x - b) < 0.003 for b in (-0.01, -0.002, 0.006)) else 0.9)
    lib.paint_tone(by["chip"], lambda co, n: 0.2 if abs(co.y) < 0.012 else 0.7)
    lib.paint_tone(by["battery"], lambda co, n: 0.35 if co.x < -0.005 else 0.95)
    lib.paint_tone(by["crate"], lambda co, n: 0.75)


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

    # the inventor, parts at their joints (rest pose)
    b = add("body", body(), loc=(0, 0, HIP))
    b["shoulder"] = [SHOULDER[0], round(SHOULDER[1] - HIP, 5)]
    b["elbow"] = UPPER
    b["hand"] = FORE
    b["hip"] = [HIP_X, 0.0]
    b["neck"] = round(NECK - HIP, 5)
    h = add("head", head(), loc=(0, 0, NECK))
    h["eye"] = round(EYE_Z, 5)
    add("hair", hair(), loc=(0, 0, NECK))
    add("goggles", goggles(), loc=(0, 0, NECK))
    add("lens", lens(), loc=(0, 0, NECK))
    for s, n in ((-1, "L"), (1, "R")):
        e = eye_centre(s)
        add(f"eye_{n}", eyeball(), loc=(e.x, e.y, NECK + e.z))
        bz = HEAD_C + 0.103
        add(f"brow_{n}", brow(), loc=(s * 0.07, head_y(0.07, bz - HEAD_C) - 0.004, NECK + bz))
        add(f"arm_{n}", upper_arm(), loc=(s * SHOULDER[0], 0, SHOULDER[1]))
        add(f"fore_{n}", forearm(), loc=(s * SHOULDER[0], 0, SHOULDER[1] - UPPER))
        add(f"leg_{n}", leg(), loc=(s * HIP_X, 0, HIP))
    mz = HEAD_C - 0.092
    my = head_y(0, -0.092) - 0.003
    for name, fn in (("mouth_smile", mouth_smile), ("mouth_o", mouth_o), ("mouth_grin", mouth_grin), ("mouth_wavy", mouth_wavy)):
        add(name, fn(), loc=(0, my, NECK + mz))

    # the workshop
    bp = add("baseplate", baseplate(), loc=(BASE_AT[0], BASE_AT[1], 0))
    bp["top"] = 0.022 + 0.011
    cr = add("crate", crate(), loc=(CRATE_AT[0], CRATE_AT[1], 0), rot_z=0.25)
    cr["pick"] = gltf((CRATE_AT[0], CRATE_AT[1], 0.12))
    add("desk", desk(), loc=(DESK_AT[0], DESK_AT[1], 0), rot_z=-0.12)
    mo = add("monitor", monitor(), loc=(DESK_AT[0] + 0.04, DESK_AT[1] + 0.04, DESK_TOP), rot_z=0.35)
    mo["screen"] = gltf((0, -0.0235, 0.135))
    mo["screen_size"] = [SCREEN[0], SCREEN[1]]
    add("keyboard", keyboard(), loc=(DESK_AT[0] - 0.01, DESK_AT[1] - 0.075, DESK_TOP), rot_z=0.2)
    add("breadboard", breadboard(), loc=(DESK_AT[0] - 0.13, DESK_AT[1] + 0.06, DESK_TOP), rot_z=-0.5)
    add("led", led(), loc=(DESK_AT[0] - 0.15, DESK_AT[1] + 0.07, DESK_TOP + 0.03))
    add("resistor", resistor(), loc=(DESK_AT[0] - 0.11, DESK_AT[1] + 0.045, DESK_TOP + 0.024), rot_z=-0.5)
    add("chip", chip(), loc=(DESK_AT[0] - 0.1, DESK_AT[1] + 0.09, DESK_TOP + 0.019), rot_z=-0.5)
    add("battery", battery(), loc=(0.6, 0.2, 0.02), rot_z=0.6)
    # the whole workshop sits between a pair of braces
    for name, sign, x in (("brace_open", 1, -0.76), ("brace_close", -1, 1.2)):
        bm = brace(sign)
        moved(bm, Matrix.Scale(1.5, 4))
        add(name, bm, loc=(x, 0.3, 0.0))
    add("loop", loop_arrow(), loc=(0, 0, 0))
    add("varbox", varbox(), loc=(0, 0, 0))

    by = {o.name: o for o in objs}
    for o in objs:
        lib.smooth_by_angle(o, 38)
    lib.bake_ao([by["body"], by["head"]], [by["body"], by["head"], by["hair"], by["goggles"], by["arm_L"], by["arm_R"]], rays=14, dist=0.05)
    for n in by:
        if n not in ("body", "head"):
            lib.bake_ao([by[n]], [by[n]], rays=10, dist=0.03)
    paint(by)
    for o in objs:
        print("PART", o.name, len(o.data.vertices), "verts")
    if args["out"]:
        lib.export_objects(args["out"], objs)
    if args["renders"]:
        cam = lib.preview_setup((900, 700), (0.11, 0.11, 0.115))
        for n in ("loop", "varbox"):
            by[n].location = (-0.6, -0.2, 0.25) if n == "loop" else (-0.55, 0.15, 0)
        lib.render_turnaround(cam, args["renders"], "cn_all", Vector((0.2, 0.1, 0.35)), 2.0, yaws=(0, -25), elev=12, dist=8)
        inv = [by[n] for n in by if n in ("body", "head", "hair", "goggles", "lens", "eye_L", "eye_R", "brow_L", "brow_R", "mouth_smile", "arm_L", "arm_R", "fore_L", "fore_R", "leg_L", "leg_R")]
        for o in objs:
            o.hide_render = o not in inv
        lib.render_turnaround(cam, args["renders"], "cn_inventor", Vector((0, 0, 0.42)), 0.95, yaws=(0, -30, 90), elev=6, dist=6)


main()
