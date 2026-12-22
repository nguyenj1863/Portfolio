"""
Kal-Polymers: a small recycling line that keeps its own score.

  blender --background --factory-startup --python assets-src/blender/stage/build_kal.py

Plastic falls out of a clear hopper onto a belt, passes a camera, and rides over
open rollers into a crate. An arm lifts out what isn't plastic. The crate stands
on springs: every piece that lands in it pushes a rack, the rack turns the cogs,
and the cogs lift the bars of the dashboard above. The computer that draws the
dashboard is on its back.

The line runs along x; the scene turns all of it a little.

  still_*                 all that never moves, by look: rails and legs, posts, wires, lettering
  idler_*, roller_*       under the belt, and the open ones after it; they turn about z
  pulley_a, pulley_b      the belt's ends
  hopper, gate            clear funnel, the slide at its mouth (moves along x)
  head > cam, lens, halo, eye, tape    the camera
  turret > upper > fore > wrist > jaw_*  the arm (the turret turns about y, the links about x)
  reject                  hangs on the front rail
  crate > rack, springs   crate and rack move along y, the springs are scaled
  cog_a, cog_b, rod       what the rack drives
  screen, bar_*           the dashboard; the bars are 1 m tall and scaled
  pi_*                    the computer on its back
  ray                     the light the pieces break as they leave
  panel > lever           how fast it runs (moves along x)
  item_*                  what rides on the belt, each lying down, its origin where it touches
"""
import math
import os
import sys
from contextlib import contextmanager

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit, fillet, rrect  # noqa: E402

TOP = 0.42  # the belt's surface
R = 0.052  # its end pulleys
ZB, W = 0.16, 0.32  # its middle and its width
XA, XB = -0.98, 0.27
RAIL = W / 2 + 0.021
ROLLS = [0.345 + i * 0.07 for i in range(5)]
RR = 0.027
HX = -0.80  # the hopper
CAM = -0.50
ARM = (0.34, -0.14)
SHOULDER, L1, L2 = 0.50, 0.44, 0.42
BIN = -0.10  # the reject bin
CX, CZ, CY = 0.88, 0.16, 0.075  # the crate
BX = 0.80  # the dashboard
BZ = -0.13
LEVER = -0.76

k = Kit("kal")


# what never moves is one part for each look, whatever it belongs to: fewer things to draw
STILL = {look: k.part(f"still_{look}", look) for look in ("shell", "mid", "steel", "graphite", "rubber", "white", "green")}


@contextmanager
def still(look):
    yield STILL[look]


def bend(p, fn):
    """Move the points of the last piece."""
    for v in p.pieces[-1][0].verts:
        v.co = fn(v.co.copy())


# ---------------------------------------------------------------------------
# the conveyor
# ---------------------------------------------------------------------------
with still("shell") as p:  # frame
    x0, x1 = -1.045, 0.675
    for s in (-1, 1):
        z = ZB + s * RAIL
        p.box((x1 - x0, 0.082, 0.02), ((x0 + x1) / 2, TOP - 0.044, z), r=0.005, seg=2)
        # the lip that keeps things on the belt
        p.box((x1 - x0, 0.016, 0.03), ((x0 + x1) / 2, TOP + 0.007, z - s * 0.004), r=0.005, seg=2)
        for x in (-0.90, -0.26, 0.20, 0.585):
            p.box((0.034, TOP - 0.1, 0.03), (x, (TOP - 0.1) / 2 + 0.02, z), r=0.005, seg=2)
        p.box((1.5, 0.02, 0.018), (-0.155, 0.135, z), r=0.004, seg=1)
    for x in (-0.90, -0.26, 0.20, 0.585):
        p.box((0.022, 0.022, 2 * RAIL), (x, 0.135, ZB), r=0.004, seg=1)
        p.box((0.022, 0.03, 2 * RAIL), (x, TOP - 0.16, ZB), r=0.004, seg=1)
    # what the tail pulley is tightened with
    for s in (-1, 1):
        p.box((0.11, 0.05, 0.012), (XA + 0.01, TOP - R - 0.006, ZB + s * (RAIL + 0.015)), r=0.004, seg=1)

with still("steel") as p:  # bolts
    for s in (-1, 1):
        z = ZB + s * (RAIL + 0.012)
        for i in range(12):
            p.bolt(0.008, (-0.77 + i * 0.14, TOP - 0.062, z), axis=(0, 0, s))
        for x in (XA, XB):
            p.cyl(0.018, 0.05, (x, TOP - R - 0.004, ZB + s * (RAIL + 0.012)), axis="z", bevel=0.004, seg=16, bseg=1)
        p.cyl(0.005, 0.12, (XA - 0.03, TOP - R - 0.006, ZB + s * (RAIL + 0.024)), axis="x", bevel=0.001, seg=10)
    for s in (-1, 1):
        for x in (-0.90, -0.26, 0.20, 0.585):
            p.cyl(0.007, 0.03, (x, 0.014, ZB + s * RAIL), bevel=0, seg=8)
            p.cyl(0.026, 0.009, (x, 0.0055, ZB + s * RAIL), bevel=0, seg=16)

for i in range(8):
    with k.part(f"idler_{i}", "steel", pivot=(-0.84 + i * 0.14, TOP - 0.036, ZB)) as p:
        p.cyl(0.021, W - 0.006, axis="z", bevel=0, seg=14)
        for s in (-1, 1):
            z = s * (RAIL + 0.0155)
            p.cyl(0.0165, 0.011, (0, 0, z), axis="z", bevel=0.003, seg=20, bseg=1)
            p.box((0.024, 0.0055, 0.003), (0, 0, z + s * 0.0055), r=0, tone=0.12)
for i, x in enumerate(ROLLS):
    with k.part(f"roller_{i}", "steel", pivot=(x, TOP - RR + 0.004, ZB)) as p:
        p.cyl(RR, W - 0.008, axis="z", bevel=0.005, seg=26, bseg=1)
        for a in range(3):
            t = 2 * math.pi * a / 3
            p.box((0.0045, 0.003, W - 0.04), ((RR + 0.0002) * math.sin(t), (RR + 0.0002) * math.cos(t), 0), r=0, rot=(0, 0, -math.degrees(t)), tone=0.25)
