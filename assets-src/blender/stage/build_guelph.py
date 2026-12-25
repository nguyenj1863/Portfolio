"""
University of Guelph: a help desk in three things. A ticket printer with a
stamp over it, a service bell, and a small pile of what has been resolved.

  blender --background --factory-startup --python assets-src/blender/stage/build_guelph.py

The ticket rises out of the slot against a back rest. The stamp hangs from the
top of that rest on two rods and swings down on the ticket like a hammer.
The runtime (scenes/guelph.ts) uses the same numbers.
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit, fillet, rrect  # noqa: E402

PX, PZ = -0.13, -0.04  # the printer
PW = 0.78
SLOT = (0.44, -0.05)  # (y, z) where the paper comes out
TILT = 17.0
CO, SI = math.cos(math.radians(TILT)), math.sin(math.radians(TILT))
HINGE = 0.6  # up the rest
ARM = 0.44  # from the hinge to the middle of the stamp
OFF = 0.052  # the hinge in front of the rest
TICKET = (0.48, 0.564)
BELL = (0.72, 0.0)
PILE = (-0.9, 0.02)

k = Kit("guelph")


def rest(s, out=0.0):
    """(y, z) of a point s up the rest and `out` in front of it."""
    return (SLOT[0] + s * CO + out * SI, SLOT[1] - s * SI + out * CO)


def side(points, r, n=8):
    """An outline given as (z, y), for plates extruded along x."""
    return fillet([(-z, y) for z, y in points], r, n)


# ---------------------------------------------------------------------------
# the printer
# ---------------------------------------------------------------------------
with k.part("body", "body", pivot=(PX, 0, PZ), smooth=45) as p:
    prof = side([(-0.33, 0.03), (0.33, 0.03), (0.33, 0.27), (0.12, 0.44), (-0.33, 0.44)], [0.05, 0.05, 0.09, 0.09, 0.05])
    p.plate(prof, PW, axis="x", bevel=0.022, bseg=4)
    # the lid over the paper, a little proud of the rest
    lid = side([(-0.3, 0.44), (-0.09, 0.44), (-0.09, 0.462), (-0.3, 0.462)], 0.008, 3)
    p.plate(lid, PW - 0.2, axis="x", bevel=0.005)
with k.part("trim", "coal", parent="body", smooth=45) as p:
    for x in (-0.3, 0.3):
        for z in (-0.24, 0.24):
            p.cyl(0.036, 0.034, (x, 0.017, z), bevel=0.006, seg=24)
    # the slot, and a panel on the slope with two buttons
    p.box((0.56, 0.016, 0.036), (0, 0.4405, SLOT[1] - PZ + 0.006), r=0.006, seg=2)
    a = math.degrees(math.atan2(0.17, 0.21))
    p.box((0.34, 0.012, 0.115), (0.15, 0.3575, 0.2255), r=0.005, seg=2, rot=(90 - (90 - a), 0, 0))
    # and a seam where it opens
    p.box((PW + 0.002, 0.005, 0.663), (0, 0.2, 0), r=0.002, seg=1)
with k.part("buttons", "body", parent="body", smooth=45) as p:
    a = math.degrees(math.atan2(0.17, 0.21))
    ny, nz = math.cos(math.radians(a)), math.sin(math.radians(a))
    for x in (0.07, 0.17):
        p.cyl(0.026, 0.016, (x, 0.3575 + 0.01 * ny, 0.2255 + 0.01 * nz), axis=(0, ny, nz), bevel=0.004, seg=28)
with k.part("lamp", "own", parent="body", smooth=60) as p:
    p.ball(0.0125, (0.26, 0.3575 + 0.008 * ny, 0.2255 + 0.008 * nz), seg=18)
with k.part("rest", "grey", parent="body", smooth=45) as p:
    # the back rest, with a lip at both sides
    c = HINGE / 2 + 0.01
    y, z = rest(c, -0.014)
    # (a grid of points: its middle must not take on the shade of its edges)
    p.sheet(0.6, HINGE + 0.05, at=(0, y, z - PZ), rot=(-TILT, 0, 0), nx=10, ny=10, thick=0.016)
    for s in (-1, 1):
        y, z = rest(c, 0.0)
        p.box((0.018, HINGE + 0.05, 0.05), (s * 0.3, y, z - PZ), r=0.006, seg=2, rot=(-TILT, 0, 0))
        y, z = rest(HINGE, 0.022)
        p.box((0.022, 0.075, 0.085), (s * 0.3, y, z - PZ), r=0.012, seg=3, rot=(-TILT, 0, 0))
    y, z = rest(HINGE, OFF - 0.006)
    p.cyl(0.0135, 0.66, (0, y, z - PZ), axis="x", bevel=0.004, seg=22)

# the stamp: modelled as it lies on the ticket, turned about its hinge
y, z = rest(HINGE, OFF)
with k.part("hammer", "metal", pivot=(0, y, z - PZ), parent="body", smooth=45) as p:

    def on(s, out):
        # a point below the hinge, in the rest's own direction
        yy, zz = rest(HINGE - s, out)
        return (yy - y, zz - z)

    for x in (-0.115, 0.115):
        a, b = on(0, OFF), on(ARM - 0.02, OFF + 0.03)
        p.tube([(x, a[0], a[1]), (x, *on(ARM * 0.55, OFF + 0.052)), (x, b[0], b[1])], 0.0105, seg=14, samples=14)
    p.cyl(0.021, 0.29, axis="x", bevel=0.004, seg=26)
with k.part("block", "coal", parent="hammer", smooth=45) as p:
    yy, zz = on(ARM, 0.046)
    p.box((0.31, 0.125, 0.05), (0, yy, zz), r=0.014, seg=3, rot=(-TILT, 0, 0))
    yy, zz = on(ARM, 0.09)
    p.lathe([(0.0, 0.0), (0.03, 0.0), (0.022, 0.014), (0.024, 0.03), (0.04, 0.052), (0.045, 0.07), (0.036, 0.088), (0.0, 0.093)], at=(0, *on(ARM, 0.07)), axis=(0, SI, CO), seg=32)
with k.part("pad", "ink_green", parent="hammer", smooth=45) as p:
    yy, zz = on(ARM, 0.014)
    p.box((0.29, 0.108, 0.016), (0, yy, zz), r=0.004, seg=2, rot=(-TILT, 0, 0))

# ---------------------------------------------------------------------------
# the bell
# ---------------------------------------------------------------------------
G = 1.2  # how much larger than a real one looks
with k.part("base", "coal", pivot=(BELL[0], 0, BELL[1]), smooth=45) as p:
    p.lathe([(r * G, y * G) for r, y in [(0.0, 0.0), (0.185, 0.0), (0.192, 0.01), (0.19, 0.03), (0.178, 0.042), (0.15, 0.046), (0.0, 0.046)]], seg=72)
with k.part("dome", "metal", pivot=(BELL[0], 0.056 * G, BELL[1]), smooth=60) as p:
    prof = [(0.15, 0.002), (0.168, 0.0), (0.171, 0.004), (0.17, 0.014)]
    prof += [(0.158 * math.cos(math.radians(a)), 0.02 + 0.122 * math.sin(math.radians(a))) for a in range(4, 88, 6)]
    p.lathe([(r * G, y * G) for r, y in prof + [(0.0, 0.142)]], seg=80)
with k.part("knob", "coal", pivot=(BELL[0], 0.2 * G, BELL[1]), smooth=60) as p:
    p.cyl(0.0115 * G, 0.06 * G, (0, 0.012 * G, 0), bevel=0, seg=18)
    p.lathe([(r * G, y * G) for r, y in [(0.0, 0.035), (0.026, 0.035), (0.032, 0.04), (0.032, 0.05), (0.024, 0.058), (0.0, 0.061)]], seg=36)

# ---------------------------------------------------------------------------
# the tickets
# ---------------------------------------------------------------------------
w, h = TICKET
with k.part("ticket", "own", smooth=60) as p:
    p.sheet(w, h, nx=2, ny=14, thick=0.004)
with k.part("pile", "body", pivot=(PILE[0], 0, PILE[1]), smooth=30) as p:
    y = 0.005
    for i in range(6):
        p.box((w, 0.0085, h), (0.012 * math.sin(i * 2.1), y, 0.012 * math.cos(i * 1.4)), r=0.002, seg=1, rot=(0, 17 + 5 * math.sin(i * 2.6), 0))
        y += 0.0125

k.export(rays=26, dist=0.22, skip=("hammer", "block", "pad", "knob", "ticket"), apart=(("hammer", "block", "pad"), ("ticket",)))
