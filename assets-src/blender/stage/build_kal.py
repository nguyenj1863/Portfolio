"""
Kal-Polymers: a miniature plastics recycling line on the plinth. A conveyor
carries flakes, caps and preforms under an inspection camera on a two-link
arm; at its end, nine small factory buildings stand on a dashboard platform
(the runtime lifts them on growing bars). Everything is invented: no real
plant, machine or brand.

  blender --background --factory-startup --python assets-src/blender/stage/build_kal.py -- \
      --out public/models/stage/kal.glb --renders <dir>

Modelled with Z up and the viewer at -Y (glTF +Z). Objects (glTF coordinates in the extras):
  frame        conveyor frame: side rails with bolts, legs and braces, the motor at the far end.
               extras: belt_start, belt_dir, belt_len, belt_top, belt_width
  belt         the belt: top and return runs round two end rollers
  cleats       ribs across the top run; the runtime slides them along the belt (spacing CLEAT)
  hopper       the feed hopper over the belt's start
  bin          the crate at the belt's end
  pillar       the arm's column; extras: shoulder, l1, l2
  arm1, arm2   arm links, modelled along +X from their joints
  cam          the camera head, hanging from its wrist joint (origin), lens downwards
  lens         the lens barrel with its focus ring and ring light, origin where it meets the body
  platform     the dashboard: a low cabinet, a 3 x 3 grid of plots, nine lamps.
               extras: plots (centres, glTF), plot (side), top
  factory      one small factory (sawtooth roof, chimney), origin at its base centre
  counter      a counter on a post; its window is filled at runtime
  item_cap, item_flake, item_bottle, item_preform, item_nut   things on the belt
               (the nut is the contaminant)
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402

# the conveyor, in plan (Blender x, y): from the back left toward the front right
S = Vector((-1.12, 0.52))
E = Vector((0.34, -0.3))
LB = (E - S).length
PHI = math.atan2(E.y - S.y, E.x - S.x)
TOP = 0.42           # belt surface height
W = 0.3              # belt width
CLEAT = 0.12         # cleat spacing
ROLL = 0.045         # end roller radius

SHOULDER = Vector((-0.95, 0.8, 0.98))
L1 = 0.62
L2 = 0.56
CAM_S = 1.35         # the camera head and lens are drawn at this scale

PLAT = Vector((0.78, 0.3, 0.0))
PLAT_SIZE = 0.8
PLAT_H = 0.14
PLOT = 0.2


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    out = {"out": None, "renders": None}
    i = 0
    while i < len(argv):
        if argv[i] == "--out":
            out["out"] = argv[i + 1]
            i += 2
        elif argv[i] == "--renders":
            out["renders"] = argv[i + 1]
            i += 2
        else:
            i += 1
    return out


def moved(bm, m):
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    return bm


def T(x, y, z):
    return Matrix.Translation((x, y, z))


ROT_Y = Matrix.Rotation(math.pi / 2, 4, "X")   # lathe axis +Z -> -Y
ROT_X = Matrix.Rotation(math.pi / 2, 4, "Y")   # +Z -> +X


def gltf(v):
    """Blender (x, y, z) -> glTF (x, z, -y)"""
    return [round(v[0], 5), round(v[2], 5), round(-v[1], 5)]


# --------------------------------------------------------------------------
# conveyor (local frame: belt along +X from 0 to LB, centred on y = 0)
# --------------------------------------------------------------------------
def frame():
    pieces = []
    rail_y = W / 2 + 0.022
    for s in (-1, 1):
        rail = lib.round_box(LB + 0.12, 0.03, 0.085, 0.008)
        pieces.append(moved(rail, T(LB / 2, s * rail_y, TOP - 0.025)))
        # a lip over the belt's edge
        lip = lib.round_box(LB + 0.08, 0.026, 0.012, 0.005)
        pieces.append(moved(lip, T(LB / 2, s * (rail_y - 0.018), TOP + 0.022)))
        # bolts along the outside
        n = int(LB / 0.1)
        for i in range(n + 1):
            b = lib.round_cylinder(0.008, 0.008, 0.002, seg=12)
            pieces.append(moved(b, T(0.02 + i * (LB - 0.04) / n, s * (rail_y + 0.017), TOP - 0.03) @ Matrix.Rotation(-s * math.pi / 2, 4, "X")))
        # roller axle caps
        for x in (0.0, LB):
            cap = lib.round_cylinder(0.026, 0.016, 0.004, seg=24)
            pieces.append(moved(cap, T(x, s * (rail_y + 0.02), TOP - 0.03) @ Matrix.Rotation(-s * math.pi / 2, 4, "X")))
    # legs: three A-frames with a brace and feet
    for x in (0.16, LB / 2, LB - 0.16):
        for s in (-1, 1):
            leg = lib.round_box(0.03, 0.03, TOP - 0.07, 0.006)
            pieces.append(moved(leg, T(x, s * (rail_y - 0.004), (TOP - 0.07) / 2)))
            foot = lib.round_box(0.07, 0.06, 0.014, 0.005)
            pieces.append(moved(foot, T(x, s * (rail_y - 0.004), 0.007)))
        brace = lib.round_box(0.022, 2 * rail_y, 0.022, 0.005)
        pieces.append(moved(brace, T(x, 0, 0.12)))
        brace2 = lib.round_box(0.02, 2 * rail_y, 0.02, 0.005)
        pieces.append(moved(brace2, T(x, 0, TOP - 0.11)))
    # the drive motor beside the far end
    motor = lib.round_cylinder(0.05, 0.11, 0.01, seg=32)
    pieces.append(moved(motor, T(LB + 0.02, -(rail_y + 0.085), TOP - 0.05) @ ROT_Y))
    for k in range(7):
        fin = lib.torus(0.051, 0.004, seg=32, rseg=6)
        pieces.append(moved(fin, T(LB + 0.02, -(rail_y + 0.05 + k * 0.013), TOP - 0.05) @ ROT_Y))
    gear = lib.round_box(0.12, 0.05, 0.1, 0.012)
    pieces.append(moved(gear, T(LB + 0.02, -(rail_y + 0.022), TOP - 0.05)))
    return lib.bm_merge(pieces)


def belt():
    pieces = []
    top = lib.round_box(LB, W, 0.014, 0.004)
    pieces.append(moved(top, T(LB / 2, 0, TOP - 0.007)))
    ret = lib.round_box(LB, W, 0.012, 0.004)
    pieces.append(moved(ret, T(LB / 2, 0, TOP - 2 * ROLL)))
    for x in (0.0, LB):
        r = lib.round_cylinder(ROLL, W, 0.006, seg=36)
        pieces.append(moved(r, T(x, 0, TOP - ROLL) @ Matrix.Rotation(math.pi / 2, 4, "X")))
    return lib.bm_merge(pieces)


def cleats():
    pieces = []
    n = int(LB / CLEAT) + 2
    for i in range(n):
        c = lib.round_box(0.012, W - 0.03, 0.01, 0.003, seg=2)
        pieces.append(moved(c, T(-CLEAT / 2 + i * CLEAT, 0, TOP + 0.005)))
    return lib.bm_merge(pieces)


def hopper():
    """A square funnel over the belt's start, on two legs."""
    prof = [(0.06, TOP + 0.1), (0.075, TOP + 0.1), (0.2, TOP + 0.36), (0.2, TOP + 0.4), (0.185, TOP + 0.4),
            (0.185, TOP + 0.365), (0.064, TOP + 0.115), (0.06, TOP + 0.115)]
    bm = lib.lathe(prof, segments=4)
    moved(bm, Matrix.Rotation(math.pi / 4, 4, "Z"))
    bm = moved(bm, T(0.14, 0, 0))
    pieces = [bm]
    for s in (-1, 1):
        leg = lib.round_box(0.025, 0.025, 0.32, 0.005)
        pieces.append(moved(leg, T(0.14 - 0.13, s * (W / 2 + 0.06), TOP + 0.16)))
        strut = lib.round_box(0.12, 0.018, 0.018, 0.004)
        pieces.append(moved(strut, T(0.08, s * (W / 2 + 0.06), TOP + 0.3)))
    return lib.bm_merge(pieces)


