"""
Roblox: a musical obstacle course being built while it is played. An
oversized speaker to start from, a jump-pad speaker, a run of piano keys, a
floating checkpoint, a drum to bounce off, an amp with a drumstick spinning on
top, a gap where a platform is still missing, a guitar neck strung across to
the finish, and a stage with a microphone under a lighting boom. Original geometry; no
branding, no third-party assets. The player and the editor cursor are built
at runtime (src/lib/stage/scenes/roblox.ts).

  blender --background --factory-startup --python assets-src/blender/stage/build_roblox.py -- \
      --out public/models/stage/roblox.glb --renders <dir>

Modelled with Z up, the viewer at -Y (glTF +Z). Every surface the player
lands on has its origin where it is landed on:
  speaker_L   the start: origin at the cabinet's top centre (the spawn pad sits on it, PAD_H thick)
  pad         the jump pad's cabinet (origin on the floor); pad_cone: the woofer, origin at its rim's top
  key_0..4    white keys, origin at the back edge of the top (their hinge); the player lands LAND in front of it
  keys_black  the black keys between them
  checkpoint  a floating disc, origin at its top centre (it turns); extras: pole (top of the flag pole, local)
  drum        shell, hoops, lugs and legs, origin on the floor; drum_head: origin at its top centre
  amp         origin at its top centre; spin_bar: the drumstick spinning over it, origin at its pivot
  built       the platform the cursor places, origin at its top centre (exported where it finally belongs)
  guitar      neck, frets and headstock on two stands; origin at the near end of the fretboard's top;
              extras: length (the fretboard, along +x), width
  stage       origin at its top centre
  mic         origin at its base (on the stage)
  rig         a lighting stand with a boom over the stage, origin on the floor; light_L, light_R: cans
              hanging from the boom, origin at their pivot, the lens LENS below it (-Z);
              beam_L, beam_R: their beams, cones along -Z from the apex (the origin)
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402

# the course, in the stage's terms (x right, h up, z toward the viewer); B() converts to Blender
START = (-1.1, 0.52, -0.28)
PAD_AT = (-0.85, -0.06)
KEY_X0, KEY_DX = -0.64, 0.112
KEY_Y0, KEY_DY = 0.38, 0.05
KEY_BACK = -0.4
KEY_W, KEY_T, KEY_L = 0.102, 0.04, 0.3
LAND = 0.22
CHECK = (-0.04, 0.66, -0.16)
DRUM_AT = (0.14, -0.12)
DRUM_TOP = 0.36
AMP = (0.42, 0.44, -0.16)
BUILT = (0.68, 0.44, -0.14)
GUITAR = (0.8, 0.42, -0.14)
GUITAR_L = 0.3
STAGE = (1.1, 0.12, 0.2)
STAGE_R = 0.18
MIC_AT = (1.17, 0.22)
RIG_AT = (1.3, -0.12)
RIG_H = 0.8
RIG_ARM = 0.46
CANS = (1.19, 0.95)
LENS = 0.075
PAD_H = 0.012
POLE = (0.058, 0.058)
# where the stage lights point: the singer's spot on the stage
SPOT = (1.04, STAGE[1], 0.22)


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
RXN = R(-math.pi / 2, "X")  # +Z -> +Y


def gltf(v):
    return [round(v[0], 5), round(v[2], 5), round(-v[1], 5)]


def woofer(r, depth=0.03):
    """a speaker cone facing +Z: surround, cone, dust cap; the surround's top at z 0"""
    sur = lib.torus(r - 0.012, 0.012, seg=48, rseg=10)
    cone = lib.lathe([(r - 0.02, -0.002), (r * 0.55, -depth * 0.7), (r * 0.3, -depth)], segments=48, close=True)
    cap = lib.uv_sphere(r * 0.3, 24, 12)
    bmesh.ops.delete(cap, geom=[v for v in cap.verts if v.co.z < -0.001], context="VERTS")
    for v in cap.verts:
        v.co.z *= 0.6
    moved(cap, T(0, 0, -depth))
    moved(sur, T(0, 0, -0.012))
    return lib.bm_merge([sur, cone, cap])


