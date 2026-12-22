"""
Study Pet: a desk with a computer on it, for a pet that wanders around your desktop.

  blender --background --factory-startup --python assets-src/blender/stage/build_studypet.py

The monitor is the point of it: a deep dotted casing with everything a monitor
has at its back. A small computer beside it does the thinking (the app's
language model runs on the user's own machine), a keyboard and a mouse lie in
front, and a tray collects the questions that are known.

  still_*                       what never moves
  screen                        the monitor's picture (uv, pivot: its middle)
  bezel                         behind the picture
  fan                           in the small computer's front (pivot: its middle, turns about z)
  strip                         its light
  power                         its button (pivot: middle, moves down)
  keys                          a node on top of the keyboard's case; the caps are made by the scene
  mouse > mouse_l, mouse_wheel  (pivot: on the mat; the button's pivot is at its back)
  tray                          a node in the tray, where the cards pile up
  sheet_tray                    the tray's label (uv)
  sheet_sticker_0, _1           stickers on the monitor's back (uv)
  hit_*                         what the pointer meets

The pet, the question cards and the keycaps are made by src/lib/stage/scenes/studypet.ts.
"""
import math
import os
import sys
from contextlib import contextmanager

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit, fillet, rrect  # noqa: E402

k = Kit("studypet")
STILL = {look: k.part(f"still_{look}", look) for look in ("shell", "mid", "dark", "steel", "graphite", "rubber", "white", "green")}


@contextmanager
def still(look):
    yield STILL[look]


DY = 0.30  # the desk's top
W, H = 1.68, 1.05  # the monitor, and its picture
SW, SH = 1.62, 0.972
MY, MZ = DY + 0.115 + H / 2, -0.20

# ---------------------------------------------------------------------------
# the desk
# ---------------------------------------------------------------------------
DW, DD = 2.04, 0.92
with still("mid") as p:
    p.plate(rrect(DW, DD, 0.06, 5), 0.036, at=(0, DY - 0.018, 0), axis="y", bevel=0.007)
    p.drop(lambda c, n: n.y < -0.9)
with still("white") as p:
    # legs that lean out a little, and what holds them together
    for sx in (-1, 1):
        for sz in (-1, 1):
            p.tube([(sx * 0.80, DY - 0.036, sz * 0.31), (sx * 0.88, 0.006, sz * 0.37)], 0.021, seg=16, smooth=False, taper=lambda u: 1 - 0.28 * u)
        p.tube([(sx * 0.824, 0.17, -0.33), (sx * 0.824, 0.17, 0.33)], 0.0105, seg=10, smooth=False)
    p.tube([(-0.824, 0.17, 0), (0.824, 0.17, 0)], 0.0105, seg=10, smooth=False)
with still("steel") as p:
    for sx in (-1, 1):
        for sz in (-1, 1):
            p.cyl(0.030, 0.008, (sx * 0.80, DY - 0.040, sz * 0.31), bevel=0.001, seg=20, bseg=1)

# ---------------------------------------------------------------------------
# the monitor
# ---------------------------------------------------------------------------
with still("shell") as p:
    # the frame, a shell behind it, and a second, smaller step (no dots where one covers the other)
    p.plate(rrect(W, H, 0.036, 6), 0.052, at=(0, MY, MZ - 0.004), bevel=0.010, holes=[rrect(SW + 0.004, SH + 0.004, 0.012, 3)[::-1]])
    p.drop(lambda c, n: n.z < -0.9)
    p.plate(rrect(W - 0.02, H - 0.02, 0.03, 5), 0.016, at=(0, MY, MZ - 0.034), bevel=0.003, bseg=1, holes=[rrect(1.20, 0.70, 0.07, 6, at=(0, -0.02))[::-1]])
    p.drop(lambda c, n: n.z > 0.9)
    p.plate(rrect(1.24, 0.74, 0.09, 6), 0.075, at=(0, MY - 0.02, MZ - 0.076), bevel=0.022, bseg=3)
    p.drop(lambda c, n: n.z > 0.9)
