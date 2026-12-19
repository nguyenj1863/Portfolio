"""
Extruded, bevelled glyphs for the stage's physical typography (the words on the plinth).

  blender --background --factory-startup --python assets-src/blender/stage/build_letters.py -- \
      --out public/models/stage/letters.glb --renders <dir>

Font: Archivo Black (SIL Open Font License, assets-src/fonts/ArchivoBlack-OFL.txt).
Only meshes are shipped, never the font file.

Every glyph is normalised so the cap height of "H" is 1.0, stands upright with
its front face toward the camera (-Y in Blender, +Z in glTF), has its origin
at the left ink edge on the baseline, and stores its ink width in
extras.advance. The runtime sets words by cloning glyphs and spacing them by
advance plus tracking, then scales them to the deck.
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402

FONT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "fonts", "ArchivoBlack-Regular.ttf")
CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-&'.!?"
NAMES = {"-": "dash", "&": "amp", "'": "apos", ".": "dot", "!": "excl", "?": "quest"}
DEPTH = 0.36      # in cap heights
BEVEL = 0.045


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


def glyph_mesh(font, ch, scale=1.0):
    cu = bpy.data.curves.new("txt", "FONT")
    cu.body = ch
    cu.font = font
    cu.size = scale
    cu.align_x = "LEFT"
    cu.extrude = DEPTH / 2 * scale - BEVEL * scale
    cu.bevel_depth = BEVEL * scale
    cu.bevel_resolution = 3
    cu.resolution_u = 5
    cu.fill_mode = "BOTH"
    tmp = bpy.data.objects.new("tmp", cu)
    bpy.context.scene.collection.objects.link(tmp)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(dg), depsgraph=dg)
    bpy.data.objects.remove(tmp)
    bpy.data.curves.remove(cu)
    return me


def main():
    args = parse_args()
    lib.reset_scene()
    font = bpy.data.fonts.load(os.path.abspath(FONT))
    probe = glyph_mesh(font, "H")
    ys = [v.co.y for v in probe.vertices]
    cap = max(ys) - 0.0  # baseline is y = 0
    bpy.data.meshes.remove(probe)
    k = 1.0 / cap
    print("cap height", cap, "scale", k)

    objs = []
    for i, ch in enumerate(CHARS):
        me = glyph_mesh(font, ch, k)
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
        xs = [v.co.x for v in bm.verts]
        x0, x1 = min(xs), max(xs)
        lib.xform(bm, Matrix.Rotation(math.radians(90), 4, "X") @ Matrix.Translation((-x0, 0, 0)))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        bpy.data.meshes.remove(me)
        name = "G_" + NAMES.get(ch, ch)
        obj = lib.to_object(name, bm, "Letter")
        lib.smooth_by_angle(obj, 32)
        obj["advance"] = round(x1 - x0, 5)
        obj["char"] = ch
        obj.location = ((i % 10) * 1.3, 0, -(i // 10) * 1.6)
        objs.append(obj)

    lib.bake_ao(objs, objs, rays=8, dist=0.12)
    for o in objs:
        o.location = (0, 0, 0)
    print("LETTERS faces", sum(len(o.data.polygons) for o in objs))

    if args["out"]:
        lib.export_glb(args["out"])
    if args["renders"]:
        word = "JOHN NGUYEN"
        x = 0.0
        shown = []
        for ch in word:
            if ch == " ":
                x += 0.30
                continue
            src = bpy.data.objects["G_" + NAMES.get(ch, ch)]
            o = src.copy()
            bpy.context.scene.collection.objects.link(o)
            o.location = (x, 0, 0)
            x += src["advance"] + 0.07
            shown.append(o)
        for o in objs:
            o.hide_render = True
        cam = lib.preview_setup((1600, 520))
        lib.render_turnaround(cam, args["renders"], "letters", (x / 2, 0, 0.5), x * 1.08, yaws=(0, 28), elev=14, dist=20)


main()
