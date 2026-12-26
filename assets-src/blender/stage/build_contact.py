"""
Contact: a receipt printer, and what is left of the homepage's dessert.

  blender --background --factory-startup --python assets-src/blender/stage/build_contact.py

The paper is made by the scene (src/lib/stage/scenes/contact.paper.ts) and
comes out of the slot behind the tear bar. The seal and the strawberry are the
homepage's (build_dessert.py), and so is the arm (build_arm.py).

  printer             its pivot; `slot` is where the paper comes out, `w` how wide it is
    pr_body, pr_lid   the housing, and the cover over the paper
    pr_dark           its foot, the slot, and the seams
    pr_glass          a strip of black glass on the slope
    pr_bar            the tear bar
    pr_key, pr_led    the feed key and the light, both on the strip
    pr_cap            where the roll turns: a white cap at either side, as at the arm's joints
  dish                in the homepage's own measure (build_dessert.py); the scene sizes it
    bowl              the same ramekin, but open: somebody has eaten from it
    custard           what is left: the middle is gone, the rest still stands along the wall behind it
    crust             the sugar on that, broken off in straight lines, and two pieces that fell in. The runtime colours it
    spoon             the pivot is its neck, where it goes into the custard; the scene leans it
"""
import math
import os
import random
import sys

import bmesh

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cutlery  # noqa: E402
import lib  # noqa: E402
from kit import Kit, fillet, rrect  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

k = Kit("contact")


def side(points):
    """(z, y) of a silhouette seen from the right, for a plate across the printer"""
    return [(-z, y) for z, y in points]


# ---------------------------------------------------------------------------
# the printer
# ---------------------------------------------------------------------------
# an outline's corner is either sharp or rounder than the bevel: anything between crosses itself
W = 0.64
SLOT = (0.0575, 0.4)
k.pivot("printer", slot=[0, SLOT[1], SLOT[0]], w=W)

A, B = (0.29, 0.238), (0.072, 0.392)      # the slope, from its lower edge to the slot
with k.part("pr_body", "silver", parent="printer", smooth=34, flat=True) as p:
    pts = [(-0.27, 0.045), (0.262, 0.045), A, B, (0.072, 0.292), (-0.27, 0.292)]
    p.plate(side(fillet(pts, [0.03, 0.03, 0.055, 0, 0, 0], 8)), W, axis="x", bevel=0.017, bseg=4)

with k.part("pr_lid", "silver", parent="printer", smooth=34, flat=True) as p:
    pts = [(0.043, 0.3), (0.043, 0.408), (-0.055, 0.438), (-0.185, 0.424), (-0.27, 0.352), (-0.27, 0.3)]
    p.plate(side(fillet(pts, [0, 0.018, 0.12, 0.1, 0.07, 0], 8)), W, axis="x", bevel=0.017, bseg=4)

with k.part("pr_dark", "slate", parent="printer", smooth=30) as p:
    p.box((W - 0.07, 0.05, 0.47), (0, 0.026, -0.004), r=0.008, seg=2)
    p.box((W - 0.03, 0.02, 0.3), (0, 0.296, -0.108), r=0, seg=1)
    p.box((0.575, 0.05, 0.034), (0, 0.352, SLOT[0]), r=0, seg=1)
    # a ring round each cap
    for s in (-1, 1):
        p.cyl(0.0655, 0.006, (s * (W / 2 + 0.0012), 0.178, -0.075), axis="x", bevel=0.0015, seg=56, bseg=1)

with k.part("pr_cap", "porcelain", parent="printer", smooth=40) as p:
    for s in (-1, 1):
        r = 0.0585
        prof = [(0.0, 0.0085), (r * 0.7, 0.0078), (r * 0.93, 0.0052), (r, 0.0012), (r, -0.003), (0.0, -0.003)]
        p.lathe([(a, s * b) for a, b in prof], (s * (W / 2 + 0.0045), 0.178, -0.075), axis="x", seg=56)

with k.part("pr_bar", "nickel", parent="printer", smooth=34) as p:
    n, w = 38, 0.57
    teeth = [(-w / 2, -0.024), (w / 2, -0.024)]
    for i in range(n):
        a = w / 2 - w * i / n
        teeth += [(a, 0.0), (a - w / n / 2, 0.0095)]
    teeth += [(-w / 2, 0.0)]
    p.plate(teeth, 0.005, (0, SLOT[1] + 0.001, 0.0735), "z", bevel=0, bseg=1)

