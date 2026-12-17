"""
John, the studio character.

  blender --background --factory-startup --python assets-src/blender/studio/build_character.py -- \
      --out public/models/studio/john.glb --blend assets-src/blender/studio/john.blend --renders <dir>

What it builds
--------------
* A sculpted head (quad sphere, locally refined around the face) with a nose,
  cheeks, brow and occiput shaped by smooth displacement fields.
* Dimensional face features that sit on the skin: eyes (domed, with two
  highlights), brows and mouth. Each is its own mesh whose expressions are
  morph targets (blink, relaxed arcs, happy, gaze, brow and mouth shapes), so
  the runtime blends expressions continuously.
* Layered hair: a cap plus swept, tapered clumps that hug the skull, with
  fringe, sides, back and crown spikes; tips are weighted to spring bones.
* Headphones from real parts: padded band, metal sliders, hinge blocks, yokes,
  pivot pins, oval shells, cap plates, trim rings and leather cushions.
* A collared short-sleeve shirt (seams, waist folds, hem, placket, buttons),
  a crossbody strap with a buckle and a small sling bag, pants and sneakers.
* Arms and hands built from capsules and voxel-remeshed into one smooth skin,
  with a thumb, an index finger and three fingers that curl together.
* A deform armature (A-pose rest) with weights computed from distances to bone
  segments, spring bones for hair, cup bones for lifting an ear cup, and
  sockets (empties) for props, the cable and the camera.
* Baked ambient occlusion in a point colour attribute "AO".

Proportions follow the base model sheet: about 2.5 heads (head 1.0H, torso
0.8H, legs 0.7H) with H = 0.4, so John is 1.0 tall. Identity follows the
original illustration: black messy hair, over-ear headphones, white collared
shirt, dark diagonal strap, friendly face.
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402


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


def smoothstep(e0, e1, x):
    if e0 == e1:
        return 1.0 if x >= e1 else 0.0
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def gauss(x, s):
    return math.exp(-(x / s) ** 2)


def adiff(a, b):
    return (a - b + 180.0) % 360.0 - 180.0


def direction(az, el):
    a, e = math.radians(az), math.radians(el)
    return Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))


def az_el(d):
    d = d.normalized()
    return math.degrees(math.atan2(d.x, -d.y)), math.degrees(math.asin(max(-1.0, min(1.0, d.z))))


# --------------------------------------------------------------------------
# Head
# --------------------------------------------------------------------------
HEAD_C = Vector((0.0, 0.010, 0.790))
HEAD_R = (0.205, 0.189, 0.196)
NOSE_EL = -11.0


def nose_disp(az, el):
    """A small rounded button nose with a soft bridge."""
    de = el - NOSE_EL
    q = (az / 4.6) ** 2 + (de / (5.6 if de > 0 else 4.4)) ** 2
    ball = 0.0098 * max(0.0, 1.0 - q) ** 1.6
    bridge = 0.0022 * gauss(az, 3.2) * gauss(el - (NOSE_EL + 6), 5.0)
    return ball + bridge


def head_radius(d):
    dx, dy, dz = d.x, d.y, d.z
    rx, ry, rz = HEAD_R
    r = 1.0 / math.sqrt((dx / rx) ** 2 + (dy / ry) ** 2 + (dz / rz) ** 2)
    az, el = az_el(d)
    front = -dy
    disp = 0.0
    disp -= 0.010 * smoothstep(0.55, 0.98, front) * gauss(el + 6, 42)          # flatter face plane
    for s in (-1, 1):
        disp += 0.017 * gauss(adiff(az, s * 41), 24) * gauss(el + 26, 18)      # round low cheeks
        disp -= 0.0024 * gauss(adiff(az, s * 24), 8.5) * gauss(el + 3, 8.5)    # soft eye sockets
    disp += 0.0045 * gauss(az, 15) * gauss(el + 28, 9)                          # mouth area
    disp += 0.0040 * gauss(az, 20) * gauss(el + 50, 10)                         # chin
    disp += 0.0070 * gauss(az, 34) * gauss(el - 30, 22)                         # forehead
    disp += 0.0120 * gauss(adiff(az, 180), 46) * gauss(el - 6, 34)              # occiput
    disp -= 0.0080 * smoothstep(-40, -80, el) * (1 - 0.6 * gauss(az, 30))       # tuck the underside
    disp += nose_disp(az, el)
    return r + disp


def head_point(az, el, off=0.0):
    d = direction(az, el)
    return HEAD_C + d * (head_radius(d) + off)


def build_head():
    bm = lib.quad_sphere(1.0, 5)
    # refine twice around the face so the nose, lids and mouth area stay smooth
    for (az_lim, el_lo, el_hi) in ((72, -68, 46), (34, -46, 16)):
        sel = []
        for e in bm.edges:
            mid = (e.verts[0].co + e.verts[1].co) * 0.5
            az, el = az_el(mid)
            if abs(az) < az_lim and el_lo < el < el_hi and mid.y < 0:
                sel.append(e)
        bmesh.ops.subdivide_edges(bm, edges=sel, cuts=1, use_grid_fill=True)
        for v in bm.verts:
            v.co = v.co.normalized()
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    for v in bm.verts:
        d = v.co.normalized()
        v.co = HEAD_C + d * head_radius(d)
    head = lib.to_object("Head", bm, "Skin")

    # neck and ears join the head mesh
    neck = lib.to_object("Neck", lib.capsule((0, 0.014, 0.548), (0, 0.016, 0.668), 0.047, 0.046, 24, 8), "Skin")
    ears = []
    for s in (-1, 1):
        bm = lib.uv_sphere(1.0, 20, 12)
        lib.xform(bm, Matrix.Diagonal((0.012, 0.024, 0.032, 1)))
        lib.xform(bm, Matrix.Translation((s * 0.203, 0.020, 0.784)) @ Matrix.Rotation(math.radians(s * -8), 4, "Z"))
        ears.append(lib.to_object("Ear", bm, "Skin"))
    return head, neck, ears


class Surface:
    """Ray-cast helper that drapes 2D feature shapes onto the head."""

    def __init__(self, obj):
        dg = bpy.context.evaluated_depsgraph_get()
        self.tree = BVHTree.FromObject(obj, dg)

    def frame(self, az, el):
        origin = head_point(az, el, 0.05)
        d = direction(az, el)
        hit, n, _, _ = self.tree.ray_cast(origin, -d, 0.2)
        n = n.normalized()
        tu = Vector((0, 0, 1)).cross(n)
        tu.normalize()
        tv = n.cross(tu).normalized()
        return hit, n, tu, tv

    def place(self, fr, u, v, off):
        a, n, tu, tv = fr
        p = a + tu * u + tv * v
        hit, nn, _, _ = self.tree.ray_cast(p + n * 0.04, -n, 0.12)
        if hit is None:
            return p + n * off
        return hit + nn.normalized() * off


def disc_grid(rings, segs):
    """Unit disc: list of (x, y, rho) plus faces (indices)."""
    pts = [(0.0, 0.0, 0.0)]
    for r in range(1, rings + 1):
        rho = r / rings
        for k in range(segs):
            a = 2 * math.pi * k / segs
            pts.append((rho * math.cos(a), rho * math.sin(a), rho))
    faces = []
    for k in range(segs):
        faces.append((0, 1 + k, 1 + (k + 1) % segs))
    for r in range(1, rings):
        b0 = 1 + (r - 1) * segs
        b1 = 1 + r * segs
        for k in range(segs):
            faces.append((b0 + k, b1 + k, b1 + (k + 1) % segs, b0 + (k + 1) % segs))
    return pts, faces


def feature_mesh(name, parts, shapes, mats):
    """parts: list of (disc_pts, faces, material index); shapes: {key: [positions per part]}.

    Every shape lists vertex positions for every part in the same order, so the
    shapes become morph targets of one mesh.
    """
    verts, faces, fmat = [], [], []
    for pi, (pts, fcs, mi) in enumerate(parts):
        base = len(verts)
        verts.extend(shapes["Basis"][pi])
        for f in fcs:
            faces.append(tuple(base + i for i in f))
            fmat.append(mi)
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.update()
    for p, mi in zip(me.polygons, fmat):
        p.material_index = mi
        p.use_smooth = True
    for m in mats:
        me.materials.append(lib.material(m))
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    obj.shape_key_add(name="Basis", from_mix=False)
    for key, per_part in shapes.items():
        if key == "Basis":
            continue
        kb = obj.shape_key_add(name=key, from_mix=False)
        kb.value = 0.0
        flat = [p for part in per_part for p in part]
        for i, p in enumerate(flat):
            kb.data[i].co = p
    # face normals point out of the head
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    flip = []
    for f in bm.faces:
        c = f.calc_center_median()
        if f.normal.dot(c - HEAD_C) < 0:
            flip.append(f)
    if flip:
        bmesh.ops.reverse_faces(bm, faces=flip)
    bm.to_mesh(me)
    bm.free()
    return obj


def build_eye(surf, side):
    """side +1 = his left (+X). Shapes are authored in screen terms (u right, v up)."""
    tag = "L" if side > 0 else "R"
    fr = surf.frame(side * 24.0, -3.5)
    W, H = 0.0205, 0.0270  # half sizes
    pts, faces = disc_grid(7, 28)
    hp1, hf1 = disc_grid(3, 16)
    hp2, hf2 = disc_grid(2, 12)
    outer = 1.0 if side > 0 else -1.0  # +u is the outer corner for the left eye

    def eye_open(x, y, rho, scale=1.0):
        return x * W * scale, y * H * scale * (1.0 + 0.07 * y), 0.0014 + 0.0042 * (1 - rho * rho)

    def eye_line(x, y, rho, k, c0, thick, lash=0.0, width=1.04):
        xo = x * outer
        c = c0 + k * (1 - x * x)
        if lash:
            c += lash * smoothstep(0.62, 1.0, xo) ** 2
        t = thick + 0.0015 * (1 - x * x)
        return x * W * width, c + y * t, 0.0016 + 0.0013 * (1 - rho * rho)

    shapes = {
        "Basis": lambda x, y, r: eye_open(x, y, r),
        "blink": lambda x, y, r: eye_line(x, y, r, -0.0035, -0.0040, 0.0011),
        "closed": lambda x, y, r: eye_line(x, y, r, -0.0105, 0.0010, 0.0014, lash=0.0055, width=1.10),
        "happy": lambda x, y, r: eye_line(x, y, r, 0.0105, -0.0060, 0.0015, width=1.06),
        "wide": lambda x, y, r: eye_open(x, y, r, 1.13),
    }
    looks = {"look_right": (0.0075, 0.0), "look_left": (-0.0075, 0.0), "look_up": (0.0, 0.0055), "look_down": (0.0, -0.0050)}

    def hi(px, py, rad, cx, cy, hidden):
        if hidden:
            return cx, cy, -0.0030
        return cx + px * rad, cy + py * rad * 1.15, 0.0014 + 0.0042 + 0.0009

    out = {}
    for key, fn in list(shapes.items()) + [(k, None) for k in looks]:
        du, dv = looks.get(key, (0.0, 0.0))
        f = fn or shapes["Basis"]
        hidden = key in ("blink", "closed", "happy")
        part_eye = []
        for (x, y, rho) in pts:
            u, v, off = f(x, y, rho)
            part_eye.append(surf.place(fr, u + du, v + dv, off))
        part_h1 = []
        for (x, y, rho) in hp1:
            u, v, off = hi(x, y, 0.0058, -0.0080 + du * 0.6, 0.0118 + dv * 0.6, hidden)
            part_h1.append(surf.place(fr, u, v, off))
        part_h2 = []
        for (x, y, rho) in hp2:
            u, v, off = hi(x, y, 0.0026, 0.0068 + du * 0.6, -0.0118 + dv * 0.6, hidden)
            part_h2.append(surf.place(fr, u, v, off))
        out[key] = [part_eye, part_h1, part_h2]
    parts = [(pts, faces, 0), (hp1, hf1, 1), (hp2, hf2, 1)]
    return feature_mesh("Eye_" + tag, parts, out, ["Eye", "EyeHi"])


def build_brow(surf, side):
    tag = "L" if side > 0 else "R"
    fr = surf.frame(side * 24.5, 13.5)
    pts, faces = disc_grid(4, 28)
    inner = -1.0 if side > 0 else 1.0  # +u is outer for the left brow

    def brow(x, y, rho, lift=0.0, arch=0.0072, tilt=0.0):
        xi = x * inner  # 1 at the inner end
        c = arch * (1 - x * x) - 0.0026 * xi + lift + tilt * (xi + 1) * 0.5
        t = (0.0046 * max(0.0, 1 - x * x) ** 0.32 + 0.0016) * (1 + 0.20 * xi)
        return x * 0.0235, c + y * t, 0.0012 + 0.0026 * (1 - y * y) * max(0.0, 1 - x * x) ** 0.3

    shapes = {
        "Basis": lambda x, y, r: brow(x, y, r),
        "up": lambda x, y, r: brow(x, y, r, lift=0.0075, arch=0.0092),
        "down": lambda x, y, r: brow(x, y, r, lift=-0.0045, arch=0.0045),
        "angry": lambda x, y, r: brow(x, y, r, lift=0.0010, arch=0.0050, tilt=-0.0085),
        "sad": lambda x, y, r: brow(x, y, r, lift=0.0005, arch=0.0040, tilt=0.0080),
    }
    out = {k: [[surf.place(fr, *fn(x, y, rho)[:2], fn(x, y, rho)[2]) for (x, y, rho) in pts]] for k, fn in shapes.items()}
    return feature_mesh("Brow_" + tag, [(pts, faces, 0)], out, ["Brow"])


def build_mouth(surf):
    fr = surf.frame(0.0, -25.0)
    pts, faces = disc_grid(4, 32)
    lp, lf = disc_grid(2, 16)

    def line(x, y, width, c0, k, t0, t1, dimple=0.0):
        c = c0 - k * (1 - x * x)
        if dimple:
            c += dimple * smoothstep(0.82, 1.0, abs(x)) ** 2
        return x * width, c + y * (t0 + t1 * (1 - x * x)), 0.0009

    def opened(x, y, width, up_k, up0, lo_k, lo0):
        upper = up0 - up_k * (1 - x * x)
        lower = lo0 - lo_k * max(0.0, 1 - x * x) ** 0.8
        return x * width, (upper + lower) * 0.5 + y * (upper - lower) * 0.5, 0.0009

    shapes = {
        "Basis": lambda x, y: line(x, y, 0.0265, 0.0010, 0.0078, 0.0016, 0.0011, dimple=0.0022),
        "open": lambda x, y: opened(x, y, 0.0235, 0.0024, 0.0016, 0.0205, -0.0012),
        "o": lambda x, y: (x * 0.0085, -0.0055 + y * 0.0098, 0.0009),
        "flat": lambda x, y: line(x, y, 0.0200, -0.0020, 0.0, 0.0015, 0.0003),
        "grin": lambda x, y: opened(x, y, 0.0290, 0.0060, 0.0016, 0.0150, -0.0010),
        "frown": lambda x, y: line(x, y, 0.0195, -0.0050, -0.0062, 0.0015, 0.0008),
    }

    def lip(x, y, key):
        if key in ("open", "o", "grin"):
            return 0.0, -0.016, -0.003
        return x * 0.0072, -0.0215 - 0.0012 * (1 - x * x) + y * 0.0010, 0.0008

    out = {}
    for key, fn in shapes.items():
        a = [surf.place(fr, *fn(x, y)[:2], fn(x, y)[2]) for (x, y, rho) in pts]
        b = [surf.place(fr, *lip(x, y, key)[:2], lip(x, y, key)[2]) for (x, y, rho) in lp]
        out[key] = [a, b]
    return feature_mesh("Mouth", [(pts, faces, 0), (lp, lf, 0)], out, ["Mouth"])


# --------------------------------------------------------------------------
# Hair
# --------------------------------------------------------------------------
def hairline(az):
    c = math.cos(math.radians(az))
    if c >= 0:
        return 14.0 + (46.0 - 14.0) * c ** 1.4
    return 14.0 + (-22.0 - 14.0) * (-c) ** 0.8


def lens_profile(n=14, pinch=0.65, thick=0.5):
    out = []
    for k in range(n):
        a = 2 * math.pi * k / n
        c, s = math.cos(a), math.sin(a)
        x = math.copysign(abs(c) ** pinch, c)
        out.append((x, s * thick))
    return out


def clump(ctrl, width, thickness, offsets, samples=16, taper=1.35, belly=0.25, lift_tip=0.0):
    """Swept hair clump hugging the head. ctrl: [(az, el), ...]; offsets: per control point."""
    raw = [direction(a, e) for a, e in ctrl]
    dirs = lib.catmull(raw, samples)
    offs = lib.catmull([Vector((o, 0, 0)) for o in offsets], samples)
    pts = []
    for i, d in enumerate(dirs):
        d = d.normalized()
        t = i / (samples - 1)
        pts.append(HEAD_C + d * (head_radius(d) + offs[i].x + lift_tip * t ** 3))
    scales = []
    for i in range(samples):
        t = i / (samples - 1)
        f = max(0.0, 1 - t ** taper) * (1 - belly + belly * math.sin(math.pi * min(1.0, 0.25 + t)))
        scales.append((width * f, thickness * f))
    scales[-1] = (0.0, 0.0)
    bm, tv = lib.sweep(pts, lens_profile(), up_fn=lambda i, p: p - HEAD_C, cap_start=True, scales=scales)
    ts = [tv[v] for v in bm.verts]
    return bm, ts


def spike(root, mid, tip, width, thickness):
    pts = lib.catmull([root, mid, tip], 12)
    scales = []
    for i in range(12):
        t = i / 11
        f = (1 - t) ** 1.2 * (0.85 + 0.15 * math.sin(math.pi * t))
        scales.append((width * f, thickness * f))
    scales[-1] = (0, 0)
    bm, tv = lib.sweep(pts, lens_profile(12, 0.7, 0.6), up_fn=lambda i, p: p - HEAD_C, scales=scales)
    return bm, [tv[v] for v in bm.verts]


def build_hair():
    pieces = []  # (object, bone, ts)

    # cap: a shell from the crown down to a smooth hairline
    seg_u, seg_v = 72, 18
    bm = bmesh.new()
    grid = []
    for j in range(seg_v + 1):
        row = []
        v = j / seg_v
        for i in range(seg_u):
            az = 360.0 * i / seg_u - 180.0
            el = 90.0 - (90.0 - (hairline(az) - 3.0)) * v
            front = max(0.0, math.cos(math.radians(az)))
            off = 0.008 + 0.022 * (1 - v) ** 1.2 - 0.004 * front * v
            row.append(bm.verts.new(head_point(az, el, off)))
        grid.append(row)
    for j in range(seg_v):
        for i in range(seg_u):
            bm.faces.new((grid[j][i], grid[j][(i + 1) % seg_u], grid[j + 1][(i + 1) % seg_u], grid[j + 1][i]))
    bmesh.ops.remove_doubles(bm, verts=grid[0], dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.008)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    pieces.append((lib.to_object("HairCap", bm, "Hair"), None, None))

    O = 0.022  # base offset of clumps over the skull
    groups = {
        # fringe: big clumps sweeping from his left over to his right, tips
        # stopping at different heights above the brows
        "hair_front": [
            ([(48, 74), (35, 58), (21, 38), (13, 19)], 0.070, [O, 0.050, 0.034, 0.022], 0.0),
            ([(30, 80), (14, 62), (0, 40), (-9, 16)], 0.078, [O, 0.054, 0.034, 0.020], 0.0),
            ([(12, 80), (-6, 62), (-22, 44), (-33, 30)], 0.072, [O, 0.052, 0.034, 0.022], 0.0),
            ([(-6, 78), (-26, 60), (-44, 42), (-56, 22)], 0.066, [O, 0.048, 0.032, 0.020], 0.0),
            ([(-24, 72), (-46, 52), (-62, 36), (-73, 18)], 0.058, [O, 0.042, 0.028, 0.020], 0.0),
            ([(64, 66), (56, 50), (49, 38), (43, 31)], 0.056, [O, 0.044, 0.032, 0.024], 0.0),
            ([(82, 58), (78, 44), (72, 30), (66, 21)], 0.048, [O, 0.036, 0.026, 0.020], 0.0),
            # second, shorter layer in the gaps
            ([(22, 70), (17, 55), (12, 42), (7, 33)], 0.040, [O * 0.8, 0.042, 0.032, 0.026], 0.0),
            ([(-15, 70), (-22, 55), (-30, 44), (-38, 37)], 0.038, [O * 0.8, 0.040, 0.030, 0.026], 0.0),
            ([(38, 70), (33, 56), (29, 45), (26, 38)], 0.034, [O * 0.8, 0.038, 0.030, 0.026], 0.0),
        ],
        # crown layer from the whorl toward the front and sides
        "hair_top": [
            ([(178, 60), (150, 86), (40, 76)], 0.088, [O, 0.054, 0.040], 0.0),
            ([(196, 60), (230, 86), (-40, 74)], 0.088, [O, 0.054, 0.040], 0.0),
            ([(160, 64), (110, 82), (70, 60)], 0.078, [O, 0.050, 0.034], 0.0),
            ([(204, 64), (250, 82), (-72, 58)], 0.078, [O, 0.050, 0.034], 0.0),
            ([(186, 70), (20, 88), (6, 66)], 0.072, [O, 0.056, 0.044], 0.0),
        ],
        "hair_back": [
            ([(94, 64), (101, 40), (97, 14)], 0.072, [O, 0.042, 0.028], 0.0),
            ([(-94, 64), (-101, 40), (-97, 14)], 0.072, [O, 0.042, 0.028], 0.0),
            ([(76, 48), (74, 22), (72, -8)], 0.036, [0.012, 0.020, 0.010], 0.0),
            ([(-76, 48), (-74, 22), (-72, -8)], 0.036, [0.012, 0.020, 0.010], 0.0),
            ([(124, 66), (128, 32), (132, -8)], 0.076, [O, 0.042, 0.036], 0.010),
            ([(-124, 66), (-128, 32), (-132, -8)], 0.076, [O, 0.042, 0.036], 0.010),
            ([(150, 68), (152, 26), (157, -22)], 0.082, [O, 0.044, 0.040], 0.012),
            ([(-150, 68), (-152, 26), (-157, -22)], 0.082, [O, 0.044, 0.040], 0.012),
            ([(180, 68), (180, 24), (178, -26)], 0.084, [O, 0.044, 0.042], 0.012),
        ],
    }
    for bone, specs in groups.items():
        for ctrl, w, offs, lift in specs:
            bm, ts = clump(ctrl, w, w * (0.56 if bone == "hair_front" else 0.48), offs, lift_tip=lift, taper=1.0 if bone == "hair_front" else 1.35)
            pieces.append((lib.to_object("HairClump", bm, "Hair"), bone, ts))

    # crown spikes (the illustration's cowlick), rising toward his left
    for az, el, mid, tip, w in (
        (16, 80, (0.032, -0.012, 0.050), (0.086, 0.004, 0.078), 0.046),
        (38, 74, (0.046, 0.000, 0.042), (0.112, 0.016, 0.048), 0.040),
        (-6, 82, (0.014, -0.018, 0.052), (0.044, -0.018, 0.090), 0.038),
        (170, 76, (0.010, 0.040, 0.040), (0.020, 0.090, 0.052), 0.036),
    ):
        root = head_point(az, el, 0.026)
        bm, ts = spike(root, root + Vector(mid), root + Vector(tip), w, w * 0.6)
        pieces.append((lib.to_object("HairSpike", bm, "Hair"), "hair_top", ts))
    return pieces


# --------------------------------------------------------------------------
# Headphones
# --------------------------------------------------------------------------
CUP = Vector((0.247, 0.014, 0.772))
CUP_R = (0.050, 0.063)  # half extents in Y, Z
SLIDER_TOP = 0.910


def cup_parts(side):
    """Shell, cap plate, trim ring, cushion, yoke and pins for one side."""
    s = side
    M = Matrix.Translation((s * CUP.x, CUP.y, CUP.z))
    # local frame: local Z -> outward X, local X -> Y, local Y -> Z
    R = Matrix(((0, 0, s, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))

    def oval_cyl(ry, rz, depth, bevel, x_off):
        bm = lib.round_cylinder(1.0, depth / max(ry, rz), bevel / max(ry, rz), seg=56, bseg=4)
        lib.xform(bm, Matrix.Diagonal((ry, rz, max(ry, rz), 1)))
        lib.xform(bm, M @ Matrix.Translation((s * x_off, 0, 0)) @ R)
        if s < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
        return bm

    shell = oval_cyl(CUP_R[0], CUP_R[1], 0.036, 0.012, 0.0)
    plate = oval_cyl(CUP_R[0] * 0.80, CUP_R[1] * 0.82, 0.010, 0.004, 0.017)
    ring = lib.torus(1.0, 0.055, 56, 10)
    lib.xform(ring, Matrix.Diagonal((CUP_R[0] * 0.86, CUP_R[1] * 0.87, 1.0, 1)))
    lib.xform(ring, Matrix.Diagonal((1, 1, 0.045, 1)))
    lib.xform(ring, M @ Matrix.Translation((s * 0.0185, 0, 0)) @ R)
    cushion = lib.torus(1.0, 0.30, 56, 16, squash=0.80)
    lib.xform(cushion, Matrix.Diagonal((CUP_R[0] * 0.86, CUP_R[1] * 0.88, 0.05, 1)))
    lib.xform(cushion, M @ Matrix.Translation((-s * 0.024, 0, 0)) @ R)
    if s < 0:
        bmesh.ops.reverse_faces(ring, faces=ring.faces[:])
        bmesh.ops.reverse_faces(cushion, faces=cushion.faces[:])
    # cushion inner fill (the fabric over the driver)
    fill = oval_cyl(CUP_R[0] * 0.72, CUP_R[1] * 0.74, 0.008, 0.003, -0.022)

    # yoke: an arc around the cup from front pivot over the top to back pivot
    ry, rz = CUP_R[0] + 0.010, CUP_R[1] + 0.012
    path = []
    for k in range(25):
        a = math.pi * k / 24
        path.append(Vector((s * CUP.x, CUP.y - math.cos(a) * ry, CUP.z + math.sin(a) * rz)))
    yoke, _ = lib.sweep(path, lib.rrect_profile(0.013, 0.0065, 0.0028, 3),
                        up_fn=lambda i, p: p - Vector((s * CUP.x, CUP.y, CUP.z)))
    pins = []
    for sy in (-1, 1):
        pin = lib.round_cylinder(0.0062, 0.016, 0.002, seg=20, bseg=2)
        lib.xform(pin, Matrix.Translation((s * CUP.x, CUP.y + sy * (ry - 0.002), CUP.z)) @ Matrix.Rotation(math.radians(90), 4, "X"))
        pins.append(pin)
    return shell, plate, ring, cushion, fill, yoke, pins


def build_headphones():
    objs = []
    # band arc over the head (superellipse), with a padded underside
    pts = []
    zc, Rx, Rz = SLIDER_TOP + 0.010, CUP.x + 0.002, 0.158
    for k in range(41):
        a = math.pi * k / 40
        c, sn = math.cos(a), math.sin(a)
        x = Rx * math.copysign(abs(c) ** 0.85, c)
        z = zc + Rz * abs(sn) ** 0.75
        pts.append(Vector((x, CUP.y, z)))
    center = Vector((0, CUP.y, zc - 0.02))
    band, _ = lib.sweep(pts, lib.rrect_profile(0.040, 0.016, 0.006, 3), up_fn=lambda i, p: p - center)
    o_band = lib.to_object("PhonesBand", band, "Phones")
    pad_pts = [p - (p - center).normalized() * 0.0135 for p in pts[9:32]]
    pad, _ = lib.sweep(pad_pts, lib.rrect_profile(0.032, 0.014, 0.006, 3), up_fn=lambda i, p: p - center,
                       scales=[(1.0, 0.55 + 0.45 * math.sin(math.pi * i / 22)) for i in range(23)])
    lib.add_part(o_band, pad, "Cushion")
    objs.append((o_band, "phones"))

    for s in (-1, 1):
        tag = "L" if s > 0 else "R"
        # hinge block where the slider enters the band
        blk = lib.round_box(0.020, 0.038, 0.030, 0.006, 3)
        lib.xform(blk, Matrix.Translation((s * (CUP.x + 0.001), CUP.y, SLIDER_TOP + 0.006)))
        o_blk = lib.to_object("PhonesHinge", blk, "Phones")
        objs.append((o_blk, "phones"))

        shell, plate, ring, cushion, fill, yoke, pins = cup_parts(s)
        o_cup = lib.to_object("Cup_" + tag, shell, "Phones")
        # metal slider with tick marks; it swings with the cup at the hinge
        sl = lib.round_box(0.0045, 0.015, SLIDER_TOP - (CUP.z + CUP_R[1] + 0.012) + 0.004, 0.0015, 2)
        zmid = (SLIDER_TOP + CUP.z + CUP_R[1] + 0.012) * 0.5 - 0.002
        lib.xform(sl, Matrix.Translation((s * (CUP.x + 0.0015), CUP.y, zmid)))
        lib.add_part(o_cup, sl, "Metal")
        for k in range(3):
            tick = lib.round_box(0.0012, 0.009, 0.0016, 0.0004, 1)
            lib.xform(tick, Matrix.Translation((s * (CUP.x + 0.0042), CUP.y, zmid + (k - 1) * 0.008)))
            lib.add_part(o_cup, tick, "Phones")
        lib.add_part(o_cup, plate, "Phones")
        lib.add_part(o_cup, ring, "Metal")
        lib.add_part(o_cup, cushion, "Cushion")
        lib.add_part(o_cup, fill, "Rubber")
        lib.add_part(o_cup, yoke, "Phones")
        for p in pins:
            lib.add_part(o_cup, p, "Metal")
        # cable jack on the left cup
        if s > 0:
            jack = lib.round_cylinder(0.0055, 0.016, 0.002, seg=16, bseg=2)
            lib.xform(jack, Matrix.Translation((s * (CUP.x + 0.004), CUP.y + 0.012, CUP.z - CUP_R[1] - 0.004)))
            lib.add_part(o_cup, jack, "Metal")
        objs.append((o_cup, "cup_" + tag))
    return objs


# --------------------------------------------------------------------------
# Body
# --------------------------------------------------------------------------
TORSO = [  # z, half width, half depth, y centre, superellipse exponent
    (0.270, 0.131, 0.101, 0.004, 2.6),
    (0.283, 0.132, 0.102, 0.004, 2.6),
    (0.296, 0.127, 0.099, 0.004, 2.6),
    (0.360, 0.122, 0.097, 0.004, 2.7),
    (0.430, 0.126, 0.099, 0.002, 2.8),
    (0.500, 0.131, 0.096, 0.000, 2.9),
    (0.540, 0.132, 0.090, 0.002, 3.0),
    (0.565, 0.120, 0.080, 0.004, 2.8),
    (0.582, 0.094, 0.067, 0.006, 2.4),
    (0.593, 0.060, 0.054, 0.008, 2.2),
    (0.598, 0.034, 0.034, 0.008, 2.0),
]


def torso_ring(z):
    for i in range(len(TORSO) - 1):
        z0, z1 = TORSO[i][0], TORSO[i + 1][0]
        if z0 <= z <= z1:
            t = (z - z0) / (z1 - z0)
            t = t * t * (3 - 2 * t)
            return [TORSO[i][k] + (TORSO[i + 1][k] - TORSO[i][k]) * t for k in range(1, 5)]
    return TORSO[-1][1:]


def build_torso():
    segs, zs = 96, []
    z = TORSO[0][0]
    while z < TORSO[-1][0]:
        zs.append(z)
        z += 0.004 if z < 0.55 else 0.0025
    zs.append(TORSO[-1][0])
    bm = bmesh.new()
    rings = []
    for z in zs:
        a, b, yc, e = torso_ring(z)
        ring = []
        for k in range(segs):
            th = 2 * math.pi * k / segs
            c, s = math.cos(th), math.sin(th)
            x = a * math.copysign(abs(c) ** (2 / e), c)
            y = yc + b * math.copysign(abs(s) ** (2 / e), s)
            # displacement along the horizontal normal
            nx, ny = x / max(a, 1e-6) ** 2, (y - yc) / max(b, 1e-6) ** 2
            ln = math.hypot(nx, ny) or 1.0
            nx, ny = nx / ln, ny / ln
            d = 0.0
            thd = math.degrees(th)
            # side seams continuing over the shoulders
            for sc in (0.0, 180.0):
                d -= 0.0011 * gauss(adiff(thd, sc), 2.6)
            # waist folds, slightly diagonal, on the front
            if y < yc:
                for zi, sh in ((0.318, 10), (0.343, -14), (0.372, 6)):
                    d += 0.0021 * gauss(z - (zi + 0.00012 * adiff(thd, -90)), 0.0055) * gauss(adiff(thd, -90 + sh), 48)
            # hem stitch
            d -= 0.0008 * gauss(z - 0.292, 0.0018)
            ring.append(bm.verts.new((x + nx * d, y + ny * d, z)))
        rings.append(ring)
    for i in range(len(rings) - 1):
        for k in range(segs):
            bm.faces.new((rings[i][k], rings[i][(k + 1) % segs], rings[i + 1][(k + 1) % segs], rings[i + 1][k]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return lib.to_object("Torso", bm, "Shirt")


class TorsoSurface:
    def __init__(self, obj):
        dg = bpy.context.evaluated_depsgraph_get()
        self.tree = BVHTree.FromObject(obj, dg)

    def project(self, p, off):
        loc, n, _, _ = self.tree.find_nearest(Vector(p))
        return loc + n * off, n


def build_collar(ts):
    """Polo collar: stand plus two leaves folding onto the shoulders."""
    parts = []
    zc, rx, ry, yc = 0.594, 0.058, 0.052, 0.010
    # stand
    for side in (-1, 1):
        pts = []
        for k in range(18):
            th = math.radians(90 + side * (k / 17) * (180 - 20))
            pts.append(Vector((math.cos(th) * rx, yc + math.sin(th) * ry, zc)))
        bm, _ = lib.sweep(pts, lib.rrect_profile(0.0055, 0.022, 0.002, 2), up_fn=lambda i, p: Vector((0, 0, 1)))
        lib.xform(bm, Matrix.Translation((0, 0, 0.004)))
        parts.append(bm)
        # leaf: grid from the fold line out and down
        cols, rows = 26, 5
        bm = bmesh.new()
        grid = []
        for i in range(cols):
            t = i / (cols - 1)
            th = math.radians(90 + side * t * (180 - 17))
            d = Vector((math.cos(th), math.sin(th), 0))
            fold = Vector((math.cos(th) * (rx + 0.004), yc + math.sin(th) * (ry + 0.004), zc + 0.016))
            w = 0.030 + 0.012 * t ** 1.5
            tilt = math.radians(48 + 16 * t)
            row = []
            for j in range(rows):
                s = j / (rows - 1)
                p = fold + d * (w * s * math.cos(tilt)) + Vector((0, 0, -w * s * math.sin(tilt)))
                if t > 0.8:  # collar point sweeps toward the chest
                    k = (t - 0.8) / 0.2
                    p += Vector((0, -0.010 * k * s, -0.012 * k * s * s))
                p, _ = ts.project(p, 0.0045) if s > 0.25 else (p, None)
                row.append(bm.verts.new(p))
            grid.append(row)
        for i in range(cols - 1):
            for j in range(rows - 1):
                bm.faces.new((grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        bm.normal_update()
        outward = sum(f.normal.dot((f.calc_center_median() - Vector((0, yc, 0.45))).normalized()) for f in bm.faces)
        if outward < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
        # thicken toward the shirt so the top surface stays where it was placed
        bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.0045)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        parts.append(bm)
    return parts


def build_placket(ts):
    bm = bmesh.new()
    cols, rows = 3, 22
    grid = []
    for j in range(rows):
        z = 0.594 - (0.594 - 0.468) * j / (rows - 1)
        row = []
        for i in range(cols):
            x = (i / (cols - 1) - 0.5) * 0.024
            p, _ = ts.project((x, -0.2, z), 0.0)
            hit = ts.tree.ray_cast(Vector((x, -0.3, z)), Vector((0, 1, 0)), 1.0)
            p = hit[0] + hit[1] * 0.0018 if hit[0] is not None else p
            row.append(bm.verts.new(p))
        grid.append(row)
    for j in range(rows - 1):
        for i in range(cols - 1):
            bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.0018)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    buttons = []
    for z in (0.566, 0.527, 0.489):
        loc, n, _, _ = ts.tree.ray_cast(Vector((0, -0.3, z)), Vector((0, 1, 0)), 1.0)
        b = lib.round_cylinder(0.0062, 0.0030, 0.0011, seg=20, bseg=2)
        lib.xform(b, Matrix.Translation(loc + n * 0.0036) @ lib.aim(n))
        buttons.append(b)
    return bm, buttons


def build_sleeves(arm):
    out = []
    for side in (-1, 1):
        S, E = arm[side]["S"], arm[side]["E"]
        d = (E - S).normalized()
        a = S - d * 0.010
        b = S + d * 0.068
        bm = lib.capsule(a, b, 0.0560, 0.0520, 28, 8)
        # open the end: drop the far hemisphere, keep a flared rim
        far = [v for v in bm.verts if (v.co - b).dot(d) > 0.0005]
        bmesh.ops.delete(bm, geom=far, context="VERTS")
        hem = lib.torus(0.0523, 0.0044, 40, 10)
        lib.xform(hem, Matrix.Translation(b) @ lib.aim(d))
        out.append((bm, hem, side))
    return out


def build_strap(ts):
    guide = [
        (0.082, 0.096, 0.548), (0.090, 0.030, 0.604), (0.072, -0.060, 0.566), (0.040, -0.098, 0.505),
        (-0.010, -0.104, 0.430), (-0.066, -0.104, 0.358), (-0.112, -0.080, 0.312), (-0.134, -0.010, 0.300),
        (-0.122, 0.070, 0.312),
    ]
    pts, nrm = [], []
    for p in lib.catmull([Vector(g) for g in guide], 70):
        q, n = ts.project(p, 0.0042)
        pts.append(q)
        nrm.append(n)
    bm, _ = lib.sweep(pts, lib.rrect_profile(0.027, 0.0045, 0.0015, 2), up_fn=lambda i, p: nrm[i])
    # buckle frame at the chest
    i0 = 30
    p, n = pts[i0], nrm[i0]
    t = (pts[i0 + 1] - pts[i0 - 1]).normalized()
    side = t.cross(n).normalized()
    buckle = []
    for (a, b) in (((-0.020, -0.013), (0.020, -0.013)), ((-0.020, 0.013), (0.020, 0.013)),
                   ((-0.020, -0.013), (-0.020, 0.013)), ((0.020, -0.013), (0.020, 0.013)), ((0.0, -0.013), (0.0, 0.013))):
        pa = p + side * a[0] + t * a[1] + n * 0.0045
        pb = p + side * b[0] + t * b[1] + n * 0.0045
        buckle.append(lib.capsule(pa, pb, 0.0024, None, 10, 4))
    # sling bag at the back right hip
    bag = lib.round_box(0.10, 0.046, 0.078, 0.016, 4)
    lib.xform(bag, Matrix.Translation((-0.090, 0.118, 0.330)) @ Matrix.Rotation(math.radians(-14), 4, "Y") @ Matrix.Rotation(math.radians(8), 4, "Z"))
    flap = lib.round_box(0.104, 0.050, 0.030, 0.012, 4)
    lib.xform(flap, Matrix.Translation((-0.091, 0.116, 0.360)) @ Matrix.Rotation(math.radians(-14), 4, "Y") @ Matrix.Rotation(math.radians(8), 4, "Z"))
    zipper = lib.capsule((-0.135, 0.142, 0.337), (-0.048, 0.150, 0.358), 0.0022, None, 10, 4)
    return bm, buckle, [bag, flap], zipper


def arm_points(side):
    s = side
    S = Vector((0.112 * s, 0.004, 0.546))
    E = S + Vector((math.sin(math.radians(40)) * s, 0, -math.cos(math.radians(40)))) * 0.102
    fd = Vector((0.5216 * s, -0.1772, -0.8346)).normalized()
    W = E + fd * 0.094
    f = Vector((0.45 * s, -0.22, -0.865)).normalized()
    n_p = (Vector((-s, 0, 0)) - f * f.dot(Vector((-s, 0, 0)))).normalized()   # palm faces the body
    th = (n_p.cross(f) if s > 0 else f.cross(n_p)).normalized()                  # thumb side (forward)
    pts = {"S": S, "E": E, "W": W, "f": f, "n": n_p, "s": th}
    fingers = []
    for off, L, r, spread in ((0.0160, 0.034, 0.0118, 0.10), (0.0054, 0.038, 0.0124, 0.03),
                              (-0.0056, 0.036, 0.0118, -0.04), (-0.0160, 0.029, 0.0106, -0.12)):
        K = W + f * 0.052 + th * off + n_p * 0.002
        dvec = (f + th * spread).normalized()
        M = K + dvec * (0.55 * L)
        T = M + (dvec + n_p * 0.45).normalized() * (0.45 * L)
        fingers.append((K, M, T, r))
    pts["fingers"] = fingers
    T0 = W + f * 0.014 + th * 0.020 + n_p * 0.006
    td = (f * 0.55 + th * 0.6 + n_p * 0.45).normalized()
    T1 = T0 + td * 0.024
    T2 = T1 + (td + f * 0.3 + n_p * 0.2).normalized() * 0.019
    pts["thumb"] = (T0, T1, T2)
    pts["palm"] = W + f * 0.030
    return pts


def build_arm(p):
    S, E, W, f, n, th = p["S"], p["E"], p["W"], p["f"], p["n"], p["s"]
    pieces = [
        lib.capsule(S - (E - S).normalized() * 0.03, E, 0.0410, 0.0372, 24, 8),
        lib.capsule(E, W, 0.0358, 0.0310, 24, 8),
    ]
    palm = lib.uv_sphere(1.0, 24, 12)
    m = Matrix((th * 0.0315, f * 0.0360, n * 0.0168)).transposed().to_4x4()
    lib.xform(palm, Matrix.Translation(p["palm"]) @ m)
    pieces.append(palm)
    for K, M, T, r in p["fingers"]:
        pieces.append(lib.capsule(K - f * 0.006, M, r, r * 0.97, 14, 6))
        pieces.append(lib.capsule(M, T, r * 0.97, r * 0.90, 14, 6))
    T0, T1, T2 = p["thumb"]
    pieces.append(lib.capsule(T0 - (T1 - T0).normalized() * 0.008, T1, 0.0140, 0.0128, 14, 6))
    pieces.append(lib.capsule(T1, T2, 0.0128, 0.0116, 14, 6))
    obj = lib.to_object("Arm", lib.bm_merge(pieces), "Skin")
    lib.remesh(obj, 0.0019, smooth_iter=5, smooth_factor=0.5, decimate=0.2)
    return obj


def build_legs():
    pieces = []
    hips = lib.uv_sphere(1.0, 32, 16)
    lib.xform(hips, Matrix.Translation((0, 0.004, 0.296)) @ Matrix.Diagonal((0.118, 0.092, 0.050, 1)))
    pieces.append(hips)
    for s in (-1, 1):
        pieces.append(lib.capsule((0.056 * s, 0.004, 0.292), (0.058 * s, 0.010, 0.072), 0.0505, 0.0455, 28, 8))
        cuff = lib.torus(0.0465, 0.0045, 32, 8)
        lib.xform(cuff, Matrix.Translation((0.058 * s, 0.010, 0.074)))
        pieces.append(cuff)
    pants = lib.to_object("Pants", lib.bm_merge(pieces), "Pants")
    lib.remesh(pants, 0.0038, smooth_iter=6, smooth_factor=0.5, decimate=0.28)

    shoes = []
    for s in (-1, 1):
        bm = lib.capsule((0.058 * s, 0.032, 0.034), (0.063 * s, -0.060, 0.032), 0.036, 0.033, 24, 8)
        for v in bm.verts:
            v.co.z = 0.032 + (v.co.z - 0.032) * 0.78
            if v.co.z < 0.014:
                v.co.z = 0.014
        tongue = lib.capsule((0.059 * s, 0.000, 0.050), (0.061 * s, -0.030, 0.052), 0.016, 0.014, 14, 6)
        o = lib.to_object("Shoe", lib.bm_merge([bm, tongue]), "Shoe")
        lib.remesh(o, 0.0026, smooth_iter=4, decimate=0.3)
        sole = lib.round_box(0.074, 0.132, 0.016, 0.007, 3)
        lib.xform(sole, Matrix.Translation((0.0605 * s, -0.014, 0.008)))
        lib.add_part(o, sole, "Sole")
        for k in range(3):
            lace = lib.capsule((0.050 * s, -0.008 - k * 0.012, 0.060 - k * 0.003), (0.070 * s, -0.008 - k * 0.012, 0.060 - k * 0.003), 0.0024, None, 8, 3)
            lib.add_part(o, lace, "Sole")
        shoes.append((o, s))
    return pants, shoes


# --------------------------------------------------------------------------
# Armature and weights
# --------------------------------------------------------------------------
def bone_table(arms):
    B = {}

    def add(name, head, tail, parent=None, segs=None):
        B[name] = {"head": Vector(head), "tail": Vector(tail), "parent": parent, "segs": segs}

    add("hips", (0, 0.005, 0.280), (0, 0.005, 0.340))
    add("spine", (0, 0.005, 0.340), (0, 0.002, 0.430), "hips")
    add("chest", (0, 0.002, 0.430), (0, 0.004, 0.565), "spine")
    add("neck", (0, 0.010, 0.565), (0, 0.012, 0.622), "chest")
    add("head", (0, 0.012, 0.622), (0, 0.012, 0.900), "neck")
    add("hair_front", (0, -0.110, 0.940), (0, -0.190, 0.870), "head")
    add("hair_top", (0.020, 0.000, 0.975), (0.050, -0.010, 1.040), "head")
    add("hair_back", (0, 0.120, 0.930), (0, 0.200, 0.720), "head")
    add("phones", (0, CUP.y, 1.000), (0, CUP.y, 1.070), "head")
    for s in (-1, 1):
        t = "L" if s > 0 else "R"
        p = arms[s]
        add("cup_" + t, (s * CUP.x, CUP.y, SLIDER_TOP), (s * CUP.x, CUP.y, CUP.z), "phones")
        add("shoulder_" + t, (0.022 * s, 0.003, 0.545), p["S"], "chest")
        add("upperarm_" + t, p["S"], p["E"], "shoulder_" + t)
        add("forearm_" + t, p["E"], p["W"], "upperarm_" + t)
        add("hand_" + t, p["W"], p["W"] + p["f"] * 0.052, "forearm_" + t)
        T0, T1, T2 = p["thumb"]
        add("thumb_" + t, T0, T2, "hand_" + t, segs=[(T0, T1), (T1, T2)])
        K, M, T, _ = p["fingers"][0]
        add("index_" + t, K, T, "hand_" + t, segs=[(K, M), (M, T)])
        segs = []
        for K, M, T, _ in p["fingers"][1:]:
            segs += [(K, M), (M, T)]
        K, M, T, _ = p["fingers"][1]
        add("fingers_" + t, K, T, "hand_" + t, segs=segs)
        add("thigh_" + t, (0.056 * s, 0.005, 0.285), (0.057 * s, 0.006, 0.165), "hips")
        add("shin_" + t, (0.057 * s, 0.006, 0.165), (0.058 * s, 0.010, 0.050), "thigh_" + t)
        add("foot_" + t, (0.058 * s, 0.010, 0.050), (0.062 * s, -0.058, 0.022), "shin_" + t)
    return B


def build_armature(B):
    data = bpy.data.armatures.new("JohnRig")
    rig = bpy.data.objects.new("JohnRig", data)
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    eb = {}
    for name, b in B.items():
        e = data.edit_bones.new(name)
        e.head, e.tail = b["head"], b["tail"]
        e.use_deform = True
        eb[name] = e
    for name, b in B.items():
        if b["parent"]:
            eb[name].parent = eb[b["parent"]]
            eb[name].use_connect = False
        axis = (eb[name].tail - eb[name].head).normalized()
        eb[name].align_roll(Vector((0, -1, 0)) if abs(axis.y) < 0.8 else Vector((0, 0, 1)))
    bpy.ops.object.mode_set(mode="OBJECT")
    return rig


def seg_dist(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / max(ab.length_squared, 1e-12)))
    return (a + ab * t - p).length


def weigh(obj, B, bones, power=4.0, max_inf=3, mask=None):
    """Distance-to-bone weights. mask(bone, p) -> multiplier."""
    groups = {}
    for b in bones:
        groups[b] = obj.vertex_groups.get(b) or obj.vertex_groups.new(name=b)
    mw = obj.matrix_world
    for v in obj.data.vertices:
        p = mw @ v.co
        ws = []
        for b in bones:
            segs = B[b]["segs"] or [(B[b]["head"], B[b]["tail"])]
            d = min(seg_dist(p, a, c) for a, c in segs)
            w = 1.0 / (d ** power + 1e-12)
            if mask:
                w *= mask(b, p)
            if w > 0:
                ws.append((w, b))
        ws.sort(reverse=True)
        ws = ws[:max_inf]
        tot = sum(w for w, _ in ws) or 1.0
        for w, b in ws:
            if w / tot > 0.02:
                groups[b].add([v.index], w / tot, "REPLACE")


def rigid(obj, bone):
    g = obj.vertex_groups.get(bone) or obj.vertex_groups.new(name=bone)
    g.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")


def bind(obj, rig):
    obj.parent = rig
    m = obj.modifiers.new("Armature", "ARMATURE")
    m.object = rig


def add_socket(name, location, rig, bone):
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.02
    bpy.context.scene.collection.objects.link(e)
    e.parent = rig
    e.parent_type = "BONE"
    e.parent_bone = bone
    bpy.context.view_layer.update()
    e.matrix_world = Matrix.Translation(Vector(location))
    return e


# --------------------------------------------------------------------------
# Main
# --------------------------------------------------------------------------
def main():
    args = parse_args()
    lib.reset_scene()
    arms = {s: arm_points(s) for s in (-1, 1)}
    B = bone_table(arms)

    head, neck, ears = build_head()
    surf = Surface(head)
    features = [build_eye(surf, 1), build_eye(surf, -1), build_brow(surf, 1), build_brow(surf, -1), build_mouth(surf)]

    torso = build_torso()
    ts = TorsoSurface(torso)
    collar_parts = build_collar(ts)
    placket, buttons = build_placket(ts)
    sleeves = build_sleeves(arms)
    strap_bm, buckle, bag, zipper = build_strap(ts)
    pants, shoes = build_legs()
    arm_objs = {s: build_arm(arms[s]) for s in (-1, 1)}
    hair_pieces = build_hair()
    phones = build_headphones()

    rig = build_armature(B)

    # ---- weights -------------------------------------------------------
    rigid(head, "head")
    for e in ears:
        rigid(e, "head")
    weigh(neck, B, ["chest", "neck", "head"], power=3)
    for f in features:
        rigid(f, "head")

    for obj, bone, ts_vals in hair_pieces:
        g_head = obj.vertex_groups.new(name="head")
        if bone is None:
            g_head.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")
            continue
        g_b = obj.vertex_groups.new(name=bone)
        for i, t in enumerate(ts_vals):
            w = smoothstep(0.18, 1.0, t) * 0.92
            g_head.add([i], 1.0 - w, "REPLACE")
            if w > 0.01:
                g_b.add([i], w, "REPLACE")

    for obj, bone in phones:
        rigid(obj, bone)

    def torso_mask(b, p):
        ax = abs(p.x)
        if b.startswith("upperarm"):
            return smoothstep(0.105, 0.135, ax) * smoothstep(0.47, 0.53, p.z) * (1 if (p.x > 0) == b.endswith("L") else 0)
        if b.startswith("shoulder"):
            return smoothstep(0.06, 0.11, ax) * smoothstep(0.50, 0.56, p.z) * (1 if (p.x > 0) == b.endswith("L") else 0)
        return 1.0

    shirt_bones = ["hips", "spine", "chest", "neck", "shoulder_L", "shoulder_R", "upperarm_L", "upperarm_R"]
    weigh(torso, B, shirt_bones, power=3.0, mask=torso_mask)
    shirt_objs = [torso]
    for bm in collar_parts:
        o = lib.to_object("Collar", bm, "Shirt")
        weigh(o, B, ["chest", "neck"], power=2.0)
        shirt_objs.append(o)
    o = lib.to_object("Placket", placket, "Shirt")
    weigh(o, B, ["spine", "chest"], power=3)
    shirt_objs.append(o)
    for bmb in buttons:
        o = lib.to_object("Button", bmb, "Button")
        weigh(o, B, ["spine", "chest"], power=3)
        shirt_objs.append(o)
    for bm, hem, side in sleeves:
        t = "L" if side > 0 else "R"
        for piece in (bm, hem):
            o = lib.to_object("Sleeve", piece, "Shirt")
            weigh(o, B, ["chest", "shoulder_" + t, "upperarm_" + t], power=4,
                  mask=lambda b, p: 0.15 if b == "chest" else 1.0)
            shirt_objs.append(o)
    shirt = lib.join(shirt_objs, "Shirt")

    strap = lib.to_object("Strap", strap_bm, "Strap")
    weigh(strap, B, ["hips", "spine", "chest", "shoulder_L"], power=3,
          mask=lambda b, p: smoothstep(0.52, 0.58, p.z) if b == "shoulder_L" else 1.0)
    extra = []
    for bmb in buckle:
        o = lib.to_object("Buckle", bmb, "Buckle")
        weigh(o, B, ["spine", "chest"], power=3)
        extra.append(o)
    for bmb in bag:
        o = lib.to_object("Bag", bmb, "Strap")
        rigid(o, "hips")
        extra.append(o)
    o = lib.to_object("Zip", zipper, "Metal")
    rigid(o, "hips")
    extra.append(o)
    strap = lib.join([strap] + extra, "Strap")

    for s, o in arm_objs.items():
        t = "L" if s > 0 else "R"
        weigh(o, B, ["chest", "shoulder_" + t, "upperarm_" + t, "forearm_" + t, "hand_" + t, "thumb_" + t, "index_" + t, "fingers_" + t],
              power=4.5, max_inf=3, mask=lambda b, p: 0.05 if b == "chest" else 1.0)
    arms_obj = lib.join([arm_objs[1], arm_objs[-1]], "Arms")

    weigh(pants, B, ["hips", "thigh_L", "thigh_R", "shin_L", "shin_R"], power=3.5,
          mask=lambda b, p: 1.0 if b == "hips" or (p.x > 0) == b.endswith("L") or abs(p.x) < 0.012 else 0.0)
    for o, s in shoes:
        rigid(o, "foot_" + ("L" if s > 0 else "R"))
    shoes_obj = lib.join([o for o, _ in shoes], "Shoes")

    head = lib.join([head, neck] + ears, "Head")
    hair = lib.join([o for o, _, _ in hair_pieces], "Hair")
    phones_obj = lib.join([o for o, _ in phones], "Phones")

    body = [head, hair, phones_obj, shirt, strap, arms_obj, pants, shoes_obj] + features
    for o in body:
        bind(o, rig)

    # ---- ambient occlusion --------------------------------------------
    occl = [head, hair, phones_obj, shirt, strap, pants, shoes_obj]
    lib.bake_ao([head], [head, hair, phones_obj, shirt], rays=20, dist=0.05)
    lib.bake_ao([hair], [hair, phones_obj, head], rays=16, dist=0.04, strength=0.8)
    lib.bake_ao([phones_obj], [phones_obj, head, hair], rays=16, dist=0.035)
    lib.bake_ao([shirt, strap], [shirt, strap, head, pants], rays=20, dist=0.05)
    lib.bake_ao([arms_obj], [arms_obj], rays=16, dist=0.025)
    lib.bake_ao([pants, shoes_obj], [pants, shoes_obj, shirt], rays=16, dist=0.05)
    for f in features:
        lib.bake_ao([f], [f], rays=4, dist=0.001)

    # ---- sockets --------------------------------------------------------
    add_socket("socket_cable", (CUP.x + 0.004, CUP.y + 0.012, CUP.z - CUP_R[1] - 0.012), rig, "cup_L")
    add_socket("socket_face", (0, -0.205, 0.785), rig, "head")
    add_socket("socket_crown", (0, 0.0, 1.035), rig, "head")
    add_socket("socket_neck", (0, -0.06, 0.575), rig, "chest")
    for s in (-1, 1):
        t = "L" if s > 0 else "R"
        p = arms[s]
        add_socket("socket_grip_" + t, p["palm"] + p["n"] * 0.017 + p["f"] * 0.008, rig, "hand_" + t)
        add_socket("socket_tip_" + t, p["fingers"][0][2], rig, "index_" + t)
        add_socket("socket_ear_" + t, (s * (CUP.x + 0.022), CUP.y, CUP.z), rig, "cup_" + t)

    stats = sum(len(o.data.polygons) for o in body)
    print("CHARACTER faces", stats, {o.name: len(o.data.vertices) for o in body})

    if args["blend"]:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(args["blend"]), compress=True)
    if args["out"]:
        lib.export_glb(args["out"])
    if args["renders"]:
        cam = lib.preview_setup((900, 1000))
        lib.render_turnaround(cam, args["renders"], "body", (0, 0, 0.53), 1.22, yaws=(0, 35, 90, 160, 215))
        lib.render_turnaround(cam, args["renders"], "head", (0, -0.02, 0.80), 0.56, yaws=(0, 30, 70), elev=4, res=(900, 900))


main()