with k.part("bezel", "rubber") as p:
    # the black edge round the picture, and what is behind it when it is off
    p.plate(rrect(SW + 0.004, SH + 0.004, 0.012, 3), 0.010, at=(0, MY, MZ + 0.006), bevel=0)
with still("rubber") as p:
    # vents at the back, above and below
    for i in range(21):
        x = -0.42 + i * 0.042
        p.box((0.016, 0.075, 0.014), (x, MY + 0.262, MZ - 0.1135), r=0.002, seg=1, rot=(0, 0, 14))
    # what is plugged in
    p.box((0.46, 0.052, 0.012), (0.23, MY - 0.300, MZ - 0.112), r=0.004, seg=1)
    # feet of the foot
    for x in (-0.2, 0.2):
        p.box((0.05, 0.006, 0.2), (x, DY + 0.003, MZ + 0.02), r=0)
with still("graphite") as p:
    # a camera nobody turned on, with its cover shut
    p.box((0.13, 0.026, 0.034), (0, MY + H / 2 + 0.010, MZ - 0.006), r=0.008, seg=2)
    # a plate for the arm, the arm, and its foot
    p.plate(rrect(0.24, 0.24, 0.03, 4), 0.022, at=(0, MY - 0.03, MZ - 0.122), bevel=0.004, bseg=1)
    p.cyl(0.036, 0.15, (0, MY - 0.03, MZ - 0.158), axis="x", bevel=0.006, seg=26)
    p.plate(rrect(0.50, 0.30, 0.045, 5), 0.016, at=(0, DY + 0.014, MZ + 0.02), axis="y", bevel=0.005)
with still("steel") as p:
    n = MZ - 0.158
    p.plate(rrect(0.115, 0.60, 0.02, 3), 0.026, at=(0, DY + 0.31, n), bevel=0.005, holes=[rrect(0.05, 0.10, 0.024, 5, at=(0, -0.10))[::-1]])
    for sx in (-1, 1):
        for sy in (-1, 1):
            p.screw(0.012, (sx * 0.088, MY - 0.03 + sy * 0.088, MZ - 0.134), axis=(0, 0, -1))
    # plugs
    for i, (x, w) in enumerate(((0.06, 0.05), (0.15, 0.066), (0.245, 0.042), (0.33, 0.03), (0.395, 0.03))):
        p.box((w, 0.026, 0.022), (x, MY - 0.300, MZ - 0.122), r=0.003, seg=1, tone=0.8)
with still("green") as p:
    p.cyl(0.0062, 0.006, (W / 2 - 0.05, MY - H / 2 + 0.0165, MZ + 0.0225), axis="z", bevel=0, seg=14)
with still("rubber") as p:
    # cables: through the arm's hole, along the desk to the small computer, and one that goes its own way
    y = MY - 0.300
    z = MZ - 0.135
    p.tube([(0.06, y, z), (0.06, y - 0.05, z - 0.06), (0.03, DY + 0.24, z - 0.07), (0.0, DY + 0.20, z - 0.01), (-0.06, DY + 0.12, z + 0.09), (-0.22, DY + 0.012, z + 0.10), (-0.52, DY + 0.010, -0.29), (-0.80, DY + 0.012, -0.24), (-0.86, DY + 0.045, -0.145)], 0.0085, seg=8, samples=64)
    p.tube([(0.15, y, z), (0.15, y - 0.06, z - 0.05), (0.06, DY + 0.25, z - 0.06), (0.0, DY + 0.215, z - 0.012), (0.09, DY + 0.10, z + 0.06), (0.14, DY + 0.012, z + 0.05), (0.34, DY + 0.010, -0.34), (0.42, DY + 0.008, -0.44), (0.43, DY - 0.05, -0.475), (0.43, 0.10, -0.47), (0.45, 0.012, -0.50), (0.60, 0.010, -0.66)], 0.0085, seg=8, samples=80)

with k.part("screen", "own", pivot=(0, MY, MZ + 0.0125)) as p:
    p.sheet(SW, SH, nx=10, ny=6)

# ---------------------------------------------------------------------------
# the small computer
# ---------------------------------------------------------------------------
CX, CZ, CW, CH, CD = -0.885, 0.045, 0.20, 0.36, 0.34
FY = DY + 0.012 + CH / 2 + 0.05
with still("dark") as p:
    p.box((CW, CH, CD), (CX, DY + 0.012 + CH / 2, CZ), r=0.018, seg=3)
