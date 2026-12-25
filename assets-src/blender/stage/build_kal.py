"""
Kal-Polymers: a compact inspection line under one large dashboard.

  blender --background --factory-startup --python assets-src/blender/stage/build_kal.py

Four things wait on a tray at the left. One at a time they ride the belt, stop
under the camera, and go into one of two bins: the flap at the end of the belt
is a bridge to the far one, or hangs down over the near one. The dashboard
stands behind it all, with the small computer that feeds it on its back.

The runtime (scenes/kal.ts) uses the same numbers.
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit, rrect  # noqa: E402

TOP = 0.44  # the belt's surface
R = 0.052
XA, XB = -0.5, 0.36  # its two ends
ZB, W = 0.13, 0.33
TRAY = (-1.21, -0.575)
CAM = -0.07
FLAP = 0.435
NEAR, FAR = 0.63, 1.03
SCREEN = (1.3, 0.72)
BOARD = (0.02, 1.19, -0.4)
BACK = -6

k = Kit("kal")

# ---------------------------------------------------------------------------
# the line
# ---------------------------------------------------------------------------
with k.part("frame", "body", smooth=40) as p:
    for s in (-1, 1):
        z = ZB + s * (W / 2 + 0.018)
        # a cheek on either side, round at its ends like the belt between them
        p.plate(rrect(XB - XA + 0.15, 0.14, 0.069, 9, at=((XA + XB) / 2, TOP - R - 0.002)), 0.026, at=(0, 0, z), axis="z", bevel=0.005)
        for x in (-0.36, 0.2):
            p.box((0.05, TOP - 0.13, 0.03), (x, (TOP - 0.13) / 2 + 0.02, z), r=0.007, seg=2)
    for x in (-0.36, 0.2):
        p.box((0.09, 0.026, W + 0.17), (x, 0.013, ZB), r=0.009, seg=2)
with k.part("tray", "coal", smooth=40) as p:
    # they wait here
    x0, x1 = TRAY
    p.plate(rrect(x1 - x0, W + 0.03, 0.045, 6), 0.026, at=((x0 + x1) / 2, TOP - 0.02, ZB), axis="y", bevel=0.006)
with k.part("stem", "body", smooth=50) as p:
    p.cyl(0.026, TOP - 0.05, at=((x0 + x1) / 2 - 0.06, (TOP - 0.05) / 2 + 0.01, ZB), bevel=0, seg=28)
    p.lathe([(0.0, 0.0), (0.125, 0.0), (0.13, 0.006), (0.127, 0.014), (0.05, 0.028), (0.028, 0.05), (0.0, 0.05)], at=((x0 + x1) / 2 - 0.06, 0, ZB), seg=48)
with k.part("caps", "metal", smooth=40) as p:
    for s in (-1, 1):
        z = ZB + s * (W / 2 + 0.034)
        for x in (XA, XB):
            p.cyl(0.03, 0.012, (x, TOP - R - 0.002, z), axis="z", bevel=0.004, seg=30)


def loop(u, v, x, y):
    # once round both ends, starting on top at the left
    run = XB - XA
    total = 2 * run + 2 * math.pi * R
    s = u * total
    cy = TOP - R
    if s < run:
        a, b, n = XA + s, TOP, 0
    elif s < run + math.pi * R:
        t = (s - run) / R
        a, b = XB + R * math.sin(t), cy + R * math.cos(t)
    elif s < 2 * run + math.pi * R:
        a, b = XB - (s - run - math.pi * R), cy - R
    else:
        t = (s - 2 * run - math.pi * R) / R
        a, b = XA - R * math.sin(t), cy - R * math.cos(t)
    return (a, b, (0.5 - v) * W)


with k.part("belt", "own", pivot=(0, 0, ZB), smooth=40) as p:
    p.sheet(1, 1, nx=72, ny=1, bend=loop)

with k.part("flap", "metal", pivot=(FLAP, TOP - 0.012, ZB), smooth=40) as p:
    # hinged at its left end; at rest it reaches over the near bin
    p.box((0.38, 0.012, W - 0.02), (0.19, 0, 0), r=0.004, seg=2)
    p.cyl(0.013, W + 0.03, axis="z", bevel=0.003, seg=18)
    for s in (-1, 1):
        p.box((0.36, 0.034, 0.01), (0.19, 0.012, s * (W / 2 - 0.013)), r=0.003, seg=1)

for name, x in (("bin_near", NEAR), ("bin_far", FAR)):
    with k.part(name, "body", pivot=(x, 0, ZB), smooth=40) as p:
        p.tub(0.35, 0.31, 0.36, r=0.045, taper=0.86)
    with k.part(name + "_tag", "own", parent=name) as p:
        # on its front, which leans back a little
        lean = math.degrees(math.atan2(0.36 * 0.14 / 2, 0.31))
        p.sheet(0.27, 0.085, at=(0, 0.185, 0.36 / 2 * (0.86 + 0.14 * 0.185 / 0.31) + 0.004), rot=(lean, 0, 0))

# ---------------------------------------------------------------------------
# the camera
# ---------------------------------------------------------------------------
HEAD = (CAM, 0.755, ZB)
with k.part("neck", "grey", smooth=50) as p:
    z = ZB - W / 2 - 0.075
    p.tube([(CAM, 0.36, z), (CAM, 0.6, z), (CAM, 0.8, z), (CAM, 0.87, z + 0.07), (CAM, 0.88, ZB - 0.02)], 0.0135, seg=14, samples=34)
    p.box((0.07, 0.1, 0.05), (CAM, TOP - 0.05, z + 0.022), r=0.008, seg=2)
with k.part("head", "body", pivot=HEAD, smooth=40) as p:
    p.box((0.2, 0.105, 0.135), (0, 0.055, 0), r=0.024, seg=4)
    p.cyl(0.02, 0.05, (0, 0.118, 0), bevel=0.004, seg=20)
with k.part("barrel", "coal", pivot=(0, 0, 0), parent="head", smooth=40) as p:
    p.cyl(0.05, 0.06, (0, -0.018, 0), bevel=0.006, seg=40)
    for i in range(20):
        a = 2 * math.pi * i / 20
        p.box((0.007, 0.028, 0.006), (0.0515 * math.sin(a), -0.02, 0.0515 * math.cos(a)), r=0.002, seg=1, rot=(0, math.degrees(a), 0), tone=0.8)
with k.part("pupil", "bead", parent="barrel", smooth=80) as p:
    p.lathe([(0.0, -0.062), (0.02, -0.06), (0.034, -0.053), (0.041, -0.046), (0.041, -0.04)], seg=36)
with k.part("lamp", "own", parent="head", smooth=60) as p:
    p.ball(0.0085, (0.07, 0.075, 0.067), seg=14)

# ---------------------------------------------------------------------------
# the dashboard
# ---------------------------------------------------------------------------
k.pivot("board", at=BOARD, rot=(BACK, 0, 0))
sw, sh = SCREEN
with k.part("case", "body", parent="board", smooth=40) as p:
    p.plate(rrect(sw + 0.07, sh + 0.07, 0.034, 7), 0.05, axis="z", bevel=0.008, bseg=3)
    # what is behind it
    p.box((sw * 0.62, sh * 0.6, 0.05), (0, -0.02, -0.045), r=0.016, seg=3)
    for i in range(7):
        p.box((0.2, 0.011, 0.012), (-0.22, 0.1 - i * 0.026, -0.069), r=0.003, seg=1, tone=0.35)
with k.part("screen", "own", pivot=(0, 0, 0.0262), parent="board") as p:
    p.sheet(sw, sh)
with k.part("pi", "coal", pivot=(0.24, 0.02, -0.084), parent="board", smooth=40) as p:
    p.box((0.17, 0.11, 0.034), r=0.008, seg=2)
    for i in range(4):
        p.box((0.02, 0.016, 0.02), (-0.055 + i * 0.036, -0.054, 0.004), r=0.002, seg=1, tone=0.5)
with k.part("posts", "grey", smooth=50) as p:
    t = math.radians(BACK)
    for x in (-0.34, 0.38):
        p.tube([(x, 0.02, BOARD[2] - 0.075), (x, BOARD[1] + 0.12, BOARD[2] - 0.075 + (0.12 * math.tan(t)))], 0.02, seg=18, samples=2, smooth=False)
    # the lead from the computer
    bx = BOARD[0] + 0.24
    p.tube([(bx, BOARD[1] - 0.05, BOARD[2] - 0.09), (bx, 0.95, BOARD[2] - 0.09), (bx + 0.06, 0.8, BOARD[2] - 0.095), (0.38, 0.6, BOARD[2] - 0.098), (0.383, 0.3, BOARD[2] - 0.098), (0.383, 0.06, BOARD[2] - 0.098)], 0.0065, seg=8, samples=36, tone=0.4)
with k.part("foot", "body", smooth=40) as p:
    p.box((0.96, 0.034, 0.24), (0.02, 0.017, BOARD[2] - 0.06), r=0.014, seg=3)

# ---------------------------------------------------------------------------
# what goes through it, each standing on y = 0
# ---------------------------------------------------------------------------
with k.part("cap", "shell2", smooth=34) as p:
    # a bottle cap, its open side down
    teeth = 34
    r0 = 0.08

    def ring(r, y, k0=1.0):
        out = []
        for i in range(teeth * 2):
            a = math.pi * i / teeth
            q = r - (0.0045 * k0 if i % 2 else 0)
            out.append((q * math.cos(a), y, q * math.sin(a)))
        return out

    p.loft([ring(r0 - 0.012, 0.0, 0), ring(r0 + 0.002, 0.0, 0), ring(r0 + 0.002, 0.012, 0), ring(r0, 0.0125), ring(r0 - 0.002, 0.058), ring(r0 - 0.008, 0.068, 0.4), ring(r0 - 0.018, 0.071, 0), ring(r0 - 0.03, 0.0705, 0), ring(r0 - 0.034, 0.0685, 0)])
with k.part("flake", "shell2", smooth=24) as p:
    # a shard off something larger, bent
    pts = [(1.2 * x, 1.2 * y) for x, y in ((-0.085, -0.02), (-0.052, -0.058), (0.004, -0.046), (0.05, -0.066), (0.088, -0.012), (0.056, 0.02), (0.066, 0.056), (0.006, 0.044), (-0.03, 0.066), (-0.05, 0.022))]
    p.plate(pts, 0.013, axis="y", bevel=0.003)
    for v in p.pieces[-1][0].verts:
        x, z = v.co.x, v.co.z
        v.co.y += 0.045 + 0.13 * abs(x) ** 1.2 * 3 - 0.3 * z * z * 12 + 0.014 * math.sin(x * 34)
with k.part("screw", "metal", smooth=30) as p:
    # standing on its head
    p.lathe([(0.0, 0.0), (0.026, 0.0), (0.041, 0.006), (0.043, 0.014), (0.02, 0.034), (0.0165, 0.042), (0.0, 0.042)], seg=36)
    p.cyl(0.0135, 0.15, at=(0, 0.115, 0), bevel=0, seg=20)
    p.cyl(0.0135, 0.035, at=(0, 0.207, 0), bevel=0, seg=20, r2=0.001)
    turns, n = 9, 170
    p.tube([((0.0135 if i < n - 20 else 0.0135 * (n - i) / 20) * math.cos(2 * math.pi * turns * i / n), 0.056 + 0.155 * i / n,
             (0.0135 if i < n - 20 else 0.0135 * (n - i) / 20) * math.sin(2 * math.pi * turns * i / n)) for i in range(n + 1)], 0.0046, seg=6, smooth=False, tone=0.85)
with k.part("battery", "grey", smooth=34) as p:
    p.cyl(0.041, 0.118, at=(0, 0.064, 0), bevel=0.003, seg=44)
    p.cyl(0.0414, 0.052, at=(0, 0.149, 0), bevel=0.003, seg=44, tone="white")
    p.cyl(0.038, 0.007, at=(0, 0.0035, 0), bevel=0.002, seg=44, tone="steel")
    p.cyl(0.038, 0.006, at=(0, 0.178, 0), bevel=0.002, seg=44, tone="steel")
    p.cyl(0.015, 0.016, at=(0, 0.187, 0), bevel=0.003, seg=24, tone="steel")

k.export(rays=26, dist=0.2, skip=("cap", "flake", "screw", "battery", "head", "barrel", "pupil", "lamp", "flap"),
         apart=(("cap",), ("flake",), ("screw",), ("battery",), ("head", "barrel"), ("flap",)))
