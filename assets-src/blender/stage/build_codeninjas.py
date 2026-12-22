"""
Code Ninjas: a program you can walk on, with one instruction missing.

  blender --background --factory-startup --python assets-src/blender/stage/build_codeninjas.py

Five programming blocks stand in a row on a rail and make an obstacle course; the
third one is a hole with a net under it. Behind it a classroom's whiteboard on
wheels shows the same program, and a rack next to it holds the instructions that
could fill the hole. From the finish a slide runs round the back to the start.

  still_*                     all that never moves, by look
  path_0, 1, 3, 4             the course: run, walk(), climb(), finish(); they dip when stepped on
  word_*                      what is written on them; play is the run button's triangle
  jump, dance, sleep          the instructions in the rack (moulds far to the side; pivot: middle of the foot)
  jump_lid, jump_coil         the jump block's top flies up on a spring (the coil is 1 unit of lift tall at scale 1)
  board, faces                the whiteboard's front and back (uv)
  magnet                      marks the line that is running (moves along y)
  fig > fig_tilt > fig_body   the figure: feet, the middle it somersaults about, its body (pivot at its foot);
    fig_band, fig_eyes, fig_pupils, fig_arm_l/r, fig_tail_a/b   and what the body carries
    fig_leg_l/r               legs hang from the tilt

The net, the flag, thoughts and sounds of sleep are made by the scene
(src/lib/stage/scenes/codeninjas.ts), which knows the slide by the same points.
"""
import math
import os
import sys
from contextlib import contextmanager

import bmesh

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402
from kit import Kit, fillet, rrect  # noqa: E402

BW, BH, BD = 0.42, 0.25, 0.28
X = [-0.86, -0.43, 0.0, 0.43, 0.86]
CZ = 0.36
RAIL = 0.22  # its top, which the blocks stand on
TOP = [0.47, 0.47, 0.47, 0.73, 0.88]
SLIDE = [(0.86, 0.875, 0.20), (0.965, 0.835, -0.12), (0.80, 0.775, -0.50), (0.40, 0.72, -0.68), (-0.30, 0.645, -0.70), (-0.80, 0.575, -0.52), (-0.985, 0.515, -0.12), (-0.86, 0.472, 0.20)]

k = Kit("codeninjas")
STILL = {look: k.part(f"still_{look}", look) for look in ("mid", "dark", "steel", "graphite", "rubber", "white", "green")}


@contextmanager
def still(look):
    yield STILL[look]


def block(w, h, r=0.022, socket=True, tab=True, round_left=None):
    """A programming block seen from the front, standing on y = 0: a socket on its left, a tab on its right."""
    m, a, b, d = h * 0.5, 0.05, 0.031, 0.024
    rl = round_left or r
    pts = [(-w / 2, 0), (w / 2, 0)]
    rad = [rl if round_left else r, r]
    if tab:
        pts += [(w / 2, m - a), (w / 2 + d, m - b), (w / 2 + d, m + b), (w / 2, m + a)]
        rad += [0.004, 0.006, 0.006, 0.004]
    pts += [(w / 2, h), (-w / 2, h)]
    rad += [r, rl]
    if socket:
        pts += [(-w / 2, m + a), (-w / 2 + d, m + b), (-w / 2 + d, m - b), (-w / 2, m - a)]
        rad += [0.004, 0.006, 0.006, 0.004]
    return fillet(pts, rad, 4)


# ---------------------------------------------------------------------------
# the course
# ---------------------------------------------------------------------------
with still("graphite") as p:
    for z in (CZ - 0.115, CZ + 0.115):
        p.box((2.16, 0.03, 0.026), (0, RAIL - 0.0155, z), r=0.004, seg=1)
        for x in (-1.0, -0.43, 0.43, 1.0):
            p.box((0.026, RAIL - 0.04, 0.026), (x, (RAIL - 0.03) / 2 + 0.004, z), r=0.003, seg=1)
            p.cyl(0.021, 0.01, (x, 0.005, z), bevel=0, seg=14)
    for x in (-1.0, -0.225, 0.225, 1.0):
        p.box((0.022, 0.024, 0.22), (x, RAIL - 0.0155, CZ), r=0.003, seg=1)
with still("mid") as p:
    # what lifts the last two
    p.plate(block(BW, BH, socket=False, tab=False), BD, at=(X[3], RAIL, CZ), bevel=0.008)
    p.plate(block(BW, BH, socket=False, tab=False), BD, at=(X[4], RAIL, CZ), bevel=0.008)
    p.plate(fillet([(-BW / 2, 0), (BW / 2, 0), (BW / 2, 0.146), (-BW / 2, 0.146)], 0.022, 4), BD, at=(X[4], RAIL + BH + 0.005, CZ), bevel=0.008)

