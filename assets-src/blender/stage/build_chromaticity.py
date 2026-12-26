"""
Chromaticity: a set with a window into the game, the controller, and a small
bronze cup.

  blender --background --factory-startup --python assets-src/blender/stage/build_chromaticity.py

The game's own world behind the window, the crystal and its pieces belong to
the runtime (scenes/chromaticity.cave.ts, scenes/chromaticity.ts).
"""

import os
import sys

from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402
from kit import Kit, fillet, rrect  # noqa: E402

SET, SET_TURN, SET_BACK = (-0.36, 0, 0.02), 10, -4  # the foot of its front
OW, OH = 1.36, 0.862  # the window
LIP, CHIN, FOOT = 0.058, 0.1, 0.035
W, H = OW + 2 * LIP, OH + LIP + CHIN
DEEP = 0.5
MID = FOOT + H / 2
CY = FOOT + CHIN + OH / 2

GUN = (0.955, 0.985, 0.14)
LARGE = 1.16  # the controller is drawn in the numbers below, and stands this much larger
SMALL = 0.84  # and the cup this much smaller

k = Kit("chromaticity")


def inner(w, h, r, n=6):
    """the outline of a hole, in the frame of the plate it is cut from"""
    return list(reversed(rrect(w, h, r, n, at=(0, CY - MID))))


def grown(p, by=LARGE):
    """what a part has so far, as large as it is to stand there"""
    for bm, _ in p.pieces:
        lib.xform(bm, Matrix.Scale(by, 4))


# ---------------------------------------------------------------------------
# the set
# ---------------------------------------------------------------------------
k.pivot("set", at=SET, rot=(SET_BACK, SET_TURN, 0))
with k.part("shell", "case", parent="set", smooth=45) as p:
    p.plate(rrect(W, H, 0.1, 9), 0.06, at=(0, MID, -0.03), bevel=0.013, bseg=4, holes=[inner(OW + 0.02, OH + 0.02, 0.036)])
    # behind its front it is only a skin: the cave is a little wider than the window
    p.plate(rrect(W, H, 0.1, 9), DEEP - 0.03, at=(0, MID, -0.015 - DEEP / 2), bevel=0.013, bseg=4, holes=[inner(OW + 0.09, OH + 0.07, 0.06)])
    p.plate(rrect(W, H, 0.1, 9), 0.05, at=(0, MID, -DEEP + 0.024), bevel=0.013, bseg=4)
with k.part("rim", "coal", parent="set", smooth=45) as p:
    p.plate(rrect(OW + 0.026, OH + 0.026, 0.038, 7), 0.03, at=(0, CY, -0.019), bevel=0.005, bseg=3, holes=[list(reversed(rrect(OW - 0.012, OH - 0.012, 0.022, 6)))])
    # what lets the warm air out at the back
    for i in range(6):
        p.box((0.42, 0.016, 0.012), (0, MID + 0.2 - i * 0.042, -DEEP + 0.001), r=0.005, seg=2)
    for s in (-1, 1):
        p.plate(rrect(0.2, 0.34, 0.04, 5), FOOT + 0.01, at=(s * 0.44, FOOT / 2, -DEEP / 2), axis="y", bevel=0.006)
# the dark inside, wherever nothing else is
with k.part("inside", "own", parent="set") as p:
    p.plate(rrect(OW + 0.082, OH + 0.062, 0.046, 6), DEEP - 0.07, at=(0, CY, -DEEP / 2 + 0.002), bevel=0.0, holes=[list(reversed(rrect(OW + 0.076, OH + 0.056, 0.042, 6)))])
    p.plate(rrect(OW + 0.08, OH + 0.06, 0.045, 6), 0.006, at=(0, CY, -DEEP + 0.056), bevel=0.0)
# the camera that watches for a jump, and its lamp
with k.part("lens", "bead", parent="set", smooth=60) as p:
    p.cyl(0.0165, 0.012, at=(0, CY + OH / 2 + LIP / 2 + 0.004, 0.001), axis="z", bevel=0.004, seg=30)
with k.part("lamp", "own", pivot=(0.05, CY + OH / 2 + LIP / 2 + 0.004, 0), parent="set", smooth=60) as p:
    p.ball(0.0085, squash=(1, 1, 0.5), seg=18)
# catches the pointer: the opening
with k.part("glass", "stand", pivot=(0, CY, 0), parent="set") as p:
    p.sheet(OW, OH)

# ---------------------------------------------------------------------------
# the cup
# ---------------------------------------------------------------------------
k.pivot("prize", at=(-0.3, FOOT + H, -0.2), parent="set", rot=(4, -6, 0))
with k.part("cup", "bronze", parent="prize", smooth=50) as p:
    p.lathe([(0, 0), (0.074, 0), (0.079, 0.006), (0.079, 0.02), (0.072, 0.028), (0.046, 0.036), (0.026, 0.05), (0.017, 0.07), (0.0165, 0.09), (0.026, 0.1), (0.027, 0.108), (0.02, 0.116),
             (0.046, 0.13), (0.076, 0.158), (0.092, 0.2), (0.097, 0.25), (0.103, 0.262), (0.1, 0.268), (0.093, 0.265), (0.086, 0.21), (0.068, 0.168), (0.034, 0.145), (0, 0.14)], seg=64)
    for s in (-1, 1):
        p.tube([(s * 0.093, 0.236, 0), (s * 0.128, 0.246, 0), (s * 0.148, 0.218, 0), (s * 0.13, 0.176, 0), (s * 0.078, 0.158, 0)], 0.0095, seg=14, samples=26)
    p.text("3", 0.105, 0.022, at=(0, 0.206, 0.084), bevel=0.003, tone="rubber", res=6)
    grown(p, SMALL)