with still("rubber") as p:
    for sx in (-1, 1):
        for sz in (-1, 1):
            p.cyl(0.014, 0.014, (CX + sx * 0.07, DY + 0.007, CZ + sz * 0.13), bevel=0, seg=12)
    # its front, open where the fan is
    p.plate(rrect(CW - 0.024, CH - 0.024, 0.012, 3), 0.008, at=(CX, DY + 0.012 + CH / 2, CZ + CD / 2 + 0.003), bevel=0.002, bseg=1, holes=[[(0.074 * math.cos(-a * math.pi / 18), FY - (DY + 0.012 + CH / 2) + 0.074 * math.sin(-a * math.pi / 18)) for a in range(36)]])
    # the way in for air at its side, and ports behind
    for i in range(9):
        p.box((0.004, 0.012, 0.20), (CX + CW / 2 + 0.001, DY + 0.07 + i * 0.026, CZ - 0.02), r=0)
    p.box((0.13, 0.09, 0.006), (CX, DY + 0.10, CZ - CD / 2 - 0.002), r=0.003, seg=1)
    for i in range(5):
        p.box((0.13, 0.010, 0.004), (CX, DY + 0.20 + i * 0.022, CZ - CD / 2 - 0.001), r=0)
with still("graphite") as p:
    p.cyl(0.072, 0.004, (CX, FY, CZ + CD / 2 + 0.0015), axis="z", bevel=0, seg=40)
with still("steel") as p:
    p.ring(0.0755, 0.0036, at=(CX, FY, CZ + CD / 2 + 0.008), axis="z", seg=44, rseg=6)
    for i in range(3):
        p.box((0.026, 0.012, 0.012), (CX - 0.04 + i * 0.04, DY + 0.105, CZ - CD / 2 - 0.007), r=0.002, seg=1)
with k.part("fan", "white", pivot=(CX, FY, CZ + CD / 2 + 0.010)) as p:
    p.cyl(0.018, 0.012, (0, 0, 0), axis="z", bevel=0.003, seg=20, bseg=1)
    for i in range(7):
        a = i * 2 * math.pi / 7
        pts = []
        for u, r in ((-0.20, 0.016), (0.34, 0.066), (0.86, 0.060), (0.42, 0.016)):
            pts.append((r * math.cos(a + u), r * math.sin(a + u)))
        p.plate(fillet(pts, 0.006, 2), 0.004, at=(0, 0, -0.002), bevel=0.001, bseg=1)
with k.part("strip", "green") as p:
    p.box((CW - 0.07, 0.010, 0.006), (CX, DY + 0.052, CZ + CD / 2 + 0.008), r=0.002, seg=1)
with k.part("power", "white", pivot=(CX, DY + 0.012 + CH, CZ + 0.10)) as p:
    p.cyl(0.021, 0.014, (0, 0.004, 0), bevel=0.003, seg=24)
    p.ring(0.010, 0.002, at=(0, 0.0112, 0), seg=20, rseg=5, tone="green")

# ---------------------------------------------------------------------------
# keyboard, mouse, tray
# ---------------------------------------------------------------------------
KX, KZ = -0.262, 0.235
k.pivot("keys", (KX, DY + 0.030, KZ), rot=(6.5, 0, 0))
with k.part("board", "graphite", parent="keys") as p:
    p.plate(rrect(0.915, 0.332, 0.026, 4), 0.030, at=(0, -0.012, 0), axis="y", bevel=0.007)
    p.box((0.86, 0.006, 0.006), (0, -0.012, 0.166), r=0, tone="green")
with k.part("board_plate", "rubber", parent="keys") as p:
    p.plate(rrect(0.884, 0.302, 0.012, 3), 0.004, at=(0, 0.0035, 0), axis="y", bevel=0)
