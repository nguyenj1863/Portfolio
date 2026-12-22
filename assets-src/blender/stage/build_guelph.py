"""
University of Guelph: a help desk whose printer never stops.

  blender --background --factory-startup --python assets-src/blender/stage/build_guelph.py

Tickets come up out of the printer onto an easel; a stamp on a sprung arm swings
down on them like a mousetrap; stamped, they fly onto the pile beside it. There
is a bell to ring and a keyboard to type on. Behind the desk hangs what every
help desk has: a cable nobody can untangle, and a power bar plugged into itself.

  still_*                 all that never moves, by look: desk, printer, easel, tangle
  sign                    hangs under the desk's front edge, turns about its upper edge (x)
  hammer > pad            the stamp's arm; its pivot is the hinge, modelled as it lies on the paper
  cutter                  the toothed bar at the slot (moves along y)
  roll                    the paper roll behind the easel, turns about x
  lcd                     the printer's display (uv)
  feed, rocker            the button that asks for paper, and the power switch (turns about x)
  board                   the keyboard's case; the keys are made by the scene
  bell, plunger           the plunger moves along y
  strip_light             the power bar's light

Tickets, the pile and the keys are made by the scene (src/lib/stage/scenes/guelph.ts).
"""
import math
import os
import random
import sys
from contextlib import contextmanager

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit, fillet, rrect  # noqa: E402

DY = 0.34  # the desk's top
PX, PW = -0.46, 0.70  # the printer: middle and width
P1 = 0.62  # its top
TILT = 22.0  # how far the easel leans back
CO, SI = math.cos(math.radians(TILT)), math.sin(math.radians(TILT))
SLOT = (0.625, 0.055)  # (y, z) where the paper comes out
HINGE, OFF = 0.55, 0.036  # along the easel, and off it
STAMP = 0.35  # from the hinge to the middle of the stamp
KX, KZ = 0.285, 0.215  # the keyboard
BELL = (0.785, 0.19)

k = Kit("guelph")
STILL = {look: k.part(f"still_{look}", look) for look in ("shell", "mid", "dark", "steel", "graphite", "rubber", "white")}


@contextmanager
def still(look):
    yield STILL[look]


def side(points, r, n=5):
    """An outline given as (z, y), for plates extruded along x."""
    return fillet([(-z, y) for z, y in points], r, n)


def easel(s, out=0.0):
    """(y, z) of a point s up the easel and `out` in front of it."""
    return (SLOT[0] + s * CO + out * SI, SLOT[1] - s * SI + out * CO)


# ---------------------------------------------------------------------------
# the desk
# ---------------------------------------------------------------------------
with still("mid") as p:
    p.plate(rrect(1.86, 0.82, 0.05, 6), 0.034, at=(0.0, DY - 0.017, -0.02), axis="y", bevel=0.007)
    p.drop(lambda c, n: n.y < -0.9)
with still("graphite") as p:
    # two frames of square tube, and a rail between them at the back
    for x in (-0.82, 0.82):
        for z in (-0.35, 0.30):
            p.box((0.034, DY - 0.05, 0.034), (x, (DY - 0.05) / 2 + 0.016, z), r=0.005, seg=1)
            p.cyl(0.024, 0.012, (x, 0.006, z), bevel=0, seg=16)
        p.box((0.034, 0.03, 0.64), (x, DY - 0.049, -0.025), r=0.004, seg=1)
        p.box((0.028, 0.026, 0.64), (x, 0.075, -0.025), r=0.004, seg=1)
    p.box((1.62, 0.03, 0.026), (0.0, DY - 0.06, -0.35), r=0.004, seg=1)

with k.part("sign", "rubber", pivot=(0.0, DY - 0.05, 0.37)) as p:
    p.plate(rrect(1.16, 0.178, 0.016, 4), 0.018, at=(0, -0.094, 0), bevel=0.004)
with k.part("signword", "white", parent="sign") as p:
    p.text("HELP DESK", 0.15, 0.008, at=(0, -0.096, 0.012), bevel=0.0015, spacing=1.1, res=4)
