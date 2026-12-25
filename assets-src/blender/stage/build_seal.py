"""
The seal: a small handmade animal of cream-coloured felt, 1 m high here.

  blender --background --factory-startup --python assets-src/blender/stage/build_seal.py

It sits up, a little forward, with its hind part lying behind it and curling
round to its right, so that the two small rear flippers can be seen from in
front. An original character: large round head, eyes low and wide apart, a
short soft muzzle.

  body         head, trunk and tail in one; the runtime turns the head on it
  flipper_l/r  front flippers; pivot in the shoulder
  eye_l/r      glossy beads; the runtime gives them their shape (open, narrow, laughing)
  nose         a small oval bead
  whiskers     three thin hairs on each side
  stitch_l/r   three stitches on each front flipper

`body` carries what the runtime needs to put things on its face: `face`, a
grid of how far forward the surface is, over x and y (see FACE).
"""
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit  # noqa: E402
from mathutils import Euler, Vector  # noqa: E402
from mathutils.bvhtree import BVHTree  # noqa: E402
from sdf import ball, chain, egg, gradient, handmade, join, mesh, noise, pill, smooth  # noqa: E402

k = Kit("seal")

# the runtime's cast/seal.ts knows this
NECK = (0.0, 0.45, 0.0)


def plain(p):
    """The animal without a hand's unevenness."""
    # the trunk: a pear that sits broad and leans a little forward on its way up
    d = egg(p, (0.0, 0.175, -0.03), (0.345, 0.2, 0.32))
    d = join(d, egg(p, (0.0, 0.32, 0.0), (0.272, 0.235, 0.25)), 0.12)
    # and the rest of it behind, coming round to its right
    tail = chain(p, [(0.02, 0.16, -0.2), (0.0, 0.128, -0.42), (-0.15, 0.098, -0.585), (-0.35, 0.08, -0.62), (-0.455, 0.088, -0.575)],
                 [0.235, 0.165, 0.112, 0.07, 0.046], 0.06)
    d = join(d, tail, 0.14)
    # the head: wide, low, with full cheeks
    head = egg(p, (0.0, 0.7, 0.05), (0.333, 0.262, 0.292))
    head = join(head, egg(p, (-0.158, 0.622, 0.135), (0.156, 0.118, 0.142)), 0.1)
    head = join(head, egg(p, (0.158, 0.622, 0.135), (0.156, 0.118, 0.142)), 0.1)
    # the muzzle: two soft pads and a chin, all of one swelling
    head = join(head, egg(p, (-0.036, 0.612, 0.33), (0.058, 0.043, 0.036)), 0.034)
    head = join(head, egg(p, (0.036, 0.612, 0.33), (0.058, 0.043, 0.036)), 0.034)
    head = join(head, egg(p, (0.0, 0.575, 0.306), (0.052, 0.03, 0.034)), 0.03)
    d = join(d, head, 0.06)
    # rear flippers: two leaves, apart and lifted
    root = np.array((-0.445, 0.09, -0.58))
    for tip, w, tilt in (((-0.6, 0.235, -0.47), 0.066, -8), ((-0.655, 0.15, -0.63), 0.066, 14)):
        tip = np.array(tip)
        mid = root * 0.3 + tip * 0.7
        axis = tip - root
        yaw = math.degrees(math.atan2(-axis[2], axis[0]))
        pitch = math.degrees(math.asin(axis[1] / np.linalg.norm(axis)))
        leaf = egg(p, tuple(mid), (0.092, 0.026, w), (tilt, yaw, pitch))
        d = join(d, join(pill(p, tuple(root), tuple(mid), 0.036, 0.026), leaf, 0.04), 0.035)
    return d


# where it is calm: a face shouldn't have dents in it
def calm(p):
    r = ((p[:, 0]) / 0.26) ** 2 + ((p[:, 1] - 0.64) / 0.13) ** 2
    return 1 - 0.8 * np.exp(-r * r) * (p[:, 2] > 0.1)


def body(p):
    return plain(p) - handmade(p, 0.0042, 0.0017) * calm(p)


bm = mesh(body, (-0.8, -0.05, -0.82), (0.46, 1.04, 0.46), 0.0172, floor=0.0)
print("KIT   seal body", len(bm.verts))
tree = BVHTree.FromBMesh(bm)


def on(x, y):
    hit, nrm, _, _ = tree.ray_cast(Vector((x, y, 2)), Vector((0, 0, -1)))
    return hit, nrm


