"""
University of Guelph: a desktop computer with a hole in its screen that is
deeper than the computer is thick. What doesn't work goes in at the front, and
comes out at the back put right.

  blender --background --factory-startup --python assets-src/blender/stage/build_guelph.py

The two funnels are modelled at their full depth, straight through the monitor
and out on the other side. The runtime only draws them where somebody looks
through their opening (scenes/guelph.ts), so from the side there is a thin
monitor and nothing else.

  desk            turned about y (TURN)
    foot, neck, hinge, cord
    panel         leans back (TILT); its middle is the middle of the glass
      case, plate the housing, and the round cover with the way out on its back
      glass       with the lip where it bends into the hole
      eye, ports, vents
      inside      funnel, ring: seen through the front only
      outside     outlet, outlet_ring: seen through the back only
  lock, token, sheet, cable, wifi, window
                  what people call about, each about its own middle, facing +z.
                  *_bad and *_good: how it goes in and how it comes out
  badge           the mark that it works again
"""
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402
from kit import Kit, fillet, rrect  # noqa: E402

TURN, TILT = -20, -4
AT = (0, 0.905, 0.02)
W, H, T = 1.46, 0.88, 0.05
LIP, MOUTH = 0.34, 0.288   # where the glass begins to bend, and where it ends
OUT = 0.2                  # the way out
SUNK = 0.045               # how far behind the glass the metal begins

k = Kit("guelph")


def circle(r, n=72, at=(0, 0)):
    return [(at[0] + r * math.cos(2 * math.pi * i / n), at[1] + r * math.sin(2 * math.pi * i / n)) for i in range(n)]


def steps(r0, r1, deep, n, z0=0.0, b=0.0028):
    """Rings set one behind the other, the way a well in space is drawn: wide and shallow at first, then ever steeper."""
    c = deep / (1 / r1 - 1 / r0)
    r = [r0 * (r1 / r0) ** (i / n) for i in range(n + 1)]
    z = [z0 - c * (1 / q - 1 / r0) for q in r]
    out = [(r0, z0)]
    for i in range(n):
        # a shelf, its bright edge, and the wall down to the next one
        out += [(r[i + 1] + b, z[i] - 0.0004), (r[i + 1], z[i] - b), (r[i + 1], z[i + 1])]
    return out, r, z


def facing(p, z):
    """A funnel is looked into: the last piece shows its inside, toward +z or -z."""
    bm = p.pieces[-1][0]
    bm.normal_update()
    if sum(f.normal.z * f.calc_area() for f in bm.faces) * z < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])


def drill(p, r, at):
    """A round hole through the last piece, along z."""
    bm, tone = p.pieces.pop()
    tool = lib.cylinder(r, r, 0.2, 40)
    lib.xform(tool, Matrix.Translation(Vector(at)))
    pair = []
    for m in (bm, tool):
        me = bpy.data.meshes.new("_drill")
        m.to_mesh(me)
        m.free()
        pair.append(bpy.data.objects.new("_drill", me))
        bpy.context.scene.collection.objects.link(pair[-1])
    cut = pair[0].modifiers.new("cut", "BOOLEAN")
    cut.operation, cut.object, cut.solver = "DIFFERENCE", pair[1], "EXACT"
    done = bpy.data.meshes.new_from_object(pair[0].evaluated_get(bpy.context.evaluated_depsgraph_get()))
    out = bmesh.new()
    out.from_mesh(done)
    for o in pair:
        bpy.data.objects.remove(o)
    p.pieces.append((out, tone))


# ---------------------------------------------------------------------------
# the computer
# ---------------------------------------------------------------------------
k.pivot("desk", rot=(0, TURN, 0))
NECK_Z = -0.150
with k.part("foot", "silver", parent="desk", smooth=40) as p:
    p.plate(rrect(0.66, 0.44, 0.05, 6), 0.02, at=(0, 0.01, -0.01), axis="y", bevel=0.005, bseg=2)
with k.part("neck", "silver", parent="desk", smooth=40) as p:
    # one sheet, bent up out of the foot, with an eye for the cord
    bend = [(0, 0.012, -0.055), (0, 0.012, -0.095)]
    bend += [(0, 0.012 + 0.055 * (1 - math.cos(a)), -0.095 - 0.055 * math.sin(a)) for a in (math.radians(15 * i) for i in range(1, 7))]
    p.strip(bend + [(0, 0.66, NECK_Z)], 0.3, 0.02, r=0.005)
    drill(p, 0.043, (0, 0.35, NECK_Z))