for name, x in (("pulley_a", XA), ("pulley_b", XB)):
    with k.part(name, "graphite", pivot=(x, TOP - R - 0.004, ZB)) as p:
        p.cyl(R - 0.004, W - 0.004, axis="z", bevel=0, seg=30)

# the motor, behind the belt's far end
with still("mid") as p:  # motor
    y = TOP - R - 0.004
    p.box((0.1, 0.1, 0.05), (XB - 0.10, y - 0.01, -0.062), r=0.012)
    p.cyl(0.05, 0.13, (XB - 0.10, y - 0.01, -0.15), axis="z", bevel=0.01, seg=40)
    for i in range(6):
        p.ring(0.05, 0.0045, at=(XB - 0.10, y - 0.01, -0.10 - i * 0.017), axis="z", seg=26, rseg=5, tone=0.7)
    p.box((0.05, 0.03, 0.06), (XB - 0.10, y + 0.052, -0.14), r=0.006)

# ---------------------------------------------------------------------------
# the hopper: a clear funnel in a frame
# ---------------------------------------------------------------------------
S2 = math.sqrt(2)
with k.part("hopper", "glass") as p:
    o, t = 1.0, 0.007
    prof = [(0.082, 0.55), (0.082, 0.66), (0.162, 0.985), (0.162, 1.03), (0.162 - t, 1.03), (0.162 - t, 0.987), (0.082 - t, 0.662), (0.082 - t, 0.55)]
    p.lathe([(r * S2, y) for r, y in prof] + [(prof[0][0] * S2, prof[0][1])], at=(HX, 0, ZB), seg=4, rot=(0, 45, 0))
with still("steel") as p:  # cage
    q = 0.171
    for sx in (-1, 1):
        for sz in (-1, 1):
            p.box((0.013, 1.035 - TOP, 0.013), (HX + sx * q, (1.035 + TOP) / 2, ZB + sz * (RAIL + 0.002)), r=0.002, seg=1)
    for (y, a) in ((1.035, q), (0.655, 0.0)):
        if a:
            for s in (-1, 1):
                p.box((2 * q + 0.013, 0.016, 0.013), (HX, y, ZB + s * (RAIL + 0.002)), r=0.002, seg=1)
                p.box((0.013, 0.016, 2 * RAIL), (HX + s * q, y, ZB), r=0.002, seg=1)
    # the funnel's edges
    for sx in (-1, 1):
        for sz in (-1, 1):
            p.tube([(HX + sx * 0.083, 0.56, ZB + sz * 0.083), (HX + sx * 0.083, 0.662, ZB + sz * 0.083), (HX + sx * 0.163, 0.985, ZB + sz * 0.163), (HX + sx * 0.163, 1.03, ZB + sz * 0.163)], 0.0045, seg=6, smooth=False)
    # the collar it hangs in, and what holds it
    for s in (-1, 1):
        p.box((0.20, 0.014, 0.012), (HX, 0.662, ZB + s * 0.094), r=0.002, seg=1)
        p.box((0.012, 0.014, 0.20), (HX + s * 0.094, 0.662, ZB), r=0.002, seg=1)
        p.box((2 * q, 0.011, 0.011), (HX, 0.662, ZB + s * (RAIL + 0.002)), r=0.002, seg=1)
        for sx in (-1, 1):
            p.box((0.011, 0.011, 0.09), (HX + sx * 0.088, 0.662, ZB + s * 0.137), r=0.002, seg=1)
with k.part("gate", "green", pivot=(HX, 0.542, ZB)) as p:
    p.box((0.20, 0.009, 0.176), (0, 0, 0), r=0.002, seg=1)
    p.box((0.02, 0.03, 0.10), (-0.112, 0.004, 0), r=0.006)

# ---------------------------------------------------------------------------
# the camera, looking down at the belt over its far edge
# ---------------------------------------------------------------------------
HEAD = (CAM, 0.86, -0.185)
with still("mid") as p:  # mast
    p.box((0.15, 0.018, 0.13), (CAM, 0.009, -0.29), r=0.005, seg=2)
    p.box((0.052, 0.84, 0.052), (CAM, 0.43, -0.29), r=0.009)
    p.plate(fillet([(-0.03, 0.0), (0.02, 0.0), (-0.03, 0.09)], 0.004, 2), 0.016, at=(CAM + 0.052, 0.016, -0.29), bevel=0.003)
    p.plate(fillet([(-0.02, 0.0), (0.03, 0.0), (0.03, 0.09)], 0.004, 2), 0.016, at=(CAM - 0.052, 0.016, -0.29), bevel=0.003)
    for (x, z) in ((-0.055, -0.045), (0.055, -0.045), (-0.055, 0.045), (0.055, 0.045)):
        p.screw(0.009, (CAM + x, 0.02, -0.29 + z), axis="y")
with still("graphite") as p:  # yoke
    p.box((0.29, 0.026, 0.05), (CAM, 0.835, -0.30), r=0.007)
    for s in (-1, 1):
        # a side plate from the beam to the axle
        out = fillet([(0.0, 0.02), (0.065, 0.0), (0.145, 0.03), (0.135, 0.075), (0.06, 0.075), (0.0, 0.048)], 0.018, 4)
        p.plate([(-u, v) for u, v in out][::-1], 0.012, at=(CAM + s * 0.139, 0.80, -0.32), axis="x", bevel=0.003)
        p.cyl(0.024, 0.016, (CAM + s * 0.152, HEAD[1], HEAD[2]), axis="x", bevel=0.004, seg=26)
        p.box((0.004, 0.008, 0.036), (CAM + s * 0.161, HEAD[1], HEAD[2]), r=0.001, seg=1, tone=0.2)
