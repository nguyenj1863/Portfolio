"""
Procedural point-cloud targets for the portfolio's persistent particle system.

Run headless (from the repository root):
  blender --background --factory-startup --python assets-src/blender/build_point_targets.py -- \
      --out public/points --blend assets-src/blender/point_targets.blend \
      [--renders <folder for preview renders>] [--only disc,aasha] [--glb public/models/john.glb]

What it does
------------
1. Models every target from primitives (one collection per target) so the
   shapes stay editable in point_targets.blend.
2. Samples each target's surface into N points (area weighted), keeping a
   normal and a tone (0 = dark, 1 = light) per point. Objects carry the
   custom properties pc_tone, pc_weight, pc_accent and pc_smooth.
3. Gives particle i a comparable place in every target, so morphs read as one
   object reshaping instead of noise. Every target is matched to the same
   reference cloud (a uniform ball in random order) with sliced optimal
   transport; point i of every file is where reference point i flows to.
   Because the reference order is random, any prefix of a file is an evenly
   spread subset: the runtime uses prefixes for its lower quality tiers.
4. Writes one binary file per target plus manifest.json.

Binary layout (little endian, N points):
  Uint32[N]  position: x 11 bits | y 11 bits << 11 | z 10 bits << 22,
             mapped from [-1, 1] (each target is scaled to fit, keeping aspect)
  Int8[2N]   octahedral-encoded unit normal
  Uint8[N]   bit 7: accent flag, bits 0-6: tone 0..127
"""

import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

N_POINTS = 16384
CHUNK = 4096  # points per chunk in the .bin files (see encode)
REFERENCE_SEED = 20251122
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))


# --------------------------------------------------------------------------
# Arguments and scene
# --------------------------------------------------------------------------
def parse_args():
    argv = sys.argv
    args = argv[argv.index("--") + 1:] if "--" in argv else []
    out = {"out": None, "blend": None, "renders": None, "only": None,
           "glb": os.path.join(ROOT, "public", "models", "john.glb")}
    i = 0
    while i < len(args):
        key = args[i].lstrip("-")
        if key in out and i + 1 < len(args):
            out[key] = args[i + 1]
            i += 2
        else:
            i += 1
    return out


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


# --------------------------------------------------------------------------
# Mesh helpers (bmesh, Blender Z-up, objects face -Y)
# --------------------------------------------------------------------------
def bm_sphere(r=1.0, seg=32, rings=16):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=r)
    return bm


def bm_cyl(r1, r2, depth, seg=40, cap=True):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=cap, cap_tris=False, segments=seg,
                          radius1=r1, radius2=r2, depth=depth)
    return bm


def bm_box(sx, sy, sz, bevel=0.0, seg=3):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector((sx, sy, sz)), verts=bm.verts)
    if bevel > 0:
        r = min(bevel, sx * 0.49, sy * 0.49, sz * 0.49)
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=r, offset_type="OFFSET",
                        segments=seg, profile=0.5, affect="EDGES", clamp_overlap=True)
    return bm


