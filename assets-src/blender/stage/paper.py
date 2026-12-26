"""
Folded paper for the stage's sculptures.

A piece of paper is a list of flat faces that share their corners; where two of
them meet at an angle there is a crease. `fold` gives it a thickness, a fine
strip along every crease (paper is never folded to a mathematical line), and a
rim of its own tone, so that its edges can be told from its faces. Faces are cut
finely enough for the shade in the folds to be baked into their corners.

`pleats` makes a sleeve of knife pleats through a row of rings: a wide face and
a narrow one that goes back under it, all the way round.
"""

import math

import bmesh
import bpy
from mathutils import Vector

FRONT, BACK, RIM, RIDGE = range(4)


def _material(i):
    name = f"_paper{i}"
    return bpy.data.materials.get(name) or bpy.data.materials.new(name)


def _made(faces, t, crease, least, outward):
    """-> polygons [(points, which)] of the folded sheet with its thickness and creases"""
    bm = bmesh.new()
    corner = {}

    def vert(q):
        key = tuple(round(c, 4) for c in q)
        if key not in corner:
            corner[key] = bm.verts.new(q)
        return corner[key]

    for f in faces:
        vs = []
        for q in f:
            v = vert(q)
            if v not in vs:
                vs.append(v)
        if len(vs) > 2:
            bm.faces.new(vs)
    if outward:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.normal_update()
    weight = bm.edges.layers.float.new("bevel_weight_edge")
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(least):
            e[weight] = 1.0
    me = bpy.data.meshes.new("_paper")
    bm.to_mesh(me)
    bm.free()
    for i in range(4):
        me.materials.append(_material(i))
    o = bpy.data.objects.new("_paper", me)
    bpy.context.scene.collection.objects.link(o)
    if t:
        m = o.modifiers.new("t", "SOLIDIFY")
        m.thickness, m.offset = t, -1
        m.use_even_offset = m.use_quality_normals = m.use_rim = True
        m.material_offset, m.material_offset_rim = BACK, RIM
    if crease:
        m = o.modifiers.new("c", "BEVEL")
        m.width, m.segments, m.limit_method, m.material = crease, 1, "WEIGHT", RIDGE
        m.use_clamp_overlap = True
    dg = bpy.context.evaluated_depsgraph_get()
    done = o.evaluated_get(dg).to_mesh()
    out = [([done.vertices[i].co.copy() for i in p.vertices], p.material_index) for p in done.polygons]
    o.evaluated_get(dg).to_mesh_clear()
    bpy.data.objects.remove(o)
    bpy.data.meshes.remove(me)
    return out


def _finer(bm, most):
    for _ in range(6):
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
        long = [e for e in bm.edges if e.calc_length() > most]
        if not long:
            break
        bmesh.ops.subdivide_edges(bm, edges=long, cuts=1)


def fold(p, faces, t=0.005, crease=0.0016, least=3, outward=False, tones=(0.96, 0.88, 0.62, 1.0), grain=0.05, origin=(0, 0, 0), print_=None):
    """
    `faces` in the sculpture's frame; anticlockwise as seen from the side that is its front, or `outward` for something hollow.
    `origin`: where the part's pivot is. `print_`: (corner, across, up, where): the front is printed; the print begins at that corner
    and goes across and down from there (m), on the faces for which where(normal) says so (None: on all of them).
    """
    groups = {}
    for pts, which in _made([[Vector(q) for q in f] for f in faces], t, crease, least, outward):
        groups.setdefault(which, []).append(pts)
    for which, polys in groups.items():
        bm = bmesh.new()
        for pts in polys:
            bm.faces.new([bm.verts.new(q) for q in pts])
        if which in (FRONT, BACK):
            _finer(bm, grain)
        else:
            _finer(bm, grain * 2)
        if print_:
            uv = bm.loops.layers.uv.new("UVMap")
            o, du, dv = (Vector(q) for q in print_[:3])
            where = print_[3]
            bm.normal_update()
            du, dv = du.normalized(), dv.normalized()
            for f in bm.faces:
                here = which == FRONT and (not where or where(f.normal))
                for loop in f.loops:
                    q = loop.vert.co - o
                    # (the exporter turns v over; far away is no print)
                    loop[uv].uv = (q.dot(du), 1 + q.dot(dv)) if here else (-9.0, 1.0)
        p.add(bm, -Vector(origin), None, tones[which])
    return p


def pleats(rings, n, start=0.0, lap=0.30, span=2 * math.pi):
    """
    `rings`: (centre, across, front, half its width, half its depth, how deep the pleats are), from the top down.
    -> faces for `fold`. `lap`: how far a pleat goes back under itself (0: a zigzag).
    """
    whole = span > 6.28
    m = 2 * n if whole else 2 * n + 1
    rows = []
    for c, e1, e2, r1, r2, amp in rings:
        row = []
        for i in range(m):
            a = start + span * (i + (lap if i % 2 else 0)) / (2 * n)
            k = 1 + (amp if i % 2 == 0 else -amp)
            row.append(Vector(c) + Vector(e1) * (math.cos(a) * r1 * k) + Vector(e2) * (math.sin(a) * r2 * k))
        rows.append(row)
    faces = []
    for a, b in zip(rows, rows[1:]):
        for i in range(m if whole else m - 1):
            j = (i + 1) % m
            faces.append([a[i], a[j], b[j], b[i]])
    return faces


def hull(points):
    """The faces of the smallest solid without a hollow that holds all the points."""
    bm = bmesh.new()
    vs = [bm.verts.new(q) for q in points]
    r = bmesh.ops.convex_hull(bm, input=vs)
    inside = {v for v in r["geom_interior"] + r["geom_unused"] if isinstance(v, bmesh.types.BMVert)}
    bmesh.ops.delete(bm, geom=list(inside), context="VERTS")
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(1.5), verts=bm.verts[:], edges=bm.edges[:])
    out = [[v.co.copy() for v in f.verts] for f in bm.faces]
    bm.free()
    return out


def kite(root, tip, side, wide, at=0.38, lift=0.0, up=None, narrow=0.62):
    """
    A pointed flap with a crease down its middle: from `root` to `tip`, as wide as `wide` a little way down.
    `lift` raises its middle; `up` is where its front looks.
    """
    a, b, s = Vector(root), Vector(tip), Vector(side).normalized()
    n = (Vector(up) if up else s.cross(b - a)).normalized()
    m = a.lerp(b, at) + n * lift
    top = a + n * lift * 0.6
    l0, r0 = a - s * wide * narrow / 2, a + s * wide * narrow / 2
    l1, r1 = a.lerp(b, at) - s * wide / 2, a.lerp(b, at) + s * wide / 2
    faces = [[l0, l1, m, top], [top, m, r1, r0], [l1, b, m], [m, b, r1]]
    # seen from where n points they go round anticlockwise
    f = faces[0]
    if (f[1] - f[0]).cross(f[2] - f[1]).dot(n) < 0:
        faces = [list(reversed(f)) for f in faces]
    return faces