# ---------------------------------------------------------------------------
# what the player stands on (the player is made of wire, by the runtime)
# ---------------------------------------------------------------------------
PAD = (0.62, 0, 0.06)
with k.part("pad", "silver", pivot=PAD, smooth=36) as p:
    p.lathe([(0.0, 0.026), (0.147, 0.026), (0.1535, 0.0235), (0.156, 0.018), (0.156, 0.0)], seg=80)

# ---------------------------------------------------------------------------
# the controller: it points along z, and its left side (x) is what one sees
# ---------------------------------------------------------------------------


def big(x, y, z):
    return (x * LARGE, y * LARGE, z * LARGE)


def side(points, r, n=8):
    """an outline given as (z, y), for a plate along x"""
    return fillet([(-z, y) for z, y in points], r, n)


k.pivot("gun", at=GUN)
with k.part("gun_body", "body", parent="gun", smooth=50) as p:
    p.plate(side([(-0.2, -0.078), (0.12, -0.078), (0.2, -0.05), (0.2, 0.068), (0.14, 0.098), (-0.21, 0.098), (-0.285, 0.05), (-0.285, -0.03)], [0.05, 0.05, 0.03, 0.04, 0.06, 0.05, 0.05, 0.05]), 0.158, axis="x", bevel=0.034, bseg=6)
    # the barrel
    p.lathe([(0.0, 0.16), (0.062, 0.16), (0.062, 0.33), (0.066, 0.345), (0.066, 0.36), (0.0, 0.36)], at=(0, 0.01, 0), axis="z", seg=48)
    # what keeps a finger off the trigger until it is meant
    p.tube([(0, -0.07, 0.112), (0, -0.13, 0.108), (0, -0.172, 0.07), (0, -0.18, 0.0), (0, -0.166, -0.09)], 0.0125, seg=14, samples=30)
    # the small display stands up at the back
    p.plate(rrect(0.13, 0.112, 0.022, 5), 0.034, at=(0, 0.128, -0.172), bevel=0.009, bseg=3, rot=(-128, 0, 0))
    grown(p)
with k.part("grip", "grip", parent="gun", smooth=50) as p:
    p.plate(side([(-0.2, -0.045), (-0.052, -0.045), (-0.078, -0.2), (-0.108, -0.372), (-0.262, -0.35), (-0.222, -0.2)], [0.02, 0.02, 0.3, 0.05, 0.05, 0.3]), 0.112, axis="x", bevel=0.034, bseg=6)
    # the ring round the lens, and the band the lamps sit in
    p.lathe([(0.056, 0.352), (0.08, 0.352), (0.086, 0.36), (0.086, 0.43), (0.08, 0.438), (0.064, 0.438), (0.058, 0.43), (0.056, 0.4)], at=(0, 0.01, 0), axis="z", seg=48)
    for s in (-1, 1):
        p.plate(side([(-0.17, -0.021), (0.07, -0.021), (0.07, 0.049), (-0.17, 0.049)], 0.034, 9), 0.008, at=(s * 0.0785, 0.004, 0), axis="x", bevel=0.002)
    # the glass of the display
    p.plate(rrect(0.104, 0.086, 0.012, 4), 0.008, at=(0, 0.128 + 0.788 * 0.0165, -0.172 - 0.616 * 0.0165), bevel=0.002, rot=(-128, 0, 0))
    grown(p)
# a band that has the colour of the crystal it is aimed at
with k.part("band", "own", parent="gun", smooth=50) as p:
    p.lathe([(0.06, 0.296), (0.0665, 0.296), (0.068, 0.299), (0.068, 0.325), (0.0665, 0.328), (0.06, 0.328)], at=(0, 0.01, 0), axis="z", seg=48)
    grown(p)
with k.part("trigger", "ink_green", pivot=big(0, -0.068, 0.036), parent="gun", smooth=50) as p:
    p.plate(side([(-0.02, 0.01), (0.022, 0.01), (0.014, -0.04), (0.03, -0.084), (0.012, -0.094), (-0.014, -0.05)], [0.004, 0.004, 0.05, 0.01, 0.01, 0.05]), 0.05, axis="x", bevel=0.009, bseg=3)
    grown(p)
with k.part("eye", "own", pivot=big(0, 0.01, 0.412), parent="gun", smooth=60) as p:
    p.ball(0.062, squash=(1, 1, 0.42), seg=30)
    grown(p)
for i in range(3):
    with k.part(f"pip_{i}", "own", pivot=big(0.0835, 0.018, -0.118 + i * 0.068), parent="gun", smooth=60) as p:
        p.ball(0.0205, squash=(0.42, 1, 1), seg=20)
        grown(p)

k.export(rays=28, dist=0.2, skip=("inside", "band", "eye", "lamp", "glass", "pip_0", "pip_1", "pip_2"))