def bm_torus(R, r, seg=64, rseg=12, arc=2 * math.pi, start=0.0):
    """Torus (or an open arc of one) in the XY plane, around Z."""
    bm = bmesh.new()
    closed = arc >= 2 * math.pi - 1e-6
    n = seg if closed else seg + 1
    rings = []
    for i in range(n):
        a = start + arc * i / seg
        c, s = math.cos(a), math.sin(a)
        ring = []
        for j in range(rseg):
            b = 2 * math.pi * j / rseg
            rr = R + r * math.cos(b)
            ring.append(bm.verts.new((rr * c, rr * s, r * math.sin(b))))
        rings.append(ring)
    count = n if closed else n - 1
    for i in range(count):
        a, b = rings[i], rings[(i + 1) % n]
        for j in range(rseg):
            bm.faces.new((a[j], b[j], b[(j + 1) % rseg], a[(j + 1) % rseg]))
    if not closed:
        for ring in (rings[0], rings[-1]):
            bm.faces.new(ring if ring is rings[-1] else list(reversed(ring)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def aim(direction, up=Vector((0, 0, 1))):
    z = Vector(direction).normalized()
    x = up.cross(z)
    if x.length < 1e-5:
        x = Vector((1, 0, 0)).cross(z)
    x.normalize()
    y = z.cross(x).normalized()
    return Matrix((x, y, z)).transposed().to_4x4()


def bm_capsule(a, b, r, seg=20, rings=10):
    a, b = Vector(a), Vector(b)
    d = b - a
    bm = bm_sphere(r, seg, rings)
    half = d.length * 0.5
    for v in bm.verts:
        if v.co.z > 1e-6:
            v.co.z += half
        elif v.co.z < -1e-6:
            v.co.z -= half
    bmesh.ops.transform(bm, matrix=Matrix.Translation((a + b) * 0.5) @ aim(d), verts=bm.verts)
    return bm


def T(x=0.0, y=0.0, z=0.0):
    return Matrix.Translation((x, y, z))


def R(axis, deg):
    return Matrix.Rotation(math.radians(deg), 4, axis)


def S(x, y=None, z=None):
    y = x if y is None else y
    z = x if z is None else z
    return Matrix.Diagonal((x, y, z, 1.0))


class Target:
    """A collection of parts that becomes one point-cloud target."""

    def __init__(self, name, view=(-10.0, -18.0), note=""):
        self.name = name
        self.view = view  # preferred (pitch, yaw) in degrees for display
        self.note = note
        self.coll = bpy.data.collections.new("PC_" + name)
        bpy.context.scene.collection.children.link(self.coll)
        self.objects = []
        self.patterns = {}

    def add(self, bm, M=None, tone=0.8, weight=1.0, accent=False, smooth=False, pattern=None, label="part"):
        me = bpy.data.meshes.new(f"{self.name}_{label}")
        bm.normal_update()
        bm.to_mesh(me)
        bm.free()
        obj = bpy.data.objects.new(f"{self.name}_{label}", me)
        if M is not None:
            obj.matrix_world = M
        obj["pc_tone"] = float(tone)
        obj["pc_weight"] = float(weight)
        obj["pc_accent"] = bool(accent)
        obj["pc_smooth"] = bool(smooth)
        if pattern:
            obj["pc_pattern"] = pattern
        for p in me.polygons:
            p.use_smooth = smooth
        self.coll.objects.link(obj)
        self.objects.append(obj)
        return obj


# --------------------------------------------------------------------------
# Tone patterns (evaluated on object-local coordinates)
# --------------------------------------------------------------------------
def pattern_tone(name, local, tone):
    if name == "grooves":  # vinyl grooves: rings of varying density
        r = np.sqrt(local[:, 0] ** 2 + local[:, 1] ** 2)
        g = 0.5 + 0.5 * np.sin(r * 150.0)
        band = (np.sin(r * 9.0) > -0.2).astype(np.float64)
        return tone * (0.55 + 0.45 * g * band)
    if name == "lines":  # text lines on a page (lines run along local X, stacked along Z)
        z = local[:, 2]
        x = local[:, 0]
        on = (np.sin(z * 70.0) > 0.25) & (np.abs(x) < 0.38 + 0.08 * np.sin(np.floor(z * 11.0) * 2.3))
        return np.where(on, tone, tone * 0.45)
    if name == "screenlines":  # code lines on a screen (along X, stacked along Y local)
        y = local[:, 1]
        x = local[:, 0]
        row = np.floor(y * 14.0)
        indent = 0.12 * (np.mod(row * 7.0, 3.0))
        length = 0.35 + 0.25 * np.abs(np.sin(row * 1.7))
        on = (np.sin(y * 88.0) > 0.0) & (x > -0.42 + indent) & (x < -0.42 + indent + length)
        return np.where(on, 1.0, tone)
    if name == "streets":  # street grid on the map tile (local XY)
        gx = np.abs(np.mod(local[:, 0] * 4.2, 1.0) - 0.5)
        gy = np.abs(np.mod(local[:, 1] * 4.2, 1.0) - 0.5)
        street = (gx > 0.43) | (gy > 0.43)
        return np.where(street, tone * 1.6, tone)
    return np.full(len(local), tone)


# --------------------------------------------------------------------------
# Targets
# --------------------------------------------------------------------------
def build_disc():
    t = Target("disc", view=(-62.0, 0.0), note="The record on John's player; start/end of every journey.")
    top = bm_cyl(1.0, 1.0, 0.0, 96, cap=True)  # depth 0 -> two coincident caps; keep the top
    bmesh.ops.delete(top, geom=[f for f in top.faces if f.normal.z < 0], context="FACES")
    t.add(top, T(0, 0, 0.015), tone=0.62, pattern="grooves", label="top")
    bot = bm_cyl(1.0, 1.0, 0.0, 96, cap=True)
    bmesh.ops.delete(bot, geom=[f for f in bot.faces if f.normal.z > 0], context="FACES")
    t.add(bot, T(0, 0, -0.015), tone=0.4, weight=0.3, label="bottom")
    rim = bm_cyl(1.0, 1.0, 0.03, 96, cap=False)
    t.add(rim, None, tone=0.5, weight=1.0, label="rim")
    label = bm_cyl(0.33, 0.33, 0.036, 64)
    t.add(label, T(0, 0, 0.0), tone=0.9, accent=True, label="label")
    return t


def build_studypet():
    t = Target("studypet", view=(-8.0, -20.0), note="Desktop study assistant: timer and plan on a monitor, books.")
    t.add(bm_box(1.62, 0.09, 1.02, 0.05), T(0, 0, 1.05), tone=0.55, label="bezel")
    t.add(bm_box(1.48, 0.012, 0.88), T(0, -0.047, 1.06), tone=0.22, weight=0.8, label="screen")
    ring = bm_torus(0.25, 0.022, 72, 10)
    t.add(ring, T(-0.33, -0.07, 1.08) @ R("X", 90), tone=0.75, smooth=True, label="timer_ring")
    arc = bm_torus(0.25, 0.034, 64, 10, arc=math.radians(250), start=math.radians(90))
    t.add(arc, T(-0.33, -0.075, 1.08) @ R("X", 90) @ R("Z", 0), tone=0.95, accent=True, smooth=True, label="timer_progress")
    t.add(bm_sphere(0.035, 16, 8), T(-0.33, -0.07, 1.08), tone=0.95, label="timer_hub")
    for i, z in enumerate((1.30, 1.14, 0.98, 0.82)):
        t.add(bm_box(0.07, 0.02, 0.07, 0.01), T(0.12, -0.07, z), tone=0.9, label=f"check{i}")
        t.add(bm_box(0.36 - 0.06 * (i % 2), 0.02, 0.035), T(0.36 - 0.03 * (i % 2), -0.07, z), tone=0.85, label=f"task{i}")
    t.add(bm_box(0.14, 0.07, 0.36, 0.02), T(0, 0.05, 0.36), tone=0.55, label="neck")
    t.add(bm_box(0.66, 0.38, 0.05, 0.02), T(0, 0.02, 0.17), tone=0.6, label="foot")
    # books
    books = [((0.62, 0.44, 0.11), 0.85, 4), ((0.56, 0.42, 0.10), 0.45, -6), ((0.58, 0.40, 0.12), 0.75, 3)]
    z = 0.15
    for i, (size, tone, rot) in enumerate(books):
        z += size[2] * 0.5
        t.add(bm_box(*size, 0.015), T(1.28, 0.02, z) @ R("Z", rot), tone=tone, label=f"book{i}")
        z += size[2] * 0.5
    pencil = bm_cyl(0.03, 0.03, 0.55, 6)
    t.add(pencil, T(1.25, -0.04, z + 0.035) @ R("Z", 18) @ R("Y", 90), tone=0.9, label="pencil")
    tip = bm_cyl(0.03, 0.0, 0.09, 6)
    t.add(tip, T(1.25 - math.cos(math.radians(18)) * 0.32, -0.04 - math.sin(math.radians(18)) * 0.32, z + 0.035)
          @ R("Z", 18) @ R("Y", -90), tone=0.7, label="pencil_tip")
    return t


def build_aasha():
    t = Target("aasha", view=(-6.0, -16.0), note="SMS triage: a basic phone, a message, retrieved guideline pages.")
    t.add(bm_box(0.62, 0.17, 1.46, 0.09), T(0, 0, 0.73), tone=0.6, label="phone")
    t.add(bm_box(0.46, 0.012, 0.44), T(0, -0.088, 1.12), tone=0.95, weight=1.2, label="screen")
    for i in range(3):
        t.add(bm_box(0.30 - 0.08 * (i == 2), 0.01, 0.03), T(-0.04 * (i == 2), -0.096, 1.22 - i * 0.09), tone=0.3, label=f"sms_line{i}")
    t.add(bm_cyl(0.085, 0.085, 0.03, 32), T(0, -0.09, 0.78) @ R("X", 90), tone=0.85, label="nav")
    for row in range(4):
        for col in range(3):
            t.add(bm_box(0.12, 0.035, 0.075, 0.015), T((col - 1) * 0.16, -0.09, 0.58 - row * 0.12), tone=0.9, label=f"key{row}{col}")
    # message bubble
    t.add(bm_box(0.92, 0.10, 0.48, 0.2), T(0.98, -0.05, 1.42), tone=0.9, label="bubble")
    tail = bm_cyl(0.10, 0.0, 0.22, 12)
    t.add(tail, T(0.62, -0.05, 1.18) @ R("Y", -135), tone=0.9, label="bubble_tail")
    for i in range(3):
        t.add(bm_sphere(0.055, 16, 8), T(0.78 + i * 0.2, -0.11, 1.42), tone=0.95, accent=True, smooth=True, label=f"dot{i}")
    # retrieved guideline pages
    pages = [(-1.05, 0.25, 1.18, -14, 10), (-0.92, 0.18, 0.72, 8, -6), (-1.18, 0.32, 0.30, -4, 14)]
    for i, (x, y, z, rz, ry) in enumerate(pages):
        t.add(bm_box(0.56, 0.012, 0.42), T(x, y, z) @ R("Z", rz) @ R("Y", ry), tone=0.95, pattern="lines", label=f"page{i}")
    return t


def build_chromaticity():
    t = Target("chromaticity", view=(-4.0, -12.0), note="Pose estimation: a jump read as keypoints and bones.")
    J = {
        "head": (0.0, 0.0, 1.70), "neck": (0.0, 0.0, 1.46),
        "shL": (0.25, 0.0, 1.40), "shR": (-0.25, 0.0, 1.40),
        "elL": (0.50, -0.04, 1.62), "elR": (-0.50, -0.04, 1.62),
        "wrL": (0.62, -0.06, 1.92), "wrR": (-0.62, -0.06, 1.92),
        "hiL": (0.15, 0.0, 0.94), "hiR": (-0.15, 0.0, 0.94),
        "knL": (0.34, -0.10, 0.66), "knR": (-0.34, -0.10, 0.66),
        "anL": (0.26, 0.02, 0.36), "anR": (-0.26, 0.02, 0.36),
    }
    lift = 0.22  # mid-jump: everything above the platform
    J = {k: Vector((v[0], v[1], v[2] + lift)) for k, v in J.items()}
    bones = [("neck", "shL"), ("neck", "shR"), ("shL", "elL"), ("elL", "wrL"), ("shR", "elR"), ("elR", "wrR"),
             ("shL", "hiL"), ("shR", "hiR"), ("hiL", "hiR"), ("hiL", "knL"), ("knL", "anL"), ("hiR", "knR"),
             ("knR", "anR"), ("neck", "head")]
    # ghost body
    t.add(bm_sphere(0.16, 28, 14), T(*J["head"]), tone=0.55, weight=0.7, smooth=True, label="head")
    t.add(bm_capsule((0, 0, 1.0 + lift), (0, 0, 1.36 + lift), 0.17), None, tone=0.55, weight=0.6, smooth=True, label="torso")
    for a, b in bones[2:6] + bones[9:13]:
        t.add(bm_capsule(J[a], J[b], 0.07, 14, 7), None, tone=0.5, weight=0.5, smooth=True, label=f"limb_{a}_{b}")
    # skeleton overlay
    for a, b in bones:
        pa = J[a] + Vector((0, -0.2, 0))
        pb = J[b] + Vector((0, -0.2, 0))
        t.add(bm_capsule(pa, pb, 0.016, 8, 4), None, tone=1.0, weight=2.2, smooth=True, label=f"bone_{a}_{b}")
    for k, p in J.items():
        if k == "head":
            continue
        t.add(bm_sphere(0.04, 12, 6), T(*(p + Vector((0, -0.2, 0)))), tone=1.0, accent=True, smooth=True, label=f"kp_{k}")
    # pixel platform and a coin: the jump becomes an in-game move
    for i in range(5):
        t.add(bm_box(0.2, 0.2, 0.2, 0.01), T((i - 2) * 0.21, 0.0, 0.1), tone=0.75 if i % 2 else 0.6, label=f"block{i}")
    t.add(bm_cyl(0.11, 0.11, 0.03, 24), T(0.95, -0.05, 1.35) @ R("X", 90) @ R("Y", 30), tone=0.9, label="coin")
    return t


def build_greenshift():
    t = Target("greenshift", view=(-28.0, -24.0),
               note="Illustrative downtown Toronto massing (CN Tower, dome, towers, park), not to scale.")
    t.add(bm_box(2.5, 1.7, 0.06), T(0, 0.1, 0.0), tone=0.4, pattern="streets", label="tile")
    t.add(bm_box(2.5, 0.32, 0.03), T(0, -0.9, -0.02), tone=0.18, weight=0.6, label="lake")
    # CN Tower
    t.add(bm_cyl(0.075, 0.035, 1.25, 16), T(-0.62, -0.42, 0.65), tone=0.95, label="cn_shaft")
    t.add(bm_sphere(0.13, 20, 10), T(-0.62, -0.42, 1.02) @ S(1, 1, 0.55), tone=0.95, smooth=True, label="cn_pod")
    t.add(bm_cyl(0.05, 0.05, 0.06, 16), T(-0.62, -0.42, 1.24), tone=0.95, label="cn_skypod")
    t.add(bm_cyl(0.016, 0.006, 0.5, 8), T(-0.62, -0.42, 1.52), tone=0.95, label="cn_antenna")
    # dome stadium
    dome = bm_sphere(0.3, 32, 16)
    bmesh.ops.delete(dome, geom=[v for v in dome.verts if v.co.z < -1e-4], context="VERTS")
    t.add(dome, T(-1.0, -0.38, 0.03) @ S(1, 1, 0.42), tone=0.8, smooth=True, label="dome")
    # towers
    rng = np.random.default_rng(7)
    spots = [(-0.25, -0.2), (-0.05, -0.25), (0.15, -0.15), (-0.2, 0.08), (0.05, 0.05), (0.28, 0.0),
             (-0.02, 0.32), (0.22, 0.3), (0.45, 0.22), (0.42, -0.22), (-0.38, 0.35), (0.6, 0.45)]
    for i, (x, y) in enumerate(spots):
        h = 0.25 + 0.9 * math.exp(-((x - 0.05) ** 2 + (y + 0.02) ** 2) / 0.12) * (0.7 + 0.3 * rng.random())
        w = 0.13 + 0.05 * rng.random()
        t.add(bm_box(w, w * (0.8 + 0.4 * rng.random()), h, 0.008), T(x, y, h * 0.5 + 0.03), tone=0.55 + 0.3 * rng.random(),
              label=f"tower{i}")
    # park with trees (the "green score")
    trees = [(0.82, -0.3), (0.95, -0.1), (0.78, 0.05), (1.05, 0.12), (0.9, 0.3), (1.08, -0.32), (0.72, -0.5)]
    for i, (x, y) in enumerate(trees):
        t.add(bm_cyl(0.012, 0.012, 0.1, 6), T(x, y, 0.08), tone=0.6, label=f"trunk{i}")
        t.add(bm_sphere(0.075, 14, 8), T(x, y, 0.18), tone=0.9, accent=True, smooth=True, label=f"tree{i}")
    return t


MATERIAL_TONES = {
    "M_Skin": (0.95, False), "M_Shirt": (1.0, False), "M_Hair": (0.32, False), "M_Dark": (0.35, False),
    "M_Pants": (0.42, False), "M_Shoe": (0.38, False), "M_Player": (0.5, False), "M_Vinyl": (0.28, False),
    "M_Label": (0.9, True), "M_Metal": (0.8, False),
}


def build_character(glb_path):
    t = Target("character", view=(-4.0, -20.0), note="The portfolio character itself, sampled from john.glb.")
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=glb_path)
    new = [o for o in bpy.data.objects if o not in before]
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    for o in new:
        # the importer adds an unparented "Icosphere" as the bone display shape
        if o.type != "MESH" or o.parent is None:
            continue
        eo = o.evaluated_get(deps)
        me = bpy.data.meshes.new_from_object(eo)
        me.transform(o.matrix_world)
        mat = o.active_material.name if o.active_material else ""
        tone, accent = MATERIAL_TONES.get(mat.split(".")[0], (0.7, False))
        bm = bmesh.new()
        bm.from_mesh(me)
        bpy.data.meshes.remove(me)
        t.add(bm, None, tone=tone, accent=accent, smooth=True, label=o.name)
    for o in new:
        bpy.data.objects.remove(o, do_unlink=True)
    return t


def build_karbon():
    t = Target("karbon", view=(-8.0, -14.0), note="Retrieval over scanned pages: a fanned stack and a lens.")
    for i in range(4):
        a = -27 + i * 18
        M = T(0, 0.06 * i, 0.12) @ R("Y", a) @ T(0, 0, 0.74)
        t.add(bm_box(0.62, 0.012, 0.84), M, tone=0.85, weight=0.8, pattern="lines", label=f"page{i}")
    # the retrieved passage, highlighted on the front page
    t.add(bm_box(0.4, 0.016, 0.07), T(0.33, 0.17, 0.92) @ R("Y", 27), tone=1.0, accent=True, label="hit")
    lens_m = T(0.5, -0.4, 0.66) @ R("X", 82) @ R("Y", -10)
    t.add(bm_torus(0.3, 0.045, 72, 12), lens_m, tone=1.0, smooth=True, label="lens_ring")
    t.add(bm_cyl(0.27, 0.27, 0.006, 48), lens_m, tone=0.3, weight=0.12, label="lens_glass")
    t.add(bm_capsule((0.72, -0.43, 0.42), (1.02, -0.47, 0.05), 0.055), None, tone=0.75, smooth=True, label="handle")
    return t


def build_kal():
    t = Target("kal", view=(-22.0, -28.0), note="Production line with a vision camera and a live dashboard.")
    t.add(bm_box(2.4, 0.56, 0.07, 0.03), T(0, 0, 0.55), tone=0.45, label="belt")
    for i in range(7):
        t.add(bm_cyl(0.06, 0.06, 0.6, 16), T(-1.1 + i * 0.366, 0, 0.5) @ R("X", 90), tone=0.7, smooth=True, label=f"roller{i}")
    for x in (-1.05, 1.05):
        for y in (-0.22, 0.22):
            t.add(bm_box(0.06, 0.06, 0.5), T(x, y, 0.25), tone=0.5, label="leg")
    for i, x in enumerate((-0.75, -0.05, 0.65)):
        t.add(bm_box(0.32, 0.32, 0.28, 0.02), T(x, 0, 0.73), tone=0.85, label=f"item{i}")
    t.add(bm_box(0.05, 0.05, 1.2), T(0.3, 0.42, 1.0), tone=0.55, label="post")
    t.add(bm_box(0.5, 0.05, 0.05), T(0.1, 0.42, 1.58), tone=0.55, label="arm")
    t.add(bm_box(0.22, 0.18, 0.16, 0.02), T(-0.12, 0.32, 1.52), tone=0.7, label="camera")
    t.add(bm_cyl(0.06, 0.07, 0.1, 20), T(-0.12, 0.25, 1.42) @ R("X", 50), tone=0.95, accent=True, label="lens")
    t.add(bm_box(0.62, 0.05, 0.4, 0.02), T(1.0, 0.5, 1.35) @ R("Z", -20), tone=0.6, label="dash")
    for i in range(4):
        h = 0.08 + 0.06 * ((i * 7) % 4)
        t.add(bm_box(0.07, 0.02, h), T(0.82 + i * 0.12, 0.44, 1.2 + h * 0.5) @ R("Z", -20), tone=1.0, label=f"bar{i}")
    return t


def build_guelph():
    t = Target("guelph", view=(-6.0, -30.0), note="Help-desk headset.")
    band = bm_torus(0.62, 0.05, 64, 10, arc=math.radians(180), start=0.0)
    t.add(band, T(0, 0, 0.55) @ R("X", 90), tone=0.6, smooth=True, label="band")
    for side in (-1, 1):
        cup = bm_cyl(0.24, 0.24, 0.16, 40)
        t.add(cup, T(side * 0.66, 0, 0.42) @ R("Y", 90), tone=0.55, label="cup")
        pad = bm_torus(0.17, 0.065, 40, 10)
        t.add(pad, T(side * 0.56, 0, 0.42) @ R("Y", 90), tone=0.85, smooth=True, label="pad")
    pts = [(0.74, -0.05, 0.36), (0.72, -0.25, 0.22), (0.58, -0.45, 0.12), (0.38, -0.56, 0.08)]
    for a, b in zip(pts[:-1], pts[1:]):
        t.add(bm_capsule(a, b, 0.025, 10, 5), None, tone=0.7, smooth=True, label="boom")
    t.add(bm_sphere(0.07, 16, 8), T(*pts[-1]), tone=1.0, accent=True, smooth=True, label="mic")
    return t


def build_codeninjas():
    t = Target("codeninjas", view=(-16.0, -22.0), note="Teaching station: a laptop with code and block pieces.")
    t.add(bm_box(1.3, 0.9, 0.05, 0.03), T(0, 0, 0.03), tone=0.6, label="base")
    t.add(bm_box(1.1, 0.5, 0.012), T(0, 0.1, 0.06), tone=0.35, weight=0.6, label="keys")
    screen_m = T(0, 0.45, 0.06) @ R("X", 78) @ T(0, 0.42, 0)
    t.add(bm_box(1.3, 0.84, 0.04, 0.03), screen_m, tone=0.55, label="lid")
    t.add(bm_box(1.16, 0.7, 0.01), screen_m @ T(0, 0, 0.026), tone=0.3, pattern="screenlines", label="code")
    blocks = [(0.95, -0.25, 0.08, 0.8), (1.0, -0.1, 0.2, 0.6), (0.9, -0.2, 0.32, 0.9)]
    for i, (x, y, z, tone) in enumerate(blocks):
        t.add(bm_box(0.34, 0.2, 0.11, 0.02), T(x, y, z), tone=tone, label=f"block{i}")
        t.add(bm_box(0.1, 0.06, 0.04, 0.01), T(x - 0.05, y, z + 0.07), tone=tone, label=f"tab{i}")
    t.add(bm_box(0.34, 0.2, 0.11, 0.02), T(-0.95, -0.15, 0.08), tone=0.9, accent=True, label="block_hi")
    return t


def build_roblox():
    t = Target("roblox", view=(-22.0, -30.0), note="An original modular obstacle course (no Roblox assets).")
    t.add(bm_cyl(0.3, 0.3, 0.08, 40), T(-1.0, 0.05, 0.04), tone=0.8, label="spawn")
    steps = [(-0.5, 0.15, 0.3), (-0.02, -0.12, 0.58), (0.46, 0.14, 0.86), (0.92, -0.06, 1.14)]
    for i, (x, y, z) in enumerate(steps):
        t.add(bm_box(0.4, 0.4, 0.14, 0.015), T(x, y, z), tone=0.72 + 0.1 * (i % 2), label=f"step{i}")
        # a slim pillar under each block so the course reads as floating stages
        t.add(bm_box(0.05, 0.05, z - 0.07), T(x, y, (z - 0.07) / 2), tone=0.35, weight=0.5, label=f"pillar{i}")
    # finish flag on the last block
    t.add(bm_box(0.03, 0.03, 0.5), T(1.04, -0.06, 1.46), tone=0.8, label="pole")
    t.add(bm_box(0.26, 0.012, 0.16, 0.005), T(0.9, -0.06, 1.62), tone=1.0, accent=True, label="flag")
    t.add(bm_cyl(0.13, 0.13, 0.035, 28), T(0.46, 0.14, 1.18) @ R("X", 90) @ R("Z", 25), tone=1.0, accent=True, label="coin")
    return t


def build_turntable():
    t = Target("turntable", view=(-38.0, -16.0), note="A turntable: platter, record, tonearm.")
    t.add(bm_box(1.9, 1.4, 0.2, 0.04), T(0, 0, 0.1), tone=0.38, weight=0.7, label="deck")
    t.add(bm_cyl(0.62, 0.62, 0.05, 72), T(-0.25, 0, 0.225), tone=0.5, weight=0.6, label="platter")
    top = bm_cyl(0.58, 0.58, 0.0, 96, cap=True)
    bmesh.ops.delete(top, geom=[f for f in top.faces if f.normal.z < 0], context="FACES")
    t.add(top, T(-0.25, 0, 0.255), tone=0.85, weight=1.3, pattern="grooves", label="record")
    t.add(bm_cyl(0.19, 0.19, 0.012, 48), T(-0.25, 0, 0.262), tone=1.0, accent=True, label="label")
    t.add(bm_cyl(0.025, 0.025, 0.06, 12), T(-0.25, 0, 0.29), tone=1.0, label="spindle")
    t.add(bm_cyl(0.08, 0.09, 0.09, 20), T(0.62, 0.45, 0.245), tone=0.85, label="pivot")
    t.add(bm_capsule((0.62, 0.45, 0.33), (0.3, -0.18, 0.33), 0.024, 10, 5), None, tone=1.0, smooth=True, label="arm")
    t.add(bm_box(0.1, 0.17, 0.05, 0.01), T(0.25, -0.27, 0.31) @ R("Z", 28), tone=1.0, label="headshell")
    for i, x in enumerate((0.55, 0.75)):
        t.add(bm_cyl(0.05, 0.05, 0.05, 16), T(x, -0.5, 0.225), tone=0.9, label=f"knob{i}")
    return t


BUILDERS = {
    "disc": build_disc,
    "studypet": build_studypet,
    "aasha": build_aasha,
    "chromaticity": build_chromaticity,
    "greenshift": build_greenshift,
    "character": None,  # needs the glb path
    "karbon": build_karbon,
    "kal": build_kal,
    "guelph": build_guelph,
    "codeninjas": build_codeninjas,
    "roblox": build_roblox,
    "turntable": build_turntable,
}


# --------------------------------------------------------------------------
# Sampling
# --------------------------------------------------------------------------
def mesh_arrays(obj):
    me = obj.data
    me.calc_loop_triangles()
    nv = len(me.vertices)
    co = np.empty(nv * 3)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    tri = np.empty(len(me.loop_triangles) * 3, dtype=np.int64)
    me.loop_triangles.foreach_get("vertices", tri)
    tri = tri.reshape(-1, 3)
    M = np.array(obj.matrix_world)
    world = co @ M[:3, :3].T + M[:3, 3]
    a, b, c = world[tri[:, 0]], world[tri[:, 1]], world[tri[:, 2]]
    cross = np.cross(b - a, c - a)
    area = 0.5 * np.linalg.norm(cross, axis=1)
    fn = cross / np.maximum(np.linalg.norm(cross, axis=1, keepdims=True), 1e-12)
    vn = np.zeros_like(world)
    for k in range(3):
        np.add.at(vn, tri[:, k], cross)
    vn /= np.maximum(np.linalg.norm(vn, axis=1, keepdims=True), 1e-12)
    return co, world, tri, area, fn, vn


EDGE_FRACTION = 0.3  # share of points placed on feature edges (creases and open boundaries)
EDGE_ANGLE = math.radians(25.0)  # dihedral angle that counts as a crease (catches 3-segment bevels)


def feature_edges(obj, world, tri, fn):
    """Feature edges of a mesh in world space: open boundaries and creases.

    Vertices are welded by position first, so split normals / UV seams do not
    read as boundaries. Returns (a, b, n) arrays: endpoints and an averaged
    normal per edge."""
    if len(tri) == 0:
        return np.zeros((0, 3)), np.zeros((0, 3)), np.zeros((0, 3))
    q = np.round(world * 1e5).astype(np.int64)
    _, weld = np.unique(q, axis=0, return_inverse=True)
    weld = weld.reshape(-1)
    t = weld[tri]
    e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
    raw = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]])
    face = np.tile(np.arange(len(tri)), 3)
    key = np.sort(e, axis=1)
    keep = key[:, 0] != key[:, 1]
    key, raw, face = key[keep], raw[keep], face[keep]
    uniq, inv, counts = np.unique(key, axis=0, return_inverse=True, return_counts=True)
    inv = inv.reshape(-1)
    first = np.full(len(uniq), -1)
    second = np.full(len(uniq), -1)
    order = np.argsort(inv, kind="stable")
    seen = np.zeros(len(uniq), dtype=np.int64)
    for k in order:  # small meshes: a plain loop is fine
        u = inv[k]
        if seen[u] == 0:
            first[u] = k
        elif seen[u] == 1:
            second[u] = k
        seen[u] += 1
    boundary = counts == 1
    has2 = second >= 0
    ang = np.zeros(len(uniq))
    f1 = face[first]
    f2 = np.where(has2, face[np.maximum(second, 0)], f1)
    ang = np.arccos(np.clip((fn[f1] * fn[f2]).sum(axis=1), -1.0, 1.0))
    sharp = boundary | (has2 & (ang > EDGE_ANGLE))
    idx = first[sharp]
    a = world[raw[idx, 0]]
    b = world[raw[idx, 1]]
    n = fn[f1[sharp]] + fn[f2[sharp]]
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    return a, b, n


