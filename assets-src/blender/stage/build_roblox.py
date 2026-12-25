"""
Roblox: what both islands share. Three clouds, the portal from the game's lobby
(a white board with a coloured light in it), and a small player made of blocks,
in black and with a dark red cap.

  blender --background --factory-startup --python assets-src/blender/stage/build_roblox.py

All of them are modelled in the origin; the scene puts them where they belong.
The islands: build_windmill.py and build_plastic.py.
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit, fillet  # noqa: E402
from sdf import egg, handmade, join, mesh  # noqa: E402

k = Kit("roblox")

puffs = {
    "a": [((0.0, 0.0, 0.0), 0.105), ((0.12, 0.02, 0.02), 0.085), ((-0.125, 0.01, 0.0), 0.088), ((0.05, 0.065, -0.01), 0.078), ((-0.055, 0.058, 0.03), 0.07), ((0.21, -0.012, 0.0), 0.055), ((-0.215, -0.008, 0.01), 0.058), ((0.03, -0.02, 0.07), 0.07)],
    "b": [((0.0, 0.0, 0.0), 0.088), ((0.095, -0.01, 0.01), 0.066), ((-0.085, 0.012, 0.01), 0.07), ((-0.015, 0.055, 0.0), 0.062), ((0.05, 0.03, 0.045), 0.05), ((-0.15, -0.012, 0), 0.042)],
    "c": [((0.0, 0.0, 0.0), 0.05), ((0.072, -0.006, 0.004), 0.041), ((-0.068, -0.01, 0.0), 0.037), ((0.026, 0.036, 0.0), 0.037), ((-0.03, 0.022, 0.012), 0.03), ((0.118, -0.016, 0.0), 0.025)],
}
for name, balls in puffs.items():
    with k.part(f"cloud_{name}", "own", smooth=180) as p:
        def f(q, balls=balls):
            d = None
            for c, r in balls:
                e = egg(q, c, (r * 1.08, r * 0.92, r))
                d = e if d is None else join(d, e, 0.026)
            return d + handmade(q, 0.007, 0.002, 11)

        p.add(mesh(f, (-0.34, -0.17, -0.17), (0.34, 0.2, 0.2), {"a": 0.0205, "b": 0.0185, "c": 0.0135}[name]))

k.pivot("portal", (0, 0, 0))
with k.part("gate", "own", parent="portal", smooth=36) as p:
    p.plate(fillet([(-0.064, 0.0), (-0.036, 0.0), (-0.036, 0.112), (0.036, 0.112), (0.036, 0.0), (0.064, 0.0), (0.064, 0.158), (-0.064, 0.158)], [0.002, 0.001, 0.003, 0.003, 0.001, 0.002, 0.008, 0.008], 3), 0.026, bevel=0.003, bseg=2)
with k.part("light", "own", parent="portal", smooth=36) as p:
    p.box((0.072, 0.112, 0.008), (0, 0.056, 0), r=0.001, seg=1)

k.pivot("hero", (0, 0, 0))
k.pivot("hips", (0, 0.041, 0), parent="hero")
with k.part("chest", "own", parent="hips", smooth=36) as p:
    p.box((0.042, 0.04, 0.022), (0, 0.0205, 0), r=0.0028, seg=1)
with k.part("skull", "own", pivot=(0, 0.041, 0), parent="hips", smooth=40) as p:
    p.box((0.0265, 0.0255, 0.0255), (0, 0.0135, 0), r=0.0062, seg=3)
with k.part("sight", "own", parent="skull", smooth=40) as p:
    for x in (-0.0058, 0.0058):
        p.box((0.0032, 0.0062, 0.0014), (x, 0.014, 0.0128), r=0.0006, seg=1)
with k.part("cap", "own", parent="skull", smooth=46) as p:
    p.lathe([(0.0, 0.0365), (0.0065, 0.0355), (0.0125, 0.0318), (0.0158, 0.0265), (0.0166, 0.0215), (0.0, 0.0215)], seg=22)
    p.plate(fillet([(-0.0145, 0.0), (0.0145, 0.0), (0.0115, 0.0145), (-0.0115, 0.0145)], [0.001, 0.001, 0.006, 0.006], 3), 0.003, (0, 0.0225, 0.0115), axis="y", bevel=0.0008, rot=(180, 0, 0), bseg=1)
for s, n in ((-1, "l"), (1, "r")):
    with k.part(f"arm_{n}", "own", pivot=(s * 0.0288, 0.037, 0), parent="hips", smooth=36) as p:
        p.box((0.0145, 0.031, 0.0165), (0, -0.0125, 0), r=0.0024, seg=1)
    with k.part(f"palm_{n}", "own", parent=f"arm_{n}", smooth=36) as p:
        p.box((0.0143, 0.0085, 0.0163), (0, -0.0322, 0), r=0.0024, seg=1)
    with k.part(f"leg_{n}", "own", pivot=(s * 0.0108, 0.041, 0), parent="hero", smooth=36) as p:
        p.box((0.0185, 0.041, 0.0205), (0, -0.0205, 0), r=0.0024, seg=1)

puff = tuple(f"cloud_{n}" for n in puffs)
door = ("gate", "light")
hero = ("chest", "skull", "sight", "cap", "arm_l", "arm_r", "palm_l", "palm_r", "leg_l", "leg_r")
k.export(rays=26, dist=0.13, floor=False, skip=("light",), apart=(*[(c,) for c in puff], door, hero))