with k.part("signrings", "steel", parent="sign") as p:
    for x in (-0.49, 0.49):
        p.ring(0.013, 0.003, at=(x, -0.002, 0), axis="x", seg=18, rseg=5)

# ---------------------------------------------------------------------------
# the printer
# ---------------------------------------------------------------------------
with still("shell") as p:
    prof = [(-0.31, DY + 0.016), (0.16, DY + 0.016), (0.178, DY + 0.06), (0.128, P1 - 0.05), (0.075, P1), (-0.31, P1)]
    p.plate(side(prof, [0.02, 0.012, 0.03, 0.04, 0.03, 0.05]), PW, at=(PX, 0, 0), axis="x", bevel=0.016, bseg=3)
    # the seam of the lid, and a grip on either side of it
    p.box((PW + 0.004, 0.005, 0.40), (PX, P1 - 0.085, -0.10), r=0, tone=0.2)
with still("rubber") as p:
    for sx in (-1, 1):
        for z in (-0.24, 0.10):
            p.cyl(0.026, 0.018, (PX + sx * 0.28, DY + 0.009, z), bevel=0.003, seg=18)
        for i in range(7):
            p.box((0.005, 0.012, 0.16), (PX + sx * (PW / 2 + 0.001), DY + 0.075 + i * 0.021, -0.12), r=0)
    # the slot
    p.box((0.45, 0.012, 0.03), (PX, P1 + 0.001, SLOT[1] + 0.004), r=0.003, seg=1)
    # sockets on the back
    p.box((0.075, 0.045, 0.012), (PX + 0.16, DY + 0.075, -0.312), r=0.004, seg=1)
    p.box((0.05, 0.03, 0.012), (PX + 0.03, DY + 0.07, -0.312), r=0.004, seg=1)
with still("white") as p:
    p.box((0.37, 0.10, 0.004), (PX - 0.02, DY + 0.175, -0.3125), r=0.001, seg=1)

# the front panel: it slopes with the casing
FY, FZ = DY + 0.135, 0.1535
SLOPE = -math.degrees(math.atan2(0.178 - 0.128, (P1 - 0.05) - (DY + 0.06)))
k.pivot("panel", (PX, FY, FZ), rot=(SLOPE, 0, 0))
with k.part("panelplate", "dark", parent="panel") as p:
    p.plate(rrect(0.61, 0.128, 0.018), 0.01, at=(0, 0, 0.003), bevel=0.003)
with k.part("lcd", "own", parent="panel") as p:
    p.sheet(0.30, 0.0944, at=(-0.13, 0, 0.0145))
with k.part("feedring", "rubber", parent="panel") as p:
    p.lathe([(0.0, 0.007), (0.043, 0.007), (0.043, 0.012), (0.036, 0.013), (0.0, 0.013)], at=(0.12, 0, 0), axis="z", seg=30)
    p.plate(rrect(0.066, 0.094, 0.01), 0.008, at=(0.235, 0, 0.0095), bevel=0.002, bseg=1)
with k.part("feed", "green", pivot=(0.12, 0, 0.013), parent="panel") as p:
    p.lathe([(0.0, 0.016), (0.02, 0.015), (0.0295, 0.01), (0.031, 0.0), (0.031, -0.006)], axis="z", seg=34)
with k.part("rocker", "white", pivot=(0.235, 0, 0.011), parent="panel") as p:
    p.box((0.044, 0.068, 0.018), (0, 0, 0.0), r=0.003, seg=2)
    p.box((0.005, 0.018, 0.003), (0, 0.018, 0.0088), r=0, tone=0.1)
    p.ring(0.008, 0.0022, at=(0, -0.018, 0.0088), axis="z", seg=20, rseg=5, tone=0.1)

# the roll, and what it turns on
RY, RZ, RR = 0.757, -0.205, 0.112
with k.part("roll", "white", pivot=(PX, RY, RZ)) as p:
    prof = [(0.03, -0.20), (RR, -0.20), (RR, 0.20), (0.03, 0.20), (0.03, -0.20)]
    p.lathe(prof, axis="x", seg=48)
    for s in (-1, 1):
        for j in range(5):
            p.ring(0.044 + j * 0.0132, 0.0011, at=(s * 0.2003, 0, 0), axis="x", seg=40, rseg=4, tone=0.55)
        p.box((0.0015, 0.05, 0.004), (s * 0.201, 0.075, 0), r=0, tone=0.3)