with k.part("hinge", "slate", parent="desk", smooth=40) as p:
    p.cyl(0.03, 0.27, (0, 0.632, NECK_Z + 0.012), axis="x", bevel=0.005, seg=28)
    p.box((0.2, 0.052, 0.145), (0, 0.634, NECK_Z + 0.074), r=0.01, seg=2)

k.pivot("panel", at=AT, parent="desk", rot=(TILT, 0, 0), hole=LIP, out=OUT, thick=T, wide=W, high=H)
with k.part("case", "silver", parent="panel", smooth=40) as p:
    p.plate(rrect(W, H, 0.05, 8), T - 0.002, at=(0, 0, -T / 2 - 0.001), bevel=0.0095, bseg=3, holes=[circle(LIP + 0.012, 72)])
with k.part("plate", "silver", parent="panel", smooth=40) as p:
    # the cover on its back: a turned disc with eight screws, and the way out in the middle
    p.plate(circle(LIP + 0.045, 84), 0.012, at=(0, 0, -T - 0.005), bevel=0.0035, bseg=2, holes=[circle(OUT + 0.012, 64)])
    p.lathe([(OUT + 0.030, -0.0112), (OUT + 0.027, -0.018), (OUT + 0.006, -0.018), (OUT, -0.012), (OUT, 0.0)], at=(0, 0, -T), axis="z", seg=72)
    for i in range(8):
        a = math.radians(22.5 + 45 * i)
        p.cyl(0.0105, 0.006, ((LIP + 0.018) * math.cos(a), (LIP + 0.018) * math.sin(a), -T - 0.0115), axis="z", bevel=0.0018, seg=14, tone=0.8, bseg=1)
with k.part("glass", "coal", parent="panel", smooth=50) as p:
    p.plate(rrect(W - 0.017, H - 0.017, 0.042, 8), 0.004, at=(0, 0, -0.002), bevel=0.0012, bseg=1, holes=[circle(LIP, 96)])
    lip = [(MOUTH + (LIP - MOUTH) * (1 - math.sin(a)), -SUNK * (1 - math.cos(a))) for a in (math.pi / 2 * i / 9 for i in range(10))]
    # (it begins on the flat, over the edge of the plate)
    p.lathe([(LIP + 0.012, 0.00012), (LIP + 0.004, 0.00012), *lip], axis="z", seg=96)
    facing(p, 1)
with k.part("eye", "coal", parent="panel", smooth=40) as p:
    p.cyl(0.0052, 0.0016, (0, H / 2 - 0.03, 0.0003), axis="z", bevel=0, seg=16)
with k.part("ports", "coal", parent="panel", smooth=40) as p:
    for i in range(4):
        p.plate(rrect(0.036, 0.0125, 0.006, 3), 0.004, at=(-0.62 + 0.058 * i, -0.33, -T), bevel=0.0008, bseg=1)
    p.cyl(0.02, 0.012, (0.52, -0.33, -T - 0.004), axis="z", bevel=0.003, seg=24)
with k.part("vents", "coal", parent="panel", smooth=40) as p:
    for j in range(2):
        for i in range(30):
            x = (i - 14.5) * 0.036 + (0.018 if j else 0)
            p.cyl(0.0056, 0.0012, (x, H / 2 - 0.032 - 0.018 * j, -T - 0.0004), axis="z", bevel=0, seg=8)
with k.part("cord", "coal", parent="desk", smooth=60) as p:
    # out of the panel, back through the eye, down behind the neck and into the plate
    p.tube([(0.52, 0.572, -0.012), (0.517, 0.566, -0.055), (0.44, 0.50, -0.098), (0.20, 0.386, -0.104), (0.045, 0.352, -0.122), (0.0, 0.345, -0.165), (-0.022, 0.25, -0.232), (-0.03, 0.10, -0.262), (-0.03, 0.0, -0.268)], 0.0085, seg=8, samples=52)
    p.cyl(0.026, 0.007, (-0.03, 0.0035, -0.268), bevel=0.0025, seg=28)