# on the slope
D = Vector((B[0] - A[0], B[1] - A[1]))    # (z, y) up the slope
TILT = math.degrees(math.atan2(D.y, -D.x))
N = Vector((D.y, -D.x)).normalized()      # and out of it


def on(t, off):
    """a point of the slope: how far up it, how far out of it"""
    return A[1] + D.y * t + N.y * off, A[0] + D.x * t + N.x * off


Y, Z = on(0.47, 0.0008)
with k.part("pr_glass", "onyx", pivot=(0, Y, Z), parent="printer", smooth=40) as p:
    p.plate(rrect(W - 0.11, 0.082, 0.026, 8), 0.006, axis="z", bevel=0.002, rot=(-90 + TILT, 0, 0), bseg=2)
Y, Z = on(0.47, 0.0065)
with k.part("pr_key", "silver", pivot=(0.205, Y, Z), parent="printer", smooth=40) as p:
    p.lathe([(0.0, 0.0052), (0.0165, 0.0052), (0.0195, 0.0038), (0.0208, 0.0), (0.0, 0.0)], axis="y", seg=44, rot=(TILT, 0, 0))
Y, Z = on(0.47, 0.0038)
with k.part("pr_led", "own", pivot=(0.142, Y, Z), parent="printer", smooth=60) as p:
    p.ball(0.0082, seg=18, squash=(1, 0.5, 1), at=(0, 0, 0))

with k.part("hit_printer", "stand", parent="printer") as p:
    p.box((W, 0.44, 0.56), (0, 0.22, 0), r=0, seg=1)

# ---------------------------------------------------------------------------
# the ramekin: the homepage's from outside, and open
# ---------------------------------------------------------------------------
R, H = 0.66, 0.6
SUGAR, INNER = 0.545, 0.592
THICK = 0.014
FLOOR, WALL, LIP = H * 0.12, R * 0.838, R * 0.912
k.pivot("dish")


def inside(y):
    """how far the wall is from the middle at this height"""
    return WALL + (LIP - WALL) * max(0.0, min(1.0, (y - H * 0.26) / (H * 0.67)))


with k.part("bowl", "china", parent="dish", smooth=40) as p:
    foot = R * 0.845
    prof = [(0.0, 0.016), (foot * 0.86, 0.016), (foot * 0.9, 0.0), (foot * 0.955, 0.0), (foot, 0.022)]
    prof += lib.densify([(foot + 0.003, 0.034), (R * 0.952, H * 0.765)], 0.045)
    prof += [(R * 0.96, H * 0.785), (R * 0.985, H * 0.8), (R * 0.992, H * 0.82)]
    prof += lib.densify([(R * 0.993, H * 0.83), (R, H * 0.955)], 0.05)
    prof += [(R * 0.998, H * 0.982), (R * 0.985, H * 0.997), (R * 0.965, H), (R * 0.942, H * 0.994), (R * 0.922, H * 0.978), (R * 0.914, H * 0.95)]
    prof += lib.densify([(LIP, H * 0.93), (WALL, H * 0.26)], 0.07)
    prof += [(WALL - R * 0.012, H * 0.19), (WALL - R * 0.05, H * 0.14), (WALL - R * 0.12, FLOOR), (0.0, FLOOR)]
    bm = lib.lathe(prof, 192)
    for v in bm.verts:
        r, z = math.hypot(v.co.x, v.co.y), v.co.z
        if z < 0.03 or z > H * 0.79 or r < foot * 0.98:
            continue
        a = math.atan2(v.co.y, v.co.x)
        rib = abs(math.cos(a * 24)) ** 0.7
        ends = min(1.0, (z - 0.03) / 0.05) * min(1.0, (H * 0.79 - z) / 0.045)
        s = 1.0 - 0.021 * (1 - rib) * ends
        v.co.x *= s
        v.co.y *= s
    p.add(bm, base=Matrix.Rotation(-math.pi / 2, 4, "X"))

