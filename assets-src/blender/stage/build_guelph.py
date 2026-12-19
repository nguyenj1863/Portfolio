"""
University of Guelph: the IT-support claw machine. A cabinet with a glass
play area full of everyday technical problems, a gantry with an emerald
claw, a chute to the prize door, controls and a counter. Original design.

  blender --background --factory-startup --python assets-src/blender/stage/build_guelph.py -- \
      --out public/models/stage/guelph.glb --renders <dir>

Modelled with Z up, the viewer at -Y (glTF +Z). Objects:
  cabinet     the base with the control ledge, prize door and counter window.
              extras: bed (play-area floor height), door (prize door centre), window (counter), chute (x, y of the chute)
  frame       corner posts, the header with its marquee, the rails under the roof
  glass       the play area's four panes
  chute       the chute's walls above the bed
  bridge      the gantry bar across the rails (moves along x); origin at its centre
  carriage    rides the bridge (moves along y); origin under it, where the cable leaves
  hub         the claw's hub; origin at its top (the cable's end)
  prong       one finger of the claw, hinged at its origin, hanging down (-Z); used three times
  stick       the joystick, pivot at its base
  button, button2   the big round buttons, origin at their base
  frame extras: bulbs (the marquee's 32 bulbs), marquee (centre of its face), marquee_size
  p_lock, p_wifi, p_star, p_code, p_mouse, p_cable, p_error, p_key   the problems, origin at their centres
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402

W = 0.9
D = 0.68
BASE = 0.56
BED = 0.6
ROOF = 1.4
HEAD = 0.28
CX, CY = 0.0, -0.02   # machine centre on the plinth
CHUTE = (-0.31, -0.2)  # chute centre (local x, y)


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


RX = Matrix.Rotation(math.pi / 2, 4, "X")   # +Z -> -Y (front)
RY = Matrix.Rotation(math.pi / 2, 4, "Y")   # +Z -> +X


def gltf(v):
    return [round(v[0], 5), round(v[2], 5), round(-v[1], 5)]


def cabinet():
    pieces = []
    body = lib.round_box(W, D, BASE, 0.03)
    pieces.append(moved(body, T(0, 0, BASE / 2)))
    # bed of the play area
    bed = lib.round_box(W - 0.06, D - 0.06, BED - BASE + 0.01, 0.01)
    pieces.append(moved(bed, T(0, 0, (BED + BASE) / 2)))
    # the control ledge: a sloped shelf across the front
    ledge = lib.round_box(W - 0.04, 0.16, 0.06, 0.02)
    moved(ledge, Matrix.Rotation(0.32, 4, "X"))
    pieces.append(moved(ledge, T(0, -D / 2 - 0.06, BASE - 0.06)))
    # joystick base and button collars on the ledge
    jb = lib.round_cylinder(0.04, 0.02, 0.006, seg=28)
    pieces.append(moved(jb, T(-0.2, -D / 2 - 0.07, BASE - 0.025) @ Matrix.Rotation(0.32, 4, "X")))
    for x in (0.08, 0.22):
        col = lib.round_cylinder(0.036, 0.016, 0.005, seg=28)
        pieces.append(moved(col, T(x, -D / 2 - 0.07, BASE - 0.025) @ Matrix.Rotation(0.32, 4, "X")))
    # prize door: a recessed frame with a hinged flap
    door = lib.round_box(0.22, 0.03, 0.18, 0.012)
    pieces.append(moved(door, T(CHUTE[0], -D / 2 - 0.006, 0.2)))
    flap = lib.round_box(0.17, 0.012, 0.13, 0.008)
    pieces.append(moved(flap, T(CHUTE[0], -D / 2 - 0.02, 0.2)))
    # counter window and coin plate
    win = lib.round_box(0.3, 0.02, 0.1, 0.012)
    pieces.append(moved(win, T(0.19, -D / 2 - 0.004, 0.34)))
    coin = lib.round_box(0.08, 0.016, 0.12, 0.01)
    pieces.append(moved(coin, T(0.2, -D / 2 - 0.004, 0.16)))
    slot = lib.round_box(0.008, 0.01, 0.05, 0.003)
    pieces.append(moved(slot, T(0.2, -D / 2 - 0.013, 0.18)))
    # feet and a kick plate
    for sx in (-1, 1):
        for sy in (-1, 1):
            f = lib.round_cylinder(0.035, 0.03, 0.006, seg=20)
            pieces.append(moved(f, T(sx * (W / 2 - 0.06), sy * (D / 2 - 0.06), 0.0)))
    kick = lib.round_box(W - 0.02, 0.02, 0.05, 0.008)
    pieces.append(moved(kick, T(0, -D / 2 - 0.004, 0.04)))
    return lib.bm_merge(pieces)


def frame():
    pieces = []
    h = ROOF - BED
    for sx in (-1, 1):
        for sy in (-1, 1):
            post = lib.round_box(0.045, 0.045, h, 0.01)
            pieces.append(moved(post, T(sx * (W / 2 - 0.0225), sy * (D / 2 - 0.0225), BED + h / 2)))
    head = lib.round_box(W, D, HEAD, 0.04)
    pieces.append(moved(head, T(0, 0, ROOF + HEAD / 2)))
    marquee = lib.round_box(W - 0.1, 0.03, HEAD - 0.08, 0.02)
    pieces.append(moved(marquee, T(0, -D / 2 - 0.01, ROOF + HEAD / 2)))
    # bulbs round the marquee
    n = 16
    for i in range(n):
        x = -W / 2 + 0.07 + i * (W - 0.14) / (n - 1)
        for z in (ROOF + 0.026, ROOF + HEAD - 0.026):
            b = lib.uv_sphere(0.009, 10, 6)
            pieces.append(moved(b, T(x, -D / 2 - 0.006, z)))
    # rails under the roof
    for sy in (-1, 1):
        rail = lib.round_box(W - 0.08, 0.03, 0.03, 0.008)
        pieces.append(moved(rail, T(0, sy * (D / 2 - 0.07), ROOF - 0.03)))
    return lib.bm_merge(pieces)


def glass():
    pieces = []
    h = ROOF - BED - 0.01
    zc = BED + h / 2
    for sy in (-1, 1):
        g = lib.round_box(W - 0.06, 0.006, h, 0.002, seg=1)
        pieces.append(moved(g, T(0, sy * (D / 2 - 0.02), zc)))
    for sx in (-1, 1):
        g = lib.round_box(0.006, D - 0.06, h, 0.002, seg=1)
        pieces.append(moved(g, T(sx * (W / 2 - 0.02), 0, zc)))
    bm = lib.bm_merge(pieces)
    bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if e.calc_length() > 0.08], cuts=6, use_grid_fill=True)
    return bm


def chute():
    pieces = []
    s = 0.2
    hgt = 0.16
    for k, (dx, dy, sx, sy) in enumerate([(0, -s / 2, s, 0.012), (0, s / 2, s, 0.012), (-s / 2, 0, 0.012, s), (s / 2, 0, 0.012, s)]):
        wall = lib.round_box(sx, sy, hgt, 0.004, seg=2)
        pieces.append(moved(wall, T(CHUTE[0] + dx, CHUTE[1] + dy, BED + hgt / 2)))
    lip = lib.torus(0.14, 0.008, seg=4, rseg=8)
    moved(lip, Matrix.Rotation(math.pi / 4, 4, "Z"))
    pieces.append(moved(lip, T(CHUTE[0], CHUTE[1], BED + hgt)))
    return lib.bm_merge(pieces)


def bridge():
    pieces = []
    bar = lib.round_box(0.05, D - 0.1, 0.035, 0.01)
    pieces.append(bar)
    for sy in (-1, 1):
        wheel = lib.round_box(0.07, 0.04, 0.05, 0.012)
        pieces.append(moved(wheel, T(0, sy * (D / 2 - 0.07), 0.01)))
    return lib.bm_merge(pieces)


def carriage():
    box = lib.round_box(0.1, 0.09, 0.05, 0.014)
    moved(box, T(0, 0, 0.035))
    spool = lib.round_cylinder(0.022, 0.06, 0.004, seg=20)
    return lib.bm_merge([box, moved(spool, T(0, 0, 0.006) @ RY)])


def hub():
    prof = [(0.0, 0.0), (0.014, 0.0), (0.016, -0.012), (0.04, -0.03), (0.042, -0.06), (0.03, -0.075), (0.0, -0.075)]
    return lib.lathe(lib.densify(prof, 0.006), segments=36)


def prong():
    """A finger hinged at the origin, hanging down and curling inward (toward +X) at its tip."""
    pts = [Vector((0, 0, 0)), Vector((-0.014, 0, -0.065)), Vector((-0.006, 0, -0.13)), Vector((0.034, 0, -0.18))]
    path = lib.catmull(pts, 18)
    prof = lib.rrect_profile(0.03, 0.016, 0.005)
    bm, _ = lib.sweep(path, prof, up_fn=lambda i, p: (0, 1, 0))
    knuckle = lib.round_cylinder(0.013, 0.034, 0.003, seg=16)
    return lib.bm_merge([bm, moved(knuckle, RX)])


def stick():
    shaft = lib.round_cylinder(0.008, 0.1, 0.002, seg=12)
    ball = lib.uv_sphere(0.024, 20, 10)
    return lib.bm_merge([moved(shaft, T(0, 0, 0.05)), moved(ball, T(0, 0, 0.11))])


def button():
    b = lib.round_cylinder(0.03, 0.025, 0.01, seg=28)
    return moved(b, T(0, 0, 0.0125))


# --------------------------------------------------------------------------
# the problems
# --------------------------------------------------------------------------
def p_lock():
    body = lib.round_box(0.09, 0.04, 0.075, 0.014)
    sh = lib.torus(0.03, 0.008, seg=32, rseg=10)
    bmesh.ops.delete(sh, geom=[v for v in sh.verts if v.co.y < -0.002], context="VERTS")
    moved(sh, RX)
    legs = [moved(lib.round_cylinder(0.008, 0.03, 0.002, seg=12), T(sx * 0.03, 0, 0.045)) for sx in (-1, 1)]
    return lib.bm_merge([body, moved(sh, T(0, 0, 0.058))] + legs)


def p_wifi():
    pieces = []
    prof = [(0.008 * math.cos(t), 0.008 * math.sin(t)) for t in [2 * math.pi * i / 10 for i in range(10)]]
    for r in (0.028, 0.055, 0.082):
        pts = [Vector((math.cos(a) * r, 0, math.sin(a) * r - 0.03)) for a in [math.radians(45 + 90 * i / 20) for i in range(21)]]
        bm, _ = lib.sweep(pts, prof, up_fn=lambda i, p: (0, 1, 0))
        pieces.append(bm)
    dot = lib.uv_sphere(0.013, 16, 8)
    pieces.append(moved(dot, T(0, 0, -0.03)))
    return lib.bm_merge(pieces)


def p_star():
    pieces = []
    for k in range(3):
        arm = lib.round_box(0.13, 0.034, 0.03, 0.012)
        pieces.append(moved(arm, Matrix.Rotation(math.pi / 2 + k * math.pi / 3, 4, "Y")))
    return lib.bm_merge(pieces)


def p_code():
    body = lib.round_box(0.13, 0.03, 0.06, 0.012)
    pieces = [body]
    for i in range(6):
        d = lib.round_box(0.014, 0.008, 0.022, 0.003, seg=1)
        pieces.append(moved(d, T(-0.044 + i * 0.0176, -0.016, 0.0)))
    ring = lib.torus(0.012, 0.004, seg=16, rseg=6)
    pieces.append(moved(ring, T(-0.075, 0, 0.0) @ RX))
    return lib.bm_merge(pieces)


def p_mouse():
    bm = lib.uv_sphere(1.0, 28, 14)
    for v in bm.verts:
        v.co.x *= 0.044
        v.co.y *= 0.066
        v.co.z *= 0.036
        if v.co.z < 0:
            v.co.z *= 0.25
    wheel = lib.round_cylinder(0.008, 0.008, 0.002, seg=12)
    cable_pts = [Vector((0, 0.064, 0.0)), Vector((0, 0.1, 0.01)), Vector((0.03, 0.13, 0.0)), Vector((0.07, 0.13, -0.005))]
    cable, _ = lib.sweep(lib.catmull(cable_pts, 16), [(0.004 * math.cos(t), 0.004 * math.sin(t)) for t in [2 * math.pi * i / 6 for i in range(6)]],
                         up_fn=lambda i, p: (0, 0, 1))
    return lib.bm_merge([bm, moved(wheel, T(0, -0.03, 0.033) @ RY), cable])


def p_cable():
    plug = lib.round_box(0.032, 0.05, 0.022, 0.005)
    clip = lib.round_box(0.016, 0.03, 0.006, 0.002)
    pts = [Vector((0, 0.025, 0)), Vector((0, 0.07, 0.01)), Vector((0.05, 0.1, 0.02)), Vector((0.09, 0.06, 0.0)), Vector((0.06, 0.01, -0.01)),
           Vector((0.0, 0.04, 0.02)), Vector((-0.04, 0.1, 0.0))]
    cable, _ = lib.sweep(lib.catmull(pts, 40), [(0.006 * math.cos(t), 0.006 * math.sin(t)) for t in [2 * math.pi * i / 8 for i in range(8)]],
                         up_fn=lambda i, p: (0, 0, 1))
    return lib.bm_merge([plug, moved(clip, T(0, -0.005, 0.014)), cable])


def p_error():
    win = lib.round_box(0.13, 0.024, 0.1, 0.01)
    bar = lib.round_box(0.13, 0.026, 0.022, 0.008)
    xa = lib.round_box(0.05, 0.01, 0.012, 0.004)
    xb = lib.round_box(0.05, 0.01, 0.012, 0.004)
    moved(xa, Matrix.Rotation(math.pi / 4, 4, "Y"))
    moved(xb, Matrix.Rotation(-math.pi / 4, 4, "Y"))
    return lib.bm_merge([win, moved(bar, T(0, 0, 0.04)), moved(xa, T(0, -0.014, -0.01)), moved(xb, T(0, -0.014, -0.01))])


def p_key():
    bm = lib.round_box(0.07, 0.07, 0.045, 0.012)
    for v in bm.verts:
        if v.co.z > 0:
            v.co.x *= 0.82
            v.co.y *= 0.82
    return bm


def paint_tones(by):
    def cab_tone(co, n):
        if co.y < -D / 2 - 0.012 and abs(co.x - 0.19) < 0.14 and abs(co.z - 0.34) < 0.04:
            return 0.15   # counter window
        if co.y < -D / 2 - 0.02 and abs(co.x - CHUTE[0]) < 0.08 and abs(co.z - 0.2) < 0.06:
            return 0.55   # the door's flap
        if co.z > BED - 0.005 and n.z > 0.8:
            return 0.85
        return 1.0
    lib.paint_tone(by["cabinet"], cab_tone)

    def frame_tone(co, n):
        if co.y < -D / 2 - 0.02 and ROOF + 0.05 < co.z < ROOF + HEAD - 0.05:
            return 0.9
        return 1.0
    lib.paint_tone(by["frame"], frame_tone)
    lib.paint_tone(by["p_lock"], lambda co, n: 0.2 if abs(co.x) < 0.007 and abs(co.z + 0.008) < 0.016 and co.y < -0.018 else (0.7 if co.z > 0.04 else 1.0))
    lib.paint_tone(by["p_code"], lambda co, n: 0.3 if co.y < -0.017 and abs(co.z) < 0.012 and -0.05 < co.x < 0.05 else 1.0)
    lib.paint_tone(by["p_error"], lambda co, n: 0.45 if co.z > 0.03 else 1.0)
    lib.paint_tone(by["p_mouse"], lambda co, n: 0.55 if abs(co.x) < 0.003 and co.y < -0.012 and co.z > 0 else 1.0)


def main():
    args = parse_args()
    lib.reset_scene()
    objs = []

    def add(name, bm, loc=(0, 0, 0), mat="Ceramic"):
        o = lib.to_object(name, bm, mat)
        o.location = loc
        objs.append(o)
        return o

    cab = add("cabinet", cabinet(), loc=(CX, CY, 0))
    cab["bed"] = BED
    cab["door"] = gltf((CHUTE[0], -D / 2 - 0.02, 0.2))
    cab["window"] = gltf((0.19, -D / 2 - 0.016, 0.34))
    cab["chute"] = gltf((CHUTE[0], CHUTE[1], BED + 0.16))
    cab["roof"] = ROOF
    cab["span"] = [round(W / 2 - 0.1, 4), round(D / 2 - 0.1, 4)]
    fr = add("frame", frame(), loc=(CX, CY, 0))
    n = 16
    fr["bulbs"] = [gltf((CX - W / 2 + 0.07 + i * (W - 0.14) / (n - 1), CY - D / 2 - 0.012, z)) for z in (ROOF + 0.026, ROOF + HEAD - 0.026) for i in range(n)]
    fr["marquee"] = gltf((CX, CY - D / 2 - 0.026, ROOF + HEAD / 2))
    fr["marquee_size"] = [round(W - 0.14, 4), round(HEAD - 0.1, 4)]
    add("glass", glass(), loc=(CX, CY, 0), mat="GlassMat")
    add("chute", chute(), loc=(CX, CY, 0))
    add("bridge", bridge(), loc=(CX, CY, ROOF - 0.07))
    add("carriage", carriage(), loc=(CX, CY, ROOF - 0.12))
    add("hub", hub(), loc=(CX, CY, ROOF - 0.3))
    add("prong", prong(), loc=(CX, CY, ROOF - 0.36))
    st = add("stick", stick(), loc=(CX - 0.2, CY - D / 2 - 0.07, BASE - 0.02))
    st.rotation_euler = (0.32, 0, 0)
    bt = add("button", button(), loc=(CX + 0.08, CY - D / 2 - 0.07, BASE - 0.02))
    bt.rotation_euler = (0.32, 0, 0)
    b2 = add("button2", button(), loc=(CX + 0.22, CY - D / 2 - 0.07, BASE - 0.02))
    b2.rotation_euler = (0.32, 0, 0)
    for name, fn in (("p_lock", p_lock), ("p_wifi", p_wifi), ("p_star", p_star), ("p_code", p_code), ("p_mouse", p_mouse),
                     ("p_cable", p_cable), ("p_error", p_error), ("p_key", p_key)):
        add(name, fn())
    by = {o.name: o for o in objs}
    for o in objs:
        lib.smooth_by_angle(o, 38)
    lib.bake_ao([by["cabinet"], by["frame"]], [by["cabinet"], by["frame"], by["chute"]], rays=14, dist=0.08)
    for n in ("chute", "bridge", "carriage", "hub", "p_lock", "p_wifi", "p_star", "p_code", "p_mouse", "p_cable", "p_error", "p_key"):
        lib.bake_ao([by[n]], [by[n]], rays=10, dist=0.03)
    paint_tones(by)
    for o in objs:
        print("PART", o.name, len(o.data.vertices), "verts", len(o.data.polygons), "faces")
    if args["out"]:
        lib.export_objects(args["out"], objs)
    if args["renders"]:
        cam = lib.preview_setup((800, 900), (0.11, 0.11, 0.115))
        lib.render_turnaround(cam, args["renders"], "guelph_all", Vector((0, 0, 0.85)), 2.0, yaws=(0, -30), elev=10, dist=8)
        small = ["hub", "prong", "stick", "p_lock", "p_wifi", "p_star", "p_code", "p_mouse", "p_cable", "p_error", "p_key"]
        lib.render_object_sheet([by[n] for n in small], args["renders"], "part", res=(420, 420), elev=18, yaws=(0, 35))


main()