with still("graphite") as p:
    p.cyl(0.013, 0.46, (PX, RY, RZ), axis="x", bevel=0.002, seg=18)
    for s in (-1, 1):
        p.plate(side([(-0.05, P1 - 0.01), (0.05, P1 - 0.01), (0.026, RY + 0.012), (-0.026, RY + 0.012)], [0, 0, 0.02, 0.02], 4), 0.014, at=(PX + s * 0.222, 0, RZ), axis="x", bevel=0.003, bseg=1)
        p.cyl(0.021, 0.012, (PX + s * 0.234, RY, RZ), axis="x", bevel=0.003, seg=22, bseg=1)

# ---------------------------------------------------------------------------
# the easel the paper climbs, and the stamp
# ---------------------------------------------------------------------------
y, z = easel(0.2725)
with still("dark") as p:
    p.plate(rrect(0.49, 0.565, 0.02), 0.014, at=(PX, y, z), rot=(-TILT, 0, 0), bevel=0.004)
with still("steel") as p:
    # the edges the paper runs between
    for s in (-1, 1):
        y0, z0 = easel(0.0, 0.016)
        y1, z1 = easel(0.50, 0.016)
        p.tube([(PX + s * 0.222, y0, z0), (PX + s * 0.222, y1, z1)], 0.006, seg=8, smooth=False)
        for q in (0.06, 0.44):
            yy, zz = easel(q, 0.01)
            p.box((0.02, 0.012, 0.014), (PX + s * 0.223, yy, zz), r=0.002, seg=1, rot=(-TILT, 0, 0))
        # struts behind
        ya, za = easel(0.46, -0.012)
        p.tube([(PX + s * 0.20, ya, za), (PX + s * 0.20, P1 - 0.005, -0.27)], 0.0085, seg=8, smooth=False)
HY, HZ = easel(HINGE, OFF)
with still("graphite") as p:
    # the hinge: ears on the easel, an axle through them, and the spring wound on it
    for s in (-1, 1):
        yy, zz = easel(HINGE - 0.03, 0.012)
        p.box((0.022, 0.10, 0.056), (PX + s * 0.229, yy, zz), r=0.006, seg=2, rot=(-TILT, 0, 0))
        p.cyl(0.021, 0.034, (PX + s * 0.244, HY, HZ), axis="x", bevel=0.004, seg=24, bseg=1)
with still("steel") as p:
    p.cyl(0.0095, 0.50, (PX, HY, HZ), axis="x", bevel=0.001, seg=16)
    for s in (-1, 1):
        n, turns = 78, 7
        p.tube([(PX + s * (0.045 + 0.075 * i / n), HY + 0.0165 * math.cos(2 * math.pi * turns * i / n), HZ + 0.0165 * math.sin(2 * math.pi * turns * i / n)) for i in range(n + 1)], 0.0036, seg=5, smooth=False)

# lying on the paper: the arm hangs along -y, the paper is on the -z side
k.pivot("hinge", (PX, HY, HZ), rot=(-TILT, 0, 0))
with k.part("hammer", "steel", parent="hinge") as p:
    for s in (-1, 1):
        p.box((0.017, 0.34, 0.014), (s * 0.170, -0.165, 0.004), r=0.004, seg=2)
        p.cyl(0.019, 0.017, (s * 0.170, 0, 0), axis="x", bevel=0.003, seg=22, bseg=1)
        p.cyl(0.0075, 0.024, (s * 0.170, -STAMP + 0.012, 0.006), axis="x", bevel=0.001, seg=12, tone=0.6)
    p.cyl(0.006, 0.33, (0, -0.13, 0.004), axis="x", bevel=0.001, seg=12)
