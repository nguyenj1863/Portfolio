"""
GreenShift: what stands in and on the miniature Toronto. The city itself, its
neighbourhoods, parks and buildings, comes out of the open data
(assets-src/data/toronto.py) and is put together by the scene.

  blender --background --factory-startup --python assets-src/blender/stage/build_greenshift.py

  basin, basin_rim          the round basin the lake lies in
  cn, cn_led                the tower; the light on its shaft grows from its foot
  dome, dome_field, dome_half    the stadium; the scene makes the second half of its roof
  tram                      half a streetcar (the scene makes the other half)
  ferry                     goes both ways, like the real ones
  collar, cap, glow         a button that floats in the lake (one of three)
  icon_tree, icon_trunk / icon_house, icon_board (uv) / icon_mast > icon_jib > icon_hook    what stands on them
  tree_a, tree_b, house, crane, notice     single pieces the scene repeats
  board > board_sheet (uv)  the panel at the back
  hit_*                     what the pointer meets
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit, rrect  # noqa: E402

k = Kit("greenshift")
WATER = 0.18

# ---------------------------------------------------------------------------
# the basin
# ---------------------------------------------------------------------------
with k.part("basin", "shell") as p:
    p.lathe([(1.150, 0.0), (1.158, 0.004), (1.158, 0.168)], seg=120)
    p.drop(lambda c, n: n.y < -0.5)
with k.part("basin_rim", "white") as p:
    p.lathe([(1.150, 0.160), (1.168, 0.160), (1.174, 0.166), (1.174, 0.196), (1.168, 0.202), (1.146, 0.202), (1.140, 0.196), (1.140, 0.160)], seg=144)
    p.drop(lambda c, n: n.y < -0.5)
    p.lathe([(1.160, 0.0), (1.166, 0.004), (1.166, 0.020), (1.160, 0.024)], seg=120, tone="graphite")

# ---------------------------------------------------------------------------
# the tower
# ---------------------------------------------------------------------------
leg = [(0.0, 0.0), (0.056, 0.0), (0.0545, 0.012), (0.043, 0.070), (0.034, 0.150), (0.0265, 0.260), (0.0205, 0.400), (0.0165, 0.540), (0.0150, 0.632), (0.0, 0.632)]
with k.part("cn", "white") as p:
    p.cyl(0.0165, 0.632, (0, 0.316, 0), r2=0.0125, seg=6, bevel=0)
    for a in (90, 210, 330):
        p.plate(leg, 0.0125, axis="z", bevel=0.0012, bseg=1, rot=(0, a, 0))
    # the pod: the soft ring, then its floors
    p.lathe([(0.012, 0.618), (0.030, 0.628), (0.046, 0.638), (0.0535, 0.646), (0.0560, 0.654), (0.0535, 0.662), (0.049, 0.665)], seg=40)
    p.lathe([(0.049, 0.664), (0.049, 0.6705)], seg=40, tone="graphite")
    p.lathe([(0.049, 0.6705), (0.0505, 0.6712), (0.0505, 0.6765), (0.049, 0.677)], seg=40)
    p.lathe([(0.049, 0.677), (0.049, 0.6845)], seg=40, tone="graphite")
    p.lathe([(0.049, 0.6845), (0.050, 0.6855), (0.049, 0.691), (0.040, 0.698), (0.028, 0.704), (0.016, 0.712), (0.0115, 0.722)], seg=40)
    p.cyl(0.0115, 0.088, (0, 0.764, 0), r2=0.0085, seg=12, bevel=0)
    p.lathe([(0.0085, 0.800), (0.0175, 0.8075), (0.0190, 0.812)], seg=24)
    p.lathe([(0.0190, 0.812), (0.0190, 0.8185)], seg=24, tone="graphite")
    p.lathe([(0.0190, 0.8185), (0.0175, 0.8235), (0.0090, 0.829), (0.0062, 0.834)], seg=24)
    p.cyl(0.0060, 0.066, (0, 0.866, 0), seg=10, bevel=0)
    p.cyl(0.0074, 0.004, (0, 0.900, 0), seg=10, bevel=0)
    p.cyl(0.0042, 0.060, (0, 0.931, 0), seg=8, bevel=0)
    p.cyl(0.0053, 0.0035, (0, 0.962, 0), seg=8, bevel=0)
    p.cyl(0.0024, 0.068, (0, 0.997, 0), r2=0.0014, seg=8, bevel=0)
    # the building at its foot
    p.lathe([(0.0, 0.016), (0.030, 0.016), (0.052, 0.012), (0.058, 0.008), (0.058, 0.0)], seg=6)
with k.part("cn_led", "green") as p:
    for a in (30, 150, 270):
        c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
        p.tube([(0.0205 * c, 0.02, 0.0205 * s), (0.0150 * c, 0.622, 0.0150 * s)], 0.0034, seg=6, smooth=False, samples=2)

# ---------------------------------------------------------------------------
# the stadium: its roof opens
# ---------------------------------------------------------------------------
DR = 0.050
with k.part("dome", "white") as p:
    p.lathe([(DR + 0.003, 0.0), (DR + 0.003, 0.020), (DR + 0.001, 0.022), (DR - 0.005, 0.022), (DR - 0.005, 0.006)], seg=40)
    p.lathe([(DR + 0.0036, 0.006), (DR + 0.0036, 0.014)], seg=40, tone="graphite")
    p.box((0.030, 0.012, 0.014), (0, 0.006, DR + 0.004), r=0.001, seg=1, tone="graphite")
with k.part("dome_field", "green") as p:
    p.cyl(DR - 0.005, 0.004, (0, 0.006, 0), seg=36, bevel=0)
    p.plate([(0, -0.030), (0.017, -0.012), (0, 0.006), (-0.017, -0.012)], 0.002, (0, 0.0085, 0.008), axis="y", bevel=0, tone="white")
with k.part("dome_half", "white", (0, 0.022, 0)) as p:
    prof = [(DR * math.cos(a), 0.034 * math.sin(a)) for a in (math.pi / 2 * i / 7 for i in range(8))]
    p.lathe([(max(1e-5, r), y) for r, y in prof], seg=40)
    p.drop(lambda c, n: c.z > 0.0)
    for i in range(1, 7):
        a = math.pi * i / 7 + math.pi
        p.tube([(DR * 1.006 * math.cos(b) * math.cos(a), 0.0345 * math.sin(b), DR * 1.006 * math.cos(b) * math.sin(a)) for b in (math.pi / 2 * j / 6 for j in range(7))], 0.0011, seg=5, smooth=False, tone="steel")

# ---------------------------------------------------------------------------
# what moves about
# ---------------------------------------------------------------------------
with k.part("tram", "white") as p:
    # half a streetcar: the nose at +x, the joint at 0
    L, W, H = 0.082, 0.030, 0.034
    side = [(0, 0), (L - 0.008, 0), (L, 0.006), (L - 0.001, 0.018), (L - 0.010, H), (0, H)]
    p.plate(side, W, (0, 0.009, 0), axis="z", bevel=0.003, bseg=2)
    for s in (-1, 1):
        for i in range(4):
            p.box((0.0145, 0.0135, 0.001), (0.0115 + i * 0.0172, 0.030, s * (W / 2 + 0.0001)), r=0, tone="rubber")
        p.box((L - 0.010, 0.0042, 0.001), (L / 2 - 0.004, 0.0165, s * (W / 2 + 0.0002)), r=0, tone="green")
    p.box((0.002, 0.0135, W - 0.007), (L - 0.0030, 0.0320, 0), r=0, rot=(0, 0, 28), tone="rubber")
    p.box((0.002, 0.004, W - 0.012), (L - 0.0003, 0.0165, 0), r=0, tone="green")
    p.box((L - 0.026, 0.005, W - 0.012), (L / 2 - 0.004, 0.0455, 0), r=0.0015, seg=1, tone="steel")
    p.box((L - 0.014, 0.008, W - 0.006), (L / 2 - 0.003, 0.0055, 0), r=0.001, seg=1, tone="rubber")
    p.box((0.007, H - 0.006, W - 0.006), (-0.002, 0.009 + H / 2, 0), r=0.001, seg=1, tone="rubber")
with k.part("ferry", "white") as p:
    hull = [(-0.088, 0), (-0.066, -0.026), (0.066, -0.026), (0.088, 0), (0.066, 0.026), (-0.066, 0.026)]
    p.plate([(x * 0.94, y * 0.90) for x, y in hull], 0.014, (0, 0.004, 0), axis="y", bevel=0.002, bseg=1, tone="rubber")
    p.plate(hull, 0.010, (0, 0.015, 0), axis="y", bevel=0.002, bseg=1)
    p.plate([(x * 1.012, y * 1.02) for x, y in hull], 0.003, (0, 0.0135, 0), axis="y", bevel=0, tone="green")
    p.box((0.112, 0.018, 0.042), (0, 0.029, 0), r=0.003, seg=1)
    for s in (-1, 1):
        for i in range(6):
            p.box((0.011, 0.009, 0.001), (-0.044 + i * 0.0176, 0.030, s * 0.0212), r=0, tone="rubber")
    p.box((0.126, 0.003, 0.050), (0, 0.0392, 0), r=0.001, seg=1)
    p.box((0.066, 0.014, 0.032), (0, 0.0475, 0), r=0.0025, seg=1)
    for s in (-1, 1):
        p.box((0.050, 0.006, 0.001), (0, 0.049, s * 0.0161), r=0, tone="rubber")
        p.box((0.014, 0.014, 0.024), (s * 0.047, 0.047, 0), r=0.002, seg=1)
        p.box((0.001, 0.006, 0.018), (s * 0.0542, 0.049, 0), r=0, tone="rubber")
    p.cyl(0.0085, 0.024, (0, 0.066, 0), seg=16, bevel=0.0012, tone="green", bseg=1)
    p.cyl(0.0089, 0.005, (0, 0.0765, 0), seg=16, bevel=0, tone="rubber")
    p.cyl(0.0012, 0.030, (0.024, 0.068, 0), seg=6, bevel=0, tone="steel")

# ---------------------------------------------------------------------------
# the three buttons in the lake, and what stands on them
# ---------------------------------------------------------------------------
with k.part("collar", "graphite") as p:
    p.lathe([(0.098, 0.030), (0.108, 0.034), (0.118, 0.030), (0.124, 0.018), (0.122, 0.002), (0.114, -0.010), (0.098, -0.010)], seg=56)
    for i in range(12):
        a = math.tau * i / 12
        p.box((0.010, 0.004, 0.006), (0.1165 * math.sin(a), 0.0305, 0.1165 * math.cos(a)), r=0.001, seg=1, rot=(0, math.degrees(a), 0), tone="steel")
with k.part("glow", "green") as p:
    p.ring(0.0985, 0.0042, (0, 0.0335, 0), seg=56, rseg=8)
with k.part("cap", "white") as p:
    p.lathe([(0.0, 0.052), (0.082, 0.052), (0.090, 0.049), (0.0945, 0.042), (0.0945, 0.0)], seg=56)
with k.part("icon_tree", "powder", (0, 0.052, 0)) as p:
    for x, y, z, r in ((0, 0.165, 0, 0.072), (-0.048, 0.125, 0.012, 0.050), (0.050, 0.130, -0.006, 0.052), (0.008, 0.115, 0.046, 0.046), (0.012, 0.222, -0.004, 0.047)):
        p.ball(r, (x, y, z), seg=22, squash=(1, 0.94, 1))
with k.part("icon_trunk", "graphite", (0, 0.052, 0)) as p:
    p.tube([(0, 0, 0), (0.002, 0.05, 0), (0, 0.13, 0)], 0.0125, seg=10, taper=lambda u: 1.35 - 0.7 * u)
    p.tube([(0, 0.055, 0), (0.028, 0.095, -0.002), (0.044, 0.125, -0.004)], 0.0055, seg=8)
    p.tube([(0, 0.045, 0), (-0.026, 0.080, 0.006), (-0.042, 0.115, 0.010)], 0.0055, seg=8)
with k.part("icon_house", "white", (0, 0.052, 0)) as p:
    p.box((0.112, 0.078, 0.080), (0, 0.039, -0.014), r=0.002, seg=1)
    p.plate([(-0.056, 0), (0.056, 0), (0, 0.052)], 0.080, (0, 0.0775, -0.014), axis="z", bevel=0.001, bseg=1)
    for s in (-1, 1):
        p.box((0.0800, 0.0065, 0.096), (s * 0.0330, 0.1035, -0.014), r=0.001, seg=1, rot=(0, 0, -s * 43), tone="graphite")
    p.box((0.015, 0.036, 0.015), (0.030, 0.128, -0.026), r=0.001, seg=1, tone="steel")
    p.box((0.024, 0.044, 0.004), (0.022, 0.022, 0.0265), r=0.0006, seg=1, tone="green")
    p.ball(0.002, (0.0135, 0.022, 0.0295), seg=8, tone="steel")
    p.box((0.032, 0.026, 0.003), (-0.024, 0.040, 0.0265), r=0.0004, seg=1, tone="rubber")
    p.box((0.002, 0.026, 0.004), (-0.024, 0.040, 0.0272), r=0)
    p.box((0.032, 0.002, 0.004), (-0.024, 0.040, 0.0272), r=0)
    p.cyl(0.0095, 0.003, (0, 0.098, 0.0262), axis="z", seg=20, bevel=0, tone="rubber")
    # the post its sign hangs from
    p.box((0.0055, 0.118, 0.0055), (-0.066, 0.059, 0.052), r=0.0008, seg=1, tone="graphite")
    p.box((0.108, 0.0055, 0.0055), (-0.016, 0.115, 0.052), r=0.0008, seg=1, tone="graphite")
with k.part("icon_board", "own", (-0.013, 0.163, 0.052)) as p:
    p.sheet(0.094, 0.050, (0, -0.030, 0), thick=0.003)


def lattice(p, w, h, n, bar, tone=1.0, x=0.0, y=0.0):
    """a square mast of four posts and a zigzag on every side"""
    for sx in (-1, 1):
        for sz in (-1, 1):
            p.box((bar, h, bar), (x + sx * w / 2, y + h / 2, sz * w / 2), r=0, tone=tone)
    for i in range(n):
        a, b = y + h * i / n, y + h * (i + 1) / n
        s = 1 if i % 2 else -1
        for z in (-1, 1):
            p.tube([(x - s * w / 2, a, z * w / 2), (x + s * w / 2, b, z * w / 2)], bar * 0.42, seg=4, smooth=False, samples=2, tone=tone)
            p.tube([(x + z * w / 2, a, s * w / 2), (x + z * w / 2, b, -s * w / 2)], bar * 0.42, seg=4, smooth=False, samples=2, tone=tone)
        p.box((w + bar, bar * 0.8, bar * 0.8), (x, b, w / 2), r=0, tone=tone)
        p.box((w + bar, bar * 0.8, bar * 0.8), (x, b, -w / 2), r=0, tone=tone)


with k.part("icon_mast", "graphite", (0.030, 0.052, -0.012)) as p:
    p.box((0.046, 0.010, 0.046), (0, 0.005, 0), r=0.001, seg=1, tone="steel")
    lattice(p, 0.022, 0.240, 8, 0.0042, y=0.010)
    # what it is building: two floors and the columns of the third
    for y in (0.0, 0.036, 0.072):
        p.box((0.080, 0.005, 0.066), (-0.066, 0.004 + y, 0.014), r=0.0006, seg=1, tone="white")
        if y < 0.07:
            for x in (-0.034, 0.0, 0.034):
                for z in (-0.026, 0.026):
                    p.box((0.006, 0.034, 0.006), (-0.066 + x, 0.022 + y, 0.014 + z), r=0, tone="white")
with k.part("icon_jib", "graphite", (0, 0.254, 0), parent="icon_mast") as p:
    p.cyl(0.015, 0.008, (0, 0.002, 0), seg=16, bevel=0.001, tone="steel", bseg=1)
    p.box((0.020, 0.018, 0.016), (0.004, 0.012, 0.018), r=0.0015, seg=1, tone="green")
    for z in (-0.007, 0.007):
        p.box((0.210, 0.0036, 0.0036), (-0.040, 0.012, z), r=0)
    p.box((0.150, 0.0036, 0.0036), (-0.070, 0.026, 0), r=0)
    for i in range(9):
        x = 0.004 - i * 0.0165
        for z in (-0.007, 0.007):
            p.tube([(x, 0.012, z), (x - 0.00825, 0.026, 0)], 0.0011, seg=4, smooth=False, samples=2)
            p.tube([(x - 0.00825, 0.026, 0), (x - 0.0165, 0.012, z)], 0.0011, seg=4, smooth=False, samples=2)
    p.box((0.024, 0.022, 0.022), (0.052, 0.004, 0), r=0.0015, seg=1, tone="steel")
    p.box((0.005, 0.040, 0.005), (0, 0.030, 0), r=0)
    p.tube([(0, 0.049, 0), (-0.100, 0.027, 0)], 0.0011, seg=4, smooth=False, samples=2)
    p.tube([(0, 0.049, 0), (0.056, 0.014, 0)], 0.0011, seg=4, smooth=False, samples=2)
with k.part("icon_hook", "green", (-0.084, 0.010, 0), parent="icon_jib") as p:
    p.box((0.012, 0.006, 0.016), (0, 0, 0), r=0.001, seg=1, tone="steel")
    p.cyl(0.0011, 0.070, (0, -0.036, 0), seg=5, bevel=0, tone="graphite")
    p.tube([(0, -0.068, 0), (-0.017, -0.084, 0.0)], 0.0009, seg=4, smooth=False, samples=2, tone="graphite")
    p.tube([(0, -0.068, 0), (0.017, -0.084, 0.0)], 0.0009, seg=4, smooth=False, samples=2, tone="graphite")
    p.box((0.044, 0.008, 0.014), (0, -0.088, 0), r=0.001, seg=1)

# ---------------------------------------------------------------------------
# single pieces the scene repeats
# ---------------------------------------------------------------------------
with k.part("tree_a", "matcha", smooth=60) as p:
    p.cyl(0.0032, 0.014, (0, 0.006, 0), seg=5, bevel=0, tone="graphite")
    p.ball(0.0135, (0, 0.0235, 0), seg=9, squash=(1, 1.08, 1))
with k.part("tree_b", "matcha", smooth=30) as p:
    p.cyl(0.0030, 0.012, (0, 0.005, 0), seg=5, bevel=0, tone="graphite")
    p.cyl(0.0125, 0.020, (0, 0.019, 0), r2=0.0035, seg=7, bevel=0)
    p.cyl(0.0095, 0.018, (0, 0.032, 0), r2=0.0004, seg=7, bevel=0)
with k.part("house", "white", smooth=20) as p:
    p.box((0.028, 0.015, 0.022), (0, 0.0075, 0), r=0)
    p.plate([(-0.0165, 0), (0.0165, 0), (0, 0.0125)], 0.0245, (0, 0.0150, 0), axis="z", bevel=0, tone="graphite")
    p.box((0.0055, 0.009, 0.0006), (0.005, 0.0045, 0.0112), r=0, tone="graphite")
    p.box((0.0070, 0.0055, 0.0006), (-0.006, 0.0085, 0.0112), r=0, tone="graphite")
with k.part("crane", "green", smooth=20) as p:
    p.box((0.016, 0.006, 0.016), (0, 0.003, 0), r=0, tone="graphite")
    p.box((0.0062, 0.150, 0.0062), (0, 0.078, 0), r=0)
    p.box((0.118, 0.0052, 0.0052), (-0.034, 0.154, 0), r=0)
    p.box((0.012, 0.010, 0.010), (0.021, 0.150, 0), r=0, tone="graphite")
    p.box((0.0045, 0.020, 0.0045), (0, 0.166, 0), r=0)
    p.tube([(0, 0.176, 0), (-0.072, 0.156, 0)], 0.0010, seg=4, smooth=False, samples=2, tone="graphite")
    p.box((0.0016, 0.046, 0.0016), (-0.062, 0.130, 0), r=0, tone="graphite")
    p.box((0.016, 0.006, 0.008), (-0.062, 0.106, 0), r=0, tone="white")
with k.part("notice", "white", smooth=20) as p:
    p.box((0.0045, 0.074, 0.0045), (-0.023, 0.037, 0), r=0, tone="graphite")
    p.box((0.052, 0.0040, 0.0045), (0, 0.072, 0), r=0, tone="graphite")
    p.box((0.044, 0.027, 0.0035), (0.003, 0.0535, 0), r=0)
    p.box((0.034, 0.0050, 0.0045), (0.003, 0.0590, 0), r=0, tone="green")
    p.box((0.026, 0.0035, 0.0045), (0.003, 0.0490, 0), r=0, tone="graphite")

# ---------------------------------------------------------------------------
# the panel at the back
# ---------------------------------------------------------------------------
# it leans like the tables in a museum, so the city hides it from the front
k.pivot("board", (0, WATER + 0.020, -0.93), rot=(-60, 180, 0))
BW, BH = 0.98, 0.31
with k.part("board_frame", "white", parent="board") as p:
    p.plate(rrect(BW + 0.036, BH + 0.036, 0.016, 4), 0.022, (0, BH / 2, -0.012), bevel=0.004, bseg=2)
with k.part("board_foot", "graphite") as p:
    for s in (-1, 1):
        p.box((0.024, 0.150, 0.024), (s * 0.38, WATER + 0.070, -0.690), r=0.002, seg=1)
        p.box((0.030, 0.012, 0.270), (s * 0.38, WATER + 0.002, -0.800), r=0.002, seg=1)
with k.part("board_sheet", "own", (0, BH / 2, 0.0035), parent="board") as p:
    p.sheet(BW, BH)

# ---------------------------------------------------------------------------
# what the pointer meets
# ---------------------------------------------------------------------------
with k.part("hit_cn", "stand") as p:
    p.cyl(0.056, 0.72, (0, 0.36, 0), seg=10, bevel=0)
    p.cyl(0.026, 0.33, (0, 0.87, 0), seg=8, bevel=0)
with k.part("hit_dome", "stand") as p:
    p.cyl(0.056, 0.062, (0, 0.030, 0), seg=12, bevel=0)
with k.part("hit_tram", "stand") as p:
    p.box((0.176, 0.060, 0.046), (0, 0.028, 0), r=0)
with k.part("hit_ferry", "stand") as p:
    p.box((0.190, 0.095, 0.070), (0, 0.040, 0), r=0)
with k.part("hit_button", "stand") as p:
    p.cyl(0.125, 0.070, (0, 0.022, 0), seg=16, bevel=0)
    p.cyl(0.088, 0.270, (0, 0.185, 0), seg=12, bevel=0)
with k.part("hit_board", "stand", parent="board") as p:
    p.box((BW + 0.03, BH + 0.03, 0.03), (0, BH / 2, -0.01), r=0)

k.export(
    dist=0.08,
    floor=False,
    apart=[
        ("cn", "cn_led"), ("dome", "dome_field", "dome_half"), ("tram",), ("ferry",), ("collar", "glow", "cap"),
        ("icon_tree", "icon_trunk"), ("icon_house", "icon_board"), ("icon_mast", "icon_jib", "icon_hook"),
        ("tree_a",), ("tree_b",), ("house",), ("crane",), ("notice",),
    ],
)