def crate():
    """An open slatted crate past the belt's end."""
    pieces = []
    w, d, h = 0.3, 0.36, 0.24
    cx = LB + 0.2
    for z in (0.03, 0.11, 0.19):
        for s in (-1, 1):
            pieces.append(moved(lib.round_box(w, 0.02, 0.06, 0.006), T(cx, s * d / 2, z + 0.03)))
            pieces.append(moved(lib.round_box(0.02, d, 0.06, 0.006), T(cx + s * w / 2, 0, z + 0.03)))
    for sx in (-1, 1):
        for sy in (-1, 1):
            pieces.append(moved(lib.round_box(0.03, 0.03, h, 0.006), T(cx + sx * w / 2, sy * d / 2, h / 2)))
    pieces.append(moved(lib.round_box(w, d, 0.016, 0.004), T(cx, 0, 0.008)))
    return lib.bm_merge(pieces)


# --------------------------------------------------------------------------
# the inspection arm
# --------------------------------------------------------------------------
def pillar():
    pieces = []
    h = SHOULDER.z
    base = lib.round_cylinder(0.11, 0.03, 0.01, seg=40)
    pieces.append(moved(base, T(0, 0, 0.015)))
    col = lib.round_cylinder(0.04, h - 0.08, 0.008, seg=32)
    pieces.append(moved(col, T(0, 0, (h - 0.08) / 2 + 0.03)))
    for z in (0.25, 0.6):
        collar = lib.round_cylinder(0.05, 0.03, 0.008, seg=32)
        pieces.append(moved(collar, T(0, 0, z)))
    # a cable conduit up the back
    pts = [Vector((0.03, 0.05, 0.03)), Vector((0.03, 0.055, 0.4)), Vector((0.03, 0.06, h - 0.15)), Vector((0.0, 0.07, h - 0.05))]
    cable, _ = lib.sweep(lib.catmull(pts, 24), [(0.009 * math.cos(t), 0.009 * math.sin(t)) for t in [2 * math.pi * i / 8 for i in range(8)]],
                         up_fn=lambda i, p: (1, 0, 0))
    pieces.append(cable)
    hub = lib.round_cylinder(0.06, 0.08, 0.012, seg=36)
    pieces.append(moved(hub, T(0, 0, h - 0.04)))
    # control box on the column
    box = lib.round_box(0.08, 0.05, 0.11, 0.01)
    pieces.append(moved(box, T(0, -0.055, 0.42)))
    return lib.bm_merge(pieces)