with k.part("hit_hole", "stand", parent="panel") as p:
    p.plate(circle(LIP, 32), 0.002, at=(0, 0, 0), bevel=0.0002, bseg=1)
k.pivot("inside", parent="panel")
well, r, z = steps(MOUTH, 0.064, 0.56, 10, -SUNK)
with k.part("funnel", "silver", parent="inside", smooth=35) as p:
    p.lathe(well + [(0.064, -0.86), (0.0, -0.86)], axis="z", seg=84)
    facing(p, 1)
with k.part("ring", "ink_green", parent="inside", smooth=35) as p:
    m, h = (r[1] + r[2]) / 2 + 0.001, z[1]
    p.lathe([(m + 0.0062, h), (m + 0.0052, h + 0.0034), (m - 0.0052, h + 0.0034), (m - 0.0062, h)], axis="z", seg=96)

k.pivot("outside", parent="panel")
well, r, z = steps(OUT, 0.056, 0.42, 6, 0.0)
with k.part("outlet", "silver", parent="outside", smooth=35) as p:
    p.lathe([(q, -T - y) for q, y in well + [(0.056, -0.7), (0.0, -0.7)]], axis="z", seg=64)
    facing(p, -1)
with k.part("outlet_ring", "ink_green", parent="outside", smooth=35) as p:
    m, h = (r[1] + r[2]) / 2 + 0.001, -T - z[1]
    p.lathe([(m - 0.0050, h), (m - 0.0042, h - 0.003), (m + 0.0042, h - 0.003), (m + 0.0050, h)], axis="z", seg=72)

# ---------------------------------------------------------------------------
# what people call about. They stand in a row high above the computer in this
# file, and only shade themselves
# ---------------------------------------------------------------------------
ROW = 4.0
things = {}


def thing(name):
    k.pivot(name, at=(len(things) - 3.0, ROW, 0))
    things[name] = []

    def part(p, look, smooth=40, pivot=(0, 0, 0)):
        things[name].append(p)
        return k.part(p, look, parent=name, smooth=smooth, pivot=pivot)

    return part


def check(p, at, size, h, back=False):
    """A tick: two strokes that meet (`back`: for somebody who looks from behind)."""
    w = 0.105
    way = [Vector(q) for q in ((-0.42, 0.02), (-0.12, -0.30), (0.46, 0.34))]
    d1, d2 = (way[1] - way[0]).normalized(), (way[2] - way[1]).normalized()
    n1, n2 = Vector((-d1.y, d1.x)), Vector((-d2.y, d2.x))
    mid = (n1 + n2).normalized() / math.cos(n1.angle(n2) / 2)
    pts = [way[0] - n1 * w, way[1] - mid * w, way[2] - n2 * w, way[2] + n2 * w, way[1] + mid * w, way[0] + n1 * w]
    line = [(-q.x * size, q.y * size) for q in reversed(pts)] if back else [(q.x * size, q.y * size) for q in pts]
    p.plate(fillet(line, size * 0.05, 2), h, at=at, bevel=min(0.0012, h / 3), bseg=1)


# a padlock: a body of brushed metal, and a bow that jumps up and swings out
part = thing("lock")
BOW = 0.058
with part("lock_body", "silver") as p:
    p.box((0.2, 0.152, 0.07), (0, -0.052, 0), r=0.024, seg=4)
    p.cyl(0.031, 0.008, (0, -0.05, 0.036), axis="z", bevel=0.0025, seg=28)
    for s in (-1, 1):
        p.cyl(0.0205, 0.006, (s * BOW, 0.0245, 0), axis="y", bevel=0.002, seg=20)
with part("lock_hole", "coal") as p:
    p.cyl(0.0092, 0.003, (0, -0.044, 0.0398), axis="z", bevel=0, seg=16)
    p.plate([(-0.0034, 0.006), (-0.0058, -0.022), (0.0058, -0.022), (0.0034, 0.006)], 0.003, at=(0, -0.046, 0.0398), bevel=0.0002, bseg=1)