with k.part("block", "graphite", parent="hammer") as p:
    p.box((0.324, 0.135, 0.036), (0, -STAMP, 0.017), r=0.01)
    p.box((0.24, 0.08, 0.024), (0, -STAMP, 0.043), r=0.008)
    # the knob a hand would push
    p.lathe([(0.0, 0.098), (0.028, 0.096), (0.037, 0.085), (0.035, 0.07), (0.017, 0.061), (0.015, 0.052), (0.0, 0.052)], at=(0, -STAMP, 0), axis="z", seg=32)
with k.part("pad", "green", parent="hammer") as p:
    p.box((0.31, 0.12, 0.011), (0, -STAMP, -0.0045), r=0.003, seg=1)
with k.part("padword", "rubber", parent="hammer") as p:
    # the word and its frame, which face the paper the wrong way round
    import bmesh

    p.text("RESOLVED", 0.055, 0.006, at=(0, 0, 0), bevel=0, res=3, spacing=1.04)
    bm = p.pieces[-1][0]
    for v in bm.verts:
        v.co = (v.co.x, v.co.y - STAMP, -0.0125 - v.co.z)
    bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    w, h = 0.286, 0.098
    p.plate(rrect(w, h, 0.012, 3), 0.006, at=(0, -STAMP, -0.0125), rot=(0, 180, 0), bevel=0, holes=[rrect(w - 0.016, h - 0.016, 0.007, 3)[::-1]])

with k.part("cutter", "steel", pivot=(PX, *easel(0.012, 0.03))) as p:
    teeth = [(-0.215, 0.0)]
    n = 42
    for i in range(n):
        x = -0.215 + 0.43 * i / n
        teeth += [(x, 0.0), (x + 0.005, 0.009)]
    teeth += [(0.215, 0.0), (0.215, -0.016), (-0.215, -0.016)]
    p.plate(teeth[1:], 0.004, rot=(-TILT, 0, 0), bevel=0)
    p.box((0.45, 0.014, 0.014), (0, -0.018, 0.004), r=0.003, seg=1, rot=(-TILT, 0, 0))

# ---------------------------------------------------------------------------
# the keyboard and the bell
# ---------------------------------------------------------------------------
k.pivot("keys", (KX, DY + 0.032, KZ), rot=(9, 0, 0))
with k.part("board", "graphite", parent="keys") as p:
    p.plate(rrect(0.69, 0.30, 0.022), 0.026, at=(0, -0.004, 0), axis="y", bevel=0.006)
    p.box((0.655, 0.004, 0.266), (0, 0.0085, 0), r=0.001, seg=1, tone=0.3)
with still("rubber") as p:
    # its lead: round the back of the pile and over the edge
    p.tube([(KX - 0.28, DY + 0.036, KZ - 0.13), (KX - 0.30, DY + 0.02, KZ - 0.19), (KX - 0.24, DY + 0.012, -0.10), (KX - 0.23, DY + 0.011, -0.24), (KX - 0.20, DY + 0.012, -0.36), (KX - 0.18, DY + 0.006, -0.432), (KX - 0.17, DY - 0.06, -0.452), (0.13, 0.24, -0.49)], 0.0085, seg=6, samples=54)

with k.part("bell", "steel", pivot=(BELL[0], DY, BELL[1])) as p:
    p.lathe([(0.0, 0.102), (0.022, 0.1005), (0.054, 0.088), (0.078, 0.065), (0.088, 0.036), (0.0905, 0.027), (0.0905, 0.023), (0.084, 0.023)], seg=48)
with still("rubber") as p:
    p.lathe([(0.0, 0.022), (0.095, 0.022), (0.099, 0.017), (0.099, 0.002), (0.095, 0.0), (0.0, 0.0)], at=(BELL[0], DY, BELL[1]), seg=44)
with k.part("plunger", "green", pivot=(BELL[0], DY + 0.102, BELL[1])) as p:
    p.lathe([(0.0, 0.031), (0.013, 0.029), (0.0195, 0.023), (0.0195, 0.016), (0.008, 0.013), (0.007, -0.01)], seg=24)