k.pivot("head", HEAD, rot=(40, 0, 0))
with k.part("cam", "shell", parent="head") as p:
    # it looks along z
    p.box((0.232, 0.152, 0.19), (0, 0, -0.03), r=0.022, seg=4)
    p.box((0.20, 0.122, 0.022), (0, 0, 0.07), r=0.01)
    for i in range(7):
        p.box((0.19, 0.142, 0.006), (0, 0, -0.135 - i * 0.011), r=0.002, seg=1, tone=0.8)
    p.box((0.236, 0.004, 0.19), (0, 0.03, -0.03), r=0.001, seg=1, tone=0.35)
with k.part("lens", "rubber", parent="head") as p:
    prof = [(0.0, 0.07), (0.070, 0.07), (0.070, 0.088), (0.060, 0.092), (0.060, 0.108), (0.066, 0.112), (0.066, 0.152), (0.060, 0.156), (0.060, 0.176),
            (0.064, 0.18), (0.064, 0.196), (0.056, 0.2), (0.052, 0.196), (0.050, 0.17), (0.0, 0.17)]
    p.lathe(prof, axis="z", seg=48)
    for i in range(36):
        a = 2 * math.pi * i / 36
        p.box((0.0055, 0.004, 0.032), (0.0668 * math.cos(a), 0.0668 * math.sin(a), 0.132), r=0, rot=(0, 0, math.degrees(a) + 90))
with k.part("lensring", "steel", parent="head") as p:
    p.ring(0.0605, 0.0035, at=(0, 0, 0.1), axis="z", seg=56, rseg=8)
    p.ring(0.0605, 0.003, at=(0, 0, 0.198), axis="z", seg=56, rseg=8)
with k.part("eye", "own", parent="head") as p:
    p.sheet(0.104, 0.104, at=(0, 0, 0.178))
with k.part("halo", "white", parent="head") as p:
    # the light round the lens
    p.lathe([(0.075, 0.09), (0.097, 0.09), (0.1, 0.096), (0.1, 0.112), (0.096, 0.118), (0.079, 0.118), (0.075, 0.112), (0.075, 0.09)], axis="z", seg=48)
with k.part("tape", "own", parent="head") as p:
    p.sheet(0.196, 0.055, at=(0.0, 0.0795, 0.005), rot=(-90, 0, 2), nx=8, ny=1, bend=lambda u, v, x, y: (x, y, 0.0015 * math.sin(u * 9)))

# ---------------------------------------------------------------------------
# the arm
# ---------------------------------------------------------------------------
AX, AZ = ARM
with still("mid") as p:  # plinth
    p.lathe([(0.0, 0.0), (0.105, 0.0), (0.108, 0.004), (0.108, 0.026), (0.103, 0.032), (0.078, 0.036), (0.072, 0.05), (0.064, 0.27), (0.07, 0.29), (0.078, 0.296), (0.078, 0.33), (0.074, 0.335), (0.0, 0.335)],
            at=(AX, 0, AZ), seg=48)
    for i in range(6):
        a = 2 * math.pi * (i + 0.5) / 6
        p.bolt(0.0085, (AX + 0.092 * math.cos(a), 0.035, AZ + 0.092 * math.sin(a)), axis="y")
with still("green") as p:  # collar
    p.cyl(0.0755, 0.012, (AX, 0.341, AZ), bevel=0.003, seg=56)


def bar(r0, r1, length, n=14):
    """A flat link: two round ends joined by their tangents, from the origin up."""
    lean = math.asin((r0 - r1) / length)
    pts = []
    for i in range(n + 1):
        a = math.pi - lean + (math.pi + 2 * lean) * i / n
        pts.append((r0 * math.cos(a), r0 * math.sin(a)))
    for i in range(n + 1):
        a = lean * 1.0 + 0.0 + (math.pi - 2 * lean) * i / n
        pts.append((r1 * math.cos(a), length + r1 * math.sin(a)))
    return pts


def hole(r0, r1, y0, y1, n=8):
    return [(x, y + y0) for x, y in bar(r0, r1, y1 - y0, n)][::-1]


with k.part("turret", "shell", pivot=(AX, 0.347, AZ)) as p:
    p.cyl(0.074, 0.05, (0, 0.025, 0), bevel=0.01, seg=56)
    for s in (-1, 1):
        out = fillet([(-0.06, 0.03), (0.06, 0.03), (0.052, 0.15), (0.036, 0.202), (-0.036, 0.202), (-0.052, 0.15)], [0.004, 0.004, 0.04, 0.03, 0.03, 0.04], 5)
        p.plate(out, 0.016, at=(s * 0.043, 0, 0), axis="x", bevel=0.004)
with k.part("shoulder", "graphite", parent="turret") as p:
    y = SHOULDER - 0.347
    p.cyl(0.033, 0.118, (0, y, 0), axis="x", bevel=0.006, seg=32)
    p.cyl(0.043, 0.06, (0.078, y, 0), axis="x", bevel=0.01, seg=36)
    for i in range(4):
        p.ring(0.043, 0.003, at=(0.064 + i * 0.011, y, 0), axis="x", seg=24, rseg=4, tone=0.6)
with k.part("upper", "shell", pivot=(0, SHOULDER - 0.347, 0), parent="turret") as p:
    p.plate(bar(0.054, 0.044, L1), 0.056, axis="x", bevel=0.012, holes=[hole(0.02, 0.016, 0.10, L1 - 0.095)], bseg=3)
with k.part("elbow", "graphite", pivot=(0, L1, 0), parent="upper") as p:
    p.cyl(0.03, 0.092, axis="x", bevel=0.006, seg=30)
    p.cyl(0.038, 0.052, (-0.066, 0, 0), axis="x", bevel=0.01, seg=34)
    for i in range(3):
        p.ring(0.038, 0.003, at=(-0.056 - i * 0.011, 0, 0), axis="x", seg=24, rseg=4, tone=0.6)
with k.part("fore", "shell", pivot=(0, L1, 0), parent="upper") as p:
    for s in (-1, 1):
        p.plate(bar(0.04, 0.03, L2), 0.014, at=(s * 0.033, 0, 0), axis="x", bevel=0.004)
    p.box((0.06, 0.05, 0.03), (0, 0.13, 0), r=0.006)
    p.box((0.06, 0.04, 0.026), (0, 0.29, 0), r=0.006)