def sample_target(target, n, rng):
    n_edge = int(n * EDGE_FRACTION)
    pos_a, nrm_a, tone_a, acc_a = sample_surfaces(target, n - n_edge, rng)
    pos_e, nrm_e, tone_e, acc_e = sample_edges(target, n_edge, rng)
    if pos_e is None:  # no feature edges (e.g. all-smooth target): surfaces only
        return sample_surfaces(target, n, rng)
    pos = np.concatenate([pos_a, pos_e])
    nrm = np.concatenate([nrm_a, nrm_e])
    tone = np.concatenate([tone_a, tone_e])
    accent = np.concatenate([acc_a, acc_e])
    perm = rng.permutation(n)
    return pos[perm], nrm[perm], tone[perm], accent[perm]


def sample_edges(target, n, rng):
    segs = []
    for obj in target.objects:
        co, world, tri, area, fn, vn = mesh_arrays(obj)
        a, b, nn = feature_edges(obj, world, tri, fn)
        if len(a) == 0:
            continue
        length = np.linalg.norm(b - a, axis=1) * float(obj["pc_weight"])
        tone = min(1.0, float(obj["pc_tone"]) * 1.2 + 0.08)
        segs.append((a, b, nn, length, tone, bool(obj["pc_accent"])))
    if not segs:
        return None, None, None, None
    A = np.concatenate([s[0] for s in segs])
    B = np.concatenate([s[1] for s in segs])
    NN = np.concatenate([s[2] for s in segs])
    L = np.concatenate([s[3] for s in segs])
    TONE = np.concatenate([np.full(len(s[0]), s[4]) for s in segs])
    ACC = np.concatenate([np.full(len(s[0]), s[5]) for s in segs])
    cdf = np.cumsum(L)
    cdf /= cdf[-1]
    pick = np.searchsorted(cdf, rng.random(n))
    t = rng.random(n)[:, None]
    p = A[pick] + (B[pick] - A[pick]) * t
    p += rng.normal(0.0, 0.0035, size=p.shape)  # a hair of jitter so lines read as stipple
    return p, NN[pick], TONE[pick], ACC[pick]


