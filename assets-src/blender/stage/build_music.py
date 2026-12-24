"""
Music: a wooden crate for records, and a small stand for the one that is out.

  blender --background --factory-startup --python assets-src/blender/stage/build_music.py

The records themselves, their covers and the black disc are made by the scene
(src/lib/stage/scenes/music.ts), which knows the crate by the numbers below.

  crate                       the pivot everything of the crate hangs from: turned a little to the right
    crate_wood                corner posts, slats with their grain, floor
    crate_dark                what is behind the gaps between the lower slats
    crate_metal               corner irons, nails, the frame of the card holder
    crate_card, crate_mark    what is printed on it: the card in the holder, the stencil (uv)
  rest                        the stand's pivot, where the sleeve's foot stands in the slot
    rest_block, rest_word     a block of dark wood with a slot, and its lettering
"""
import math
import os
import sys

import bmesh

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402
from kit import Kit, fillet  # noqa: E402

# the crate, outside: width, height, depth; the thickness of a board
W, H, D, T = 1.166, 0.682, 1.188, 0.026
SLAT, GAP, FOOT = 0.19, 0.045, 0.022
ROWS = [FOOT + SLAT / 2 + i * (SLAT + GAP) for i in range(3)]

k = Kit("music")


def grain(seed):
    """Long streaks along x, which run round a knot; -1..1."""
    kx, ky = 0.33 * math.sin(seed * 7.1), 0.05 * math.sin(seed * 3.7)

    def g(x, y):
        near = math.exp(-(((x - kx) / 0.09) ** 2 + ((y - ky) / 0.035) ** 2))
        w = y + (y - ky) * near * 0.9 + 0.006 * lib.vnoise((x * 3.1, y * 6.0, seed * 1.7), seed)
        a = lib.vnoise((x * 1.7 + seed * 5.3, w * 62.0, seed * 3.1), seed + 11)
        b = lib.vnoise((x * 3.9 + seed * 9.1, w * 118.0, seed * 7.7), seed + 23)
        return max(-1.0, min(1.0, 0.95 * a + 0.55 * b - 0.5 * near))

    return g


