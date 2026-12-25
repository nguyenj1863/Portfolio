"""
Shared helpers for the stage asset builds (Blender 5.2, run headless).

Conventions
-----------
* Blender is Z-up; objects face -Y. The glTF exporter converts to Y-up with the
  front facing +Z, which is what the web runtime expects.
* Units are the stage's: the plinth is 1.42 in radius and a hero object about 1
  tall. Each object is built at its own pivot (the point it turns about) and
  the runtime composes the scene, so one model serves several scenes.
* Object names are the contract with the runtime (src/lib/stage/scenes/*.ts):
  the runtime decides how each part is drawn (dots, paper, ink, accent) by
  name. Blender materials only colour the previews.
* Ambient occlusion is baked into a point colour attribute named "AO" by ray
  casting (bake_ao); the stipple shader uses it to darken creases.
"""

import math
import os
import random

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

# --------------------------------------------------------------------------
# Palette (preview only; the runtime owns the final look)
# --------------------------------------------------------------------------
PALETTE = {
    "GlassMat": (0.72, 0.78, 0.8),
    "Milk": (0.95, 0.95, 0.92),
    "Matcha": (0.25, 0.62, 0.3),
    "Ice": (0.85, 0.92, 0.95),
    "Ceramic": (0.42, 0.43, 0.4),
    "Glaze": (0.82, 0.8, 0.74),
    "Bamboo": (0.86, 0.8, 0.62),
    "Thread": (0.12, 0.12, 0.12),
    "Skin": (0.93, 0.90, 0.86),
    "Hair": (0.035, 0.035, 0.04),
    "Brow": (0.035, 0.035, 0.04),
    "Eye": (0.03, 0.03, 0.035),
    "EyeHi": (1.0, 1.0, 1.0),
    "Mouth": (0.10, 0.06, 0.06),
    "Shirt": (0.96, 0.955, 0.94),
    "Button": (0.80, 0.80, 0.78),
    "Strap": (0.12, 0.12, 0.13),
    "Buckle": (0.62, 0.62, 0.64),
    "Pants": (0.20, 0.20, 0.215),
    "Shoe": (0.93, 0.93, 0.92),
    "Sole": (0.13, 0.13, 0.14),
    "Phones": (0.10, 0.10, 0.11),
    "Cushion": (0.16, 0.16, 0.17),
    "Metal": (0.70, 0.70, 0.72),
    "Cable": (0.08, 0.08, 0.09),
    # deck
    "Plinth": (0.13, 0.13, 0.14),
    "Plate": (0.62, 0.62, 0.63),
    "Rubber": (0.06, 0.06, 0.065),
    "Platter": (0.55, 0.55, 0.56),
    "Vinyl": (0.025, 0.025, 0.03),
    "Label": (1.0, 0.41, 0.11),
    "Accent": (1.0, 0.41, 0.11),
    "Chrome": (0.82, 0.82, 0.84),
    "Felt": (0.20, 0.20, 0.21),
    "Light": (1.0, 0.95, 0.85),
    "Letter": (0.92, 0.91, 0.89),
    "Paper": (0.97, 0.965, 0.95),
    "Ink": (0.10, 0.10, 0.11),
    "Plastic": (0.85, 0.85, 0.84),
    "Dark": (0.16, 0.16, 0.17),
    "Screen": (0.06, 0.06, 0.07),
    "Glass": (0.70, 0.75, 0.78),
}

ROUGH = {"Vinyl": 0.15, "Chrome": 0.15, "Metal": 0.3, "Buckle": 0.3, "EyeHi": 0.5, "Eye": 0.1}
METAL = {"Chrome": 1.0, "Metal": 1.0, "Buckle": 1.0, "Platter": 0.6, "Plate": 0.5}

_MATS = {}


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _MATS.clear()