def sample_surfaces(target, n, rng):
    data = []
    for obj in target.objects:
        co, world, tri, area, fn, vn = mesh_arrays(obj)
        w = area * float(obj["pc_weight"])
        data.append((obj, co, world, tri, w, fn, vn))
    weights = np.concatenate([d[4] for d in data])
    owner = np.concatenate([np.full(len(d[4]), i) for i, d in enumerate(data)])
    local_index = np.concatenate([np.arange(len(d[4])) for d in data])
    cdf = np.cumsum(weights)
    cdf /= cdf[-1]
    pick = np.searchsorted(cdf, rng.random(n))
    u = rng.random(n)
    v = rng.random(n)
    flip = u + v > 1
    u[flip] = 1 - u[flip]
    v[flip] = 1 - v[flip]
    wgt = 1 - u - v
    pos = np.zeros((n, 3))
    nrm = np.zeros((n, 3))
    tone = np.zeros(n)
    accent = np.zeros(n, dtype=bool)
    for oi, (obj, co, world, tri, w, fn, vn) in enumerate(data):
        sel = np.where(owner[pick] == oi)[0]
        if len(sel) == 0:
            continue
        t_idx = local_index[pick[sel]]
        tr = tri[t_idx]
        bw = np.stack([wgt[sel], u[sel], v[sel]], axis=1)
        p = (world[tr] * bw[:, :, None]).sum(axis=1)
        loc = (co[tr] * bw[:, :, None]).sum(axis=1)
        if obj["pc_smooth"]:
            nn = (vn[tr] * bw[:, :, None]).sum(axis=1)
            nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-12)
        else:
            nn = fn[t_idx]
        pos[sel] = p
        nrm[sel] = nn
        pat = obj.get("pc_pattern")
        tone[sel] = pattern_tone(pat, loc, float(obj["pc_tone"])) if pat else float(obj["pc_tone"])
        accent[sel] = bool(obj["pc_accent"])
    return pos, nrm, np.clip(tone, 0, 1), accent


