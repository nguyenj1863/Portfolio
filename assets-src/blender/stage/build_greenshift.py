"""
GreenShift Toronto: the breathing city. A miniature, not-to-scale Toronto seen from the lake: the
land on the back of the plinth with its street grid, the CN Tower with the domed stadium at its
foot, the financial district's towers, City Hall's two curved towers on Queen Street, row houses to
the west, mid-rise to the north and east, the Don Valley ravine and High Park, and a strip of
island in the lake. The runtime (src/lib/stage/scenes/greenshift.ts) raises the buildings, runs the
traffic and grows the trees.

  blender --background --factory-startup --python assets-src/blender/stage/build_greenshift.py -- \
      --out public/models/stage/greenshift.glb --renders <dir>

Modelled with Z up, the viewer at -Y (glTF +Z). Parts (glTF: x right, y up, z toward the viewer),
all in the stage's own frame unless they say otherwise:
  ground       the land, its streets and parkway, the bare ground of the parks, the river and the
               island. extras: the street grid and the paths the runtime moves things along
  b_*          building clusters, origin on the ground under the cluster's middle (they rise from it)
  w_*          the window bands of a cluster's towers, with the cluster's origin
  cntower, dome, cityhall   the landmarks, origin at the middle of their base
  roofs, parks green roofs and the green of the parks (drawn in the accent)
  t_*          tree clusters (drawn in the accent), origin on the ground under their middle;
               t_first is the first sapling
  car, streetcar, bike, ferry   vehicles at the origin facing +x, wheels on y = 0
"""

import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402

# the city, in the stage's terms (x right, z toward the viewer, heights up)
R_LAND = 1.3
LAND_H = 0.012
SHORE = (0.445, 0.022, 2.3, 0.4)         # z = a + b sin(c x + d): the waterline
STREET_TOP = LAND_H + 0.0024
PARK_TOP = LAND_H + 0.0012
EW = [  # east-west streets: z, width
    (0.31, 0.034),   # Lake Shore
    (0.02, 0.022),   # Front
    (-0.2, 0.02),    # King
    (-0.44, 0.026),  # Queen, where the streetcar runs
    (-0.68, 0.02),   # Dundas
    (-0.92, 0.02),   # College
    (-1.12, 0.024),  # Bloor
]
NS = [  # north-south streets: x, width
    (-0.78, 0.022),  # Bathurst
    (-0.52, 0.018),
    (-0.27, 0.022),  # Spadina
    (0.0, 0.022),    # University
    (0.28, 0.02),    # Bay
    (0.56, 0.03),    # Yonge
    (0.8, 0.02),     # Jarvis
]
HIGH_PARK = (-1.27, -0.92, -0.72, -0.06)            # x0, x1, z0, z1
QUEENS_PARK = (0.011, 0.27, -1.108, -0.93)
BELLWOODS = (-0.769, -0.529, -0.67, -0.453)
DON = [(1.09, 0.44), (1.05, 0.2), (1.02, -0.05), (1.05, -0.35), (1.0, -0.62), (1.03, -0.88), (1.07, -1.08)]
DON_W = 0.075                                       # half the ravine's width
DVP_DX = -0.088                                     # the parkway runs along the ravine's west side
CN = (-0.12, 0.17)
DOME = (-0.42, 0.165)
DOME_R = 0.118
CITY_HALL = (0.14, -0.565)
ISLAND = [(-0.5, 0.6), (-0.22, 0.645), (0.1, 0.635), (0.36, 0.605), (0.54, 0.57)]
ISLAND_W = 0.042                                    # half width
TRACK_Z = 0.343                                     # the streetcar's transitway along the water
TRACK_W = 0.028
TRAIL_Z = 0.374                                     # the waterfront trail (drawn by the runtime)
FIRST_TREE = (0.17, 0.4)

LAND, STREET, PARKBARE, RIVER, BUILDING, DARK, BAND, ROOF = 0.95, 0.42, 0.8, 0.62, 0.93, 0.26, 0.4, 0.86
TREE, TRUNK = 0.3, 0.3
GREEN = 0.45                                        # roofs and parks, drawn in the accent


def open_ao(o):
    """no occlusion at all: the land must not show where buildings stand before they rise"""
    me = o.data
    attr = me.color_attributes.get("AO") or me.color_attributes.new("AO", "FLOAT_COLOR", "POINT")
    for i in range(len(me.vertices)):
        attr.data[i].color = (1.0, 1.0, 1.0, 1.0)
    me.color_attributes.active_color = attr
    me.color_attributes.render_color_index = me.color_attributes.find("AO")


def B(x, h, z):
    """the stage's x, height, z (toward the viewer) to Blender"""
    return Vector((x, -z, h))


def shore(x):
    a, b, c, d = SHORE
    return a + b * math.sin(c * x + d)


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    out = {"out": None, "renders": None}
    for i, a in enumerate(argv):
        if a in ("--out", "--renders") and i + 1 < len(argv):
            out[a[2:]] = argv[i + 1]
    return out


def moved(bm, m):
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    return bm


def T(x, y, z):
    return Matrix.Translation((x, y, z))


def gl(v):
    return [round(v[0], 5), round(v[2], 5), round(-v[1], 5)]


