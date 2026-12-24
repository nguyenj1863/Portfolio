"""
Contact: a thermal printer beside the glass from the homepage.

  blender --background --factory-startup --python assets-src/blender/stage/build_contact.py

The glass itself, its ice and its straw are the homepage's (build_glass.py).
The paper is made by the scene (src/lib/stage/scenes/contact.sheet.ts); it
comes out of the slot between the lid and the tear bar.

  printer                     the pivot everything of it hangs from, turned toward the glass
    pr_body, pr_cheeks        the housing with a trough for the roll; its two sides, the right one with a window
    pr_skirt                  the dark foot it stands on
    pr_lid, pr_smoke          the cover over the roll (pivot: its hinge) and the smoked pane in it
    pr_roll, pr_core          the paper, which shrinks as it is used, and the tube it is wound on
    pr_pane, pr_metal         the round window; its ring, the tear bar, screws
    pr_panel                  what is printed round the button and the lights (uv)
    pr_button, pr_led_0, _1   FEED, power, paper
    hit_printer               catches the pointer
  coaster, ring               cork, and the wet ring on it
  cable                       from the back of the printer to a socket in the platform
  drops, drip_0..3, film      in the glass's frame: beads on the outside, drops that run down, what the tea left inside (uv)
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402
from kit import Kit, fillet, rrect  # noqa: E402
from mathutils import Vector  # noqa: E402

W, CHEEK = 0.7, 0.03
# the roll's axis (z, y) and the trough round it
CZ, CY, TROUGH, ROLL = -0.095, 0.262, 0.168, 0.15
SLOT = (0.122, 0.436)
YAW, AT = -20, (0.4, 0, -0.03)
# it stands larger than it is modelled
PS = 1.22

k = Kit("contact")


def side(points):
    """(z, y) of a silhouette seen from the right, for a plate across the printer"""
    return [(-z, y) for z, y in points]


def arc(r, a0, a1, n=18):
    """round the roll, from one angle to another (degrees; 0: front, 90: up)"""
    out = []
    for i in range(n + 1):
        a = math.radians(a0 + (a1 - a0) * i / n)
        out.append((CZ + r * math.cos(a), CY + r * math.sin(a)))
    return out


k.pivot("printer", at=AT, rot=(0, YAW, 0), slot=[0, SLOT[1], SLOT[0]], roll=[CZ, CY], r=ROLL, w=W, s=PS)

FRONT = [(0.16, 0.438), (0.288, 0.4), (0.336, 0.31), (0.346, 0.26), (0.346, 0.05), (0.336, 0.03)]
BACK = [(-0.335, 0.03), (-0.345, 0.05), (-0.345, 0.3), (-0.33, 0.322)]

with k.part("pr_body", "mid", parent="printer", smooth=30) as p:
    trough = [(-0.255, 0.322), *arc(TROUGH, 180 - 21, 360 + 34)]
    pts = [*FRONT[-1:], *BACK, *trough, (0.1, 0.36), (0.142, 0.385), (0.142, 0.434), *FRONT[:-1]]
    p.plate(side(pts), W - 2 * CHEEK, axis="x", bevel=0.003, bseg=1)

with k.part("pr_cheeks", "mid", parent="printer", smooth=30) as p:
    whole = [*FRONT[-1:], *BACK, (0.1, 0.36), (0.142, 0.385), (0.142, 0.434), *FRONT[:-1]]
    hole = [(-CZ + 0.128 * math.cos(-a), CY + 0.128 * math.sin(-a)) for a in (2 * math.pi * i / 56 for i in range(56))]
    x = W / 2 - CHEEK / 2
    p.plate(side(whole), CHEEK, (x, 0, 0), "x", bevel=0.006, holes=[hole], bseg=2)
    p.plate(side(whole), CHEEK, (-x, 0, 0), "x", bevel=0.006, bseg=2)

with k.part("pr_skirt", "rubber", parent="printer") as p:
    p.box((W - 0.03, 0.036, 0.655), (0, 0.022, 0), r=0.012, seg=2)
    # cooling slots in the left side
    for i in range(6):
        p.box((0.004, 0.012, 0.16), (-W / 2 - 0.0006, 0.1 + i * 0.027, -0.08), r=0.002, seg=1)
    # the seam where the two halves of the housing meet
    p.box((W + 0.0024, 0.006, 0.694), (0, 0.086, 0), r=0.002, seg=1)

HINGE = (-0.335, 0.336)
with k.part("pr_lid", "shell", pivot=(0, HINGE[1], HINGE[0]), parent="printer", smooth=30) as p:
    outer = [(-0.345, 0.328), (-0.349, 0.352), (-0.302, 0.412), (-0.2, 0.457), (-0.06, 0.473), (0.085, 0.452), (0.104, 0.434)]
    inner = [(0.103, 0.37), (0.05, 0.372), *arc(TROUGH + 0.002, 40, 180 - 24)]
    pts = [(z - HINGE[0], y - HINGE[1]) for z, y in [*inner, *outer]]
    rad = [0.003, 0.003, *[0.0] * 19, 0.004, 0.012, 0.05, 0.09, 0.09, 0.02, 0.008]
    p.plate(fillet(side(pts), rad, 4), W, axis="x", bevel=0.006, bseg=2)

with k.part("pr_smoke", "rubber", pivot=(0, 0, 0), parent="pr_lid", smooth=60) as p:
    # a pane that follows the lid's back
    path = [Vector((0, y - HINGE[1], z - HINGE[0])) for z, y in [(0.045, 0.4595), (-0.02, 0.4695), (-0.09, 0.4715), (-0.16, 0.4655), (-0.225, 0.4505)]]
    p.strip([tuple(v) for v in path], 0.56, 0.003, side=(1, 0, 0), samples=22, r=0.0012)

with k.part("pr_roll", "white", pivot=(0, CY, CZ), parent="printer", smooth=40) as p:
    # wound paper: from the side one sees its turns
    prof = [(0.046, 0.27)] + [(0.046 + (ROLL - 0.046) * i / 22, 0.27 + (0.0016 if i % 2 else 0)) for i in range(1, 22)] + [(ROLL, 0.268)]
    prof += [(ROLL, -0.268)] + [(ROLL - (ROLL - 0.046) * i / 10, -0.27) for i in range(1, 11)]
    p.lathe(prof, axis="x", seg=64, tone=lambda v: 1.0 if math.hypot(v.y, v.z) > ROLL - 1e-4 else 0.84 + 0.14 * math.sin(math.hypot(v.y, v.z) * 1500))

with k.part("pr_core", "green", pivot=(0, CY, CZ), parent="printer", smooth=40) as p:
    p.lathe([(0.034, 0.276), (0.046, 0.276), (0.046, -0.276), (0.034, -0.276), (0.034, 0.276)], axis="x", seg=40)
    for i in range(3):
        a = 2 * math.pi * i / 3
        p.box((0.01, 0.03, 0.008), (0.272, 0.021 * math.sin(a), 0.021 * math.cos(a)), r=0.001, seg=1, rot=(math.degrees(-a) + 90, 0, 0))

with k.part("pr_pane", "glass", parent="printer") as p:
    p.cyl(0.126, 0.005, (W / 2 + 0.001, CY, CZ), "x", bevel=0.0015, seg=56)

with k.part("pr_metal", "steel", parent="printer", smooth=34) as p:
    p.ring(0.13, 0.0065, (W / 2 + 0.001, CY, CZ), "x", seg=64, rseg=10)
    # the tear bar: teeth along its upper edge
    n, w = 44, 0.53
    teeth = [(-w / 2, -0.03), (w / 2, -0.03)]
    for i in range(n):
        a = w / 2 - w * i / n
        teeth += [(a, 0.0), (a - w / n / 2, 0.0095)]
    teeth += [(-w / 2, 0.0)]
    p.plate(teeth, 0.005, (0, 0.44, 0.149), "z", bevel=0, bseg=1)
    p.box((w + 0.03, 0.007, 0.022), (0, 0.4345, 0.163), r=0.002, seg=1, rot=(16.5, 0, 0))
    for sx in (-1, 1):
        p.screw(0.009, (sx * (w / 2 + 0.002), 0.4365, 0.164), axis=(0, 0.956, 0.292), tone=0.7)
        for y, z in ((0.06, 0.3), (0.06, -0.3), (0.285, -0.31)):
            p.screw(0.011, (sx * (W / 2 + 0.0015), y, z), axis=(sx, 0, 0), tone=0.65)

# the control panel lies on the slope behind the front edge
SLOPE = math.degrees(math.atan2(0.438 - 0.4, 0.288 - 0.16))
PZ, PY = 0.224, 0.419
with k.part("pr_panel", "own", pivot=(0.165, PY + 0.0075, PZ + 0.002), parent="printer") as p:
    p.sheet(0.3, 0.1, rot=(-90 + SLOPE, 0, 0))

with k.part("pr_button", "green", pivot=(0.253, PY + 0.01, PZ + 0.002), parent="printer", smooth=40) as p:
    p.plate(rrect(0.086, 0.05, 0.014), 0.013, axis="z", bevel=0.004, rot=(-90 + SLOPE, 0, 0), bseg=3)

for i, x in enumerate((0.052, 0.124)):
    with k.part(f"pr_led_{i}", "white", pivot=(x, PY + 0.0085, PZ + 0.002), parent="printer", smooth=60) as p:
        p.ball(0.0095, seg=16, squash=(1, 0.6, 1))

# a plate on the front, and the ledge under it
with k.part("pr_plate", "own", pivot=(-0.2, 0.17, 0.3535), parent="printer") as p:
    p.sheet(0.17, 0.076)

with k.part("hit_printer", "stand", parent="printer") as p:
    p.box((W, 0.45, 0.69), (0, 0.225, 0), r=0, seg=1)

# ---------------------------------------------------------------------------
# what the glass stands on
# ---------------------------------------------------------------------------
GX, GZ, GS = -0.5, -0.36, 1.2
TOP = 0.024

with k.part("coaster", "shell", pivot=(GX, 0, GZ), smooth=50) as p:
    def cork(v):
        a = lib.vnoise((v.x * 42, v.y * 42, v.z * 42), 5)
        b = lib.vnoise((v.x * 90, v.y * 90, v.z * 90), 9)
        return max(0.55, min(1.0, 0.92 + 0.1 * a - (0.34 if b > 0.52 else 0.0)))

    prof = [(0.0, TOP)] + [(0.39 * i / 26, TOP) for i in range(1, 26)] + [(0.387, TOP - 0.001), (0.395, TOP - 0.006), (0.396, 0.008), (0.391, 0.001)]
    p.lathe(prof, seg=150, tone=cork)

with k.part("ring", "glass", pivot=(GX, TOP, GZ)) as p:
    p.ring(0.337, 0.012, (0.012, 0.0008, 0.006), seg=72, rseg=8, squash=0.32)

k.pivot("glass_at", at=(GX, TOP - 0.004, GZ), s=GS)

# ---------------------------------------------------------------------------
# the cable: out of the printer's back, round behind the glass, into the platform
# ---------------------------------------------------------------------------
yaw = math.radians(YAW)


def out(x, y, z):
    x, z = x * PS, z * PS
    return (AT[0] + x * math.cos(yaw) + z * math.sin(yaw), y * PS, AT[2] - x * math.sin(yaw) + z * math.cos(yaw))


END = (0.86, -0.78)
with k.part("cable", "rubber", smooth=60) as p:
    pts = [out(0.12, 0.075, -0.33), out(0.12, 0.07, -0.42), out(0.13, 0.03, -0.48), out(0.2, 0.011, -0.53), out(0.3, 0.011, -0.5), out(0.38, 0.011, -0.42), (END[0] - 0.02, 0.0135, END[1] + 0.2), (END[0], 0.02, END[1] + 0.1), (END[0], 0.034, END[1] + 0.045)]
    p.tube(pts, 0.0125, seg=10, samples=70)
    p.cyl(0.019, 0.05, out(0.12, 0.074, -0.365), axis=(math.sin(yaw), 0, math.cos(yaw)), bevel=0.004, seg=18)
    p.box((0.075, 0.05, 0.07), (END[0], 0.034, END[1] + 0.01), r=0.012, seg=2)

with k.part("socket", "steel") as p:
    p.cyl(0.072, 0.012, (END[0], 0.006, END[1]), bevel=0.004, seg=36)

# ---------------------------------------------------------------------------
# on and in the glass (its own frame: build_glass.py)
# ---------------------------------------------------------------------------
OUT_R0, OUT_R1, HIGH = 0.257, 0.3, 0.95


def outer_r(y, a):
    r = OUT_R0 + (y - 0.04) * (OUT_R1 - OUT_R0) / (HIGH - 0.04)
    if y < 0.5:
        w = min(1.0, (y - 0.03) / 0.05) * (1.0 - max(0.0, min(1.0, (y - 0.36) / 0.14)))
        r *= 1.0 + 0.02 * w * math.cos(20 * a)
    return r


k.pivot("wet")
random.seed(31)
beads = []
with k.part("drops", "glass", parent="wet", smooth=80) as p:
    tries = 0
    while len(beads) < 170 and tries < 6000:
        tries += 1
        # where it is cold: most of them low, a few up to where the drink used to stand
        y = 0.07 + 0.66 * random.random() ** 1.75
        a = random.uniform(-math.pi, math.pi)
        r = 0.0035 + 0.0085 * random.random() ** 2.4
        R = outer_r(y, a)
        q = Vector((R * math.sin(a), y, R * math.cos(a)))
        if any((q - b).length < r + s + 0.004 for b, s in beads):
            continue
        beads.append((q, r))
        n = Vector((math.sin(a), 0, math.cos(a)))
        # a bead sits on the wall, a little heavier below
        p.ball(r, tuple(q + n * r * 0.18), seg=10, squash=(1, 1.12, 1))

for i, (r, long) in enumerate(((0.0115, 1.5), (0.0095, 1.7), (0.0105, 1.45), (0.0085, 1.6))):
    with k.part(f"drip_{i}", "glass", parent="wet", smooth=80) as p:
        p.ball(r, seg=16, squash=(1, long, 0.62))

with k.part("film", "own", parent="wet") as p:
    y0, y1 = 0.2, 0.8

    def bend(u, v, x, y):
        at = (y0 + y1) / 2 + y
        r = 0.247 + (at - 0.115) * 0.0503 - 0.003
        a = x / 0.268
        return (r * math.sin(a), at, r * math.cos(a))

    p.sheet(2 * math.pi * 0.268, y1 - y0, nx=72, ny=6, bend=bend)

# the roll is seen on its own when it is changed: the dark of the trough stays off it
k.export(dist=0.16, skip=("hit_printer",), apart=[["film"], ["pr_roll", "pr_core"]])