def board(p, length, at, side, seed, hole=None, inside=False, height=SLAT, deep=T, base=0.95):
    """
    A board with its length along x and its good side toward +z, turned by `side`
    degrees about y. `hole` (x, y, w, h) is sawn out; `inside`: its back can be seen.
    """
    nx, ny = max(6, round(length / 0.05)), max(3, round(height / 0.0105))
    xs = {round(-length / 2 + length * i / nx, 5) for i in range(nx + 1)}
    ys = {round(-height / 2 + height * i / ny, 5) for i in range(ny + 1)}
    if hole:
        hx, hy, hw, hh = hole
        xs |= {round(hx - hw / 2, 5), round(hx + hw / 2, 5)}
        ys |= {round(hy - hh / 2, 5), round(hy + hh / 2, 5)}
    xs, ys = sorted(xs), sorted(ys)
    g = grain(seed)
    bm = bmesh.new()
    front = [[bm.verts.new((x, y, deep / 2 + 0.0011 * g(x, y) - (0.003 if j in (0, len(ys) - 1) else 0))) for j, y in enumerate(ys)] for x in xs]
    back = [[bm.verts.new((x, y, -deep / 2)) for y in ys] for x in xs]

    def there(i, j):
        if i < 0 or j < 0 or i >= len(xs) - 1 or j >= len(ys) - 1:
            return False
        if not hole:
            return True
        cx, cy = (xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2
        return not (abs(cx - hx) < hw / 2 and abs(cy - hy) < hh / 2)

    for i in range(len(xs) - 1):
        for j in range(len(ys) - 1):
            if not there(i, j):
                continue
            a, b, c, d = (i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)
            bm.faces.new([front[u][v] for u, v in (a, b, c, d)])
            if inside:
                bm.faces.new([back[u][v] for u, v in (d, c, b, a)])
            for (p0, p1, ni, nj) in ((a, b, i, j - 1), (b, c, i + 1, j), (c, d, i, j + 1), (d, a, i - 1, j)):
                if not there(ni, nj):
                    bm.faces.new((front[p1[0]][p1[1]], front[p0[0]][p0[1]], back[p0[0]][p0[1]], back[p1[0]][p1[1]]))
    turned = math.radians(side)
    c, s = math.cos(-turned), math.sin(-turned)

    def tone(co):
        # back into the board's own frame
        x, z = co.x - at[0], co.z - at[2]
        return max(0.3, min(1.0, base - 0.1 + 0.3 * g(x * c + z * s, co.y - at[1])))

    p.add(bm, at, (0, side, 0), tone)


# ---------------------------------------------------------------------------
# the crate
# ---------------------------------------------------------------------------
k.pivot("crate", at=(-0.43, 0, -0.26), rot=(0, 22, 0), w=W, h=H, d=D, t=T)

with k.part("crate_wood", "shell", parent="crate", smooth=30) as p:
    for r, y in enumerate(ROWS):
        top = r == 2
        board(p, W, (0, y, D / 2 - T / 2), 0, 3 + r, inside=top)
        board(p, W, (0, y, -D / 2 + T / 2), 180, 13 + r, inside=top)
        grip = (0, 0.02, 0.27, 0.062) if top else None
        board(p, D - 2 * T, (-W / 2 + T / 2, y, 0), -90, 23 + r, grip, inside=top)
        board(p, D - 2 * T, (W / 2 - T / 2, y, 0), 90, 33 + r, grip, inside=top)
    q = 0.055
    for sx in (-1, 1):
        for sz in (-1, 1):
            at = (sx * (W / 2 - T - q / 2), H / 2 - 0.006, sz * (D / 2 - T - q / 2))
            p.box((q, H - 0.012, q), at, r=0.004, seg=1, tone=0.72)
    for i in range(5):
        z = -0.44 + i * 0.22
        board(p, W - 2 * T - 0.02, (0, 0.044, z), 0, 43 + i, height=0.19, deep=0.014, base=0.8)
        # laid flat
        bm = p.pieces[-1][0]
        for v in bm.verts:
            v.co.y, v.co.z = 0.044 + (v.co.z - z), z - (v.co.y - 0.044)
        p.drop(lambda c, n: n.y < 0.5)

# the lower slats have no back of their own: behind them it is simply dark
with k.part("crate_dark", "rubber", parent="crate") as p:
    low, high, t = 0.034, ROWS[1] + SLAT / 2 - 0.004, 0.003
    for s in (-1, 1):
        p.box((W - 2 * T, high - low, t), (0, (low + high) / 2, s * (D / 2 - T - t / 2 + 0.001)), r=0, seg=1)
        p.box((t, high - low, D - 2 * T), (s * (W / 2 - T - t / 2 + 0.001), (low + high) / 2, 0), r=0, seg=1)

with k.part("crate_metal", "steel", parent="crate", smooth=30) as p:
    # an iron round each upper corner
    for sx in (-1, 1):
        for sz in (-1, 1):
            w, h, t = 0.082, 0.1, 0.004
            y = H + 0.002 - h / 2
            p.box((w, h, t), (sx * (W / 2 + t / 2 - w / 2), y, sz * (D / 2 + t / 2)), r=0.0015, seg=1)
            p.box((t, h, w), (sx * (W / 2 + t / 2), y, sz * (D / 2 + t - w / 2)), r=0.0015, seg=1)
            for dy in (-0.026, 0.026):
                p.screw(0.0095, (sx * (W / 2 - 0.045), y + dy, sz * (D / 2 + t + 0.002)), "z" if sz > 0 else (0, 0, -1), tone=0.6)
                p.screw(0.0095, (sx * (W / 2 + t + 0.002), y + dy, sz * (D / 2 - 0.041)), "x" if sx > 0 else (-1, 0, 0), tone=0.6)
    # two nails where a slat meets a post
    for r, y in enumerate(ROWS[:2]):
        for dy in (-0.042, 0.042):
            for sx in (-1, 1):
                for sz in (-1, 1):
                    p.bolt(0.0085, (sx * (W / 2 - 0.05), y + dy, sz * (D / 2 + 0.002)), "z", tone=0.7)
                    p.bolt(0.0085, (sx * (W / 2 + 0.002), y + dy, sz * (D / 2 - 0.05)), "x", tone=0.7)
    # the card holder on the front
    cx, cy, cw, ch = -0.2, ROWS[2], 0.6, 0.1405
    rim = 0.014
    outer = fillet([(-cw / 2 - rim, -ch / 2 - rim), (cw / 2 + rim, -ch / 2 - rim), (cw / 2 + rim, ch / 2 + rim), (-cw / 2 - rim, ch / 2 + rim)], 0.014, 4)
    inner = list(reversed(fillet([(-cw / 2, -ch / 2), (cw / 2, -ch / 2), (cw / 2, ch / 2), (-cw / 2, ch / 2)], 0.006, 3)))
    p.plate(outer, 0.013, (cx, cy, D / 2 + 0.0065), "z", bevel=0.002, holes=[inner], tone=0.95, bseg=1)

with k.part("crate_card", "own", pivot=(cx, cy, D / 2 + 0.0068), parent="crate") as p:
    p.sheet(cw + 0.004, ch + 0.004)

with k.part("crate_mark", "own", pivot=(-0.2, ROWS[1], D / 2 + 0.006), parent="crate") as p:
    p.sheet(0.61, 0.122)

# ---------------------------------------------------------------------------
# the stand: the sleeve's foot stands 0.062 above the platform and leans back 9 degrees
# ---------------------------------------------------------------------------
FY, LEAN = 0.062, math.tan(math.radians(9))
k.pivot("rest", at=(0.55, 0, 0.42), rot=(0, -5, 0), foot=FY, lean=9)

with k.part("rest_block", "mid", parent="rest", smooth=34) as p:
    # seen from its right end: u runs from the viewer (left) to the back, v up
    top, half = 0.122, 0.0105
    slot = [(half - (top - FY) * 0.0, FY - 0.003), (-half, FY - 0.003)]
    lean = (top - FY) * LEAN
    pts = [(-0.125, 0.0), (0.115, 0.0), (0.115, top - 0.012), (0.103, top), (half + lean, top), (half, FY - 0.003), (-half, FY - 0.003), (-half + lean, top), (-0.05, top), (-0.12, 0.03)]
    rad = [0.004, 0.004, 0.004, 0.004, 0.002, 0.001, 0.001, 0.002, 0.006, 0.006]
    p.plate(fillet(pts, rad, 2), 0.74, (0, 0, 0), "x", bevel=0.004, bseg=1)
    p.drop(lambda c, n: n.y < -0.9)

with k.part("rest_word", "white", parent="rest") as p:
    # on the slope that faces the viewer
    a, b = (-0.12, 0.03), (-0.05, top)
    tilt = math.degrees(math.atan2(b[0] - a[0], b[1] - a[1]))
    mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
    p.text("ON REPEAT", 0.07, 0.006, (0, mid[1] + 0.0015, -mid[0] + 0.002), rot=(-tilt, 0, 0), bevel=0.001, spacing=1.12, res=3)

k.export(dist=0.2)