with k.part("bands", "green", parent="fore") as p:
    p.cyl(0.0305, 0.0035, (0.0415, 0, 0), axis="x", bevel=0.001, seg=30)
    p.cyl(0.021, 0.0035, (0.0415, L2, 0), axis="x", bevel=0.001, seg=26)
    p.cyl(0.021, 0.0035, (-0.0415, L2, 0), axis="x", bevel=0.001, seg=26)
with k.part("hoses", "rubber", parent="upper") as p:
    p.tube([(0.034, 0.03, -0.05), (0.052, 0.12, -0.062), (0.045, 0.26, -0.058), (0.046, 0.38, -0.052), (0.05, 0.45, -0.03)], 0.007, seg=8)
with k.part("hose", "rubber", parent="fore") as p:
    p.tube([(0.05, 0.02, -0.035), (0.048, 0.12, -0.05), (0.03, 0.25, -0.046), (0.022, 0.36, -0.036), (0.012, L2 - 0.005, -0.03)], 0.006, seg=8)
with k.part("wrist", "graphite", pivot=(0, L2, 0), parent="fore") as p:
    # it always hangs straight down
    p.cyl(0.024, 0.05, axis="x", bevel=0.005, seg=28)
    p.box((0.036, 0.05, 0.036), (0, -0.025, 0), r=0.008)
    p.cyl(0.025, 0.018, (0, -0.056, 0), bevel=0.004, seg=30)
with k.part("palm", "steel", parent="wrist") as p:
    p.box((0.104, 0.034, 0.05), (0, -0.081, 0), r=0.008)
    p.box((0.092, 0.006, 0.014), (0, -0.1, 0), r=0.001, seg=1, tone=0.2)
for i, s in enumerate((-1, 1)):
    with k.part(f"jaw_{i}", "steel", pivot=(s * 0.04, -0.1, 0), parent="wrist") as p:
        p.box((0.014, 0.026, 0.034), (0, -0.01, 0), r=0.003, seg=2)
        p.plate(fillet([(-0.006, -0.02), (0.006, -0.02), (0.006, -0.078), (-0.006 - 0.004 * -s, -0.082)], 0.003, 2), 0.036, bevel=0.003)
        p.box((0.004, 0.034, 0.034), (-s * 0.0075, -0.062, 0), r=0.001, seg=1, tone=0.3)

# ---------------------------------------------------------------------------
# where things end up
# ---------------------------------------------------------------------------
with k.part("reject", "dark") as p:
    w, d, h, t = 0.30, 0.185, 0.19, 0.012
    y0, z0 = 0.145, ZB + RAIL + 0.018
    p.box((w, h, t), (BIN, y0 + h / 2, z0 + d - t / 2), r=0.004, seg=2)
    p.box((w, h, t), (BIN, y0 + h / 2, z0 + t / 2), r=0.004, seg=2)
    for s in (-1, 1):
        p.box((t, h, d), (BIN + s * (w / 2 - t / 2), y0 + h / 2, z0 + d / 2), r=0.004, seg=2)
    p.box((w - 0.004, t, d - 0.004), (BIN, y0 + t / 2, z0 + d / 2), r=0.003, seg=1)
with still("steel") as p:  # rejectrim
    y, z = y0 + h, z0 + d / 2
    for s in (-1, 1):
        p.cyl(0.0065, w + 0.004, (BIN, y, z + s * (d / 2 - 0.006)), axis="x", bevel=0.001, seg=12)
        p.cyl(0.0065, d - 0.006, (BIN + s * (w / 2 - 0.004), y, z), axis="z", bevel=0.001, seg=12)
        # the hooks it hangs by
        p.strip([(BIN + s * 0.1, y - 0.05, z0 - 0.002), (BIN + s * 0.1, y + 0.08, z0 - 0.002), (BIN + s * 0.1, TOP + 0.022, z0 - 0.018), (BIN + s * 0.1, TOP + 0.02, z0 - 0.04)], 0.02, 0.005, samples=12)

with still("graphite") as p:  # scale
    p.box((0.47, 0.022, 0.43), (CX, 0.011, CZ), r=0.006, seg=2)
    for sx in (-1, 1):
        for sz in (-1, 1):
            p.cyl(0.024, 0.006, (CX + sx * 0.17, 0.025, CZ + sz * 0.15), bevel=0.001, seg=22)
with k.part("springs", "steel", pivot=(CX, 0.026, CZ)) as p:
    # scaled along y between the scale and the crate
    for sx in (-1, 1):
        for sz in (-1, 1):
            turns, n = 3.5, 34
            p.tube([(sx * 0.17 + 0.017 * math.cos(2 * math.pi * turns * i / n), 0.0485 * i / n, sz * 0.15 + 0.017 * math.sin(2 * math.pi * turns * i / n)) for i in range(n + 1)], 0.0036, seg=5, smooth=False)
with k.part("crate", "mid", pivot=(CX, CY, CZ)) as p:
    w, d, h, t = 0.42, 0.37, 0.23, 0.014

    def panel(width, gaps, y0):
        holes = []
        gw = (width - 0.05 - 0.018 * (gaps - 1)) / gaps
        for i in range(gaps):
            holes.append(rrect(gw, 0.05, 0.008, 2, at=(-width / 2 + 0.025 + gw / 2 + i * (gw + 0.018), y0))[::-1])
        return holes

    for s in (-1, 1):
        gaps = panel(w, 4, 0.045 if s > 0 else 0.06) if s > 0 else panel(w, 4, 0.06) + panel(w, 4, 0.14)
        p.plate(fillet([(-w / 2, 0), (w / 2, 0), (w / 2, h), (-w / 2, h)], 0.012, 3), t, at=(0, 0, s * (d / 2 - t / 2)), bevel=0.003, holes=gaps, bseg=1)
        p.plate(fillet([(-d / 2, 0), (d / 2, 0), (d / 2, h), (-d / 2, h)], 0.012, 3), t, at=(s * (w / 2 - t / 2), 0, 0), axis="x", bevel=0.003, holes=panel(d, 3, 0.06) + panel(d, 3, 0.14), bseg=1)
    p.box((w - 0.01, 0.012, d - 0.01), (0, 0.006, 0), r=0.002, seg=1, tone=0.4)
    # a thicker rim
    for s in (-1, 1):
        p.box((w + 0.018, 0.022, 0.024), (0, h - 0.008, s * (d / 2 - 0.004)), r=0.006, seg=2)
        p.box((0.024, 0.022, d + 0.01), (s * (w / 2 - 0.004), h - 0.008, 0), r=0.006, seg=2)
