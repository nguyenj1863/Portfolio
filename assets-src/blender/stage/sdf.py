"""
Shapes that grow into one another: soft bodies, clay, wool and castings.

A shape here is a function that says how far a point is from the surface
(negative inside), so two of them can be joined with a fillet of any width.
Everything works on arrays of points (N, 3) in the runtime's frame: x right,
y up, z toward the viewer, metres.

    f = lambda p: join(ball(p, (0, .7, 0), .3), pill(p, (0, .1, 0), (0, .5, 0), .2), .08)
    p.add(mesh(f, (-.4, -.1, -.4), (.4, 1.1, .4), 0.012))

`mesh` samples it on a grid and lets OpenVDB (it comes with Blender) lay the
skin, then moves every corner exactly onto the surface.
"""

import math

import bmesh
import numpy as np


# ---------------------------------------------------------------------------
# shapes
# ---------------------------------------------------------------------------
def V(*c):
    return np.array(c, dtype=np.float64)


def turned(p, rot):
    """Points as something turned by degrees about x, then y, then z sees them."""
    for axis, deg in ((2, rot[2]), (1, rot[1]), (0, rot[0])):
        if not deg:
            continue
        a = math.radians(deg)
        c, s = math.cos(a), math.sin(a)
        i, j = ((1, 2), (2, 0), (0, 1))[axis]
        q = p.copy()
        q[:, i] = c * p[:, i] + s * p[:, j]
        q[:, j] = -s * p[:, i] + c * p[:, j]
        p = q
    return p


def ball(p, c, r):
    return np.linalg.norm(p - V(*c), axis=1) - r


def egg(p, c, r, rot=None):
    """An ellipsoid; near enough a true distance."""
    q = p - V(*c)
    if rot:
        q = turned(q, rot)
    r = V(*r)
    k0 = np.linalg.norm(q / r, axis=1)
    k1 = np.linalg.norm(q / (r * r), axis=1)
    return np.where(k1 > 1e-9, k0 * (k0 - 1) / np.maximum(k1, 1e-9), -r.min())


def pill(p, a, b, ra, rb=None):
    """A rod with round ends, thicker at one of them."""
    rb = ra if rb is None else rb
    a, b = V(*a), V(*b)
    ab = b - a
    t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1)
    return np.linalg.norm(p - (a + t[:, None] * ab), axis=1) - (ra + (rb - ra) * t)


def chain(p, points, radii, w=0.0):
    """Rods end to end along points."""
    d = None
    for i in range(len(points) - 1):
        e = pill(p, points[i], points[i + 1], radii[i], radii[i + 1])
        d = e if d is None else (join(d, e, w) if w else np.minimum(d, e))
    return d


def block(p, c, size, r=0.01, rot=None):
    """A box with round edges."""
    q = p - V(*c)
    if rot:
        q = turned(q, rot)
    q = np.abs(q) - (V(*size) / 2 - r)
    return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(axis=1), 0) - r


def drum(p, c, r, h, e=0.01, axis="y", rot=None):
    """A cylinder of height h along an axis, its edges rounded by e."""
    q = p - V(*c)
    if rot:
        q = turned(q, rot)
    k = "xyz".index(axis)
    other = [i for i in range(3) if i != k]
    dr = np.hypot(q[:, other[0]], q[:, other[1]]) - (r - e)
    dh = np.abs(q[:, k]) - (h / 2 - e)
    return np.hypot(np.maximum(dr, 0), np.maximum(dh, 0)) + np.minimum(np.maximum(dr, dh), 0) - e


def cone(p, c, r0, r1, h, e=0.01):
    """Standing on c: radius r0 below, r1 above."""
    q = p - V(*c)
    r = np.hypot(q[:, 0], q[:, 2])
    y = q[:, 1]
    k = np.array([r1 - r0, h])
    n = np.array([h, r0 - r1]) / math.hypot(h, r0 - r1)
    side = (r - r0) * n[0] + y * n[1] + e
    ends = np.abs(y - h / 2) - h / 2 + e
    del k
    return np.hypot(np.maximum(side, 0), np.maximum(ends, 0)) + np.minimum(np.maximum(side, ends), 0) - e


