"""
Procedural build of John's portfolio character.

Run headless:
  blender --background --factory-startup --python assets-src/blender/build_character.py -- \
      --out public/models/john.glb --blend assets-src/blender/john_character.blend \
      --renders <folder for preview renders>

Design notes
------------
* Proportions follow the "Base Character Model Sheet" (about 2.5 heads tall:
  head 1.0H, torso 0.8H, legs 0.7H) with H = 0.4 m, so the character is ~1 m tall.
* Identity follows the existing illustration: black messy hair, over-ear
  headphones, white polo shirt with collar, dark crossbody strap, and a
  portable record player held in both hands.
* Every body part is a separate mesh rigidly parented to one bone. For a chibi
  figure built from rounded volumes this is cleaner than smooth skinning:
  no weight painting, no candy-wrapper joints, and outlines stay crisp.
* The face is not modelled. Eyes, brows, nose and mouth are drawn by the web
  shader from the head's local coordinates, so expressions are continuous
  uniforms (blink, smile, look direction) instead of swapped textures.
* Empties named "socket_*" mark attachment points the runtime uses
  (IK targets, cable endpoints, speech-bubble anchor).

Coordinates: Blender Z-up, character faces -Y. glTF export converts to Y-up
with the character facing +Z.
"""

import math
import sys
import os

import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

# --------------------------------------------------------------------------
# Parameters (edit these to restyle the character)
# --------------------------------------------------------------------------
P = {
    "head_center": (0.0, 0.0, 0.795),
    "head_radii": (0.224, 0.206, 0.212),
    "torso_center": (0.0, 0.0, 0.448),
    "torso_radii": (0.128, 0.100, 0.160),
    "torso_taper": 0.80,          # top width relative to bottom
    "hip_z": 0.30,
    "leg_x": 0.056,
    "leg_radius": 0.060,
    "shoulder": (0.112, 0.0, 0.560),
    "upper_arm_len": 0.098,
    "forearm_len": 0.090,
    "arm_radius": 0.047,
    "hand_radius": 0.052,
    "player_center": (0.0, -0.196, 0.398),
    "player_size": (0.372, 0.226, 0.082),   # width, depth, height
    "player_tilt_deg": 28.0,
}

COLORS = {
    "Skin":   (0.965, 0.955, 0.940),
    "Shirt":  (0.985, 0.985, 0.985),
    "Hair":   (0.060, 0.060, 0.066),
    "Dark":   (0.115, 0.115, 0.125),
    "Pants":  (0.170, 0.170, 0.180),
    "Shoe":   (0.095, 0.095, 0.105),
    "Player": (0.235, 0.235, 0.245),
    "Vinyl":  (0.045, 0.045, 0.050),
    "Label":  (0.686, 0.545, 0.424),  # the site's warm "neon-glow" tan
    "Metal":  (0.600, 0.600, 0.620),
}


# --------------------------------------------------------------------------
# Small helpers
# --------------------------------------------------------------------------
def parse_args():
    argv = sys.argv
    args = argv[argv.index("--") + 1:] if "--" in argv else []
    out = {"out": None, "blend": None, "renders": None, "focus": "body"}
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
    for block in (bpy.data.meshes, bpy.data.materials, bpy.data.objects, bpy.data.armatures):
        for item in list(block):
            block.remove(item)


def make_material(name, rgb):
    mat = bpy.data.materials.new("M_" + name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.8
        if "Metallic" in bsdf.inputs:
            bsdf.inputs["Metallic"].default_value = 0.0
    mat.diffuse_color = (*rgb, 1.0)
    return mat


MATS = {}


def mat(name):
    if name not in MATS:
        MATS[name] = make_material(name, COLORS[name])
    return MATS[name]


def link_object(name, bm, material, smooth=True):
    me = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    for poly in me.polygons:
        poly.use_smooth = smooth
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    if material is not None:
        me.materials.append(material)
    return obj


def bm_sphere(radius=1.0, segments=40, rings=20):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=rings, radius=radius)
    return bm


def bm_cylinder(r1, r2, depth, segments=32, cap=True):
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm, cap_ends=cap, cap_tris=False, segments=segments,
        radius1=r1, radius2=r2, depth=depth,
    )
    return bm


def bm_round_box(sx, sy, sz, radius, segments=4):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector((sx, sy, sz)), verts=bm.verts)
    r = min(radius, sx * 0.49, sy * 0.49, sz * 0.49)
    bmesh.ops.bevel(
        bm, geom=list(bm.verts) + list(bm.edges), offset=r, offset_type="OFFSET",
        segments=segments, profile=0.5, affect="EDGES", clamp_overlap=True,
    )
    return bm


def rim_edges(bm):
    """Edges on the border of n-gon caps (avoid bevelling every side edge)."""
    return [e for e in bm.edges if any(len(f.verts) > 4 for f in e.link_faces)]


def bm_capsule(radius, length, segments=28, rings=14):
    """Capsule along Z, centred on the origin."""
    bm = bm_sphere(radius, segments, rings)
    for v in bm.verts:
        if v.co.z > 1e-6:
            v.co.z += length * 0.5
        elif v.co.z < -1e-6:
            v.co.z -= length * 0.5
    return bm


