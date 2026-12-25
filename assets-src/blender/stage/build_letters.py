"""
Extruded, bevelled glyphs for the titles that stand on the platforms.

  blender --background --factory-startup --python assets-src/blender/stage/build_letters.py -- \
      --out public/models/stage --renders <dir>

Font: Archivo (SIL Open Font License, assets-src/fonts/Archivo-OFL.txt) in
three static cuts of its variable font, weight 900 and width 66, 74 and 86.
A long word gets narrower letters, not smaller ones (src/lib/stage/titles.ts
says which word uses which). Only meshes are shipped, never the font files.

Writes letters-<cut>.glb for each cut. Every glyph is normalised so that the
cap height of "H" is 1.0, stands upright with its front face toward the camera
(-Y in Blender, +Z in glTF), has its origin at the left ink edge on the
baseline and the middle of its depth, and stores its ink width in
extras.advance. The bevel is taken out of the outline, not added round it, so
the letters are as slim as they were drawn.
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402

FONTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "fonts")
CUTS = ("narrow", "mid", "wide")
CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-&'.!?"
NAMES = {"-": "dash", "&": "amp", "'": "apos", ".": "dot", "!": "excl", "?": "quest"}
DEPTH = 0.26      # in cap heights
BEVEL = 0.021


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    out = {"out": None, "renders": None}
    i = 0
    while i < len(argv):
        k = argv[i].lstrip("-")
        if k in out and i + 1 < len(argv):
            out[k] = argv[i + 1]
            i += 2
        else:
            i += 1
    return out


def glyph_mesh(font, ch, scale=1.0, plain=False):
    cu = bpy.data.curves.new("txt", "FONT")
    cu.body = ch
    cu.font = font
    cu.size = scale
    cu.align_x = "LEFT"
    if plain:
        cu.fill_mode = "BOTH"
    else:
        cu.extrude = (DEPTH / 2 - BEVEL)
        cu.bevel_depth = BEVEL
        cu.offset = -BEVEL
        cu.bevel_resolution = 2
        cu.fill_mode = "BOTH"
    cu.resolution_u = 7
    tmp = bpy.data.objects.new("tmp", cu)
    bpy.context.scene.collection.objects.link(tmp)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(dg), depsgraph=dg)
    bpy.data.objects.remove(tmp)
    bpy.data.curves.remove(cu)
    return me


def weigh_normals(obj):
    """the faces stay flat right up to the bevel, which rounds between them"""
    m = obj.modifiers.new("wn", "WEIGHTED_NORMAL")
    m.mode = "FACE_AREA_WITH_ANGLE"
    m.weight = 100
    m.keep_sharp = True
    with bpy.context.temp_override(object=obj, active_object=obj, selected_editable_objects=[obj]):
        bpy.ops.object.modifier_apply(modifier=m.name)


def build(cut, out, renders):
    lib.reset_scene()
    font = bpy.data.fonts.load(os.path.abspath(os.path.join(FONTS, f"Archivo-{cut}.ttf")))
    probe = glyph_mesh(font, "H", plain=True)
    k = 1.0 / max(v.co.y for v in probe.vertices)
    bpy.data.meshes.remove(probe)

    objs = []
    for i, ch in enumerate(CHARS):
        me = glyph_mesh(font, ch, k)
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
        bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=1e-5)
        xs = [v.co.x for v in bm.verts]
        x0, x1 = min(xs), max(xs)
        lib.xform(bm, Matrix.Rotation(math.radians(90), 4, "X") @ Matrix.Translation((-x0, 0, 0)))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        bpy.data.meshes.remove(me)
        obj = lib.to_object("G_" + NAMES.get(ch, ch), bm, "Letter")
        lib.smooth_by_angle(obj, 38)
        weigh_normals(obj)
        obj["advance"] = round(x1 - x0, 5)
        obj["char"] = ch
        obj.location = ((i % 10) * 1.3, 0, -(i // 10) * 1.6)
        objs.append(obj)
    print("LETTERS", cut, "faces", sum(len(o.data.polygons) for o in objs))

    if renders:
        lib.preview_setup((1600, 420))
        x = 0.0
        for ch in {"narrow": "KAL-POLYMERS", "mid": "JOHN NGUYEN", "wide": "KARBON"}[cut]:
            if ch == " ":
                x += 0.30
                continue
            src = bpy.data.objects["G_" + NAMES.get(ch, ch)]
            o = src.copy()
            bpy.context.scene.collection.objects.link(o)
            o.location = (x, 0, 0)
            x += src["advance"] + 0.09
        for o in objs:
            o.hide_render = True
        cam = lib.preview_setup((1600, 420))
        lib.render_turnaround(cam, renders, f"letters-{cut}", (x / 2, 0, 0.5), x * 1.06, yaws=(0, 28), elev=14, dist=20)
    for o in objs:
        o.location = (0, 0, 0)
    if out:
        lib.export_glb(os.path.join(out, f"letters-{cut}.glb"), objs)


args = parse_args()
for c in CUTS:
    build(c, args["out"], args["renders"])
