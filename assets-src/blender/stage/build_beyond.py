"""
Beyond coding: a floating still life of the things John does off the clock,
in his own words: sketching, flipping through records, making playlists and
trying matcha. Each object is modelled at the origin in its own frame; the
runtime floats them (src/lib/stage/scenes/beyond.ts).

  blender --background --factory-startup --python assets-src/blender/stage/build_beyond.py -- \
      --out public/models/stage/beyond.glb --renders <dir>

Modelled with Z up and the viewer at -Y. Parts, in glTF terms (x right, y up, z toward the viewer):
  headphones  band, forks, cups and cushions, origin at the middle of the band's arc;
              extras: cups [[x, y, z], ...] (the middle of each cup's outer face)
  sleeve      a record sleeve standing up, facing the viewer, origin at its middle. Its front and
              its right-hand side are open: the runtime prints the cover there and the record slides
              out of the side; extras: cover [z of the front, width, height]
  record      the vinyl, a ring facing the viewer, origin at its middle
  label       the paper label in the ring's hole, same origin
  sketchbook  an open spiral-bound sketchbook lying flat, the spine along z, origin under the spine;
              extras: top (the height the pages lie at)
  leaf        a sheet of the right-hand page, origin on the spine at the height it lies at (it turns
              about z); extras: page [x0, y, z0, w, h] (the drawing area on its top face, in its frame)
  pencil      origin at its point, the pencil along +y
  bowl        a tea bowl, origin under its foot
  matcha      the tea in it, same origin; extras: r (its radius), y (its surface)
  whisk       a bamboo whisk, origin at the middle of its tips, the handle up +y
"""

import math
import os
import sys

import bmesh
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402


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


def R(angle, axis):
    return Matrix.Rotation(angle, 4, axis)


def gl(v):
    """Blender (x, y, z) -> glTF (x, z, -y)"""
    return [round(v[0], 4), round(v[2], 4), round(-v[1], 4)]


class Painter:
    """Each piece's tone, remembered by where its vertices are (pieces are merged before the paint)."""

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


def arc(a0, a1, n):
    return [math.radians(a0 + (a1 - a0) * i / (n - 1)) for i in range(n)]


# --------------------------------------------------------------------------
# headphones
# --------------------------------------------------------------------------
BAND_R = 0.19
CUP_X = 0.196
CUP_Z = -0.085
CUP_R = 0.076


def headphones():
    P = Painter()
    # the band over the top, its ends coming down to the forks
    pts = [Vector((BAND_R * math.cos(a), 0.0, BAND_R * math.sin(a))) for a in arc(-6, 186, 34)]
    band, _ = lib.sweep(pts, lib.rrect_profile(0.046, 0.015, 0.006, 3), up_fn=lambda i, p: (p.x, 0.0, p.z))
    P.add(band, 0.5)
    # a padded strip under the top of it
    pad_pts = [Vector(((BAND_R - 0.014) * math.cos(a), 0.0, (BAND_R - 0.014) * math.sin(a))) for a in arc(38, 142, 16)]
    pad, _ = lib.sweep(pad_pts, lib.ellipse_profile(0.019, 0.008, 12), up_fn=lambda i, p: (p.x, 0.0, p.z))
    P.add(pad, 0.3)
    pieces = [band, pad]
    for s in (1, -1):
        # the fork: an arch over the cup from its front to its back
        fork_pts = []
        for i in range(15):
            y = -0.084 + 0.168 * i / 14
            fork_pts.append(Vector((s * (CUP_X - 0.006), y, CUP_Z + 0.008 + 0.058 * math.cos(y / 0.086 * math.pi / 2))))
        fork, _ = lib.sweep(fork_pts, lib.ellipse_profile(0.0065, 0.0065, 8), up_fn=lambda i, p: (1, 0, 0))
        P.add(fork, 0.55)
        cup = lib.cylinder(CUP_R, CUP_R * 0.92, 0.05, 40)
        moved(cup, T(s * CUP_X, 0, CUP_Z) @ R(s * math.pi / 2, "Y"))
        P.add(cup, 0.74)
        cap = lib.cylinder(CUP_R * 0.74, CUP_R * 0.74, 0.008, 36)
        moved(cap, T(s * (CUP_X + 0.027), 0, CUP_Z) @ R(s * math.pi / 2, "Y"))
        P.add(cap, 0.92)
        cushion = lib.torus(CUP_R * 0.7, 0.022, 36, 12)
        moved(cushion, T(s * (CUP_X - 0.03), 0, CUP_Z) @ R(s * math.pi / 2, "Y"))
        P.add(cushion, 0.3)
        pieces += [fork, cup, cap, cushion]
    return lib.bm_merge(pieces), P