# ---------------------------------------------------------------------------
# behind the desk
# ---------------------------------------------------------------------------
rnd = random.Random(11)
C = (0.06, 0.205, -0.55)
SX, SY, SZ = 0.52, 0.262, -0.392  # the power bar, on the rail
IN = SX - 0.135  # where the tangle ends up
pts = [(PX + 0.16, DY + 0.075, -0.32), (PX + 0.17, DY + 0.06, -0.41), (PX + 0.23, DY - 0.02, -0.47), (-0.10, 0.24, -0.52)]
a = b = 0.0
for i in range(74):
    # wander over a lumpy ball, one loop after another in a different plane
    a += 1.05 + rnd.random() * 0.75
    b += 0.33 + rnd.random() * 0.5
    r = 0.115 + 0.05 * math.sin(i * 1.7) + rnd.random() * 0.03
    pts.append((C[0] + 1.35 * r * math.cos(a) * math.cos(b * 0.7) + 0.02 * math.sin(i), C[1] + r * math.sin(a), C[2] + 0.62 * r * math.sin(b) * math.cos(a * 0.5) + 0.05 * math.sin(a * 1.3)))
pts += [(0.22, 0.13, -0.55), (0.30, 0.13, -0.57), (0.365, 0.19, -0.56), (IN, 0.25, -0.52), (IN, SY, -0.475), (IN, SY, -0.44)]
with still("rubber") as p:
    p.tube(pts, 0.0105, seg=6, samples=430)
    p.box((0.036, 0.036, 0.042), (IN, SY, SZ - 0.045), r=0.005, seg=1)
with still("white") as p:
    p.box((0.46, 0.088, 0.046), (SX, SY, SZ), r=0.01, seg=2)
with still("rubber") as p:
    for i in range(5):
        p.cyl(0.0235, 0.004, (SX - 0.135 + i * 0.068, SY, SZ - 0.0235), axis="z", bevel=0, seg=18)
    # its own lead comes out of one end and goes back into the last of its sockets
    x = SX + 0.137
    p.tube([(SX + 0.228, SY, SZ), (SX + 0.262, SY - 0.005, SZ - 0.006), (SX + 0.30, SY - 0.05, SZ - 0.05), (SX + 0.27, SY - 0.13, SZ - 0.12), (SX + 0.18, SY - 0.13, SZ - 0.17), (x, SY - 0.05, SZ - 0.165), (x, SY, SZ - 0.11), (x, SY, SZ - 0.06)], 0.0105, seg=6, samples=54)
    p.box((0.038, 0.038, 0.044), (x, SY, SZ - 0.045), r=0.005, seg=1)
with k.part("strip_light", "green") as p:
    p.box((0.024, 0.036, 0.008), (SX + 0.198, SY, SZ - 0.0245), r=0.002, seg=1)
with k.part("sticker", "own") as p:
    p.sheet(0.36, 0.09, at=(PX - 0.02, DY + 0.175, -0.3165), rot=(0, 180, 0))

# ---------------------------------------------------------------------------
# what the pointer meets
# ---------------------------------------------------------------------------
with k.part("hit_hammer", "stand", parent="hammer") as p:
    p.box((0.37, 0.27, 0.18), (0, -STAMP + 0.02, 0.03), r=0)
with k.part("hit_feed", "stand", parent="panel") as p:
    p.box((0.10, 0.12, 0.06), (0.12, 0, 0.02), r=0)
with k.part("hit_rocker", "stand", parent="panel") as p:
    p.box((0.095, 0.12, 0.06), (0.235, 0, 0.02), r=0)
with k.part("hit_keys", "stand", parent="keys") as p:
    p.box((0.68, 0.06, 0.295), (0, 0.02, 0), r=0)
with k.part("hit_bell", "stand") as p:
    p.box((0.2, 0.16, 0.2), (BELL[0], DY + 0.07, BELL[1]), r=0)
with k.part("hit_tangle", "stand") as p:
    p.box((0.52, 0.34, 0.3), (C[0], C[1], C[2]), r=0)
with k.part("hit_strip", "stand") as p:
    p.box((0.6, 0.24, 0.2), (SX + 0.03, SY - 0.06, SZ - 0.08), r=0)

for part in STILL.values():
    k.finish(part)
k.export(dist=0.12)