NAMES = {1: ("walk()", 0.104), 3: ("climb()", 0.093), 4: ("finish()", 0.084)}
for i in (0, 1, 3, 4):
    with k.part(f"path_{i}", "shell", pivot=(X[i], TOP[i] - BH, CZ)) as p:
        p.plate(block(BW, BH, socket=i != 0, tab=i != 4, round_left=0.09 if i == 0 else None), BD, bevel=0.009)
    if i:
        with k.part(f"word_{i}", "rubber", parent=f"path_{i}") as p:
            p.text(NAMES[i][0], NAMES[i][1], 0.012, at=(0.008, BH / 2 + 0.004, BD / 2 + 0.005), bevel=0.0015, res=4)
with k.part("word_0", "rubber", parent="path_0") as p:
    p.text("run", 0.112, 0.012, at=(0.062, BH / 2 + 0.006, BD / 2 + 0.005), bevel=0.0015, res=4)
with k.part("play", "green", pivot=(-0.105, BH / 2, BD / 2 + 0.004), parent="path_0") as p:
    p.plate(fillet([(-0.036, -0.05), (0.052, 0.0), (-0.036, 0.05)], 0.012, 4), 0.02, bevel=0.004)

# the pole at the finish; the flag is the scene's
with still("steel") as p:
    p.cyl(0.0085, 1.20, (1.105, 0.19 + 0.60, CZ - 0.04), bevel=0.001, seg=12)
    p.ball(0.019, (1.105, 1.405, CZ - 0.04), seg=16)
with still("graphite") as p:
    p.box((0.05, 0.05, 0.05), (1.09, RAIL - 0.02, CZ - 0.04), r=0.006, seg=1)

# ---------------------------------------------------------------------------
# the instructions that could fill the hole
# ---------------------------------------------------------------------------
LID = 0.046
with k.part("jump", "green", pivot=(2.6, 0.5, 0)) as p:
    p.plate(block(BW, BH - LID - 0.003), BD, bevel=0.008)
with k.part("jump_word", "white", parent="jump") as p:
    p.text("jump()", 0.104, 0.012, at=(0.008, (BH - LID) / 2 + 0.002, BD / 2 + 0.005), bevel=0.0015, res=4)
with k.part("jump_lid", "green", pivot=(0, BH - LID, 0), parent="jump") as p:
    p.plate(rrect(BW, BD, 0.02, 3), LID, at=(0, LID / 2, 0), axis="y", bevel=0.008)
with k.part("jump_coil", "steel", pivot=(0, BH - LID, 0), parent="jump") as p:
    n, turns = 84, 5
    p.tube([(0.06 * math.cos(2 * math.pi * turns * i / n), i / n, 0.06 * math.sin(2 * math.pi * turns * i / n)) for i in range(n + 1)], 0.0085, seg=6, smooth=False)
for i, name in enumerate(("dance", "sleep")):
    with k.part(name, "graphite", pivot=(2.6 + 0.9 * (i + 1), 0.5, 0)) as p:
        p.plate(block(BW, BH), BD, bevel=0.009)
    with k.part(f"{name}_word", "white", parent=name) as p:
        p.text(f"{name}()", 0.091, 0.012, at=(0.008, BH / 2 + 0.004, BD / 2 + 0.005), bevel=0.0015, res=4)

# ---------------------------------------------------------------------------
# the whiteboard on wheels, and the rack on its left
# ---------------------------------------------------------------------------
PZ = -0.30
POSTS = (-0.80, -0.31, 0.74)
SHELF = (0.665, 0.935, 1.205)
BX, BY = 0.215, 1.085  # the board's middle
with still("graphite") as p:
    for x in POSTS:
        p.cyl(0.0135, 1.44, (x, 0.05 + 0.72, PZ), bevel=0.001, seg=14)
        p.box((0.034, 0.024, 0.46), (x, 0.052, PZ), r=0.005, seg=1)
        for z in (-0.2, 0.2):
            p.cyl(0.026, 0.02, (x, 0.026, PZ + z), axis="x", bevel=0.004, seg=18, bseg=1)
    p.cyl(0.0125, 1.54, (-0.03, 1.488, PZ), axis="x", bevel=0.001, seg=14)
    p.cyl(0.010, 1.54, (-0.03, 0.30, PZ), axis="x", bevel=0.001, seg=12)
    for y in SHELF:
        p.box((0.47, 0.014, 0.27), (-0.555, y - 0.0075, PZ + 0.03), r=0.003, seg=1)
    # the board's edge
    p.plate(rrect(1.03, 0.79, 0.02, 4), 0.026, at=(BX, BY, PZ), bevel=0.004, holes=[rrect(0.985, 0.745, 0.008, 3)[::-1]], bseg=1)
with still("steel") as p:
    # the tray for pens
    p.box((0.62, 0.008, 0.07), (BX + 0.05, BY - 0.405, PZ + 0.046), r=0.002, seg=1)
    p.box((0.62, 0.02, 0.006), (BX + 0.05, BY - 0.398, PZ + 0.08), r=0.002, seg=1)
with still("white") as p:
    p.box((0.982, 0.742, 0.010), (BX, BY, PZ), r=0, seg=1)
    p.cyl(0.0115, 0.095, (BX + 0.21, BY - 0.389, PZ + 0.05), axis="x", bevel=0.002, seg=12)
with still("green") as p:
    p.cyl(0.0125, 0.038, (BX + 0.275, BY - 0.389, PZ + 0.05), axis="x", bevel=0.003, seg=12)