# --------------------------------------------------------------------------
# the record and its sleeve
# --------------------------------------------------------------------------
REC_R = 0.29
LABEL_R = 0.094
HOLE_R = 0.0055
REC_T = 0.0026
SLEEVE = (0.62, 0.62, 0.016)
GROOVES = (0.142, 0.181, 0.219, 0.256)


def record():
    """The vinyl: a ring from the label out to the edge, with a pair of rings at each edge of a gap between tracks."""
    rings = {LABEL_R, LABEL_R + 0.012, LABEL_R + 0.0121, REC_R - 0.007, REC_R - 0.0069, REC_R}
    for g in GROOVES:
        rings |= {g - 0.0046, g - 0.0045, g + 0.0045, g + 0.0046}
    rings = sorted(rings)
    front = [(r, -REC_T) for r in rings]
    back = [(r, REC_T) for r in reversed(rings)]
    bm = lib.lathe(front + back, 72)
    # the inner wall closes between the last and the first ring
    inner = [v for v in bm.verts if abs(math.hypot(v.co.x, v.co.y) - LABEL_R) < 1e-5]
    lo = sorted([v for v in inner if v.co.z < 0], key=lambda v: math.atan2(v.co.y, v.co.x))
    hi = sorted([v for v in inner if v.co.z > 0], key=lambda v: math.atan2(v.co.y, v.co.x))
    for i in range(len(lo)):
        j = (i + 1) % len(lo)
        bm.faces.new((lo[i], hi[i], hi[j], lo[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    moved(bm, R(math.pi / 2, "X"))
    return no_back(bm)


def no_back(bm):
    """the side facing away is never seen: the disc faces the viewer, and is in its sleeve whenever that turns over"""
    bm.normal_update()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.y > 0.99], context="FACES")
    return bm


def record_tone(co, n):
    r = math.hypot(co.x, co.z)
    t = 0.46
    for g in GROOVES:
        if abs(r - g) < 0.00455:
            t = 0.2
    if r < LABEL_R + 0.01205:
        t = 0.3
    if r > REC_R - 0.00695:
        t = 0.6
    return t


def label():
    prof = [(HOLE_R + (LABEL_R - HOLE_R) * i / 11, -REC_T) for i in range(12)]
    prof += [(LABEL_R - (LABEL_R - HOLE_R) * i / 11, REC_T) for i in range(12)]
    bm = lib.lathe(prof, 64)
    # close the spindle hole's wall
    inner = [v for v in bm.verts if abs(math.hypot(v.co.x, v.co.y) - HOLE_R) < 1e-5]
    lo = sorted([v for v in inner if v.co.z < 0], key=lambda v: math.atan2(v.co.y, v.co.x))
    hi = sorted([v for v in inner if v.co.z > 0], key=lambda v: math.atan2(v.co.y, v.co.x))
    for i in range(len(lo)):
        j = (i + 1) % len(lo)
        bm.faces.new((lo[i], hi[i], hi[j], lo[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    moved(bm, R(math.pi / 2, "X"))
    return no_back(bm)


def label_tone(co, n):
    """a printed band across one side, so the turning shows"""
    r = math.hypot(co.x, co.z)
    a = math.atan2(co.z, co.x)
    if 0.036 < r < 0.07 and abs(a) < 0.75:
        return 0.5
    return 0.95


def sleeve():
    w, h, d = SLEEVE
    bm = lib.round_box(w, d, h, 0.004, seg=2)
    bm.normal_update()
    # open the front (the cover goes there) and the right-hand side (the record comes out of it)
    gone = [f for f in bm.faces if (f.normal.y < -0.99 and f.calc_center_median().y < -d / 2 + 1e-4)
            or (f.normal.x > 0.99 and f.calc_center_median().x > w / 2 - 1e-4)]
    bmesh.ops.delete(bm, geom=gone, context="FACES")
    return bm


# --------------------------------------------------------------------------
# the sketchbook, its leaves and the pencil
# --------------------------------------------------------------------------
COVER = (0.3, 0.4, 0.008)
GAP = 0.012
BLOCK_T = 0.012
SHEET = (COVER[0] - 0.016, COVER[1] - 0.016, 0.0012)
MARGIN = 0.032
TOP = COVER[2] + BLOCK_T
RING_R = 0.024


def sketchbook():
    P = Painter()
    w, h, t = COVER
    pieces = []
    for s in (1, -1):
        cover = lib.round_box(w, h, t, 0.004, seg=2)
        moved(cover, T(s * (w / 2 + GAP), 0, t / 2))
        # its underside is never seen: the book always leans toward the viewer
        cover.normal_update()
        bmesh.ops.delete(cover, geom=[f for f in cover.faces if f.normal.z < -0.99], context="FACES")
        P.add(cover, 0.42)
        block = lib.round_box(SHEET[0], SHEET[1], BLOCK_T, 0.0015, seg=1)
        moved(block, T(s * (w / 2 + GAP), 0, t + BLOCK_T / 2))
        # its top is always under a leaf
        block.normal_update()
        bmesh.ops.delete(block, geom=[f for f in block.faces if f.normal.z > 0.99], context="FACES")
        P.add(block, -1.0)
        pieces += [cover, block]
    for k in range(15):
        y = -h / 2 + 0.03 + (h - 0.06) * k / 14
        ring = lib.torus(RING_R, 0.0024, 20, 6)
        moved(ring, T(0, y, t + BLOCK_T / 2) @ R(math.pi / 2, "X"))
        P.add(ring, 0.72)
        pieces.append(ring)
    return lib.bm_merge(pieces), P


def sketchbook_tone(P):
    base = P.fn(0.6)

    def f(co, n):
        # the page blocks' edges are white; their tops are always under a leaf, so they carry no dots
        t = base(co, n)
        if t < 0:
            return 0.0 if n.z > 0.5 else 0.95
        return t
    return f


def leaf():
    """origin on the spine: the sheet lies to +x of it, beyond the gap the rings take"""
    sw, sh, st = SHEET
    bm = lib.round_box(sw, sh, st, 0.0005, seg=1)
    moved(bm, T(GAP + 0.008 + sw / 2, 0, 0))
    return bm


def pencil():
    P = Painter()
    L, r = 0.25, 0.0105
    body = lib.cylinder(r, r, L, 6)
    moved(body, T(0, 0, 0.026 + L / 2))
    P.add(body, 0.7)
    wood = lib.cylinder(0.0026, r * 0.97, 0.02, 6)
    moved(wood, T(0, 0, 0.016))
    P.add(wood, 0.95)
    point = lib.cylinder(0.0004, 0.0026, 0.006, 6)
    moved(point, T(0, 0, 0.003))
    P.add(point, 0.25)
    ferrule = lib.cylinder(r * 1.05, r * 1.05, 0.018, 16)
    moved(ferrule, T(0, 0, 0.026 + L + 0.009))
    P.add(ferrule, 0.85)
    eraser = lib.cylinder(r * 0.98, r * 0.9, 0.016, 16)
    moved(eraser, T(0, 0, 0.026 + L + 0.026))
    P.add(eraser, 0.5)
    return lib.bm_merge([body, wood, point, ferrule, eraser]), P


# --------------------------------------------------------------------------
# the tea bowl, the matcha and the whisk
# --------------------------------------------------------------------------
BOWL = [(0.0, 0.004), (0.05, 0.004), (0.054, 0.0), (0.062, 0.0), (0.065, 0.012), (0.061, 0.019),
        (0.076, 0.026), (0.1, 0.045), (0.118, 0.07), (0.126, 0.095), (0.128, 0.112),
        (0.123, 0.117), (0.116, 0.113), (0.112, 0.092), (0.1, 0.06), (0.074, 0.036), (0.04, 0.027), (0.0, 0.025)]
TEA_Y = 0.084
TEA_R = 0.107


def bowl_tone(co, n):
    """a pale glaze that stops short of the foot, with a darker run where it pooled"""
    if co.z < 0.022 and math.hypot(co.x, co.y) < 0.07:
        return 0.55
    a = math.atan2(co.y, co.x)
    run = 0.16 * max(0.0, math.cos(a * 3 + 0.4)) ** 8 if 0.03 < co.z < 0.09 and math.hypot(co.x, co.y) > 0.1 else 0.0
    return 0.84 - run


def matcha():
    """only its surface: the bowl hides the rest"""
    bm = lib.lathe([(0.0, TEA_Y), (TEA_R * 0.5, TEA_Y), (TEA_R, TEA_Y)], 48)
    bm.normal_update()
    down = [f for f in bm.faces if f.normal.z < 0]
    if down:
        bmesh.ops.reverse_faces(bm, faces=down)
    return bm


def whisk():
    P = Painter()
    handle = lib.cylinder(0.0155, 0.017, 0.1, 24)
    moved(handle, T(0, 0, 0.124))
    P.add(handle, 0.82)
    node = lib.torus(0.0172, 0.0024, 24, 6)
    moved(node, T(0, 0, 0.146))
    P.add(node, 0.55)
    pieces = [handle, node]
    prof = [(0.0016, 0.0007), (-0.0016, 0.0007), (-0.0016, -0.0007), (0.0016, -0.0007)]
    for k in range(40):
        a = 2 * math.pi * k / 40
        c, s = math.cos(a), math.sin(a)
        rz = [(0.014, 0.076), (0.03, 0.06), (0.044, 0.035), (0.042, 0.012), (0.032, 0.0), (0.022, 0.004)]
        pts = lib.catmull([(r * c, r * s, z) for r, z in rz], 12)
        tine, _ = lib.sweep(pts, prof, up_fn=lambda i, p, c=c, s=s: (c, s, 0.0))
        P.add(tine, 0.88)
        pieces.append(tine)
    for k in range(18):
        a = 2 * math.pi * (k + 0.5) / 18
        c, s = math.cos(a), math.sin(a)
        rz = [(0.008, 0.076), (0.016, 0.052), (0.02, 0.03), (0.014, 0.018)]
        pts = lib.catmull([(r * c, r * s, z) for r, z in rz], 8)
        tine, _ = lib.sweep(pts, prof, up_fn=lambda i, p, c=c, s=s: (c, s, 0.0))
        P.add(tine, 0.7)
        pieces.append(tine)
    return lib.bm_merge(pieces), P


# --------------------------------------------------------------------------
def main():
    args = parse_args()
    lib.reset_scene()
    objs = []
    tone = {}

    def add(name, bm, fn):
        o = lib.to_object(name, bm, "Ceramic")
        objs.append(o)
        tone[name] = fn
        return o

    hp, P = headphones()
    head = add("headphones", hp, P.fn(0.6))
    head["cups"] = [gl((s * (CUP_X + 0.031), 0.0, CUP_Z)) for s in (-1, 1)]
    sl = add("sleeve", sleeve(), lambda co, n: 0.8)
    sl["cover"] = [round(SLEEVE[2] / 2, 4), round(SLEEVE[0] - 0.008, 4), round(SLEEVE[1] - 0.008, 4)]
    add("record", record(), record_tone)
    add("label", label(), label_tone)
    sb, P = sketchbook()
    book = add("sketchbook", sb, sketchbook_tone(P))
    book["top"] = round(TOP, 4)
    lf = add("leaf", leaf(), lambda co, n: 0.96)
    lf.location = (0, 0, TOP + SHEET[2] / 2 + 0.0002)
    sw, sh, st = SHEET
    lf["page"] = [round(GAP + 0.008 + MARGIN, 4), round(st / 2 + 0.0004, 4), round(-sh / 2 + MARGIN, 4),
                  round(sw - 2 * MARGIN, 4), round(sh - 2 * MARGIN, 4)]
    pc, P = pencil()
    add("pencil", pc, P.fn(0.6))
    add("bowl", lib.lathe(BOWL, 64), bowl_tone)
    m = add("matcha", matcha(), lambda co, n: 0.9)
    m["r"] = TEA_R
    m["y"] = TEA_Y
    wk, P = whisk()
    add("whisk", wk, P.fn(0.8))

    by = {o.name: o for o in objs}
    for o in objs:
        lib.smooth_by_angle(o, 40)
    lib.bake_ao([by["headphones"]], rays=20, dist=0.05)
    lib.bake_ao([by["sleeve"]], rays=8, dist=0.02)
    lib.bake_ao([by["record"]], rays=6, dist=0.01)
    lib.bake_ao([by["label"]], rays=6, dist=0.01)
    lib.bake_ao([by["sketchbook"]], rays=16, dist=0.03)
    lib.bake_ao([by["leaf"]], rays=4, dist=0.005)
    lib.bake_ao([by["pencil"]], rays=8, dist=0.01)
    lib.bake_ao([by["bowl"], by["matcha"]], [by["bowl"], by["matcha"]], rays=20, dist=0.05)
    lib.bake_ao([by["whisk"]], rays=10, dist=0.02)
    for name, o in by.items():
        lib.paint_tone(o, tone[name])
    for o in objs:
        print("PART", o.name, len(o.data.vertices), "verts", len(o.data.polygons), "faces")
    if args["out"]:
        lib.export_objects(args["out"], objs)
    if args["renders"]:
        # spread out for a look
        spots = {"headphones": (0.75, 0, 1.0), "sleeve": (-0.45, 0, 0.75), "record": (-0.12, 0.03, 0.75), "label": (-0.12, 0.03, 0.75),
                 "sketchbook": (0.55, 0, 0.15), "leaf": (0.55, 0, 0.15 + TOP + SHEET[2] / 2 + 0.0002), "pencil": (0.82, -0.1, 0.24),
                 "bowl": (-0.62, 0, 0.1), "matcha": (-0.62, 0, 0.1), "whisk": (-0.3, 0, 0.1)}
        for name, loc in spots.items():
            by[name].location = loc
        by["pencil"].rotation_euler = (0.0, math.radians(70), 0.0)
        cam = lib.preview_setup((1400, 1000), (0.11, 0.11, 0.115))
        lib.render_turnaround(cam, args["renders"], "by_all", Vector((0.1, 0.0, 0.55)), 2.2, yaws=(0, -30), elev=22, dist=9)


main()
