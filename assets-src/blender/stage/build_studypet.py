"""
Study Pet: a laptop on two textbooks.

  blender --background --factory-startup --python assets-src/blender/stage/build_studypet.py

The notes on its screen, the question card and the pet belong to the runtime
(scenes/studypet.ts), which uses the same numbers.
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit, rrect  # noqa: E402

AT, TURN = (-0.24, 0.205, -0.24), 9  # the laptop: the middle of its underside
W, D, T = 1.5, 1.0, 0.044
HINGE = (T + 0.006, -D / 2 + 0.035)  # (y, z)
BACK = 14  # how far the lid leans back
LID = 0.99
SCREEN = (1.4, 0.8792)

k = Kit("studypet")

# ---------------------------------------------------------------------------
# two textbooks, spines to the right
# ---------------------------------------------------------------------------


def book(name, look, w, d, h, at, turn):
    k.pivot(name, at=at, rot=(0, turn, 0))
    with k.part(f"{name}_cover", look, parent=name, smooth=45) as p:
        b = 0.013
        for y in (b / 2, h - b / 2):
            p.box((w, b, d), (0, y, 0), r=0.005, seg=2)
        p.box((0.016, h, d), (w / 2 - 0.004, h / 2, 0), r=0.007, seg=3)
        for z in (-0.3, 0.3):
            p.box((0.02, h - 0.03, 0.016), (w / 2 - 0.002, h / 2, z * d), r=0.004, seg=1)
    with k.part(f"{name}_pages", "body", parent=name, smooth=45) as p:
        p.box((w - 0.05, h - 0.024, d - 0.045), (-0.014, h / 2, 0), r=0.003, seg=1)


book("low", "coal", 1.42, 0.98, 0.11, (-0.2, 0, -0.2), -5)
book("high", "ink_green", 1.3, 0.9, 0.094, (-0.27, 0.111, -0.24), 13)

# ---------------------------------------------------------------------------
# the laptop
# ---------------------------------------------------------------------------
k.pivot("laptop", at=AT, rot=(0, TURN, 0))
with k.part("base", "body", parent="laptop", smooth=45) as p:
    p.plate(rrect(W, D, 0.075, 8), T, at=(0, T / 2, 0), axis="y", bevel=0.011, bseg=4)
with k.part("deck", "coal", parent="laptop", smooth=45) as p:
    # the well of the keyboard, the hinge, and the notch to open it by
    p.plate(rrect(1.32, 0.435, 0.03, 5), 0.004, at=(0, T + 0.0005, -0.165), axis="y", bevel=0.001, bseg=1)
    p.cyl(0.021, W - 0.3, (0, HINGE[0], HINGE[1]), axis="x", bevel=0.004, seg=24)
    p.box((0.2, 0.012, 0.012), (0, T - 0.003, D / 2 - 0.004), r=0.004, seg=2)
    for z in (-0.3, -0.22):
        for s in (-1, 1):
            p.box((0.006, 0.014, 0.05), (s * (W / 2 - 0.0005), T / 2, z), r=0.002, seg=1)
with k.part("keys", "coal", parent="laptop", smooth=45) as p:
    rows = [[1] * 13, [1.3] + [1] * 11 + [1.3], [1.6] + [1] * 10 + [1.6 + 0.4], [2.1] + [1] * 9 + [2.5], [1.2, 1.2, 1.2, 5.4, 1.2, 1.2, 1.2 + 0.2]]
    pitch, gap = 0.0965, 0.011
    for j, row in enumerate(rows):
        total = sum(row)
        x = -total / 2 * pitch
        kx = 13 / total
        for u in row:
            w = u * pitch * kx
            p.box((w - gap, 0.011, 0.07), (x * kx + w / 2, T + 0.0065, -0.165 + (j - 2) * 0.081), r=0.0045, seg=2)
            x += u * pitch
with k.part("pad", "grey", parent="laptop", smooth=45) as p:
    p.plate(rrect(0.46, 0.26, 0.025, 6), 0.003, at=(0, T + 0.001, 0.25), axis="y", bevel=0.001, bseg=1)

k.pivot("lid", at=(0, HINGE[0], HINGE[1]), parent="laptop", rot=(-BACK, 0, 0))
with k.part("shell", "body", parent="lid", smooth=45) as p:
    p.plate(rrect(W, LID, 0.06, 8), 0.028, at=(0, LID / 2 + 0.012, -0.008), bevel=0.009, bseg=4)
with k.part("bezel", "coal", parent="lid", smooth=45) as p:
    p.plate(rrect(W - 0.03, LID - 0.03, 0.048, 8), 0.004, at=(0, LID / 2 + 0.012, 0.0065), bevel=0.001, bseg=1)
    p.cyl(0.0055, 0.003, (0, LID - 0.014, 0.0085), axis="z", bevel=0, seg=14, tone="graphite")
with k.part("screen", "own", pivot=(0, LID / 2 + 0.008, 0.0096), parent="lid") as p:
    p.sheet(*SCREEN)

k.export(rays=28, dist=0.22, skip=("screen", "keys"))