def material(name):
    """Material M_<name>. Unknown names fall back to mid grey."""
    if name in _MATS:
        return _MATS[name]
    rgb = PALETTE.get(name, (0.5, 0.5, 0.5))
    m = bpy.data.materials.new("M_" + name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
        bsdf.inputs["Roughness"].default_value = ROUGH.get(name, 0.75)
        bsdf.inputs["Metallic"].default_value = METAL.get(name, 0.0)
    m.diffuse_color = (*rgb, 1.0)
    m.roughness = ROUGH.get(name, 0.75)
    m.metallic = METAL.get(name, 0.0)
    _MATS[name] = m
    return m


# --------------------------------------------------------------------------
# bmesh primitives
# --------------------------------------------------------------------------
def bm_copy(bm):
    out = bmesh.new()
    me = bpy.data.meshes.new("_tmp")
    bm.to_mesh(me)
    out.from_mesh(me)
    bpy.data.meshes.remove(me)
    return out


def bm_merge(pieces):
    out = bmesh.new()
    me = bpy.data.meshes.new("_tmp")
    for p in pieces:
        p.to_mesh(me)
        out.from_mesh(me)
        p.free()
    bpy.data.meshes.remove(me)
    return out


def xform(bm, m):
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    return bm


def quad_sphere(radius=1.0, level=5):
    """Cube subdivided and cast to a sphere: even quads, good for deformation."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=(2 ** level) - 1, use_grid_fill=True)
    for v in bm.verts:
        v.co = v.co.normalized() * radius
    return bm


def uv_sphere(radius=1.0, seg=32, rings=16):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=radius)
    return bm


def cylinder(r1, r2, depth, seg=32, cap=True):
    """Along Z, centred."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=cap, cap_tris=False, segments=seg, radius1=r1, radius2=r2, depth=depth)
    return bm


def round_box(sx, sy, sz, r, seg=4):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector((sx, sy, sz)), verts=bm.verts)
    r = min(r, sx * 0.49, sy * 0.49, sz * 0.49)
    if r > 0:
        bmesh.ops.bevel(bm, geom=list(bm.verts) + list(bm.edges), offset=r, offset_type="OFFSET",
                        segments=seg, profile=0.5, affect="EDGES", clamp_overlap=True)
    return bm


def round_cylinder(radius, depth, bevel, seg=48, bseg=3):
    """Cylinder along Z with rounded rims."""
    bm = cylinder(radius, radius, depth, seg)
    rims = [e for e in bm.edges if all(abs(abs(v.co.z) - depth / 2) < 1e-6 for v in e.verts)
            and any(len(f.verts) > 4 for f in e.link_faces)]
    if bevel > 0 and rims:
        bmesh.ops.bevel(bm, geom=rims, offset=min(bevel, depth * 0.49, radius * 0.49), offset_type="OFFSET",
                        segments=bseg, profile=0.5, affect="EDGES", clamp_overlap=True)
    return bm