with part("lock_bow", "nickel", 60, pivot=(-BOW, 0.024, 0)) as p:
    arc = [(BOW * math.cos(a) + BOW, 0.044 + BOW * 1.06 * math.sin(a), 0) for a in (math.radians(180 - 15 * i) for i in range(13))]
    p.tube([(0, -0.032, 0), (0, 0.008, 0), *arc, (2 * BOW, 0.008, 0), (2 * BOW, -0.014, 0)], 0.0138, seg=12, samples=34)

# a token that shows a number to sign in with
part = thing("token")
with part("token_body", "slate") as p:
    p.plate(rrect(0.158, 0.256, 0.052, 7), 0.04, bevel=0.0125, bseg=4, holes=[circle(0.0125, 20, (0, 0.101))])
with part("token_loop", "nickel", 60) as p:
    p.ring(0.034, 0.0042, (0, 0.133, 0.0), axis="z", seg=30, rseg=7, rot=(0, 72, 0))
with part("token_frame", "silver") as p:
    p.plate(rrect(0.132, 0.104, 0.013, 4), 0.005, at=(0, 0.018, 0.0205), bevel=0.0018, bseg=1, holes=[rrect(0.116, 0.088, 0.007, 3)])
    p.cyl(0.0235, 0.009, (0, -0.079, 0.0215), axis="z", bevel=0.003, seg=28)
    # its number, on the back
    p.plate(rrect(0.104, 0.05, 0.008, 3), 0.004, at=(0, 0.004, -0.0202), bevel=0.0012, bseg=1)
    for i in range(9):
        p.box((0.0032 + 0.0036 * (i * 5 % 3 == 0), 0.024, 0.0014), (-0.034 + 0.0085 * i, 0.004, -0.0226), r=0, tone=0.25)
with part("token_face", "body") as p:
    p.sheet(0.118, 0.09, (0, 0.018, 0.0212))
with part("token_bad", "coal") as p:
    for j in (0, 1):
        for i in range(3):
            p.box((0.021, 0.0062, 0.0022), ((i - 1) * 0.034, 0.037 - 0.038 * j, 0.0216), r=0.0008, seg=1)
with part("token_good", "coal") as p:
    for j, row in enumerate(("482", "913")):
        p.text(row, 0.0485, 0.0022, (0, 0.038 - 0.04 * j, 0.0216), bevel=0, narrow=True, res=2, spacing=1.16)
with part("token_light", "coal") as p:
    p.cyl(0.0062, 0.003, (0, -0.079, 0.0265), axis="z", bevel=0.0008, seg=16)

# a spreadsheet: cells that have come loose, and the same ones in their columns
part = thing("sheet")
PW, PH, EAR = 0.212, 0.268, 0.05
with part("sheet_page", "porcelain") as p:
    page = [(-PW / 2, -PH / 2), (PW / 2, -PH / 2), (PW / 2, PH / 2 - EAR), (PW / 2 - EAR, PH / 2), (-PW / 2, PH / 2)]
    p.plate(fillet(page, (0.012, 0.012, 0.003, 0.003, 0.012), 4), 0.011, bevel=0.0028, bseg=1)
    ear = [(PW / 2 - EAR, PH / 2), (PW / 2 - EAR, PH / 2 - EAR), (PW / 2, PH / 2 - EAR)]
    p.plate(fillet(ear, (0.001, 0.008, 0.001), 3), 0.005, at=(0, 0, 0.0078), bevel=0.0012, bseg=1, tone=0.74)
CW, CH = 0.05, 0.0245
cells = [(i, j) for j in range(5) for i in range(3) if not (i == 2 and j == 0) and not (j >= 3 and i == 0)]
rng = random.Random(11)
with part("sheet_bad", "slate") as p:
    for i, j in cells:
        x, y = (i - 1) * 0.0585 + rng.uniform(-0.017, 0.017), 0.082 - j * 0.0345 + rng.uniform(-0.013, 0.013)
        p.box((CW * rng.uniform(0.62, 1.05), CH, 0.0075), (x, y, 0.012 + rng.uniform(0.0, 0.014)), r=0, rot=(rng.uniform(-9, 9), rng.uniform(-9, 9), rng.uniform(-24, 24)), tone=0.6 if j == 0 else 1.0)
with part("sheet_good", "slate") as p:
    for i, j in cells:
        p.box((CW, CH, 0.006), ((i - 1) * 0.0585, 0.082 - j * 0.0345, 0.0084), r=0, tone=0.6 if j == 0 else 1.0)