with still("rubber") as p:
    p.box((0.78, 0.022, 0.03), (KX, DY + 0.011, KZ - 0.115), r=0.004, seg=1)
    p.box((0.78, 0.007, 0.02), (KX, DY + 0.004, KZ + 0.12), r=0)
    p.tube([(KX + 0.10, DY + 0.032, KZ - 0.165), (KX + 0.11, DY + 0.028, KZ - 0.20), (KX + 0.05, DY + 0.009, KZ - 0.25), (KX - 0.05, DY + 0.009, KZ - 0.32), (KX - 0.02, DY + 0.009, -0.18), (0.02, DY + 0.03, -0.30)], 0.0062, seg=7, samples=36)

TX, TZ = 0.625, 0.225
with still("dark") as p:
    p.plate(rrect(0.33, 0.32, 0.024, 4), 0.007, at=(TX, DY + 0.0035, TZ), axis="y", bevel=0.002, bseg=1)
k.pivot("mouse", (TX, DY + 0.007, TZ + 0.01))
with k.part("mouse_body", "white", parent="mouse") as p:
    # an egg cut off flat at the bottom
    p.ball(0.5, (0, 0.006, 0), seg=26, squash=(0.078, 0.076, 0.128))
    p.drop(lambda c, n: c.y < -0.002)
    p.box((0.0024, 0.03, 0.058), (0, 0.036, -0.036), r=0, tone="rubber")
with k.part("mouse_l", "white", pivot=(-0.016, 0.0445, -0.004), parent="mouse") as p:
    p.box((0.026, 0.004, 0.044), (0, -0.0012, -0.021), r=0.002, seg=1, rot=(-9, 0, 9), tone=0.94)
with k.part("mouse_wheel", "green", pivot=(0, 0.0405, -0.030), parent="mouse") as p:
    p.cyl(0.0105, 0.009, (0, 0, 0), axis="x", bevel=0.002, seg=16, bseg=1)

BX, BZ = 0.905, 0.10
with still("white") as p:
    p.box((0.196, 0.008, 0.20), (BX, DY + 0.004, BZ), r=0.002, seg=1)
    for s in (-1, 1):
        p.box((0.008, 0.062, 0.20), (BX + s * 0.094, DY + 0.031, BZ), r=0.002, seg=1)
    p.box((0.196, 0.062, 0.008), (BX, DY + 0.031, BZ - 0.096), r=0.002, seg=1)
    p.box((0.196, 0.040, 0.008), (BX, DY + 0.020, BZ + 0.096), r=0.002, seg=1)
k.pivot("tray", (BX, DY + 0.008, BZ - 0.002))
for i, (x, y, w, h, a) in enumerate(((0.43, 0.02, 0.25, 0.25, -9), (-0.45, -0.07, 0.19, 0.25, 7))):
    k.pivot(f"at_sticker_{i}", (x, MY + y, MZ - 0.1225), rot=(0, 180, a))
    with k.part(f"sheet_sticker_{i}", "own", parent=f"at_sticker_{i}") as p:
        p.sheet(w, h, nx=6, ny=6)
with k.part("sheet_tray", "own") as p:
    p.sheet(0.15, 0.028, at=(BX, DY + 0.021, BZ + 0.1012))

# ---------------------------------------------------------------------------
# what the pointer meets
# ---------------------------------------------------------------------------
with k.part("hit_screen", "stand") as p:
    p.box((W, H, 0.03), (0, MY, MZ - 0.004), r=0)
with k.part("hit_back", "stand") as p:
    p.box((1.24, 0.74, 0.06), (0, MY - 0.02, MZ - 0.09), r=0)
with k.part("hit_pc", "stand") as p:
    p.box((CW + 0.01, CH + 0.03, CD + 0.03), (CX, DY + 0.02 + CH / 2, CZ), r=0)
with k.part("hit_keys", "stand", parent="keys") as p:
    p.box((0.92, 0.05, 0.335), (0, 0.004, 0), r=0)
with k.part("hit_mouse", "stand") as p:
    p.box((0.33, 0.06, 0.32), (TX, DY + 0.03, TZ), r=0)
with k.part("hit_tray", "stand") as p:
    p.box((0.20, 0.09, 0.21), (BX, DY + 0.045, BZ), r=0)

for part in STILL.values():
    k.finish(part)
k.export(dist=0.14)