with k.part("words", "white", parent="crate") as p:
    p.text("PLASTIC", 0.076, 0.008, at=(0, 0.122, 0.37 / 2 + 0.004), bevel=0.0015, spacing=1.08, res=3)
with still("white") as p:  # nope
    p.text("NOT", 0.058, 0.008, at=(BIN, 0.281, z0 + 0.185 + 0.004), bevel=0, spacing=1.1, res=3)
    p.text("PLASTIC", 0.058, 0.008, at=(BIN, 0.215, z0 + 0.185 + 0.004), bevel=0, spacing=1.04, res=3)

# the rack on the crate, the cogs it turns, the rod that goes up to the chart
M = 0.0115
with k.part("rack", "steel", parent="crate") as p:
    x, z = 0.685 - CX, -0.085 - CZ
    teeth = []
    n = 24
    for i in range(n):
        y = 0.17 + i * math.pi * M / 2.0 * 0.66
        pitch = math.pi * M / 2.0 * 0.66
        teeth += [(0.0, y), (0.0, y + pitch * 0.16), (0.012, y + pitch * 0.34), (0.012, y + pitch * 0.66), (0.0, y + pitch * 0.84)]
    y1 = teeth[-1][1]
    p.plate([(-0.018, 0.17)] + teeth + [(-0.018, y1)], 0.02, at=(x, 0, z), bevel=0.0015, bseg=1)
    p.box((0.05, 0.03, 0.06), (x + 0.002, 0.185, z + 0.035), r=0.005, seg=2)


def cog(name, look, teeth, at, h=0.024, spokes=5):
    r = teeth * M / 2
    with k.part(name, look, pivot=at, teeth=teeth) as p:
        p.gear(r, teeth, h, spokes=spokes, hole=0.17 if teeth > 18 else 0.24)
    return r


ra = cog("cog_a", "graphite", 22, (0.685 + 0.009 + 22 * M / 2, 0.475, -0.085), spokes=5)
ax = 0.685 + 0.009 + ra
rb = 16 * M / 2
dist = ra + rb - 1.05 * M * 0.95
cog("cog_b", "steel", 16, (ax + dist * math.cos(math.radians(14)), 0.475 + dist * math.sin(math.radians(14)), -0.085), spokes=0)
with k.part("rod", "steel", pivot=(ax + dist * math.cos(math.radians(14)), 0.475 + dist * math.sin(math.radians(14)), -0.062)) as p:
    # hangs from a pin on the smaller cog; its other end runs in the shelf
    p.box((0.016, 0.145, 0.009), (0, 0.0725, 0), r=0.003, seg=2)
    p.cyl(0.0145, 0.014, (0, 0, 0.001), axis="z", bevel=0.002, seg=20)
    p.cyl(0.006, 0.02, (0, 0, 0.003), axis="z", bevel=0.001, seg=12, tone=0.3)

# ---------------------------------------------------------------------------
# the dashboard
# ---------------------------------------------------------------------------
BW, BH = 0.80, 0.60
BY = 1.01
with still("shell") as p:  # board
    p.plate(rrect(BW, BH, 0.028, 5), 0.045, at=(BX, BY, BZ), bevel=0.008)
    p.drop(lambda c, n: n.z > 0.9)
    # posts and feet, and the beams the cogs sit on
    for s in (-1, 1):
        x = BX + s * 0.36
        p.box((0.036, 0.74, 0.03), (x, 0.38, BZ - 0.012), r=0.006, seg=2)
        p.box((0.06, 0.016, 0.24), (x, 0.008, BZ - 0.012), r=0.005, seg=2)
    p.box((0.70, 0.03, 0.02), (BX, 0.475, BZ - 0.014), r=0.004, seg=1)
    p.box((0.70, 0.026, 0.02), (BX, 0.20, BZ - 0.014), r=0.004, seg=1)
with still("rubber") as p:  # bezel
    p.plate(rrect(BW - 0.01, BH - 0.01, 0.024, 5), 0.012, at=(BX, BY, BZ + 0.0235), bevel=0.003, holes=[rrect(BW - 0.045, BH - 0.045, 0.012, 4)[::-1]])
with k.part("screen", "own") as p:
    p.sheet(BW - 0.042, BH - 0.042, at=(BX, BY, BZ + 0.0245))
with still("mid") as p:  # shelf
    p.box((BW + 0.02, 0.072, 0.15), (BX, 0.672, BZ + 0.10), r=0.012)
    p.box((BW - 0.03, 0.05, 0.06), (BX, 0.665, BZ + 0.0), r=0.004, seg=1)
    for i in range(9):
        p.plate(rrect(0.062, 0.062, 0.006, 2), 0.004, at=(BX + (i - 4) * 0.0855, 0.709, BZ + 0.10), axis="y", bevel=0.001, bseg=1, tone=0.12)
with still("white") as p:  # digits
    for i in range(9):
        p.text(str(i + 1), 0.05, 0.006, at=(BX + (i - 4) * 0.0855, 0.671, BZ + 0.178), bevel=0, res=3)
for i in range(9):
    with k.part(f"bar_{i}", "white", pivot=(BX + (i - 4) * 0.0855, 0.706, BZ + 0.10)) as p:
        p.box((0.05, 1.0, 0.05), (0, 0.5, 0), r=0.003, seg=1)

