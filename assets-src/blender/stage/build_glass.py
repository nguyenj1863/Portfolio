"""
The tumbler of iced matcha: full on the homepage, and nearly finished on the
contact scene.

  blender --background --factory-startup --python assets-src/blender/stage/build_glass.py

Everything is in the glass's own frame (0.95 tall, the centre of its base at
the origin); the scenes scale it. The drink's shader (stipple/glass.ts) knows
the bore: radius 0.247 at y 0.115, widening by 0.0503 per unit.

  glass        fluted tumbler with a heavy base
  drink        the liquid's wall, cut off at its level by the shader
  surface      a unit disc the shader lays over the bore
  ice_0..4     cubes, pivots at their centres; extras.half is half their size
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402
from kit import Kit  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

OUT_R0, OUT_R1, H = 0.257, 0.3, 0.95
IN_R0, IN_R1 = 0.247, 0.289


def outer_r(y):
    return OUT_R0 + (y - 0.04) * (OUT_R1 - OUT_R0) / (H - 0.04)


def inner_r(y):
    return IN_R0 + (y - 0.115) * (IN_R1 - IN_R0) / (0.95 - 0.115)


k = Kit("glass")

with k.part("glass", "glass", smooth=50) as p:
    prof = [(0.0, 0.016), (0.12, 0.012), (0.2, 0.006), (0.232, 0.0), (0.248, 0.006), (0.255, 0.02)]
    prof += lib.densify([(OUT_R0, 0.04), (OUT_R1, H)], 0.04)
    prof += [(0.3015, 0.956), (0.299, 0.962), (0.294, 0.963), (0.29, 0.957)]
    prof += lib.densify([(IN_R1, 0.95), (IN_R0, 0.115)], 0.09)
    prof += [(0.24, 0.1), (0.2, 0.094), (0.1, 0.091), (0.0, 0.09)]
    bm = lib.lathe(prof, 120)
    for v in bm.verts:
        r, z = math.hypot(v.co.x, v.co.y), v.co.z
        if z < 0.03 or z > 0.5 or abs(r - outer_r(z)) > 0.004:
            continue
        a = math.atan2(v.co.y, v.co.x)
        w = min(1.0, (z - 0.03) / 0.05) * (1.0 - max(0.0, min(1.0, (z - 0.36) / 0.14)))
        s = 1.0 + 0.02 * w * math.cos(20 * a)
        v.co.x *= s
        v.co.y *= s
    p.add(bm, base=Matrix.Rotation(-math.pi / 2, 4, "X"))

with k.part("drink", "own", smooth=50) as p:
    top = 0.9
    prof = [(0.0, 0.098), (0.12, 0.099), (0.21, 0.101), (0.236, 0.106), (inner_r(0.12) - 0.005, 0.12)]
    prof += lib.densify([(inner_r(0.12) - 0.005, 0.12), (inner_r(top) - 0.005, top)], 0.05)[1:]
    p.lathe(prof, seg=96)

with k.part("surface", "own") as p:
    p.lathe([(r / 16, 0.0) for r in range(17)], seg=72)

for i, (size, seed) in enumerate([(0.17, 3), (0.158, 5), (0.15, 8), (0.142, 11), (0.13, 14)]):
    sx = size * (0.94 + 0.08 * ((seed * 37) % 7) / 6)
    sz = size * (0.92 + 0.1 * ((seed * 53) % 5) / 4)
    with k.part(f"ice_{i}", "glass", smooth=60, half=[sx / 2, size / 2, sz / 2]) as p:
        bm = lib.round_box(sx, size, sz, 0.017, 3)
        for v in bm.verts:
            v.co += Vector([lib.vnoise((v.co.x * 9, v.co.y * 9, v.co.z * 9), seed + j) for j in range(3)]) * 0.004
        p.add(bm)

k.export(floor=False)