def speaker(w, h, d):
    """an upright cabinet, floor at z 0, the drivers on its front (-Y)"""
    cab = lib.round_box(w, d, h, 0.02)
    moved(cab, T(0, 0, h / 2))
    pieces = [cab]
    wr = w * 0.38
    wf = woofer(wr)
    moved(wf, T(0, -d / 2 - 0.004, h * 0.36) @ RX)
    pieces.append(wf)
    ring = lib.torus(wr + 0.008, 0.006, seg=48, rseg=8)
    pieces.append(moved(ring, T(0, -d / 2 - 0.002, h * 0.36) @ RX))
    tw = woofer(w * 0.13, 0.012)
    pieces.append(moved(tw, T(0, -d / 2 - 0.004, h * 0.78) @ RX))
    port = lib.round_box(w * 0.5, 0.01, 0.022, 0.008)
    pieces.append(moved(port, T(0, -d / 2 - 0.001, h * 0.08)))
    return lib.bm_merge(pieces)


def spawn_pad():
    disc = lib.round_cylinder(0.1, PAD_H, 0.004, seg=48)
    ring = lib.torus(0.082, 0.006, seg=48, rseg=8)
    return lib.bm_merge([moved(disc, T(0, 0, PAD_H / 2)), moved(ring, T(0, 0, PAD_H))])


def pad_cabinet():
    cab = lib.round_cylinder(0.11, 0.08, 0.016, seg=48)
    return moved(cab, T(0, 0, 0.04))


def key_white():
    k = lib.round_box(KEY_W, KEY_L, KEY_T, 0.008)
    return moved(k, T(0, -KEY_L / 2, -KEY_T / 2))


def key_tops():
    return [KEY_Y0 + i * KEY_DY for i in range(5)]


def keys_black():
    pieces = []
    tops = key_tops()
    for a in (0, 1, 3):
        x = KEY_X0 + (a + 0.5) * KEY_DX
        top = max(tops[a], tops[a + 1]) + 0.036
        k = lib.round_box(0.066, 0.17, 0.05, 0.007)
        pieces.append(moved(k, T(*B(x, top - 0.025, KEY_BACK + 0.085))))
    return lib.bm_merge(pieces)


def checkpoint():
    disc = lib.round_cylinder(0.085, 0.028, 0.008, seg=48)
    moved(disc, T(0, 0, -0.014))
    rim = lib.torus(0.086, 0.006, seg=48, rseg=8)
    moved(rim, T(0, 0, -0.004))
    pole = lib.cylinder(0.0065, 0.0065, 0.17, seg=12)
    moved(pole, T(POLE[0], POLE[1], 0.085))
    knob = lib.uv_sphere(0.011, 14, 8)
    moved(knob, T(POLE[0], POLE[1], 0.172))
    under = lib.cylinder(0.004, 0.03, 0.05, seg=24)
    moved(under, T(0, 0, -0.04))
    return lib.bm_merge([disc, rim, pole, knob, under])


def drum():
    h0, h1 = 0.22, DRUM_TOP - 0.006
    shell = lib.cylinder(0.12, 0.12, h1 - h0, seg=56)
    moved(shell, T(0, 0, (h0 + h1) / 2))
    pieces = [shell]
    for z in (h0, h1):
        pieces.append(moved(lib.torus(0.123, 0.008, seg=56, rseg=8), T(0, 0, z)))
    for i in range(6):
        a = 2 * math.pi * (i + 0.5) / 6
        lug = lib.round_box(0.018, 0.016, 0.05, 0.006)
        pieces.append(moved(lug, T(math.cos(a) * 0.126, math.sin(a) * 0.126, (h0 + h1) / 2) @ R(a, "Z")))
    for i in range(3):
        a = 2 * math.pi * i / 3 + math.pi / 2
        top = Vector((math.cos(a) * 0.128, math.sin(a) * 0.128, 0.26))
        foot = Vector((math.cos(a) * 0.19, math.sin(a) * 0.19, 0.008))
        pieces.append(lib.capsule(top, foot, 0.008, 0.008, seg=10, rings=4))
        pieces.append(moved(lib.uv_sphere(0.013, 12, 8), T(*foot)))
    return lib.bm_merge(pieces)