def link(length, w, h, hub):
    """An arm link along +X from its joint: a slotted bar with round joint hubs at both ends."""
    pieces = []
    bar = lib.round_box(length, w, h, min(w, h) * 0.45)
    pieces.append(moved(bar, T(length / 2, 0, 0)))
    for x in (0.0, length):
        j = lib.round_cylinder(hub, w + 0.02, 0.008, seg=32)
        pieces.append(moved(j, T(x, 0, 0) @ Matrix.Rotation(math.pi / 2, 4, "X")))
    # a cable along the top
    pts = [Vector((0.02, 0, h / 2 + 0.008)), Vector((length * 0.5, 0, h / 2 + 0.016)), Vector((length - 0.02, 0, h / 2 + 0.008))]
    cable, _ = lib.sweep(lib.catmull(pts, 16), [(0.006 * math.cos(t), 0.006 * math.sin(t)) for t in [2 * math.pi * i / 8 for i in range(8)]],
                         up_fn=lambda i, p: (0, 1, 0))
    pieces.append(cable)
    return lib.bm_merge(pieces)


def camera_head():
    """Hangs below its wrist joint (origin): joint block, body, heat fins; the lens is separate."""
    pieces = []
    joint = lib.round_cylinder(0.032, 0.07, 0.008, seg=28)
    pieces.append(moved(joint, Matrix.Rotation(math.pi / 2, 4, "X")))
    neck = lib.round_box(0.04, 0.05, 0.06, 0.01)
    pieces.append(moved(neck, T(0, 0, -0.045)))
    body = lib.round_box(0.13, 0.11, 0.1, 0.018)
    pieces.append(moved(body, T(0, 0, -0.12)))
    # heat fins across the back
    for k in range(5):
        fin = lib.round_box(0.006, 0.016, 0.07, 0.002, seg=1)
        pieces.append(moved(fin, T(-0.04 + k * 0.02, 0.062, -0.12)))
    status = lib.round_box(0.03, 0.008, 0.014, 0.003)
    pieces.append(moved(status, T(0.03, -0.058, -0.1)))
    return moved(lib.bm_merge(pieces), Matrix.Scale(CAM_S, 4))


