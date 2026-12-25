"""
Extruded, bevelled glyphs for the titles that stand on the plate.

  blender --background --factory-startup --python assets-src/blender/stage/build_letters.py -- \
      --out public/models/stage --renders <dir>

Font: Barlow Condensed Black (SIL Open Font License,
assets-src/fonts/BarlowCondensed-OFL.txt). One cut for every word: it is narrow
enough for the longest of them, and how large and how far apart a word's
letters stand is set word by word (src/lib/stage/titles.ts). Only meshes are
shipped, never the font file.

Writes letters.glb. Every glyph is normalised so that the cap height of "H" is
1.0, stands upright with its front face toward the camera (-Y in Blender, +Z in
glTF), has its origin at the left ink edge on the baseline and the middle of
its depth, and stores its ink width in extras.advance. The bevel is taken out
of the outline, not added round it, so the letters are as slim as they were
drawn.
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402

FONT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "fonts", "BarlowCondensed-Black.ttf")
CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-&'.!?"
NAMES = {"-": "dash", "&": "amp", "'": "apos", ".": "dot", "!": "excl", "?": "quest"}
DEPTH = 0.34      # in cap heights
BEVEL = 0.018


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


def build(out, renders):
    lib.reset_scene()
    font = bpy.data.fonts.load(os.path.abspath(FONT))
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
        lib.weigh_normals(obj)
        obj["advance"] = round(x1 - x0, 5)
        obj["char"] = ch
        obj.location = ((i % 10) * 1.3, 0, -(i // 10) * 1.6)
        objs.append(obj)
    print("LETTERS faces", sum(len(o.data.polygons) for o in objs))

    if renders:
        lib.preview_setup((1600, 420))
        x = 0.0
        for ch in "KARBON DIGITAL":
            if ch == " ":
                x += 0.26
                continue
            src = bpy.data.objects["G_" + NAMES.get(ch, ch)]
            o = src.copy()
            bpy.context.scene.collection.objects.link(o)
            o.location = (x, 0, 0)
            x += src["advance"] + 0.09
        for o in objs:
            o.hide_render = True
        cam = lib.preview_setup((1600, 420))
        lib.render_turnaround(cam, renders, "letters", (x / 2, 0, 0.5), x * 1.06, yaws=(0, 28), elev=14, dist=20)
    for o in objs:
        o.location = (0, 0, 0)
    if out:
        lib.export_glb(os.path.join(out, "letters.glb"), objs)


args = parse_args()
build(args["out"], args["renders"])
