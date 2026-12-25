"""
Karbon Digital: one large printed page that sweeps up from the platform, an
oversized magnifying glass in front of it, a few source documents in a pile,
and the slip an answer comes out on.

  blender --background --factory-startup --python assets-src/blender/stage/build_karbon.py

The page is one sheet: it lies on the platform for a hand's breadth, turns up
in an arc and leans back. The runtime (scenes/karbon.ts) uses the same numbers
to know where on the page the lens is.
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit  # noqa: E402

# the page: its size, how far it leans, how much of it lies flat, and the arc between
W, H = 0.98, 1.268
LEAN = math.radians(12)
FLAT, R = 0.03, 0.1
AT = (-0.16, 0, -0.12)
TURN = math.pi / 2 - LEAN
S0 = FLAT + R * TURN
THICK = 0.007

k = Kit("karbon")


def ease(x):
    x = max(0.0, min(1.0, x))
    return x * x * (3 - 2 * x)


def page(u, v, x, y):
    s = v * H
    za = R * math.cos(LEAN)
    if s < FLAT:
        yy, zz, a = 0.0, za + FLAT - s, 0.0
    elif s < S0:
        a = (s - FLAT) / R
        yy, zz = R * (1 - math.cos(a)), za - R * math.sin(a)
    else:
        a = TURN
        d = s - S0
        yy = R * (1 - math.cos(a)) + d * math.cos(LEAN)
        zz = za - R * math.sin(a) - d * math.sin(LEAN)
    # paper is never quite flat: the right side falls back, one corner comes forward
    off = -0.1 * ease((u - 0.5) / 0.5) ** 1.5 - 0.02 * ease((0.3 - u) / 0.3)
    # (how far into the corner, along its diagonal)
    c = max(0.0, (1 - u) * 0.78 + v - 1.5) / 0.28
    off += 0.14 * c ** 1.8
    # and the edge on the platform curls up a little at the corners
    lift = 0.03 * ease((0.05 - s) / 0.05) * abs(2 * u - 1) ** 3
    ny, nz = math.cos(a), math.sin(a)
    k0 = ease(s / 0.25)
    # a corner that rolls forward also comes down and in
    x += 0.07 * c ** 2.2
    return (x, yy + THICK / 2 + 0.001 + off * ny * k0 + lift - 0.07 * c ** 2.2, zz + off * nz * k0)


with k.part("page", "own", pivot=AT, smooth=60) as p:
    p.sheet(W, H, nx=28, ny=52, bend=page, thick=THICK)

# the glass: its middle is the origin, the handle goes to the right, it looks at +z
RIM = 0.285
with k.part("rim", "metal", smooth=50) as p:
    p.lathe([(RIM - 0.012, 0.016), (RIM - 0.004, 0.026), (RIM + 0.012, 0.03), (RIM + 0.026, 0.022), (RIM + 0.031, 0.0),
             (RIM + 0.026, -0.022), (RIM + 0.012, -0.03), (RIM - 0.004, -0.026), (RIM - 0.012, -0.016), (RIM - 0.012, 0.016)], axis="z", seg=84)
    # the neck that holds it
    p.lathe([(0.0, RIM + 0.02), (0.03, RIM + 0.022), (0.026, RIM + 0.05), (0.02, RIM + 0.075), (0.02, RIM + 0.12), (0.027, RIM + 0.126),
             (0.031, RIM + 0.138), (0.027, RIM + 0.15), (0.031, RIM + 0.152), (0.036, RIM + 0.164), (0.036, RIM + 0.2), (0.0, RIM + 0.2)], axis="x", seg=40)
with k.part("lens", "own", smooth=80) as p:
    # a little fuller in the middle, on both sides
    n = 14
    front = [((RIM - 0.008) * i / n, 0.02 * (1 - (i / n) ** 2) + 0.006) for i in range(n + 1)]
    p.lathe(front, axis="z", seg=72)
with k.part("back", "own", smooth=80) as p:
    p.lathe([((RIM - 0.008) * i / n, -0.02 * (1 - (i / n) ** 2) - 0.006) for i in range(n, -1, -1)], axis="z", seg=72)
with k.part("grip", "coal", smooth=50) as p:
    x0 = RIM + 0.196
    prof = [(0.0, 0.0), (0.033, 0.0), (0.037, 0.01), (0.037, 0.03), (0.033, 0.06), (0.034, 0.12), (0.042, 0.22), (0.048, 0.32), (0.047, 0.4), (0.04, 0.455), (0.026, 0.482), (0.0, 0.49)]
    p.lathe([(r, x0 + h) for r, h in prof], axis="x", seg=44, step=0.02)
with k.part("cap", "metal", smooth=50) as p:
    # a band round the end of the handle
    x1 = x0 + 0.405
    p.lathe([(0.046, x1), (0.0495, x1 + 0.004), (0.049, x1 + 0.02), (0.045, x1 + 0.024)], axis="x", seg=44)

# where the answers come from: a pile of other pages
SW, SH = 0.44, 0.57
STACK = (-0.92, 0, -0.06)
with k.part("stack", "body", pivot=STACK, smooth=30) as p:
    y = 0.006
    for i in range(8):
        t = 0.0085
        p.box((SW, t, SH), at=(0.008 * math.sin(i * 2.4), y, 0.01 * math.cos(i * 1.7)), r=0.0025, seg=1, rot=(0, 14 + 3.6 * math.sin(i * 1.9 + 0.4) + (7 if i == 5 else 0), 0))
        y += t + 0.0036
    top = y
with k.part("lines", "coal", pivot=(STACK[0], top - 0.0055, STACK[2]), smooth=30) as p:
    # what is on the topmost one, as strokes
    a = 14 + 3.6 * math.sin(7 * 1.9 + 0.4)
    m = math.radians(a)

    def stroke(x, z, w, h=0.011):
        p.box((w, 0.0016, h), at=(x * math.cos(m) + z * math.sin(m), 0.0008, -x * math.sin(m) + z * math.cos(m)), r=0.0006, seg=1, rot=(0, a, 0))

    stroke(-0.075, -0.215, 0.21, 0.036)
    for i in range(5):
        stroke(-0.0 - (0.06 if i == 4 else 0), -0.14 + i * 0.03, 0.36 - (0.12 if i == 4 else 0))
    for i in range(4):
        stroke(-0.105, 0.045 + i * 0.05, 0.15)
        stroke(0.115, 0.045 + i * 0.05, 0.13)

# the answer: hidden behind the page, it comes out at its right edge (its first 0.14 m stay blank and behind it)
SLIP = (0.64, 0.205)
with k.part("slip", "own", smooth=60) as p:
    p.sheet(*SLIP, nx=18, ny=4, thick=0.005, bend=lambda u, v, x, y: (x + SLIP[0] / 2, y, 0.06 * max(0.0, u - 0.4) ** 2))

k.export(rays=28, dist=0.2, floor=True, skip=("slip", "rim", "lens", "back", "grip", "cap"), apart=(("rim", "grip", "cap"),))