with still("rubber") as p:
    p.box((0.10, 0.026, 0.04), (BX - 0.12, BY - 0.387, PZ + 0.05), r=0.005, seg=1)
with k.part("board", "own") as p:
    p.sheet(0.985, 0.745, at=(BX, BY, PZ + 0.0062))
with k.part("faces", "own") as p:
    p.sheet(0.985, 0.745, at=(BX, BY, PZ - 0.0062), rot=(0, 180, 0))
with k.part("magnet", "green", pivot=(BX - 0.44, BY, PZ + 0.0062)) as p:
    p.lathe([(0.0, 0.017), (0.013, 0.016), (0.019, 0.011), (0.02, 0.0)], axis="z", seg=26)

# ---------------------------------------------------------------------------
# the slide back to the start
# ---------------------------------------------------------------------------
pts = lib.catmull(SLIDE, 88)
prof = [(-0.09, 0.0), (0.09, 0.0), (0.094, 0.036), (0.083, 0.036), (0.078, 0.011), (-0.078, 0.011), (-0.083, 0.036), (-0.094, 0.036)]
with still("white") as p:
    bm, _ = lib.sweep(pts, prof, up_fn=lambda i, q: (0, 1, 0))
    p.add(bm, (0, -0.012, 0))
with still("graphite") as p:
    for i in (20, 40, 58, 74):
        q = pts[i]
        p.cyl(0.0125, q.y - 0.012, (q.x, (q.y - 0.012) / 2, q.z), bevel=0, seg=12)
        p.cyl(0.03, 0.01, (q.x, 0.005, q.z), bevel=0, seg=16)
        p.box((0.05, 0.012, 0.05), (q.x, q.y - 0.017, q.z), r=0.003, seg=1)

# ---------------------------------------------------------------------------
# the figure: a block that grew legs and tied a band round its eyes
# ---------------------------------------------------------------------------
k.pivot("fig", (X[0], TOP[0], CZ))
k.pivot("fig_tilt", (0, 0.145, 0), parent="fig")
with k.part("fig_body", "rubber", pivot=(0, -0.077, 0), parent="fig_tilt") as p:
    p.box((0.188, 0.172, 0.150), (0, 0.086, 0), r=0.03, seg=4)
with k.part("fig_band", "green", parent="fig_body") as p:
    p.box((0.1945, 0.066, 0.1565), (0, 0.108, 0), r=0.026, seg=4)
    p.box((0.032, 0.036, 0.018), (0.0, 0.108, -0.083), r=0.007, seg=2)
with k.part("fig_eyes", "white", pivot=(0, 0.108, 0.0785), parent="fig_body") as p:
    for s in (-1, 1):
        p.box((0.037, 0.042, 0.007), (s * 0.038, 0, 0), r=0.003, seg=2)
with k.part("fig_pupils", "rubber", pivot=(0, 0.108, 0.0835), parent="fig_body") as p:
    for s in (-1, 1):
        p.box((0.016, 0.022, 0.004), (s * 0.038, 0, 0), r=0.0015, seg=1)
for s, n in ((-1, "l"), (1, "r")):
    with k.part(f"fig_arm_{n}", "graphite", pivot=(s * 0.106, 0.068, 0.005), parent="fig_body") as p:
        p.box((0.028, 0.076, 0.036), (0, -0.026, 0), r=0.011, seg=2)
    with k.part(f"fig_leg_{n}", "graphite", pivot=(s * 0.046, -0.066, 0), parent="fig_tilt") as p:
        p.box((0.05, 0.072, 0.052), (0, -0.036, 0), r=0.01, seg=2)
        p.box((0.056, 0.024, 0.078), (0, -0.067, 0.010), r=0.008, seg=2)
for s, n in ((-1, "a"), (1, "b")):
    with k.part(f"fig_tail_{n}", "green", pivot=(s * 0.004, 0.108, -0.092), parent="fig_body") as p:
        L = 0.115 if s < 0 else 0.092
        p.strip([(s * 0.03 * t, -L * t, -0.03 * t * t) for t in (0, 0.25, 0.5, 0.75, 1)], 0.023, 0.0035, side=(1, 0, 0))

# ---------------------------------------------------------------------------
# what the pointer meets
# ---------------------------------------------------------------------------
for i in range(5):
    with k.part(f"hit_{i}", "stand") as p:
        h = TOP[i] - RAIL
        p.box((BW, h, BD), (X[i], RAIL + h / 2, CZ), r=0)
for name in ("jump", "dance", "sleep"):
    with k.part(f"hit_{name}", "stand", parent=name) as p:
        p.box((BW + 0.02, BH, BD), (0, BH / 2, 0), r=0)
with k.part("hit_board", "stand") as p:
    p.box((1.03, 0.79, 0.03), (BX, BY, PZ), r=0)
with k.part("hit_fig", "stand", parent="fig_tilt") as p:
    p.box((0.27, 0.33, 0.24), (0, 0, 0), r=0)

for part in STILL.values():
    k.finish(part)
k.export(dist=0.13)