def lens():
    """The lens barrel pointing down from the body (origin at the body's underside)."""
    prof = [(0.0, 0.0), (0.04, 0.0), (0.04, -0.03), (0.046, -0.034), (0.046, -0.07), (0.04, -0.074),
            (0.036, -0.074), (0.036, -0.1), (0.042, -0.104), (0.042, -0.116), (0.03, -0.12), (0.0, -0.12)]
    bm = lib.lathe(lib.densify(prof, 0.006), segments=48)
    # knurled focus ring
    for v in bm.verts:
        r = math.hypot(v.co.x, v.co.y)
        if r > 0.044 and -0.068 < v.co.z < -0.036:
            a = math.atan2(v.co.y, v.co.x)
            k = (0.5 + 0.5 * math.cos(a * 30)) ** 2
            v.co.x *= (r + 0.003 * k) / r
            v.co.y *= (r + 0.003 * k) / r
    ring = lib.torus(0.056, 0.008, seg=48, rseg=10, squash=0.8)
    return moved(lib.bm_merge([bm, moved(ring, T(0, 0, -0.108))]), Matrix.Scale(CAM_S, 4))


# --------------------------------------------------------------------------
# dashboard, buildings, counter
# --------------------------------------------------------------------------
def platform():
    pieces = []
    s = PLAT_SIZE
    cab = lib.round_box(s, s, PLAT_H, 0.02)
    pieces.append(moved(cab, T(0, 0, PLAT_H / 2)))
    # plots: shallow raised pads in a 3 x 3 grid
    for i in range(3):
        for j in range(3):
            pad = lib.round_box(PLOT, PLOT, 0.012, 0.004, seg=2)
            pieces.append(moved(pad, T((i - 1) * 0.24, (j - 1) * 0.24, PLAT_H + 0.006)))
    # nine lamps along the front edge, one per line
    for k in range(9):
        dome = lib.uv_sphere(0.016, 16, 8)
        bmesh.ops.delete(dome, geom=[v for v in dome.verts if v.co.y > 0.004], context="VERTS")
        pieces.append(moved(dome, T(-0.32 + k * 0.08, -s / 2, PLAT_H * 0.6)))
        bezel = lib.torus(0.018, 0.004, seg=24, rseg=6)
        pieces.append(moved(bezel, T(-0.32 + k * 0.08, -s / 2 - 0.002, PLAT_H * 0.6) @ ROT_Y))
    # feet
    for sx in (-1, 1):
        for sy in (-1, 1):
            f = lib.round_cylinder(0.03, 0.02, 0.005, seg=16)
            pieces.append(moved(f, T(sx * (s / 2 - 0.06), sy * (s / 2 - 0.06), -0.0)))
    return lib.bm_merge(pieces)


