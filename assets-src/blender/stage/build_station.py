"""
The matcha station on the homepage: a low wooden tray with a bowl, a bamboo
whisk, a tin of matcha and a measuring spoon. The glass comes from glass.glb.

  blender --background --factory-startup --python assets-src/blender/stage/build_station.py

  tray                    the tray on its two runners
  bowl                    a hand-thrown chawan, pivot at the centre of its foot; extras.lip is where it pours
  broth                   a unit disc: the tea in the bowl (stipple/glass.ts)
  heap                    dry powder in the bowl
  whisk, tines            a chasen, pivot at the tips of its tines
  tin, lid, label, leaf   the tin, the pivot of the lid where it sits on the tin
  powder                  what is in the tin
  spoon, scoop            a measuring spoon, pivot where the handle meets the bowl, and the powder in it
  hit_*                   catch the pointer
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh  # noqa: E402
import lib  # noqa: E402
from kit import Kit  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

UP = Matrix.Rotation(-math.pi / 2, 4, "X")
TOP = 0.17  # the tray's surface

k = Kit("station")

# ---------------------------------------------------------------------------
# the tray: three boards in a frame, on two runners
# ---------------------------------------------------------------------------
W, D = 2.06, 1.12
with k.part("tray", "mid") as p:
    bw = (D - 0.08) / 3
    for i in range(3):
        z = -D / 2 + 0.04 + bw * (i + 0.5)
        p.box((W - 0.06, 0.034, bw - 0.008), (0, TOP - 0.017, z), r=0.006, seg=2, tone=(1.0, 0.9, 0.97)[i])
    for s in (-1, 1):
        p.box((W, 0.07, 0.045), (0, TOP - 0.02, s * (D / 2 - 0.022)), r=0.012, tone=0.86)
        p.box((0.045, 0.07, D - 0.09), (s * (W / 2 - 0.022), TOP - 0.02, 0), r=0.012, tone=0.86)
        # a handle cut into each end
        p.box((0.03, 0.03, 0.3), (s * (W / 2 + 0.012), TOP - 0.02, 0), r=0.014, tone=0.5)
        # the runner
        p.box((0.075, TOP - 0.05, D - 0.16), (s * 0.68, (TOP - 0.05) / 2, 0), r=0.014, tone=0.8)

# ---------------------------------------------------------------------------
# the bowl
# ---------------------------------------------------------------------------
B = 1.56
BOWL = [
    (0.0, 0.014), (0.07, 0.014), (0.074, 0.006), (0.08, 0.0), (0.098, 0.0), (0.103, 0.008), (0.104, 0.03),
    (0.12, 0.036), (0.16, 0.05), (0.2, 0.08), (0.228, 0.125), (0.243, 0.18), (0.248, 0.23), (0.249, 0.252),
    (0.246, 0.259), (0.24, 0.26), (0.235, 0.255), (0.236, 0.235), (0.231, 0.18), (0.215, 0.125), (0.185, 0.085),
    (0.14, 0.062), (0.07, 0.054), (0.0, 0.052),
]


def glaze(a):
    """how far down the glaze ran, round the bowl"""
    n = lib.vnoise((math.cos(a) * 1.6, math.sin(a) * 1.6, 3.0), 5) * 0.5 + lib.vnoise((math.cos(a) * 5, math.sin(a) * 5, 9.0), 6) * 0.3
    return 0.105 + n * 0.055


with k.part("bowl", "shell", pivot=(-0.52, TOP, 0.06), smooth=45, lip=[0.249 * B, 0.256 * B, 0.0]) as p:
    bm = lib.lathe(lib.densify(BOWL, 0.014), 132)
    for v in bm.verts:
        a = math.atan2(v.co.y, v.co.x)
        n = lib.vnoise((math.cos(a) * 2.2, math.sin(a) * 2.2, v.co.z * 3.0), 4)
        if v.co.z > 0.2:
            v.co.z += n * 0.007 * min(1.0, (v.co.z - 0.2) / 0.05)
        r = math.hypot(v.co.x, v.co.y)
        s = 1.0 + n * 0.012 * min(1.0, v.co.z / 0.1)
        # throwing rings on the outside
        s += 0.0045 * math.sin(v.co.z * 190) * min(1, max(0, (v.co.z - 0.05) / 0.04)) * (1 if r > 0.15 else 0)
        # the glaze stands a little proud of the clay
        if v.co.z > glaze(a) and r > 0.19:
            s += 0.006
        v.co.x *= s
        v.co.y *= s
    p.add(bm, base=UP @ Matrix.Scale(B, 4))
# clay below the glaze, dark; paler inside
obj = k.objs["bowl"]
tones = []
for v in obj.data.vertices:
    x, y, z = v.co.x / B, v.co.y / B, v.co.z / B
    r, a = math.hypot(x, y), math.atan2(y, x)
    inside = v.normal.dot(Vector((x, y, 0.0))) < 0 and z > 0.05
    tones.append(1.0 if inside or z > glaze(a) else 0.42)
k.tones["bowl"] = tones

with k.part("broth", "own", pivot=(0, 0.19 * B, 0), parent="bowl") as p:
    p.lathe([(r / 28, 0.0) for r in range(29)], seg=64)

with k.part("heap", "powder", pivot=(0.02 * B, 0.052 * B, 0.01), parent="bowl") as p:
    bm = lib.lathe([(0.0, 0.062), (0.022, 0.056), (0.05, 0.036), (0.082, 0.014), (0.115, 0.0)], 48)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1, use_grid_fill=True)
    lib.displace(bm, 0.006, 0.03, seed=2, along_normal=False)
    p.add(bm, base=UP @ Matrix.Scale(1.25, 4))

# ---------------------------------------------------------------------------
# the whisk
# ---------------------------------------------------------------------------
WS = 1.5


def tine(path, angle, width, thick, samples):
    ca, sa = math.cos(angle), math.sin(angle)
    pts = lib.catmull([Vector((r * ca, r * sa, z)) for (r, z) in path], samples)
    prof = [(-width / 2, -thick / 2), (width / 2, -thick / 2), (width / 2, thick / 2), (-width / 2, thick / 2)]
    bm, _ = lib.sweep(pts, prof, up_fn=lambda i, q: Vector((ca, sa, 0.0)))
    return bm


with k.part("whisk", "fine", pivot=(-0.52, TOP + 0.1, 0.06), smooth=50) as p:
    prof = [(0.0, 0.432), (0.02, 0.432), (0.0275, 0.428), (0.0305, 0.42), (0.0302, 0.372), (0.0335, 0.366), (0.0335, 0.36),
            (0.0302, 0.354), (0.0305, 0.262), (0.034, 0.252), (0.034, 0.244), (0.0, 0.242)]
    p.add(lib.lathe(lib.densify(prof, 0.02), 40), base=UP @ Matrix.Scale(WS, 4), tone=0.86)

with k.part("tines", "fine", pivot=(0, 0, 0), parent="whisk", smooth=50) as p:
    m = UP @ Matrix.Scale(WS, 4)
    outer = [(0.027, 0.256), (0.046, 0.2), (0.07, 0.13), (0.087, 0.065), (0.091, 0.022), (0.082, 0.002), (0.067, 0.012)]
    inner = [(0.02, 0.256), (0.028, 0.19), (0.032, 0.12), (0.031, 0.07), (0.026, 0.05)]
    for i in range(56):
        p.add(tine(outer, 2 * math.pi * i / 56, 0.0072, 0.0017, 18), base=m)
    for i in range(28):
        p.add(tine(inner, 2 * math.pi * (i + 0.5) / 28, 0.0066, 0.0017, 10), base=m, tone=0.8)
    for z in (0.2, 0.207, 0.214):
        p.ring((0.0465 - (z - 0.2) * 0.3) * WS, 0.0044 * WS, at=(0, z * WS, 0), seg=56, rseg=8, tone=0.2)

# ---------------------------------------------------------------------------
# the tin
# ---------------------------------------------------------------------------
R, HT = 0.185, 0.27
with k.part("tin", "shell", pivot=(0.79, TOP, 0.2)) as p:
    prof = [(0.0, 0.004), (R - 0.03, 0.004), (R - 0.02, 0.0), (R - 0.006, 0.0), (R, 0.006), (R, 0.016), (R - 0.004, 0.02),
            (R - 0.004, HT - 0.035), (R - 0.011, HT - 0.03), (R - 0.011, HT + 0.012), (R - 0.016, HT + 0.016), (R - 0.021, HT + 0.012),
            (R - 0.021, 0.02), (0.0, 0.02)]
    p.lathe(prof, seg=96, step=0.02)
with k.part("powder", "powder", pivot=(0, HT - 0.05, 0), parent="tin") as p:
    bm = lib.lathe([(0.0, 0.032), (0.05, 0.028), (0.1, 0.014), (R - 0.022, 0.0)], 56)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1, use_grid_fill=True)
    lib.displace(bm, 0.007, 0.035, seed=21, along_normal=False)
    p.add(bm, base=UP)
with k.part("lid", "mid", pivot=(0, HT - 0.028, 0), parent="tin") as p:
    prof = [(0.0, 0.074), (0.05, 0.074), (0.11, 0.072), (R - 0.03, 0.068), (R - 0.022, 0.062), (R - 0.014, 0.066), (R - 0.004, 0.062),
            (R + 0.002, 0.05), (R + 0.002, 0.004), (R - 0.001, 0.0), (R - 0.006, 0.002), (R - 0.006, 0.05), (0.0, 0.056)]
    p.lathe(prof, seg=96, step=0.02)
    # a leaf pressed into the top
    for s in (-1, 1):
        arc = [(s * 0.046 * math.sin(math.pi * t), 0.0, -0.075 + 0.15 * t) for t in [i / 14 for i in range(15)]]
        p.tube([(x, 0.0745, z) for x, _, z in arc], 0.0045, seg=8, smooth=False, tone=0.4)
    p.tube([(0, 0.0745, 0.095), (0, 0.0745, -0.055)], 0.0038, seg=8, smooth=False, tone=0.4)
with k.part("label", "own", pivot=(0, 0, 0), parent="tin") as p:
    r = R + 0.0015

    def wrap(u, v, x, y):
        a = x / r
        return (r * math.sin(a), 0.128 + y, r * math.cos(a))

    p.sheet(2 * math.pi * r * 0.62, 0.165, nx=40, ny=1, bend=wrap)

# ---------------------------------------------------------------------------
# the spoon
# ---------------------------------------------------------------------------
with k.part("spoon", "steel", pivot=(0.36, TOP + 0.05, 0.4), smooth=55) as p:
    cup = [(0.0, -0.05), (0.03, -0.048), (0.058, -0.036), (0.076, -0.014), (0.081, 0.004), (0.084, 0.006), (0.0845, 0.0), (0.0795, -0.018),
           (0.061, -0.041), (0.031, -0.0535), (0.0, -0.0555)]
    p.lathe(cup, at=(-0.086, 0, 0), seg=48)
    pts = [(-0.006, 0.003, 0), (0.05, 0.004, 0), (0.12, 0.002, 0), (0.26, -0.004, 0), (0.36, -0.016, 0), (0.41, -0.018, 0)]
    p.strip(pts, 0.05, 0.008, side=(0, 0, 1), samples=30)
    p.ring(0.02, 0.006, at=(0.425, -0.018, 0), seg=28, rseg=8)
with k.part("scoop", "powder", pivot=(-0.086, 0, 0), parent="spoon") as p:
    bm = lib.lathe([(0.0, 0.034), (0.024, 0.029), (0.05, 0.014), (0.074, -0.004)], 40)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1, use_grid_fill=True)
    lib.displace(bm, 0.005, 0.022, seed=31, along_normal=False)
    p.add(bm, base=UP)

# what the pointer meets
with k.part("hit_bowl", "stand", pivot=(0, 0, 0), parent="bowl") as p:
    p.cyl(0.14 * B, 0.26 * B, (0, 0.13 * B, 0), r2=0.25 * B, seg=18)
with k.part("hit_whisk", "stand", pivot=(0, 0, 0), parent="whisk") as p:
    p.cyl(0.075, 0.68, (0, 0.33, 0), bevel=0, seg=10)
with k.part("hit_tin", "stand", pivot=(0, 0, 0), parent="tin") as p:
    p.cyl(0.21, 0.36, (0, 0.18, 0), bevel=0, seg=16)
with k.part("hit_spoon", "stand", pivot=(0, 0, 0), parent="spoon") as p:
    p.box((0.64, 0.12, 0.2), (0.14, 0, 0), r=0)

k.export(dist=0.14)