def ring(p, c, R, r, axis="y", rot=None):
    q = p - V(*c)
    if rot:
        q = turned(q, rot)
    k = "xyz".index(axis)
    other = [i for i in range(3) if i != k]
    return np.hypot(np.hypot(q[:, other[0]], q[:, other[1]]) - R, q[:, k]) - r


# ---------------------------------------------------------------------------
# putting them together
# ---------------------------------------------------------------------------
def join(a, b, w):
    """Both, with a fillet about as wide as w."""
    h = np.clip(0.5 + 0.5 * (b - a) / w, 0, 1)
    return b * (1 - h) + a * h - w * h * (1 - h)


def cut(a, b, w=0.004):
    """a without b."""
    return -join(-a, b, w)


def both(a, b, w=0.004):
    """Only where they overlap."""
    return -join(-a, -b, w)


# ---------------------------------------------------------------------------
# noise
# ---------------------------------------------------------------------------
def _hash(i, j, k, seed):
    h = (i * 374761393 + j * 668265263 + k * 2147483647 + seed * 1274126177) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFF) / 65535.0


def noise(p, seed=0):
    """Smooth, -1..1; one bump to a unit."""
    p = np.asarray(p, dtype=np.float64)
    c = np.floor(p).astype(np.int64)
    f = p - c
    f = f * f * f * (f * (f * 6 - 15) + 10)
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                out = out + w * _hash(c[:, 0] + dx, c[:, 1] + dy, c[:, 2] + dz, seed)
    return out * 2 - 1


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def handmade(p, big=0.004, small=0.0016, seed=3):
    """How far a felted or modelled surface is off its plain shape: a hand's width, and a needle's."""
    return big * noise(p * 6.0 + seed, seed) + small * noise(p * 19.0 + seed * 2.3, seed + 1)


# ---------------------------------------------------------------------------
# the skin
# ---------------------------------------------------------------------------
def gradient(f, p, e=6e-4):
    g = np.stack([f(p + np.eye(3)[i] * e) - f(p - np.eye(3)[i] * e) for i in range(3)], 1) / (2 * e)
    return g


def skin(f, lo, hi, voxel, adapt=0.0, settle=4):
    """-> (points, triangles, quads) of the surface where f is 0."""
    import openvdb as vdb

    lo, hi = V(*lo), V(*hi)
    n = np.ceil((hi - lo) / voxel).astype(int) + 1
    axes = [lo[i] + np.arange(n[i]) * voxel for i in range(3)]
    grid = np.empty(n, dtype=np.float32)
    yy, zz = np.meshgrid(axes[1], axes[2], indexing="ij")
    flat = np.stack([np.zeros(yy.size), yy.ravel(), zz.ravel()], 1)
    for i, x in enumerate(axes[0]):
        flat[:, 0] = x
        grid[i] = f(flat).reshape(yy.shape)
    # only the neighbourhood of the surface counts
    g = vdb.FloatGrid(voxel * 4)
    g.copyFromArray(np.clip(grid, -voxel * 4, voxel * 4))
    pts, tri, quad = g.convertToPolygons(isovalue=0.0, adaptivity=adapt)
    pts = np.asarray(pts, dtype=np.float64) * voxel + lo
    for _ in range(settle):
        d = f(pts)
        gr = gradient(f, pts)
        k = np.maximum(1e-6, (gr * gr).sum(1))
        pts -= gr * np.clip(d / k, -voxel * 0.5, voxel * 0.5)[:, None]
    return pts, np.asarray(tri), np.asarray(quad)


def mesh(f, lo, hi, voxel, adapt=0.0, settle=4, floor=None):
    """The surface as a bmesh, ready for Part.add. `floor`: nothing goes below this height."""
    pts, tri, quad = skin(f, lo, hi, voxel, adapt, settle)
    if floor is not None:
        pts[:, 1] = np.maximum(pts[:, 1], floor)
    bm = bmesh.new()
    vs = [bm.verts.new(q) for q in pts]
    for t in (*quad, *tri):
        try:
            bm.faces.new([vs[i] for i in t])
        except ValueError:
            pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=voxel * 0.02)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.normal_update()
    # outward: away from where it is deepest
    probe = [x for x in list(bm.faces)[:: max(1, len(bm.faces) // 400)]]
    c = np.array([x.calc_center_median()[:] for x in probe])
    nrm = np.array([x.normal[:] for x in probe])
    if np.sum(f(c + nrm * voxel) - f(c - nrm * voxel)) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    return bm
