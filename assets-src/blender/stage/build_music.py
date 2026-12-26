"""
Music: a wooden crate for eight records, and a small stand for the one that is out.

  blender --background --factory-startup --python assets-src/blender/stage/build_music.py

The records themselves, their covers and the black disc are made by the scene
(src/lib/stage/scenes/music.ts). Where the crate and the stand are, and how
large, is written down in music.flight.ts too: a sleeve must find its way out.

  crate                       the pivot of the crate, turned a little to the right
    crate_wood                corner posts and slats
    crate_dark                what is behind the gaps between them, and the floor
    crate_nails
    crate_mark                the stencil on the front (uv)
  rest                        the stand's pivot
    rest_block                a dark block with a slot in it
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit, fillet, rrect  # noqa: E402

# the crate, outside: width, height, depth; the thickness of a board
W, H, D, T = 1.12, 0.55, 0.6, 0.026
SLAT, GAP, FOOT = 0.155, 0.0375, 0.01
ROWS = [FOOT + SLAT / 2 + i * (SLAT + GAP) for i in range(3)]

k = Kit("music")


def outline(w, h, r=0.008):
    return rrect(w, h, r, 2)


# ---------------------------------------------------------------------------
# the crate
# ---------------------------------------------------------------------------
k.pivot("crate", at=(-0.49, 0, -0.27), rot=(0, 19, 0))

with k.part("crate_wood", "wood", parent="crate", smooth=30) as p:
    for r, y in enumerate(ROWS):
        for s in (-1, 1):
            # front and back run past the sides, whose ends butt against them
            p.plate(outline(W, SLAT), T, (0, y, s * (D / 2 - T / 2)), "z", bevel=0.004, bseg=2)
            hole = [list(reversed(rrect(0.2, 0.058, 0.028, 4, (0, 0.012))))] if r == 2 else ()
            p.plate(outline(D - 2 * T - 0.002, SLAT), T, (s * (W / 2 - T / 2), y, 0), "x", bevel=0.004, holes=hole, bseg=2)
    q = 0.05
    for sx in (-1, 1):
        for sz in (-1, 1):
            p.box((q, H - 0.02, q), (sx * (W / 2 - T - q / 2), H / 2 - 0.002, sz * (D / 2 - T - q / 2)), r=0.004, seg=1)

# behind the lower slats it is simply dark
with k.part("crate_dark", "rubber", parent="crate") as p:
    low, high, t = 0.012, ROWS[2] - SLAT / 2 + 0.004, 0.003
    for s in (-1, 1):
        p.box((W - 2 * T, high - low, t), (0, (low + high) / 2, s * (D / 2 - T - t / 2 + 0.001)), r=0, seg=1)
        p.box((t, high - low, D - 2 * T), (s * (W / 2 - T - t / 2 + 0.001), (low + high) / 2, 0), r=0, seg=1)
    p.box((W - 2 * T, 0.01, D - 2 * T), (0, 0.025, 0), r=0, seg=1)

# two nails wherever a slat meets a post
with k.part("crate_nails", "graphite", parent="crate", smooth=30) as p:
    for y in ROWS:
        for dy in (-0.036, 0.036):
            for sx in (-1, 1):
                for sz in (-1, 1):
                    p.bolt(0.0088, (sx * (W / 2 - 0.05), y + dy, sz * (D / 2 + 0.0012)), "z" if sz > 0 else (0, 0, -1), tone=1)
                    p.bolt(0.0088, (sx * (W / 2 + 0.0012), y + dy, sz * (D / 2 - 0.05)), "x" if sx > 0 else (-1, 0, 0), tone=1)

with k.part("crate_mark", "own", pivot=(-0.17, ROWS[2], D / 2 + 0.0012), parent="crate") as p:
    p.sheet(0.56, 0.112)

# ---------------------------------------------------------------------------
# the stand: the sleeve's foot stands 0.052 above the platform and leans back 9 degrees
# ---------------------------------------------------------------------------
FY, LEAN = 0.052, math.tan(math.radians(9))
k.pivot("rest", at=(0.6, 0, 0.46), rot=(0, -7, 0))

with k.part("rest_block", "rubber", parent="rest", smooth=34) as p:
    # seen from its right end: u runs from the viewer (left) to the back, v up
    top, half = 0.1, 0.0105
    lean = (top - FY) * LEAN
    pts = [(-0.075, 0.0), (0.12, 0.0), (0.12, top - 0.006), (0.114, top), (half + lean, top), (half, FY - 0.002), (-half, FY - 0.002), (-half + lean, top - 0.022), (-0.069, top - 0.022), (-0.075, top - 0.028)]
    rad = [0.003, 0.003, 0.003, 0.003, 0.002, 0.001, 0.001, 0.002, 0.003, 0.003]
    p.plate(fillet(pts, rad, 2), 0.56, (0, 0, 0), "x", bevel=0.004, bseg=1)
    p.drop(lambda c, n: n.y < -0.9)

k.export(dist=0.16)
