"""
University of Guelph: a help desk. A ticket printer that somebody has glued
eyes to, a desk with a stamp that is worked by a crank, a pile, and a bell.

  blender --background --factory-startup --python assets-src/blender/stage/build_guelph.py

The tickets are one long strip. It leaves the top of the printer, comes down
over the desk, which slopes at 45 degrees, and folds itself onto the pile. It
runs along +x here; the runtime turns all of it (TURN in scenes/guelph.ts), so
that the desk looks at the viewer. The strip, the crank's rod and the pile are
made there as well, with the same numbers (scenes/guelph.strip.ts, guelph.run.ts).

`press` is a frame of its own on the desk, where the stamp comes down: x to the
viewer's right, y away from the desk, z down its slope. The stamp turns about z.
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit, fillet, rrect  # noqa: E402

B = 0.08  # the top of the counter
DOWN = -0.12  # and its foot: the runtime lifts all of it onto the plate
TOP, LOW = (0.06, 0.70), (0.34, 0.42)  # the two edges of the desk (x, y)
WIDE = 0.36  # of the strip
SLOT = (-0.5, 0.515)
BELL = (0.02, 0.655)
S = math.sqrt(0.5)

k = Kit("guelph")

with k.part("board", "own", smooth=40) as p:
    p.lathe([(0.0, B - 0.036), (0.872, B - 0.036), (0.88, B - 0.028), (0.88, B - 0.01), (0.87, B), (0.8, B), (0.4, B), (0.0, B)], seg=128)
with k.part("slats", "own", smooth=50) as p:
    # a reception counter: round, with a front of narrow wooden slats
    n, r = 84, 0.838
    pts = []
    for i in range(n):
        for j in range(5):
            t = j / 5
            a = 2 * math.pi * (i + t) / n
            q = r + 0.0125 * math.sin(math.pi * t) ** 0.6
            pts.append((q * math.cos(a), q * math.sin(a)))
    p.plate(pts, B - 0.036 - DOWN - 0.022, (0, (B - 0.036 + DOWN + 0.022) / 2, 0), axis="y", bevel=0)
with k.part("plinth", "coal", smooth=40) as p:
    p.cyl(0.815, 0.026, (0, DOWN + 0.013, 0), bevel=0.003, seg=96)

# ---------------------------------------------------------------------------
# the printer; it rocks about the middle of its feet
# ---------------------------------------------------------------------------
PX = -0.6
W = 0.52
k.pivot("printer", at=(PX, B, 0))


def at(x, y, z=0.0):
    return (x - PX, y - B, z)


with k.part("body", "own", parent="printer", smooth=50) as p:
    # from the side: a high back for the paper, a round forehead, an upright face
    side = fillet([(-0.83, 0.115), (-0.375, 0.115), (-0.365, 0.4), (-0.435, 0.515), (-0.6, 0.515), (-0.83, 0.515)], [0.045, 0.045, 0.07, 0.06, 0.02, 0.075], 7)
    p.plate([(x - PX, y - B) for x, y in side], W, bevel=0.034, bseg=6)
with k.part("feet", "rubber", parent="printer", smooth=45) as p:
    for x in (-0.76, -0.44):
        for z in (-0.19, 0.19):
            p.cyl(0.032, 0.05, at(x, 0.105, z), bevel=0.008, seg=26)
with k.part("trim", "nickel", parent="printer", smooth=40) as p:
    # the slot on top, with the edge one tears tickets off at
    p.box((0.05, 0.016, WIDE + 0.07), at(SLOT[0], 0.518), r=0.006, seg=2)
    p.box((0.007, 0.022, WIDE + 0.03), at(SLOT[0] + 0.021, 0.53), r=0.002, seg=1)
with k.part("gap", "coal", parent="printer", smooth=40) as p:
    p.box((0.016, 0.004, WIDE + 0.016), at(SLOT[0], 0.5255), r=0.0015, seg=1)
    # its lid
    p.plate(rrect(0.4375, W + 0.0018, 0.035, 6), 0.0035, at(-0.6105, 0.448), axis="y", bevel=0)
    # what is behind the drawer
    p.box((0.004, 0.108, 0.298), at(-0.3655, 0.203), r=0.001, seg=1)
with k.part("holders", "coal", parent="printer", smooth=40) as p:
    for z in (-0.222, 0.222):
        out = fillet([(-0.75, 0.5), (-0.62, 0.5), (-0.662, 0.655), (-0.708, 0.655)], [0.004, 0.004, 0.02, 0.02], 5)
        p.plate([(x - PX, y - B) for x, y in out], 0.014, (0, 0, z), bevel=0.003)
with k.part("roll", "own", pivot=at(-0.685, 0.628), parent="printer", smooth=50) as p:
    # paper: the runtime draws its edge
    p.cyl(0.106, 0.4, axis="z", bevel=0.004, seg=60)
with k.part("spindle", "coal", parent="roll", smooth=50) as p:
    p.cyl(0.028, 0.408, axis="z", bevel=0.003, seg=28)
    p.cyl(0.011, 0.47, axis="z", bevel=0.003, seg=18, tone="steel")
    for z in (-0.206, 0.206):
        for i in range(3):
            a = i * 2 * math.pi / 3
            p.box((0.05, 0.009, 0.004), (0.036 * math.cos(a), 0.036 * math.sin(a), z), r=0.001, seg=1, rot=(0, 0, math.degrees(a)))
with k.part("drawer", "own", pivot=at(-0.363, 0.203), parent="printer", smooth=45) as p:
    # it comes open when it all gets too much
    p.plate(rrect(0.29, 0.1, 0.026, 6), 0.022, (0.006, 0, 0), axis="x", bevel=0.006, bseg=3, rot=(0, 0, 0))
    p.box((0.13, 0.076, 0.26), (-0.068, -0.004, 0), r=0.006, seg=1, tone=0.72)
with k.part("pull", "nickel", parent="drawer", smooth=50) as p:
    p.tube([(0.016, 0.012, -0.055), (0.044, 0.008, -0.05), (0.047, 0.006, 0.0), (0.044, 0.008, 0.05), (0.016, 0.012, 0.055)], 0.0065, seg=10, samples=22)
for i, z in enumerate((0.098, -0.098)):
    # eyes from a craft shop: a white disc, a black one that is loose in it
    with k.part(f"eye_{i}", "own", pivot=at(-0.3685, 0.362, z), parent="printer", smooth=50) as p:
        p.cyl(0.062, 0.012, (0.006, 0, 0), axis="x", bevel=0.005, seg=48, bseg=3)
    with k.part(f"pupil_{i}", "own", pivot=(0.0128, 0, 0), parent=f"eye_{i}", smooth=50) as p:
        p.cyl(0.033, 0.0055, (0.0024, 0, 0), axis="x", bevel=0.002, seg=36)
with k.part("knob", "coal", pivot=at(-0.755, 0.4, W / 2 + 0.002), parent="printer", smooth=40) as p:
    # to feed the paper by hand
    p.cyl(0.018, 0.02, (0, 0, 0.01), axis="z", bevel=0.002, seg=20, tone="steel")
    p.cyl(0.05, 0.034, (0, 0, 0.036), axis="z", bevel=0.007, seg=40)
    for i in range(22):
        a = 2 * math.pi * i / 22
        p.box((0.006, 0.006, 0.024), (0.05 * math.cos(a), 0.05 * math.sin(a), 0.036), r=0.002, seg=1, rot=(0, 0, math.degrees(a)))
with k.part("keys", "own", parent="printer", smooth=45) as p:
    for i, x in enumerate((-0.555, -0.5)):
        p.box((0.04, 0.026, 0.014), at(x, 0.4, W / 2 + 0.004), r=0.005, seg=2)
with k.part("sign", "own", parent="printer", smooth=30) as p:
    # on its side, in raised letters
    p.text("IT HELP DESK", 0.064, 0.008, at(-0.602, 0.288, W / 2 + 0.003), bevel=0.001, spacing=1.04, res=3)

# ---------------------------------------------------------------------------
# the desk
# ---------------------------------------------------------------------------
HALF = 0.203
with k.part("stand", "coal", smooth=36, flat=True) as p:
    # like a lectern: a rail on either side of the desk, and one column
    out = fillet([(TOP[0] - 0.032, TOP[1] - 0.026), (TOP[0] + 0.012, TOP[1] + 0.012), (LOW[0] + 0.026, LOW[1] - 0.002), (LOW[0] - 0.022, LOW[1] - 0.036)], [0.014, 0.016, 0.014, 0.014], 5)
    for z in (-HALF, HALF):
        p.plate(out, 0.018, (0, 0, z), bevel=0.004)
    p.lathe([(0.0, 0.0), (0.098, 0.0), (0.1, 0.004), (0.1, 0.014), (0.092, 0.02), (0.03, 0.03), (0.0205, 0.045), (0.0205, 0.41), (0.0, 0.41)], (0.166, B, 0), seg=40)
    # what the desk is screwed to
    p.box((0.13, 0.02, 0.2), (0.176, 0.541, 0), r=0.006, seg=2, rot=(0, 0, -45))
    for z in (-0.12, 0.12):
        p.cyl(0.0085, 2 * HALF, (0.09 if z < 0 else 0.294, 0.644 if z < 0 else 0.44, 0), axis="z", bevel=0, seg=14)
with k.part("slope", "own", smooth=36, flat=True) as p:
    c = ((TOP[0] + LOW[0]) / 2 - 0.0095 * S, (TOP[1] + LOW[1]) / 2 - 0.0095 * S)
    p.box((0.396, 0.013, 2 * HALF - 0.02), (*c, 0), r=0.003, seg=1, rot=(0, 0, -45))
    # with a rim that keeps the strip on it
    for z in (-1, 1):
        p.box((0.396, 0.022, 0.007), (c[0] + 0.006 * S, c[1] + 0.006 * S, z * (WIDE / 2 + 0.0065)), r=0.002, seg=1, rot=(0, 0, -45))
for name, (x, y), d in (("roller_0", TOP, (-0.02 * S - 0.006, -0.02 * S + 0.002)), ("roller_1", LOW, (-0.014 * S, -0.014 * S - 0.004))):
    with k.part(name, "nickel", pivot=(x + d[0], y + d[1], 0), smooth=50) as p:
        r = 0.019 if name == "roller_0" else 0.014
        p.cyl(r, 2 * HALF - 0.022, axis="z", bevel=0.003, seg=22)
        for i in range(4):
            a = i * math.pi / 2
            p.box((2 * r * 0.5, 0.003, 0.002), (r * 0.5 * math.cos(a), r * 0.5 * math.sin(a), HALF - 0.0105), r=0, seg=0, rot=(0, 0, math.degrees(a)), tone=0.4)

# ---------------------------------------------------------------------------
# the stamp and its crank, in the frame of the place where it comes down
# ---------------------------------------------------------------------------
AT = 0.27  # down the slope from the desk's upper edge
HINGE, WHEEL = (0.235, 0.012), (0.405, 0.108)
LEVER, ARM = 0.055, 0.235
k.pivot("press", at=(TOP[0] + AT * S, TOP[1] - AT * S, 0), rot=(0, 90, -45))
with k.part("bearings", "coal", parent="press", smooth=40) as p:
    for z in (-0.05, 0.05):
        p.box((0.05, 0.036, 0.016), (HINGE[0] - 0.006, HINGE[1] - 0.006, z), r=0.006, seg=2)
with k.part("arm", "nickel", pivot=(*HINGE, 0), parent="press", smooth=45) as p:
    # closed it lies along -x
    p.cyl(0.0095, 0.17, axis="z", bevel=0.002, seg=18)
    for z in (-0.026, 0.026):
        p.tube([(0, 0, z), (-0.05, 0.03, z), (-ARM + 0.07, 0.056, z * 1.3), (-ARM + 0.02, 0.056, z * 1.3)], 0.007, seg=10, samples=16)
    # its short lever, on the far side of the hinge
    p.box((LEVER + 0.012, 0.016, 0.009), (LEVER / 2, 0, 0.081), r=0.004, seg=2)
    p.cyl(0.006, 0.02, (LEVER, 0, 0.085), axis="z", bevel=0.001, seg=14)
with k.part("head", "own", pivot=(-ARM, 0, 0), parent="arm", smooth=45) as p:
    p.box((0.2, 0.042, 0.088), (0, 0.044, 0), r=0.012, seg=3)
    p.lathe([(0.026, 0.062), (0.017, 0.078), (0.0165, 0.094), (0.029, 0.112), (0.031, 0.126), (0.022, 0.14), (0.0, 0.144)], seg=32)
with k.part("rubber", "own", parent="head", smooth=40) as p:
    p.box((0.2, 0.018, 0.084), (0, 0.0135, 0), r=0.004, seg=2, tone=0.42)
    # what it says, the wrong way round
    p.plate(rrect(0.192, 0.077, 0.011, 5), 0.0052, (0, 0.0026, 0), axis="y", bevel=0.0006, holes=[rrect(0.178, 0.063, 0.006, 5)], bseg=1)
    p.text("RESOLVED", 0.0345, 0.0052, (0, 0.0026, 0.0005), rot=(-90, 0, 0), bevel=0.0006, spacing=1.03, res=3)
with k.part("wheel", "bronze", pivot=(*WHEEL, 0.104), parent="press", smooth=36) as p:
    # turns about z, its pin on the far side of the closed arm at rest
    p.gear(0.082, 26, 0.013, spokes=5)
    p.cyl(0.012, 0.04, (0, 0, 0), axis="z", bevel=0.002, seg=16)
with k.part("pin", "nickel", parent="wheel", smooth=50) as p:
    p.cyl(0.0078, 0.026, (0.04215, 0, 0.012), axis="z", bevel=0.002, seg=16)
with k.part("rod", "nickel", pivot=(0, 0, 0.126), parent="press", smooth=45) as p:
    # from the pin (at its own middle) to the lever's end, along +x
    p.box((0.192, 0.0115, 0.0065), (0.096, 0, 0), r=0.003, seg=2)
    for x in (0, 0.192):
        p.cyl(0.0125, 0.009, (x, 0, 0), axis="z", bevel=0.002, seg=20)
# what holds the wheel: a post with a motor in it, upright on the board
wx = TOP[0] + AT * S + WHEEL[1] * S
wy = TOP[1] - AT * S + WHEEL[1] * S
with k.part("post", "coal", smooth=40) as p:
    x, y, z = wx + 0.02 * S, wy - 0.02 * S, -WHEEL[0]
    p.cyl(0.02, y - B - 0.02, (x - 0.01, (y + B) / 2, z), bevel=0, seg=24)
    p.cyl(0.066, 0.018, (x - 0.01, B + 0.009, z), bevel=0.005, seg=36)
    p.cyl(0.044, 0.11, (x, y, z), axis=(S, -S, 0), bevel=0.01, seg=32)
    p.cyl(0.0275, 0.03, (x + 0.055 * S, y - 0.055 * S, z), axis=(S, -S, 0), bevel=0.003, seg=24)

# ---------------------------------------------------------------------------
# the tray for the pile
# ---------------------------------------------------------------------------
with k.part("tray", "nickel", smooth=36) as p:
    for z in (-1, 1):
        # a wire on either side, and one across the end
        p.tube([(0.34, B - 0.01, z * 0.194), (0.34, 0.17, z * 0.194), (0.36, 0.19, z * 0.194), (0.5, 0.19, z * 0.194), (0.52, 0.17, z * 0.194), (0.52, B - 0.01, z * 0.194)], 0.0052, seg=8, smooth=False)
    p.tube([(0.616, B - 0.01, -0.1), (0.616, 0.14, -0.1), (0.616, 0.16, -0.08), (0.616, 0.16, 0.08), (0.616, 0.14, 0.1), (0.616, B - 0.01, 0.1)], 0.0052, seg=8, smooth=False)

# ---------------------------------------------------------------------------
# the bell
# ---------------------------------------------------------------------------
bx, bz = BELL
with k.part("felt", "own", pivot=(bx, B, bz), smooth=180) as p:
    # on a round of felt
    p.lathe([(0.0, 0.0), (0.155, 0.0), (0.161, 0.004), (0.1605, 0.009), (0.154, 0.0125), (0.13, 0.013), (0.07, 0.013), (0.0, 0.013)], seg=56)
with k.part("foot", "coal", pivot=(bx, B + 0.012, bz), smooth=45) as p:
    p.lathe([(0.0, 0.0), (0.125, 0.0), (0.13, 0.005), (0.13, 0.02), (0.123, 0.028), (0.03, 0.034), (0.0, 0.034)], seg=64)
with k.part("dome", "own", pivot=(bx, B + 0.052, bz), smooth=60) as p:
    prof = [(0.112 * math.cos(a) ** 0.72, 0.102 * math.sin(a)) for a in [math.radians(d) for d in range(0, 90, 6)]]
    p.lathe([(0.108, 0.0), (0.1155, -0.004), (0.1185, 0.0), (0.1155, 0.006), *[(r, y + 0.006) for r, y in prof[1:]], (0.012, 0.108), (0.0, 0.108)], seg=72)
with k.part("button", "own", pivot=(bx, B + 0.166, bz), smooth=50) as p:
    p.cyl(0.0075, 0.05, (0, -0.012, 0), bevel=0, seg=14)
    p.lathe([(0.0, 0.012), (0.02, 0.012), (0.0265, 0.017), (0.027, 0.024), (0.021, 0.0305), (0.0, 0.033)], seg=32)

k.export(rays=24, dist=0.18, floor=DOWN, skip=("rod", "wheel", "pin", "arm", "head", "rubber", "drawer", "pull", "button", "dome"),
         apart=(("arm", "head", "rubber"), ("wheel", "pin"), ("rod",), ("drawer", "pull"), ("dome", "button")))
