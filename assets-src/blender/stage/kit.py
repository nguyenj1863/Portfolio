"""
A small modelling kit for the stage's sculptures (Blender 5.2, headless).

A sculpture is a set of named parts. A part is one mesh made of a few
primitives, with a pivot (the point it turns about) and, if it moves with
another part, a parent. Everything is given in the runtime's own frame, so a
number here is the same number in src/lib/stage/scenes/*.ts:

    x right, y up, z toward the viewer; metres; y = 0 is the platform's top;
    sizes are (width, height, depth).

    k = Kit("karbon")
    with k.part("drum", look="rubber", pivot=(0, 0.5, 0)) as p:
        p.cyl(0.1, 0.8, axis="x")          # placed relative to the pivot
    k.export()

`look` names one of the runtime's materials (LOOKS in scenes/kit.ts) and is
carried in the glTF as an extra. A primitive's `tone` (0..1) makes it darker
than the rest of its part, or a function of a vertex's place gives each its own;
on a solid part it can also be the name of a paint ("rubber", "steel", "green"
...; or both: ("steel", 0.8)), so that one mesh can be a head with its eyes and
its headphones. Ambient occlusion is baked at the end with every
part in place, so where things touch is darker.
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", ".."))
FONT = os.path.join(ROOT, "assets-src", "fonts", "ArchivoBlack-Regular.ttf")
NARROW = os.path.join(ROOT, "assets-src", "fonts", "BarlowCondensed-Black.ttf")
# y up to Blender's z up
TO_BLENDER = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
# what a primitive can be painted with (the runtime's PAINTS, in scenes/kit.ts, in the same order)
PAINTS = ("", "rubber", "graphite", "steel", "white", "green", "leaf")
AXES = {"x": Vector((1, 0, 0)), "y": Vector((0, 1, 0)), "z": Vector((0, 0, 1))}


def turn(rot):
    """Degrees about x, then y, then z."""
    return Euler([math.radians(a) for a in rot], "XYZ").to_matrix().to_4x4() if rot else Matrix.Identity(4)


def along(axis):
    """From +Z (what the primitives are built along) to an axis or a direction."""
    d = AXES[axis] if isinstance(axis, str) else Vector(axis).normalized()
    if d == AXES["z"]:
        return Matrix.Identity(4)
    if d == AXES["y"]:
        return Matrix.Rotation(-math.pi / 2, 4, "X")
    if d == AXES["x"]:
        return Matrix.Rotation(math.pi / 2, 4, "Y")
    return d.to_track_quat("Z", "Y").to_matrix().to_4x4()


def painted(tone):
    """0.4, "steel" or ("steel", 0.4) -> which paint, how dark."""
    name, k = (tone, 1.0) if isinstance(tone, str) else tone if isinstance(tone, tuple) else ("", tone)
    return PAINTS.index(name), max(0.0, min(1.0, k))


def no_uv(bm):
    """Curves come with texture coordinates nobody asked for."""
    for name in bm.loops.layers.uv.keys():
        bm.loops.layers.uv.remove(bm.loops.layers.uv[name])


def fillet(points, r=0.02, n=5):
    """Round the corners of an outline; r is one radius, or one for each corner (0: sharp)."""
    out = []
    m = len(points)
    for i, q in enumerate(points):
        q = Vector((q[0], q[1]))
        rad = r[i] if isinstance(r, (list, tuple)) else r
        a = Vector((points[i - 1][0], points[i - 1][1])) - q
        b = Vector((points[(i + 1) % m][0], points[(i + 1) % m][1])) - q
        half = a.angle(b) / 2
        cut = min(rad / math.tan(half), a.length * 0.49, b.length * 0.49) if rad else 0
        if cut < 1e-5:
            out.append((q.x, q.y))
            continue
        p0, p1 = q + a.normalized() * cut, q + b.normalized() * cut
        for k in range(n + 1):
            t = k / n
            # a quadratic through the corner is near enough an arc
            w = p0 * (1 - t) ** 2 + q * 2 * t * (1 - t) + p1 * t * t
            out.append((w.x, w.y))
    return out


def rrect(w, h, r, n=5, at=(0, 0)):
    """The outline of a rectangle with round corners."""
    x, y = at
    return fillet([(x - w / 2, y - h / 2), (x + w / 2, y - h / 2), (x + w / 2, y + h / 2), (x - w / 2, y + h / 2)], r, n)


class Part:
    def __init__(self, kit, name, look, pivot, parent, smooth, flat, extras):
        self.kit, self.name, self.look, self.flat = kit, name, look, flat
        self.pivot, self.parent, self.smooth = Vector(pivot), parent, smooth
        self.extras = extras
        self.pieces = []  # (bmesh in the part's frame, tone, uv?)

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        if exc[0] is None:
            self.kit.finish(self)

    # -- primitives ---------------------------------------------------------
    def add(self, bm, at=(0, 0, 0), rot=None, tone=1.0, base=None):
        m = Matrix.Translation(Vector(at)) @ turn(rot) @ (base or Matrix.Identity(4))
        lib.xform(bm, m)
        if m.to_3x3().determinant() < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
        self.pieces.append((bm, tone))
        return self

    def drop(self, hidden):
        """Take faces nobody can see off the last piece: hidden(centre, normal) -> bool."""
        bm = self.pieces[-1][0]
        bm.normal_update()
        gone = [f for f in bm.faces if hidden(f.calc_center_median(), f.normal)]
        bmesh.ops.delete(bm, geom=gone, context="FACES")
        return self

    def box(self, size, at=(0, 0, 0), r=0.012, seg=3, rot=None, tone=1.0):
        return self.add(lib.round_box(*size, r, seg), at, rot, tone)

    def cyl(self, r, h, at=(0, 0, 0), axis="y", bevel=0.006, seg=40, r2=None, rot=None, tone=1.0, bseg=2):
        if r2 is None:
            bm = lib.round_cylinder(r, h, bevel, seg, bseg) if bevel else lib.cylinder(r, r, h, seg)
        else:
            bm = lib.cylinder(r, r2, h, seg)
        return self.add(bm, at, rot, tone, along(axis))

    def tube(self, points, r, seg=10, samples=None, tone=1.0, at=(0, 0, 0), smooth=True, taper=None):
        """A round rod or cable through points."""
        pts = [Vector(p) for p in points]
        n = samples or max(8, 10 * (len(pts) - 1))
        if smooth and len(pts) > 2:
            pts = lib.catmull(pts, n)
        scales = [(taper(i / (len(pts) - 1)),) * 2 for i in range(len(pts))] if taper else None
        bm, _ = lib.sweep(pts, lib.ellipse_profile(r, r, seg), up_fn=lambda i, p: (0.13, 0.31, 0.94), scales=scales)
        return self.add(bm, at, None, tone)

    def strip(self, points, width, thick, tone=1.0, at=(0, 0, 0), side=(1, 0, 0), samples=None, r=0.0):
        """A flat band swept along points; `side` is the direction of its width."""
        pts = [Vector(p) for p in points]
        if samples:
            pts = lib.catmull(pts, samples)
        s = Vector(side)
        prof = lib.rrect_profile(width, thick, r or thick * 0.3, 2)
        tan = [(pts[min(len(pts) - 1, i + 1)] - pts[max(0, i - 1)]).normalized() for i in range(len(pts))]
        bm, _ = lib.sweep(pts, prof, up_fn=lambda i, p: s.cross(tan[i]))
        return self.add(bm, at, None, tone)

    def ring(self, R, r, at=(0, 0, 0), axis="y", seg=56, rseg=12, squash=1.0, rot=None, tone=1.0):
        return self.add(lib.torus(R, r, seg, rseg, squash), at, rot, tone, along(axis))

    def lathe(self, profile, at=(0, 0, 0), axis="y", seg=72, step=None, rot=None, tone=1.0):
        """Spin [(radius, height along the axis), ...]."""
        prof = lib.densify(profile, step) if step else profile
        return self.add(lib.lathe(prof, seg), at, rot, tone, along(axis))

    def ball(self, r, at=(0, 0, 0), seg=28, squash=(1, 1, 1), tone=1.0):
        bm = lib.uv_sphere(r, seg, seg // 2)
        bmesh.ops.scale(bm, vec=Vector(squash), verts=bm.verts)
        return self.add(bm, at, None, tone)

    def plate(self, outline, h, at=(0, 0, 0), axis="z", bevel=0.004, holes=(), rot=None, tone=1.0, bseg=2):
        """A flat shape [(x, y), ...] of thickness h, extruded along the axis, centred on it."""
        cu = bpy.data.curves.new("_plate", "CURVE")
        cu.dimensions = "2D"
        cu.fill_mode = "BOTH"
        cu.extrude = max(1e-5, h / 2 - bevel)
        cu.bevel_depth = bevel
        cu.bevel_resolution = bseg
        cu.offset = -bevel
        for loop in [outline, *holes]:
            sp = cu.splines.new("POLY")
            sp.points.add(len(loop) - 1)
            for i, (x, y) in enumerate(loop):
                sp.points[i].co = (x, y, 0, 1)
            sp.use_cyclic_u = True
        o = bpy.data.objects.new("_plate", cu)
        bpy.context.scene.collection.objects.link(o)
        dg = bpy.context.evaluated_depsgraph_get()
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
        bm = bmesh.new()
        bm.from_mesh(me)
        bpy.data.objects.remove(o)
        bpy.data.curves.remove(cu)
        bpy.data.meshes.remove(me)
        no_uv(bm)
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        return self.add(bm, at, rot, tone, along(axis))

    def loft(self, loops, at=(0, 0, 0), rot=None, tone=1.0, caps=(True, True)):
        """A skin through closed loops [(x, y, z), ...] of as many points each, the first and the last one closed."""
        bm = bmesh.new()
        rows = [[bm.verts.new(q) for q in loop] for loop in loops]
        n = len(rows[0])
        for a, b in zip(rows, rows[1:]):
            for i in range(n):
                bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
        if caps[0]:
            bm.faces.new(list(reversed(rows[0])))
        if caps[1]:
            bm.faces.new(rows[-1])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        return self.add(bm, at, rot, tone)

    def tub(self, w, h, d, r=0.03, wall=0.014, taper=0.88, lip=0.012, at=(0, 0, 0), rot=None, tone=1.0, n=5):
        """An open box with round corners, narrower at the bottom; it stands on y = 0."""

        def loop(k, y, off=0.0):
            return [(x, y, z) for x, z in rrect(w * k + 2 * off, d * k + 2 * off, max(0.004, r + off), n)]

        f = 0.02
        inner = taper + (1 - taper) * f / h
        return self.loft([loop(taper, 0.0, -0.004), loop(taper, 0.004), loop(1, h - lip), loop(1, h - lip, 0.008), loop(1, h - 0.003, 0.008), loop(1, h, 0.005),
                          loop(1, h, -wall), loop(1, h - 0.004, -wall - 0.002), loop(inner, f, -wall)], at, rot, tone)

    def gear(self, r, teeth, h, at=(0, 0, 0), axis="z", hole=0.2, spokes=5, depth=None, rot=None, tone=1.0):
        """A spur gear with a rim, spokes and a hub."""
        d = depth or min(0.28 * r, 2.4 * r / teeth * 1.6)
        pts = []
        for i in range(teeth):
            for (u, k) in ((-0.36, 0), (-0.17, 1), (0.17, 1), (0.36, 0)):
                a = 2 * math.pi * (i + u) / teeth
                q = r - d * (1 - k)
                pts.append((q * math.cos(a), q * math.sin(a)))
        holes = []
        ri, ro = r * 0.36, r - d - r * 0.13
        if spokes and ro > ri + 0.004:
            for s in range(spokes):
                a0 = 2 * math.pi * (s + 0.14) / spokes
                a1 = 2 * math.pi * (s + 0.86) / spokes
                n = 8
                arc = [(ro * math.cos(a0 + (a1 - a0) * i / n), ro * math.sin(a0 + (a1 - a0) * i / n)) for i in range(n + 1)]
                g0, g1 = a0 + 0.12, a1 - 0.12
                arc += [(ri * math.cos(g1 + (g0 - g1) * i / 4), ri * math.sin(g1 + (g0 - g1) * i / 4)) for i in range(5)]
                holes.append(list(reversed(arc)))
        self.plate(pts, h, at, axis, bevel=min(0.004, h * 0.2), holes=holes, rot=rot, tone=tone, bseg=1)
        self.cyl(r * hole, h * 1.7, at, axis, bevel=min(0.004, h * 0.2), seg=24, rot=rot, tone=tone)
        return self

    def sheet(self, w, h, at=(0, 0, 0), rot=None, nx=1, ny=1, bend=None, thick=0.0, tone=1.0):
        """A rectangle facing +z; a picture on it stands upright in the runtime. bend(u, v, x, y) -> (x, y, z)."""
        bm = bmesh.new()
        uv = bm.loops.layers.uv.new("UVMap")

        def side(z, flip):
            grid = []
            for j in range(ny + 1):
                row = []
                for i in range(nx + 1):
                    u, v = i / nx, j / ny
                    x, y = (u - 0.5) * w, (v - 0.5) * h
                    p = bend(u, v, x, y) if bend else (x, y, 0.0)
                    # the exporter turns v over, so it goes in upside down
                    row.append((bm.verts.new((p[0], p[1], p[2] + z)), (u, 1 - v)))
                grid.append(row)
            for j in range(ny):
                for i in range(nx):
                    q = [grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]]
                    if flip:
                        q.reverse()
                    f = bm.faces.new([a[0] for a in q])
                    for loop, (_, t) in zip(f.loops, q):
                        loop[uv].uv = (1 - t[0], t[1]) if flip else t
            return grid

        a = side(thick / 2, False)
        if thick:
            b = side(-thick / 2, True)
            rim = [(j, 0) for j in range(ny, -1, -1)] + [(0, i) for i in range(1, nx + 1)]
            rim += [(j, nx) for j in range(1, ny + 1)] + [(ny, i) for i in range(nx - 1, 0, -1)]
            for (p, q) in zip(rim, rim[1:] + rim[:1]):
                f = bm.faces.new((a[p[0]][p[1]][0], b[p[0]][p[1]][0], b[q[0]][q[1]][0], a[q[0]][q[1]][0]))
                for loop in f.loops:
                    loop[uv].uv = (0.0, 0.0)
        return self.add(bm, at, rot, tone)

    def text(self, body, size, h, at=(0, 0, 0), rot=None, bevel=0.002, tone=1.0, align="CENTER", spacing=1.0, res=5, narrow=False):
        """Raised lettering, facing +z; `res` is how finely its curves are cut (2 or 3 will do when it is small); `narrow`: in the cut of the titles."""
        cu = bpy.data.curves.new("_text", "FONT")
        cu.body = body
        cu.font = bpy.data.fonts.load(NARROW if narrow else FONT, check_existing=True)
        cu.size = size
        cu.extrude = max(1e-5, h / 2 - bevel)
        cu.bevel_depth = bevel
        cu.bevel_resolution = 1
        cu.offset = -bevel * 0.5
        cu.resolution_u = res
        cu.align_x = align
        cu.align_y = "CENTER"
        cu.space_character = spacing
        o = bpy.data.objects.new("_text", cu)
        bpy.context.scene.collection.objects.link(o)
        dg = bpy.context.evaluated_depsgraph_get()
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
        bm = bmesh.new()
        bm.from_mesh(me)
        bpy.data.objects.remove(o)
        bpy.data.curves.remove(cu)
        bpy.data.meshes.remove(me)
        no_uv(bm)
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
        bmesh.ops.dissolve_limit(bm, angle_limit=0.02, verts=bm.verts[:], edges=bm.edges[:])
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
        return self.add(bm, at, rot, tone)

    def bolt(self, r, at, axis="z", tone=0.75):
        """A plain round head, for the many small ones."""
        return self.cyl(r, r * 0.8, at, axis, bevel=0, seg=9, tone=tone)

    def screw(self, r, at, axis="z", tone=0.75):
        """A slotted screw head."""
        self.cyl(r, r * 0.7, at, axis, bevel=r * 0.22, seg=18, tone=tone)
        m = along(axis)
        off = m @ Vector((0, 0, r * 0.36))
        slot = lib.round_box(r * 1.5, r * 0.26, r * 0.1, 0)
        return self.add(slot, Vector(at) + off, None, 0.12, m @ Matrix.Rotation(0.6, 4, "Z"))


class Kit:
    def __init__(self, name):
        self.name = name
        self.objs = {}
        self.world = {}
        self.order = []
        self.tones = {}
        lib.reset_scene()

    def part(self, name, look="body", pivot=(0, 0, 0), parent=None, smooth=38, flat=False, **extras):
        """`pivot` is in the sculpture's frame, or in the parent's when there is one. `flat`: large faces are flat up to their bevels."""
        return Part(self, name, look, pivot, parent, smooth, flat, extras)

    def pivot(self, name, at=(0, 0, 0), parent=None, rot=None, **extras):
        """A node without a mesh, for other parts to hang from."""
        o = bpy.data.objects.new(name, None)
        bpy.context.scene.collection.objects.link(o)
        self._place(o, name, at, parent, rot, extras)
        return o

    def move(self, name, at=(0, 0, 0), rot=None):
        """Put a node of the sculpture's own frame, and all that hangs from it, somewhere else (when where that is comes out of what was made since)."""
        was = self.world[name].inverted()
        new = Matrix.Translation(Vector(at)) @ turn(rot)
        kids = {name}
        for n in self.order:
            if self.objs[n].parent and self.objs[n].parent.name in kids:
                kids.add(n)
        for n in kids:
            self.world[n] = new @ was @ self.world[n]
        self.objs[name].matrix_basis = TO_BLENDER @ new @ TO_BLENDER.inverted()

    def _place(self, o, name, at, parent, rot, extras):
        local = Matrix.Translation(Vector(at)) @ turn(rot)
        if parent:
            o.parent = self.objs[parent]
            o.matrix_parent_inverse = Matrix.Identity(4)
            self.world[name] = self.world[parent] @ local
        else:
            self.world[name] = local
        # the frame conversion happens inside each node, so every local transform is y up
        o.matrix_basis = TO_BLENDER @ local @ TO_BLENDER.inverted()
        for key, v in extras.items():
            o[key] = v
        self.objs[name] = o
        self.order.append(name)

    def finish(self, p):
        assert p.name not in self.objs, p.name
        bm = bmesh.new()
        tone_layer = bm.verts.layers.float.new("tone")
        paint_layer = bm.verts.layers.int.new("paint")
        tmp = bpy.data.meshes.new("_tmp")
        uv = any(b.loops.layers.uv for b, _ in p.pieces)
        if uv:
            bm.loops.layers.uv.new("UVMap")
        for piece, tone in p.pieces:
            if uv and not piece.loops.layers.uv:
                piece.loops.layers.uv.new("UVMap")
            piece.to_mesh(tmp)
            piece.free()
            n = len(bm.verts)
            bm.from_mesh(tmp)
            bm.verts.ensure_lookup_table()
            for v in bm.verts[n:]:
                v[paint_layer], v[tone_layer] = painted(tone(v.co) if callable(tone) else tone)
        bpy.data.meshes.remove(tmp)
        lib.xform(bm, TO_BLENDER)
        bm.verts.ensure_lookup_table()
        tones = [(v[paint_layer], v[tone_layer]) for v in bm.verts]
        obj = lib.to_object(p.name, bm, None)
        self.tones[p.name] = tones
        lib.smooth_by_angle(obj, p.smooth)
        if p.flat:
            lib.weigh_normals(obj)
        self._place(obj, p.name, p.pivot, p.parent, None, {"look": p.look, **p.extras})

    # -- output --------------------------------------------------------------
    def bake(self, rays=20, dist=0.16, skip=(), floor=True, strength=1.0, apart=()):
        """`apart`: groups of names that only share a place in the file; each shades itself and nothing else.
        `floor`: whether there is ground at y = 0, or how high it is."""
        bpy.context.view_layer.update()
        solid = [self.objs[n] for n in self.order if self.objs[n].type == "MESH"]
        occ = [o for o in solid if o["look"] not in ("glass", "ice", "stand") and o.name not in skip]
        groups = [[o for o in occ if o.name in names] for names in apart]
        for g in [[o for o in occ if not any(o in g for g in groups)], *groups]:
            if g:
                lib.bake_ao(g, g, rays=rays, dist=dist, floor_z=None if floor is None or floor is False else float(floor) if floor is not True else 0.0, strength=strength)
        for o in solid:
            attr = o.data.color_attributes.get("AO")
            if not attr:
                attr = o.data.color_attributes.new("AO", "FLOAT_COLOR", "POINT")
                for i in range(len(o.data.vertices)):
                    attr.data[i].color = (1, 1, 1, 1)
                o.data.color_attributes.active_color = attr
            for i, (paint, t) in enumerate(self.tones[o.name]):
                a = attr.data[i].color[0]
                attr.data[i].color = (a, t, a, 1.0 - paint / 8)

    def export(self, out=None, **bake):
        self.bake(**bake)
        self.save(out)

    def save(self, out=None):
        sizes = {n: len(self.objs[n].data.vertices) for n in self.order if self.objs[n].type == "MESH"}
        verts = sum(sizes.values())
        if "--sizes" in sys.argv:
            for n in sorted(sizes, key=sizes.get, reverse=True)[:24]:
                print("KIT  ", n, sizes[n])
        path = out or os.path.join(ROOT, "public", "models", "stage", f"{self.name}.glb")
        lib.export_glb(path, [self.objs[n] for n in self.order])
        print("KIT", self.name, len(self.order), "parts", verts, "verts")
