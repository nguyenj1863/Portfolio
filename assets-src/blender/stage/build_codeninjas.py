"""
Code Ninjas: a small mechanical classroom. A chalkboard with a machine that
holds the chalk, three school desks, and on each of them something a student
made: a car, a rocket, a robot.

  blender --background --factory-startup --python assets-src/blender/stage/build_codeninjas.py

One shaft runs through all three desks. A belt from the chalkboard turns it once,
and each toy follows a cam of its own: a drum with a groove pushes the car, two
discs lift the rocket and the robot's arm. The cams are cut from the same
functions that move the toys at runtime (scenes/codeninjas.loop.ts).

`easel` is the chalkboard's frame: x to the right, y up the board, z out of it,
its origin on the floor. The desks are modelled once, in the middle.
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit, fillet, rrect  # noqa: E402

# --- one turn of the shaft (codeninjas.loop.ts) ------------------------------


def win(u, a, b):
    return min(1.0, max(0.0, (u - a) / (b - a)))


def smooth(x):
    return x * x * (3 - 2 * x)


def car(u):
    return smooth(win(u, 0.02, 0.34)) * (1 - smooth(win(u, 0.56, 0.95)))


def rocket(u):
    return smooth(win(u, 0.28, 0.42)) * (1 - smooth(win(u, 0.56, 0.72)))


def arm(u):
    return smooth(win(u, 0.46, 0.56)) * (1 - smooth(win(u, 0.86, 0.97))) - 0.2 * (0.5 - 0.5 * math.cos(6 * math.pi * win(u, 0.56, 0.86)))


# --- where things are (codeninjas.ts) ----------------------------------------
F = 0.15  # the floor
DESKS = (-0.63, 0.0, 0.63)
DZ = 0.17
TOP = F + 0.43  # of the desks
SHAFT = F + 0.302
DRIVE = 0.18  # the car's way
LIFT, WAVE = 0.066, 0.04  # the followers' ways: the rocket, the robot's arm
BASE = 0.027  # of the two discs
BOARD = (1.36, 0.56, 0.955)  # the slate: width, height, its middle over the floor
BACK = -0.42

k = Kit("codeninjas")

# ---------------------------------------------------------------------------
# the floor
# ---------------------------------------------------------------------------
with k.part("base", "own", smooth=40) as p:
    p.plate(rrect(1.94, 1.14, 0.1, 8), 0.112, (0, 0.056, 0), axis="y", bevel=0.004)
with k.part("floor", "own", smooth=40) as p:
    p.plate(rrect(2.0, 1.2, 0.12, 8), 0.04, (0, F - 0.02, 0), axis="y", bevel=0.006)
with k.part("rug", "own", smooth=60) as p:
    p.plate(rrect(1.84, 0.62, 0.1, 8), 0.014, (0, F + 0.006, DZ + 0.02), axis="y", bevel=0.005)

# ---------------------------------------------------------------------------
# a desk: an open box on cast legs, closed on both sides of the opening
# ---------------------------------------------------------------------------
W, D = 0.5, 0.34
LOW, HIGH = F + 0.186, TOP - 0.022
MID = (LOW + HIGH) / 2
with k.part("desk", "own", smooth=40) as p:
    # its lid, a groove for the pencils, and the box
    p.box((W + 0.02, 0.022, D + 0.024), (0, TOP - 0.011, DZ), r=0.006, seg=2)
    p.box((W, 0.013, D), (0, LOW + 0.0065, DZ), r=0.003, seg=1)
    p.box((W, HIGH - LOW - 0.013, 0.012), (0, (HIGH + LOW + 0.013) / 2, DZ - D / 2 + 0.006), r=0.002, seg=1)
    for s in (-1, 1):
        p.box((0.013, HIGH - LOW - 0.013, D - 0.012), (s * (W / 2 - 0.0065), (HIGH + LOW + 0.013) / 2, DZ + 0.006), r=0.002, seg=1)
        p.box((0.01, HIGH - LOW - 0.013, D - 0.03), (s * 0.163, (HIGH + LOW + 0.013) / 2, DZ + 0.003), r=0.002, seg=1)
with k.part("groove", "coal", smooth=40) as p:
    p.box((0.26, 0.0016, 0.011), (0, TOP + 0.0002, DZ - D / 2 + 0.032), r=0.0006, seg=1)
with k.part("drawers", "own", smooth=40) as p:
    # to the left the desk's number, to the right a small drawer
    for s in (-1, 1):
        p.box((0.07, HIGH - LOW - 0.024, 0.014), (s * 0.2055, MID + 0.0005, DZ + D / 2 - 0.006), r=0.004, seg=2)
with k.part("knobs", "nickel", smooth=50) as p:
    p.lathe([(0.0, 0.0), (0.0042, 0.0), (0.0042, 0.006), (0.0095, 0.009), (0.0105, 0.013), (0.007, 0.0168), (0.0, 0.0176)], (0.2055, MID + 0.002, DZ + D / 2 + 0.001), axis="z", seg=22)
with k.part("legs", "coal", smooth=36, flat=True) as p:
    # cast iron, one on either side: two feet, a waist, and an arch between them
    out = fillet([(-0.15, 0.0), (-0.105, 0.0), (-0.085, 0.045), (0.085, 0.045), (0.105, 0.0), (0.15, 0.0), (0.142, 0.03), (0.062, 0.1), (0.115, 0.186), (-0.115, 0.186), (-0.062, 0.1), (-0.142, 0.03)],
                 [0.004, 0.004, 0.045, 0.045, 0.004, 0.004, 0.02, 0.05, 0.004, 0.004, 0.05, 0.02], 5)
    hole = fillet([(-0.034, 0.098), (0.034, 0.098), (0.07, 0.164), (-0.07, 0.164)], [0.012, 0.012, 0.014, 0.014], 4)
    for s in (-1, 1):
        p.plate(out, 0.013, (s * 0.2, F, DZ), axis="x", bevel=0.003, holes=[hole], bseg=1)
    p.cyl(0.006, 0.4, (0, F + 0.07, DZ), axis="x", bevel=0, seg=14)
with k.part("bushes", "bronze", smooth=50) as p:
    for s in (-1, 1):
        p.ring(0.0145, 0.0055, (s * (W / 2 + 0.001), SHAFT, DZ), axis="x", seg=24, rseg=8)

for i, x in enumerate(DESKS):
    with k.part(f"no_{i}", "own", smooth=30) as p:
        p.text(str(i), 0.098, 0.006, (x - 0.2055, MID, DZ + D / 2 + 0.0025), bevel=0.0012, res=5)

# what is cut into the lids: the car's slot, and the holes of the two rods
with k.part("cuts", "coal", smooth=40) as p:
    p.box((DRIVE + 0.03, 0.0016, 0.012), (DESKS[0], TOP + 0.0002, DZ), r=0.0007, seg=1)

# ---------------------------------------------------------------------------
# the shaft and what is on it; it turns about x
# ---------------------------------------------------------------------------
with k.part("shaft", "nickel", pivot=(0, SHAFT, DZ), smooth=50) as p:
    p.cyl(0.0088, 1.82, axis="x", bevel=0.002, seg=20)
    for x in (-0.91, 0.91):
        p.cyl(0.0135, 0.016, (x, 0, 0), axis="x", bevel=0.003, seg=6)
with k.part("cams", "bronze", parent="shaft", smooth=36) as p:
    # the drum: its groove takes the car's pin along
    R, DEEP, WID, L = 0.057, 0.0125, 0.0165, 0.272
    n = 80
    ang = [2 * math.pi * j / n for j in range(n)]
    way = [DRIVE * (car((-a / (2 * math.pi)) % 1.0) - 0.5) for a in ang]

    def loop(x, r, along):
        return [(DESKS[0] + x + along * g, r * math.cos(a), r * math.sin(a)) for a, g in zip(ang, way)]

    p.loft([loop(-L / 2, R - 0.004, 0), loop(-L / 2 + 0.004, R, 0), loop(-WID / 2, R, 1), loop(-WID / 2 + 0.0005, R - DEEP, 1),
            loop(WID / 2 - 0.0005, R - DEEP, 1), loop(WID / 2, R, 1), loop(L / 2 - 0.004, R, 0), loop(L / 2, R - 0.004, 0)],
           tone=lambda v: 0.12 if math.hypot(v[1], v[2]) < R - DEEP / 2 and abs(v[0] - DESKS[0]) < L / 2 - 0.02 else 1.0)
    # the two discs
    for x, f, way in ((DESKS[1], rocket, LIFT), (DESKS[2], arm, WAVE)):
        m = 132
        pts = []
        for j in range(m):
            a = 2 * math.pi * j / m
            r = BASE + way * f((-a / (2 * math.pi)) % 1.0)
            # (the plate's own x and y become -z and y)
            pts.append((-r * math.sin(a), r * math.cos(a)))
        p.plate(pts, 0.02, (x, 0, 0), axis="x", bevel=0.002, bseg=1)
        p.cyl(0.0175, 0.05, (x, 0, 0), axis="x", bevel=0.003, seg=24)
    # the belt's wheel, between two desks
    p.lathe([(0.009, -0.011), (0.044, -0.011), (0.046, -0.008), (0.039, 0.0), (0.046, 0.008), (0.044, 0.011), (0.009, 0.011)], (0.315, 0, 0), axis="x", seg=40)
    for x in (-0.315, 0.27, 0.36):
        p.cyl(0.0145, 0.014, (x, 0, 0), axis="x", bevel=0.002, seg=20)
with k.part("screws", "coal", parent="shaft", smooth=36) as p:
    # one can see by these that it turns
    for x, r in ((-0.315, 0.0145), (0.27, 0.0145), (0.36, 0.0145), (DESKS[1] + 0.019, 0.0175), (DESKS[2] + 0.019, 0.0175)):
        p.cyl(0.0034, 0.004, (x, r, 0), bevel=0, seg=8)

# what follows them
with k.part("pin", "nickel", pivot=(DESKS[0], SHAFT, DZ), smooth=50) as p:
    p.cyl(0.0058, TOP - SHAFT - 0.03, (0, (TOP - SHAFT + 0.05) / 2 + 0.008, 0), bevel=0.001, seg=14)
with k.part("push", "nickel", pivot=(DESKS[1], SHAFT + BASE + 0.0095, DZ), smooth=50) as p:
    p.cyl(0.0095, 0.016, axis="x", bevel=0.002, seg=24)
    p.cyl(0.0052, 0.142, (0, 0.077, 0), bevel=0.001, seg=14)
    p.box((0.022, 0.02, 0.008), (0, 0.008, 0), r=0.003, seg=1)
with k.part("lift", "nickel", pivot=(DESKS[2], SHAFT + BASE + 0.0095, DZ), smooth=50) as p:
    p.cyl(0.0095, 0.016, axis="x", bevel=0.002, seg=24)
    p.cyl(0.0052, 0.142, (0, 0.077, 0), bevel=0.001, seg=14)
    p.box((0.022, 0.02, 0.008), (0, 0.008, 0), r=0.003, seg=1)

# ---------------------------------------------------------------------------
# what the students made
# ---------------------------------------------------------------------------
# a car, out of one block of wood; it stands on y = 0, and drives to the right
with k.part("car", "own", pivot=(DESKS[0], TOP, DZ), smooth=46) as p:
    side = fillet([(-0.108, 0.026), (0.108, 0.026), (0.11, 0.058), (0.058, 0.066), (0.03, 0.105), (-0.05, 0.105), (-0.082, 0.068), (-0.11, 0.062)], [0.012, 0.012, 0.016, 0.03, 0.024, 0.024, 0.03, 0.014], 5)
    p.plate(side, 0.092, bevel=0.009, bseg=3)
with k.part("panes", "own", parent="car", smooth=40) as p:
    for z in (-1, 1):
        for x0, x1, x2, x3 in ((-0.062, -0.018, -0.018, -0.047), (-0.007, 0.043, 0.026, -0.007)):
            p.plate(fillet([(x0, 0.071), (x1, 0.071), (x2, 0.096), (x3, 0.096)], 0.005, 3), 0.003, (0, 0, z * 0.0462), bevel=0.0008, bseg=1)
    p.box((0.003, 0.02, 0.062), (0.0475, 0.0835, 0), r=0.001, seg=1, rot=(0, 0, 35))
with k.part("lights", "own", parent="car", smooth=50) as p:
    for z in (-0.029, 0.029):
        p.ball(0.0085, (0.108, 0.05, z), seg=16)
with k.part("fender", "nickel", parent="car", smooth=50) as p:
    p.tube([(0.106, 0.033, -0.047), (0.118, 0.033, -0.03), (0.121, 0.033, 0.0), (0.118, 0.033, 0.03), (0.106, 0.033, 0.047)], 0.0038, seg=8, samples=16)
for i, x in enumerate((-0.062, 0.064)):
    with k.part(f"wheel_{i}", "own", pivot=(x, 0.0265, 0), parent="car", smooth=46) as p:
        for z in (-0.051, 0.051):
            p.cyl(0.0265, 0.017, (0, 0, z), axis="z", bevel=0.004, seg=34)
            for j in range(4):
                a = j * math.pi / 2
                p.cyl(0.0042, 0.0178, (0.0148 * math.cos(a), 0.0148 * math.sin(a), z), axis="z", bevel=0, seg=10, tone=0.3)
    with k.part(f"hub_{i}", "nickel", parent=f"wheel_{i}", smooth=50) as p:
        p.cyl(0.0056, 0.124, axis="z", bevel=0.002, seg=16)

# a rocket: turned wood, three fins, a round window
with k.part("rocket", "own", pivot=(DESKS[1], TOP, DZ), smooth=60) as p:
    p.lathe([(0.0, 0.052), (0.026, 0.052), (0.03, 0.055), (0.037, 0.08), (0.0435, 0.115), (0.045, 0.15), (0.0425, 0.19), (0.0365, 0.222)], seg=48)
with k.part("nose", "own", parent="rocket", smooth=60) as p:
    p.lathe([(0.0375, 0.221), (0.0382, 0.2245), (0.036, 0.23), (0.028, 0.258), (0.0165, 0.287), (0.007, 0.304), (0.0, 0.309)], seg=44)
    p.ball(0.0062, (0, 0.311, 0), seg=14)
    for i in range(3):
        # its fins, one of them toward the viewer's left
        a = math.radians(28 + 120 * i)
        fin = fillet([(0.026, 0.066), (0.04, 0.122), (0.058, 0.096), (0.079, 0.03), (0.078, 0.0), (0.064, 0.0), (0.05, 0.036)], [0.002, 0.004, 0.03, 0.02, 0.003, 0.003, 0.02], 4)
        p.plate(fin, 0.0095, (0, 0, 0), bevel=0.0028, rot=(0, math.degrees(a), 0), bseg=2)
with k.part("porthole", "nickel", parent="rocket", smooth=60) as p:
    p.ring(0.0165, 0.0036, (0, 0.166, 0.0438), axis="z", seg=32, rseg=8, rot=(-2, 0, 0))
with k.part("pane", "own", parent="rocket", smooth=60) as p:
    p.lathe([(0.0155, 0.0), (0.012, 0.0036), (0.006, 0.0058), (0.0, 0.0064)], (0, 0.166, 0.0422), axis="z", seg=26)
with k.part("flame", "own", pivot=(0, 0.056, 0), parent="rocket", smooth=180) as p:
    # wool, and only to be seen when it is up
    p.lathe([(0.0, 0.0), (0.016, 0.0), (0.0205, -0.012), (0.0195, -0.024), (0.0125, -0.041), (0.0045, -0.054), (0.0, -0.058)], seg=28)
with k.part("pad", "own", pivot=(DESKS[1], TOP, DZ), smooth=60) as p:
    p.lathe([(0.0, 0.0), (0.098, 0.0), (0.101, 0.003), (0.1, 0.0055), (0.096, 0.0065), (0.012, 0.0065), (0.0, 0.0065)], seg=52)

# a robot: blocks, dowels and a wire
with k.part("robot", "own", pivot=(DESKS[2], TOP, DZ), smooth=44) as p:
    for x in (-0.028, 0.028):
        p.cyl(0.0125, 0.045, (x, 0.036, 0), bevel=0.002, seg=22, tone=0.86)
    p.box((0.118, 0.105, 0.078), (0, 0.106, 0), r=0.013, seg=3)
with k.part("feet", "own", parent="robot", smooth=44) as p:
    for x in (-0.031, 0.031):
        p.box((0.044, 0.02, 0.064), (x, 0.01, 0.006), r=0.007, seg=2)
with k.part("chest", "own", parent="robot", smooth=44) as p:
    # a dial, and two buttons
    p.cyl(0.0215, 0.006, (-0.0225, 0.114, 0.0395), axis="z", bevel=0.0015, seg=30)
    for y in (0.098, 0.122):
        p.cyl(0.0062, 0.007, (0.033, y, 0.0398), axis="z", bevel=0.002, seg=16, tone=0.9)
with k.part("needle", "coal", pivot=(-0.0225, 0.108, 0.0432), parent="robot", smooth=40) as p:
    p.box((0.0024, 0.0205, 0.0016), (0, 0.0072, 0), r=0.0004, seg=1)
with k.part("neck", "nickel", parent="robot", smooth=50) as p:
    p.cyl(0.0105, 0.026, (0, 0.166, 0), bevel=0.002, seg=20)
    p.cyl(0.0052, 0.152, (0, 0.133, 0), axis="x", bevel=0.0015, seg=16)
    # the arm that hangs
    p.tube([(-0.072, 0.133, 0), (-0.079, 0.126, 0.001), (-0.0815, 0.105, 0.004), (-0.081, 0.081, 0.009)], 0.0048, seg=10, samples=14)
with k.part("hand_l", "own", parent="robot", smooth=60) as p:
    p.ball(0.0142, (-0.081, 0.071, 0.011), seg=22)
with k.part("head", "own", pivot=(0, 0.177, 0), parent="robot", smooth=44) as p:
    p.box((0.098, 0.07, 0.072), (0, 0.037, 0), r=0.014, seg=3)
with k.part("ears", "nickel", parent="head", smooth=50) as p:
    p.cyl(0.0115, 0.112, (0, 0.037, 0), axis="x", bevel=0.003, seg=22)
    p.cyl(0.0024, 0.034, (0, 0.088, 0), bevel=0, seg=10)
with k.part("antenna", "own", parent="head", smooth=60) as p:
    p.ball(0.0098, (0, 0.108, 0), seg=20)
with k.part("eyes", "bead", parent="head", smooth=60) as p:
    for x in (-0.0215, 0.0215):
        p.ball(0.0088, (x, 0.044, 0.034), seg=22)
with k.part("smile", "bead", parent="head", smooth=60) as p:
    p.tube([(-0.0165, 0.0235, 0.0362), (-0.009, 0.0185, 0.0366), (0, 0.0168, 0.0367), (0.009, 0.0185, 0.0366), (0.0165, 0.0235, 0.0362)], 0.0017, seg=8, samples=16)
with k.part("arm", "nickel", pivot=(0.072, 0.133, 0), parent="robot", smooth=50) as p:
    # it hangs; turned about z it goes up and waves
    p.tube([(0, 0, 0), (0.007, -0.007, 0.001), (0.0095, -0.028, 0.003), (0.009, -0.054, 0.005)], 0.0048, seg=10, samples=14)
with k.part("hand_r", "own", parent="arm", smooth=60) as p:
    p.ball(0.0142, (0.009, -0.064, 0.006), seg=22)

# ---------------------------------------------------------------------------
# the chalkboard
# ---------------------------------------------------------------------------
BW, BH, BY = BOARD
k.pivot("easel", at=(0, F, BACK), rot=(-5, 0, 0))
with k.part("frame", "own", parent="easel", smooth=40) as p:
    X, Y = BW / 2, BH / 2
    A, C = X + 0.068, Y + 0.068
    # four mitred pieces
    for pts in ([(-A, C), (A, C), (X, Y), (-X, Y)], [(-A, -C), (-X, -Y), (X, -Y), (A, -C)], [(-A, -C), (-A, C), (-X, Y), (-X, -Y)], [(A, -C), (X, -Y), (X, Y), (A, C)]):
        p.plate(pts, 0.04, (0, BY, 0), bevel=0.005, bseg=2)
with k.part("slate", "own", parent="easel") as p:
    p.sheet(BW + 0.006, BH + 0.006, (0, BY, 0.004))
with k.part("back", "own", parent="easel", smooth=40) as p:
    p.box((BW + 0.05, BH + 0.05, 0.012), (0, BY, -0.014), r=0.003, seg=1)
with k.part("posts", "own", parent="easel", smooth=40) as p:
    for s in (-1, 1):
        p.box((0.05, BY + BH / 2 + 0.02, 0.036), (s * 0.6, (BY + BH / 2 + 0.02) / 2 + 0.012, -0.038), r=0.006, seg=2)
        # its foot, and what holds it upright
        foot = fillet([(-0.17, 0.0), (0.17, 0.0), (0.165, 0.026), (0.04, 0.05), (-0.04, 0.05), (-0.165, 0.026)], [0.006, 0.006, 0.018, 0.03, 0.03, 0.018], 4)
        p.loft([[(s * 0.6 + dx, y, -0.02 + z) for z, y in foot] for dx in (-0.02, 0.02)])
    p.box((1.16, 0.034, 0.022), (0, 0.36, -0.038), r=0.005, seg=2)
with k.part("ledge", "own", parent="easel", smooth=40) as p:
    p.box((BW + 0.04, 0.014, 0.074), (0, BY - BH / 2 - 0.068, 0.046), r=0.004, seg=2)
    p.box((BW + 0.04, 0.02, 0.01), (0, BY - BH / 2 - 0.06, 0.08), r=0.003, seg=1)
LEDGE = BY - BH / 2 - 0.061
with k.part("sticks", "own", parent="easel", smooth=50) as p:
    p.cyl(0.0085, 0.066, (0.2, LEDGE + 0.0085, 0.05), axis=(1, 0, 0.12), bevel=0.0015, seg=16)
    p.cyl(0.0085, 0.042, (0.285, LEDGE + 0.0085, 0.056), axis=(1, 0, -0.3), bevel=0.0015, seg=16)
with k.part("stick_y", "own", parent="easel", smooth=50) as p:
    p.cyl(0.0085, 0.056, (0.375, LEDGE + 0.0085, 0.052), axis=(1, 0, 0.05), bevel=0.0015, seg=16)
with k.part("block", "own", parent="easel", smooth=40) as p:
    p.box((0.115, 0.018, 0.046), (-0.42, LEDGE + 0.0265, 0.05), r=0.005, seg=2)
with k.part("pad_felt", "own", parent="easel", smooth=60) as p:
    p.box((0.115, 0.018, 0.046), (-0.42, LEDGE + 0.009, 0.05), r=0.005, seg=2)

# the machine that holds the chalk: two rails, a bar between them, a block on the bar
RAIL = BH / 2 + 0.034
with k.part("rails", "nickel", parent="easel", smooth=50) as p:
    for y in (BY - RAIL, BY + RAIL):
        p.cyl(0.0058, BW + 0.09, (0, y, 0.05), axis="x", bevel=0.001, seg=14)
with k.part("ends", "bronze", parent="easel", smooth=40) as p:
    for y in (BY - RAIL, BY + RAIL):
        for s in (-1, 1):
            p.box((0.022, 0.026, 0.042), (s * (BW / 2 + 0.046), y, 0.036), r=0.005, seg=2)
with k.part("bar", "coal", pivot=(0, BY, 0.05), parent="easel", smooth=40) as p:
    p.box((0.0125, 2 * RAIL, 0.008), (0, 0, 0.006), r=0.002, seg=1)
with k.part("shoes", "bronze", parent="bar", smooth=40) as p:
    for s in (-1, 1):
        p.box((0.044, 0.028, 0.026), (0, s * RAIL, 0), r=0.006, seg=2)
with k.part("wiper", "own", pivot=(0.0, 0, -0.012), parent="bar", smooth=60) as p:
    # felt all along the bar: pressed against the slate it wipes it
    p.box((0.026, BH - 0.02, 0.019), (0, 0, 0), r=0.006, seg=2)
with k.part("holder", "bronze", pivot=(0, 0, 0.006), parent="bar", smooth=40) as p:
    p.box((0.036, 0.046, 0.024), (0, 0, 0.004), r=0.005, seg=2)
    p.cyl(0.0125, 0.03, (-0.024, 0.0, 0.004), axis=(-0.8, 0, -0.6), bevel=0.002, seg=20)
    p.cyl(0.0075, 0.012, (0.0, 0.0, 0.02), axis="z", bevel=0.002, seg=16)
with k.part("chalk", "own", pivot=(0, 0, 0), parent="holder", smooth=50) as p:
    # its tip is where it writes: to the left of the bar, on the slate
    p.cyl(0.0088, 0.05, (-0.042, 0, -0.0165), axis=(-0.8, 0, -0.6), bevel=0.002, seg=18)

# the belt's upper wheel hangs under the board; what turns it is in the box
with k.part("motor", "own", parent="easel", smooth=40) as p:
    p.box((0.075, 0.07, 0.05), (0.37, BY - BH / 2 - 0.115, -0.012), r=0.009, seg=3)
    p.cyl(0.006, 0.05, (0.325, BY - BH / 2 - 0.115, -0.012), axis="x", bevel=0.001, seg=14, tone=0.4)
with k.part("pulley", "bronze", pivot=(0.315, BY - BH / 2 - 0.115, -0.012), parent="easel", smooth=40) as p:
    p.lathe([(0.0, -0.011), (0.034, -0.011), (0.036, -0.008), (0.029, 0.0), (0.036, 0.008), (0.034, 0.011), (0.0, 0.011)], axis="x", seg=36)
    for i in range(3):
        a = i * 2 * math.pi / 3
        p.cyl(0.005, 0.0235, (0, 0.0185 * math.cos(a), 0.0185 * math.sin(a)), axis="x", bevel=0, seg=10, tone=0.35)

k.export(rays=24, dist=0.17,
         skip=("bar", "shoes", "wiper", "holder", "chalk", "arm", "hand_r", "flame", "shaft", "screws", "pin", "push", "lift", "needle"),
         apart=(("shaft", "cams", "screws"), ("bar", "shoes", "wiper", "holder", "chalk"), ("arm", "hand_r"), ("car", "panes", "lights", "fender", "wheel_0", "wheel_1", "hub_0", "hub_1"),
                ("rocket", "nose", "porthole", "pane", "flame"), ("robot", "feet", "chest", "neck", "hand_l", "head", "ears", "antenna", "eyes", "smile")))