# ---------------------------------------------------------------------------
# what is left in it: the seal has eaten the middle and sits there, a little lower. Behind it the rest still stands
# ---------------------------------------------------------------------------
LEVEL = SUGAR - 0.1                          # how high it still is where the seal sits
DEEP = SUGAR - 0.27                          # and beside it, where the spoon went on
# where that was, one beside the other: x, z, how wide
SCOOPS = [(-0.01, -0.06, 0.36), (-0.3, -0.05, 0.135), (0.0, -0.4, 0.17), (0.12, 0.26, 0.3), (0.36, 0.16, 0.3), (0.42, -0.1, 0.21), (0.28, -0.24, 0.17)]


def eaten(a):
    """from the middle this way: how far the hole reaches"""
    d = Vector((math.cos(a), math.sin(a)))
    far, more = 0.0, True
    while more:
        more = False
        for x, z, r in SCOOPS:
            m = Vector((-x, -z))
            b = m.dot(d)
            q = b * b - (m.dot(m) - r * r)
            if q > 0 and -b - math.sqrt(q) <= far + 1e-6 and -b + math.sqrt(q) > far + 1e-6:
                far, more = -b + math.sqrt(q), True
    return far


SEG = 208
RAYS = [2 * math.pi * i / SEG for i in range(SEG)]


def sugar_h(x, z):
    r = math.hypot(x, z)
    q = Vector((x, 0.0, z))
    h = lib.vnoise(q * 5.5, 3) * 0.0075 + lib.vnoise(q * 13, 4) * 0.0042
    # it has crept up the wall while it was hot
    u = max(0.0, min(1.0, (r / INNER - 0.86) / 0.14))
    return h + 0.02 * u * u * (3 - 2 * u)


def ease(x, a, b):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


# burnt sugar breaks in straight lines: corners along the hole, and the chords between them; at the wall a little always sticks
random.seed(11)
corners = []
a = 0.0
while a < 2 * math.pi - 0.03:
    far = min(eaten(a), INNER - 0.012)
    corners.append((a, max(0.2, min(INNER - 0.006, far + random.uniform(-0.034, 0.016)))))
    a += math.radians(random.uniform(4, 11))


def broken(a):
    """the crust begins here"""
    i = max(j for j, c in enumerate(corners) if c[0] <= a)
    p0, p1 = corners[i], corners[(i + 1) % len(corners)]
    u, v = (Vector((math.cos(c[0]), math.sin(c[0]))) * c[1] for c in (p0, p1))
    d, e = Vector((math.cos(a), math.sin(a))), v - u
    det = d.x * -e.y + d.y * e.x
    return (u.x * -e.y + u.y * e.x) / det if abs(det) > 1e-9 else p0[1]


