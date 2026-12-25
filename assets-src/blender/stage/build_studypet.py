"""
Study Pet: a laptop among the things one studies with.

  blender --background --factory-startup --python assets-src/blender/stage/build_studypet.py

Four cloth-bound books, one for each subject; the laptop on a wooden stand;
and a wooden box for index cards, with a divider in the colour of each book.
The notes on the screen, the question card and the pet belong to the runtime
(scenes/studypet.ts), which uses the same numbers.
"""

import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit, fillet, rrect  # noqa: E402
from mathutils import Vector  # noqa: E402

R = random.Random(4)

AT, TURN = (-0.13, 0.212, -0.2), 8  # the laptop: the middle of its underside
W, D, T = 1.36, 0.93, 0.034
HINGE = (T + 0.004, -D / 2 + 0.028)  # (y, z)
BACK = 14  # how far the lid leans back
LID = 0.9
SCREEN = (1.272, 0.7988)

k = Kit("studypet")

# ---------------------------------------------------------------------------
# a mat of felt, and the stand
# ---------------------------------------------------------------------------
with k.part("mat", "own", pivot=(-0.06, 0, -0.1), smooth=180) as p:
    p.plate(rrect(2.62, 1.2, 0.2, 10), 0.016, (0, 0.008, 0), axis="y", bevel=0.007, bseg=3)
with k.part("stitch", "own", pivot=(-0.06, 0, -0.1), smooth=180) as p:
    # a running stitch along its edge
    line = [Vector((x, 0.0, z)) for x, z in rrect(2.62 - 0.1, 1.2 - 0.1, 0.15, 16)]
    far = [0.0]
    for a, b in zip(line, line[1:] + line[:1]):
        far.append(far[-1] + (b - a).length)

    def along(s):
        s %= far[-1]
        i = next(i for i in range(len(line)) if far[i + 1] >= s)
        return line[i].lerp(line[(i + 1) % len(line)], (s - far[i]) / max(1e-6, far[i + 1] - far[i]))

    STITCHES = 104
    for i in range(STITCHES):
        s = far[-1] * i / STITCHES
        long = far[-1] / STITCHES * 0.6
        pts = [along(s) + Vector((0, 0.0165, 0)), along(s + long / 2) + Vector((0, 0.0235, 0)), along(s + long) + Vector((0, 0.0165, 0))]
        p.tube(pts, 0.0052, seg=5, samples=5)
k.pivot("stand", at=(AT[0], 0, AT[2]), rot=(0, TURN, 0))
with k.part("oak", "own", parent="stand", smooth=36) as p:
    top = AT[1] - 0.007
    p.plate(rrect(1.2, 0.78, 0.05, 6), 0.026, (0, top - 0.013, 0), axis="y", bevel=0.006)
    for x in (-0.5, 0.5):
        p.box((0.028, top - 0.026 - 0.012, 0.68), (x, (top - 0.026 + 0.012) / 2, 0), r=0.006, seg=2, rot=(0, 0, 4 * math.copysign(1, x)))
    p.box((0.98, 0.07, 0.022), (0, top - 0.06, -0.26), r=0.005, seg=2)

# ---------------------------------------------------------------------------
# the laptop: a thin case, a sunken keyboard, what is on its sides and its back
# ---------------------------------------------------------------------------
k.pivot("laptop", at=AT, rot=(0, TURN, 0))
with k.part("base", "own", parent="laptop", smooth=45) as p:
    p.plate(rrect(W, D, 0.07, 9), T, at=(0, T / 2, 0), axis="y", bevel=0.0095, bseg=4)
