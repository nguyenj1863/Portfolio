"""
The matcha set: the homepage's self-making iced matcha, and the finished glass
on the contact scene.

  blender --background --factory-startup --python assets-src/blender/stage/build_matcha.py -- \
      --out public/models/stage/matcha.glb --renders <dir>

Objects (names are the runtime contract, see src/lib/stage/scenes/home.ts):
  glass         fluted tumbler with a thick base; pivot at the centre of its base
  liquid        the drink inside the glass, in the glass's frame; the runtime clips it at the fill level
  surface       a unit disc at z = 0: the drink's top, scaled to the glass and moved by the runtime
  ice_0..ice_4  ice cubes, pivots at their centres
  bowl          chawan with a foot ring and a hand-thrown rim; pivot at the centre of its foot
  froth         whisked matcha in the bowl, in the bowl's frame
  whisk         chasen handle; pivot at the tips of the tines
  whisk_tines   its 72 outer and 36 inner tines and the thread binding, in the handle's frame
  holder        kusenaoshi (whisk stand); pivot at its base
  scoop         chashaku with a node and a curled tip; pivot at its middle
  straw         paper straw, pivot at its lower end
  caddy         natsume (tea caddy) body, open; pivot at the centre of its base
  caddy_lid     its lid; pivot at the centre of the lid's rim (where it sits on the body)
  caddy_powder  the matcha powder inside the caddy, in the caddy's frame
  pitcher       small milk jug with a pulled spout and a handle; pivot at the centre of its base;
                extras.spout is the spout's lip in the jug's frame (glTF axes, Y up)
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402

SEG = 168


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


# ---------------------------------------------------------------------------
# glass and drink
# ---------------------------------------------------------------------------
OUT_R0, OUT_R1, H = 0.257, 0.3, 0.95      # outer wall radius at z 0.04 and at the rim
IN_R0, IN_R1 = 0.247, 0.289               # inner wall radius at z 0.115 and at z 0.95
FILL = 0.83


def outer_r(z):
    return OUT_R0 + (z - 0.04) * (OUT_R1 - OUT_R0) / (H - 0.04)


def inner_r(z):
    return IN_R0 + (z - 0.115) * (IN_R1 - IN_R0) / (0.95 - 0.115)


def build_glass():
    wall = lib.densify([(OUT_R0, 0.04), (OUT_R1, H)], 0.03)
    inner = lib.densify([(IN_R1, 0.95), (IN_R0, 0.115)], 0.05)
    prof = [(0.0, 0.016), (0.12, 0.012), (0.2, 0.006), (0.232, 0.0), (0.248, 0.006), (0.255, 0.02)]
    prof += wall
    prof += [(0.3015, 0.956), (0.299, 0.962), (0.294, 0.963), (0.29, 0.957)]
    prof += inner
    prof += [(0.24, 0.1), (0.2, 0.094), (0.1, 0.091), (0.0, 0.09)]
    bm = lib.lathe(prof, SEG)
    # vertical flutes on the lower outer wall, fading out toward the middle
    for v in bm.verts:
        r = math.hypot(v.co.x, v.co.y)
        z = v.co.z
        if z < 0.03 or z > 0.52 or abs(r - outer_r(z)) > 0.004:
            continue
        a = math.atan2(v.co.y, v.co.x)
        w = min(1.0, (z - 0.03) / 0.05) * (1.0 - max(0.0, min(1.0, (z - 0.4) / 0.12)))
        k = 1.0 + 0.011 * w * math.cos(28 * a)
        v.co.x *= k
        v.co.y *= k
    obj = lib.to_object("glass", bm, "GlassMat")
    lib.smooth_by_angle(obj, 50)
    return obj


def build_liquid():
    top = FILL
    prof = [(0.0, 0.098), (0.12, 0.099), (0.21, 0.101), (0.236, 0.106), (inner_r(0.12) - 0.005, 0.12)]
    prof += lib.densify([(inner_r(0.12) - 0.005, 0.12), (inner_r(top) - 0.005, top)], 0.04)[1:]
    prof += [(0.2, top), (0.1, top), (0.0, top)]
    obj = lib.to_object("liquid", lib.lathe(prof, 128), "Milk")
    lib.smooth_by_angle(obj, 40)
    return obj


def build_surface():
    prof = [(0.0, 0.0), (0.25, 0.0), (0.5, 0.0), (0.75, 0.0), (1.0, 0.0)]
    bm = lib.lathe(prof, 96)
    for f in bm.faces:
        if f.normal.z < 0:
            f.normal_flip()
    obj = lib.to_object("surface", bm, "Matcha")
    return obj


def build_ice(i, size, seed):
    sx, sy, sz = size * (0.92 + 0.1 * ((seed * 37) % 7) / 6), size * (0.9 + 0.12 * ((seed * 53) % 5) / 4), size
    bm = lib.round_box(sx, sy, sz, 0.016, seg=3)
    # flat faces, softened edges, and a slight lean so no two cubes are alike
    lean = Matrix.Shear("XY", 4, (0.05 * ((seed % 3) - 1), 0.04 * ((seed % 5) - 2) / 2))
    lib.xform(bm, lean)
    for v in bm.verts:
        v.co += Vector((lib.vnoise((v.co.x * 9, v.co.y * 9, v.co.z * 9), seed),
                        lib.vnoise((v.co.y * 9, v.co.z * 9, v.co.x * 9), seed + 1),
                        lib.vnoise((v.co.z * 9, v.co.x * 9, v.co.y * 9), seed + 2))) * 0.004
    obj = lib.to_object(f"ice_{i}", bm, "Ice")
    lib.smooth_by_angle(obj, 38)
    return obj


# ---------------------------------------------------------------------------
# bowl, froth, whisk, holder, scoop, straw
# ---------------------------------------------------------------------------
BOWL = [
    (0.0, 0.014), (0.07, 0.014), (0.074, 0.006), (0.08, 0.0), (0.098, 0.0), (0.103, 0.008), (0.104, 0.03),
    (0.12, 0.036), (0.16, 0.05), (0.2, 0.08), (0.228, 0.125), (0.243, 0.18), (0.248, 0.23), (0.249, 0.252),
    (0.246, 0.259), (0.24, 0.26), (0.235, 0.255), (0.236, 0.235), (0.231, 0.18), (0.215, 0.125), (0.185, 0.085),
    (0.14, 0.062), (0.07, 0.054), (0.0, 0.052),
]


def bowl_inner_r(z):
    pts = [(0.236, 0.235), (0.231, 0.18), (0.215, 0.125), (0.185, 0.085), (0.14, 0.062)]
    for (r0, z0), (r1, z1) in zip(pts, pts[1:]):
        if z1 <= z <= z0:
            t = (z - z0) / (z1 - z0)
            return r0 + (r1 - r0) * t
    return 0.2


def build_bowl():
    bm = lib.lathe(lib.densify(BOWL, 0.02), 128)
    # hand-thrown: the rim wanders a little in height and the body in radius
    for v in bm.verts:
        a = math.atan2(v.co.y, v.co.x)
        n = lib.vnoise((math.cos(a) * 2.2, math.sin(a) * 2.2, v.co.z * 3.0), seed=4)
        if v.co.z > 0.2:
            v.co.z += n * 0.007 * min(1.0, (v.co.z - 0.2) / 0.05)
        k = 1.0 + n * 0.01 * min(1.0, v.co.z / 0.1)
        v.co.x *= k
        v.co.y *= k
    obj = lib.to_object("bowl", bm, "Ceramic")
    lib.smooth_by_angle(obj, 45)
    return obj


def build_froth():
    z = 0.19
    r = bowl_inner_r(z) - 0.003
    prof = [(0.0, z + 0.007), (r * 0.3, z + 0.0065), (r * 0.6, z + 0.005), (r * 0.85, z + 0.002), (r, z - 0.002)]
    bm = lib.lathe(prof, 96)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1, use_grid_fill=True)
    lib.displace(bm, 0.0025, 0.012, seed=9, along_normal=False)
    for f in bm.faces:
        if f.normal.z < 0:
            f.normal_flip()
    obj = lib.to_object("froth", bm, "Matcha")
    return obj


def tine(path_rz, angle, width, thick, samples=26):
    ca, sa = math.cos(angle), math.sin(angle)
    pts = [Vector((r * ca, r * sa, z)) for (r, z) in path_rz]
    pts = lib.catmull(pts, samples)
    prof = [(-width / 2, -thick / 2), (width / 2, -thick / 2), (width / 2, thick / 2), (-width / 2, thick / 2)]
    radial = Vector((ca, sa, 0.0))
    bm, _ = lib.sweep(pts, prof, up_fn=lambda i, p: radial)
    return bm


def build_whisk():
    handle = [(0.0, 0.43), (0.022, 0.43), (0.028, 0.427), (0.0305, 0.42), (0.0305, 0.366), (0.0322, 0.36),
              (0.0305, 0.354), (0.0305, 0.262), (0.029, 0.252), (0.0, 0.25)]
    obj = lib.to_object("whisk", lib.lathe(handle, 48), "Bamboo")
    binding = lib.torus(0.05, 0.0042, seg=72, rseg=10)
    lib.xform(binding, Matrix.Translation((0, 0, 0.208)))
    pieces = []
    outer = [(0.027, 0.256), (0.046, 0.2), (0.07, 0.13), (0.087, 0.065), (0.091, 0.022), (0.082, 0.002), (0.067, 0.012)]
    for k in range(72):
        a = 2 * math.pi * k / 72
        pieces.append(tine(outer, a, 0.0062, 0.0016))
    inner = [(0.02, 0.256), (0.028, 0.19), (0.032, 0.12), (0.031, 0.07), (0.026, 0.05)]
    for k in range(36):
        a = 2 * math.pi * (k + 0.5) / 36
        pieces.append(tine(inner, a, 0.0058, 0.0016, samples=16))
    pieces.append(binding)
    tines = lib.to_object("whisk_tines", lib.bm_merge(pieces), "Bamboo")
    lib.smooth_by_angle(obj, 50)
    lib.smooth_by_angle(tines, 50)
    return [obj, tines]


def build_holder():
    prof = [(0.0, 0.0), (0.085, 0.0), (0.092, 0.008), (0.088, 0.04), (0.07, 0.1), (0.058, 0.16), (0.055, 0.2),
            (0.062, 0.225), (0.076, 0.245), (0.081, 0.265), (0.072, 0.285), (0.045, 0.298), (0.0, 0.302)]
    obj = lib.to_object("holder", lib.lathe(lib.densify(prof, 0.02), 96), "Glaze")
    lib.smooth_by_angle(obj, 45)
    return obj


def build_scoop():
    n = 60
    pts, scales = [], []
    for i in range(n):
        t = i / (n - 1)
        x = -0.19 + 0.38 * t
        z = 0.012 * math.sin(math.pi * t)
        if t > 0.8:
            u = (t - 0.8) / 0.2
            z += 0.03 * u * u
        pts.append(Vector((x, 0.0, z)))
        node = math.exp(-((t - 0.46) / 0.025) ** 2) * 0.16
        width = (0.62 + 0.38 * min(1.0, t / 0.6)) * (1.0 + node)
        cup = max(0.0, min(1.0, (t - 0.74) / 0.16))
        cup = cup * cup * (3 - 2 * cup)
        scales.append((width * (1.0 + 0.12 * cup), (1.0 + node * 1.5) * (1.0 + 1.6 * cup)))
    prof = [(-0.0135, 0.0024), (-0.0092, -0.0006), (0.0, -0.002), (0.0092, -0.0006), (0.0135, 0.0024),
            (0.0092, 0.0036), (0.0, 0.0016), (-0.0092, 0.0036)]
    bm, _ = lib.sweep(pts, prof, up_fn=lambda i, p: (0, 0, 1), scales=scales)
    obj = lib.to_object("scoop", bm, "Bamboo")
    lib.smooth_by_angle(obj, 40)
    return obj


def build_straw():
    prof = [(0.0146, 0.0), (0.0172, 0.0), (0.0172, 0.4), (0.0172, 0.8), (0.0146, 0.8), (0.0146, 0.4), (0.0146, 0.0)]
    bm = lib.lathe(prof, 32)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    obj = lib.to_object("straw", bm, "Glaze")
    lib.smooth_by_angle(obj, 50)
    return obj


def build_caddy():
    body = [(0.0, 0.0), (0.07, 0.0), (0.079, 0.003), (0.084, 0.012), (0.086, 0.03), (0.086, 0.088), (0.084, 0.097),
            (0.0815, 0.1), (0.0795, 0.1), (0.0795, 0.012), (0.0, 0.012)]
    body = lib.densify(body, 0.015)
    obj = lib.to_object("caddy", lib.lathe(body, 128), "Ceramic")
    lib.smooth_by_angle(obj, 40)
    lid = [(0.0, 0.0365), (0.05, 0.035), (0.072, 0.03), (0.0855, 0.02), (0.089, 0.008), (0.089, -0.004), (0.0865, -0.006),
           (0.084, -0.004), (0.084, 0.018), (0.07, 0.027), (0.0, 0.03)]
    lid_obj = lib.to_object("caddy_lid", lib.lathe(lib.densify(lid, 0.012), 128), "Ceramic")
    lid_obj.location.z = 0.1
    lib.smooth_by_angle(lid_obj, 40)
    # powder: a soft heap filling the caddy most of the way up
    prof = [(0.0, 0.082), (0.03, 0.08), (0.055, 0.075), (0.072, 0.07), (0.078, 0.068)]
    bm = lib.lathe(prof, 72)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1, use_grid_fill=True)
    lib.displace(bm, 0.003, 0.015, seed=21, along_normal=False)
    for f in bm.faces:
        if f.normal.z < 0:
            f.normal_flip()
    powder = lib.to_object("caddy_powder", bm, "Matcha")
    return [obj, lid_obj, powder]


def build_pitcher():
    outer = [(0.0, 0.0), (0.062, 0.0), (0.07, 0.004), (0.076, 0.014), (0.083, 0.045), (0.084, 0.07), (0.079, 0.105),
             (0.071, 0.135), (0.069, 0.152), (0.072, 0.168), (0.075, 0.176)]
    inner = [(0.0695, 0.176), (0.066, 0.167), (0.064, 0.152), (0.066, 0.135), (0.0735, 0.105), (0.078, 0.07),
             (0.077, 0.045), (0.07, 0.016), (0.06, 0.009), (0.0, 0.009)]
    prof = lib.densify(outer, 0.012) + [(0.0725, 0.1785)] + lib.densify(inner, 0.015)
    bm = lib.lathe(prof, 128)
    # pull a spout out of the rim toward +X
    for v in bm.verts:
        a = math.atan2(v.co.y, v.co.x)
        if v.co.z < 0.118 or abs(a) > 0.75:
            continue
        w = (math.cos(a / 0.75 * math.pi / 2)) ** 2
        u = ((v.co.z - 0.118) / 0.06) ** 2
        r = math.hypot(v.co.x, v.co.y)
        k = (r + 0.036 * w * u) / max(r, 1e-6)
        v.co.x *= k
        v.co.y *= k
        v.co.z += 0.012 * w * u
    # pinch the spout into a lip: draw the sides of the spout together a little
    for v in bm.verts:
        a = math.atan2(v.co.y, v.co.x)
        if v.co.z < 0.13 or abs(a) > 0.75 or abs(a) < 0.05:
            continue
        w = math.sin(abs(a) / 0.75 * math.pi)
        u = (v.co.z - 0.13) / 0.06
        v.co.y -= math.copysign(0.006 * w * u, v.co.y)
    obj = lib.to_object("pitcher", bm, "Glaze")
    handle = lib.catmull([Vector((-0.07, 0, 0.152)), Vector((-0.112, 0, 0.142)), Vector((-0.128, 0, 0.1)),
                          Vector((-0.112, 0, 0.055)), Vector((-0.076, 0, 0.04))], 36)
    hb, _ = lib.sweep(handle, [(0.011 * math.cos(t), 0.0065 * math.sin(t)) for t in [2 * math.pi * i / 16 for i in range(16)]],
                      up_fn=lambda i, p: (0, 1, 0))
    lib.add_part(obj, hb, "Glaze")
    lib.smooth_by_angle(obj, 45)
    tip = max((v.co for v in obj.data.vertices), key=lambda c: c.x)
    obj["spout"] = [round(tip.x, 4), round(tip.z, 4), round(-tip.y, 4)]
    return obj


def by_name(objs, name):
    return next(o for o in objs if o.name == name)


def paint_tones(by):
    # whisk: the thread binding is dark, the handle a little darker than the split tines
    def whisk(co, n):
        r = math.hypot(co.x, co.y)
        if abs(co.z - 0.208) < 0.0075 and abs(r - 0.05) < 0.0075:
            return 0.22
        return 0.86 if co.z > 0.25 else 1.0
    lib.paint_tone(by["whisk_tines"], whisk)
    # bowl: unglazed clay foot, darker glaze outside, a pale well inside
    def bowl(co, n):
        r = math.hypot(co.x, co.y)
        if co.z < 0.034:
            return 0.62
        if co.z < 0.2 and r < bowl_inner_r(max(0.062, min(0.235, co.z))) + 0.001 and n.z > -0.2:
            return 1.0
        return 0.72
    lib.paint_tone(by["bowl"], bowl)
    # caddy: lacquered body, a lighter band where the lid meets it
    lib.paint_tone(by["caddy"], lambda co, n: 0.9 if co.z > 0.086 else 0.62)
    lib.paint_tone(by["caddy_lid"], lambda co, n: 0.62)
    # scoop: the node is darker
    lib.paint_tone(by["scoop"], lambda co, n: 0.7 if abs(co.x - (-0.19 + 0.38 * 0.46)) < 0.012 else 1.0)


def main():
    args = parse_args()
    lib.reset_scene()
    objs = [build_glass(), build_liquid(), build_surface()]
    for i, (s, seed) in enumerate([(0.165, 3), (0.155, 5), (0.145, 8), (0.135, 11), (0.125, 14)]):
        objs.append(build_ice(i, s, seed))
    objs += [build_bowl(), build_froth()] + build_whisk() + [build_holder(), build_scoop(), build_straw()]
    objs += build_caddy()
    objs.append(build_pitcher())
    for o in objs:
        if o.name in ("bowl", "holder", "scoop", "froth", "caddy", "caddy_lid", "pitcher") or o.name.startswith("ice_"):
            lib.bake_ao([o], [o], rays=16, dist=0.06)
        if o.name == "whisk_tines":
            lib.bake_ao([o], [o, by_name(objs, "whisk")], rays=16, dist=0.05)
    paint_tones({o.name: o for o in objs})
    for o in objs:
        print("PART", o.name, len(o.data.vertices), "verts", len(o.data.polygons), "faces")
    if args["out"]:
        lib.export_objects(args["out"], objs)
    if args["renders"]:
        show = [o for o in objs if o.name in ("caddy", "caddy_lid", "pitcher", "whisk", "scoop")]
        lib.render_object_sheet(show, args["renders"], "matcha", res=(700, 700), elev=16, yaws=(0, 50))


main()