def to_three(p):
    """Blender (x, y, z) Z-up facing -Y  ->  three.js (x, z, -y) Y-up facing +Z."""
    return np.stack([p[:, 0], p[:, 2], -p[:, 1]], axis=1)


def normalize(pos):
    lo, hi = pos.min(axis=0), pos.max(axis=0)
    center = (lo + hi) * 0.5
    half = (hi - lo) * 0.5
    s = 1.0 / max(half.max(), 1e-9)
    return (pos - center) * s, half * s


# --------------------------------------------------------------------------
# Correspondence: sliced optimal transport against a shared reference
# --------------------------------------------------------------------------
def reference_ball(n):
    rng = np.random.default_rng(REFERENCE_SEED)
    pts = []
    while sum(len(p) for p in pts) < n:
        c = rng.uniform(-1, 1, size=(n, 3))
        pts.append(c[np.einsum("ij,ij->i", c, c) <= 1.0])
    ball = np.concatenate(pts)[:n]
    return ball * 0.9


def hilbert_keys(P, bits=10):
    q = np.clip(np.round((P + 1.0) * 0.5 * ((1 << bits) - 1)), 0, (1 << bits) - 1).astype(np.int64)
    X = [q[:, 0].copy(), q[:, 1].copy(), q[:, 2].copy()]
    M = 1 << (bits - 1)
    Q = M
    while Q > 1:
        Pm = Q - 1
        for i in range(3):
            mask = (X[i] & Q) != 0
            if i == 0:
                X[0] = np.where(mask, X[0] ^ Pm, X[0])
            else:
                t = (X[0] ^ X[i]) & Pm
                X0 = np.where(mask, X[0] ^ Pm, X[0] ^ t)
                Xi = np.where(mask, X[i], X[i] ^ t)
                X[0], X[i] = X0, Xi
        Q >>= 1
    X[1] ^= X[0]
    X[2] ^= X[1]
    t = np.zeros_like(X[0])
    Q = M
    while Q > 1:
        t = np.where((X[2] & Q) != 0, t ^ (Q - 1), t)
        Q >>= 1
    for i in range(3):
        X[i] ^= t
    h = np.zeros_like(X[0])
    for b in range(bits - 1, -1, -1):
        for i in range(3):
            h = (h << 1) | ((X[i] >> b) & 1)
    return h