with k.part("dark", "own", parent="laptop", smooth=45) as p:
    # the well of the keyboard, the barrel of the hinge, the notch to open it by, and the holes for the sound
    p.plate(rrect(1.2, 0.408, 0.028, 5), 0.004, at=(0, T + 0.0002, -0.148), axis="y", bevel=0.001, bseg=1)
    p.cyl(0.0175, W - 0.24, (0, HINGE[0] + 0.001, HINGE[1]), axis="x", bevel=0.004, seg=24)
    p.box((0.19, 0.01, 0.012), (0, T - 0.002, D / 2 - 0.004), r=0.004, seg=2)
    for s in (-1, 1):
        for i in range(12):
            p.cyl(0.0032, 0.0016, (s * 0.637, T + 0.0006, -0.3 + i * 0.027), axis="y", bevel=0, seg=8)
    # its sides: two sockets and a round one on the left, two and a slot on the right
    side = W / 2 - 0.0006
    for z, w, h in ((-0.33, 0.038, 0.0105), (-0.27, 0.038, 0.0105)):
        p.box((0.004, h, w), (-side, T * 0.52, z), r=0.0015, seg=2)
    p.cyl(0.0062, 0.004, (-side, T * 0.52, -0.21), axis="x", bevel=0, seg=16)
    for z, w, h in ((-0.32, 0.066, 0.014), (-0.24, 0.038, 0.0105), (-0.14, 0.078, 0.005)):
        p.box((0.004, h, w), (side, T * 0.52, z), r=0.0015, seg=2)
    # the air comes out at the back
    for i in range(30):
        p.box((0.02, 0.012, 0.004), ((i - 14.5) * 0.0302, T * 0.42, -D / 2 + 0.0006), r=0.0012, seg=1)
    for x in (-0.56, 0.56):
        for z in (-0.38, 0.38):
            p.cyl(0.026, 0.009, (x, -0.0025, z), bevel=0.002, seg=20)
with k.part("keys", "own", parent="laptop", smooth=45) as p:
    rows = [[1] * 13, [1.3] + [1] * 11 + [1.3], [1.6] + [1] * 10 + [1.6 + 0.4], [2.1] + [1] * 9 + [2.5], [1.2, 1.2, 1.2, 5.4, 1.2, 1.2, 1.2 + 0.2]]
    pitch, gap = 0.0888, 0.0105
    for j, row in enumerate(rows):
        total = sum(row)
        x = -total / 2 * pitch
        kx = 13 / total
        for u in row:
            w = u * pitch * kx
            p.box((w - gap, 0.0095, 0.0655), (x * kx + w / 2, T + 0.0055, -0.148 + (j - 2) * 0.0762), r=0.0042, seg=2)
            x += u * pitch
with k.part("pad", "own", parent="laptop", smooth=45) as p:
    p.plate(rrect(0.46, 0.262, 0.022, 6), 0.003, at=(0, T + 0.0002, 0.236), axis="y", bevel=0.001, bseg=1)

k.pivot("lid", at=(0, HINGE[0], HINGE[1]), parent="laptop", rot=(-BACK, 0, 0))
with k.part("shell", "own", parent="lid", smooth=45) as p:
    p.plate(rrect(W, LID, 0.055, 9), 0.0225, at=(0, LID / 2 + 0.008, -0.0065), bevel=0.0085, bseg=4)
with k.part("bezel", "own", parent="lid", smooth=45) as p:
    p.plate(rrect(W - 0.022, LID - 0.022, 0.046, 9), 0.004, at=(0, LID / 2 + 0.008, 0.0046), bevel=0.001, bseg=1)
    p.cyl(0.005, 0.003, (0, LID - 0.012, 0.0066), axis="z", bevel=0, seg=14, tone="graphite")
with k.part("screen", "own", pivot=(0, LID / 2 + 0.006, 0.0078), parent="lid") as p:
    p.sheet(*SCREEN)
k.pivot("sticker", (0.0, LID / 2 + 0.03, -0.0185), parent="lid", rot=(0, 180, -5))