def torus(major, minor, seg=48, rseg=16, squash=1.0):
    """Torus in the XY plane; `squash` flattens the tube along Z."""
    bm = bmesh.new()
    rings = []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        ring = []
        for j in range(rseg):
            b = 2 * math.pi * j / rseg
            r = major + minor * math.cos(b)
            ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), minor * math.sin(b) * squash)))
        rings.append(ring)
    for i in range(seg):
        a, b = rings[i], rings[(i + 1) % seg]
        for j in range(rseg):
            bm.faces.new((a[j], b[j], b[(j + 1) % rseg], a[(j + 1) % rseg]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


def capsule(a, b, ra, rb=None, seg=20, rings=10):
    """Tapered capsule from point a (radius ra) to b (radius rb)."""
    rb = ra if rb is None else rb
    a, b = Vector(a), Vector(b)
    d = b - a
    L = d.length
    bm = uv_sphere(1.0, seg, rings * 2)
    for v in bm.verts:
        z = v.co.z
        if z >= 0:
            r = rb
            v.co = Vector((v.co.x * r, v.co.y * r, L + z * r))
        else:
            r = ra
            v.co = Vector((v.co.x * r, v.co.y * r, z * r))
    xform(bm, Matrix.Translation(a) @ aim(d))
    return bm


def aim(direction, up=Vector((0, 0, 1))):
    """Rotation (4x4) whose local +Z points along direction."""
    z = Vector(direction).normalized()
    x = Vector(up).cross(z)
    if x.length < 1e-6:
        x = Vector((1, 0, 0)).cross(z)
        if x.length < 1e-6:
            x = Vector((0, 1, 0)).cross(z)
    x.normalize()
    y = z.cross(x).normalized()
    return Matrix((x, y, z)).transposed().to_4x4()


def catmull(points, samples):
    pts = [Vector(p) for p in points]
    if len(pts) == 2:
        return [pts[0].lerp(pts[1], i / (samples - 1)) for i in range(samples)]
    ext = [pts[0] + (pts[0] - pts[1])] + pts + [pts[-1] + (pts[-1] - pts[-2])]
    segs = len(pts) - 1
    out = []
    for s in range(samples):
        u = s / (samples - 1) * segs
        i = min(int(u), segs - 1)
        t = u - i
        p0, p1, p2, p3 = ext[i], ext[i + 1], ext[i + 2], ext[i + 3]
        t2, t3 = t * t, t * t * t
        out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
                          + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    return out


def frames(points, up_fn):
    """Per-point (tangent, normal, binormal) along a polyline. up_fn(i, p) gives the normal hint."""
    n = len(points)
    out = []
    for i, p in enumerate(points):
        a = points[max(0, i - 1)]
        b = points[min(n - 1, i + 1)]
        t = (b - a).normalized()
        hint = Vector(up_fn(i, p))
        nrm = hint - t * hint.dot(t)
        if nrm.length < 1e-6:
            nrm = Vector((0, 0, 1)) - t * t.z
        nrm.normalize()
        out.append((t, nrm, t.cross(nrm).normalized()))
    return out


def sweep(points, profile, up_fn=None, cap_start=True, cap_end=True, scales=None, twist=None):
    """Sweep a closed 2D profile [(x, y), ...] along points.

    Profile x runs along the binormal, y along the normal. `scales` is a list
    of (sx, sy) per point (0 collapses to a tip). Returns (bm, per-vertex t).
    """
    up_fn = up_fn or (lambda i, p: (0, 0, 1))
    fr = frames(points, up_fn)
    bm = bmesh.new()
    rings = []
    tvals = {}
    n = len(points)
    for i, p in enumerate(points):
        t_axis, nrm, bin_ = fr[i]
        sx, sy = scales[i] if scales else (1.0, 1.0)
        ang = twist[i] if twist else 0.0
        ca, sa = math.cos(ang), math.sin(ang)
        tt = i / (n - 1) if n > 1 else 0.0
        if sx < 1e-6 and sy < 1e-6:
            v = bm.verts.new(p)
            tvals[v] = tt
            rings.append([v])
            continue
        ring = []
        for (px, py) in profile:
            x, y = px * sx, py * sy
            x, y = x * ca - y * sa, x * sa + y * ca
            v = bm.verts.new(p + bin_ * x + nrm * y)
            tvals[v] = tt
            ring.append(v)
        rings.append(ring)
    for i in range(n - 1):
        a, b = rings[i], rings[i + 1]
        if len(b) == 1 and len(a) > 1:
            for k in range(len(a)):
                bm.faces.new((a[k], a[(k + 1) % len(a)], b[0]))
        elif len(a) == 1 and len(b) > 1:
            for k in range(len(b)):
                bm.faces.new((a[0], b[(k + 1) % len(b)], b[k]))
        elif len(a) > 1:
            for k in range(len(a)):
                bm.faces.new((a[k], a[(k + 1) % len(a)], b[(k + 1) % len(b)], b[k]))
    if cap_start and len(rings[0]) > 2:
        bm.faces.new(list(reversed(rings[0])))
    if cap_end and len(rings[-1]) > 2:
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm, tvals


def ellipse_profile(rx, ry, n=12):
    return [(rx * math.cos(2 * math.pi * k / n), ry * math.sin(2 * math.pi * k / n)) for k in range(n)]


def rrect_profile(w, h, r, n_corner=4):
    """Rounded rectangle, counter-clockwise."""
    pts = []
    r = min(r, w / 2 - 1e-5, h / 2 - 1e-5)
    cx, cy = w / 2 - r, h / 2 - r
    for (sx, sy, a0) in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for k in range(n_corner + 1):
            a = math.radians(a0 + 90 * k / n_corner)
            pts.append((sx * cx + r * math.cos(a), sy * cy + r * math.sin(a)))
    return pts


# --------------------------------------------------------------------------
# Objects
# --------------------------------------------------------------------------
def to_object(name, bm, mat_name=None, smooth=True, collection=None):
    me = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    for poly in me.polygons:
        poly.use_smooth = smooth
    obj = bpy.data.objects.new(name, me)
    (collection or bpy.context.scene.collection).objects.link(obj)
    if mat_name:
        me.materials.append(material(mat_name))
    return obj


def add_part(obj, bm, mat_name, smooth=True):
    """Append bm to an existing object's mesh with another material slot."""
    me = obj.data
    mat = material(mat_name)
    idx = list(me.materials).index(mat) if mat.name in [m.name for m in me.materials] else None
    if idx is None:
        me.materials.append(mat)
        idx = len(me.materials) - 1
    bm_obj = bmesh.new()
    bm_obj.from_mesh(me)
    tmp = bpy.data.meshes.new("_tmp")
    bm.to_mesh(tmp)
    bm.free()
    start = len(bm_obj.faces)
    bm_obj.from_mesh(tmp)
    bpy.data.meshes.remove(tmp)
    bm_obj.faces.ensure_lookup_table()
    for f in bm_obj.faces[start:]:
        f.material_index = idx
        f.smooth = smooth
    bm_obj.to_mesh(me)
    bm_obj.free()


def apply_modifiers(obj):
    """Bake the modifier stack into the mesh without operators."""
    dg = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=dg)
    old = obj.data
    obj.modifiers.clear()
    obj.data = me
    bpy.data.meshes.remove(old)
    return obj


def remesh(obj, voxel, smooth_iter=6, smooth_factor=0.5, decimate=None):
    m = obj.modifiers.new("Remesh", "REMESH")
    m.mode = "VOXEL"
    m.voxel_size = voxel
    m.adaptivity = 0.0
    m.use_smooth_shade = True
    if smooth_iter:
        s = obj.modifiers.new("Smooth", "CORRECTIVE_SMOOTH")
        s.factor = smooth_factor
        s.iterations = smooth_iter
        s.smooth_type = "SIMPLE"
        s.use_only_smooth = True
    if decimate:
        d = obj.modifiers.new("Decimate", "DECIMATE")
        d.ratio = decimate
    apply_modifiers(obj)
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def bevel_mod(obj, width, segments=3, angle=35, harden=True):
    b = obj.modifiers.new("Bevel", "BEVEL")
    b.width = width
    b.segments = segments
    b.limit_method = "ANGLE"
    b.angle_limit = math.radians(angle)
    b.harden_normals = harden
    b.use_clamp_overlap = True
    return b


def weigh_normals(obj):
    """the faces stay flat right up to the bevel, which rounds between them"""
    m = obj.modifiers.new("wn", "WEIGHTED_NORMAL")
    m.mode = "FACE_AREA_WITH_ANGLE"
    m.weight = 100
    m.keep_sharp = True
    with bpy.context.temp_override(object=obj, active_object=obj, selected_editable_objects=[obj]):
        bpy.ops.object.modifier_apply(modifier=m.name)


def smooth_by_angle(obj, angle=40):
    obj.data.set_sharp_from_angle(angle=math.radians(angle))
    for p in obj.data.polygons:
        p.use_smooth = True


def join(objs, name=None):
    """Join objects into the first (keeps materials and attributes)."""
    objs = [o for o in objs if o is not None]
    base = objs[0]
    if len(objs) > 1:
        with bpy.context.temp_override(active_object=base, selected_editable_objects=objs, object=base):
            bpy.ops.object.join()
    if name:
        base.name = name
        base.data.name = name
    return base


def set_origin(obj, point):
    point = Vector(point)
    obj.data.transform(Matrix.Translation(-point + obj.location * 0))
    obj.location = point


# --------------------------------------------------------------------------
# Ambient occlusion -> "AO" point colour
# --------------------------------------------------------------------------
def _hemisphere(n, count, rng):
    t1 = n.orthogonal().normalized()
    t2 = n.cross(t1)
    dirs = []
    for k in range(count):
        # stratified cosine-weighted
        u = (k + rng.random()) / count
        v = rng.random()
        r = math.sqrt(u)
        th = 2 * math.pi * v
        x, y = r * math.cos(th), r * math.sin(th)
        z = math.sqrt(max(0.0, 1 - u))
        dirs.append((t1 * x + t2 * y + n * z).normalized())
    return dirs


def bake_ao(targets, occluders=None, rays=24, dist=0.12, strength=1.0, floor_z=None, seed=7):
    """Bake per-vertex occlusion into a FLOAT_COLOR point attribute "AO" (1 = open)."""
    occluders = occluders or targets
    dg = bpy.context.evaluated_depsgraph_get()
    verts, polys = [], []
    for o in occluders:
        me = o.evaluated_get(dg).to_mesh()
        mw = o.matrix_world
        base = len(verts)
        verts.extend(mw @ v.co for v in me.vertices)
        polys.extend([base + i for i in p.vertices] for p in me.polygons)
        o.evaluated_get(dg).to_mesh_clear()
    if floor_z is not None:
        base = len(verts)
        s = 20.0
        verts.extend([Vector((-s, -s, floor_z)), Vector((s, -s, floor_z)), Vector((s, s, floor_z)), Vector((-s, s, floor_z))])
        polys.append([base, base + 1, base + 2, base + 3])
    tree = BVHTree.FromPolygons(verts, polys, all_triangles=False, epsilon=0.0)
    rng = random.Random(seed)
    for o in targets:
        me = o.data
        mw = o.matrix_world
        nm = mw.to_3x3().inverted().transposed()
        attr = me.color_attributes.get("AO") or me.color_attributes.new("AO", "FLOAT_COLOR", "POINT")
        vals = []
        for v in me.vertices:
            p = mw @ v.co
            n = (nm @ v.normal).normalized()
            origin = p + n * 0.0012
            hit = 0.0
            for d in _hemisphere(n, rays, rng):
                loc, _, _, h = tree.ray_cast(origin, d, dist)
                if loc is not None:
                    hit += 1.0 - (h / dist) ** 2 * 0.6
            occ = min(1.0, hit / rays * strength)
            a = 1.0 - occ
            vals.append(a)
        # light smoothing over edges so the bake is soft
        nb = [[] for _ in me.vertices]
        for e in me.edges:
            a, b = e.vertices
            nb[a].append(b)
            nb[b].append(a)
        for _ in range(2):
            vals = [(vals[i] * 2 + sum(vals[j] for j in nb[i])) / (2 + len(nb[i])) for i in range(len(vals))]
        for i, a in enumerate(vals):
            attr.data[i].color = (a, a, a, 1.0)
        me.color_attributes.active_color = attr
        me.color_attributes.render_color_index = me.color_attributes.find("AO")


# --------------------------------------------------------------------------
# Export and previews
# --------------------------------------------------------------------------
def export_glb(path, objects=None, animations=False):
    path = os.path.abspath(path)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if objects is not None:
        for o in bpy.context.scene.objects:
            o.select_set(False)
        for o in objects:
            o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=objects is not None,
        export_apply=False,
        export_yup=True,
        export_animations=animations,
        export_skins=True,
        export_morph=True,
        export_morph_normal=True,
        export_all_influences=False,
        export_def_bones=False,
        export_leaf_bone=False,
        export_materials="EXPORT",
        export_image_format="NONE",
        export_vertex_color="NAME",
        export_vertex_color_name="AO",
        export_active_vertex_color_when_no_material=True,
        export_normals=True,
        export_tangents=False,
        export_extras=True,
        export_cameras=False,
        export_lights=False,
        export_rest_position_armature=True,
    )
    print("EXPORTED", path, os.path.getsize(path))