def sliced_match(X, ref, iters=320, seed=3):
    """Return idx so that X[idx[i]] is the partner of ref[i]."""
    rng = np.random.default_rng(seed)
    Y = ref.copy()
    n = len(X)
    delta = np.empty(n)
    for _ in range(iters):
        d = rng.normal(size=3)
        d /= np.linalg.norm(d)
        py = Y @ d
        px = X @ d
        iy = np.argsort(py, kind="stable")
        ix = np.argsort(px, kind="stable")
        delta[iy] = px[ix] - py[iy]
        Y += np.outer(delta, d)
    oy = np.argsort(hilbert_keys(Y), kind="stable")
    ox = np.argsort(hilbert_keys(X), kind="stable")
    idx = np.empty(n, dtype=np.int64)
    idx[oy] = ox
    return idx


# --------------------------------------------------------------------------
# Encoding
# --------------------------------------------------------------------------
def oct_encode(n):
    n = n / np.maximum(np.abs(n).sum(axis=1, keepdims=True), 1e-12)
    x, y, z = n[:, 0], n[:, 1], n[:, 2]
    ox = np.where(z >= 0, x, (1 - np.abs(y)) * np.sign(x + 1e-12))
    oy = np.where(z >= 0, y, (1 - np.abs(x)) * np.sign(y + 1e-12))
    return np.clip(np.round(np.stack([ox, oy], axis=1) * 127), -127, 127).astype(np.int8)