def drum_head():
    head = lib.round_cylinder(0.117, 0.008, 0.003, seg=56)
    return moved(head, T(0, 0, -0.004))


def amp():
    w, d, h = 0.3, 0.22, 0.44
    box = lib.round_box(w, d, h, 0.02)
    moved(box, T(0, 0, -h / 2))
    pieces = [box]
    grille = lib.round_box(w - 0.04, 0.012, h * 0.58, 0.006)
    pieces.append(moved(grille, T(0, -d / 2 - 0.002, -h * 0.62)))
    strip = lib.round_box(w - 0.04, 0.012, 0.06, 0.005)
    pieces.append(moved(strip, T(0, -d / 2 - 0.002, -0.07)))
    for i in range(5):
        k = lib.round_cylinder(0.011, 0.012, 0.003, seg=16)
        pieces.append(moved(k, T(-0.09 + i * 0.045, -d / 2 - 0.01, -0.07) @ RX))
    for sx in (-1, 1):
        for sy in (-1, 1):
            f = lib.round_cylinder(0.016, 0.014, 0.004, seg=16)
            pieces.append(moved(f, T(sx * (w / 2 - 0.035), sy * (d / 2 - 0.035), -h - 0.004)))
    post = lib.cylinder(0.014, 0.014, 0.036, seg=16)
    pieces.append(moved(post, T(0, 0, 0.018)))
    return lib.bm_merge(pieces)


def spin_bar():
    """a drumstick, its middle on the pivot"""
    stick = lib.capsule(Vector((-0.19, 0, 0)), Vector((0.17, 0, 0)), 0.0115, 0.0075, seg=14, rings=5)
    tip = lib.uv_sphere(0.0105, 14, 8)
    moved(tip, T(0.183, 0, 0))
    hub = lib.round_cylinder(0.02, 0.02, 0.005, seg=20)
    return lib.bm_merge([stick, tip, hub])


def built():
    top = lib.round_box(0.18, 0.18, 0.05, 0.012)
    moved(top, T(0, 0, -0.025))
    band = lib.round_box(0.186, 0.186, 0.012, 0.005)
    moved(band, T(0, 0, -0.03))
    return lib.bm_merge([top, band])


def guitar():
    L, wd, t = GUITAR_L, 0.092, 0.026
    board = lib.round_box(L, wd, t, 0.006)
    moved(board, T(L / 2, 0, -t / 2))
    pieces = [board]
    neck = lib.round_box(L, wd - 0.012, 0.03, 0.012)
    pieces.append(moved(neck, T(L / 2, 0, -t - 0.012)))
    # frets close up toward the near end (where the body would be); the nut at the far end
    for k in range(1, 10):
        x = L * (1 - (1 - 2 ** (-k / 12)) / (1 - 2 ** (-10 / 12)))
        fret = lib.round_box(0.005, wd - 0.006, 0.006, 0.002, seg=1)
        pieces.append(moved(fret, T(x, 0, 0.001)))
        if k in (3, 5, 7, 9):
            dot = lib.round_cylinder(0.008, 0.002, 0.0008, seg=14)
            nx = L * (1 - (1 - 2 ** (-(k - 0.5) / 12)) / (1 - 2 ** (-10 / 12)))
            pieces.append(moved(dot, T(nx, 0, 0.0002)))
    nut = lib.round_box(0.01, wd, 0.01, 0.003, seg=1)
    pieces.append(moved(nut, T(L + 0.004, 0, 0.002)))
    head = lib.round_box(0.12, 0.085, 0.02, 0.012)
    moved(head, R(-0.12, "Y"))
    pieces.append(moved(head, T(L + 0.068, 0, -0.012)))
    for i in range(3):
        for s in (-1, 1):
            x = L + 0.035 + i * 0.03
            peg = lib.cylinder(0.005, 0.005, 0.03, seg=10)
            moved(peg, R(math.pi / 2, "X"))
            pieces.append(moved(peg, T(x, s * 0.056, -0.008 - i * 0.003)))
            key = lib.round_box(0.016, 0.008, 0.012, 0.003, seg=1)
            pieces.append(moved(key, T(x, s * 0.074, -0.008 - i * 0.003)))
    heel = lib.round_box(0.05, wd - 0.01, 0.05, 0.014)
    pieces.append(moved(heel, T(0.02, 0, -0.04)))
    # two stands hold it up
    h = GUITAR[1]
    for x in (0.06, L - 0.04):
        for s in (-1, 1):
            leg = lib.capsule(Vector((x, 0, -t - 0.03)), Vector((x + 0.0, s * 0.09, -h + 0.006)), 0.006, 0.006, seg=8, rings=3)
            pieces.append(leg)
        cradle = lib.round_box(0.02, wd + 0.02, 0.012, 0.004, seg=1)
        pieces.append(moved(cradle, T(x, 0, -t - 0.032)))
    return lib.bm_merge(pieces)