# how far forward the face is, for the mouth, the brows and anything else the runtime lays on it
FACE = dict(x=0.27, lo=0.52, hi=0.85, nx=37, ny=34)
grid = []
for j in range(FACE["ny"]):
    for i in range(FACE["nx"]):
        x = -FACE["x"] + 2 * FACE["x"] * i / (FACE["nx"] - 1)
        y = FACE["lo"] + (FACE["hi"] - FACE["lo"]) * j / (FACE["ny"] - 1)
        grid.append(round(on(x, y)[0].z, 4))


def dirt(co):
    """Wool is never one colour: a little darker underneath and at the ends."""
    p = np.array([co[:]])
    n = 1.0 - 0.035 * float(smooth(noise(p * 4.2, 31), 0.1, 0.9)[0])
    return n


with k.part("body", "own", smooth=180, face=grid, faceBox=[FACE["x"], FACE["lo"], FACE["hi"], FACE["nx"], FACE["ny"]]) as p:
    p.add(bm, tone=dirt)


# front flippers: short paddles that hang from the shoulder, broad and flat at the end
def flipper(sx):
    def f(p):
        d = chain(p, [(0, 0, 0), (sx * 0.05, -0.06, 0.035), (sx * 0.09, -0.115, 0.07)], [0.076, 0.07, 0.05], 0.05)
        hand = egg(p, (sx * 0.142, -0.178, 0.112), (0.074, 0.128, 0.034), (-34, sx * 30, sx * 40))
        d = join(d, hand, 0.055)
        return d - handmade(p, 0.003, 0.0014, 9)

    return f


SHOULDER = (0.236, 0.31, 0.085)
for name, sx in (("l", -1), ("r", 1)):
    f = flipper(sx)
    with k.part(f"flipper_{name}", "own", pivot=(sx * SHOULDER[0], SHOULDER[1], SHOULDER[2]), smooth=180) as p:
        fm = mesh(f, (-0.36, -0.36, -0.14), (0.36, 0.12, 0.34), 0.0125)
        ft = BVHTree.FromBMesh(fm)
        p.add(fm, tone=dirt)
    # three stitches where its fingers would be
    with k.part(f"stitch_{name}", "own", parent=f"flipper_{name}", smooth=180) as p:
        R = Euler([math.radians(a) for a in (-34, sx * 30, sx * 40)], "XYZ").to_matrix()
        for i in (-1, 0, 1):
            line = []
            for t in np.linspace(0, 1, 6):
                q = Vector((sx * 0.142, -0.178, 0.112)) + R @ Vector((i * 0.03 * (1 + 0.12 * t), -0.062 - 0.05 * t + 0.008 * abs(i), 0.2))
                hit = ft.ray_cast(q, R @ Vector((0, 0, -1)))[0]
                if hit:
                    line.append(tuple(hit + (R @ Vector((0, 0, 1))) * 0.0012))
            p.tube(line, 0.0042, seg=6, samples=10, taper=lambda t: max(0.35, math.sin(math.pi * (0.08 + 0.84 * t)) ** 0.5))

EYES = {"l": (-0.148, 0.668), "r": (0.148, 0.668)}
HALF = (0.0445, 0.052, 0.024)
for side, (x, y) in EYES.items():
    hit, nrm = on(x, y)
    c = hit - nrm * 0.006
    yaw = math.degrees(math.atan2(nrm.x, nrm.z))
    pitch = -math.degrees(math.asin(max(-1, min(1, nrm.y))))
    with k.part(f"eye_{side}", "own", pivot=tuple(c), smooth=180, yaw=yaw * 0.86, pitch=pitch * 0.7, half=list(HALF)) as p:
        p.ball(1.0, seg=36, squash=HALF)

hit, nrm = on(0.0, 0.642)
with k.part("nose", "own", pivot=tuple(hit), smooth=180) as p:
    p.ball(1.0, at=(0, 0, 0.005), seg=24, squash=(0.0265, 0.0185, 0.0165))

with k.part("whiskers", "own", smooth=180) as p:
    for sx in (-1, 1):
        for i, (dy, rise) in enumerate(((0.012, 0.05), (-0.004, 0.012), (-0.02, -0.022))):
            hit, nrm = on(sx * 0.072, 0.611 + dy)
            a = Vector(hit)
            b = a + Vector((sx * 0.075, rise * 0.5 + 0.004, 0.03))
            c = a + Vector((sx * 0.158, rise + 0.002 - 0.012 * i, 0.012))
            p.tube([a, b, c], 0.0021, seg=5, samples=10, taper=lambda t: 1 - 0.6 * t)

k.export(rays=48, dist=0.3, skip=("eye_l", "eye_r", "nose", "whiskers", "stitch_l", "stitch_r"), floor=True, strength=1.15)
