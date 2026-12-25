"""
Karbon Digital: a typesetting machine that puts an invoice right.

  blender --background --factory-startup --python assets-src/blender/stage/build_karbon.py

An oversized invoice stands on the machine's leaning bed, cut into a strip for
every row. Its amounts are set in type: wooden sorts in steel sticks. A comb on
the right takes hold of all of them at once, pulls them off the page, lifts
them one row and pushes them home (src/lib/stage/scenes/karbon.ts).

  bed          where the page's lower edge is: x across the page (0 its middle), y up along it, z out of it
    strip_0..6   header, four rows, the total, the foot; each about its own middle
    value_0..3   the amounts, about their right edge, in their right rows; digits_0..3
    sum          the total's stick; sort_0..3 turn over, their backs are green (back_0..3)
    comb         built with its bar at x = 0; its fingers' tips are at -TIP
    carriage     moves up and down with it; rack
    pinion, wheel   the gears it is driven by
    stamp        about its hinge, lying on the page
  lever        about its axle (x), standing upright
  support_0..2  pages in a rack beside it
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit, fillet, rrect  # noqa: E402

k = Kit("karbon")
LEAN = 20
BED = (-0.1, 0.35, 0.2)
P = 0.15
W = 1.0
# heights of the strips from the foot up, and their middles
FOOT, HEAD = 0.16, 0.2
ROW = [FOOT + P * (4.5 - i) for i in range(5)]  # four rows and the total: 0.835 ... 0.235
TALL = FOOT + 5 * P + HEAD
RIGHT = 0.44  # the amounts' right edge
SORT = (0.076, 0.108, 0.05)
STEP = 0.081
OUT = 0.036  # the middle of a sort is this far in front of the page
VALUES = ["260", "456", "355", "114"]
TOTAL = "1185"
TIP = 0.124

k.pivot("bed", BED, rot=(-LEAN, 0, 0), page=[W, TALL], pitch=P, right=RIGHT, tip=TIP)

# ---------------------------------------------------------------------------
# the frame: two cast sides, a bed of boards between two columns, an arch over it
# ---------------------------------------------------------------------------
SIDES = (-0.775, 0.815)
with k.part("sides", "coal", smooth=40) as p:
    # (z and y: the front leg follows the bed's back)
    out = [(0.42, 0.0), (0.42, 0.035), (0.33, 0.065), (0.255, 0.15), (-0.135, 1.19), (-0.235, 1.19), (-0.45, 0.15), (-0.5, 0.065), (-0.59, 0.035), (-0.59, 0.0),
           (-0.41, 0.0), (-0.34, 0.075), (-0.29, 0.24), (0.13, 0.24), (0.18, 0.075), (0.23, 0.0)]
    out = fillet(out, [0.01, 0.02, 0.05, 0.1, 0.03, 0.03, 0.1, 0.05, 0.02, 0.01, 0.01, 0.06, 0.07, 0.07, 0.06, 0.01], 4)
    hole = fillet([(0.085, 0.335), (-0.14, 0.93), (-0.195, 0.93), (-0.3, 0.42), (-0.29, 0.335)], [0.05, 0.03, 0.03, 0.05, 0.05], 4)
    for x in SIDES:
        p.plate([(-z, y) for z, y in out], 0.045, (x, 0, 0), axis="z", bevel=0.01, holes=[[(-z, y) for z, y in reversed(hole)]], rot=(0, 90, 0))
with k.part("ties", "nickel", smooth=60) as p:
    for z, y in ((0.165, 0.17), (-0.37, 0.17), (-0.205, 1.1)):
        p.cyl(0.017, SIDES[1] - SIDES[0], ((SIDES[0] + SIDES[1]) / 2, y, z), axis="x", bevel=0.003, seg=16)
        for s, x in zip((-1, 1), SIDES):
            p.cyl(0.036, 0.026, (x + s * 0.032, y, z), axis="x", bevel=0.007, seg=6)

L, R = -0.6, 0.84
MID = (L + R) / 2
with k.part("board", "own", parent="bed", smooth=40) as p:
    # four boards side by side, a hair apart
    n = 4
    wide = (R - L - 0.05) / n
    for i in range(n):
        p.box((wide - 0.004, 1.235, 0.04), (L + 0.025 + wide * (i + 0.5), 0.558, -0.055), r=0.007, seg=2, tone=(1.0, 0.94, 1.0, 0.92)[i])
with k.part("frame", "coal", parent="bed", smooth=40) as p:
    for x in (L, R):
        p.box((0.07, 1.36, 0.1), (x, 0.56, -0.045), r=0.014, seg=3)
    # the arch
    arch = [(L - 0.07, 1.165), (R + 0.07, 1.165), (R + 0.07, 1.235)]
    arch += [(MID + (R - L + 0.14) / 2 * math.cos(a), 1.235 + 0.09 * math.sin(a)) for a in [math.pi * i / 22 for i in range(1, 22)]]
    arch += [(L - 0.07, 1.235)]
    hole = rrect(0.94, 0.042, 0.02, 5, (MID, 1.236))
    p.plate(arch, 0.085, (0, 0, -0.045), axis="z", bevel=0.012, holes=[list(reversed(hole))])
    # the shelf the page stands on
    p.box((R - L + 0.12, 0.05, 0.17), (MID, -0.052, 0.0), r=0.014, seg=3)
    p.box((R - L + 0.04, 0.03, 0.022), (MID, -0.018, 0.076), r=0.008, seg=2)
with k.part("bolts", "nickel", parent="bed", smooth=50) as p:
    for x in (L, R):
        for y in (1.2, 1.1):
            p.cyl(0.021, 0.016, (x, y, 0.01), axis="z", bevel=0.004, seg=6)
    for x in (L + 0.12, MID, R - 0.12):
        p.cyl(0.014, 0.012, (x, -0.052, 0.09), axis="z", bevel=0.003, seg=16)

# ---------------------------------------------------------------------------
# the page: a copy behind it, and a strip for every row
# ---------------------------------------------------------------------------
for i, (dx, dy, turn, z) in enumerate(((0.012, 0.012, -1.5, -0.026), (-0.012, 0.006, 1.1, -0.018))):
    with k.part(f"copy_{i}", "own", pivot=(dx, TALL / 2 + dy, z), parent="bed", smooth=30) as p:
        p.box((W + 0.014, TALL + 0.012, 0.005), rot=(0, 0, turn), r=0.002, seg=1)
heights = [HEAD] + [P] * 5 + [FOOT]
top = TALL
for i, h in enumerate(heights):
    mid = top - h / 2

    def curl(u, v, x, y, i=i):
        # paper that has been handled: its corners come off the bed a little
        c = max(0.0, abs(x) - 0.4) / 0.1
        return (x, y, 0.006 * c * c * (1 if i in (0, 2, 5) else 0.45) + 0.0016 * math.sin(x * 9 + i * 1.7))

    with k.part(f"strip_{i}", "own", pivot=(0, mid, 0), parent="bed", smooth=40, top=1 - top / TALL, bottom=1 - (top - h) / TALL) as p:
        p.sheet(W, h - 0.004, nx=22, ny=2, bend=curl, thick=0.009)
    top -= h

# ---------------------------------------------------------------------------
# the amounts
# ---------------------------------------------------------------------------


def stick(p, n, right):
    """The steel stick that holds n sorts, seen from its right end."""
    w = n * STEP + 0.01
    p.box((w, 0.009, 0.056), (right - w / 2 + 0.005, -SORT[1] / 2 - 0.0055, 0.002), r=0.003, seg=1)
    p.box((w, 0.07, 0.007), (right - w / 2 + 0.005, -0.02, -SORT[2] / 2 - 0.0045), r=0.002, seg=1)
    # the ear the comb takes hold of
    p.box((0.014, 0.05, 0.05), (right + 0.012, 0, 0.0), r=0.004, seg=2)


for i, value in enumerate(VALUES):
    with k.part(f"value_{i}", "own", pivot=(RIGHT, ROW[i], OUT), parent="bed", smooth=40) as p:
        for j, ch in enumerate(value):
            x = -(len(value) - 1 - j) * STEP - SORT[0] / 2 - 0.006
            p.box(SORT, (x, 0, 0), r=0.007, seg=2, tone=0.94 + 0.03 * ((i * 3 + j * 5) % 3))
    with k.part(f"digits_{i}", "own", pivot=(0, 0, SORT[2] / 2), parent=f"value_{i}", smooth=30) as p:
        for j, ch in enumerate(value):
            x = -(len(value) - 1 - j) * STEP - SORT[0] / 2 - 0.006
            p.text(ch, 0.094, 0.006, (x, 0, 0.001), bevel=0.0009, res=4)
    with k.part(f"stick_{i}", "nickel", parent=f"value_{i}", smooth=40) as p:
        stick(p, len(value), 0.0)
k.pivot("sum", (RIGHT, ROW[4], OUT), parent="bed")
with k.part("stick_4", "nickel", parent="sum", smooth=40) as p:
    stick(p, len(TOTAL), 0.0)
for j, ch in enumerate(TOTAL):
    x = -(len(TOTAL) - 1 - j) * STEP - SORT[0] / 2 - 0.006
    d = SORT[2]
    with k.part(f"sort_{j}", "own", pivot=(x, 0, 0), parent="sum", smooth=40) as p:
        p.box((SORT[0], SORT[1], d * 0.62), (0, 0, d * 0.19), r=0.006, seg=2)
    with k.part(f"face_{j}", "own", pivot=(0, 0, d / 2), parent=f"sort_{j}", smooth=30) as p:
        p.text(ch, 0.094, 0.006, (0, 0, 0.001), bevel=0.0009, res=4)
    with k.part(f"back_{j}", "own", parent=f"sort_{j}", smooth=40) as p:
        p.box((SORT[0], SORT[1], d * 0.4), (0, 0, -d * 0.3), r=0.006, seg=2)
    with k.part(f"green_{j}", "own", pivot=(0, 0, -d / 2), parent=f"sort_{j}", smooth=30) as p:
        # (upright once it has turned over)
        p.text(ch, 0.094, 0.006, (0, 0, -0.001), rot=(180, 0, 0), bevel=0.0009, res=4)

# ---------------------------------------------------------------------------
# the comb, its carriage and what drives it
# ---------------------------------------------------------------------------
GUIDE, FRONT = R, 0.082
with k.part("comb", "nickel", pivot=(0.79, 0, 0.05), parent="bed", smooth=40) as p:
    low, high = ROW[4] - 0.05, ROW[0] + 0.11
    p.box((0.032, high - low, 0.03), (0, (low + high) / 2, 0.0), r=0.006, seg=2)
    for y in ROW:
        p.box((TIP - 0.012, 0.02, 0.018), (-(TIP - 0.012) / 2 - 0.004, y, 0.0), r=0.004, seg=2)
        # two teeth close round the stick's ear
        for s in (-1, 1):
            p.box((0.034, 0.012, 0.03), (-TIP + 0.006, y + s * 0.034, 0.0), r=0.003, seg=1)
        p.box((0.012, 0.08, 0.026), (-TIP + 0.03, y, 0.0), r=0.003, seg=1)
        p.cyl(0.012, 0.012, (0, y, 0.018), axis="z", bevel=0.003, seg=14)
    for y in (0.56, 0.94):
        p.cyl(0.009, 0.31, (0.15, y, 0.0), axis="x", bevel=0.003, seg=12)
with k.part("carriage", "nickel", parent="bed", smooth=40) as p:
    for y in (0.56, 0.94):
        p.box((0.078, 0.092, 0.066), (GUIDE, y, FRONT - 0.018), r=0.012, seg=3)
        p.cyl(0.028, 0.016, (GUIDE, y, FRONT + 0.02), axis="z", bevel=0.005, seg=24)
        p.screw(0.013, (GUIDE, y, FRONT + 0.032), axis="z")
    # the rack
    p.box((0.024, 0.66, 0.026), (GUIDE + 0.03, 0.56, FRONT - 0.018), r=0.004, seg=1)
    pitch = 2 * math.pi * 0.05 / 10
    for i in range(20):
        p.box((0.018, pitch * 0.46, 0.024), (GUIDE + 0.048, 0.25 + pitch * i, FRONT - 0.018), r=0.003, seg=1)
with k.part("guide", "nickel", parent="bed", smooth=60) as p:
    p.cyl(0.014, 1.12, (GUIDE, 0.59, FRONT - 0.018), axis="y", bevel=0.003, seg=16)
    for y in (0.045, 1.135):
        p.box((0.06, 0.05, 0.075), (GUIDE, y, FRONT - 0.05), r=0.01, seg=2)
WHEEL, PINION = (GUIDE + 0.187, 0.268), (GUIDE + 0.107, 0.413)
with k.part("housing", "coal", parent="bed", smooth=40) as p:
    x, y = WHEEL
    p.cyl(0.15, 0.09, (x, y, -0.03), axis="z", bevel=0.016, seg=48, bseg=3)
    p.box((0.13, 0.13, 0.08), (GUIDE + 0.06, y, -0.035), r=0.014, seg=2)
    p.cyl(0.05, 0.06, (*PINION, -0.02), axis="z", bevel=0.01, seg=28)
    for a in range(6):
        p.screw(0.011, (x + 0.129 * math.cos(a * math.pi / 3 + 0.5), y + 0.129 * math.sin(a * math.pi / 3 + 0.5), 0.017), axis="z", tone=0.9)
with k.part("wheel", "bronze", pivot=(*WHEEL, 0.045), parent="bed", smooth=35) as p:
    p.gear(0.122, 23, 0.026, spokes=5, depth=0.021, hole=0.24)
with k.part("pinion", "nickel", pivot=(*PINION, 0.052), parent="bed", smooth=35) as p:
    p.gear(0.06, 10, 0.03, spokes=0, depth=0.021, hole=0.3)

# ---------------------------------------------------------------------------
# the lever
# ---------------------------------------------------------------------------
a = math.radians(LEAN)
HUB = (1.065, BED[1] + WHEEL[1] * math.cos(a), BED[2] - WHEEL[1] * math.sin(a))
with k.part("axle", "nickel", smooth=50) as p:
    p.cyl(0.026, 0.2, (HUB[0] - 0.08, HUB[1], HUB[2]), axis="x", bevel=0.004, seg=20)
    p.cyl(0.062, 0.03, (HUB[0] - 0.052, HUB[1], HUB[2]), axis="x", bevel=0.008, seg=32)
with k.part("lever", "nickel", pivot=HUB, smooth=50) as p:
    p.cyl(0.058, 0.046, axis="x", bevel=0.01, seg=36, bseg=3)
    p.screw(0.024, (0.026, 0, 0), axis="x")
    p.lathe([(0.0, 0.0), (0.027, 0.0), (0.026, 0.08), (0.0165, 0.36), (0.015, 0.45), (0.022, 0.462), (0.022, 0.474), (0.0, 0.476)], (0, 0.03, 0), seg=20)
with k.part("knob", "own", pivot=(0, 0.545, 0), parent="lever", smooth=60) as p:
    p.lathe([(0.0, -0.058), (0.016, -0.058), (0.021, -0.05), (0.042, -0.034), (0.056, -0.006), (0.056, 0.012), (0.042, 0.04), (0.021, 0.053), (0.0, 0.056)], seg=36, step=0.012)

# ---------------------------------------------------------------------------
# the stamp: it lies on the page here; at rest it is swung out to the left
# ---------------------------------------------------------------------------
REACH = 0.36
with k.part("post", "coal", parent="bed", smooth=40) as p:
    p.box((0.05, 0.19, 0.075), (L, 0.085, 0.03), r=0.012, seg=2)
with k.part("stamp", "nickel", pivot=(L, 0.085, 0.085), parent="bed", smooth=45) as p:
    p.cyl(0.017, 0.215, axis="y", bevel=0.004, seg=16)
    p.cyl(0.027, 0.055, axis="y", bevel=0.006, seg=20)
    p.box((REACH - 0.02, 0.03, 0.014), (REACH / 2, 0, 0.012), r=0.005, seg=2)
    p.cyl(0.03, 0.05, (REACH, 0, 0.006), axis="z", bevel=0.006, seg=24)
    p.cyl(0.078, 0.022, (REACH, 0, -0.024), axis="z", bevel=0.005, seg=40)
with k.part("grip", "own", pivot=(REACH, 0, 0.03), parent="stamp", smooth=60) as p:
    p.lathe([(0.0, 0.0), (0.026, 0.0), (0.024, 0.012), (0.015, 0.03), (0.017, 0.05), (0.034, 0.075), (0.036, 0.092), (0.024, 0.112), (0.0, 0.118)], axis="z", seg=32)
with k.part("rubber", "own", pivot=(REACH, 0, -0.041), parent="stamp", smooth=40) as p:
    p.cyl(0.074, 0.016, axis="z", bevel=0.004, seg=40)

# ---------------------------------------------------------------------------
# more pages, in a rack beside it
# ---------------------------------------------------------------------------
RACK = (-1.135, 0.0, 0.05)
with k.part("rack", "coal", pivot=RACK, smooth=40) as p:
    p.box((0.4, 0.032, 0.36), (0, 0.022, 0), r=0.012, seg=3)
    for z in (0.13, 0.03, -0.07, -0.165):
        # a bent wire between every two pages
        p.tube([(-0.15, 0.03, z), (-0.15, 0.2, z - 0.045), (-0.13, 0.225, z - 0.052), (0.13, 0.225, z - 0.052), (0.15, 0.2, z - 0.045), (0.15, 0.03, z)], 0.0075, seg=8, samples=26)
for i, (dx, dy, dz, w, h, yaw) in enumerate(((-0.012, 0.0, 0.082, 0.35, 0.44, 0), (0.02, 0.0, -0.018, 0.36, 0.56, -2), (-0.006, 0.0, -0.115, 0.37, 0.68, 1.5))):
    k.pivot(f"page_{i}", (RACK[0] + dx, 0.042, RACK[2] + dz), rot=(-15, yaw, 0))
    with k.part(f"support_{i}", "own", pivot=(0, h / 2, 0), parent=f"page_{i}", smooth=40) as p:
        p.sheet(w, h, nx=8, ny=8, bend=lambda u, v, x, y, h=h: (x, y, -0.035 * max(0.0, v - 0.3) ** 2 + 0.004 * math.sin(x * 14)), thick=0.005)

values = [f"{n}_{i}" for n in ("value", "digits", "stick") for i in range(4)]
total = ["stick_4"] + [f"{n}_{j}" for n in ("sort", "face", "back", "green") for j in range(4)]
k.export(rays=26, dist=0.2, strength=1.0,
         skip=[f"{n}_{j}" for n in ("face", "green") for j in range(4)] + [f"digits_{i}" for i in range(4)],
         apart=[[n for n in values if not n.startswith("digits")], [n for n in total if n[:4] not in ("face", "gree")], ["comb"], ["stamp", "grip", "rubber"], ["lever", "knob"]])
