"""
This website: one drawing taken apart. The homepage's glass of iced matcha
stands in a row of frames, and every frame holds one of the layers a browser
draws it with. They slide on four rods that run toward the visitor's eye, so
from the front they are one finished picture.

  blender --background --factory-startup --python assets-src/blender/stage/build_website.py

  g_wall, g_rim            the tumbler's outside, and the ring round its mouth
  g_milk, g_tea, g_top     what is in it: milk below, matcha above, and its surface
  g_ice, g_straw, g_bend   what stands out of it
  m_glass, m_flat          the same glass as a modeller sees it, with few enough faces to count
  i_ice                    its ice with sharp edges, for the pen
  t_glass                  the plain shape the pointer meets
  frame                    one frame, in the plane where the picture is life-size (z = 0); extras: size, foot
  label                    a name plate on top of a frame, seen edge-on from the front
  finder                   what a camera shows in its viewfinder
  lamp, bulb               a picture lamp, pivot on the frame's top bar
  base, scale, foot, leg   what it stands on (the leg is one metre long)
  hit_layer, hit_lamp      catch the pointer

All of the glass has its pivot at the middle of its foot.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh  # noqa: E402
import lib  # noqa: E402
from kit import Kit, rrect  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

UP = Matrix.Rotation(-math.pi / 2, 4, "X")
# a frame: its size, where its lower edge is, and where the glass stands in it
W, H, Y0 = 0.84, 1.17, 0.36
STAND = Y0 + 0.07
Y1 = Y0 + H
BAR = 0.013

# the glass: drawn at 0.737 of its height on the homepage, then made GROW times larger
S, GROW = 0.737, 1.10
TALL = 0.95 * S
LEVEL = 0.535


def outer(y):
    return S * (0.257 + (y / S - 0.04) * 0.043 / 0.91)


def inner(y):
    return S * (0.247 + (y / S - 0.115) * 0.042 / 0.835) - 0.004


def blend(a):
    """Where the milk ends and the matcha begins, round the glass."""
    return 0.275 + 0.034 * math.sin(2 * a + 0.7) + 0.018 * math.sin(5 * a + 2.0)


def band(low, high, seg=72, rows=8):
    """The wall of the drink between two heights, which may change round the glass."""
    bm = bmesh.new()
    grid = []
    for j in range(rows + 1):
        row = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            y0, y1 = low(a), high(a)
            y = y0 + (y1 - y0) * j / rows
            r = inner(y)
            row.append(bm.verts.new((r * math.cos(a), y, -r * math.sin(a))))
        grid.append(row)
    for j in range(rows):
        for i in range(seg):
            k = (i + 1) % seg
            bm.faces.new((grid[j][i], grid[j][k], grid[j + 1][k], grid[j + 1][i]))
    return bm


def cut(p, y):
    """Keep what is above the drink of the last piece."""
    bm = p.pieces[-1][0]
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, y, 0), plane_no=(0, 1, 0), clear_inner=True)


def grow(p):
    for piece in p.pieces:
        lib.xform(piece[0], Matrix.Scale(GROW, 4))


ICE = [((0.085, LEVEL + 0.012, 0.075), 0.128, (14, 28, 9)), ((-0.088, LEVEL + 0.018, 0.045), 0.120, (-12, 64, 16)), ((0.004, LEVEL + 0.022, -0.090), 0.124, (18, 12, -14))]
STRAW = [(-0.045, LEVEL - 0.01, 0.02), (-0.020, 0.66, 0.03), (0.002, 0.775, 0.04), (0.020, 0.825, 0.047), (0.060, 0.858, 0.056), (0.135, 0.882, 0.070)]

k = Kit("website")

# ---------------------------------------------------------------------------
# the glass
# ---------------------------------------------------------------------------
WALL = [(0.0, 0.0), (0.165, 0.0), (0.179, 0.004), (0.187, 0.016)]
with k.part("g_wall", "own", smooth=50) as p:
    p.lathe(WALL + lib.densify([(outer(0.03), 0.03), (outer(TALL), TALL)], 0.035), seg=96)
    grow(p)
with k.part("g_rim", "own", smooth=60) as p:
    p.ring(outer(TALL) - 0.003, 0.0036, (0, TALL, 0), seg=96, rseg=8)
    grow(p)
with k.part("g_milk", "own", smooth=50) as p:
    p.lathe([(0.0, 0.079), (0.10, 0.079), (inner(0.082), 0.082)], seg=72)
    p.add(band(lambda a: 0.082, blend))
    grow(p)
with k.part("g_tea", "own", smooth=50) as p:
    p.add(band(blend, lambda a: LEVEL))
    grow(p)
with k.part("g_top", "own") as p:
    p.lathe([(inner(LEVEL) * i / 8, LEVEL) for i in range(9)], seg=72)
    grow(p)
with k.part("g_ice", "own", smooth=60) as p:
    for at, size, rot in ICE:
        p.box((size, size, size), at, r=0.013, seg=3, rot=rot)
        cut(p, LEVEL)
    grow(p)
with k.part("g_straw", "own", smooth=50) as p:
    pts = lib.catmull([Vector(q) for q in STRAW], 40)
    p.tube(pts, 0.0138, seg=20, smooth=False)
    grow(p)
with k.part("g_bend", "own", smooth=50) as p:
    for i in range(6):
        q = pts[21 + int(i * 1.6)]
        d = (pts[22 + int(i * 1.6)] - q).normalized()
        p.ring(0.0140, 0.0024, at=q, axis=tuple(d), seg=20, rseg=6, tone=0.85)
    grow(p)

with k.part("m_glass", "own", smooth=50) as p:
    rows = [(0.0, 0.0), (0.10, 0.0), (0.179, 0.004), (outer(0.03), 0.03)] + [(outer(y), y) for y in (0.12, 0.22, 0.32, 0.42, 0.52, 0.61, TALL)]
    p.lathe(rows, seg=24)
    p.tube(lib.catmull([Vector(q) for q in STRAW], 13), 0.0138, seg=8, smooth=False)
    grow(p)
# (what is flat in it only needs its outline)
with k.part("m_flat", "own", smooth=50) as p:
    p.lathe([(0.0, LEVEL), (inner(LEVEL), LEVEL)], seg=24)
    for at, size, rot in ICE:
        p.box((size, size, size), at, r=0.013, seg=1, rot=rot)
        cut(p, LEVEL)
    grow(p)
# (and as a pen would draw them)
with k.part("i_ice", "own") as p:
    for at, size, rot in ICE:
        p.box((size * 0.985,) * 3, at, r=0, rot=rot)
        cut(p, LEVEL)
    grow(p)
with k.part("t_glass", "own") as p:
    p.cyl(outer(TALL) + 0.008, TALL + 0.02, (0, TALL / 2, 0), bevel=0, seg=16)
    grow(p)

# ---------------------------------------------------------------------------
# a frame, and what is on it
# ---------------------------------------------------------------------------
MID = Y0 + H / 2
with k.part("frame", "own", size=[W, H], foot=Y0, stand=STAND, rod=[W / 2 - BAR / 2, Y0 + BAR / 2, Y1 - BAR / 2]) as p:
    p.plate(rrect(W, H, 0.02, 4), BAR, (0, MID, 0), holes=[list(reversed(rrect(W - 2 * BAR, H - 2 * BAR, 0.006, 2)))], bevel=0.003, bseg=1)
    for x in (-1, 1):
        for y in (Y0 + BAR / 2, Y1 - BAR / 2):
            p.cyl(0.0125, 0.050, (x * (W / 2 - BAR / 2), y, 0), axis="z", bevel=0.002, seg=20, bseg=1, tone="graphite")

LW, LH = 0.27, 0.092
with k.part("label", "own", pivot=(0, Y1 + LH / 2, 0), size=[LW, LH]) as p:
    p.sheet(LW, LH, (0, 0, -LW / 2 + 0.006), rot=(0, 90, 0), thick=0.008)

with k.part("finder", "graphite") as p:
    iw, ih, d, t = W / 2 - 0.07, H / 2 - 0.07, 0.10, 0.0085
    for x in (-1, 1):
        for y in (-1, 1):
            p.box((d, t, 0.006), (x * (iw - d / 2), MID + y * ih, 0), r=0)
            p.box((t, d, 0.006), (x * iw, MID + y * (ih - d / 2), 0), r=0)
    p.cyl(0.014, 0.006, (iw - 0.03, MID + ih - 0.034, 0), axis="z", bevel=0, seg=20, tone="green")

# ---------------------------------------------------------------------------
# the lamp: a shade along the top of the frame, on a bent arm
# ---------------------------------------------------------------------------
with k.part("lamp", "graphite", pivot=(0, Y1, 0)) as p:
    p.box((0.056, 0.034, 0.040), (0, 0.004, 0), r=0.004, seg=1)
    p.tube([(0, 0.016, 0.004), (0, 0.066, 0.030), (0, 0.092, 0.090), (0, 0.082, 0.150)], 0.0062, seg=10, samples=16)
    R0, R1, N = 0.044, 0.040, 14
    arc = [math.radians(-20 + 220 * i / N) for i in range(N + 1)]
    shell = [(R0 * math.cos(a), R0 * math.sin(a)) for a in arc] + [(R1 * math.cos(a), R1 * math.sin(a)) for a in reversed(arc)]
    # the plate stands in the x y plane; its axis becomes x
    side = Matrix.Rotation(math.radians(-90), 4, "Y")
    for w, outline in ((0.27, shell),):
        p.plate(outline, w, (0, 0, 0), bevel=0.0, bseg=0)
        bm = p.pieces[-1][0]
        lib.xform(bm, Matrix.Translation((0, 0.062, 0.158)) @ side)
    lid = [(R0 * math.cos(a), R0 * math.sin(a)) for a in arc]
    for x in (-1, 1):
        p.plate(lid, 0.005, (0, 0, 0), bevel=0.0, bseg=0)
        lib.xform(p.pieces[-1][0], Matrix.Translation((x * 0.1365, 0.062, 0.158)) @ side)
with k.part("bulb", "own", pivot=(0, 0, 0), parent="lamp") as p:
    p.cyl(0.016, 0.25, (0, 0.056, 0.158), axis="x", bevel=0.004, seg=18, bseg=1)

# ---------------------------------------------------------------------------
# what it stands on
# ---------------------------------------------------------------------------
LONG, WIDE = 2.38, 0.66
with k.part("base", "white", top=0.058) as p:
    p.plate(rrect(WIDE, LONG, 0.07, 6), 0.046, (0, 0.035, 0), axis="y", bevel=0.007, bseg=2)
    for z in (-0.92, 0.92):
        p.box((WIDE - 0.10, 0.014, 0.12), (0, 0.007, z), r=0.003, seg=1, tone="graphite")
with k.part("scale", "graphite") as p:
    for i in range(45):
        d = 0.075 if i % 11 == 0 else 0.032
        p.box((d, 0.003, 0.0055), (WIDE / 2 - 0.035 - d / 2, 0.0590, -1.1 + i * 0.05), r=0)
with k.part("foot", "graphite") as p:
    p.box((1.06, 0.022, 0.044), (0, 0.0, 0), r=0.004, seg=1)
with k.part("leg", "graphite", smooth=50) as p:
    p.cyl(0.0085, 1.0, (0, 0.5, 0), bevel=0, seg=16)

# what the pointer meets
with k.part("hit_layer", "stand") as p:
    p.box((W, H, 0.05), (0, MID, 0), r=0)
    p.cyl(outer(TALL) * GROW, 0.90, (0, STAND + 0.45, 0), bevel=0, seg=14)
    p.box((0.05, LH + 0.02, LW), (0, Y1 + LH / 2, -LW / 2), r=0)
with k.part("hit_lamp", "stand", pivot=(0, 0, 0), parent="lamp") as p:
    p.box((0.34, 0.18, 0.24), (0, 0.055, 0.12), r=0)

k.export(
    dist=0.12,
    floor=False,
    apart=[
        ("g_wall",), ("g_rim",), ("g_milk", "g_tea", "g_top", "g_ice", "g_straw", "g_bend"), ("m_glass", "m_flat"), ("i_ice",), ("t_glass",),
        ("frame",), ("label",), ("finder",), ("lamp",), ("bulb",), ("foot",), ("leg",),
    ],
)