# ---------------------------------------------------------------------------
# the electronics, on the dashboard's back
# ---------------------------------------------------------------------------
PX, PY, PZ = BX - 0.03, 1.055, BZ - 0.045
with k.part("pi_board", "green", board=1) as p:
    p.plate(rrect(0.34, 0.224, 0.016, 5), 0.007, at=(PX, PY, PZ), bevel=0.001, holes=[[(sx * 0.155 + 0.006 * math.cos(a * math.pi / 4), sy * 0.097 + 0.006 * math.sin(a * math.pi / 4)) for a in range(8)][::-1] for sx in (-1, 1) for sy in (-1, 1)])


def on_pi(x, y):
    """A place on the board, seen from behind."""
    return (PX - x, PY + y)


with still("steel") as p:  # pi_metal
    # sockets along the right edge (seen from behind), small ones along the bottom
    for (y, h) in ((0.066, 0.056), (-0.002, 0.056)):
        x, yy = on_pi(0.142, y)
        p.box((0.076, h, 0.058), (x, yy, PZ - 0.033), r=0.003, seg=1)
        for s in (-1, 1):
            p.box((0.003, h * 0.8, 0.018), (x - 0.0375, yy, PZ - 0.033 + s * 0.013), r=0, tone=0.1)
    x, yy = on_pi(0.136, -0.072)
    p.box((0.082, 0.06, 0.05), (x, yy, PZ - 0.029), r=0.003, seg=1)
    p.box((0.003, 0.042, 0.032), (x - 0.0405, yy, PZ - 0.029), r=0, tone=0.1)
    for (x, w) in ((-0.125, 0.036), (-0.066, 0.03), (-0.018, 0.03)):
        x, yy = on_pi(x, -0.104)
        p.box((w, 0.026, 0.013), (x, yy, PZ - 0.01), r=0.002, seg=1)
    # the processor
    x, yy = on_pi(-0.05, 0.012)
    p.box((0.062, 0.062, 0.008), (x, yy, PZ - 0.008), r=0.002, seg=1)
    # the pins
    for i in range(20):
        for j in (0, 1):
            x, yy = on_pi(-0.143 + i * 0.0108, 0.09 + j * 0.0108)
            p.box((0.0026, 0.0026, 0.028), (x, yy, PZ - 0.018), r=0)
    for (sx, sy) in ((-1, -1), (-1, 1), (1, -1), (1, 1)):
        p.cyl(0.0085, 0.05, (PX + sx * 0.155, PY + sy * 0.097, PZ + 0.0), axis="z", bevel=0.001, seg=14)
with still("rubber") as p:  # pi_chips
    x, yy = on_pi(-0.143 + 9.5 * 0.0108, 0.0954)
    p.box((0.222, 0.024, 0.012), (x, yy, PZ - 0.009), r=0.001, seg=1)
    for (x, y, w, h) in ((0.03, 0.02, 0.046, 0.034), (0.05, -0.06, 0.03, 0.03), (-0.12, 0.045, 0.026, 0.02), (-0.11, -0.03, 0.014, 0.04), (0.02, -0.085, 0.02, 0.012), (0.075, 0.03, 0.012, 0.04)):
        x, yy = on_pi(x, y)
        p.box((w, h, 0.008), (x, yy, PZ - 0.007), r=0.001, seg=1)
with k.part("pi_led", "green") as p:
    x, yy = on_pi(-0.152, -0.055)
    p.box((0.012, 0.007, 0.006), (x, yy, PZ - 0.006), r=0.001, seg=1)
with k.part("pi_plate", "own") as p:
    p.sheet(0.24, 0.0594, at=(BX - 0.03, 1.238, BZ - 0.0315), rot=(0, 180, 0))
with still("rubber") as p:  # vents
    for i in range(5):
        p.box((0.16, 0.008, 0.005), (BX + 0.27, 1.21 - i * 0.02, BZ - 0.0235), r=0.001, seg=1)
        p.box((0.16, 0.008, 0.005), (BX - 0.27, 0.83 - i * 0.02 + 0.02, BZ - 0.0235), r=0.001, seg=1)

with still("rubber") as p:  # wires
    # power for the arm, the belt and the camera, clipped along the far rail
    zr = ZB - RAIL - 0.018
    p.tube([(CAM + 0.03, 0.86, -0.30), (CAM + 0.045, 0.70, -0.31), (CAM + 0.034, 0.45, -0.31), (CAM + 0.04, 0.33, -0.26), (CAM + 0.12, 0.30, -0.1), (CAM + 0.24, 0.335, zr - 0.02), (-0.05, 0.325, zr - 0.02), (0.14, 0.285, zr - 0.05)], 0.0075, seg=6, samples=48)
    p.tube([(AX + 0.05, 0.10, AZ - 0.05), (AX + 0.14, 0.03, AZ - 0.10), (BX - 0.30, 0.028, BZ - 0.09), (BX - 0.345, 0.12, BZ - 0.06), (BX - 0.352, 0.4, BZ - 0.045), (BX - 0.35, 0.72, BZ - 0.045), (BX - 0.30, 0.79, BZ - 0.045), (BX - 0.22, 0.79, BZ - 0.03)], 0.0085, seg=6, samples=48)
    # the screen's own cable, from the small socket on the computer
    x, yy = on_pi(-0.066, -0.115)
    p.tube([(x, yy, PZ - 0.01), (x + 0.01, yy - 0.05, PZ - 0.02), (x + 0.08, yy - 0.085, PZ - 0.014), (x + 0.17, yy - 0.06, PZ + 0.0), (x + 0.21, yy + 0.02, PZ + 0.016)], 0.0075, seg=8)
with still("green") as p:  # jumpers
    # from three pins to the light at the belt's end
    for j, i in enumerate((3, 4, 6)):
        x, yy = on_pi(-0.143 + i * 0.0108, 0.0954)
        p.tube([(x, yy, PZ - 0.03), (x + 0.015 + j * 0.008, yy + 0.03, PZ - 0.045 - j * 0.004), (BX + 0.335 - j * 0.009, yy - 0.02, PZ - 0.012), (BX + 0.352 - j * 0.009, 0.75, PZ + 0.0), (BX + 0.35 - j * 0.009, 0.52, PZ + 0.006), (BX + 0.2 - j * 0.004, 0.44 - j * 0.008, PZ + 0.0), (0.72, 0.44 - j * 0.008, PZ + 0.01), (0.672, 0.445 - j * 0.004, ZB - RAIL - 0.02)], 0.0036, seg=5, samples=44)