def transform(bm, matrix):
    bmesh.ops.transform(bm, matrix=matrix, verts=bm.verts)
    return bm


def aim_matrix(direction, up_hint=Vector((0, 0, 1))):
    """Rotation whose local +Z points along `direction`."""
    z = Vector(direction).normalized()
    x = up_hint.cross(z)
    if x.length < 1e-5:
        x = Vector((1, 0, 0)).cross(z)
    x.normalize()
    y = z.cross(x).normalized()
    m = Matrix((x, y, z)).transposed()
    return m.to_4x4()


def segment_capsule(a, b, radius, segments=24, rings=12):
    """Capsule spanning points a -> b."""
    a, b = Vector(a), Vector(b)
    d = b - a
    bm = bm_capsule(radius, d.length, segments, rings)
    transform(bm, Matrix.Translation((a + b) * 0.5) @ aim_matrix(d))
    return bm


def two_bone_ik(root, target, len_a, len_b, pole):
    """Return the elbow position for a planar two-bone chain."""
    root, target, pole = Vector(root), Vector(target), Vector(pole)
    to_target = target - root
    dist = min(to_target.length, (len_a + len_b) * 0.999)
    dir_t = to_target.normalized()
    # law of cosines: angle at root between the chain and the target line
    cos_a = (len_a ** 2 + dist ** 2 - len_b ** 2) / (2 * len_a * dist)
    cos_a = max(-1.0, min(1.0, cos_a))
    ang = math.acos(cos_a)
    # bend plane from the pole vector
    pole_dir = (pole - root)
    pole_dir = pole_dir - dir_t * pole_dir.dot(dir_t)
    pole_dir.normalize()
    return root + dir_t * (len_a * math.cos(ang)) + pole_dir * (len_a * math.sin(ang))


# --------------------------------------------------------------------------
# Body parts
# --------------------------------------------------------------------------
def build_head():
    c = Vector(P["head_center"])
    rx, ry, rz = P["head_radii"]
    bm = bm_sphere(1.0, 48, 24)
    for v in bm.verts:
        x, y, z = v.co
        # flatten the face a little and give the jaw a softer, rounder chin
        if y < 0:
            y *= 0.94
        if z < 0:
            z *= 0.97
        v.co = Vector((x * rx, y * ry, z * rz))
    obj = link_object("Head", bm, mat("Skin"))
    obj.location = c
    return obj


def build_neck():
    bm = bm_cylinder(0.050, 0.054, 0.07, 24)
    obj = link_object("Neck", bm, mat("Skin"))
    obj.location = (0.0, 0.004, 0.598)
    return obj


def head_point(az_deg, el_deg, offset):
    """Point on (or `offset` metres outside) the head ellipsoid.

    az = 0 faces the viewer (-Y), positive az turns toward the character's
    left (+X). el = 0 is the head centre height, 90 is the crown.
    """
    c = Vector(P["head_center"])
    rx, ry, rz = P["head_radii"]
    az, el = math.radians(az_deg), math.radians(el_deg)
    d = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
    return c + Vector((d.x * (rx + offset), d.y * (ry + offset), d.z * (rz + offset)))


def hairline_elevation(az_deg):
    """Elevation (deg) of the hairline: high on the forehead, low at the nape."""
    a = math.radians(az_deg)
    front, side, back = 40.0, 20.0, -20.0
    c = math.cos(a)
    if c >= 0:
        return side + (front - side) * c ** 1.6
    return side + (back - side) * (-c) ** 0.9