def preview_setup(res=(1000, 1000), world=(0.11, 0.11, 0.115), cavity=True):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    sh = scene.display.shading
    sh.light = "STUDIO"
    sh.color_type = "MATERIAL"
    sh.show_object_outline = True
    sh.object_outline_color = (0, 0, 0)
    sh.show_cavity = cavity
    sh.cavity_type = "BOTH"
    sh.show_shadows = True
    sh.shadow_intensity = 0.35
    scene.display.render_aa = "16"
    scene.render.resolution_x, scene.render.resolution_y = res
    scene.render.film_transparent = False
    w = bpy.data.worlds.new("Preview")
    w.color = world
    scene.world = w
    cd = bpy.data.cameras.new("PreviewCam")
    cd.type = "ORTHO"
    cam = bpy.data.objects.new("PreviewCam", cd)
    scene.collection.objects.link(cam)
    scene.camera = cam
    return cam


def render_turnaround(cam, folder, prefix, target, scale, yaws=(0, 35, 90, 180), elev=8, dist=6.0, res=None):
    os.makedirs(folder, exist_ok=True)
    scene = bpy.context.scene
    if res:
        scene.render.resolution_x, scene.render.resolution_y = res
    cam.data.ortho_scale = scale
    target = Vector(target)
    for yaw in yaws:
        a = math.radians(yaw)
        e = math.radians(elev)
        pos = target + Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))) * dist
        cam.location = pos
        cam.rotation_euler = (target - pos).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(folder, f"{prefix}_{yaw:03d}.png")
        bpy.ops.render.render(write_still=True)


