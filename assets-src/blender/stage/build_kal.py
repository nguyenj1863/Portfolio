"""
Kal-Polymers: a plastics recycling factory, cut open like an architect's model.

  blender --background --factory-startup --python assets-src/blender/stage/build_kal.py

The front half of the roof and of the side walls is cut away, and the cut is one
line of paint all round (`cut`): the outline of a factory. Inside, nine
production lines run toward the viewer. What they work on comes out of the silo
outside, through one pipe along all nine hoppers. Over them hangs the one big
dashboard; at the right, on a gallery, is the control room.

A line is modelled once (`line_*`, its middle at x = 0) and the runtime makes
nine of it (scenes/kal.ts has the same numbers: LINES, PITCH, BELT, SCREENS).

Whatever shows something is a sheet called screen_*; there are twenty of them,
as there were in the factory: nine at the lines (line_screen), the dashboard,
and ten more.
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit, fillet, rrect  # noqa: E402

k = Kit("kal")

FLOOR = 0.1
L, R = -0.86, 1.04  # the outsides of the side walls
BACK, FRONT = -0.56, 0.54
T = 0.034
VALLEY, RIDGE = 1.2, 1.44
CUT = -0.14  # the roof ends here
TEETH = 4
STEP = (R - L) / TEETH
RISE = RIDGE - VALLEY
D = T / math.cos(math.atan2(RISE, STEP))  # the roof's thickness, straight up

LINES = 9
PITCH = 0.168
FIRST = -0.735
BELT = ((0.05, 0.268), (0.345, 0.182))  # z and y of its two ends
BOX = 0.392
HEADER = (0.6, -0.2)  # y and z of the pipe along the hoppers


def zigzag(off=0.0):
    """The roof from the front: /|/|/|/| ; its upper side, or one that lies this far below it."""
    top = []
    for i in range(TEETH):
        x0, x1 = L + i * STEP, L + (i + 1) * STEP
        top += [(x0, VALLEY - off), (x1 - (off and T / 2), RIDGE - off)]
    return top


def shell():
    """And how thick it is."""
    out = [*zigzag(), (R, VALLEY - D)]
    for i in reversed(range(TEETH)):
        x0, x1 = L + i * STEP, L + (i + 1) * STEP
        out += [(x1 - T, VALLEY - D), (x1 - T, VALLEY - D + RISE * (1 - T / STEP)), (x0, VALLEY - D)]
    # (where two teeth meet the same corner comes twice)
    return [q for i, q in enumerate(out) if i == 0 or math.dist(q, out[i - 1]) > 1e-4]


# ---------------------------------------------------------------------------
# what it stands on
# ---------------------------------------------------------------------------
with k.part("base", "own", smooth=40, flat=True) as p:
    p.box((2.3, 0.06, 1.24), (-0.02, 0.03, -0.02), r=0.012, seg=3)
with k.part("floor", "own", smooth=30, flat=True) as p:
    p.box((R - L, FLOOR - 0.055, FRONT - BACK), ((L + R) / 2, (FLOOR + 0.055) / 2, (FRONT + BACK) / 2), r=0.002, seg=1)

# ---------------------------------------------------------------------------
# the building
# ---------------------------------------------------------------------------
SIDE = [(-FRONT, FLOOR), (-FRONT, FLOOR + 0.05), (-CUT, VALLEY - D), (-BACK, VALLEY - D), (-BACK, FLOOR)]
WINDOWS = [(L + STEP * (i + 0.5), 0.86, 0.29, 0.27) for i in range(TEETH)]
with k.part("walls", "own", smooth=30, flat=True) as p:
    for x in (L + T / 2, R - T / 2):
        # (its outline is in -z and y)
        p.plate(SIDE, T, (x, 0, 0), axis="z", bevel=0.0015, bseg=1, rot=(0, 90, 0))
    holes = [list(reversed([(x - w / 2, y - h / 2), (x + w / 2, y - h / 2), (x + w / 2, y + h / 2), (x - w / 2, y + h / 2)])) for x, y, w, h in WINDOWS]
    p.plate([(L, FLOOR), (R, FLOOR), (R, VALLEY), *reversed([(x, y) for x, y in zigzag(D / 2)])], T, (0, 0, BACK + T / 2), bevel=0.0015, bseg=1, holes=holes)
with k.part("roof", "own", smooth=30, flat=True) as p:
    p.plate(shell(), CUT - BACK + 0.03, (0, 0, (CUT + BACK - 0.03) / 2), bevel=0.0015, bseg=1)
    a = math.degrees(math.atan2(RISE, STEP))
    long = math.hypot(RISE, STEP)
    for i in range(TEETH):
        for j in range(6):
            # the seams of its sheets
            p.box((long - 0.012, 0.009, 0.009), (L + (i + 0.5) * STEP - 0.003, (VALLEY + RIDGE) / 2 + 0.004, BACK + 0.02 + j * 0.0735), r=0, seg=0, rot=(0, 0, a))
with k.part("cut", "own", smooth=30, flat=True) as p:
    # where it was cut: one line of paint all round
    e = 0.012
    p.plate(shell(), e, (0, 0, CUT + e / 2), bevel=0.0015, bseg=1)
    (z0, y0), (z1, y1) = (CUT, VALLEY - D), (FRONT, FLOOR + 0.05)
    slope = math.hypot(z1 - z0, y1 - y0)
    for x in (L + T / 2, R - T / 2):
        p.box((T, e, slope + 0.004), (x, (y0 + y1) / 2 + 0.004, (z0 + z1) / 2 + 0.004), r=0.0015, seg=1, rot=(math.degrees(math.atan2(y0 - y1, z1 - z0)), 0, 0))
        p.box((T, 0.1, e), (x, FLOOR, FRONT + e / 2), r=0.0015, seg=1)
    p.box((R - L, 0.045, e), ((L + R) / 2, FLOOR - 0.0225, FRONT + e / 2), r=0.0015, seg=1)
with k.part("frames", "coal", smooth=30, flat=True) as p:
    for x, y, w, h in WINDOWS:
        z = BACK + T / 2
        for s in (-1, 1):
            p.box((w + 0.016, 0.016, T + 0.014), (x, y + s * h / 2, z), r=0.002, seg=1)
            p.box((0.016, h + 0.016, T + 0.014), (x + s * w / 2, y, z), r=0.002, seg=1)
        for i in (-1, 1):
            p.box((0.008, h, 0.01), (x + i * w / 6, y, z), r=0, seg=0)
        p.box((w, 0.008, 0.01), (x, y, z), r=0, seg=0)
    # the north lights: on the upright side of every tooth
    for i in range(1, TEETH + 1):
        x = L + i * STEP + 0.004
        y, h = (VALLEY + RIDGE) / 2 + 0.012, 0.17
        z, w = (CUT + BACK) / 2, 0.33
        for s in (-1, 1):
            p.box((0.012, 0.012, w + 0.012), (x, y + s * h / 2, z), r=0.001, seg=1)
            p.box((0.012, h, 0.012), (x, y, z + s * w / 2), r=0.001, seg=1)
        for j in (-1, 0, 1):
            p.box((0.01, h, 0.007), (x, y, z + j * w / 4), r=0, seg=0)
with k.part("lights", "own", smooth=30, flat=True) as p:
    # their glass
    for i in range(1, TEETH + 1):
        p.box((0.004, 0.17, 0.33), (L + i * STEP + 0.0035, (VALLEY + RIDGE) / 2 + 0.012, (CUT + BACK) / 2), r=0, seg=0)
for i, x in enumerate((L + STEP * 0.84, L + STEP * 2.84)):
    # ventilators that turn with the wind that goes out through them
    y = VALLEY + RISE * 0.84
    with k.part(f"collar_{i}", "nickel", smooth=40) as p:
        p.cyl(0.026, 0.075, (x, y + 0.012, -0.36), bevel=0.003, seg=24)
    with k.part(f"vent_{i}", "nickel", pivot=(x, y + 0.078, -0.36), smooth=50) as p:
        n = 14
        for j in range(n):
            a = 2 * math.pi * j / n
            q = [(0.03 * math.cos(a), -0.028, 0.03 * math.sin(a)), (0.053 * math.cos(a + 0.35), 0.0, 0.053 * math.sin(a + 0.35)), (0.02 * math.cos(a + 0.8), 0.036, 0.02 * math.sin(a + 0.8))]
            p.strip(q, 0.017, 0.003, samples=5, side=(math.cos(a + 1.1), 0.0, math.sin(a + 1.1)))
        p.cyl(0.024, 0.006, (0, 0.037, 0), bevel=0.002, seg=20)
        p.cyl(0.033, 0.006, (0, -0.03, 0), bevel=0.002, seg=20)

# the back: a gate for lorries, a door, and a light over it
with k.part("gate", "own", smooth=30, flat=True) as p:
    p.plate(rrect(0.4, 0.36, 0.004, 1), 0.012, (-0.3, FLOOR + 0.18, BACK - 0.004), bevel=0.001, bseg=1)
    for i in range(8):
        p.box((0.38, 0.032, 0.008), (-0.3, FLOOR + 0.03 + i * 0.043, BACK - 0.011), r=0.002, seg=1, tone=0.92)
    p.box((0.13, 0.27, 0.014), (0.36, FLOOR + 0.135, BACK - 0.005), r=0.002, seg=1)
with k.part("fittings", "coal", smooth=36, flat=True) as p:
    for s in (-1, 1):
        p.box((0.018, 0.39, 0.024), (-0.3 + s * 0.209, FLOOR + 0.195, BACK - 0.008), r=0.002, seg=1)
    p.box((0.46, 0.05, 0.05), (-0.3, FLOOR + 0.385, BACK - 0.022), r=0.006, seg=2)
    p.box((0.2, 0.012, 0.09), (0.36, FLOOR + 0.31, BACK - 0.045), r=0.003, seg=1)
    p.cyl(0.006, 0.02, (0.315, FLOOR + 0.13, BACK - 0.018), axis="z", bevel=0.002, seg=12)
    # and what carries the gallery and the dashboard
    p.box((0.024, 0.55, 0.024), (0.706, FLOOR + 0.275, -0.085), r=0.003, seg=1)
    p.box((R - L - 2 * T, 0.032, 0.026), ((L + R) / 2, VALLEY - D - 0.012, CUT - 0.02), r=0.003, seg=1)

# ---------------------------------------------------------------------------
# the silo, and the one pipe that feeds all nine
# ---------------------------------------------------------------------------
SX, SZ, SR = -1.025, -0.2, 0.128
with k.part("silo", "cast", smooth=40) as p:
    prof = [(0.0, 0.265), (0.03, 0.265), (0.034, 0.27), (SR, 0.415)]
    # rolled sheet: a ring every few centimetres
    y = 0.42
    while y < 1.2:
        prof += [(SR, y), (SR + 0.004, y + 0.007), (SR, y + 0.014)]
        y += 0.074
    prof += [(SR, 1.215), (SR + 0.006, 1.222), (SR + 0.006, 1.23), (0.05, 1.292), (0.05, 1.312), (0.044, 1.318), (0.0, 1.318)]
    p.lathe(prof, (SX, 0, SZ), seg=56)
with k.part("legs", "coal", smooth=36) as p:
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2
        x, z = SX + 0.118 * math.cos(a), SZ + 0.118 * math.sin(a)
        p.box((0.02, 0.38, 0.02), (x, 0.245, z), r=0.002, seg=1)
        p.box((0.045, 0.008, 0.045), (x, 0.064, z), r=0.002, seg=1)
    p.ring(0.118, 0.008, (SX, 0.21, SZ), seg=36, rseg=6)
    # a ladder up its front
    lx, lz = SX + 0.055, SZ + math.sqrt(SR**2 - 0.055**2) + 0.022
    for s in (-1, 1):
        p.box((0.007, 0.9, 0.007), (lx + s * 0.021, 0.8, lz), r=0, seg=0)
    for i in range(15):
        p.box((0.042, 0.005, 0.005), (lx, 0.38 + i * 0.06, lz), r=0, seg=0)
with k.part("stripe", "own", smooth=40) as p:
    # one band of paint
    p.lathe([(SR + 0.0008, 1.02), (SR + 0.0015, 1.021), (SR + 0.0015, 1.079), (SR + 0.0008, 1.08)], (SX, 0, SZ), seg=56)
HY, HZ = HEADER
PX = -0.752
with k.part("pipes", "own", smooth=50) as p:
    r = 0.03
    # out of the silo, through the wall, down, and along the hoppers
    bend = [(PX - 0.07 * math.cos(math.radians(a)) + 0.0, 0.93 - 0.07 + 0.07 * math.sin(math.radians(a)), HZ) for a in range(90, -1, -15)]
    bend = [(2 * (PX - 0.07) - x, y, z) for x, y, z in bend]
    low = [(PX + 0.07 - 0.07 * math.cos(math.radians(a)), HY + 0.07 - 0.07 * math.sin(math.radians(a)), HZ) for a in range(0, 91, 15)]
    end = FIRST + PITCH * (LINES - 1) + 0.055
    p.tube([(SX + 0.09, 0.93, HZ), (L, 0.93, HZ), *bend, *low, (end, HY, HZ)], r, seg=18, smooth=False)
    p.ball(r, (end, HY, HZ), seg=18)
    for x in (L - 0.012, L + T + 0.012):
        p.cyl(0.043, 0.014, (x, 0.93, HZ), axis="x", bevel=0.003, seg=26)
    for y in (0.845, 0.7):
        p.cyl(0.041, 0.014, (PX, y, HZ), bevel=0.003, seg=26)
    for i in range(LINES - 1):
        if i % 2:
            p.cyl(0.039, 0.016, (FIRST + PITCH * (i + 0.5), HY, HZ), axis="x", bevel=0.003, seg=24)
    # the wheel that closes it
    p.cyl(0.007, 0.05, (PX, 0.772, HZ + 0.045), axis="z", bevel=0, seg=10)
    p.cyl(0.04, 0.05, (PX, 0.772, HZ), bevel=0.004, seg=24)
with k.part("tap", "own", pivot=(PX, 0.772, HZ + 0.072), smooth=50) as p:
    p.ring(0.033, 0.0058, axis="z", seg=30, rseg=8)
    p.cyl(0.01, 0.012, axis="z", bevel=0.003, seg=14)
    for i in range(4):
        a = i * math.pi / 2 + 0.4
        p.tube([(0, 0, 0), (0.031 * math.cos(a), 0.031 * math.sin(a), 0)], 0.0036, seg=6, samples=2, smooth=False)

# ---------------------------------------------------------------------------
# one production line; its middle is at x = 0
# ---------------------------------------------------------------------------
LINE = ("line_body", "line_feed", "line_belt", "line_sides", "line_screen", "line_lamp", "line_box")
with k.part("line_body", "cast", smooth=36, flat=True) as p:
    # what melts it and cuts it, under one hood that carries the display
    p.box((0.1, 0.2, 0.36), (0, FLOOR + 0.1, -0.29), r=0.012, seg=2)
    p.cyl(0.03, 0.4, (0, 0.33, -0.22), axis="z", bevel=0.004, seg=22)
    hood = fillet([(0.052, 0.286), (0.036, 0.402), (-0.06, 0.402), (-0.06, 0.286)], [0.006, 0.014, 0.014, 0.004], 3)
    p.plate([(-z, y) for z, y in hood], 0.134, (0, 0, 0), axis="z", bevel=0.005, rot=(0, 90, 0))
    p.box((0.028, FLOOR + 0.1, 0.03), (0, 0.19, -0.03), r=0.003, seg=1, tone=0.8)
with k.part("line_feed", "cast", smooth=44) as p:
    p.lathe([(0.0, 0.345), (0.02, 0.345), (0.022, 0.372), (0.066, 0.452), (0.0675, 0.458), (0.0675, 0.512), (0.071, 0.515), (0.071, 0.523), (0.066, 0.526), (0.019, 0.533)], (0, 0, HZ), seg=30)
    p.cyl(0.0165, 0.06, (0, 0.56, HZ), bevel=0, seg=16)
(za, ya), (zb, yb) = BELT
tilt = math.degrees(math.atan2(ya - yb, zb - za))
run = math.hypot(ya - yb, zb - za)
with k.part("line_belt", "own", pivot=(0, (ya + yb) / 2, (za + zb) / 2), smooth=40) as p:
    # u along it, v across it
    r = 0.011

    def loop(u, v, x, y):
        total = 2 * run + 2 * math.pi * r
        s = u * total
        if s < run:
            a, b = -run / 2 + s, 0.0
        elif s < run + math.pi * r:
            t = (s - run) / r
            a, b = run / 2 + r * math.sin(t), -r + r * math.cos(t)
        elif s < 2 * run + math.pi * r:
            a, b = run / 2 - (s - run - math.pi * r), -2 * r
        else:
            t = (s - 2 * run - math.pi * r) / r
            a, b = -run / 2 - r * math.sin(t), -r - r * math.cos(t)
        c, d = math.cos(math.radians(tilt)), math.sin(math.radians(tilt))
        return ((v - 0.5) * 0.092, b * c - a * d, a * c + b * d)

    p.sheet(1, 1, nx=40, ny=1, bend=loop)
with k.part("line_sides", "cast", smooth=36, flat=True) as p:
    for s in (-1, 1):
        p.box((0.009, 0.034, run + 0.03), (s * 0.052, (ya + yb) / 2 - 0.008, (za + zb) / 2), r=0.003, seg=1, rot=(tilt, 0, 0))
        p.box((0.009, yb - FLOOR - 0.01, 0.018), (s * 0.052, (yb + FLOOR) / 2 - 0.005, zb - 0.045), r=0.002, seg=1)
with k.part("line_screen", "own", pivot=(0, 0.344, 0.0448), smooth=30) as p:
    a = math.degrees(math.atan2(0.016, 0.116))
    p.sheet(0.116, 0.084, rot=(-a, 0, 0), at=(0, 0, 0.0012))
with k.part("line_lamp", "own", pivot=(0.044, 0.408, -0.012), smooth=60) as p:
    p.lathe([(0.0095, -0.006), (0.0095, 0.005), (0.0075, 0.0115), (0.0, 0.0145)], seg=16)
with k.part("line_box", "own", smooth=30, flat=True) as p:
    p.tub(0.132, 0.072, 0.094, r=0.004, wall=0.006, taper=1.0, lip=0.004, at=(0, FLOOR, BOX), n=1)

# ---------------------------------------------------------------------------
# the dashboard
# ---------------------------------------------------------------------------
BOARD = (-0.052, 0.913, -0.02)
W, H = 0.84, 0.47
k.pivot("board", at=BOARD, rot=(-3, 0, 0))
with k.part("case", "cast", parent="board", smooth=36, flat=True) as p:
    p.plate(rrect(W + 0.03, H + 0.03, 0.018, 5), 0.034, at=(0, 0, -0.018), bevel=0.006, bseg=3)
    p.box((W * 0.7, H * 0.6, 0.03), (0, 0, -0.045), r=0.008, seg=2)
    for i in range(6):
        p.box((0.2, 0.008, 0.006), (-0.14, 0.06 - i * 0.02, -0.061), r=0, seg=0, tone=0.35)
with k.part("arms", "coal", smooth=36, flat=True) as p:
    for s in (-1, 1):
        x = BOARD[0] + s * 0.24
        p.box((0.022, 0.24, 0.02), (x, 1.06, -0.085), r=0.003, seg=1)
        p.box((0.022, 0.02, 0.1), (x, 1.165, -0.12), r=0.003, seg=1)
with k.part("screen_main", "own", parent="board", pivot=(0, 0, 0.0004)) as p:
    p.sheet(W, H)

# ---------------------------------------------------------------------------
# the control room, on its gallery
# ---------------------------------------------------------------------------
X0, X1 = 0.462, R - T
Z0, Z1 = BACK + T, -0.075
GY = 0.655
with k.part("room", "own", smooth=30, flat=True) as p:
    p.box((X1 - X0, 0.026, Z1 - Z0 + 0.012), ((X0 + X1) / 2, GY, (Z0 + Z1) / 2), r=0.003, seg=1)
    # a parapet in front and at its left, with a gap where the stairs come up
    p.box((0.372, 0.066, 0.016), (X0 + 0.186, GY + 0.046, Z1 - 0.004), r=0.002, seg=1)
    p.box((0.016, 0.066, Z1 - Z0), (X0 + 0.008, GY + 0.046, (Z0 + Z1) / 2), r=0.002, seg=1)
    # and its own roof
    p.box((X1 - X0 + 0.02, 0.022, Z1 - Z0 + 0.03), ((X0 + X1) / 2 - 0.01, GY + 0.405, (Z0 + Z1) / 2 + 0.008), r=0.004, seg=1)
with k.part("sashes", "coal", smooth=30, flat=True) as p:
    y0, y1 = GY + 0.078, GY + 0.394
    for x in (X0 + 0.008, X0 + 0.19, X0 + 0.372, X1 - 0.008):
        long = x > X0 + 0.36
        a = GY + 0.013 if long else y0
        p.box((0.012, y1 - a, 0.014), (x, (a + y1) / 2, Z1 - 0.004), r=0.001, seg=1)
    p.box((0.376, 0.012, 0.02), (X0 + 0.188, y0 + 0.002, Z1 - 0.004), r=0.002, seg=1)
    for z in (Z0 + 0.15, Z0 + 0.3):
        p.box((0.012, y1 - y0, 0.012), (X0 + 0.008, (y0 + y1) / 2, z), r=0.001, seg=1)
    # the desk
    p.box((0.17, 0.01, 0.06), (X0 + 0.29, GY + 0.083, Z1 - 0.06), r=0.002, seg=1)
with k.part("glow", "own") as p:
    # the wall behind it, lit from above when there is power
    p.sheet(X1 - X0 - 0.018, 0.38, at=((X0 + X1) / 2 + 0.006, GY + 0.204, Z0 + 0.0095))
with k.part("stairs", "coal", smooth=30, flat=True) as p:
    xs, w = 0.923, 0.108
    (z0, y0), (z1, y1) = (0.33, FLOOR), (Z1 + 0.004, GY + 0.01)
    ln = math.hypot(z0 - z1, y1 - y0)
    a = math.degrees(math.atan2(y1 - y0, z0 - z1))
    for s in (-1, 1):
        p.box((0.008, 0.026, ln), (xs + s * w / 2, (y0 + y1) / 2, (z0 + z1) / 2), r=0.001, seg=1, rot=(a, 0, 0))
        # a rail
        p.tube([(xs + s * w / 2, y0, z0), (xs + s * w / 2, y0 + 0.13, z0 - 0.004), (xs + s * w / 2, y1 + 0.13, z1), (xs + s * w / 2, y1, z1)], 0.0045, seg=6, smooth=False)
    n = 9
    for i in range(1, n + 1):
        t = i / (n + 0.6)
        p.box((w, 0.007, 0.036), (xs, y0 + (y1 - y0) * t, z0 + (z1 - z0) * t), r=0, seg=0)

# ---------------------------------------------------------------------------
# the small displays (with the nine at the lines and the dashboard they are twenty)
# ---------------------------------------------------------------------------
SMALL = [
    # x, y, z, width, height, turned (degrees): what it hangs from or stands on
    (0.655, 0.885, Z0 + 0.03, 0.17, 0.1, 0),  # control room: all nine lines
    (0.83, 0.885, Z0 + 0.03, 0.1, 0.1, 0),
    (0.762, 0.585, Z1 + 0.02, 0.094, 0.064, 0),  # under the gallery
    (0.655, 0.585, Z1 + 0.02, 0.094, 0.064, 0),
    (-0.6, 1.0, -0.1, 0.13, 0.088, 0),  # over the first lines
    (-0.6, 0.89, -0.1, 0.13, 0.088, 0),
    (SX - 0.045, 0.72, SZ + 0.131, 0.066, 0.05, -20),  # how full the silo is
    (0.722, 0.4, 0.2, 0.078, 0.066, -14),  # what the camera makes of it
    (-0.02, 0.33, BACK - 0.014, 0.1, 0.07, 180),  # at the gate
    (0.36, 0.5, BACK - 0.014, 0.1, 0.07, 180),  # and over the back door
]
with k.part("mounts", "coal", smooth=36, flat=True) as p:
    for x, y, z, w, h, turn in SMALL:
        s, c = math.sin(math.radians(turn)), math.cos(math.radians(turn))
        p.plate(rrect(w + 0.014, h + 0.014, 0.005, 2), 0.014, (x - 0.0074 * s, y, z - 0.0074 * c), axis="z", bevel=0.002, bseg=1, rot=(0, turn, 0))
    p.box((0.012, 0.26, 0.012), (-0.6, 1.08, -0.118), r=0.001, seg=1)
    for x in (0.655, 0.762):
        p.box((0.01, 0.05, 0.01), (x, 0.63, Z1 + 0.006), r=0, seg=0)
    # the camera's post
    p.tube([(0.7, FLOOR, 0.19), (0.7, 0.44, 0.19)], 0.0072, seg=10, samples=2, smooth=False)
    p.cyl(0.024, 0.008, (0.7, FLOOR + 0.004, 0.19), bevel=0.002, seg=18)
    p.tube([(0.7, 0.335, 0.19), (0.7, 0.335, 0.27), (0.625, 0.335, 0.27)], 0.0062, seg=8, smooth=False)
    # a pole for the display at the gate
    p.box((0.012, 0.02, 0.02), (-0.02, 0.33, BACK - 0.01), r=0, seg=0)
for i, (x, y, z, w, h, turn) in enumerate(SMALL):
    with k.part(f"screen_{i}", "own", pivot=(x, y, z)) as p:
        p.sheet(w, h, rot=(0, turn, 0), at=(0.0008 * math.sin(math.radians(turn)), 0, 0.0008 * math.cos(math.radians(turn))))

# ---------------------------------------------------------------------------
# the camera over the last line, and where it puts what isn't plastic
# ---------------------------------------------------------------------------
CAM = (FIRST + PITCH * 8, 0.322, 0.27)
with k.part("camera", "body", smooth=40) as p:
    p.box((0.056, 0.044, 0.062), CAM, r=0.009, seg=3)
    p.cyl(0.0205, 0.026, (CAM[0], CAM[1] - 0.031, CAM[2]), bevel=0.003, seg=22, tone="graphite")
with k.part("eye", "own", smooth=60) as p:
    p.lathe([(0.0, 0.0), (0.012, 0.0022), (0.0155, 0.007), (0.0155, 0.01)], (CAM[0], CAM[1] - 0.0525, CAM[2]), seg=20)
with k.part("reject", "own", smooth=30, flat=True) as p:
    p.tub(0.075, 0.075, 0.09, r=0.006, wall=0.005, taper=0.86, lip=0.004, at=(0.742, FLOOR, 0.31), n=2)

# ---------------------------------------------------------------------------
# people, turned and painted
# ---------------------------------------------------------------------------
with k.part("person", "own", smooth=60) as p:
    # one for all of them; the runtime paints the vest, the face and the helmet by height
    p.lathe([(0.0, 0.0), (0.024, 0.0), (0.0265, 0.003), (0.027, 0.012), (0.0255, 0.05), (0.02, 0.076), (0.0125, 0.0865), (0.011, 0.09), (0.0155, 0.0945), (0.0205, 0.103), (0.0218, 0.112), (0.0225, 0.1155),
             (0.0285, 0.1165), (0.0285, 0.1195), (0.0225, 0.1215), (0.0215, 0.129), (0.0165, 0.1375), (0.008, 0.142), (0.0, 0.143)], seg=24)

# finished goods, by the stairs
with k.part("pallet", "own", smooth=30, flat=True) as p:
    x, z = 0.79, 0.44
    for i in range(3):
        p.box((0.17, 0.01, 0.026), (x, FLOOR + 0.022, z - 0.045 + i * 0.045), r=0.001, seg=1)
        p.box((0.17, 0.016, 0.018), (x, FLOOR + 0.009, z - 0.045 + i * 0.045), r=0.001, seg=1)
with k.part("goods", "own", smooth=30, flat=True) as p:
    p.box((0.078, 0.07, 0.1), (x - 0.041, FLOOR + 0.062, z), r=0.003, seg=1)
    p.box((0.078, 0.07, 0.1), (x + 0.041, FLOOR + 0.062, z), r=0.003, seg=1)
    p.box((0.078, 0.07, 0.1), (x - 0.028, FLOOR + 0.133, z - 0.004), r=0.003, seg=1, rot=(0, 9, 0))

# ---------------------------------------------------------------------------
# the main switch: a red handle on yellow, as on every machine there is
# ---------------------------------------------------------------------------
QX, QY, QZ = -1.018, 0.245, 0.33
with k.part("switchbox", "body", smooth=36, flat=True) as p:
    p.box((0.264, 0.33, 0.12), (QX, QY, QZ), r=0.014, seg=3)
    p.box((0.2, 0.03, 0.09), (QX, 0.072, QZ), r=0.004, seg=1, tone="graphite")
    for sx in (-1, 1):
        for sy in (-1, 1):
            p.screw(0.0095, (QX + sx * 0.112, QY + sy * 0.145, QZ + 0.06))
    # where its cable leaves
    p.cyl(0.016, 0.03, (QX + 0.135, 0.15, QZ - 0.01), axis="x", bevel=0.003, seg=16, tone="graphite")
with k.part("plate", "own", smooth=30) as p:
    p.sheet(0.212, 0.212, at=(QX, QY + 0.025, QZ + 0.0612))
with k.part("handle", "own", pivot=(QX, QY + 0.013, QZ + 0.0615), smooth=40) as p:
    # it points up when it is on
    p.cyl(0.058, 0.02, (0, 0, 0.01), axis="z", bevel=0.004, seg=44)
    grip = fillet([(-0.026, -0.05), (0.026, -0.05), (0.021, 0.066), (0.0, 0.078), (-0.021, 0.066)], [0.012, 0.012, 0.008, 0.008, 0.008], 4)
    p.plate(grip, 0.034, (0, 0, 0.034), bevel=0.006, bseg=3)
with k.part("mark", "own", parent="handle", smooth=30) as p:
    p.box((0.007, 0.034, 0.002), (0, 0.046, 0.0516), r=0, seg=0)
with k.part("switchlamp", "own", pivot=(QX + 0.0, QY - 0.128, QZ + 0.0612), smooth=60) as p:
    p.lathe([(0.0145, -0.002), (0.0145, 0.004), (0.011, 0.012), (0.0, 0.0165)], axis="z", seg=22)

apart = (LINE, ("person",), ("handle",))
k.export(rays=22, dist=0.18, skip=("glow", "lights"), apart=apart)