with still("graphite") as p:  # ribbon
    # the camera's flat cable, clipped to the mast and the far rail
    x, yy = on_pi(0.012, -0.03)
    p.strip([(x, yy, PZ - 0.008), (x, yy - 0.03, PZ - 0.045), (x, 0.93, PZ - 0.036), (x, 0.78, PZ - 0.006), (x, 0.60, PZ + 0.002), (x, 0.515, PZ + 0.002)], 0.034, 0.003, side=(1, 0, 0), samples=26)
    p.strip([(x, 0.52, PZ), (0.62, 0.50, PZ), (0.50, 0.41, -0.13), (0.42, 0.365, -0.052), (0.30, 0.36, -0.045), (0.0, 0.36, -0.045), (-0.30, 0.36, -0.045), (CAM + 0.1, 0.37, -0.075), (CAM + 0.034, 0.42, -0.24), (CAM + 0.03, 0.50, -0.322), (CAM + 0.0, 0.66, -0.323), (CAM, 0.84, -0.325), (CAM, 0.93, -0.30)], 0.03, 0.003, side=(0.05, 1, 0.05), samples=70)

with still("graphite") as p:  # sensor
    for s in (-1, 1):
        z = ZB + s * (RAIL + 0.004)
        p.box((0.03, 0.10, 0.02), (0.662, TOP + 0.045, z + s * 0.012), r=0.004, seg=2)
        p.cyl(0.0085, 0.012, (0.662, TOP + 0.062, z - s * 0.001), axis="z", bevel=0.002, seg=16, tone=0.6)
with k.part("ray", "green") as p:
    p.cyl(0.0022, 2 * RAIL - 0.01, (0.662, TOP + 0.062, ZB), axis="z", bevel=0, seg=8)

# ---------------------------------------------------------------------------
# how fast it runs
# ---------------------------------------------------------------------------
k.pivot("panel", (LEVER, 0.318, ZB + RAIL + 0.045), rot=(-24, 0, 0))
with k.part("plate", "dark", parent="panel") as p:
    p.plate(rrect(0.31, 0.135, 0.018), 0.03, bevel=0.006)
    p.box((0.05, 0.05, 0.05), (0, 0.02, -0.03), r=0.004, seg=1)
with k.part("slot", "rubber", parent="panel") as p:
    p.plate(rrect(0.25, 0.022, 0.011, 5), 0.006, at=(0, 0.028, 0.0155), bevel=0.001, bseg=1)
with k.part("marks", "white", parent="panel") as p:
    for i in range(9):
        h = 0.02 if i % 4 == 0 else 0.011
        p.box((0.0045, h, 0.004), (-0.112 + i * 0.028, 0.0 - (0.02 - h) / 2, 0.017), r=0)
    p.text("SPEED", 0.044, 0.005, at=(0, -0.039, 0.0175), bevel=0, spacing=1.12, res=2)
with k.part("lever", "green", pivot=(0, 0.028, 0.018), parent="panel") as p:
    p.lathe([(0.0, 0.062), (0.016, 0.0605), (0.024, 0.054), (0.027, 0.044), (0.025, 0.034), (0.017, 0.027), (0.0, 0.026)], axis="z", seg=36)
with k.part("stem", "steel", parent="lever") as p:
    p.cyl(0.0075, 0.032, (0, 0, 0.014), axis="z", bevel=0.001, seg=16)

# ---------------------------------------------------------------------------
# what comes down the line: each lies on the belt, its origin where it touches
# ---------------------------------------------------------------------------
place = [2.2]


def item(name, look, **o):
    place[0] += 0.3
    return k.part(name, look, pivot=(place[0], 0.5, 0), **o)


# a water bottle somebody has squeezed
with item("item_bottle", "glass") as p:
    prof = [(0.0, -0.085), (0.022, -0.085), (0.031, -0.078), (0.033, -0.066), (0.033, -0.046), (0.0305, -0.041), (0.033, -0.036), (0.033, -0.012), (0.0305, -0.007), (0.033, -0.002),
            (0.033, 0.018), (0.028, 0.038), (0.016, 0.052), (0.0125, 0.056), (0.0125, 0.068), (0.0, 0.068)]
    p.lathe(prof, axis="x", seg=30, step=0.009)

    def squeeze(c):
        t = math.exp(-((c.x + 0.012) / 0.035) ** 2)
        a = math.atan2(c.z, c.y)
        c.y *= 1 - 0.34 * t + 0.05 * math.sin(c.x * 120 + a * 2) * t
        c.z *= 1 + 0.12 * t
        return c

    bend(p, squeeze)
    bend(p, lambda c: c + type(c)((0, 0.031, 0)))
with k.part("item_bottle_a", "matcha", parent="item_bottle") as p:
    p.cyl(0.0155, 0.02, (0.077, 0.031, 0), axis="x", bevel=0.002, seg=24)
    for i in range(16):
        a = 2 * math.pi * i / 16
        p.box((0.016, 0.002, 0.002), (0.077, 0.031 + 0.0155 * math.cos(a), 0.0155 * math.sin(a)), r=0)

# a cap
with item("item_cap", "matcha") as p:
    p.lathe([(0.0, 0.026), (0.034, 0.026), (0.038, 0.022), (0.038, 0.0), (0.0345, 0.0), (0.0345, 0.02), (0.0, 0.021)], seg=40)
    for i in range(26):
        a = 2 * math.pi * i / 26
        p.box((0.003, 0.018, 0.003), (0.0383 * math.cos(a), 0.011, 0.0383 * math.sin(a)), r=0, rot=(0, -math.degrees(a), 0))