# --------------------------------------------------------------------------
# Stage additions
# --------------------------------------------------------------------------
def lathe(profile, segments=96, angle=2 * math.pi, close=True):
    """Spin a profile [(r, z), ...] around Z. Points on the axis (r == 0) become poles."""
    bm = bmesh.new()
    rings = []
    for (r, z) in profile:
        if r < 1e-7:
            rings.append([bm.verts.new((0.0, 0.0, z))])
            continue
        ring = []
        n = segments if close else segments + 1
        for i in range(n):
            a = angle * i / segments
            ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), z)))
        rings.append(ring)
    for k in range(len(rings) - 1):
        a, b = rings[k], rings[k + 1]
        if len(a) == 1 and len(b) == 1:
            continue
        if len(a) == 1:
            m = len(b)
            for i in range(m if close else m - 1):
                bm.faces.new((a[0], b[i], b[(i + 1) % m]))
        elif len(b) == 1:
            m = len(a)
            for i in range(m if close else m - 1):
                bm.faces.new((a[i], a[(i + 1) % m], b[0]))
        else:
            m = len(a)
            for i in range(m if close else m - 1):
                bm.faces.new((a[i], a[(i + 1) % m], b[(i + 1) % m], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


def densify(profile, step):
    """Insert points along a polyline profile so no segment is longer than step."""
    out = [profile[0]]
    for (a, b) in zip(profile, profile[1:]):
        d = math.hypot(b[0] - a[0], b[1] - a[1])
        n = max(1, int(math.ceil(d / step)))
        for k in range(1, n + 1):
            t = k / n
            out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
    return out


def vnoise(p, seed=0):
    """Cheap smooth value noise in 3D, -1..1."""
    def h(i, j, k):
        n = (i * 73856093) ^ (j * 19349663) ^ (k * 83492791) ^ (seed * 2654435761)
        n = (n ^ (n >> 13)) * 1274126177
        return ((n & 0xFFFF) / 32767.5) - 1.0
    x, y, z = p
    i, j, k = math.floor(x), math.floor(y), math.floor(z)
    fx, fy, fz = x - i, y - j, z - k
    sx, sy, sz = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy), fz * fz * (3 - 2 * fz)
    def lerp(a, b, t):
        return a + (b - a) * t
    c = [[[h(i + a, j + b, k + c) for c in (0, 1)] for b in (0, 1)] for a in (0, 1)]
    x0 = lerp(lerp(c[0][0][0], c[1][0][0], sx), lerp(c[0][1][0], c[1][1][0], sx), sy)
    x1 = lerp(lerp(c[0][0][1], c[1][0][1], sx), lerp(c[0][1][1], c[1][1][1], sx), sy)
    return lerp(x0, x1, sz)


def displace(bm, amount, scale, seed=0, along_normal=True, mask=None):
    """Push vertices along their normals by smooth noise (hand-made irregularity)."""
    bm.normal_update()
    for v in bm.verts:
        if mask and not mask(v):
            continue
        d = vnoise((v.co.x / scale, v.co.y / scale, v.co.z / scale), seed) * amount
        if along_normal:
            v.co += v.normal * d
        else:
            v.co.z += d
    return bm


def export_objects(path, objs):
    """Export only these objects, each as its own node (no parenting implied)."""
    for o in bpy.context.scene.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    export_glb(path, objs)


def render_object_sheet(objs, folder, prefix, res=(900, 900), elev=14, yaws=(0, 40), world=(0.11, 0.11, 0.115)):
    """Workbench previews of each object alone, framed to its bounds."""
    cam = preview_setup(res, world)
    allobj = list(bpy.context.scene.objects)
    for o in objs:
        for x in allobj:
            x.hide_render = x is not o and x.type == "MESH"
        o.hide_render = False
        corners = [o.matrix_world @ Vector(c) for c in o.bound_box]
        lo = Vector((min(c.x for c in corners), min(c.y for c in corners), min(c.z for c in corners)))
        hi = Vector((max(c.x for c in corners), max(c.y for c in corners), max(c.z for c in corners)))
        size = max((hi - lo).x, (hi - lo).y, (hi - lo).z)
        render_turnaround(cam, folder, f"{prefix}_{o.name}", (lo + hi) / 2, size * 1.25, yaws=yaws, elev=elev, dist=max(4.0, size * 6))
    for x in allobj:
        x.hide_render = False


def paint_tone(obj, fn):
    """Write a surface tone (albedo multiplier, 1 = the part's base tone) into the AO colour's green channel.

    Run after bake_ao. fn(co, normal) -> tone, in the object's local space.
    The runtime reads red as occlusion and green as tone (src/lib/stage/stipple/dotted.ts).
    """
    me = obj.data
    attr = me.color_attributes.get("AO") or me.color_attributes.new("AO", "FLOAT_COLOR", "POINT")
    for i, v in enumerate(me.vertices):
        a = attr.data[i].color[0]
        attr.data[i].color = (a, max(0.0, min(1.0, fn(v.co, v.normal))), a, 1.0)