def stage():
    r, h = STAGE_R, STAGE[1]
    body = lib.round_cylinder(r, h, 0.012, seg=64)
    moved(body, T(0, 0, -h / 2))
    trim = lib.torus(r - 0.004, 0.0065, seg=64, rseg=8)
    moved(trim, T(0, 0, -0.004))
    band = lib.torus(r + 0.002, 0.006, seg=64, rseg=8)
    moved(band, T(0, 0, -h + 0.02))
    return lib.bm_merge([body, trim, band])


def mic():
    base = lib.round_cylinder(0.042, 0.012, 0.004, seg=32)
    moved(base, T(0, 0, 0.006))
    pole = lib.cylinder(0.0055, 0.0055, 0.25, seg=12)
    moved(pole, T(0, 0, 0.012 + 0.125))
    clip = lib.round_box(0.018, 0.016, 0.022, 0.005, seg=2)
    moved(clip, T(0, 0, 0.268))
    # the handle and grille lean toward the singer (-X) and up
    d = Vector((-0.55, 0.0, 0.84)).normalized()
    a = Vector((0, 0, 0.268))
    handle = lib.capsule(a, a + d * 0.07, 0.011, 0.015, seg=14, rings=5)
    ball = lib.uv_sphere(0.026, 24, 14)
    moved(ball, T(*(a + d * 0.095)))
    band = lib.torus(0.0255, 0.0035, seg=24, rseg=6)
    moved(band, T(*(a + d * 0.082)) @ lib.aim(d))
    return lib.bm_merge([base, pole, clip, handle, ball, band])


def rig():
    """a lighting stand: a tripod, a pole, and a boom reaching over the stage (-X) with two clamps"""
    pieces = []
    hub = 0.13
    for i in range(3):
        ang = 2 * math.pi * i / 3 + 0.4
        foot = Vector((math.cos(ang) * 0.09, math.sin(ang) * 0.09, 0.006))
        pieces.append(lib.capsule(Vector((0, 0, hub)), foot, 0.0055, 0.0055, seg=8, rings=3))
        pieces.append(moved(lib.uv_sphere(0.009, 10, 6), T(*foot)))
    collar = lib.round_cylinder(0.014, 0.03, 0.004, seg=16)
    pieces.append(moved(collar, T(0, 0, hub)))
    pole = lib.cylinder(0.0085, 0.0085, RIG_H - 0.01, seg=14)
    pieces.append(moved(pole, T(0, 0, (RIG_H - 0.01) / 2)))
    tee = lib.round_box(0.03, 0.026, 0.03, 0.006, seg=2)
    pieces.append(moved(tee, T(0, 0, RIG_H)))
    arm = lib.capsule(Vector((0.02, 0, RIG_H)), Vector((-RIG_ARM, 0, RIG_H)), 0.0075, 0.0075, seg=10, rings=3)
    pieces.append(arm)
    for x in CANS:
        cl = lib.round_box(0.022, 0.022, 0.022, 0.005, seg=1)
        pieces.append(moved(cl, T(x - RIG_AT[0], 0, RIG_H)))
    knob = lib.uv_sphere(0.012, 12, 8)
    pieces.append(moved(knob, T(-RIG_ARM - 0.004, 0, RIG_H)))
    return lib.bm_merge(pieces)


