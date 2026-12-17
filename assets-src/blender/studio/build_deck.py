"""
The studio deck: an oversized turntable that is also the stage every chapter
is built on.

  blender --background --factory-startup --python assets-src/blender/studio/build_deck.py -- \
      --out public/models/studio/deck.glb --blend assets-src/blender/studio/deck.blend --renders <dir>

Layout (deck space: X to the viewer's right, Y away from the camera toward
John, Z up; the plate top is at z = 0.403 and John stands behind the back
edge at about y = 0.45). Everything John touches sits within his reach
(about 0.26 from the shoulder): the record's near edge, the tonearm headshell
when parked, the pitch fader along the back edge and the start button.

Node contract with the runtime (src/lib/studio/deck.ts):
  Plinth                     static body, plate, feet, letter ledge, seams
  Top                        everything that transforms between chapters
    PlatterBase, ControlsBase  static parts of the turntable
    Platter                  rotates about Z (pivot = record centre)
      Record                 vinyl (grooves are drawn by the shader)
        Label                orange paper label with planar UVs
      Spindle
    Tonearm                  yaw pivot (rotate about Z); local +Y points along the arm
      TonearmLift            lift pivot (rotate about local X)
        ...arm, counterweight, headshell, cartridge, Stylus
        socket_grip, socket_stylus
    StartButton, Speed33, Speed45, PitchKnob, PowerKnob   (pressable / movable)
  socket_letters             centre of the letter baseline on the ledge
  socket_cable               where John's headphone cable plugs in
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402

W, D = 1.44, 0.70          # plinth footprint
FEET = 0.035
BODY_H = 0.340
TOP = FEET + BODY_H + 0.028  # plate top, 0.403
P0 = Vector((-0.16, -0.01, TOP))      # platter centre
T0 = Vector((0.42, -0.20, TOP))       # tonearm pivot (on the plate)
PARK = Vector((0.24, 0.24, 0.0))      # parked headshell position (xy)
ARM_H = 0.078                          # arm axis height above the plate


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    out = {"out": None, "blend": None, "renders": None}
    i = 0
    while i < len(argv):
        k = argv[i].lstrip("-")
        if k in out and i + 1 < len(argv):
            out[k] = argv[i + 1]
            i += 2
        else:
            i += 1
    return out


def empty(name, parent=None, loc=(0, 0, 0), rot_z=0.0):
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.03
    bpy.context.scene.collection.objects.link(e)
    if parent:
        e.parent = parent
    e.location = loc
    e.rotation_euler = (0, 0, rot_z)
    return e


def mesh_obj(name, parts, parent=None, origin=(0, 0, 0)):
    """parts: [(bm, material)] built in world space; origin becomes the pivot."""
    origin = Vector(origin)
    obj = None
    for bm, mat in parts:
        lib.xform(bm, Matrix.Translation(-origin))
        if obj is None:
            obj = lib.to_object(name, bm, mat)
        else:
            lib.add_part(obj, bm, mat)
    obj.location = origin
    if parent:
        bpy.context.view_layer.update()
        obj.parent = parent
        obj.location = parent.matrix_world.inverted() @ origin
    return obj


def at(bm, x, y, z, rz=0.0):
    return lib.xform(bm, Matrix.Translation((x, y, z)) @ Matrix.Rotation(rz, 4, "Z"))


def build_plinth():
    parts = []
    body = lib.round_box(W, D, BODY_H, 0.032, 4)
    parts.append((at(body, 0, 0, FEET + BODY_H / 2), "Plinth"))
    plate = lib.round_box(W - 0.06, D - 0.06, 0.034, 0.012, 3)
    parts.append((at(plate, 0, 0, TOP - 0.017), "Plate"))
    # seam that splits the cabinet into an upper deck and a lower body
    for y, w in ((-D / 2 - 0.0012, W - 0.07),):
        s = lib.round_box(w, 0.004, 0.006, 0.002, 1)
        parts.append((at(s, 0, y, 0.300), "Rubber"))
    s = lib.round_box(0.004, D - 0.07, 0.006, 0.002, 1)
    parts.append((at(s, W / 2 + 0.0012, 0, 0.300), "Rubber"))
    s = lib.round_box(0.004, D - 0.07, 0.006, 0.002, 1)
    parts.append((at(s, -W / 2 - 0.0012, 0, 0.300), "Rubber"))
    # feet
    for sx in (-1, 1):
        for sy in (-1, 1):
            f = lib.round_cylinder(0.055, FEET + 0.004, 0.008, 32, 2)
            parts.append((at(f, sx * (W / 2 - 0.10), sy * (D / 2 - 0.09), (FEET + 0.004) / 2), "Rubber"))
            r = lib.torus(0.056, 0.0035, 32, 6)
            parts.append((at(r, sx * (W / 2 - 0.10), sy * (D / 2 - 0.09), FEET - 0.002), "Chrome"))
    # front face screws and side vents
    for sx in (-1, 1):
        for z in (0.09, 0.345):
            sc = lib.round_cylinder(0.008, 0.004, 0.0015, 16, 1)
            lib.xform(sc, Matrix.Rotation(math.radians(90), 4, "X"))
            parts.append((at(sc, sx * (W / 2 - 0.05), -D / 2 - 0.0015, z), "Chrome"))
        for k in range(6):
            v = lib.round_box(0.006, 0.20, 0.010, 0.004, 2)
            parts.append((at(v, sx * (W / 2 + 0.0005), 0.02, 0.12 + k * 0.026), "Rubber"))
    # letter ledge with a slot the letters rise out of
    ledge = lib.round_box(W + 0.02, 0.135, 0.052, 0.014, 3)
    parts.append((at(ledge, 0, -D / 2 - 0.0675 + 0.012, 0.026), "Plinth"))
    slot = lib.round_box(W - 0.05, 0.072, 0.006, 0.003, 2)
    parts.append((at(slot, 0, -D / 2 - 0.0675 + 0.004, 0.0505), "Rubber"))
    # small status light on the front face
    led = lib.round_cylinder(0.009, 0.006, 0.002, 16, 2)
    lib.xform(led, Matrix.Rotation(math.radians(90), 4, "X"))
    parts.append((at(led, W / 2 - 0.12, -D / 2 - 0.002, 0.345), "Light"))
    # back panel jack where the headphone cable plugs in
    jack = lib.round_cylinder(0.012, 0.012, 0.003, 16, 2)
    lib.xform(jack, Matrix.Rotation(math.radians(90), 4, "X"))
    parts.append((at(jack, 0.22, D / 2 + 0.004, 0.330), "Chrome"))
    # plate screws
    for sx in (-1, 1):
        for sy in (-1, 1):
            sc = lib.round_cylinder(0.007, 0.003, 0.0012, 14, 1)
            parts.append((at(sc, sx * (W / 2 - 0.06), sy * (D / 2 - 0.055), TOP + 0.0012), "Chrome"))
    return mesh_obj("Plinth", parts)


def build_turntable(top):
    # ---- static parts around the platter --------------------------------
    base_parts = []
    well = lib.cylinder(0.325, 0.325, 0.004, 96)
    base_parts.append((at(well, P0.x, P0.y, TOP + 0.001), "Dark"))
    # strobe light at the platter's front-left edge
    sl = lib.round_cylinder(0.022, 0.050, 0.008, 24, 2)
    base_parts.append((at(sl, P0.x - 0.31, P0.y - 0.20, TOP + 0.025), "Chrome"))
    lens = lib.round_cylinder(0.016, 0.010, 0.004, 20, 2)
    lib.xform(lens, Matrix.Rotation(math.radians(70), 4, "X"))
    base_parts.append((at(lens, P0.x - 0.305, P0.y - 0.188, TOP + 0.050), "Light"))
    mesh_obj("PlatterBase", base_parts, top, P0)

    # ---- platter, record, label, spindle ---------------------------------
    platter = lib.round_cylinder(0.315, 0.036, 0.006, 128, 3)
    lib.xform(platter, Matrix.Translation((0, 0, 0.004 + 0.018)))
    parts = [(lib.xform(platter, Matrix.Translation(P0)), "Platter")]
    for row, (z, n) in enumerate(((0.012, 90), (0.020, 92), (0.028, 94))):
        for k in range(n):
            a = 2 * math.pi * (k + 0.5 * row) / n
            dot = lib.round_cylinder(0.0034, 0.0024, 0.0008, 8, 1)
            lib.xform(dot, Matrix.Rotation(math.radians(90), 4, "Y"))
            lib.xform(dot, Matrix.Rotation(a, 4, "Z") @ Matrix.Translation((0.3155, 0, 0)))
            parts.append((lib.xform(dot, Matrix.Translation(P0 + Vector((0, 0, z)))), "Plate"))
    mat = lib.cylinder(0.300, 0.300, 0.003, 128)
    parts.append((at(mat, P0.x, P0.y, P0.z + 0.0415), "Felt"))
    platter_obj = mesh_obj("Platter", parts, top, P0)

    rec = lib.round_cylinder(0.296, 0.0055, 0.0022, 160, 2)
    rec_parts = [(at(rec, P0.x, P0.y, P0.z + 0.0458), "Vinyl")]
    lip = lib.torus(0.289, 0.0018, 160, 6)
    rec_parts.append((at(lip, P0.x, P0.y, P0.z + 0.0486), "Vinyl"))
    record = mesh_obj("Record", rec_parts, platter_obj, P0 + Vector((0, 0, 0.0)))

    lab = lib.cylinder(0.098, 0.098, 0.0009, 96)
    lab_obj = mesh_obj("Label", [(at(lab, P0.x, P0.y, P0.z + 0.0491), "Label")], record, P0)
    # planar UVs for the canvas texture drawn at runtime
    me = lab_obj.data
    uv = me.uv_layers.new(name="UVMap")
    for poly in me.polygons:
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            uv.data[li].uv = (0.5 + co.x / 0.196, 0.5 + co.y / 0.196)

    sp = lib.round_cylinder(0.0085, 0.032, 0.004, 20, 2)
    mesh_obj("Spindle", [(at(sp, P0.x, P0.y, P0.z + 0.060), "Chrome")], platter_obj, P0)

    # ---- tonearm ----------------------------------------------------------
    park_dir = (PARK - Vector((T0.x, T0.y, 0))).normalized()
    yaw = math.atan2(-park_dir.x, park_dir.y)   # rotation that maps local +Y onto park_dir
    arm_len = (PARK - Vector((T0.x, T0.y, 0))).length
    tb = []
    base = lib.round_cylinder(0.078, 0.014, 0.004, 48, 2)
    tb.append((at(base, T0.x, T0.y, TOP + 0.007), "Plate"))
    collar = lib.round_cylinder(0.052, 0.032, 0.005, 40, 2)
    tb.append((at(collar, T0.x, T0.y, TOP + 0.030), "Rubber"))
    ring = lib.torus(0.054, 0.004, 40, 8)
    tb.append((at(ring, T0.x, T0.y, TOP + 0.040), "Chrome"))
    housing = lib.round_cylinder(0.032, 0.036, 0.006, 32, 2)
    tb.append((at(housing, T0.x, T0.y, TOP + 0.060), "Chrome"))
    dial = lib.round_cylinder(0.022, 0.014, 0.004, 28, 2)
    tb.append((at(dial, T0.x + 0.075, T0.y - 0.045, TOP + 0.007), "Dark"))
    tick = lib.round_box(0.003, 0.016, 0.002, 0.001, 1)
    tb.append((at(tick, T0.x + 0.075, T0.y - 0.038, TOP + 0.0145), "Light"))
    # arm rest: post with a cradle, under the parked arm
    rest = Vector((T0.x, T0.y, 0)) + park_dir * (arm_len * 0.62)
    post = lib.round_cylinder(0.009, ARM_H - 0.010, 0.003, 16, 2)
    tb.append((at(post, rest.x, rest.y, TOP + (ARM_H - 0.010) / 2), "Chrome"))
    cradle = lib.round_box(0.030, 0.014, 0.010, 0.004, 2)
    tb.append((at(cradle, rest.x, rest.y, TOP + ARM_H - 0.012, yaw), "Rubber"))
    # cue lever beside the pivot
    cue = lib.round_box(0.012, 0.050, 0.010, 0.004, 2)
    tb.append((at(cue, T0.x + 0.090, T0.y + 0.020, TOP + 0.022, yaw), "Plate"))
    cueknob = lib.round_cylinder(0.009, 0.014, 0.004, 16, 2)
    tb.append((at(cueknob, T0.x + 0.090 - 0.009, T0.y + 0.020 + 0.022, TOP + 0.034), "Chrome"))
    mesh_obj("TonearmBase", tb, top, T0)

    pivot = Vector((T0.x, T0.y, TOP + ARM_H))
    arm_node = empty("Tonearm", top, pivot - Vector((0, 0, 0)), rot_z=yaw)
    lift = empty("TonearmLift", arm_node, (0, 0, 0))
    # arm geometry in arm space (+Y along the arm), then placed under the lift node
    ap = []
    yoke = lib.round_box(0.036, 0.040, 0.026, 0.008, 2)
    ap.append((yoke, "Chrome"))
    tube = lib.capsule((0, -0.070, 0), (0, arm_len - 0.070, 0), 0.0078, 0.0070, 16, 4)
    ap.append((tube, "Chrome"))
    cw = lib.round_cylinder(0.031, 0.070, 0.008, 32, 2)
    lib.xform(cw, Matrix.Translation((0, -0.125, 0)) @ Matrix.Rotation(math.radians(90), 4, "X"))
    ap.append((cw, "Chrome"))
    for k in range(4):
        g = lib.torus(0.0315, 0.0018, 32, 6)
        lib.xform(g, Matrix.Translation((0, -0.105 - k * 0.012, 0)) @ Matrix.Rotation(math.radians(90), 4, "X"))
        ap.append((g, "Rubber"))
    cap = lib.round_cylinder(0.026, 0.010, 0.003, 28, 2)
    lib.xform(cap, Matrix.Translation((0, -0.165, 0)) @ Matrix.Rotation(math.radians(90), 4, "X"))
    ap.append((cap, "Plate"))
    # headshell, angled toward the record (local -X)
    hs_ang = math.radians(22)
    hs_base = Vector((0, arm_len - 0.075, 0))
    shell = lib.round_box(0.032, 0.080, 0.0065, 0.003, 2)
    lib.xform(shell, Matrix.Translation(hs_base) @ Matrix.Rotation(hs_ang, 4, "Z") @ Matrix.Translation((0, 0.040, -0.004)))
    ap.append((shell, "Dark"))
    collar2 = lib.round_cylinder(0.0105, 0.020, 0.003, 16, 2)
    lib.xform(collar2, Matrix.Translation(hs_base + Vector((0, -0.006, 0))) @ Matrix.Rotation(math.radians(90), 4, "X"))
    ap.append((collar2, "Plate"))
    cart = lib.round_box(0.020, 0.030, 0.016, 0.003, 2)
    lib.xform(cart, Matrix.Translation(hs_base) @ Matrix.Rotation(hs_ang, 4, "Z") @ Matrix.Translation((0, 0.052, -0.015)))
    ap.append((cart, "Dark"))
    tip_local = Matrix.Translation(hs_base) @ Matrix.Rotation(hs_ang, 4, "Z") @ Vector((0, 0.064, -0.026))
    stylus = lib.capsule(tip_local + Vector((0, -0.006, 0.006)), tip_local, 0.0030, 0.0012, 8, 3)
    stylus_bm = stylus
    lift_finger = lib.capsule(Matrix.Translation(hs_base) @ Matrix.Rotation(hs_ang, 4, "Z") @ Vector((0.012, 0.070, -0.002)),
                              Matrix.Translation(hs_base) @ Matrix.Rotation(hs_ang, 4, "Z") @ Vector((0.036, 0.080, 0.006)), 0.0032, 0.0030, 10, 3)
    ap.append((lift_finger, "Chrome"))
    arm = None
    for bm, m in ap:
        if arm is None:
            arm = lib.to_object("Arm", bm, m)
        else:
            lib.add_part(arm, bm, m)
    arm.parent = lift
    st = lib.to_object("Stylus", stylus_bm, "Accent")
    st.parent = lift
    g = empty("socket_grip", lift, Matrix.Rotation(hs_ang, 4, "Z") @ Vector((0.030, 0.076, 0.004)) + hs_base)
    s2 = empty("socket_stylus", lift, tip_local)

    # ---- controls -----------------------------------------------------------
    cb = []
    bezel = lib.round_box(0.118, 0.080, 0.008, 0.012, 3)
    cb.append((at(bezel, -0.40, 0.255, TOP + 0.002), "Rubber"))
    for x in (-0.535, -0.615):
        bz = lib.round_box(0.060, 0.044, 0.006, 0.008, 2)
        cb.append((at(bz, x, 0.262, TOP + 0.002), "Rubber"))
    slot = lib.round_box(0.300, 0.018, 0.004, 0.006, 2)
    cb.append((at(slot, 0.46, 0.305, TOP + 0.001), "Rubber"))
    for k in range(11):
        t = lib.round_box(0.003, 0.012 if k % 5 else 0.018, 0.0015, 0.0007, 1)
        cb.append((at(t, 0.32 + k * 0.028, 0.282, TOP + 0.0012), "Light"))
    led33 = lib.round_cylinder(0.005, 0.004, 0.0015, 12, 1)
    cb.append((at(led33, -0.535, 0.292, TOP + 0.002), "Light"))
    mesh_obj("ControlsBase", cb, top, Vector((0, 0.25, TOP)))

    sb = lib.round_box(0.100, 0.064, 0.016, 0.010, 3)
    mesh_obj("StartButton", [(at(sb, -0.40, 0.255, TOP + 0.010), "Plate")], top, Vector((-0.40, 0.255, TOP + 0.010)))
    for name, x in (("Speed33", -0.535), ("Speed45", -0.615)):
        b = lib.round_box(0.048, 0.034, 0.012, 0.006, 2)
        mesh_obj(name, [(at(b, x, 0.262, TOP + 0.008), "Plate")], top, Vector((x, 0.262, TOP + 0.008)))
    knob = lib.round_box(0.040, 0.034, 0.024, 0.008, 3)
    line = lib.round_box(0.004, 0.030, 0.002, 0.001, 1)
    mesh_obj("PitchKnob", [(at(knob, 0.36, 0.305, TOP + 0.014), "Dark"), (at(line, 0.36, 0.305, TOP + 0.0265), "Light")],
             top, Vector((0.36, 0.305, TOP)))
    pk = lib.round_cylinder(0.036, 0.026, 0.006, 40, 2)
    knurl = lib.torus(0.036, 0.003, 40, 6)
    ind = lib.round_box(0.004, 0.022, 0.002, 0.001, 1)
    mesh_obj("PowerKnob", [(at(pk, -0.60, -0.24, TOP + 0.013), "Chrome"), (at(knurl, -0.60, -0.24, TOP + 0.016), "Rubber"),
                           (at(ind, -0.60, -0.228, TOP + 0.0265), "Light")], top, Vector((-0.60, -0.24, TOP)))
    return yaw, arm_len


def main():
    args = parse_args()
    lib.reset_scene()
    root = empty("Deck")
    plinth = build_plinth()
    plinth.parent = root
    top = empty("Top", root)
    yaw, arm_len = build_turntable(top)
    empty("socket_letters", root, (0, -D / 2 - 0.0675 + 0.004, 0.052))
    empty("socket_cable", root, (0.22, D / 2 + 0.010, 0.330))
    empty("socket_record", root, (P0.x, P0.y, P0.z + 0.0485))
    root["armYaw"] = yaw
    root["armLength"] = arm_len

    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    bpy.context.view_layer.update()
    lib.bake_ao(meshes, meshes, rays=20, dist=0.06, floor_z=0.0)
    print("DECK faces", sum(len(o.data.polygons) for o in meshes), "yaw", math.degrees(yaw), "arm", arm_len)

    if args["blend"]:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(args["blend"]), compress=True)
    if args["out"]:
        lib.export_glb(args["out"])
    if args["renders"]:
        cam = lib.preview_setup((1400, 900))
        lib.render_turnaround(cam, args["renders"], "deck", (0, 0, 0.25), 1.9, yaws=(0, 30, 90), elev=24)
        lib.render_turnaround(cam, args["renders"], "deck_top", (0.1, 0.0, 0.42), 0.9, yaws=(10,), elev=52)


main()
