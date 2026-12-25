"""
Code Ninjas: a small computer, and the program that runs on it as four blocks
that fit into one another.

  blender --background --factory-startup --python assets-src/blender/stage/build_codeninjas.py

A block can be pulled out to the left; the runtime (scenes/codeninjas.ts) uses
the same numbers.
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit, fillet, rrect  # noqa: E402

PC = (0.4, 0, -0.12)
PC_TURN, PC_BACK = -9, -5
W, H, D = 1.14, 0.92, 0.5
SCREEN = (0.86, 0.591)
STACK = (-0.72, 0, 0.0)
STACK_TURN = 9
BW, BH, BD = 0.64, 0.165, 0.21
BASE = 0.07

k = Kit("codeninjas")

# ---------------------------------------------------------------------------
# the computer
# ---------------------------------------------------------------------------
k.pivot("pc", at=PC, rot=(0, PC_TURN, 0))
with k.part("foot", "coal", parent="pc", smooth=45) as p:
    p.box((0.72, 0.05, 0.42), (0, 0.025, 0), r=0.018, seg=3)
    p.cyl(0.17, 0.05, (0, 0.066, -0.02), bevel=0.006, seg=48)
k.pivot("tilt", at=(0, 0.085, 0), parent="pc", rot=(PC_BACK, 0, 0))
with k.part("case", "body", parent="tilt", smooth=45) as p:
    p.box((W, H, D * 0.62), (0, H / 2, 0.06), r=0.062, seg=6)
    # the back is deeper in the middle, as they were
    def ring(w, h, r, z):
        return [(x, y + H / 2 + 0.0, z) for x, y in rrect(w, h, r, 7)]
    p.loft([ring(W - 0.12, H - 0.12, 0.06, -0.09), ring(W - 0.14, H - 0.14, 0.06, -0.12), ring(W - 0.3, H - 0.3, 0.07, -0.29), ring(W - 0.36, H - 0.36, 0.06, -0.305)])
with k.part("trim", "coal", parent="tilt", smooth=45) as p:
    z = 0.06 + D * 0.31
    # round the screen, a slot, and vents behind
    p.plate(rrect(SCREEN[0] + 0.075, SCREEN[1] + 0.075, 0.045, 7), 0.02, at=(0, 0.52, z + 0.004), bevel=0.006)
    p.box((0.26, 0.018, 0.012), (0.28, 0.115, z + 0.002), r=0.005, seg=2)
    for i in range(9):
        p.box((0.4, 0.013, 0.012), (0, 0.36 + i * 0.031, -0.304), r=0.004, seg=1)
with k.part("screen", "own", pivot=(0, 0.52, 0.06 + D * 0.31 + 0.0148), parent="tilt") as p:
    p.sheet(*SCREEN)
with k.part("lamp", "own", pivot=(-0.45, 0.115, 0.06 + D * 0.31 + 0.002), parent="tilt", smooth=60) as p:
    p.ball(0.015, seg=18)

# ---------------------------------------------------------------------------
# the program
# ---------------------------------------------------------------------------
k.pivot("stack", at=STACK, rot=(0, STACK_TURN, 0))
with k.part("base", "coal", parent="stack", smooth=45) as p:
    p.plate(rrect(BW + 0.1, BD + 0.12, 0.05, 6), BASE - 0.012, at=(0, BASE / 2 - 0.006, 0), axis="y", bevel=0.01, bseg=3)
x0 = -BW / 2
notch = [(0.075, 0.0), (0.092, 0.02), (0.152, 0.02), (0.169, 0.0)]
outline = [(x0, 0)] + [(x0 + a, -b) for a, b in notch] + [(-x0, 0), (-x0, BH - 0.004)] + [(x0 + a, BH - 0.004 - b) for a, b in reversed(notch)] + [(x0, BH - 0.004)]
radii = [0.022, 0.005, 0.006, 0.006, 0.005, 0.022, 0.022, 0.005, 0.006, 0.006, 0.005, 0.022]
for i in range(4):
    with k.part(f"block_{i}", "body", pivot=(0, BASE + (3 - i) * BH, 0), parent="stack", smooth=40) as p:
        p.plate(fillet(outline, radii, 4), BD, axis="z", bevel=0.007, bseg=2)
    with k.part(f"line_{i}", "own", parent=f"block_{i}") as p:
        p.sheet(BW - 0.03, BH - 0.045, at=(0.0, BH / 2 - 0.0085, BD / 2 + 0.0012))

# the lead from one to the other
with k.part("lead", "coal", smooth=60) as p:
    p.tube([(-0.38, 0.03, -0.03), (-0.3, 0.016, 0.02), (-0.18, 0.013, 0.06), (-0.06, 0.013, 0.02), (0.02, 0.016, -0.06), (0.09, 0.03, -0.09)], 0.0115, seg=12, samples=40)

k.export(rays=26, dist=0.2, skip=("line_0", "line_1", "line_2", "line_3"))