def encode(pos, nrm, tone, accent):
    n = len(pos)
    xi = np.clip(np.round((pos[:, 0] + 1) * 0.5 * 2047), 0, 2047).astype(np.uint32)
    yi = np.clip(np.round((pos[:, 1] + 1) * 0.5 * 2047), 0, 2047).astype(np.uint32)
    zi = np.clip(np.round((pos[:, 2] + 1) * 0.5 * 1023), 0, 1023).astype(np.uint32)
    packed = (xi | (yi << 11) | (zi << 22)).astype("<u4")
    tb = np.clip(np.round(tone * 127), 0, 127).astype(np.uint8) | (accent.astype(np.uint8) << 7)
    oc = oct_encode(nrm).reshape(n, 2)
    # chunks of CHUNK points, each planar; any prefix of chunks is an evenly
    # spread subset (the reference order is random), so low-end devices fetch
    # only the first chunks with one HTTP range request
    out = bytearray()
    for c in range(0, n, CHUNK):
        s = slice(c, c + CHUNK)
        out += packed[s].tobytes() + oc[s].tobytes() + tb[s].tobytes()
    return bytes(out)


# --------------------------------------------------------------------------
# Preview renders (Workbench) for checking the modelling
# --------------------------------------------------------------------------
def render_preview(target, folder):
    scene = bpy.context.scene
    try:
        scene.render.engine = "BLENDER_WORKBENCH"
    except TypeError:
        scene.render.engine = "BLENDER_EEVEE"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "OBJECT"
    scene.render.resolution_x = 640
    scene.render.resolution_y = 480
    for c in bpy.context.scene.collection.children:
        c.hide_render = c is not target.coll
    for o in target.objects:
        g = float(o["pc_tone"])
        o.color = (0.9, 0.62, 0.42, 1) if o["pc_accent"] else (g, g, g, 1)
    pts = np.array([(o.matrix_world @ v.co)[:] for o in target.objects for v in o.data.vertices])
    center = Vector(((pts.min(0) + pts.max(0)) * 0.5).tolist())
    size = float((pts.max(0) - pts.min(0)).max())
    cam_data = bpy.data.cameras.new("cam_" + target.name)
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = size * 1.25
    cam = bpy.data.objects.new("cam_" + target.name, cam_data)
    scene.collection.objects.link(cam)
    pitch, yaw = target.view
    d = Vector((math.sin(math.radians(-yaw)), -math.cos(math.radians(-yaw)), 0))
    d = d * math.cos(math.radians(-pitch)) + Vector((0, 0, math.sin(math.radians(-pitch))))
    cam.location = center + d * size * 3
    cam.rotation_euler = (center - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    world = bpy.data.worlds.get("pv") or bpy.data.worlds.new("pv")
    world.color = (0.1, 0.1, 0.1)
    scene.world = world
    scene.render.filepath = os.path.join(folder, f"pc_{target.name}.png")
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam, do_unlink=True)