class Painter:
    """Each piece's tone, remembered by the exact place of its vertices (so pieces may overlap)."""

    def __init__(self):
        self.map = {}

    @staticmethod
    def k(co):
        return (round(co.x, 5), round(co.y, 5), round(co.z, 5))

    def add(self, bm, tone):
        for v in bm.verts:
            self.map[self.k(v.co)] = tone
        return bm

    def fn(self, default=0.6):
        def f(co, n):
            return self.map.get(self.k(co), default)
        return f

    def shifted(self, d):
        P2 = Painter()
        for k, t in self.map.items():
            P2.map[(round(k[0] - d.x, 5), round(k[1] - d.y, 5), round(k[2] - d.z, 5))] = t
        return P2


def prism(poly, z0, z1):
    """a prism from a polygon of stage (x, z) points, from height z0 to z1"""
    bm = bmesh.new()
    bot = [bm.verts.new(B(x, z0, z)) for x, z in poly]
    top = [bm.verts.new(B(x, z1, z)) for x, z in poly]
    bm.faces.new(top)
    bm.faces.new(list(reversed(bot)))
    n = len(poly)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((bot[i], bot[j], top[j], top[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


def flat(poly, h):
    """one face at height h over a polygon of stage (x, z) points"""
    bm = bmesh.new()
    vs = [bm.verts.new(B(x, h, z)) for x, z in poly]
    f = bm.faces.new(vs)
    if f.normal.z < 0:
        f.normal_flip()
    return bm


def rect(x0, x1, z0, z1):
    return [(x0, z1), (x1, z1), (x1, z0), (x0, z0)]


def octagon(cx, cz, w, d, c):
    """a w x d footprint with its corners cut by c"""
    x0, x1, z0, z1 = cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2
    return [(x0 + c, z1), (x1 - c, z1), (x1, z1 - c), (x1, z0 + c), (x1 - c, z0), (x0 + c, z0), (x0, z0 + c), (x0, z1 - c)]


def strip(points, half, h, closed=False):
    """a flat band along a polyline of stage (x, z) points"""
    pts = [Vector((p[0], p[1])) for p in points]
    left, right = [], []
    for i, p in enumerate(pts):
        a = pts[max(i - 1, 0)]
        b = pts[min(i + 1, len(pts) - 1)]
        t = (b - a).normalized()
        n = Vector((-t.y, t.x))
        left.append(p + n * half)
        right.append(p - n * half)
    bm = bmesh.new()
    L = [bm.verts.new(B(v.x, h, v.y)) for v in left]
    R = [bm.verts.new(B(v.x, h, v.y)) for v in right]
    for i in range(len(pts) - 1):
        f = bm.faces.new((L[i], R[i], R[i + 1], L[i + 1]))
        if f.normal.z < 0:
            f.normal_flip()
    return bm


def smooth_path(points, per=8):
    return [(v.x, v.y) for v in lib.catmull([Vector((p[0], p[1], 0)) for p in points], per * (len(points) - 1))]


def inside_land(x, z, margin=0.0):
    return math.hypot(x, z) <= R_LAND - margin and z <= shore(x) - margin


def in_rect(x, z, r, pad=0.0):
    return r[0] - pad <= x <= r[1] + pad and r[2] - pad <= z <= r[3] + pad


def don_at(z):
    """the river's x at a z (the polyline, linearly)"""
    pts = DON
    for (x0, z0), (x1, z1) in zip(pts, pts[1:]):
        if z1 <= z <= z0:
            u = (z - z0) / (z1 - z0)
            return x0 + (x1 - x0) * u
    return pts[0][0] if z > pts[0][1] else pts[-1][0]


def reserved(x, z, pad=0.0):
    """park and landmark ground: nothing is built here"""
    if in_rect(x, z, HIGH_PARK, pad) or in_rect(x, z, QUEENS_PARK, pad) or in_rect(x, z, BELLWOODS, pad):
        return True
    d = x - don_at(z)
    if DVP_DX - 0.03 - pad < d < DON_W + 0.012 + pad:   # the parkway and the ravine beside it
        return True
    if -0.56 <= x <= -0.03 and 0.03 <= z <= 0.3:  # the stadium and the tower
        return True
    if 0.011 <= x <= 0.27 and -0.67 <= z <= -0.453:  # City Hall and its square
        return True
    return False


# --------------------------------------------------------------------------
# the ground
# --------------------------------------------------------------------------

def ground():
    P = Painter()
    bm = bmesh.new()
    NXC, NZC = 60, 36
    cols = []
    for i in range(NXC + 1):
        x = -R_LAND * 0.998 + 2 * R_LAND * 0.998 * i / NXC
        half = math.sqrt(max(R_LAND ** 2 - x * x, 0.0))
        zb, zf = -half, min(shore(x), half)
        cols.append([bm.verts.new(B(x, LAND_H, zf + (zb - zf) * j / NZC)) for j in range(NZC + 1)])
    for i in range(NXC):
        for j in range(NZC):
            bm.faces.new((cols[i][j], cols[i + 1][j], cols[i + 1][j + 1], cols[i][j + 1]))
    # the edge all round, down to the plinth
    ring = [c[0] for c in cols] + [c[-1] for c in reversed(cols)]
    low = [bm.verts.new((v.co.x, v.co.y, 0.0)) for v in ring]
    n = len(ring)
    for i in range(n):
        j = (i + 1) % n
        if (ring[i].co - ring[j].co).length < 1e-6:
            continue
        bm.faces.new((ring[i], low[i], low[j], ring[j]))
    pieces = [P.add(bm, LAND)]

    # streets, cut short at the edge of the land and around the parks
    def ew_span(z, w):
        half = math.sqrt(max(R_LAND ** 2 - (abs(z) + w / 2) ** 2, 0.0)) - 0.01
        return -half, half

    for z, w in EW:
        x0, x1 = ew_span(z, w)
        spans = [(x0, x1)]
        if HIGH_PARK[2] < z < HIGH_PARK[3]:
            spans = [(HIGH_PARK[1] + 0.004, x1)]
        for a, b in spans:
            pieces.append(P.add(flat(rect(a, b, z - w / 2, z + w / 2), STREET_TOP), STREET))
    for x, w in NS:
        half = math.sqrt(max(R_LAND ** 2 - (abs(x) + w / 2) ** 2, 0.0)) - 0.01
        z0, z1 = -half, EW[0][0]
        pieces.append(P.add(flat(rect(x - w / 2, x + w / 2, z0, z1), STREET_TOP), STREET))
    # the transitway along the water
    tx = math.sqrt(R_LAND ** 2 - (TRACK_Z + TRACK_W / 2) ** 2) - 0.012
    pieces.append(P.add(flat(rect(-tx, tx, TRACK_Z - TRACK_W / 2, TRACK_Z + TRACK_W / 2), STREET_TOP), 0.7))
    # the parkway beside the ravine, and the river in it
    dvp = [(x + DVP_DX, z) for x, z in smooth_path(DON, 6) if inside_land(x + DVP_DX, z, 0.02)]
    pieces.append(P.add(strip(dvp, 0.012, STREET_TOP), STREET))
    river = [(x, z) for x, z in smooth_path(DON, 6) if inside_land(x, z, 0.01)]
    pieces.append(P.add(strip(river, 0.008, PARK_TOP + 0.0006), RIVER))
    # the bare ground of the parks (it turns green later)
    for r in (HIGH_PARK, QUEENS_PARK, BELLWOODS):
        poly = [(x, z) for x, z in rect(*r)]
        pieces.append(P.add(flat(poly, PARK_TOP), PARKBARE))
    ravine = [(x, z) for x, z in smooth_path(DON, 6) if inside_land(x, z, 0.0)]
    pieces.append(P.add(strip(ravine, DON_W, PARK_TOP), PARKBARE))
    # the island in the lake
    isl = smooth_path(ISLAND, 6)
    top = strip(isl, ISLAND_W, LAND_H * 0.8)
    pieces.append(P.add(top, LAND))
    edge = island_edge(isl)
    pieces.append(P.add(edge, LAND))
    return lib.bm_merge(pieces), P


def island_edge(pts):
    """the island's sides, down to the plinth"""
    vs = [Vector(p) for p in pts]
    left, right = [], []
    for i, p in enumerate(vs):
        a = vs[max(i - 1, 0)]
        b = vs[min(i + 1, len(vs) - 1)]
        t = (b - a).normalized()
        n = Vector((-t.y, t.x))
        left.append(p + n * ISLAND_W)
        right.append(p - n * ISLAND_W)
    loop = left + list(reversed(right))
    bm = bmesh.new()
    h = LAND_H * 0.8
    top = [bm.verts.new(B(v.x, h, v.y)) for v in loop]
    bot = [bm.verts.new(B(v.x, 0.0, v.y)) for v in loop]
    n = len(loop)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((top[i], top[j], bot[j], bot[i]))
    mids = [B(v.x, h / 2, v.y) for v in vs]
    for f in bm.faces:
        c = f.calc_center_median()
        near = min(mids, key=lambda m: (m - c).length)
        out = c - near
        out.z = 0.0
        if f.normal.dot(out) < 0:
            f.normal_flip()
    return bm


# --------------------------------------------------------------------------
# buildings
# --------------------------------------------------------------------------

def tower(cx, cz, w, d, h, kind="box"):
    """a building standing on the land, its footprint centred at (cx, cz)"""
    base = LAND_H
    if kind == "chamfer":
        return prism(octagon(cx, cz, w, d, min(w, d) * 0.22), base, base + h)
    if kind == "fcp":
        body = prism(octagon(cx, cz, w, d, min(w, d) * 0.3), base, base + h * 0.96)
        crown = prism(octagon(cx, cz, w * 0.8, d * 0.8, min(w, d) * 0.24), base + h * 0.96, base + h)
        return lib.bm_merge([body, crown])
    if kind == "step":
        a = lib.round_box(w, d, h * 0.68, 0.002, seg=1)
        moved(a, T(*B(cx, base + h * 0.34, cz)))
        b = lib.round_box(w * 0.78, d * 0.78, h * 0.2, 0.002, seg=1)
        moved(b, T(*B(cx, base + h * 0.78, cz)))
        c = lib.round_box(w * 0.5, d * 0.5, h * 0.12, 0.002, seg=1)
        moved(c, T(*B(cx, base + h * 0.94, cz)))
        return lib.bm_merge([a, b, c])
    if kind in ("notch", "pyramid"):
        body_h = h * (0.86 if kind == "notch" else 0.82)
        a = lib.round_box(w, d, body_h, 0.002, seg=1)
        moved(a, T(*B(cx, base + body_h / 2, cz)))
        top = pyramid(cx, cz, w * (0.98 if kind == "notch" else 0.9), d * (0.98 if kind == "notch" else 0.9), base + body_h, h - body_h)
        return lib.bm_merge([a, top])
    if kind == "house":
        return house(cx, cz, w, d, h)
    a = lib.round_box(w, d, h, 0.0025, seg=1)
    return moved(a, T(*B(cx, base + h / 2, cz)))


def pyramid(cx, cz, w, d, z0, hh):
    bm = bmesh.new()
    c = [B(cx - w / 2, z0, cz + d / 2), B(cx + w / 2, z0, cz + d / 2), B(cx + w / 2, z0, cz - d / 2), B(cx - w / 2, z0, cz - d / 2)]
    vs = [bm.verts.new(p) for p in c]
    apex = bm.verts.new(B(cx, z0 + hh, cz))
    bm.faces.new(list(reversed(vs)))
    for i in range(4):
        bm.faces.new((vs[i], vs[(i + 1) % 4], apex))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


def house(cx, cz, w, d, h):
    """a row house: a box with a gable running front to back"""
    base = LAND_H
    body = lib.round_box(w, d, h, 0.0015, seg=1)
    moved(body, T(*B(cx, base + h / 2, cz)))
    rh = w * 0.42
    bm = bmesh.new()
    pts = []
    for zz in (cz + d / 2 + 0.002, cz - d / 2 - 0.002):
        pts.append([bm.verts.new(B(cx - w / 2 - 0.002, base + h, zz)), bm.verts.new(B(cx + w / 2 + 0.002, base + h, zz)), bm.verts.new(B(cx, base + h + rh, zz))])
    f, b = pts
    bm.faces.new((f[0], f[1], f[2]))
    bm.faces.new((b[2], b[1], b[0]))
    bm.faces.new((f[0], f[2], b[2], b[0]))
    bm.faces.new((f[2], f[1], b[1], b[2]))
    bm.faces.new((f[1], f[0], b[0], b[1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return lib.bm_merge([body, bm])


def bands(cx, cz, w, d, h, kind="box"):
    """window bands round a tower (one every floor group), a little proud of its walls"""
    out = []
    step = 0.034
    y = LAND_H + 0.034
    top = LAND_H + h * (0.62 if kind == "step" else 0.8 if kind in ("notch", "pyramid") else 0.93)
    while y < top - 0.02:
        if kind in ("chamfer", "fcp"):
            c = min(w, d) * (0.22 if kind == "chamfer" else 0.3)
            poly = octagon(cx, cz, w + 0.003, d + 0.003, c)
        else:
            poly = rect(cx - w / 2 - 0.0015, cx + w / 2 + 0.0015, cz - d / 2 - 0.0015, cz + d / 2 + 0.0015)
        out.append(ring_band(poly, y, y + 0.0065))
        y += step
    return out


def ring_band(poly, z0, z1):
    """the sides of a prism only, facing out"""
    bm = prism(poly, z0, z1)
    caps = [f for f in bm.faces if abs(f.normal.z) > 0.9]
    bmesh.ops.delete(bm, geom=caps, context="FACES_ONLY")
    return bm


def no_floor(bm):
    """drop the faces that look straight down (the land hides them)"""
    down = [f for f in bm.faces if f.normal.z < -0.9]
    bmesh.ops.delete(bm, geom=down, context="FACES_ONLY")
    return bm


# the skyline, placed by hand: (x, z, w, d, h, kind, dark)
CORE_S = [
    (0.07, -0.07, 0.07, 0.06, 0.5, "box", True),        # the black towers
    (0.2, -0.13, 0.058, 0.058, 0.42, "chamfer", False),
    (0.2, -0.02, 0.05, 0.04, 0.22, "box", False),
    (0.36, -0.08, 0.07, 0.07, 0.66, "notch", False),
    (0.48, -0.06, 0.06, 0.08, 0.52, "step", False),
    (0.47, -0.16, 0.05, 0.04, 0.3, "box", False),
    (-0.13, -0.08, 0.07, 0.06, 0.38, "box", False),
    (-0.21, -0.15, 0.05, 0.05, 0.26, "chamfer", False),
    (0.66, -0.08, 0.06, 0.06, 0.36, "step", False),
    (0.75, -0.15, 0.05, 0.05, 0.24, "box", False),
]
CORE_N = [
    (0.08, -0.3, 0.06, 0.06, 0.56, "box", True),
    (0.2, -0.34, 0.06, 0.07, 0.36, "pyramid", False),
    (0.07, -0.372, 0.05, 0.04, 0.2, "box", False),
    (0.42, -0.31, 0.075, 0.075, 0.8, "fcp", False),     # the tallest
    (0.34, -0.368, 0.05, 0.05, 0.34, "box", False),
    (0.5, -0.368, 0.05, 0.05, 0.4, "step", False),
    (-0.1, -0.32, 0.06, 0.06, 0.3, "box", False),
    (-0.2, -0.366, 0.05, 0.04, 0.18, "box", False),
    (0.68, -0.3, 0.06, 0.05, 0.3, "box", False),
    (0.76, -0.364, 0.04, 0.05, 0.16, "box", False),
]
CONDO = [
    (0.06, 0.12, 0.05, 0.05, 0.32, "box", False),
    (0.16, 0.21, 0.045, 0.045, 0.24, "chamfer", False),
    (0.23, 0.1, 0.04, 0.05, 0.2, "box", False),
    (0.35, 0.14, 0.05, 0.05, 0.38, "box", False),
    (0.46, 0.21, 0.05, 0.045, 0.28, "chamfer", False),
    (0.5, 0.09, 0.045, 0.04, 0.22, "box", False),
    (0.65, 0.16, 0.05, 0.05, 0.24, "box", False),
    (0.75, 0.09, 0.045, 0.045, 0.18, "box", False),
    (-0.65, 0.14, 0.05, 0.05, 0.3, "chamfer", False),
    (-0.71, 0.23, 0.045, 0.045, 0.2, "box", False),
]
YONGE = [
    (0.5, -0.56, 0.05, 0.05, 0.3, "box", False),
    (0.64, -0.62, 0.05, 0.04, 0.24, "chamfer", False),
    (0.5, -0.82, 0.05, 0.05, 0.32, "box", False),
    (0.64, -1.02, 0.05, 0.05, 0.4, "chamfer", False),
    (0.49, -1.05, 0.045, 0.045, 0.27, "box", False),
]


def cuts(lines, lo, hi):
    """the open intervals between streets (each street's own width taken off)"""
    out = []
    edges = [(lo, 0.0)] + sorted(lines) + [(hi, 0.0)]
    for (a, wa), (b, wb) in zip(edges, edges[1:]):
        out.append((a + wa / 2, b - wb / 2))
    return out


def district(x, z):
    if x < -0.78:
        return "west"
    if z < -0.453:
        if 0.43 <= x <= 0.72:
            return "yonge"
        return "north"
    if x > 0.81:
        return "east"
    if x < -0.27 and z <= 0.009:
        return "midwest"
    return None   # downtown and the waterfront are placed by hand


def city(rng):
    """procedural low- and mid-rise: {cluster: [(x, z, w, d, h, kind)]}"""
    out = {"west": [], "midwest": [], "north": [], "east": []}
    xs = cuts(NS, -R_LAND, R_LAND)
    zs = cuts(EW, -R_LAND, shore(0.0))
    for x0, x1 in xs:
        for z0, z1 in zs:
            # z intervals come from low to high values: (z0, z1) with z0 < z1
            a, b = min(z0, z1), max(z0, z1)
            cxb, czb = (x0 + x1) / 2, (a + b) / 2
            d = district(cxb, czb)
            if d is None or d == "yonge":
                continue
            inset = 0.012
            if d == "west":
                # two rows of row houses facing the east-west streets
                for row_z, face in ((b - inset - 0.026, 1), (a + inset + 0.026, -1)):
                    x = x0 + inset + 0.022
                    while x < x1 - inset - 0.022:
                        w = rng.uniform(0.032, 0.042)
                        if inside_land(x, row_z, 0.05) and not reserved(x, row_z, 0.02):
                            out["west"].append((x, row_z, w - 0.004, 0.048, rng.uniform(0.026, 0.036), "house"))
                        x += w
                continue
            # mid-rise: lots along the block
            lots = max(1, int((x1 - x0 - 2 * inset) / 0.085))
            lw = (x1 - x0 - 2 * inset) / lots
            for i in range(lots):
                for zz, dd in (((a + b) / 2 + (b - a) / 4, (b - a) / 2 - inset * 1.4), ((a + b) / 2 - (b - a) / 4, (b - a) / 2 - inset * 1.4)):
                    cx = x0 + inset + lw * (i + 0.5)
                    if not inside_land(cx, zz, 0.06) or reserved(cx, zz, 0.03):
                        continue
                    if rng.random() < 0.12:
                        continue
                    w = lw * rng.uniform(0.62, 0.86)
                    dep = dd * rng.uniform(0.66, 0.9)
                    lo, hi = {"midwest": (0.05, 0.13), "north": (0.06, 0.16), "east": (0.05, 0.12)}[d]
                    out[d].append((cx, zz, w, dep, rng.uniform(lo, hi), "box"))
    return out


# --------------------------------------------------------------------------
# landmarks
# --------------------------------------------------------------------------

def cn_tower():
    P = Painter()
    H = 1.3
    prof = [(0.05, 0.0), (0.044, 0.2), (0.034, 0.45), (0.026, 0.7), (0.022, 0.8), (0.02, 1.0), (0.016, 1.03), (0.0, 1.031)]
    shaft = lib.lathe(prof, segments=18)
    pieces = [P.add(shaft, 0.9)]
    # the three legs that flare out at the foot
    for k in range(3):
        a = k * 2 * math.pi / 3 + math.pi / 2
        bm = bmesh.new()
        c, s = math.cos(a), math.sin(a)
        t = 0.007
        px, py = -s * t, c * t
        pts = [(0.02, 0.0), (0.105, 0.0), (0.06, 0.12), (0.03, 0.4), (0.018, 0.4)]
        L = [bm.verts.new((c * r + px, s * r + py, z)) for r, z in pts]
        R = [bm.verts.new((c * r - px, s * r - py, z)) for r, z in pts]
        bm.faces.new(L)
        bm.faces.new(list(reversed(R)))
        for i in range(len(pts)):
            j = (i + 1) % len(pts)
            bm.faces.new((L[i], R[i], R[j], L[j]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        pieces.append(P.add(bm, 0.9))
    # the main pod, its windows a darker ring
    pod = lib.lathe([(0.0, 0.785), (0.03, 0.786), (0.058, 0.8), (0.068, 0.815), (0.068, 0.828), (0.06, 0.842), (0.034, 0.856), (0.0, 0.857)], segments=28)
    pieces.append(P.add(pod, 0.9))
    win = lib.lathe([(0.0, 0.8165), (0.0702, 0.8165), (0.0702, 0.8265), (0.0, 0.8265)], segments=28)
    pieces.append(P.add(win, BAND))
    skirt = lib.lathe([(0.0, 0.76), (0.04, 0.76), (0.046, 0.785), (0.0, 0.786)], segments=24)
    pieces.append(P.add(skirt, 0.88))
    sky = lib.lathe([(0.0, 1.0), (0.026, 1.002), (0.029, 1.015), (0.026, 1.028), (0.0, 1.03)], segments=20)
    pieces.append(P.add(sky, 0.9))
    mast = lib.cylinder(0.008, 0.003, H - 1.03, 10)
    moved(mast, T(0, 0, 1.03 + (H - 1.03) / 2))
    pieces.append(P.add(mast, 0.72))
    for z in (1.1, 1.18, 1.25):
        ring = lib.cylinder(0.0075, 0.0075, 0.012, 10)
        moved(ring, T(0, 0, z))
        pieces.append(P.add(ring, 0.4))
    return lib.bm_merge(pieces), P


def dome():
    P = Painter()
    R = DOME_R
    drum = lib.cylinder(R, R, 0.034, 32)
    moved(drum, T(0, 0, 0.017))
    pieces = [P.add(drum, 0.9)]
    band = lib.cylinder(R + 0.0015, R + 0.0015, 0.008, 32, cap=False)
    moved(band, T(0, 0, 0.026))
    pieces.append(P.add(band, BAND))
    # the roof: segmented panels (a lathe with few sides reads as panels)
    prof = [(R * 0.99, 0.034)]
    for i in range(1, 9):
        a = i / 8 * math.pi / 2
        prof.append((R * 0.99 * math.cos(a), 0.034 + 0.07 * math.sin(a)))
    prof[-1] = (0.0, 0.104)
    roof = lib.lathe(prof, segments=16)
    pieces.append(P.add(roof, 0.86))
    return lib.bm_merge(pieces), P


def city_hall():
    P = Painter()
    pieces = []
    podium = lib.round_box(0.24, 0.13, 0.016, 0.003, seg=1)
    moved(podium, T(0, 0.02, 0.008))
    pieces.append(P.add(podium, 0.9))
    # two curved towers facing each other round the council chamber
    for sx, h, span in ((1, 0.22, 0.13), (-1, 0.16, 0.11)):
        bm = bmesh.new()
        r_in, r_out = 0.075, 0.093
        cx = -sx * 0.02
        a0, a1 = -0.62, 0.62
        n = 10
        inner, outer = [], []
        for i in range(n + 1):
            a = a0 + (a1 - a0) * i / n
            ux, uy = sx * math.cos(a), math.sin(a)
            inner.append((cx + ux * r_in, uy * r_in * span / 0.12))
            outer.append((cx + ux * r_out, uy * r_out * span / 0.12))
        loop = outer + list(reversed(inner))
        bot = [bm.verts.new((x, y + 0.03, 0.016)) for x, y in loop]
        top = [bm.verts.new((x, y + 0.03, 0.016 + h)) for x, y in loop]
        bm.faces.new(top)
        bm.faces.new(list(reversed(bot)))
        m = len(loop)
        for i in range(m):
            j = (i + 1) % m
            bm.faces.new((bot[i], bot[j], top[j], top[i]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        pieces.append(P.add(bm, 0.9))
    # the council chamber, a saucer on a stem
    stem = lib.cylinder(0.012, 0.012, 0.03, 12)
    moved(stem, T(0, 0.03, 0.031))
    pieces.append(P.add(stem, 0.8))
    saucer = lib.lathe([(0.0, 0.042), (0.03, 0.044), (0.044, 0.05), (0.03, 0.058), (0.0, 0.062)], segments=24)
    moved(saucer, T(0, 0.03, 0))
    pieces.append(P.add(saucer, 0.92))
    return lib.bm_merge(pieces), P


# --------------------------------------------------------------------------
# trees
# --------------------------------------------------------------------------

def tree(x, z, r, trunk=0.016, kind="round"):
    P = Painter()
    t = lib.cylinder(0.0035, 0.0045, trunk + 0.004, 6)
    moved(t, T(*B(x, LAND_H + trunk / 2, z)))
    if kind == "cone":
        c = lib.cylinder(r, 0.0, r * 2.6, 9)
        moved(c, T(*B(x, LAND_H + trunk + r * 1.3, z)))
    else:
        c = bmesh.new()
        bmesh.ops.create_icosphere(c, subdivisions=1, radius=r)
        bmesh.ops.scale(c, vec=Vector((1.0, 1.0, 1.12)), verts=c.verts)
        moved(c, T(*B(x, LAND_H + trunk + r * 0.95, z)))
    return [P.add(t, TRUNK), P.add(c, TREE)], P


def forest(spots, rng, rmin=0.016, rmax=0.026, cone=0.0):
    P = Painter()
    pieces = []
    for x, z in spots:
        r = rng.uniform(rmin, rmax)
        kind = "cone" if rng.random() < cone else "round"
        ps, p = tree(x, z, r, trunk=rng.uniform(0.012, 0.02), kind=kind)
        pieces += ps
        P.map.update(p.map)
    return lib.bm_merge(pieces), P


def scatter(rng, n, test, box, gap=0.045):
    """points inside `test` within box (x0, x1, z0, z1), no two closer than gap"""
    out = []
    tries = 0
    while len(out) < n and tries < n * 60:
        tries += 1
        x = rng.uniform(box[0], box[1])
        z = rng.uniform(box[2], box[3])
        if not test(x, z):
            continue
        if any(math.hypot(x - a, z - b) < gap for a, b in out):
            continue
        out.append((x, z))
    return out


# --------------------------------------------------------------------------
# vehicles (at the origin, facing +x)
# --------------------------------------------------------------------------

def car():
    P = Painter()
    body = lib.round_box(0.046, 0.024, 0.012, 0.004, seg=2)
    moved(body, T(0, 0, 0.004 + 0.006))
    cab = lib.round_box(0.025, 0.021, 0.01, 0.004, seg=2)
    moved(cab, T(-0.003, 0, 0.016 + 0.004))
    return lib.bm_merge([P.add(body, 0.4), P.add(cab, 0.3)]), P


def streetcar():
    P = Painter()
    pieces = []
    for sx in (-1, 1):
        sec = lib.round_box(0.082, 0.026, 0.026, 0.006, seg=2)
        moved(sec, T(sx * 0.043, 0, 0.004 + 0.013))
        pieces.append(P.add(sec, 0.92))
        win = lib.round_box(0.072, 0.0275, 0.0085, 0.002, seg=1)
        moved(win, T(sx * 0.043, 0, 0.004 + 0.018))
        pieces.append(P.add(win, 0.3))
    joint = lib.round_box(0.008, 0.022, 0.022, 0.003, seg=1)
    moved(joint, T(0, 0, 0.004 + 0.012))
    pieces.append(P.add(joint, 0.5))
    pole = lib.cylinder(0.0012, 0.0012, 0.03, 6)
    moved(pole, Matrix.Rotation(0.75, 4, "Y"))
    moved(pole, T(0.03, 0, 0.032 + 0.011))
    pieces.append(P.add(pole, 0.3))
    return lib.bm_merge(pieces), P


def bike():
    P = Painter()
    pieces = []
    for sx in (-1, 1):
        w = lib.torus(0.0065, 0.0012, 14, 6)
        moved(w, Matrix.Rotation(math.pi / 2, 4, "X"))
        moved(w, T(sx * 0.0095, 0, 0.0065))
        pieces.append(P.add(w, 0.3))
    frame = lib.round_box(0.02, 0.002, 0.002, 0.0, seg=1)
    moved(frame, T(0, 0, 0.011))
    pieces.append(P.add(frame, 0.3))
    rider = lib.capsule(Vector((-0.002, 0, 0.012)), Vector((0.002, 0, 0.028)), 0.0045, 0.004, 10, 5)
    pieces.append(P.add(rider, 0.35))
    head = lib.uv_sphere(0.0042, 10, 6)
    moved(head, T(0.003, 0, 0.034))
    pieces.append(P.add(head, 0.35))
    return lib.bm_merge(pieces), P


def ferry():
    P = Painter()
    hull = lib.round_box(0.075, 0.03, 0.012, 0.006, seg=2)
    moved(hull, T(0, 0, 0.006))
    deck = lib.round_box(0.05, 0.024, 0.012, 0.003, seg=1)
    moved(deck, T(-0.004, 0, 0.018))
    stack = lib.cylinder(0.004, 0.004, 0.012, 8)
    moved(stack, T(0.004, 0, 0.03))
    return lib.bm_merge([P.add(hull, 0.85), P.add(deck, 0.9), P.add(stack, 0.4)]), P


# --------------------------------------------------------------------------

def main():
    args = parse_args()
    lib.reset_scene()
    rng = random.Random(16)
    objs = []
    painters = {}

    def add(name, made, loc=(0, 0, 0), rot=(0.0, 0.0, 0.0)):
        bm, P = made
        o = lib.to_object(name, bm, "Ceramic")
        o.location = loc
        o.rotation_euler = rot
        objs.append(o)
        painters[name] = P
        return o

    def placed(name, pieces, P, origin):
        """a part built in place, given an origin on the ground under its middle"""
        bm = lib.bm_merge(pieces)
        moved(bm, T(*(-origin)))
        return add(name, (bm, P.shifted(origin)), loc=origin)

    def centre(items):
        xs = [i[0] for i in items]
        zs = [i[1] for i in items]
        return B((min(xs) + max(xs)) / 2, 0.0, (min(zs) + max(zs)) / 2)

    g = add("ground", ground())
    g["r"] = R_LAND
    g["land"] = LAND_H
    g["street"] = STREET_TOP
    g["shore"] = list(SHORE)
    g["ew"] = [list(e) for e in EW]
    g["ns"] = [list(e) for e in NS]
    g["don"] = [list(p) for p in DON]
    g["dvp"] = DVP_DX
    g["trail"] = TRAIL_Z
    g["track"] = TRACK_Z
    g["island"] = [list(p) for p in ISLAND]
    g["cityhall"] = list(CITY_HALL)

    # buildings, cluster by cluster
    procedural = city(rng)
    roofs, roofP = [], Painter()

    def cluster(name, items, windows=False):
        P = Painter()
        pieces, wins = [], []
        for it in items:
            x, z, w, d, h, kind = it[:6]
            dark = it[6] if len(it) > 6 else False
            pieces.append(P.add(tower(x, z, w, d, h, kind), DARK if dark else BUILDING))
            if windows and not dark and kind != "house":
                wins += bands(x, z, w, d, h, kind)
            if kind == "box" and h < 0.17 and rng.random() < 0.5:
                r = lib.round_box(max(w - 0.012, 0.01), max(d - 0.012, 0.01), 0.004, 0.0015, seg=1)
                roofs.append(roofP.add(moved(r, T(*B(x, LAND_H + h + 0.002, z))), GREEN))
        o = centre(items)
        pieces = [no_floor(b) for b in pieces]
        placed(f"b_{name}", pieces, P, o)
        if wins:
            WP = Painter()
            for b in wins:
                WP.add(b, BAND)
            placed(f"w_{name}", wins, WP, o)

    cluster("west", procedural["west"])
    cluster("midwest", procedural["midwest"])
    cluster("core_s", CORE_S, windows=True)
    cluster("core_n", CORE_N, windows=True)
    cluster("condo", CONDO, windows=True)
    cluster("north", procedural["north"])
    cluster("yonge", YONGE, windows=True)
    cluster("east", procedural["east"])

    # the landmarks
    for name, made, at in (("cntower", cn_tower(), CN), ("dome", dome(), DOME), ("cityhall", city_hall(), CITY_HALL)):
        add(name, (no_floor(made[0]), made[1]), loc=B(at[0], LAND_H, at[1]))

    # green roofs and the green of the parks
    if roofs:
        placed("roofs", roofs, roofP, Vector((0, 0, 0)))
    PP = Painter()
    parks = []
    for r in (HIGH_PARK, QUEENS_PARK, BELLWOODS):
        parks.append(PP.add(flat(rect(*r), PARK_TOP + 0.0008), GREEN))
    rav = [(x, z) for x, z in smooth_path(DON, 6) if inside_land(x, z, 0.0)]
    parks.append(PP.add(strip(rav, DON_W, PARK_TOP + 0.0008), GREEN))
    isl = smooth_path(ISLAND, 6)
    parks.append(PP.add(strip(isl, ISLAND_W * 0.86, LAND_H * 0.8 + 0.0008), GREEN))
    shore_pts = [(x / 20.0, 0.0) for x in range(-24, 25)]
    verge = [(x, (TRAIL_Z + 0.008 + shore(x) - 0.006) / 2) for x, _ in shore_pts if math.hypot(x, shore(x)) < R_LAND - 0.03]
    parks.append(PP.add(strip(verge, 0.014, LAND_H + 0.0008), GREEN))
    placed("parks", parks, PP, Vector((0, 0, 0)))

    # trees, cluster by cluster
    def grove(name, spots, **kw):
        bm, P = forest(spots, rng, **kw)
        o = centre(spots)
        moved(bm, T(*(-o)))
        add(name, (bm, P.shifted(o)), loc=o)

    grove("t_first", [FIRST_TREE], rmin=0.026, rmax=0.026)
    shore_spots = []
    x = -1.06
    while x < 1.02:
        z = max(TRAIL_Z + 0.02, shore(x) - 0.02)
        if abs(x - FIRST_TREE[0]) > 0.08 and inside_land(x, z, 0.012) and math.hypot(x, z) < R_LAND - 0.05:
            shore_spots.append((x, z))
        x += 0.1
    grove("t_shore", shore_spots, rmin=0.015, rmax=0.021)
    street = []
    for xx in [v / 100 for v in range(-74, 80, 10)]:
        if all(abs(xx - nx) > 0.03 for nx, _ in NS) and not reserved(xx, -0.44 + 0.028, 0.0):
            street.append((xx, -0.44 + 0.028))
    for zz in [v / 100 for v in range(-100, -2, 10)]:
        if all(abs(zz - ez) > 0.03 for ez, _ in EW):
            street.append((0.0 - 0.022, zz))
    grove("t_street", street, rmin=0.012, rmax=0.016)
    hp = scatter(rng, 30, lambda x, z: in_rect(x, z, HIGH_PARK, -0.02) and inside_land(x, z, 0.04), HIGH_PARK, gap=0.05)
    grove("t_highpark", hp, rmin=0.018, rmax=0.03, cone=0.3)
    don = scatter(rng, 22, lambda x, z: abs(x - don_at(z)) < DON_W - 0.012 and abs(x - don_at(z)) > 0.012 and inside_land(x, z, 0.05), (0.85, 1.2, -1.1, 0.42), gap=0.05)
    grove("t_don", don, rmin=0.018, rmax=0.028, cone=0.2)
    isl_spots = []
    for i, (x, z) in enumerate(smooth_path(ISLAND, 3)):
        if i % 2 == 0:
            isl_spots.append((x, z))
    grove("t_island", isl_spots, rmin=0.014, rmax=0.02)
    north = scatter(rng, 9, lambda x, z: in_rect(x, z, QUEENS_PARK, -0.018) and inside_land(x, z, 0.04), QUEENS_PARK, gap=0.05)
    north += scatter(rng, 9, lambda x, z: in_rect(x, z, BELLWOODS, -0.018), BELLWOODS, gap=0.05)
    grove("t_north", north, rmin=0.016, rmax=0.024)

    # vehicles, waiting at the origin
    add("car", car())
    add("streetcar", streetcar())
    add("bike", bike())
    add("ferry", ferry())

    by = {o.name: o for o in objs}
    bpy.context.view_layer.update()
    for o in objs:
        lib.smooth_by_angle(o, 30)
    buildings = [o for n, o in by.items() if n.startswith("b_") or n in ("cntower", "dome", "cityhall")]
    open_ao(by["ground"])
    for o in buildings:
        lib.bake_ao([o], buildings, rays=8, dist=0.05, floor_z=LAND_H)
    for n, o in by.items():
        if o not in buildings and n != "ground":
            lib.bake_ao([o], [o], rays=6, dist=0.02)
    for name, o in by.items():
        lib.paint_tone(o, painters[name].fn(0.6))
    for o in objs:
        print("PART", o.name, len(o.data.vertices), "verts")
    if args["out"]:
        lib.export_objects(args["out"], objs)
    if args["renders"]:
        for n in ("car", "streetcar", "bike", "ferry"):
            by[n].hide_render = True
        cam = lib.preview_setup((1400, 800), (0.11, 0.11, 0.115))
        lib.render_turnaround(cam, args["renders"], "gs_all", Vector((0.0, 0.0, 0.35)), 2.8, yaws=(0, -30), elev=18, dist=9)


main()