# ---------------------------------------------------------------------------
# the books: cloth over boards, round at the back, their titles in relief
# ---------------------------------------------------------------------------
TURNED = 15
books = [  # the word, thickness, height, depth, letters
    ("COMPUTER SCIENCE", 0.122, 0.665, 0.45, 0.0675),
    ("PROGRAMMING", 0.1, 0.6, 0.42, 0.074),
    ("STATISTICS", 0.112, 0.64, 0.44, 0.08),
    ("MATHEMATICS", 0.092, 0.57, 0.41, 0.072),
]
a = math.radians(TURNED)
x, z = -1.285, 0.055
for i, (word, w, h, d, size) in enumerate(books):
    x += w / 2 * math.cos(a)
    z -= w / 2 * math.sin(a)
    # (the last one leans on the others)
    lean = 5.5 if i == 3 else 0
    off = h * math.sin(math.radians(lean)) * 0.5
    k.pivot(f"book_{i}", at=(x + off * 1.45 - math.sin(a) * d / 2, 0.016, z - math.cos(a) * d / 2), rot=(0, TURNED, lean))
    x += (w / 2 + 0.004) * math.cos(a)
    z -= (w / 2 + 0.004) * math.sin(a)
    b, r = 0.0085, w * 0.36
    n = 7
    out = [(-w / 2, d / 2)] + [(-w / 2 + r - r * math.cos(t), -(d / 2 - r + r * math.sin(t))) for t in [math.pi / 2 * j / n for j in range(n + 1)]]
    out += [(-q[0], q[1]) for q in out[::-1]]
    inner = [(q[0] * (w - 2 * b) / w, q[1] + b if q[1] < 0 else q[1]) for q in out]
    with k.part(f"cover_{i}", "own", parent=f"book_{i}", smooth=50) as p:
        p.plate(out + inner[::-1], h, (0, h / 2, 0), axis="y", bevel=0.0028, bseg=2)
    with k.part(f"pages_{i}", "own", parent=f"book_{i}", smooth=50) as p:
        p.box((w - 2 * b - 0.001, h - 0.022, d - 0.03), (0, h / 2, -0.004), r=0.004, seg=1)
    with k.part(f"title_{i}", "own", parent=f"book_{i}", smooth=40) as p:
        p.text(word, size, 0.007, (0.001, h * 0.5, d / 2 + 0.0008), rot=(0, 0, -90), bevel=0, res=2, narrow=True, spacing=1.03)
        for y in (0.05, h - 0.05):
            p.strip([(-w / 2 + r * 0.55, y, d / 2 - r * 0.13), (0, y, d / 2 + 0.0004), (w / 2 - r * 0.55, y, d / 2 - r * 0.13)], 0.0065, 0.003, samples=7, side=(0, 1, 0))

# ---------------------------------------------------------------------------
# the box for the cards that are answered
# ---------------------------------------------------------------------------
BW, BH, BD = 0.4, 0.262, 0.34
k.pivot("box", at=(1.0, 0.016, -0.08), rot=(0, -17, 0))
with k.part("chest", "own", parent="box", smooth=36) as p:
    t = 0.017
    for s in (-1, 1):
        p.box((t, BH, BD), (s * (BW - t) / 2, BH / 2, 0), r=0.004, seg=2)
    p.box((BW - 2 * t, BH * 0.78, t), (0, BH * 0.39, (BD - t) / 2), r=0.004, seg=2)
    p.box((BW - 2 * t, BH, t), (0, BH / 2, -(BD - t) / 2), r=0.004, seg=2)
    p.box((BW - t, t, BD - t), (0, t / 2, 0), r=0.003, seg=1)
    # tongues of the corners
    for s in (-1, 1):
        for y in (0.035, 0.095, 0.155):
            p.box((0.0016, 0.028, 0.0175), (s * (BW / 2 + 0.0002), y, BD / 2 - 0.0093), r=0.0004, seg=1, tone=0.72)
CARD = (0.335, 0.26)
for i in range(4):
    zc = -0.115 + i * 0.071
    lean = -8
    with k.part(f"tab_{i}", "own", pivot=(0, 0.019, zc), parent="box", smooth=36) as p:
        w, h = CARD
        x0 = -w / 2 + 0.012 + i * 0.079
        outline = fillet([(-w / 2, 0), (w / 2, 0), (w / 2, h), (x0 + 0.074, h), (x0 + 0.066, h + 0.036), (x0 + 0.008, h + 0.036), (x0, h), (-w / 2, h)], [0.003, 0.003, 0.012, 0.006, 0.01, 0.01, 0.006, 0.012], 4)
        p.plate(outline, 0.0055, (0, 0, 0), bevel=0.001, bseg=1, rot=(lean, 0, 0))
    with k.part(f"cards_{i}", "own", pivot=(0, 0.019, zc + 0.009), parent="box", smooth=36) as p:
        for j in range(3):
            h = CARD[1] - 0.012 - 0.006 * j
            p.plate(rrect(CARD[0] - 0.004, h, 0.01, 3), 0.0038, (R.uniform(-0.003, 0.003), h / 2, 0.0085 * j), bevel=0.0008, bseg=1, rot=(lean + R.uniform(-1.6, 1.2), 0, R.uniform(-0.6, 0.6)), tone=R.uniform(0.9, 1.0))

k.export(rays=28, dist=0.2, skip=("screen", "keys"), apart=())
