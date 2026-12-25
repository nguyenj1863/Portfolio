"""
This website: what the homepage's sculpture looks like before it is drawn.

  blender --background --factory-startup --python assets-src/blender/stage/build_website.py

The finished half is the homepage's own model (build_dessert.py). This file has
the other half, the same shapes in few, even faces, and the gate that stands
between the two.

  cage_*   ramekin, caramel, seal, berry and leaves, coarsely
  gate     a frame the sculpture fits through; pivot on the platform
  strip    the line of light in it
"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
# the shapes themselves: everything the homepage's model is made with, up to where it is written out
source = open(os.path.join(HERE, "build_dessert.py"), encoding="utf-8").read()
exec(compile(source[: source.index("k.export(")], "build_dessert.py", "exec"))  # noqa: S102

k = Kit("website")  # noqa: F821

# ---------------------------------------------------------------------------
# the coarse shapes
# ---------------------------------------------------------------------------
UPRIGHT = Matrix.Rotation(-math.pi / 2, 4, "X")  # noqa: F821

with k.part("cage_ramekin", "own", smooth=1) as p:
    foot = R * 0.845  # noqa: F821
    prof = [(foot * 0.9, 0.0), (foot, 0.02), (foot + 0.003, 0.034)]
    prof += [(foot + 0.003 + (R * 0.952 - foot - 0.003) * t, 0.034 + (H * 0.765 - 0.034) * t) for t in (0.25, 0.5, 0.75, 1.0)]  # noqa: F821
    prof += [(R * 0.988, H * 0.8), (R, H * 0.95), (R * 0.985, H * 0.997), (R * 0.94, H * 0.994), (R * 0.914, H * 0.95), (R * 0.9, H * 0.84)]  # noqa: F821
    bm = lib.lathe(prof, 48)  # noqa: F821
    for v in bm.verts:
        r, z = math.hypot(v.co.x, v.co.y), v.co.z
        if 0.03 < z < H * 0.79 and r > foot * 0.98:  # noqa: F821
            # every other line runs down a valley between two flutes
            a = math.atan2(v.co.y, v.co.x)
            s = 1.0 - 0.021 * (1 - abs(math.cos(a * 24 + 0.0)) ** 0.7)
            v.co.x *= s
            v.co.y *= s
    p.add(bm, base=UPRIGHT)

with k.part("cage_caramel", "own", pivot=(0, SUGAR, 0), smooth=1) as p:  # noqa: F821
    rings, seg = 8, 48
    pts = [(INNER * i / rings * math.cos(2 * math.pi * j / seg), INNER * i / rings * math.sin(2 * math.pi * j / seg)) for i in range(1, rings + 1) for j in range(seg)]  # noqa: F821
    xy = np.array([(0.0, 0.0), *pts])  # noqa: F821
    hh = sugar_h(xy[:, 0], xy[:, 1])  # noqa: F821
    bm = bmesh.new()  # noqa: F821
    vs = [bm.verts.new((x, h + 0.001, z)) for (x, z), h in zip(xy, hh)]
    for j in range(0, seg, 2):
        # the middle in fewer faces: each takes two of the ring's
        bm.faces.new((vs[0], vs[1 + (j + 2) % seg], vs[1 + (j + 1) % seg], vs[1 + j]))
    for i in range(rings - 1):
        for j in range(seg):
            a, b = 1 + i * seg + j, 1 + i * seg + (j + 1) % seg
            bm.faces.new((vs[a], vs[b], vs[b + seg], vs[a + seg]))
    bm.normal_update()
    if sum(f.normal.y for f in bm.faces) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])  # noqa: F821
    p.add(bm)

# the seal, found the same way, along fewer rays
bm = bmesh.new()  # noqa: F821
bmesh.ops.create_cube(bm, size=2.0)  # noqa: F821
bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=15, use_grid_fill=True)  # noqa: F821
dirs = np.array([v.co[:] for v in bm.verts])  # noqa: F821
dirs = np.tan(dirs * math.pi / 4)  # noqa: F821
dirs /= np.linalg.norm(dirs, axis=1)[:, None]  # noqa: F821
t = np.full(len(dirs), 0.85)  # noqa: F821
for _ in range(90):
    t -= np.clip(body(C + dirs * t[:, None]), -0.02, 0.2) * 0.8  # noqa: F821
at = C + dirs * t[:, None]  # noqa: F821
at[:, 1] = np.maximum(at[:, 1], -0.012)  # noqa: F821
for v, q in zip(bm.verts, at):
    v.co = q
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])  # noqa: F821
bm.normal_update()
if sum((f.calc_center_median() - Vector(C)).dot(f.normal) for f in bm.faces) < 0:  # noqa: F821
    bmesh.ops.reverse_faces(bm, faces=bm.faces[:])  # noqa: F821
with k.part("cage_seal", "own", pivot=SEAL, smooth=1) as p:  # noqa: F821
    p.add(bm)

with k.part("cage_berry", "own", pivot=BERRY, smooth=1) as p:  # noqa: F821
    prof = [(0.0, 0.0)] + [(max(0.004, berry_r(i / 11)), BH * (i / 11) ** 1.02) for i in range(1, 12)] + [(0.0, BH * 0.965)]  # noqa: F821
    bm = lib.lathe(prof, 20)  # noqa: F821
    for v in bm.verts:
        a = math.atan2(v.co.y, v.co.x)
        s = 1 + 0.022 * math.cos(3 * a + 0.7) + 0.012 * math.sin(5 * a + v.co.z * 9)
        v.co.x *= s
        v.co.y *= s
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])  # noqa: F821
    p.add(bm, base=UPRIGHT)
with k.part("cage_leaves", "own", pivot=(0, BH * 0.955, 0), parent="cage_berry", smooth=1) as p:  # noqa: F821
    for i in range(8):
        a = 2 * math.pi * i / 8 + 0.17 * math.sin(i * 2.7)
        long = 0.132 + 0.024 * math.sin(i * 1.9 + 0.6)
        lift = 0.045 + 0.034 * math.sin(i * 2.3)
        bm = bmesh.new()  # noqa: F821
        nu, nv = 5, 2
        grid = []
        for u in range(nu + 1):
            t0 = u / nu
            w = 0.043 * math.sin(math.pi * (0.1 + 0.9 * t0) ** 0.86) * (1.0 if t0 < 1 else 0)
            y = -0.012 * math.sin(math.pi * min(1, t0 * 1.3)) + lift * t0 ** 2.6
            grid.append([bm.verts.new((long * t0, y + 0.016 * (v / nv * 2 - 1) ** 2 * (0.5 + t0), w * (v / nv * 2 - 1))) for v in range(nv + 1)])
        for u in range(nu):
            for v in range(nv):
                bm.faces.new((grid[u][v], grid[u][v + 1], grid[u + 1][v + 1], grid[u + 1][v]))
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-4)  # noqa: F821
        bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.0045)  # noqa: F821
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])  # noqa: F821
        lib.xform(bm, Matrix.Rotation(a, 4, "Y"))  # noqa: F821
        p.add(bm)
    p.tube([(0, 0.0, 0), (0.004, 0.035, 0.002), (0.016, 0.07, 0.006)], 0.0085, seg=6, samples=4)

# ---------------------------------------------------------------------------
# the gate: it stands across x, open enough for the sculpture (same there)
# ---------------------------------------------------------------------------
WIDE, TALL = 1.56, 1.2
from kit import fillet, rrect  # noqa: E402


def upright(points):
    """a plate along x is given as (-z, y)"""
    return [(-z, y) for z, y in points]


with k.part("gate", "grip", smooth=35) as p:
    outer = upright(rrect(WIDE + 0.09, TALL + 0.075, 0.13, 8, at=(0, TALL / 2 + 0.0325)))
    inner = upright(rrect(WIDE - 0.02, TALL - 0.03, 0.095, 8, at=(0, TALL / 2 + 0.012)))
    p.plate(outer, 0.062, at=(0, 0.004, 0), axis="x", bevel=0.009, holes=[list(reversed(inner))], bseg=3)
with k.part("strip", "own", smooth=35) as p:
    a = upright(rrect(WIDE - 0.019, TALL - 0.029, 0.095, 8, at=(0, TALL / 2 + 0.012)))
    b = upright(rrect(WIDE - 0.031, TALL - 0.041, 0.09, 8, at=(0, TALL / 2 + 0.012)))
    p.plate(a, 0.009, at=(0, 0.004, 0), axis="x", bevel=0.0, holes=[list(reversed(b))], bseg=1)
# what a pointer takes hold of
with k.part("handle", "stand") as p:
    for s in (-1, 1):
        p.box((0.2, TALL + 0.1, 0.16), (0, TALL / 2, s * (WIDE / 2 + 0.01)), r=0, seg=0)
    p.box((0.2, 0.16, WIDE), (0, TALL + 0.03, 0), r=0, seg=0)

k.export(rays=10, dist=0.1, skip=("strip",))