def sweep_tube(points, radii, flatten=0.55, segments=10, up_hint=None):
    """Tapered tube along `points`; cross-section squashed by `flatten`.

    Used for hair clumps: wide at the root, pointed at the tip, and slightly
    flat so the clump lies on the head like a drawn lock of hair.
    """
    bm = bmesh.new()
    rings = []
    n = len(points)
    for i, p in enumerate(points):
        a = points[max(0, i - 1)]
        b = points[min(n - 1, i + 1)]
        t = (b - a).normalized()
        hint = up_hint if up_hint is not None else (p - Vector(P["head_center"])).normalized()
        nrm = (hint - t * hint.dot(t))
        if nrm.length < 1e-6:
            nrm = Vector((0, 0, 1))
        nrm.normalize()
        side = t.cross(nrm).normalized()
        r = radii[i]
        if r < 1e-5:
            rings.append([bm.verts.new(p)])
            continue
        ring = []
        for k in range(segments):
            ang = 2 * math.pi * k / segments
            ring.append(bm.verts.new(p + side * (math.cos(ang) * r) + nrm * (math.sin(ang) * r * flatten)))
        rings.append(ring)
    for i in range(n - 1):
        a, b = rings[i], rings[i + 1]
        if len(b) == 1:
            for k in range(len(a)):
                bm.faces.new((a[k], a[(k + 1) % len(a)], b[0]))
        elif len(a) == 1:
            for k in range(len(b)):
                bm.faces.new((a[0], b[(k + 1) % len(b)], b[k]))
        else:
            for k in range(len(a)):
                bm.faces.new((a[k], a[(k + 1) % len(a)], b[(k + 1) % len(b)], b[k]))
    if len(rings[0]) > 1:
        bm.faces.new(list(reversed(rings[0])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


def catmull(points, samples):
    pts = [Vector(p) for p in points]
    out = []
    ext = [pts[0] + (pts[0] - pts[1])] + pts + [pts[-1] + (pts[-1] - pts[-2])]
    segs = len(pts) - 1
    for s in range(samples):
        u = s / (samples - 1) * segs
        i = min(int(u), segs - 1)
        t = u - i
        p0, p1, p2, p3 = ext[i], ext[i + 1], ext[i + 2], ext[i + 3]
        t2, t3 = t * t, t * t * t
        out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    return out


def lock(spec, root_radius, flatten=0.5, samples=12, taper=1.15):
    """A hair lock from (az, el, offset) control points, root -> tip."""
    ctrl = [head_point(*p) if len(p) == 3 else Vector(p[0]) for p in spec]
    pts = catmull(ctrl, samples)
    radii = []
    for i in range(samples):
        t = i / (samples - 1)
        radii.append(root_radius * max(0.0, 1.0 - t) ** taper * (1.0 + 0.25 * math.sin(math.pi * min(1.0, t * 1.6))))
    radii[-1] = 0.0
    return sweep_tube(pts, radii, flatten=flatten)


def flow_lock(a, b, root_radius, puff=0.030, base=0.018, tip_lift=0.012,
              flatten=0.42, samples=14, bend=0.0):
    """A chunky hair clump flowing over the skull from a=(az, el) to b=(az, el).

    The clump hugs the head (offset `base`), bulges in the middle (`puff`) and
    lifts its pointed tip slightly off the surface so silhouettes stay spiky.
    `bend` curls the path sideways (degrees of azimuth at mid-length).
    """
    pts, radii = [], []
    for i in range(samples):
        t = i / (samples - 1)
        az = a[0] + (b[0] - a[0]) * t + bend * math.sin(math.pi * t)
        el = a[1] + (b[1] - a[1]) * t
        off = base + puff * math.sin(math.pi * min(1.0, t * 1.1)) ** 0.8 + tip_lift * t ** 3
        pts.append(head_point(az, el, off))
        radii.append(root_radius * (1.0 - t) ** 0.9 * (0.75 + 0.45 * math.sin(math.pi * min(1.0, 0.15 + t))))
    radii[-1] = 0.0
    return sweep_tube(pts, radii, flatten=flatten)


def build_hair():
    pieces = []

    # Cap: a tight shell from the crown to the hairline that fills the gaps
    # between clumps.
    seg_u, seg_v = 56, 16
    bm = bmesh.new()
    grid = []
    for j in range(seg_v + 1):
        row = []
        v = j / seg_v
        for i in range(seg_u):
            az = 360.0 * i / seg_u - 180.0
            el_line = hairline_elevation(az)
            el = 90.0 - (90.0 - el_line) * v
            puff = 0.016 + 0.020 * (1.0 - v) ** 1.5
            row.append(bm.verts.new(head_point(az, el, puff)))
        grid.append(row)
    for j in range(seg_v):
        for i in range(seg_u):
            a = grid[j][i]
            b = grid[j][(i + 1) % seg_u]
            cc = grid[j + 1][(i + 1) % seg_u]
            d = grid[j + 1][i]
            bm.faces.new((a, b, cc, d))
    bmesh.ops.remove_doubles(bm, verts=grid[0], dist=1e-4)
    bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=0.014)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    pieces.append(bm)

    # Messy fringe: clumps from the front of the crown down onto the forehead,
    # tips at uneven heights and alternating curl directions.
    fringe = [
        # (root az, root el), (tip az, tip el), radius, bend
        ((-50, 72), (-68, 24), 0.050, -6),
        ((-30, 76), (-42, 15), 0.056, -8),
        ((-12, 78), (-22, 12), 0.058, 5),
        ((6, 78), (0, 18), 0.056, -5),
        ((22, 76), (22, 26), 0.052, 7),
        ((40, 72), (50, 30), 0.050, 8),
    ]
    for a, b, r, bend in fringe:
        pieces.append(flow_lock(a, b, r, puff=0.030, base=0.020, tip_lift=0.010, bend=bend))

    # Sides, above the headphone cups.
    for side in (-1, 1):
        for az0, az1, el1, r in ((62, 76, 22, 0.052), (84, 96, 16, 0.050), (106, 118, 8, 0.050)):
            pieces.append(flow_lock((side * az0, 74), (side * az1, el1), r, puff=0.026, base=0.018, bend=side * 4))

    # Back: long clumps down to the nape.
    for az in (132, 156, 180, 204, 228):
        pieces.append(flow_lock((az, 76), (az + (6 if az < 180 else -6), -22), 0.060, puff=0.030, base=0.018, tip_lift=0.006))

    # Crown spikes: the illustration's cowlick, a few strands rising toward
    # the character's left. Explicit points keep the tips sharp.
    spikes = [
        (head_point(4, 74, 0.030), Vector((0.030, -0.018, 0.050)), Vector((0.085, -0.010, 0.082)), 0.030),
        (head_point(22, 78, 0.030), Vector((0.040, -0.004, 0.040)), Vector((0.110, 0.008, 0.052)), 0.026),
        (head_point(-14, 76, 0.030), Vector((0.008, -0.022, 0.050)), Vector((0.040, -0.020, 0.090)), 0.024),
    ]
    for root, mid, tip, r in spikes:
        pieces.append(lock([(root,), (root + mid,), (root + tip,)], r, flatten=0.7, samples=12, taper=1.3))

    bm = bmesh.new()
    me_tmp = bpy.data.meshes.new("tmp")
    for piece in pieces:
        piece.to_mesh(me_tmp)
        bm.from_mesh(me_tmp)
        piece.free()
    bpy.data.meshes.remove(me_tmp)
    return link_object("Hair", bm, mat("Hair"))


def build_headphones():
    c = Vector(P["head_center"])
    parts = []
    cup_x = P["head_radii"][0] + 0.024
    cup_z = c.z - 0.005
    # Band: an arc of rectangular cross-section over the head.
    band_r = 0.249
    seg = 48
    bm = bmesh.new()
    rings = []
    for i in range(seg + 1):
        t = math.radians(8 + (164 * i / seg))
        cx = math.cos(t) * band_r
        cz = math.sin(t) * band_r * 0.98
        center = Vector((cx, 0.020, c.z + 0.02 + cz))
        outward = Vector((math.cos(t), 0, math.sin(t))).normalized()
        w, th = 0.016, 0.0085
        ring = []
        for dy, dn in ((-w, -th), (w, -th), (w, th), (-w, th)):
            ring.append(bm.verts.new(center + Vector((0, dy, 0)) + outward * dn))
        rings.append(ring)
    for i in range(seg):
        a, b = rings[i], rings[i + 1]
        for k in range(4):
            bm.faces.new((a[k], a[(k + 1) % 4], b[(k + 1) % 4], b[k]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    parts.append(bm)

    for side in (-1, 1):
        x = side * cup_x
        # yoke connecting band and cup
        yoke = bm_round_box(0.020, 0.030, 0.070, 0.008, 3)
        transform(yoke, Matrix.Translation((side * (cup_x + 0.004), 0.018, cup_z + 0.078)))
        parts.append(yoke)
        # cup shell
        cup = bm_cylinder(0.070, 0.064, 0.050, 40)
        transform(cup, Matrix.Translation((x + side * 0.022, 0.006, cup_z)) @ Matrix.Rotation(math.radians(90 * side), 4, "Y"))
        bmesh.ops.bevel(cup, geom=rim_edges(cup), offset=0.012, segments=3, affect="EDGES", clamp_overlap=True)
        parts.append(cup)
        # cushion ring against the head
        cush = bm_cylinder(0.066, 0.066, 0.022, 40)
        transform(cush, Matrix.Translation((x - side * 0.008, 0.006, cup_z)) @ Matrix.Rotation(math.radians(90), 4, "Y"))
        bmesh.ops.bevel(cush, geom=rim_edges(cush), offset=0.009, segments=3, affect="EDGES", clamp_overlap=True)
        parts.append(cush)

    bm = bmesh.new()
    me_tmp = bpy.data.meshes.new("tmp")
    for piece in parts:
        piece.to_mesh(me_tmp)
        bm.from_mesh(me_tmp)
        piece.free()
    bpy.data.meshes.remove(me_tmp)
    return link_object("Headphones", bm, mat("Dark"))


def torso_shape(v):
    """Tapered rounded torso (shared by shirt and strap placement)."""
    rx, ry, rz = P["torso_radii"]
    x, y, z = v
    t = (z + 1.0) * 0.5          # 0 bottom -> 1 top
    taper = 1.0 + (P["torso_taper"] - 1.0) * t ** 1.3
    # flatten the base so the shirt hem reads as a hem
    if z < -0.55:
        z = -0.55 - (-0.55 - z) * 0.35
    return Vector((x * rx * taper, y * ry * taper, z * rz))


def build_torso():
    c = Vector(P["torso_center"])
    bm = bm_sphere(1.0, 40, 20)
    for v in bm.verts:
        v.co = torso_shape(v.co) + c
    return link_object("Shirt", bm, mat("Shirt"))


def build_collar():
    parts = []
    # back/neck band
    ring = bm_cylinder(0.070, 0.064, 0.030, 32, cap=False)
    transform(ring, Matrix.Translation((0, 0.008, 0.598)) @ Matrix.Rotation(math.radians(-8), 4, "X"))
    bmesh.ops.solidify(ring, geom=list(ring.faces), thickness=0.008)
    parts.append(ring)
    # two folded flaps on the chest
    for side in (-1, 1):
        flap = bmesh.new()
        tip = Vector((side * 0.050, -0.098, 0.540))
        a = Vector((side * 0.012, -0.070, 0.600))
        b = Vector((side * 0.070, -0.046, 0.596))
        n = Vector((0, -1, 0.35)).normalized() * 0.008
        vs = [flap.verts.new(p) for p in (a, b, tip)]
        vb = [flap.verts.new(p + n) for p in (a, b, tip)]
        flap.faces.new(vs if side > 0 else list(reversed(vs)))
        flap.faces.new(list(reversed(vb)) if side > 0 else vb)
        for i in range(3):
            j = (i + 1) % 3
            q = (vs[i], vs[j], vb[j], vb[i])
            flap.faces.new(q if side > 0 else list(reversed(q)))
        bmesh.ops.subdivide_edges(flap, edges=list(flap.edges), cuts=2, use_grid_fill=True)
        parts.append(flap)
    # placket buttons
    for z in (0.556, 0.522):
        btn = bm_sphere(0.0075, 12, 6)
        transform(btn, Matrix.Translation((0.0, -0.094 - (0.6 - z) * 0.12, z)) @ Matrix.Diagonal((1, 0.5, 1, 1)))
        parts.append(btn)
    bm = bmesh.new()
    me_tmp = bpy.data.meshes.new("tmp")
    for piece in parts:
        piece.to_mesh(me_tmp)
        bm.from_mesh(me_tmp)
        piece.free()
    bpy.data.meshes.remove(me_tmp)
    obj = link_object("Collar", bm, mat("Shirt"))
    # buttons get the dark material via a second slot
    obj.data.materials.append(mat("Dark"))
    for poly in obj.data.polygons:
        if poly.area < 0.00009 and poly.center.y < -0.085 and poly.center.z < 0.565:
            poly.material_index = 1
    return obj


def build_strap():
    """Crossbody strap: from the character's left shoulder to the right hip."""
    c = Vector(P["torso_center"])
    bm = bmesh.new()
    path = []
    steps = 28
    for i in range(steps + 1):
        t = i / steps
        # parametric path across the front of the torso
        x = 0.088 - t * 0.205
        z = 0.612 - t * 0.255
        # project onto the torso surface along -Y
        local = Vector((x - c.x, 0.0, z - c.z))
        rx, ry, rz = P["torso_radii"]
        zt = max(-0.98, min(0.98, local.z / rz))
        taper = 1.0 + (P["torso_taper"] - 1.0) * ((zt + 1) * 0.5) ** 1.3
        ex = local.x / (rx * taper)
        inside = max(0.0, 1.0 - ex * ex - zt * zt)
        y = -math.sqrt(inside) * ry * taper - 0.010
        if t < 0.06:  # wrap over the shoulder
            y += (0.06 - t) * 0.9
        path.append(Vector((x, y + c.y, z)))
    width, thick = 0.034, 0.008
    rows = []
    for i, p in enumerate(path):
        a = path[max(0, i - 1)]
        b = path[min(len(path) - 1, i + 1)]
        tangent = (b - a).normalized()
        normal = Vector((0, -1, 0))
        normal = (normal - tangent * normal.dot(tangent)).normalized()
        side = tangent.cross(normal).normalized()
        row = []
        for s, n in ((-1, 0), (1, 0), (1, 1), (-1, 1)):
            row.append(bm.verts.new(p + side * (s * width * 0.5) + normal * (n * thick)))
        rows.append(row)
    for i in range(len(rows) - 1):
        a, b = rows[i], rows[i + 1]
        for k in range(4):
            bm.faces.new((a[k], b[k], b[(k + 1) % 4], a[(k + 1) % 4]))
    bm.faces.new(rows[0])
    bm.faces.new(list(reversed(rows[-1])))
    obj = link_object("Strap", bm, mat("Dark"), smooth=False)
    return obj


def build_hips_and_legs():
    parts = {}
    # A soft filler under the shirt hem so legs never show a gap.
    bm = bm_round_box(0.234, 0.176, 0.074, 0.034, 4)
    transform(bm, Matrix.Translation((0, 0.004, P["hip_z"] + 0.016)))
    parts["Hips"] = link_object("Hips", bm, mat("Pants"))
    for side, tag in ((1, "L"), (-1, "R")):
        x = side * P["leg_x"]
        leg = segment_capsule((x, 0.0, 0.300), (x, 0.0, 0.090), P["leg_radius"], 28, 14)
        parts["Leg." + tag] = link_object("Leg." + tag, leg, mat("Pants"))
        shoe = bm_sphere(1.0, 28, 14)
        for v in shoe.verts:
            z = v.co.z
            if z < -0.25:  # flat sole
                z = -0.25 - (-0.25 - z) * 0.25
            v.co = Vector((v.co.x * 0.050, v.co.y * 0.074, z * 0.050))
        transform(shoe, Matrix.Translation((x * 1.06, -0.022, 0.040)))
        parts["Shoe." + tag] = link_object("Shoe." + tag, shoe, mat("Shoe"))
    return parts


# --------------------------------------------------------------------------
# Record player
# --------------------------------------------------------------------------
def player_matrix():
    return Matrix.Translation(Vector(P["player_center"])) @ Matrix.Rotation(math.radians(P["player_tilt_deg"]), 4, "X")


def build_record_player():
    w, d, h = P["player_size"]
    M = player_matrix()
    objs = {}

    body = bm_round_box(w, d, h, 0.016, 4)
    # front panel slot (a shallow inset rectangle) is drawn as a separate dark plate
    transform(body, M)
    objs["Player"] = link_object("RecordPlayer", body, mat("Player"))

    details = []
    slot = bm_round_box(0.060, 0.004, 0.014, 0.003, 2)
    transform(slot, M @ Matrix.Translation((0.085, -d * 0.5 - 0.001, -0.006)))
    details.append(slot)
    knob = bm_cylinder(0.013, 0.012, 0.012, 20)
    transform(knob, M @ Matrix.Translation((0.128, -0.062, h * 0.5 + 0.006)))
    details.append(knob)
    knob2 = bm_cylinder(0.009, 0.008, 0.010, 16)
    transform(knob2, M @ Matrix.Translation((0.128, -0.030, h * 0.5 + 0.005)))
    details.append(knob2)
    bm = bmesh.new()
    me_tmp = bpy.data.meshes.new("tmp")
    for piece in details:
        piece.to_mesh(me_tmp)
        bm.from_mesh(me_tmp)
        piece.free()
    bpy.data.meshes.remove(me_tmp)
    objs["PlayerDetails"] = link_object("PlayerDetails", bm, mat("Dark"))

    # Vinyl (spins). Built around its own origin so the runtime can rotate it.
    vinyl = bm_cylinder(0.104, 0.104, 0.006, 64)
    objs["Vinyl"] = link_object("Vinyl", vinyl, mat("Vinyl"))
    label = bm_cylinder(0.034, 0.034, 0.0022, 48)
    transform(label, Matrix.Translation((0, 0, 0.0035)))
    lab = link_object("Label", label, mat("Label"))
    spindle = bm_cylinder(0.004, 0.004, 0.010, 12)
    transform(spindle, Matrix.Translation((0, 0, 0.006)))
    lab_sp = link_object("Spindle", spindle, mat("Metal"))
    vin_center = M @ Vector((-0.032, 0.004, h * 0.5 + 0.004))
    vin_rot = M.to_3x3().to_4x4()
    for o in (objs["Vinyl"], lab, lab_sp):
        o.matrix_world = Matrix.Translation(vin_center) @ vin_rot @ o.matrix_world
    lab.parent = objs["Vinyl"]
    lab.matrix_parent_inverse = objs["Vinyl"].matrix_world.inverted()
    lab_sp.parent = objs["Vinyl"]
    lab_sp.matrix_parent_inverse = objs["Vinyl"].matrix_world.inverted()

    # Tonearm (pivots at its base)
    arm_parts = []
    base = bm_cylinder(0.016, 0.018, 0.016, 20)
    transform(base, Matrix.Translation((0, 0, 0.008)))
    arm_parts.append(base)
    rod = segment_capsule((0, 0, 0.018), (-0.052, -0.074, 0.016), 0.0042, 10, 6)
    arm_parts.append(rod)
    head = bm_round_box(0.016, 0.026, 0.008, 0.003, 2)
    transform(head, Matrix.Translation((-0.056, -0.083, 0.013)) @ Matrix.Rotation(math.radians(35), 4, "Z"))
    arm_parts.append(head)
    bm = bmesh.new()
    me_tmp = bpy.data.meshes.new("tmp")
    for piece in arm_parts:
        piece.to_mesh(me_tmp)
        bm.from_mesh(me_tmp)
        piece.free()
    bpy.data.meshes.remove(me_tmp)
    tone = link_object("Tonearm", bm, mat("Metal"))
    pivot = M @ Vector((0.118, 0.052, h * 0.5))
    tone.matrix_world = Matrix.Translation(pivot) @ M.to_3x3().to_4x4()
    objs["Tonearm"] = tone
    return objs, vin_center


# --------------------------------------------------------------------------
# Arms (posed to hold the record player)
# --------------------------------------------------------------------------
def arm_chain(side):
    sh = Vector((side * P["shoulder"][0], P["shoulder"][1], P["shoulder"][2]))
    M = player_matrix()
    w, d, h = P["player_size"]
    # grip point: the side wall of the player, a bit toward the front and below centre
    grip = M @ Vector((side * (w * 0.5 + 0.010), -0.030, -0.012))
    wrist = grip + Vector((side * 0.030, 0.020, 0.010))
    pole = sh + Vector((side * 0.30, 0.20, -0.10))
    elbow = two_bone_ik(sh, wrist, P["upper_arm_len"], P["forearm_len"], pole)
    return sh, elbow, wrist, grip


def build_arm(side, tag):
    sh, elbow, wrist, grip = arm_chain(side)
    objs = {}
    upper = segment_capsule(sh, elbow, P["arm_radius"], 24, 12)
    objs["UpperArm." + tag] = link_object("UpperArm." + tag, upper, mat("Skin"))
    # short sleeve: a flared tube around the top of the upper arm
    d = (elbow - sh).normalized()
    sleeve = bm_cylinder(0.060, 0.057, 0.060, 32, cap=True)
    bmesh.ops.bevel(sleeve, geom=rim_edges(sleeve), offset=0.008, segments=2, affect="EDGES", clamp_overlap=True)
    transform(sleeve, Matrix.Translation(sh + d * 0.034) @ aim_matrix(-d))
    objs["Sleeve." + tag] = link_object("Sleeve." + tag, sleeve, mat("Shirt"))
    fore = segment_capsule(elbow, wrist, P["arm_radius"] * 0.93, 24, 12)
    objs["Forearm." + tag] = link_object("Forearm." + tag, fore, mat("Skin"))
    hand = bm_sphere(1.0, 24, 12)
    for v in hand.verts:
        v.co = Vector((v.co.x * P["hand_radius"] * 0.78, v.co.y * P["hand_radius"] * 1.05, v.co.z * P["hand_radius"] * 1.12))
    hand_center = (wrist + grip) * 0.5 + Vector((0, 0, 0.004))
    transform(hand, Matrix.Translation(hand_center) @ aim_matrix((grip - wrist), Vector((0, -1, 0))))
    # thumb nub on top of the player edge
    thumb = bm_capsule(0.012, 0.018, 12, 6)
    M = player_matrix()
    thumb_pos = M @ Vector((side * (P["player_size"][0] * 0.5 - 0.010), -0.040, P["player_size"][2] * 0.5 + 0.006))
    transform(thumb, Matrix.Translation(thumb_pos) @ aim_matrix(Vector((-side, -0.2, 0.15))))
    bm = bmesh.new()
    me_tmp = bpy.data.meshes.new("tmp")
    for piece in (hand, thumb):
        piece.to_mesh(me_tmp)
        bm.from_mesh(me_tmp)
        piece.free()
    bpy.data.meshes.remove(me_tmp)
    objs["Hand." + tag] = link_object("Hand." + tag, bm, mat("Skin"))
    return objs, (sh, elbow, wrist, grip)


# --------------------------------------------------------------------------
# Rig
# --------------------------------------------------------------------------
def build_armature(arm_points, vinyl_center):
    arm_data = bpy.data.armatures.new("JohnRig")
    rig = bpy.data.objects.new("JohnRig", arm_data)
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def bone(name, head, tail, parent=None, roll=0.0, connect=False):
        b = eb.new(name)
        b.head = Vector(head)
        b.tail = Vector(tail)
        b.roll = roll
        if parent:
            b.parent = eb[parent]
            b.use_connect = connect
        return b

    bone("root", (0, 0, 0), (0, 0, 0.08))
    bone("hips", (0, 0, 0.27), (0, 0, 0.35), "root")
    bone("spine", (0, 0, 0.35), (0, 0, 0.46), "hips", connect=True)
    bone("chest", (0, 0, 0.46), (0, 0, 0.575), "spine", connect=True)
    bone("neck", (0, 0, 0.575), (0, 0, 0.64), "chest", connect=True)
    bone("head", (0, 0, 0.64), (0, 0, 0.95), "neck", connect=True)
    bone("hair", (0, 0, 0.95), (0, 0, 1.03), "head")
    bone("headphones", (0, 0.02, 0.79), (0, 0.02, 0.88), "head")
    for side, tag in ((1, "L"), (-1, "R")):
        sh, elbow, wrist, grip = arm_points[tag]
        bone("shoulder." + tag, (side * 0.03, 0, 0.555), sh, "chest")
        bone("upper_arm." + tag, sh, elbow, "shoulder." + tag, connect=True)
        bone("forearm." + tag, elbow, wrist, "upper_arm." + tag, connect=True)
        bone("hand." + tag, wrist, wrist + (grip - wrist).normalized() * 0.05, "forearm." + tag, connect=True)
        x = side * P["leg_x"]
        bone("thigh." + tag, (x, 0, 0.29), (x, 0, 0.14), "hips")
        bone("shin." + tag, (x, 0, 0.14), (x, 0, 0.06), "thigh." + tag, connect=True)
        bone("foot." + tag, (x, 0, 0.06), (x, -0.075, 0.03), "shin." + tag, connect=True)
    M = player_matrix()
    up = (M.to_3x3() @ Vector((0, 0, 1))).normalized()
    pc = Vector(P["player_center"])
    bone("prop", pc, pc + up * 0.08, "chest")
    bone("record", vinyl_center, vinyl_center + up * 0.05, "prop")
    tone_pivot = M @ Vector((0.118, 0.052, P["player_size"][2] * 0.5))
    bone("tonearm", tone_pivot, tone_pivot + up * 0.04, "prop")
    bpy.ops.object.mode_set(mode="OBJECT")
    return rig


def parent_to_bone(obj, rig, bone_name):
    world = obj.matrix_world.copy()
    obj.parent = rig
    obj.parent_type = "BONE"
    obj.parent_bone = bone_name
    obj.matrix_world = world


def add_socket(name, location, rig, bone_name):
    empty = bpy.data.objects.new(name, None)
    empty.empty_display_type = "SPHERE"
    empty.empty_display_size = 0.012
    bpy.context.scene.collection.objects.link(empty)
    empty.matrix_world = Matrix.Translation(Vector(location))
    parent_to_bone(empty, rig, bone_name)
    return empty


# --------------------------------------------------------------------------
# Preview renders
# --------------------------------------------------------------------------
def setup_preview(scene):
    try:
        scene.render.engine = "BLENDER_WORKBENCH"
    except TypeError:
        scene.render.engine = "BLENDER_EEVEE"
    shading = scene.display.shading
    shading.light = "STUDIO"
    shading.color_type = "MATERIAL"
    shading.show_object_outline = True
    shading.object_outline_color = (0, 0, 0)
    shading.show_cavity = False
    scene.display.render_aa = "8"
    scene.render.resolution_x = 900
    scene.render.resolution_y = 1100
    scene.render.film_transparent = False
    world = bpy.data.worlds.new("Preview")
    world.color = (0.12, 0.12, 0.12)
    scene.world = world
    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 1.25
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    return cam


def render_views(folder, cam, focus="body"):
    os.makedirs(folder, exist_ok=True)
    if focus == "head":
        cam.data.ortho_scale = 0.62
        bpy.context.scene.render.resolution_x = 900
        bpy.context.scene.render.resolution_y = 900
    views = {
        "front": 0,
        "three_quarter": 35,
        "side": 90,
        "back": 180,
    }
    target = Vector((0, 0, 0.80 if focus == "head" else 0.53))
    shading = bpy.context.scene.display.shading
    for light in ("STUDIO", "FLAT"):
        shading.light = light
        for name, yaw in views.items():
            a = math.radians(yaw)
            dist = 4.0
            pos = target + Vector((math.sin(a) * dist, -math.cos(a) * dist, 0.25))
            cam.location = pos
            direction = target - pos
            cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
            bpy.context.scene.render.filepath = os.path.join(folder, f"char_{light.lower()}_{name}.png")
            bpy.ops.render.render(write_still=True)


# --------------------------------------------------------------------------
# Main
# --------------------------------------------------------------------------
def main():
    args = parse_args()
    reset_scene()
    scene = bpy.context.scene

    head = build_head()
    neck = build_neck()
    hair = build_hair()
    phones = build_headphones()
    shirt = build_torso()
    collar = build_collar()
    strap = build_strap()
    legs = build_hips_and_legs()
    player_objs, vinyl_center = build_record_player()
    arms = {}
    arm_points = {}
    for side, tag in ((1, "L"), (-1, "R")):
        objs, pts = build_arm(side, tag)
        arms.update(objs)
        arm_points[tag] = pts

    rig = build_armature(arm_points, vinyl_center)

    parent_to_bone(head, rig, "head")
    parent_to_bone(neck, rig, "neck")
    parent_to_bone(hair, rig, "hair")
    parent_to_bone(phones, rig, "headphones")
    parent_to_bone(shirt, rig, "spine")
    parent_to_bone(collar, rig, "chest")
    parent_to_bone(strap, rig, "chest")
    parent_to_bone(legs["Hips"], rig, "hips")
    for tag in ("L", "R"):
        parent_to_bone(legs["Leg." + tag], rig, "thigh." + tag)
        parent_to_bone(legs["Shoe." + tag], rig, "foot." + tag)
        parent_to_bone(arms["UpperArm." + tag], rig, "upper_arm." + tag)
        parent_to_bone(arms["Sleeve." + tag], rig, "upper_arm." + tag)
        parent_to_bone(arms["Forearm." + tag], rig, "forearm." + tag)
        parent_to_bone(arms["Hand." + tag], rig, "hand." + tag)
    parent_to_bone(player_objs["Player"], rig, "prop")
    parent_to_bone(player_objs["PlayerDetails"], rig, "prop")
    parent_to_bone(player_objs["Vinyl"], rig, "record")
    parent_to_bone(player_objs["Tonearm"], rig, "tonearm")

    # Sockets used by the web runtime
    c = Vector(P["head_center"])
    add_socket("socket_bubble", (0, 0, 1.10), rig, "head")
    add_socket("socket_look", (0, -0.21, 0.80), rig, "head")
    cup_x = P["head_radii"][0] + 0.046
    add_socket("socket_cable_head", (cup_x, 0.010, c.z - 0.060), rig, "headphones")
    M = player_matrix()
    w, d, h = P["player_size"]
    add_socket("socket_cable_player", M @ Vector((w * 0.5 - 0.02, 0.060, h * 0.5)), rig, "prop")
    for side, tag in ((1, "L"), (-1, "R")):
        add_socket("socket_grip." + tag, arm_points[tag][3], rig, "prop")
        add_socket("socket_ear." + tag, (side * (cup_x + 0.02), 0.0, c.z), rig, "headphones")
    add_socket("socket_tap", M @ Vector((0.090, -0.050, h * 0.5 + 0.02)), rig, "prop")
    add_socket("socket_notes", (0.20, -0.05, 1.02), rig, "head")

    rig.data.display_type = "STICK"
    rig.show_in_front = True

    if args["blend"]:
        os.makedirs(os.path.dirname(os.path.abspath(args["blend"])), exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(args["blend"]), compress=True)

    if args["out"]:
        out = os.path.abspath(args["out"])
        os.makedirs(os.path.dirname(out), exist_ok=True)
        bpy.ops.export_scene.gltf(
            filepath=out,
            export_format="GLB",
            use_selection=False,
            export_apply=True,
            export_yup=True,
            export_animations=False,
            export_materials="EXPORT",
            export_extras=True,
            export_cameras=False,
            export_lights=False,
        )
        print("EXPORTED", out, os.path.getsize(out))

    if args["renders"]:
        cam = setup_preview(scene)
        render_views(args["renders"], cam, args["focus"])
        print("RENDERED", args["renders"])


main()