def rows_to_mesh(rows, middle=None):
    """rows of points round the middle, sewn into a skin; `middle`: what closes the last one"""
    bm = bmesh.new()
    grid = [[bm.verts.new(q) for q in row] for row in rows]
    n = len(RAYS)
    for u, v in zip(grid, grid[1:]):
        for j in range(n):
            bm.faces.new((u[j], u[(j + 1) % n], v[(j + 1) % n], v[j]))
    if middle:
        c = bm.verts.new(middle)
        for j in range(n):
            bm.faces.new((c, grid[-1][(j + 1) % n], grid[-1][j]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.normal_update()
    return bm


def ray(a, far):
    return far * math.cos(a), far * math.sin(a)


with k.part("crust", "own", pivot=(0, SUGAR, 0), parent="dish", smooth=48) as p:
    near = [broken(a) for a in RAYS]
    rows = []
    for t in (1.0, 0.82, 0.62, 0.42, 0.24, 0.1):
        rows.append([(x, sugar_h(x, z), z) for x, z in (ray(a, f + (INNER - f) * t) for a, f in zip(RAYS, near))])
    # its edge, and a bit of its underside
    for off, down in ((0.0035, 0.0), (0.0, 0.003), (0.0, THICK - 0.002), (0.003, THICK), (0.05, THICK)):
        rows.append([(x, sugar_h(x, z) - down, z) for x, z in (ray(a, min(f + off, INNER)) for a, f in zip(RAYS, near))])
    p.add(rows_to_mesh(rows))
    # two pieces that broke off lie in the hole
    for x, z, y, rot, r in ((0.45, 0.12, DEEP - SUGAR + 0.036, (14, 40, 24), 0.074), (0.36, 0.34, DEEP - SUGAR + 0.026, (-8, 110, 10), 0.06)):
        pts = [(r * c * math.cos(b), r * c * math.sin(b)) for b, c in ((0.2, 1.2), (1.5, 0.8), (2.6, 1.1), (3.9, 0.9), (5.1, 1.0))]
        p.plate(pts, THICK, (x, y, z), "y", bevel=0.002, bseg=1, rot=rot)

with k.part("custard", "own", pivot=(0, FLOOR, 0), parent="dish", smooth=70) as p:
    low = LEVEL - FLOOR

    def ground(x, z):
        """the bottom of the hole: a spoon leaves hollows"""
        q = Vector((x, 0.0, z))
        down = (LEVEL - DEEP) * ease(x + 0.25 * z, 0.27, 0.45)
        return low - down + 0.014 * lib.vnoise(q * 6.5, 12) + 0.005 * lib.vnoise(q * 17, 13)

    steps = 10
    tops, rows = [], []
    for a in RAYS:
        far = eaten(a)
        x, z = ray(a, INNER)
        # where nothing is left standing a film of it still sticks to the wall
        film = 0.035 + 0.03 * lib.vnoise((x * 4, 0.7, z * 4), 5)
        stands = ease(INNER - far, 0.0, 0.05)
        tops.append((far, stands, film))
    # under the crust, from the wall to the edge
    for t in (1.0, 0.0):
        row = []
        for a, (far, stands, film) in zip(RAYS, tops):
            top = SUGAR - THICK * 0.9 - FLOOR
            x, z = ray(a, min(INNER, far) + (INNER - min(INNER, far)) * t)
            y = (top + sugar_h(x, z)) * stands + (low + film) * (1 - stands)
            r = min(math.hypot(x, z), inside(y + FLOOR) - 0.0008)
            row.append((r * math.cos(a), y, r * math.sin(a)))
        rows.append(row)
    # its face: steep at the top, and round where the spoon came up again
    for i in range(1, steps + 1):
        h = i / steps
        row = []
        for a, first, (far, stands, film) in zip(RAYS, rows[1], tops):
            x0, y0, z0 = first
            r0 = math.hypot(x0, z0)
            off = (0.012 * h + 0.085 * h ** 3) * stands + 0.012 * h * (1 - stands)
            n = lib.vnoise((x0 * 15, h * 4.0, z0 * 15), 8) * 0.012 * math.sin(math.pi * h) * stands
            r = r0 - off - n
            x, z = r * math.cos(a), r * math.sin(a)
            g = ground(x, z)
            y = g + (y0 - g) * (1 - h) ** (1 + 0.5 * h)
            row.append((x, y, z))
        rows.append(row)
    for t in (0.86, 0.68, 0.46, 0.22):
        row = []
        for a, last in zip(RAYS, rows[1 + steps]):
            r = math.hypot(last[0], last[2]) * t
            x, z = ray(a, r)
            row.append((x, ground(x, z), z))
        rows.append(row)
    p.add(rows_to_mesh(rows, middle=(0, ground(0, 0), 0)))

# the spoon stands in what is left at the back
with k.part("spoon", "silver", pivot=(0.445, 0.5, -0.24), parent="dish", smooth=60) as p:
    p.add(cutlery.spoon(1.24, end=8), rot=(0, 0, 180), base=Matrix.Identity(4))

# the seal and the strawberry shade it, but they are not part of this file
with k.part("ghost", "own", parent="dish") as p:
    p.ball(1.0, (0.0, LEVEL + 0.2, -0.08), seg=28, squash=(0.31, 0.235, 0.29))
    p.ball(1.0, (0.29, LEVEL + 0.05, 0.12), seg=18, squash=(0.1, 0.04, 0.06))
    p.ball(1.0, (-0.31, LEVEL + 0.05, 0.0), seg=18, squash=(0.1, 0.04, 0.06))
    p.ball(0.14, (-0.42, SUGAR + 0.14, 0.2), seg=18)

k.bake(dist=0.12, rays=28, skip=("hit_printer",), apart=[("bowl", "custard", "crust", "ghost")])
k.order.remove("ghost")
k.save()