with part("sheet_tile", "slate") as p:
    p.plate(rrect(0.118, 0.118, 0.018, 4), 0.026, at=(-0.076, -0.076, 0.016), bevel=0.005, bseg=2)
with part("sheet_x", "porcelain") as p:
    for s in (-1, 1):
        p.box((0.0175, 0.078, 0.005), (-0.076, -0.076, 0.0305), r=0.001, seg=1, rot=(0, 0, s * 33))

# a network cable: in a knot, and wound up with a strap round it
part = thing("cable")


def plug(p, at, rot):
    """The clear plug at an end: body, latch, contacts, and the boot behind it. It points along its own +y."""
    m = Matrix.Translation(Vector(at)) @ Euler([math.radians(a) for a in rot]).to_matrix().to_4x4()

    def put(size, c, r, tone):
        p.box(size, tuple(m @ Vector(c)), r=r, seg=1, rot=rot, tone=tone)

    put((0.031, 0.047, 0.024), (0, 0.04, 0), 0.0024, 1.0)
    put((0.012, 0.036, 0.004), (0, 0.032, -0.0165), 0.001, 0.86)
    for i in range(4):
        put((0.0034, 0.017, 0.0014), ((i - 1.5) * 0.0068, 0.052, 0.0122), 0, 0.28)
    put((0.023, 0.03, 0.019), (0, 0.004, 0), 0.004, 0.3)


def tail(way, at, rot, first):
    """From the bundle to the back of a plug."""
    m = Euler([math.radians(a) for a in rot]).to_matrix()
    back, before = Vector(at) + m @ Vector((0, -0.01, 0)), Vector(at) + m @ Vector((0, -0.055, 0))
    return [back, before, *way] if first else [*way, before, back]


def tangle(n=210):
    """Round and round without a plan."""
    out = []
    for i in range(n):
        a = 2 * math.pi * 1.36 * i / (n - 1)
        q = Vector((math.sin(3.1 * a + 0.4) + 0.36 * math.sin(7.3 * a), math.sin(4.2 * a + 1.9) + 0.32 * math.sin(6.1 * a + 0.8), 0.72 * math.sin(5.3 * a + 0.6)))
        out.append(q * 0.086 / max(0.62, q.length ** 0.45))
    return out


def coil(n=150, turns=5):
    out = []
    for i in range(n):
        t = i / (n - 1)
        a = math.radians(-112) - t * (2 * math.pi * turns - math.radians(44))
        rad = 0.099 + 0.0085 * math.sin(2.3 * t * turns + 0.6)
        out.append(Vector((rad * math.cos(a), 0.018 + rad * math.sin(a), 0.0155 * math.sin(2 * math.pi * t * 1.45 + 0.5) + 0.004 * ((t * turns) % 3 - 1))))
    return out


loose = [((-0.115, -0.105, 0.03), (0, 0, 128)), ((0.125, 0.088, 0.045), (0, 0, -52))]
tidy = [((-0.026, -0.125, 0.018), (0, 0, 180)), ((0.026, -0.112, -0.012), (0, 0, 180))]
for name, way, ends in (("bad", tangle(), loose), ("good", coil(), tidy)):
    with part(f"cable_{name}", "coal", 60) as p:
        p.tube(tail(tail(way, *ends[0], True), *ends[1], False), 0.0088, seg=7, samples=230)
    with part(f"cable_{name}_plugs", "porcelain") as p:
        for at, rot in ends:
            plug(p, at, rot)
with part("cable_strap", "ink_green") as p:
    p.lathe([(0.0335, -0.014), (0.0345, -0.0125), (0.0345, 0.0125), (0.0335, 0.014), (0.030, 0.0125), (0.030, -0.0125), (0.0335, -0.014)], at=(0, 0.118, 0.0), axis="x", seg=26)

# three waves and the point they come from; one of them is broken
part = thing("wifi")
LOW = -0.086