# a detergent jug, flat on its side
with item("item_jug", "shell") as p:
    out = fillet([(-0.062, -0.075), (0.062, -0.075), (0.066, 0.02), (0.044, 0.062), (0.014, 0.075), (0.014, 0.088), (-0.016, 0.088), (-0.016, 0.075), (-0.062, 0.05)],
                 [0.018, 0.018, 0.02, 0.016, 0.004, 0.002, 0.002, 0.004, 0.02], 5)
    grip = fillet([(0.028, -0.03), (0.047, -0.03), (0.047, 0.018), (0.032, 0.036), (0.028, 0.034)], 0.008, 3)[::-1]
    p.plate(out, 0.05, at=(0, 0.025, 0), axis="y", bevel=0.016, holes=[grip], bseg=3)
with k.part("item_jug_a", "green", parent="item_jug") as p:
    p.cyl(0.0205, 0.026, (-0.001, 0.025, -0.1), axis="z", bevel=0.003, seg=26)

# a yogurt tub on its side
with item("item_tub", "white") as p:
    prof = [(0.0, 0.0), (0.031, 0.0), (0.0335, 0.003), (0.043, 0.074), (0.0475, 0.075), (0.0475, 0.08), (0.0405, 0.08), (0.031, 0.006), (0.0, 0.006)]
    p.lathe(prof, seg=40)
    bend(p, lambda c: type(c)((c.y - 0.04, 0.0445 - c.x, c.z)))

# a toy brick
with item("item_brick", "white") as p:
    p.box((0.094, 0.044, 0.064), (0, 0.022, 0), r=0.003, seg=1)
    for x in (-0.031, 0.0, 0.031):
        for z in (-0.0155, 0.0155):
            p.cyl(0.0105, 0.011, (x, 0.0485, z), bevel=0.0015, seg=16, bseg=1)

# a duck
with item("item_duck", "white") as p:
    prof = [(0.0, 0.0), (0.03, 0.001), (0.044, 0.012), (0.05, 0.03), (0.045, 0.046), (0.026, 0.056), (0.0, 0.058)]
    p.lathe(prof, seg=28, step=0.009)

    def body(c):
        c.x *= 1.24
        c.z *= 0.86
        # the tail goes up
        if c.x < -0.03:
            c.y += (-0.03 - c.x) * 0.9 * min(1, c.y / 0.03)
        return c

    bend(p, body)
    p.ball(0.031, (0.03, 0.082, 0), seg=22)
    for s in (-1, 1):
        p.ball(0.022, (-0.008, 0.036, s * 0.039), seg=14, squash=(1.35, 0.8, 0.4))
        p.ball(0.0042, (0.054, 0.09, s * 0.0155), seg=8, tone=0.05)
with k.part("item_duck_a", "matcha", parent="item_duck") as p:
    p.ball(0.014, (0.063, 0.077, 0), seg=18, squash=(1.25, 0.42, 1.0))

# not plastic: a drinks can that has been stepped on
with item("item_can", "steel") as p:
    prof = [(0.0, -0.056), (0.026, -0.058), (0.03, -0.062), (0.0375, -0.05), (0.0375, 0.047), (0.031, 0.058), (0.031, 0.062), (0.028, 0.062), (0.027, 0.056), (0.0, 0.056)]
    p.lathe(prof, axis="x", seg=32, step=0.009)

    def crush(c):
        a = math.atan2(c.z, c.y)
        t = math.exp(-((c.x - 0.004) / 0.022) ** 2)
        kk = 1 - t * (0.2 + 0.16 * math.cos(3 * a + 0.6)) - 0.02 * math.sin(c.x * 160 + 2 * a) * t
        return type(c)((c.x * (0.94 - 0.1 * t), c.y * kk + 0.035 - 0.05 * c.x * t, c.z * kk))

    bend(p, crush)
    p.box((0.002, 0.012, 0.02), (0.0555, 0.043, 0.0), r=0.0008, seg=1, tone=0.45)

# a nut
with item("item_nut", "graphite") as p:
    hexa = [(0.052 * math.cos(math.radians(60 * i)), 0.052 * math.sin(math.radians(60 * i))) for i in range(6)]
    p.plate(hexa, 0.036, at=(0, 0.018, 0), axis="y", bevel=0.005, holes=[[(0.026 * math.cos(2 * math.pi * i / 28), 0.026 * math.sin(2 * math.pi * i / 28)) for i in range(28)][::-1]])
    for i in range(5):
        p.ring(0.026, 0.0022, at=(0, 0.007 + i * 0.0055, 0), seg=20, rseg=4, tone=0.6)

# a battery
with item("item_battery", "rubber") as p:
    p.cyl(0.0235, 0.078, (-0.012, 0.0235, 0), axis="x", bevel=0.002, seg=32)
with k.part("item_battery_a", "steel", parent="item_battery") as p:
    p.cyl(0.0236, 0.026, (0.04, 0.0235, 0), axis="x", bevel=0.003, seg=32)
    p.cyl(0.009, 0.008, (0.056, 0.0235, 0), axis="x", bevel=0.002, seg=18)

# ---------------------------------------------------------------------------
# what the pointer meets
# ---------------------------------------------------------------------------
with k.part("hit_hopper", "stand") as p:
    p.box((0.36, 0.52, 0.36), (HX, 0.79, ZB), r=0)
with k.part("hit_cam", "stand", parent="head") as p:
    p.box((0.28, 0.2, 0.42), (0, 0, 0.0), r=0)
with k.part("hit_upper", "stand", parent="upper") as p:
    p.box((0.15, 0.56, 0.13), (0, 0.22, 0), r=0)
with k.part("hit_fore", "stand", parent="fore") as p:
    p.box((0.12, 0.5, 0.12), (0, 0.22, 0), r=0)
with k.part("hit_wrist", "stand", parent="wrist") as p:
    p.box((0.13, 0.2, 0.1), (0, -0.09, 0), r=0)
with k.part("hit_lever", "stand", parent="panel") as p:
    p.box((0.32, 0.15, 0.1), (0, 0, 0.03), r=0)
with k.part("hit_board", "stand") as p:
    p.box((0.84, 0.66, 0.2), (BX, 0.98, BZ + 0.06), r=0)
with k.part("hit_pi", "stand") as p:
    p.box((0.36, 0.25, 0.08), (PX, PY, PZ - 0.03), r=0)

for part in STILL.values():
    k.finish(part)
k.export(dist=0.12)
