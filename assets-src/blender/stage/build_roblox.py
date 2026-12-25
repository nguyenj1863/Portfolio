"""
Roblox: a small obstacle course in the air, and the blocky figure that jumps it.

  blender --background --factory-startup --python assets-src/blender/stage/build_roblox.py

Every block of the course is a piece of ground with something hanging below it;
the runtime moves the third one (scenes/roblox.ts, roblox.jump.ts: the same
numbers). The figure is six pieces that come apart. Nothing here is taken from
a game.
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit, fillet  # noqa: E402

k = Kit("roblox")

# name, x, height of its top, z, width, depth, height of the core, and what hangs below it: (x, z, size, height)
BLOCKS = [
    ("step", -1.14, 0.27, 0.08, 0.34, 0.38, 0.1, [(0.02, -0.01, 0.2, 0.06)]),
    ("check", -0.58, 0.52, 0.0, 0.54, 0.5, 0.15, [(-0.02, 0.0, 0.36, 0.1), (0.06, -0.03, 0.18, 0.18)]),
    ("mover", 0.0, 0.7, 0.0, 0.4, 0.42, 0.095, []),
    ("goal", 1.0, 0.95, -0.04, 0.58, 0.54, 0.19, [(0.02, 0.0, 0.42, 0.12), (-0.07, 0.03, 0.24, 0.24), (0.1, -0.05, 0.13, 0.33)]),
]
SLAB = 0.06

for name, x, top, z, w, d, core, low in BLOCKS:
    with k.part(name, "body", pivot=(x, top, z), smooth=45) as p:
        p.box((w, SLAB, d), (0, -SLAB / 2, 0), r=0.018, seg=4)
    with k.part(f"{name}_core", "coal" if name == "mover" else "grey", parent=name, smooth=45) as p:
        p.box((w - 0.035, core, d - 0.035), (0, -SLAB - core / 2 + 0.004, 0), r=0.013, seg=3)
        if name == "mover":
            # it goes this way and that way
            y, z1 = -SLAB - core / 2 + 0.002, (d - 0.035) / 2
            for s in (-1, 1):
                for f in (-1, 1):
                    p.plate(fillet([(s * 0.128, 0.0), (s * 0.072, 0.026), (s * 0.072, -0.026)], 0.007, 3), 0.008, at=(0, y, f * z1), bevel=0.002, tone="white")
    if low:
        with k.part(f"{name}_low", "coal", parent=name, smooth=45) as p:
            for lx, lz, s, h in low:
                p.box((s, h, s), (lx, -SLAB - core - h / 2 + 0.01, lz), r=0.013, seg=3)

# the checkpoint: a plate let into the block, with a light in it
with k.part("plate", "coal", parent="check", smooth=45) as p:
    p.lathe([(0.108, 0.0), (0.15, 0.0), (0.15, 0.008), (0.143, 0.014), (0.116, 0.014), (0.108, 0.008)], seg=64)
with k.part("glow", "ink_green", parent="check", smooth=45) as p:
    p.lathe([(0.0, 0.007), (0.11, 0.007), (0.11, 0.0), (0.0, 0.0)][::-1], seg=64)

# the flag at the end
FX, FZ = 0.22, -0.13
with k.part("pole", "coal", parent="goal", smooth=50) as p:
    p.cyl(0.034, 0.024, (FX, 0.012, FZ), bevel=0.006, seg=32)
    p.cyl(0.013, 0.74, (FX, 0.37, FZ), bevel=0.003, seg=18)
    p.ball(0.024, (FX, 0.748, FZ), seg=24)
with k.part("flag", "grey", pivot=(FX, 0, FZ), parent="goal", smooth=60) as p:
    # hangs to the left, where the figure comes from; a slow wave in it
    w, h = 0.32, 0.2
    p.sheet(w, h, at=(0, 0, 0), nx=16, ny=6, thick=0.009,
            bend=lambda u, v, x, y: (-(u * w) - 0.013, (v - 0.5) * h * (1 - 0.16 * u), 0.026 * math.sin(u * 5.2) * u))

# ---------------------------------------------------------------------------
# the figure, facing +z; each piece turns about its own joint
# ---------------------------------------------------------------------------
S = 1.22  # how much larger than first drawn (0.46 tall)


def box(p, size, at, r, seg=4, **o):
    p.box(tuple(v * S for v in size), tuple(v * S for v in at), r=r * S, seg=seg, **o)


with k.part("torso", "ink_green", smooth=45) as p:
    box(p, (0.158, 0.165, 0.094), (0, 0.0825, 0), 0.016)
with k.part("head", "face", smooth=45) as p:
    box(p, (0.164, 0.148, 0.152), (0, 0.076, 0), 0.026, 5)
    for s in (-1, 1):
        box(p, (0.02, 0.036, 0.008), (s * 0.034, 0.066, 0.0762), 0.0039, 3, tone="rubber")
with k.part("hair", "coal", parent="head", smooth=45) as p:
    # a cap with a fringe that is cut in steps
    box(p, (0.176, 0.05, 0.165), (0, 0.137, -0.001), 0.02)
    box(p, (0.174, 0.1, 0.05), (0, 0.1, -0.058), 0.016)
    box(p, (0.07, 0.034, 0.026), (-0.05, 0.112, 0.07), 0.008, 3)
    box(p, (0.046, 0.02, 0.026), (0.006, 0.118, 0.07), 0.007, 3)
for n in ("l", "r"):
    with k.part(f"arm_{n}", "ink_green", smooth=45) as p:
        box(p, (0.05, 0.12, 0.066), (0, -0.042, 0), 0.013)
        box(p, (0.047, 0.046, 0.06), (0, -0.119, 0), 0.013, tone="white")
    with k.part(f"leg_{n}", "coal", smooth=45) as p:
        box(p, (0.072, 0.15, 0.082), (0, -0.075, 0), 0.013)

FIG = ("torso", "head", "arm_l", "arm_r", "leg_l", "leg_r")
k.export(rays=28, dist=0.17, floor=False, skip=("flag", "glow", "mover", "mover_core", "hair"), apart=tuple((n,) for n in FIG))
