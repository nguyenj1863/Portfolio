"""
Aasha: a large phone with real keys, and a small dashboard.

  blender --background --factory-startup --python assets-src/blender/stage/build_aasha.py

What is on both screens, and the line of dots between them, belong to the
runtime (scenes/aasha.ts).
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit, fillet, rrect  # noqa: E402

PHONE, PHONE_TURN, PHONE_BACK = (-0.6, 0.05, -0.1), 15, -7
W, H, D = 0.7, 1.5, 0.17
FRONT = D / 2  # its front face
LCD = (0.5, 0.375)
LCD_Y = 1.155
KEYS_Y = 0.725  # the middle of the first row
KEY = (0.166, 0.094)
STEP = (0.189, 0.122)

BOARD, BOARD_TURN, BOARD_BACK = (0.74, 0, -0.2), -15, -8
BW, BH = 1.1, 0.8
BY = 0.74  # its middle
SCREEN = (1.02, 0.7215)

k = Kit("aasha")

# ---------------------------------------------------------------------------
# the phone
# ---------------------------------------------------------------------------
k.pivot("phone", at=PHONE, rot=(PHONE_BACK, PHONE_TURN, 0))
with k.part("case", "coal", parent="phone", smooth=50) as p:
    x = W / 2
    outline = fillet([(-x + 0.02, 0), (x - 0.02, 0), (x - 0.012, 0.7), (x, 0.95), (x, H), (-x, H), (-x, 0.95), (-x + 0.012, 0.7)], [0.15, 0.15, 0.3, 0.3, 0.13, 0.13, 0.3, 0.3], 9)
    p.plate(outline, D, axis="z", bevel=0.05, bseg=6)
    # the aerial
    p.lathe([(0.0, 0.0), (0.043, 0.0), (0.043, 0.05), (0.036, 0.06), (0.036, 0.185), (0.028, 0.2), (0.0, 0.204)], at=(0.225, H - 0.03, -0.01), seg=32)
    # the lid of the battery, and what one presses to slide it off
    p.plate(rrect(W - 0.14, 0.86, 0.06, 6), 0.006, at=(0, 0.5, -FRONT - 0.0005), axis="z", bevel=0.002)
    p.plate(rrect(0.2, 0.05, 0.024, 6), 0.006, at=(0, 0.84, -FRONT - 0.005), axis="z", bevel=0.002)
with k.part("frame", "grey", parent="phone", smooth=45) as p:
    # round the screen, and where one listens
    p.plate(rrect(LCD[0] + 0.07, LCD[1] + 0.07, 0.05, 7), 0.018, at=(0, LCD_Y, FRONT + 0.001), bevel=0.006, bseg=3, holes=[list(reversed(rrect(LCD[0] - 0.004, LCD[1] - 0.004, 0.018, 5)))])
    for i in range(3):
        p.box((0.06, 0.011, 0.008), ((i - 1) * 0.078, 1.418, FRONT + 0.0005), r=0.004, seg=2)
with k.part("lcd", "own", pivot=(0, LCD_Y, FRONT + 0.0022), parent="phone") as p:
    p.sheet(*LCD)

# the key in the middle, and one at each side of it
with k.part("ok", "ink_green", pivot=(0, 0.868, FRONT), parent="phone", smooth=50) as p:
    p.plate(rrect(0.2, 0.078, 0.036, 8), 0.034, at=(0, 0, 0.012), bevel=0.011, bseg=4)
with k.part("side", "grey", pivot=(0, 0.868, FRONT), parent="phone", smooth=50) as p:
    for s in (-1, 1):
        p.plate(rrect(0.128, 0.062, 0.029, 8), 0.026, at=(s * 0.2, 0, 0.01), bevel=0.009, bseg=3)

for i, c in enumerate("123456789*0#"):
    row, col = divmod(i, 3)
    with k.part(f"key_{i}", "key", pivot=((col - 1) * STEP[0], KEYS_Y - row * STEP[1], FRONT), parent="phone", smooth=50) as p:
        p.plate(rrect(*KEY, 0.034, 6), 0.036, at=(0, 0, 0.012), bevel=0.011, bseg=3)
        p.text(c, 0.088 if c != "*" else 0.11, 0.004, at=(0, -0.004 if c != "*" else -0.02, 0.0312), bevel=0.0008, tone="rubber", res=4)

# what it leans on
with k.part("rest", "body", pivot=(PHONE[0], 0, PHONE[2]), smooth=45) as p:
    p.plate(rrect(0.86, 0.5, 0.12, 8), 0.05, at=(0, 0.025, 0), axis="y", bevel=0.014, bseg=4, rot=(0, PHONE_TURN, 0))

# ---------------------------------------------------------------------------
# the dashboard
# ---------------------------------------------------------------------------
k.pivot("board", at=BOARD, rot=(0, BOARD_TURN, 0))
with k.part("stand", "coal", parent="board", smooth=50) as p:
    p.plate(rrect(0.56, 0.36, 0.09, 8), 0.024, at=(0, 0.012, 0), axis="y", bevel=0.007, bseg=3)
    p.tube([(0, 0.02, -0.05), (0, 0.3, -0.1), (0, BY, -0.1)], 0.032, seg=22, samples=18)
k.pivot("tilt", at=(0, BY, 0), parent="board", rot=(BOARD_BACK, 0, 0))
with k.part("panel", "body", parent="tilt", smooth=45) as p:
    p.plate(rrect(BW, BH, 0.055, 8), 0.05, at=(0, 0, 0), bevel=0.012, bseg=4)
    p.plate(rrect(0.3, 0.3, 0.03, 5), 0.03, at=(0, 0, -0.035), bevel=0.006)
with k.part("bezel", "coal", parent="tilt", smooth=45) as p:
    p.plate(rrect(BW - 0.036, BH - 0.036, 0.04, 7), 0.004, at=(0, 0, 0.0252), bevel=0.001, bseg=1)
with k.part("screen", "own", pivot=(0, 0, 0.0282), parent="tilt") as p:
    p.sheet(*SCREEN)
with k.part("lamp", "own", pivot=(0, BH / 2 + 0.006, 0), parent="tilt", smooth=60) as p:
    p.ball(0.022, squash=(1, 0.8, 1), seg=22)

k.export(rays=28, dist=0.2, skip=("lcd", "screen", "lamp"))