# --------------------------------------------------------------------------
def main():
    args = parse_args()
    reset_scene()
    only = set(args["only"].split(",")) if args["only"] else None
    names = [k for k in BUILDERS if only is None or k in only]
    ref = reference_ball(N_POINTS)
    rng = np.random.default_rng(11)
    out_dir = os.path.abspath(args["out"]) if args["out"] else None
    manifest_path = os.path.join(out_dir, "manifest.json") if out_dir else None
    manifest = {
        "version": 2,
        "count": N_POINTS,
        "chunk": CHUNK,
        "format": "chunks of 4096 points, each: u32 pos 11-11-10 | int8x2 oct normal | u8 tone7+accent1",
        "targets": {},
    }
    if manifest_path and os.path.exists(manifest_path):
        with open(manifest_path, "r", encoding="utf-8") as f:
            old = json.load(f)
        if old.get("count") == N_POINTS:
            manifest["targets"].update(old.get("targets", {}))
    for name in names:
        builder = BUILDERS[name]
        target = build_character(os.path.abspath(args["glb"])) if name == "character" else builder()
        pos, nrm, tone, accent = sample_target(target, N_POINTS, rng)
        pos, nrm = to_three(pos), to_three(nrm)
        pos, half = normalize(pos)
        idx = sliced_match(pos, ref)
        pos, nrm, tone, accent = pos[idx], nrm[idx], tone[idx], accent[idx]
        if out_dir:
            os.makedirs(out_dir, exist_ok=True)
            with open(os.path.join(out_dir, f"{name}.bin"), "wb") as f:
                f.write(encode(pos, nrm, tone, accent))
        manifest["targets"][name] = {
            "file": f"{name}.bin",
            "extent": [round(float(x), 4) for x in half],
            "view": {"pitch": target.view[0], "yaw": target.view[1]},
            "accent": int(accent.sum()),
            "note": target.note,
        }
        if args["renders"]:
            os.makedirs(args["renders"], exist_ok=True)
            render_preview(target, args["renders"])
        print(f"[pc] {name}: {N_POINTS} points, extent {manifest['targets'][name]['extent']}, accent {int(accent.sum())}")
    if out_dir:
        with open(manifest_path, "w", encoding="utf-8") as f:
            json.dump(manifest, f, indent=1)
    if args["blend"]:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(args["blend"]), compress=True)


if __name__ == "__main__":
    main()