def factory():
    """A small factory: brick body, a sawtooth roof with glazing, a chimney with a band."""
    pieces = []
    w, d, h = 0.16, 0.16, 0.085
    body = lib.round_box(w, d, h, 0.006)
    pieces.append(moved(body, T(0, 0, h / 2)))
    teeth = 3
    tw = d / teeth
    for k in range(teeth):
        y0 = -d / 2 + k * tw
        bm = bmesh.new()
        # a wedge: vertical glazed face at the back (y0 + tw), sloping roof toward the front
        x0, x1 = -w / 2 + 0.004, w / 2 - 0.004
        z0, z1 = h, h + 0.045
        vs = [bm.verts.new(c) for c in [(x0, y0, z0), (x1, y0, z0), (x1, y0 + tw, z0), (x0, y0 + tw, z0),
                                        (x0, y0 + tw, z1), (x1, y0 + tw, z1)]]
        bm.faces.new((vs[0], vs[1], vs[2], vs[3]))
        bm.faces.new((vs[3], vs[2], vs[5], vs[4]))
        bm.faces.new((vs[0], vs[4], vs[5], vs[1]))
        bm.faces.new((vs[0], vs[3], vs[4]))
        bm.faces.new((vs[1], vs[5], vs[2]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        pieces.append(bm)
    chim = lib.round_cylinder(0.017, 0.16, 0.004, seg=20)
    pieces.append(moved(chim, T(w / 2 - 0.035, -d / 2 + 0.035, h + 0.08)))
    band = lib.torus(0.0185, 0.004, seg=20, rseg=6)
    pieces.append(moved(band, T(w / 2 - 0.035, -d / 2 + 0.035, h + 0.14)))
    door = lib.round_box(0.04, 0.008, 0.05, 0.003)
    pieces.append(moved(door, T(-0.03, -d / 2 - 0.002, 0.025)))
    return lib.bm_merge(pieces)


def counter():
    pieces = []
    post = lib.round_cylinder(0.018, 0.3, 0.004, seg=16)
    pieces.append(moved(post, T(0, 0, 0.15)))
    foot = lib.round_cylinder(0.06, 0.016, 0.005, seg=24)
    pieces.append(moved(foot, T(0, 0, 0.008)))
    box = lib.round_box(0.28, 0.08, 0.11, 0.014)
    pieces.append(moved(box, T(0, 0, 0.36)))
    # the window's bezel on the front
    bez = lib.round_box(0.24, 0.01, 0.07, 0.008)
    pieces.append(moved(bez, T(0, -0.043, 0.36)))
    knob = lib.round_cylinder(0.012, 0.02, 0.003, seg=16)
    pieces.append(moved(knob, T(0.15, 0, 0.36) @ ROT_X))
    return lib.bm_merge(pieces)


# --------------------------------------------------------------------------
# things on the belt (lying flat, origin at the centre of their footprint, z up)
# --------------------------------------------------------------------------
def item_cap():
    prof = [(0.0, 0.022), (0.027, 0.022), (0.03, 0.019), (0.03, 0.0), (0.026, 0.0), (0.026, 0.017), (0.0, 0.017)]
    bm = lib.lathe(lib.densify(prof, 0.004), segments=48)
    for v in bm.verts:
        r = math.hypot(v.co.x, v.co.y)
        if r > 0.029 and v.co.z < 0.018:
            a = math.atan2(v.co.y, v.co.x)
            k = (0.5 + 0.5 * math.cos(a * 36)) ** 2
            v.co.x *= (r + 0.0015 * k) / r
            v.co.y *= (r + 0.0015 * k) / r
    return bm


def item_flake():
    pts = [(0.034, 0.0), (0.02, 0.022), (-0.006, 0.026), (-0.03, 0.012), (-0.033, -0.012), (-0.01, -0.024), (0.022, -0.018)]
    bm = bmesh.new()
    top = [bm.verts.new((x, y, 0.006)) for x, y in pts]
    bot = [bm.verts.new((x, y, 0.0)) for x, y in pts]
    bm.faces.new(top)
    bm.faces.new(bot[::-1])
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((bot[i], bot[j], top[j], top[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=2, use_grid_fill=True)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    for v in bm.verts:
        v.co.z += 0.01 * (v.co.x / 0.034) ** 2
    return bm


def item_bottle():
    prof = [(0.0, -0.06), (0.024, -0.06), (0.028, -0.055), (0.028, 0.02), (0.022, 0.04), (0.011, 0.05), (0.011, 0.062),
            (0.013, 0.063), (0.013, 0.068), (0.0, 0.068)]
    bm = lib.lathe(lib.densify(prof, 0.006), segments=32)
    # crushed: flattened, with a dent
    for v in bm.verts:
        v.co.y *= 0.5
        v.co.x *= 1.0 + 0.12 * math.sin(v.co.z * 40)
    moved(bm, Matrix.Rotation(math.pi / 2, 4, "Y"))
    return moved(bm, T(0, 0, 0.014))


def item_preform():
    """A PET preform: a test-tube shape with a threaded neck and a ring."""
    prof = [(0.0, -0.045), (0.008, -0.044), (0.013, -0.038), (0.014, 0.028), (0.016, 0.03), (0.019, 0.031), (0.019, 0.034),
            (0.015, 0.035), (0.015, 0.05), (0.0, 0.05)]
    bm = lib.lathe(lib.densify(prof, 0.005), segments=28)
    for v in bm.verts:
        r = math.hypot(v.co.x, v.co.y)
        if 0.037 < v.co.z < 0.049 and r > 0.014:
            k = 0.5 + 0.5 * math.sin(v.co.z * 900)
            v.co.x *= (r + 0.0015 * k) / r
            v.co.y *= (r + 0.0015 * k) / r
    moved(bm, Matrix.Rotation(math.pi / 2, 4, "Y"))
    return moved(bm, T(0, 0, 0.019))


def item_nut():
    """The contaminant: a steel hex nut."""
    ri, ro, h = 0.012, 0.028, 0.018
    prof = [(ri, 0.0), (ro - 0.003, 0.0), (ro, 0.003), (ro, h - 0.003), (ro - 0.003, h), (ri, h)]
    return lib.lathe(prof, segments=6)


# --------------------------------------------------------------------------
def paint_tones(by):
    rail_y = W / 2 + 0.022

    def frame_tone(co, n):
        # hazard stripes on the rails' outer faces
        if abs(co.y) > rail_y + 0.01 and n.y * math.copysign(1, co.y) > 0.6 and TOP - 0.06 < co.z < TOP + 0.01:
            return 0.4 if ((co.x + co.z) * 14) % 1.0 < 0.5 else 1.0
        if co.z < 0.016:
            return 0.6
        return 1.0
    lib.paint_tone(by["frame"], frame_tone)
    lib.paint_tone(by["belt"], lambda co, n: 0.42)

    def plat_tone(co, n):
        if co.z > PLAT_H + 0.004:
            # pads: a fine border
            for i in range(3):
                for j in range(3):
                    cx, cy = (i - 1) * 0.24, (j - 1) * 0.24
                    if abs(co.x - cx) < PLOT / 2 + 0.001 and abs(co.y - cy) < PLOT / 2 + 0.001:
                        edge = min(PLOT / 2 - abs(co.x - cx), PLOT / 2 - abs(co.y - cy))
                        return 0.55 if edge < 0.012 else 0.9
        if co.y < -PLAT_SIZE / 2 + 0.01 and abs(co.z - PLAT_H * 0.6) < 0.02:
            return 0.5
        if co.y < -PLAT_SIZE / 2 + 0.002 and co.z < PLAT_H * 0.3:
            return 0.75
        return 1.0
    lib.paint_tone(by["platform"], plat_tone)

    def factory_tone(co, n):
        # glazing on the roof's vertical faces, a row of windows on the walls
        if co.z > 0.088 and abs(n.y) > 0.8 and abs(n.z) < 0.3:
            return 0.35
        if 0.035 < co.z < 0.06 and (abs(n.x) > 0.8 or abs(n.y) > 0.8):
            u = co.y if abs(n.x) > 0.8 else co.x
            if abs(((u + 0.2) % 0.034) - 0.017) < 0.009:
                return 0.3
        return 1.0
    lib.paint_tone(by["factory"], factory_tone)
    lib.paint_tone(by["lens"], lambda co, n: 0.15 if co.z < -0.112 and math.hypot(co.x, co.y) < 0.03 else 1.0)
    lib.paint_tone(by["counter"], lambda co, n: 0.2 if co.y < -0.046 and abs(co.x) < 0.11 and abs(co.z - 0.36) < 0.03 else 1.0)
    lib.paint_tone(by["item_nut"], lambda co, n: 0.55)


def main():
    args = parse_args()
    lib.reset_scene()
    objs = []
    conv = Matrix.Translation((S.x, S.y, 0)) @ Matrix.Rotation(PHI, 4, "Z")

    def add(name, bm, mat="Ceramic", loc=(0, 0, 0), rot_z=0.0):
        o = lib.to_object(name, bm, mat)
        o.location = loc
        o.rotation_euler = (0, 0, rot_z)
        objs.append(o)
        return o

    fr = add("frame", frame(), loc=(S.x, S.y, 0), rot_z=PHI)
    add("belt", belt(), loc=(S.x, S.y, 0), rot_z=PHI)
    add("cleats", cleats(), loc=(S.x, S.y, 0), rot_z=PHI)
    add("hopper", hopper(), loc=(S.x, S.y, 0), rot_z=PHI)
    add("bin", crate(), loc=(S.x, S.y, 0), rot_z=PHI)
    d = Vector((math.cos(PHI), math.sin(PHI), 0))
    fr["belt_start"] = gltf((S.x, S.y, TOP))
    fr["belt_dir"] = gltf(d)
    fr["belt_len"] = round(LB, 5)
    fr["belt_top"] = TOP
    fr["belt_width"] = W
    fr["cleat"] = CLEAT
    bin_c = conv @ Vector((LB + 0.2, 0, 0.0))
    fr["bin"] = gltf(bin_c)

    pl = add("pillar", pillar(), loc=(SHOULDER.x, SHOULDER.y, 0))
    pl["shoulder"] = gltf(SHOULDER)
    pl["l1"] = L1
    pl["l2"] = L2
    add("arm1", link(L1, 0.05, 0.045, 0.034), loc=tuple(SHOULDER))
    add("arm2", link(L2, 0.04, 0.036, 0.028), loc=tuple(SHOULDER + Vector((L1, 0, 0))))
    wrist = SHOULDER + Vector((L1 + L2, 0, 0))
    add("cam", camera_head(), loc=tuple(wrist))
    add("lens", lens(), loc=tuple(wrist + Vector((0, 0, -0.17 * CAM_S))))

    p = add("platform", platform(), loc=tuple(PLAT))
    p["plots"] = [gltf((PLAT.x + (i - 1) * 0.24, PLAT.y + (j - 1) * 0.24, PLAT_H + 0.012)) for j in (1, 0, -1) for i in range(3)]
    p["plot"] = PLOT
    p["top"] = PLAT_H + 0.012
    p["lamps"] = [gltf((PLAT.x - 0.32 + k * 0.08, PLAT.y - PLAT_SIZE / 2, PLAT_H * 0.6)) for k in range(9)]
    add("factory", factory())
    c = add("counter", counter(), loc=(0.42, -0.52, 0.0))
    c["window"] = gltf((0.0, -0.049, 0.36))
    add("item_cap", item_cap())
    add("item_flake", item_flake())
    add("item_bottle", item_bottle())
    add("item_preform", item_preform())
    add("item_nut", item_nut(), mat="Steel")

    by = {o.name: o for o in objs}
    for o in objs:
        lib.smooth_by_angle(o, 38)
    lib.bake_ao([by["frame"], by["belt"]], [by["frame"], by["belt"], by["hopper"]], rays=14, dist=0.08)
    for n in ("hopper", "bin", "pillar", "arm1", "arm2", "cam", "lens", "platform", "factory", "counter"):
        lib.bake_ao([by[n]], [by[n]], rays=12, dist=0.05)
    paint_tones(by)
    for o in objs:
        print("PART", o.name, len(o.data.vertices), "verts", len(o.data.polygons), "faces")
    if args["out"]:
        lib.export_objects(args["out"], objs)
    if args["renders"]:
        cam = lib.preview_setup((1000, 700), (0.11, 0.11, 0.115))
        lib.render_turnaround(cam, args["renders"], "kal_all", Vector((-0.1, 0.1, 0.4)), 3.0, yaws=(0, -30), elev=14, dist=9)


main()
