"""
Karbon Digital: a machine that reads documents.

  blender --background --factory-startup --python assets-src/blender/stage/build_karbon.py

It works from left to right like a letter sorter. Sheets stand on edge in a
hopper; rollers with upright shafts pull one past the scanning light; what it
found pops up as cards behind the track; a claw takes the card that was asked
for to the chute; and the sentence comes out on the tray at the right. The
gears that drive it are on its back.

  body, cheeks, bed       the enclosure: deck, cabinet, console, end plates, the dark bed of the track
  hopper, stack           where sheets wait (the ones that move are made by the scene)
  wheels_*, roller_*      upright rollers; they turn about y
  scanner, bar, pane      the arch over the track, its light and its window; lamp on top
  gear_a, gear_b          gears showing in the cabinet's top; train_* the ones on the back
  rack                    four slots for cards; chute at their right
  gantry, carriage        the beam the claw runs along; cable (unit length), claw, finger_*
  display, screen         what is being asked; screen has uv
  slope, tray             where the answer comes out
  console                 the sloping front; button and key_* move along its y
  note                    a sticky note on the back
  pocket, folders         on the left end: what is still to be read
  crank                   on the right end, geared to the rest (it turns about x)
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit, fillet, rrect  # noqa: E402

DECK, TOP = 0.30, 0.98
FACE = 0.03  # the cabinet's front
BACK = -0.27  # the panel the back gears sit on
TZ = 0.10  # the plane sheets travel in
SCAN = -0.20
SLOTS = [0.115, 0.35, 0.585, 0.82]
CHUTE = 1.0

k = Kit("karbon")


def side(points, r, n=5):
    """An outline given as (z, y), for plates extruded along x."""
    return fillet([(-z, y) for z, y in points], r, n)


# ---------------------------------------------------------------------------
# the enclosure
# ---------------------------------------------------------------------------
with k.part("body", "body") as p:
    prof = [(BACK, 0.05), (0.41, 0.05), (0.41, 0.17), (0.30, DECK), (FACE, DECK), (FACE, TOP), (BACK, TOP)]
    p.plate(side(prof, [0.0, 0.03, 0.035, 0.03, 0.0, 0.04, 0.0]), 2.14, axis="x", bevel=0.006)
    p.drop(lambda c, n: n.y < -0.9 or abs(n.x) > 0.9)
    # the lip that shelters the gears
    p.box((2.14, 0.045, 0.14), (0, TOP - 0.0225, BACK - 0.06), r=0.014)
    p.box((2.14, 0.07, 0.14), (0, 0.085, BACK - 0.06), r=0.014)
    # the groove sheets run in
    p.box((1.62, 0.006, 0.026), (-0.25, DECK + 0.001, TZ), r=0.001, tone=0.1)
    p.box((2.1, 0.005, 0.004), (0, 0.118, 0.411), r=0, tone=0.25)
    for x in (-1.0, 1.0):
        p.screw(0.012, (x, 0.085, 0.413))

# the bed sheets run along, dark so that paper stands out on it
with k.part("bed", "graphite") as p:
    p.plate(rrect(1.02, 0.655, 0.02), 0.01, at=(0.045, DECK + 0.335, FACE + 0.003), bevel=0.003)
    p.box((0.024, 0.62, 0.004), (0.557, 0.625, FACE + 0.009), r=0.001, seg=1, tone=0.2)

with k.part("cheeks", "grey") as p:
    prof = [(-0.42, 0.0), (0.435, 0.0), (0.435, 0.185), (0.325, 0.33), (0.075, 0.36), (0.065, 1.015), (-0.42, 1.015)]
    for s in (-1, 1):
        p.plate(side(prof, [0.02, 0.03, 0.05, 0.05, 0.03, 0.05, 0.05]), 0.05, at=(s * 1.095, 0, 0), axis="x", bevel=0.012)
        for (y, z) in ((0.08, -0.34), (0.08, 0.36), (0.93, -0.34)):
            p.screw(0.016, (s * 1.12, y, z), axis=(s, 0, 0))

# ---------------------------------------------------------------------------
# the hopper
# ---------------------------------------------------------------------------
with k.part("hopper", "grey") as p:
    # side guide, front lip with its word, a finger notch
    p.box((0.018, 0.5, 0.17), (-1.045, DECK + 0.25, 0.115), r=0.007)
    p.plate(rrect(0.52, 0.1, 0.02), 0.022, at=(-0.80, DECK + 0.05, 0.208), bevel=0.005)
    p.box((0.5, 0.012, 0.18), (-0.80, DECK + 0.006, 0.115), r=0.003, tone=0.6)
with k.part("stack", "face") as p:
    import random
    rnd = random.Random(4)
    for i in range(7):
        z = 0.052 + i * 0.0155
        p.box((0.455, 0.594 - rnd.random() * 0.012, 0.0045), (-0.80 + (rnd.random() - 0.5) * 0.018, DECK + 0.012 + 0.297, z), r=0.0008, seg=1, rot=(0, (rnd.random() - 0.5) * 1.6, (rnd.random() - 0.5) * 1.4))

# lettering and louvres, in solid ink
with k.part("words", "rubber") as p:
    p.text("IN", 0.066, 0.008, at=(-0.80, DECK + 0.05, 0.222), bevel=0.0015, spacing=1.15)
    p.text("OUT", 0.06, 0.008, at=(0.83, DECK + 0.044, 0.286), bevel=0.0015, spacing=1.15)
    for i in range(4):
        p.box((0.15, 0.009, 0.006), (SCAN, 0.984 + i * 0.019, 0.2855), r=0.002, seg=1)
    for i in range(6):
        p.box((0.22, 0.009, 0.006), (0.78, 0.785 + i * 0.019, BACK - 0.028), r=0.002, seg=1)

# ---------------------------------------------------------------------------
# rollers: a large one behind the sheet, small wheels in front of it
# ---------------------------------------------------------------------------
for i, (x, r) in enumerate(((-0.50, 0.05), (0.0, 0.05), (0.50, 0.06))):
    with k.part(f"roller_{i}", "rubber", pivot=(x, DECK, TZ - 0.003 - r)) as p:
        p.cyl(r, 0.62, (0, 0.33, 0), bevel=0.004, seg=36)
        for j in range(9):
            p.ring(r + 0.0004, 0.0022, at=(0, 0.06 + j * 0.0675, 0), seg=36, rseg=6, tone=0.5)
    with k.part(f"wheels_{i}", "rubber", pivot=(x, DECK, TZ + 0.036)) as p:
        for y in (0.115, 0.505):
            p.cyl(0.032, 0.045, (0, y, 0), bevel=0.006, seg=26)
            for a in range(8):
                t = math.pi * a / 4
                p.box((0.006, 0.047, 0.006), (0.0305 * math.cos(t), y, 0.0305 * math.sin(t)), r=0.001, seg=1, tone=0.4)
with k.part("shafts", "steel") as p:
    for x in (-0.50, 0.0, 0.50):
        p.cyl(0.0065, 0.68, (x, DECK + 0.33, TZ + 0.036), bevel=0.001, seg=14)
        # what holds the shaft at the top
        p.box((0.026, 0.016, 0.13), (x, 0.965, FACE + 0.055), r=0.004)
    # guides over the sheet's edges
    for (a, b) in ((-0.565, -0.36), (-0.04, 0.505)):
        for y in (0.338, 0.934):
            p.cyl(0.0055, b - a, ((a + b) / 2, y, TZ + 0.012), axis="x", bevel=0.001, seg=12)

# ---------------------------------------------------------------------------
# the scanner
# ---------------------------------------------------------------------------
with k.part("scanner", "body") as p:
    head = [(-0.10, 0.955), (0.285, 0.955), (0.285, 1.05), (0.225, 1.125), (-0.10, 1.125)]
    p.plate(side(head, [0.02, 0.025, 0.04, 0.05, 0.03]), 0.32, at=(SCAN, 0, 0), axis="x", bevel=0.012)
    for s in (-1, 1):
        p.box((0.05, 0.665, 0.1), (SCAN + s * 0.135, DECK + 0.33, 0.225), r=0.016)
    p.box((0.32, 0.035, 0.13), (SCAN, DECK + 0.017, 0.215), r=0.012)
    for (x, y) in ((-0.135, 0.36), (0.135, 0.36), (-0.135, 0.9), (0.135, 0.9)):
        p.screw(0.01, (SCAN + x, y, 0.277))
with k.part("bar", "ink_green") as p:
    p.box((0.21, 0.018, 0.05), (SCAN, 0.95, 0.17), r=0.006)
    p.box((0.21, 0.012, 0.05), (SCAN, 0.338, 0.17), r=0.005)
with k.part("pane", "glass") as p:
    p.box((0.222, 0.62, 0.006), (SCAN, 0.645, 0.262), r=0.002, seg=1)
with k.part("lamp", "ink_green", pivot=(SCAN, 1.125, 0.06)) as p:
    p.lathe([(0.0, 0.05), (0.012, 0.049), (0.024, 0.042), (0.031, 0.03), (0.033, 0.012), (0.033, 0.0)], seg=36)
with k.part("lampring", "graphite") as p:
    p.cyl(0.043, 0.014, (SCAN, 1.129, 0.06), bevel=0.004, seg=32)

# ---------------------------------------------------------------------------
# gears
# ---------------------------------------------------------------------------
M = 0.0131  # the pitch: how wide a tooth is


def gear(name, look, teeth, at, h=0.03, spokes=5, face="z"):
    r = teeth * M / 2
    with k.part(name, look, pivot=at, teeth=teeth) as p:
        p.gear(r, teeth, h, axis=face, spokes=spokes, hole=0.17 if teeth > 18 else 0.24)
        # one spoke is marked
        p.cyl(0.007, h + 0.004, (r * 0.62, 0, 0), axis=face, bevel=0.001, seg=12, tone=0.25)
    return r


gear("gear_a", "graphite", 26, (-0.745, 1.005, -0.12), h=0.035, spokes=6)
gear("gear_b", "steel", 14, (-0.52, 1.03, -0.12), h=0.035, spokes=4)
with k.part("slits", "coal") as p:
    p.plate(rrect(0.40, 0.075, 0.03), 0.012, at=(-0.745, TOP + 0.004, -0.12), axis="y", bevel=0.004)
    p.plate(rrect(0.235, 0.075, 0.03), 0.012, at=(-0.49, TOP + 0.004, -0.12), axis="y", bevel=0.004)

# the train on the back, each gear touching the one before it
train = [(30, None), (16, -38), (34, 24), (14, -30), (22, 34), (30, -22), (16, 40)]
x, y = 0.80, 0.50
pts = []
for i, (t, deg) in enumerate(train):
    if i:
        t0 = train[i - 1][0]
        d = (t + t0) * M / 2 - 1.05 * M * 1.9 * 0.5
        a = math.radians(deg)
        x, y = x - d * math.cos(a), y + d * math.sin(a)
    pts.append((x, y))
    gear(f"train_{i}", "steel" if i % 2 else "graphite", t, (x, y, BACK - 0.035 - (i % 2) * 0.002), h=0.026, spokes=6 if t > 26 else 5 if t > 18 else 0)
with k.part("works", "grey") as p:
    for (x, y) in pts:
        p.cyl(0.014, 0.07, (x, y, BACK - 0.03), axis="z", bevel=0.003, seg=18, tone=0.6)
    # a motor, its feet and the plate it sits on
    p.cyl(0.085, 0.10, (-0.86, 0.29, BACK - 0.055), axis="z", bevel=0.014, seg=48)
    p.box((0.22, 0.03, 0.10), (-0.86, 0.195, BACK - 0.055), r=0.008)
    for i in range(12):
        a = 2 * math.pi * i / 12
        p.box((0.012, 0.012, 0.09), (-0.86 + 0.086 * math.cos(a), 0.29 + 0.086 * math.sin(a), BACK - 0.055), r=0.002, seg=1, rot=(0, 0, math.degrees(a)), tone=0.7)
    p.box((0.3, 0.15, 0.03), (0.78, 0.83, BACK - 0.012), r=0.01)
    for (x, y) in ((-1.0, 0.16), (-1.0, 0.9), (1.0, 0.16), (1.0, 0.9)):
        p.screw(0.014, (x, y, BACK - 0.004), axis=(0, 0, -1))
with k.part("belt", "rubber") as p:
    # from the motor's pulley to the last gear of the train
    (gx, gy) = pts[-1]
    mx, my, R0, R1 = -0.86, 0.29, 0.036, 0.05
    a = math.atan2(gy - my, gx - mx)
    loop = []
    for i in range(13):
        t = a + math.pi / 2 + math.pi * i / 12
        loop.append((mx + R0 * math.cos(t), my + R0 * math.sin(t), BACK - 0.115))
    for i in range(13):
        t = a - math.pi / 2 + math.pi * i / 12
        loop.append((gx + R1 * math.cos(t), gy + R1 * math.sin(t), BACK - 0.115))
    loop.append(loop[0])
    p.tube(loop, 0.007, seg=8, smooth=False)
    p.cyl(0.031, 0.03, (mx, my, BACK - 0.113), axis="z", bevel=0.004, seg=24)
    p.cyl(0.045, 0.055, (gx, gy, BACK - 0.095), axis="z", bevel=0.004, seg=28)
    p.tube([(-0.86, 0.38, BACK - 0.05), (-0.9, 0.5, BACK - 0.06), (-0.98, 0.62, BACK - 0.04), (-1.0, 0.78, BACK - 0.02), (-0.98, 0.86, BACK)], 0.008, seg=8)

# ---------------------------------------------------------------------------
# cards, claw, chute
# ---------------------------------------------------------------------------
with k.part("rack", "grey") as p:
    for x in SLOTS:
        p.plate(rrect(0.226, 0.07, 0.016), 0.022, at=(x, TOP + 0.008, -0.13), axis="y", bevel=0.005)
        p.box((0.208, 0.004, 0.018), (x, TOP + 0.0185, -0.13), r=0.001, tone=0.05)
    p.plate(rrect(0.105, 0.255, 0.03), 0.07, at=(CHUTE, TOP + 0.03, -0.13), axis="y", bevel=0.01, holes=[rrect(0.05, 0.2, 0.02)[::-1]])
    p.box((0.056, 0.004, 0.206), (CHUTE, TOP + 0.004, -0.13), r=0.001, tone=0.04)
with k.part("gantry", "steel") as p:
    for x in (-0.005, 1.062):
        p.box((0.024, 0.47, 0.05), (x, TOP + 0.225, -0.225), r=0.006)
        p.box((0.05, 0.02, 0.09), (x, TOP + 0.01, -0.225), r=0.005)
    for y in (1.40, 1.432):
        p.cyl(0.009, 1.06, (0.5285, y, -0.225), axis="x", bevel=0.001, seg=16)
CARRY = 1.416
with k.part("carriage", "graphite", pivot=(0.82, CARRY, -0.225)) as p:
    p.box((0.11, 0.085, 0.07), (0, 0, 0.0), r=0.016)
    p.box((0.05, 0.035, 0.12), (0, 0.012, 0.07), r=0.01)
    p.cyl(0.03, 0.024, (0, 0.012, 0.095), axis="x", bevel=0.004, seg=26, tone=0.7)
with k.part("cable", "rubber", pivot=(0.0, 0.012, 0.095), parent="carriage") as p:
    p.cyl(0.0042, 1.0, (0, -0.5, 0), bevel=0, seg=10)
with k.part("claw", "ink_green", pivot=(0, -0.12, 0.095), parent="carriage") as p:
    # its origin is where a card's top edge is held
    p.cyl(0.036, 0.034, (0, 0.082, 0), bevel=0.009, seg=32)
    p.cyl(0.016, 0.022, (0, 0.106, 0), bevel=0.004, seg=18)
for i, deg in enumerate((35, 145, 270)):
    k.pivot(f"grip_{i}", (0.028 * math.sin(math.radians(deg - 90)) * -1, 0.075, 0.028 * math.cos(math.radians(deg - 90))), parent="claw", rot=(0, 90 - deg, 0))
    with k.part(f"finger_{i}", "steel", parent=f"grip_{i}") as p:
        p.strip([(0, 0.004, -0.004), (0, -0.012, 0.028), (0, -0.05, 0.038), (0, -0.09, 0.016), (0, -0.106, -0.016)], 0.019, 0.009, side=(1, 0, 0), samples=14)

# ---------------------------------------------------------------------------
# what is asked, and the answer
# ---------------------------------------------------------------------------
with k.part("display", "coal") as p:
    p.plate(rrect(0.5, 0.2, 0.026), 0.05, at=(0.83, 0.845, FACE + 0.02), bevel=0.01)
    for i in range(4):
        p.cyl(0.005, 0.004, (0.83 - 0.23, 0.80 + i * 0.03, FACE + 0.046), axis="z", bevel=0.001, seg=10, tone=0.4)
with k.part("screen", "own") as p:
    p.sheet(0.43, 0.145, at=(0.842, 0.845, FACE + 0.053))
with k.part("slope", "graphite") as p:
    # the answer slides down it, out of the slot above
    p.plate(rrect(0.53, 0.365, 0.02), 0.014, at=(0.83, 0.497, 0.147), rot=(-35, 0, 0), bevel=0.004)
with k.part("tray", "grey") as p:
    for s in (-1, 1):
        p.box((0.014, 0.37, 0.03), (0.83 + s * 0.268, 0.503, 0.155), r=0.005, rot=(-35, 0, 0))
    p.box((0.55, 0.026, 0.05), (0.83, 0.672, FACE + 0.02), r=0.008)
    p.box((0.505, 0.012, 0.01), (0.83, 0.655, FACE + 0.043), r=0.002, seg=1, tone=0.05)
    p.plate(rrect(0.55, 0.085, 0.018), 0.022, at=(0.83, DECK + 0.042, 0.272), bevel=0.005)

# ---------------------------------------------------------------------------
# the console on the sloping front
# ---------------------------------------------------------------------------
k.pivot("console", (0, 0.2375, 0.3575), rot=(49.8, 0, 0))
with k.part("plates", "coal", parent="console") as p:
    p.plate(rrect(0.2, 0.13, 0.03), 0.012, at=(SCAN, 0.004, 0), axis="y", bevel=0.004)
    p.plate(rrect(0.41, 0.115, 0.022), 0.012, at=(0.83, 0.004, 0), axis="y", bevel=0.004)
    p.ring(0.055, 0.007, at=(SCAN, 0.011, 0), seg=48, rseg=10, tone=0.9)
with k.part("button", "ink_green", pivot=(SCAN, 0.012, 0), parent="console") as p:
    p.lathe([(0.0, 0.034), (0.02, 0.033), (0.036, 0.029), (0.045, 0.021), (0.047, 0.012), (0.047, -0.012), (0.0, -0.012)], seg=48)
for i in range(4):
    with k.part(f"key_{i}", "key", pivot=(0.83 + (i - 1.5) * 0.096, 0.014, 0), parent="console") as p:
        p.box((0.078, 0.032, 0.078), (0, 0.008, 0), r=0.01)
        y = 0.0245
        if i == 0:  # a calendar
            p.box((0.034, 0.003, 0.03), (0, y, 0.003), r=0.0008, seg=1, tone=0.15)
            p.box((0.028, 0.003, 0.018), (0, y + 0.0012, 0.006), r=0.0005, seg=1, tone=1.0)
            for s in (-1, 1):
                p.box((0.004, 0.003, 0.01), (s * 0.009, y + 0.0012, -0.013), r=0.0005, seg=1, tone=0.15)
        elif i == 1:
            p.text("$", 0.046, 0.003, at=(0, y, 0), rot=(-90, 0, 0), bevel=0.0005, tone=0.15)
        elif i == 2:  # a table
            for j in range(3):
                p.box((0.036, 0.003, 0.0045), (0, y, -0.0125 + j * 0.0125), r=0.0005, seg=1, tone=0.15)
            for s in (-1, 1):
                p.box((0.0035, 0.003, 0.0295), (s * 0.0165, y, 0), r=0.0005, seg=1, tone=0.15)
        else:  # lines of text, one marked
            for j, w in enumerate((0.036, 0.03, 0.036, 0.02)):
                p.box((w, 0.003, 0.004), (-(0.036 - w) / 2, y, -0.0135 + j * 0.009), r=0.0005, seg=1, tone=0.15)

# a note somebody left on the back
with k.part("note", "own") as p:
    def curl(u, v, x, y):
        return (x, y, 0.03 * max(0.0, 0.45 - v) ** 2)

    p.sheet(0.17, 0.17, at=(0.34, 0.80, BACK - 0.004), nx=1, ny=8, bend=curl, rot=(0, 180, 5))

# ---------------------------------------------------------------------------
# the two ends
# ---------------------------------------------------------------------------
EZ = -0.18  # the middle of an end plate's upper part
with k.part("pocket", "graphite") as p:
    p.plate(rrect(0.42, 0.40, 0.03), 0.012, at=(-1.127, 0.53, EZ), axis="x", bevel=0.003)
    p.plate(rrect(0.42, 0.24, 0.03), 0.012, at=(-1.222, 0.45, EZ), axis="x", bevel=0.003)
    p.box((0.1, 0.012, 0.40), (-1.174, 0.336, EZ), r=0.003)
    for s in (-1, 1):
        p.plate([(-0.05, -0.1), (0.05, -0.1), (0.05, 0.19), (-0.05, 0.1)], 0.01, at=(-1.174, 0.435, EZ + s * 0.203), bevel=0.002)
    for z in (-0.17, 0.17):
        p.screw(0.012, (-1.134, 0.70, EZ + z), axis=(-1, 0, 0), tone=("steel", 1))
    # what it is for
    p.plate(rrect(0.25, 0.085, 0.012), 0.006, at=(-1.230, 0.46, EZ), axis="x", bevel=0.0015, tone="white")
    p.text("TO READ", 0.042, 0.004, at=(-1.234, 0.46, EZ), rot=(0, -90, 0), bevel=0.0008, tone="rubber", spacing=1.08, res=3)
with k.part("folders", "face") as p:
    # each leans a little its own way, and its tab stands further along
    for i, (h, lean, slip, tab) in enumerate(((0.44, 1.6, 0.006, -0.12), (0.41, -1.2, -0.01, 0.0), (0.42, 2.6, 0.012, 0.11))):
        x = -1.146 - i * 0.026
        p.box((0.006, h, 0.35), (x, 0.345 + h / 2, EZ + slip), r=0.002, seg=1, rot=(lean, 0, 2.5 - i * 1.5), tone=0.9 + i * 0.05)
        p.box((0.006, 0.05, 0.085), (x, 0.345 + h + 0.018, EZ + slip + tab), r=0.002, seg=1, rot=(lean, 0, 2.5 - i * 1.5), tone="green" if i == 1 else 0.92)
        for j in range(3):
            p.box((0.0015, 0.007, 0.2 - 0.05 * j), (x - 0.0035, 0.345 + h - 0.035 - j * 0.022, EZ + slip - 0.04 - 0.025 * j), r=0, rot=(lean, 0, 2.5 - i * 1.5), tone=0.35)

CRANK = (1.126, 0.56, EZ)
with k.part("hub", "steel") as p:
    p.cyl(0.10, 0.016, CRANK, axis="x", bevel=0.004, seg=48)
    p.ring(0.076, 0.004, at=(CRANK[0] + 0.008, CRANK[1], CRANK[2]), axis="x", seg=48, rseg=6, tone="graphite")
    for i in range(6):
        a = math.pi * i / 3 + 0.3
        p.bolt(0.009, (CRANK[0] + 0.009, CRANK[1] + 0.088 * math.sin(a), CRANK[2] + 0.088 * math.cos(a)), axis="x")
with k.part("crank", "graphite", pivot=CRANK) as p:
    p.cyl(0.032, 0.05, (0.028, 0, 0), axis="x", bevel=0.005, seg=28)
    p.plate(rrect(0.05, 0.26, 0.024), 0.018, at=(0.046, 0.095, 0), axis="x", bevel=0.004)
    p.cyl(0.012, 0.014, (0.058, 0, 0), axis="x", bevel=0.002, seg=18, tone="steel")
    p.cyl(0.0085, 0.10, (0.10, 0.198, 0), axis="x", bevel=0.001, seg=14, tone="steel")
    p.cyl(0.023, 0.082, (0.104, 0.198, 0), axis="x", bevel=0.008, seg=28, tone="green")
with k.part("vents", "rubber") as p:
    for s in (-1, 1):
        for i in range(5):
            p.box((0.006, 0.008, 0.2), (s * 1.1215, 0.165 + i * 0.02, -0.12), r=0.002, seg=1)

# what the pointer meets
with k.part("hit_pocket", "stand") as p:
    p.box((0.15, 0.56, 0.46), (-1.185, 0.60, EZ), r=0)
with k.part("hit_crank", "stand") as p:
    p.box((0.17, 0.54, 0.54), (1.205, 0.56, EZ), r=0)
with k.part("hit_stack", "stand") as p:
    p.box((0.5, 0.64, 0.17), (-0.81, 0.64, 0.12), r=0)
with k.part("hit_button", "stand", parent="console") as p:
    p.box((0.17, 0.07, 0.14), (SCAN, 0.03, 0), r=0)
for i in range(4):
    with k.part(f"hit_key_{i}", "stand", pivot=(0.83 + (i - 1.5) * 0.096, 0.02, 0), parent="console") as p:
        p.box((0.092, 0.05, 0.11), r=0)
with k.part("hit_claw", "stand", parent="carriage") as p:
    p.box((0.2, 0.36, 0.2), (0, -0.09, 0.05), r=0)
with k.part("hit_gears", "stand") as p:
    p.box((0.52, 0.24, 0.07), (-0.66, 1.1, -0.12), r=0)
with k.part("hit_train", "stand") as p:
    p.box((2.0, 0.78, 0.08), (0, 0.55, BACK - 0.06), r=0)

k.export(dist=0.12)