def light_can():
    """a stage light hanging from its yoke: origin at the pivot, the lens toward -Z"""
    can = lib.round_cylinder(0.034, 0.075, 0.008, seg=28)
    moved(can, T(0, 0, -0.03))
    lens = lib.round_cylinder(0.026, 0.006, 0.002, seg=28)
    moved(lens, T(0, 0, -0.069))
    hood = lib.cylinder(0.036, 0.04, 0.025, seg=28, cap=False)
    moved(hood, T(0, 0, -LENS - 0.003))
    yoke = []
    for s in (-1, 1):
        arm = lib.round_box(0.008, 0.012, 0.05, 0.003, seg=1)
        yoke.append(moved(arm, T(s * 0.04, 0, -0.012)))
    top = lib.round_box(0.088, 0.012, 0.008, 0.003, seg=1)
    yoke.append(moved(top, T(0, 0, 0.012)))
    return lib.bm_merge([can, lens, hood] + yoke)


def beam(L):
    """a light's beam: a cone from the apex (the lens) along -Z, L long"""
    cone = lib.cylinder(0.1, 0.028, L, seg=40, cap=False)
    return moved(cone, T(0, 0, -L / 2))


def paint(by):
    def sp_tone(co, nn):
        if co.z > 0.003:
            return 0.85  # the spawn pad
        if co.y < -0.12 - 0.001:
            return 0.22  # the drivers
        return 0.5
    lib.paint_tone(by["speaker_L"], sp_tone)
    lib.paint_tone(by["pad"], lambda co, n: 0.45)
    lib.paint_tone(by["pad_cone"], lambda co, n: 0.75 if (co.x ** 2 + co.y ** 2) > 0.085 ** 2 else 0.25)
    for i in range(5):
        lib.paint_tone(by[f"key_{i}"], lambda co, n: 1.0)
    lib.paint_tone(by["keys_black"], lambda co, n: 0.1)
    lib.paint_tone(by["checkpoint"], lambda co, n: 0.55 if (co.x ** 2 + co.y ** 2) > 0.02 ** 2 and co.z > 0.002 else 0.85)
    lib.paint_tone(by["drum"], lambda co, n: 0.9 if (co.x ** 2 + co.y ** 2) > 0.1245 ** 2 and co.z > 0.2 else 0.5)
    lib.paint_tone(by["drum_head"], lambda co, n: 1.0)

    def amp_tone(co, n):
        if co.y < -0.122:
            return 0.2  # knobs
        if co.y < -0.115:
            return 0.5 if co.z < -0.12 else 0.85  # the grille cloth, the control strip
        return 0.3  # tolex
    lib.paint_tone(by["amp"], amp_tone)
    lib.paint_tone(by["spin_bar"], lambda co, n: 0.75)
    lib.paint_tone(by["built"], lambda co, n: 0.85 if co.z > -0.0015 else 0.6)
    L = GUITAR_L

    def g_tone(co, n):
        if co.x > L + 0.012:
            return 0.3  # headstock
        if co.z > 0.0006 and co.x >= L - 0.002:
            return 1.0  # the nut
        if co.z > 0.0006 and 0 < co.x < L:
            return 0.25  # frets and inlays stand out of the board
        if co.z > -0.027 and 0 < co.x < L:
            return 0.8  # a pale fretboard
        return 0.45
    lib.paint_tone(by["guitar"], g_tone)
    lib.paint_tone(by["stage"], lambda co, n: 0.6 if co.z > -0.003 else 0.35)
    lib.paint_tone(by["mic"], lambda co, n: 0.6 if co.z > 0.31 else 0.3)
    lib.paint_tone(by["rig"], lambda co, n: 0.3)
    for n in ("light_L", "light_R"):
        lib.paint_tone(by[n], lambda co, nn: 0.95 if co.z < -0.066 else 0.25)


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

    # the start: a tall speaker with the spawn pad on top (origin at the cabinet's top)
    sp = speaker(0.3, START[1], 0.24)
    moved(sp, T(0, 0, -START[1]))
    add("speaker_L", lib.bm_merge([sp, spawn_pad()]), loc=B(*START), rot_z=0.12)
    add("pad", pad_cabinet(), loc=B(PAD_AT[0], 0, PAD_AT[1]))
    add("pad_cone", woofer(0.095, 0.025), loc=B(PAD_AT[0], 0.08 + 0.004, PAD_AT[1]))
    for i, top in enumerate(key_tops()):
        k = add(f"key_{i}", key_white(), loc=B(KEY_X0 + i * KEY_DX, top, KEY_BACK))
        k["land"] = LAND
    add("keys_black", keys_black())
    c = add("checkpoint", checkpoint(), loc=B(*CHECK))
    c["pole"] = gltf((POLE[0], POLE[1], 0.17))
    add("drum", drum(), loc=B(DRUM_AT[0], 0, DRUM_AT[1]))
    add("drum_head", drum_head(), loc=B(DRUM_AT[0], DRUM_TOP, DRUM_AT[1]))
    add("amp", amp(), loc=B(*AMP))
    add("spin_bar", spin_bar(), loc=B(AMP[0], AMP[1] + 0.036 + 0.012, AMP[2]))
    add("built", built(), loc=B(*BUILT))
    g = add("guitar", guitar(), loc=B(*GUITAR))
    g["length"] = GUITAR_L
    g["width"] = 0.092
    add("stage", stage(), loc=B(*STAGE))
    add("mic", mic(), loc=B(MIC_AT[0], STAGE[1], MIC_AT[1]))
    add("rig", rig(), loc=B(RIG_AT[0], 0, RIG_AT[1]))
    spot = Vector(B(*SPOT))
    for side, x in (("R", CANS[0]), ("L", CANS[1])):
        pivot = Vector(B(x, RIG_H - 0.022, RIG_AT[1]))
        d = (spot - pivot).normalized()
        q = d.to_track_quat("-Z", "Y")
        lc = add("light_" + side, light_can(), loc=pivot)
        lc.rotation_mode = "QUATERNION"
        lc.rotation_quaternion = q
        lc["lens"] = LENS
        lens = pivot + d * LENS
        bm = add("beam_" + side, beam((spot - lens).length - 0.004), loc=lens)
        bm.rotation_mode = "QUATERNION"
        bm.rotation_quaternion = q

    by = {o.name: o for o in objs}
    bpy.context.view_layer.update()
    for o in objs:
        lib.smooth_by_angle(o, 38)
    grounded = ["pad", "drum", "rig"]
    for n in by:
        if n in grounded:
            lib.bake_ao([by[n]], [by[n]], rays=12, dist=0.04, floor_z=0.0)
        elif not n.startswith("beam"):
            lib.bake_ao([by[n]], [by[n]], rays=10, dist=0.03)
    paint(by)
    for o in objs:
        print("PART", o.name, len(o.data.vertices), "verts")
    if args["out"]:
        lib.export_objects(args["out"], objs)
    if args["renders"]:
        cam = lib.preview_setup((1400, 800), (0.11, 0.11, 0.115))
        for n in ("beam_L", "beam_R"):
            by[n].hide_render = True
        lib.render_turnaround(cam, args["renders"], "rb_all", Vector((0.05, 0.0, 0.4)), 2.8, yaws=(0, -25), elev=13, dist=9)


main()