def wave(p, R, a0, a1, off=(0, 0, 0), rot=0.0, whole=(True, True), wide=0.031):
    """A piece of a ring between two angles (degrees from straight up), its ends round, or snapped off."""
    def on(r, a):
        a = math.radians(a)
        return Vector((r * math.sin(a), r * math.cos(a)))

    def end(a, s, round_end):
        if not round_end:
            return [on(R + 0.004, a + s * 3.4)]
        u, v = on(1, a), on(1, a + 90)
        return [on(R, a) + (u * math.cos(w) + v * math.sin(w)) * s * wide / 2 for w in (math.pi * i / 6 for i in range(1, 6))]

    n = max(6, int((a1 - a0) / 6))
    outline = [on(R + wide / 2, a0 + (a1 - a0) * i / n) for i in range(n + 1)] + end(a1, 1, whole[1])
    outline += [on(R - wide / 2, a1 + (a0 - a1) * i / n) for i in range(n + 1)] + end(a0, -1, whole[0])
    c = on(R, (a0 + a1) / 2)
    m = Matrix.Rotation(math.radians(rot), 2)
    pts = [m @ (q - c) + c + Vector((off[0], off[1] + LOW)) for q in outline]
    p.plate([(q.x, q.y) for q in reversed(pts)], 0.034, at=(0, 0, off[2]), bevel=0.0055, bseg=2)


with part("wifi_bad", "silver") as p:
    wave(p, 0.06, -45, 45)
    wave(p, 0.113, -45, 45, (0.004, -0.004, 0.006), -13)
    wave(p, 0.166, -45, 2, (-0.004, 0.002, 0), 0, (True, False))
    wave(p, 0.166, 9, 45, (0.022, -0.020, 0.018), -27, (False, True))
with part("wifi_good", "silver") as p:
    for q in (0.06, 0.113, 0.166):
        wave(p, q, -45, 45)
with part("wifi_dot", "slate") as p:
    p.cyl(0.0205, 0.036, (0, LOW + 0.004, 0), axis="z", bevel=0.007, seg=28, bseg=3)

# a window that says that something went wrong
part = thing("window")
WW, WH = 0.286, 0.2
ICON = (-0.078, -0.010)
with part("window_body", "porcelain") as p:
    p.plate(rrect(WW, WH, 0.017, 5), 0.022, bevel=0.0045, bseg=2)
    for i in range(3):
        p.cyl(0.0056, 0.003, (WW / 2 - 0.024 - 0.0185 * i, WH / 2 - 0.0235, 0.0148), axis="z", bevel=0, seg=14)
with part("window_bar", "slate") as p:
    x, lo, hi = WW / 2 - 0.004, WH / 2 - 0.043, WH / 2 - 0.004
    p.plate(fillet([(-x, lo), (x, lo), (x, hi), (-x, hi)], (0, 0, 0.014, 0.014), 4), 0.028, at=(0, 0, 0), bevel=0.0012, bseg=1)
with part("window_text", "grey") as p:
    for y, w0 in ((0.008, 0.118), (-0.017, 0.088)):
        p.box((w0, 0.0118, 0.0045), (-0.012 + w0 / 2, y, 0.0125), r=0.0016, seg=1)
    p.plate(rrect(0.076, 0.029, 0.009, 3), 0.006, at=(0.086, -0.066, 0.0125), bevel=0.0015, bseg=1, tone=0.55)
with part("window_icon", "slate") as p:
    p.cyl(0.0375, 0.013, (*ICON, 0.0155), axis="z", bevel=0.0032, seg=36)
with part("window_bad", "porcelain") as p:
    for s in (-1, 1):
        p.box((0.0088, 0.041, 0.005), (*ICON, 0.0232), r=0.0012, seg=1, rot=(0, 0, s * 45))
with part("window_good", "porcelain") as p:
    check(p, (ICON[0] - 0.001, ICON[1], 0.0232), 0.05, 0.005)

part = thing("badge")
with part("badge_coin", "ink_green") as p:
    p.cyl(0.043, 0.015, (0, 0, 0), axis="z", bevel=0.0035, seg=40)
with part("badge_tick", "porcelain") as p:
    check(p, (-0.001, 0, 0.0088), 0.056, 0.005)
    check(p, (0.001, 0, -0.0088), 0.056, 0.005, back=True)

if __name__ == "__main__":
    k.export(rays=36, dist=0.12, apart=[["funnel", "ring"], ["outlet", "outlet_ring"], *things.values()], skip=("vents", "hit_hole", "token_face"))
