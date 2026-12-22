"""
Aasha: a text message on its way from an ordinary phone to a health worker.

  blender --background --factory-startup --python assets-src/blender/stage/build_aasha.py

A phone with a keypad, a mast with a wire that hangs down to a display, and the
message itself. The phone and the display are turned a little toward each
other; everything on them is modelled in their own frames.

  still_mid                     the hill and the dock
  phone (node)  > phone_body, phone_solid, led
                > lcd           its screen (uv)
                > keypad (node) the caps are made by the scene
                > sheet_sticker on its back (uv)
                > exit (node)   where a message leaves it
  tower (node)  > mast          sways about its foot
                > wave_0 .. 2   arcs of the signal, inner to outer (they grow from the tip)
                > beacon
                > wire_a (node)
  desk (node)   > desk_shell, desk_solid
                > screen        its picture (uv, pivot: its middle)
                > steth         a stethoscope on a hook (pivot: the hook)
                > sheet_logo    on its back (uv)
                > wire_b, slot (nodes)
  msg           the message (pivot: its middle) > sheet_msg (front, uv), sheet_info (back, uv), hook
  hit_*         what the pointer meets

The tiles on the display, the keycaps and the wire are made by src/lib/stage/scenes/aasha.ts.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit, fillet, rrect  # noqa: E402

k = Kit("aasha")

# ---------------------------------------------------------------------------
# the phone
# ---------------------------------------------------------------------------
PX, PZ, PYAW, PTILT = -0.70, 0.17, 15, -8
PW, PH, PD = 0.54, 1.04, 0.11
F = PD / 2

k.pivot("dock_at", (PX, 0, PZ), rot=(0, PYAW, 0))
k.pivot("phone", (PX, 0.088, PZ), rot=(PTILT, PYAW, 0))
with k.part("dock", "mid", parent="dock_at") as p:
    p.box((0.68, 0.105, 0.36), (0, 0.0525, -0.01), r=0.03, seg=3)
    p.drop(lambda c, n: n.y < -0.9)
with k.part("phone_body", "dark", parent="phone") as p:
    p.plate(rrect(PW, PH, 0.11, 7), PD, at=(0, PH / 2, 0), bevel=0.024, bseg=3)
with k.part("phone_solid", "rubber", parent="phone") as p:
    # a seam all the way round
    p.plate(rrect(PW + 0.005, PH + 0.005, 0.112, 7), 0.007, at=(0, PH / 2, -0.012), bevel=0.001, bseg=1)
    # the window's frame, the earpiece, what the keys stand in
    p.plate(rrect(0.476, 0.40, 0.045, 5), 0.014, at=(0, 0.772, F), bevel=0.003, bseg=1)
    p.plate(rrect(0.14, 0.020, 0.0099, 4), 0.006, at=(0, 1.001, F + 0.001), bevel=0)
    p.plate(rrect(0.452, 0.514, 0.036, 4), 0.006, at=(0, 0.297, F), bevel=0.001, bseg=1)
    # a stub of an antenna
    p.cyl(0.033, 0.13, (0.165, PH + 0.050, -0.006), bevel=0.012, seg=22)
    p.ring(0.033, 0.004, at=(0.165, PH + 0.012, -0.006), seg=22, rseg=6, tone="steel")
    # keys on its sides
    p.box((0.012, 0.115, 0.032), (PW / 2 + 0.002, 0.74, 0.004), r=0.004, seg=1, tone="steel")
    p.box((0.012, 0.055, 0.032), (-PW / 2 - 0.002, 0.80, 0.004), r=0.004, seg=1, tone="steel")
    # the back: a battery cover with a grip, and the loudspeaker
    p.plate(rrect(0.45, 0.53, 0.05, 5), 0.012, at=(0, 0.33, -F - 0.002), bevel=0.003, bseg=1, tone="graphite")
    for i in range(5):
        p.box((0.17, 0.007, 0.006), (0, 0.515 + i * 0.015, -F - 0.0085), r=0, tone="rubber")
    for i in range(3):
        p.box((0.013, 0.07, 0.006), (-0.155 + i * 0.03, 0.93, -F - 0.001), r=0, tone="rubber")
    p.screw(0.017, (0.17, 0.93, -F - 0.004), axis=(0, 0, -1), tone="steel")
with k.part("led", "green", parent="phone", pivot=(-0.175, 1.001, F + 0.001)) as p:
    p.ball(0.011, seg=14, squash=(1, 1, 0.6))
with k.part("lcd", "own", parent="phone") as p:
    p.sheet(0.428, 0.350, at=(0, 0.772, F + 0.0105))
k.pivot("keypad", (0, 0.297, F + 0.003), parent="phone", rot=(90, 0, 0))
k.pivot("at_sticker", (0.01, 0.755, -F - 0.009), parent="phone", rot=(0, 180, 5))
with k.part("sheet_sticker", "own", parent="at_sticker") as p:
    p.sheet(0.30, 0.15)
k.pivot("exit", (0, 1.06, 0.10), parent="phone")

# ---------------------------------------------------------------------------
# the mast on its hill
# ---------------------------------------------------------------------------
TX, TZ = -0.13, -0.53
with k.part("still_mid", "mid") as p:
    p.lathe([(0.47, 0.0), (0.40, 0.028), (0.28, 0.062), (0.20, 0.074), (0.0, 0.076)], at=(TX, 0, TZ), seg=64)
k.pivot("tower", (TX, 0.07, TZ))
LEVELS = [0.0, 0.27, 0.51, 0.72, 0.905, 1.065, 1.20, 1.31]
half = lambda y: 0.145 - 0.108 * (y / LEVELS[-1])  # noqa: E731
CORNER = ((-1, -1), (1, -1), (1, 1), (-1, 1))
with k.part("mast", "graphite", parent="tower") as p:
    p.box((0.40, 0.03, 0.40), (0, 0.004, 0), r=0.006, seg=1, tone="steel")
    top = LEVELS[-1]
    for sx, sz in CORNER:
        p.tube([(sx * half(0), 0, sz * half(0)), (sx * half(top), top, sz * half(top))], 0.0115, seg=8, smooth=False)
        p.box((0.05, 0.022, 0.05), (sx * half(0), 0.026, sz * half(0)), r=0.004, seg=1)
    for i, y in enumerate(LEVELS[1:], 1):
        h = half(y)
        for a in range(4):
            (x0, z0), (x1, z1) = CORNER[a], CORNER[(a + 1) % 4]
            p.tube([(x0 * h, y, z0 * h), (x1 * h, y, z1 * h)], 0.0065, seg=5, smooth=False)
            # one brace to a side, turning from bay to bay
            q = LEVELS[i - 1]
            g = half(q)
            if (i + a) % 2:
                p.tube([(x0 * g, q, z0 * g), (x1 * h, y, z1 * h)], 0.0055, seg=5, smooth=False)
            else:
                p.tube([(x1 * g, q, z1 * g), (x0 * h, y, z0 * h)], 0.0055, seg=5, smooth=False)
    # the head: three panels round it, a rod
    p.cyl(0.018, 0.17, (0, top + 0.06, 0), bevel=0, seg=12)
    for a in (90, 210, 330):
        c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
        p.box((0.062, 0.20, 0.028), (c * 0.092, top - 0.03, s * 0.092), r=0.008, seg=2, rot=(0, 90 - a, 0), tone="white")
        p.tube([(c * 0.02, top + 0.01, s * 0.02), (c * 0.08, top + 0.01, s * 0.08)], 0.006, seg=6, smooth=False)
    p.cyl(0.0065, 0.11, (0, top + 0.18, 0), bevel=0, seg=8)
    # a dish that looks at the display
    d = (0.86, -0.12, 0.50)
    p.lathe([(0.004, -0.030), (0.045, -0.026), (0.080, -0.008), (0.094, 0.010), (0.089, 0.012), (0.074, -0.002), (0.042, -0.018), (0.0, -0.022)], at=(0.115, 0.80, 0.075), axis=d, seg=28, tone="white")
    p.tube([(0.095, 0.803, 0.063), (0.17, 0.79, 0.107)], 0.005, seg=6, smooth=False)
    p.ball(0.012, (0.172, 0.79, 0.108), seg=10)
    p.tube([(0.05, 0.80, 0.05), (0.105, 0.80, 0.07)], 0.010, seg=6, smooth=False)
    # the arm the wire hangs from
    p.tube([(0.01, 1.325, 0.01), (0.13, 1.335, 0.06)], 0.009, seg=8, smooth=False, tone="steel")
    p.ball(0.015, (0.135, 1.335, 0.061), seg=12, tone="steel")
    # a cabinet at its foot
    p.box((0.17, 0.20, 0.11), (-0.03, 0.115, 0.235), r=0.008, seg=2, tone="white")
    p.box((0.13, 0.155, 0.004), (-0.03, 0.118, 0.292), r=0.002, seg=1, tone="steel")
    p.box((0.008, 0.03, 0.008), (0.018, 0.118, 0.296), r=0, tone="rubber")
k.pivot("wire_a", (0.135, 1.322, 0.061), parent="tower")
WY = LEVELS[-1] + 0.20
for i, R in enumerate((0.105, 0.17, 0.235)):
    with k.part(f"wave_{i}", "white", parent="tower", pivot=(0, WY, 0)) as p:
        for side in (0, 180):
            pts = [(R * math.cos(math.radians(side + a)), R * math.sin(math.radians(side + a)), 0) for a in range(-38, 39, 4)]
            p.tube(pts, 0.0135, seg=8, smooth=False)
            for e in (pts[0], pts[-1]):
                p.ball(0.0135, e, seg=8)
with k.part("beacon", "green", parent="tower", pivot=(0, WY + 0.03, 0)) as p:
    p.ball(0.024, seg=18)

# ---------------------------------------------------------------------------
# the display
# ---------------------------------------------------------------------------
DX, DZ, DYAW = 0.61, 0.06, -12
W, H, D = 1.04, 0.74, 0.10
CY = 0.67
k.pivot("desk", (DX, 0, DZ), rot=(0, DYAW, 0))
with k.part("desk_shell", "shell", parent="desk") as p:
    p.plate(rrect(W, H, 0.05, 6), D, at=(0, CY, 0), bevel=0.014, bseg=3, holes=[rrect(0.962, 0.662, 0.018, 3, at=(0, 0))[::-1]])
    # nobody sees its back, nor the walls of the window
    p.drop(lambda c, n: n.z < -0.9 or (abs(c.x) < 0.484 and abs(c.y - CY) < 0.334))
    p.plate(rrect(W - 0.03, H - 0.03, 0.045, 5), 0.02, at=(0, CY, -0.036), bevel=0.004, bseg=1, holes=[rrect(0.74, 0.44, 0.06, 5)[::-1]])
    p.drop(lambda c, n: n.z > 0.9)
    p.plate(rrect(0.78, 0.48, 0.07, 6), 0.05, at=(0, CY, -0.066), bevel=0.016, bseg=2)
    p.drop(lambda c, n: n.z > 0.9)
with k.part("desk_solid", "rubber", parent="desk") as p:
    p.plate(rrect(0.962, 0.662, 0.018, 3), 0.008, at=(0, CY, 0.026), bevel=0)
    # the frame round the picture
    p.plate(rrect(0.984, 0.684, 0.026, 5), 0.028, at=(0, CY, 0.041), bevel=0.004, bseg=2, holes=[rrect(0.954, 0.654, 0.014, 3)[::-1]])
    # its foot
    p.plate(rrect(0.52, 0.32, 0.05, 5), 0.018, at=(0, 0.010, -0.03), axis="y", bevel=0.005, tone="graphite")
    p.plate(rrect(0.11, 0.40, 0.018, 3), 0.026, at=(0, 0.205, -0.105), bevel=0.005, rot=(-6, 0, 0), tone="steel")
    p.box((0.17, 0.12, 0.02), (0, 0.46, -0.094), r=0.006, seg=1, tone="graphite")
    # the slot a message drops into
    p.plate(rrect(0.345, 0.072, 0.02, 4), 0.012, at=(0.24, CY + H / 2 + 0.002, 0.0), axis="y", bevel=0.002, bseg=1, tone="green")
    p.plate(rrect(0.315, 0.046, 0.012, 3), 0.004, at=(0.24, CY + H / 2 + 0.0085, 0.0), axis="y", bevel=0, tone="rubber")
    # the post at the end of the wire
    p.tube([(0.476, CY + H / 2 - 0.01, 0), (0.476, 1.27, 0), (0.464, 1.332, 0), (0.42, 1.356, 0), (0.33, 1.358, 0), (0.252, 1.354, 0)], 0.0115, seg=12, samples=40, tone="steel")
    p.ball(0.016, (0.246, 1.353, 0), seg=14, tone="steel")
    p.cyl(0.022, 0.014, (0.476, CY + H / 2 + 0.004, 0), bevel=0.002, seg=18, tone="steel")
    # behind: vents, plugs, screws
    for i in range(12):
        p.box((0.014, 0.06, 0.008), (-0.22 + i * 0.04, CY + 0.175, -0.091), r=0, rot=(0, 0, 14))
    p.box((0.24, 0.04, 0.012), (0.2, CY - 0.185, -0.092), r=0.003, seg=1)
    for i in range(4):
        p.box((0.034, 0.02, 0.012), (0.12 + i * 0.053, CY - 0.185, -0.096), r=0.002, seg=1, tone="steel")
    for sx in (-1, 1):
        for sy in (-1, 1):
            p.screw(0.011, (sx * 0.35, CY + sy * 0.205, -0.0905), axis=(0, 0, -1), tone="steel")
    # the hook for the stethoscope
    p.tube([(W / 2 - 0.01, 0.93, 0.0), (W / 2 + 0.04, 0.93, 0.0), (W / 2 + 0.052, 0.955, 0.0)], 0.007, seg=8, samples=12, tone="steel")
with k.part("screen", "own", parent="desk", pivot=(0, CY, 0.0315)) as p:
    p.sheet(0.962, 0.662)
k.pivot("at_logo", (-0.20, CY + 0.01, -0.0935), parent="desk", rot=(0, 180, 0))
with k.part("sheet_logo", "own", parent="at_logo") as p:
    p.sheet(0.25, 0.25)
k.pivot("slot", (0.24, CY + H / 2, 0.0), parent="desk")
k.pivot("wire_b", (0.246, 1.338, 0.0), parent="desk")
with k.part("steth", "rubber", parent="desk", pivot=(W / 2 + 0.040, 0.942, 0.0)) as p:
    # the tube goes over the hook: one end with the ear pieces, the other with the bell
    p.tube([(0.012, -0.245, 0.018), (0.020, -0.12, 0.018), (0.012, -0.02, 0.012), (0.0, 0.004, 0.0), (-0.010, -0.03, -0.014), (0.012, -0.16, -0.012), (0.045, -0.33, 0.0), (0.030, -0.46, 0.016), (0.038, -0.525, 0.022)], 0.0125, seg=10, samples=56)
    for s in (-1, 1):
        p.tube([(0.012, -0.235, 0.018), (0.012 + s * 0.022, -0.29, 0.020), (0.012 + s * 0.045, -0.37, 0.022), (0.012 + s * 0.030, -0.43, 0.024)], 0.0072, seg=8, samples=18, tone="steel")
        p.ball(0.0145, (0.012 + s * 0.028, -0.436, 0.024), seg=12)
    p.cyl(0.046, 0.016, (0.040, -0.575, 0.024), axis="z", bevel=0.005, seg=28, tone="steel")
    p.cyl(0.036, 0.006, (0.040, -0.575, 0.034), axis="z", bevel=0.001, seg=28, tone="white")
    p.cyl(0.018, 0.016, (0.040, -0.575, 0.010), axis="z", bevel=0.003, seg=18, tone="steel")

# ---------------------------------------------------------------------------
# the message (it is made to one side, so nothing darkens it)
# ---------------------------------------------------------------------------
MW, MH, MD = 0.46, 0.25, 0.05
with k.part("msg", "green", pivot=(-3, 1.2, 0)) as p:
    p.plate(rrect(MW, MH, 0.075, 7), MD, bevel=0.010, bseg=3)
    p.plate(fillet([(-0.150, -MH / 2 + 0.02), (-0.190, -MH / 2 - 0.062), (-0.050, -MH / 2 + 0.02)], [0, 0.012, 0], 4), MD * 0.94, bevel=0.008, bseg=2)
with k.part("sheet_msg", "own", parent="msg") as p:
    p.sheet(0.40, 0.20, at=(0, 0, MD / 2 + 0.0015))
k.pivot("at_info", (0, 0, -MD / 2 - 0.0015), parent="msg", rot=(0, 180, 0))
with k.part("sheet_info", "own", parent="at_info") as p:
    p.sheet(0.44, 0.23)
with k.part("hook", "steel", parent="msg") as p:
    p.cyl(0.030, 0.016, (0, MH / 2 + 0.085, 0), axis="z", bevel=0.004, seg=22)
    p.cyl(0.012, 0.030, (0, MH / 2 + 0.085, 0), axis="z", bevel=0, seg=12, tone="rubber")
    p.tube([(0, MH / 2 + 0.085, 0.014), (0, MH / 2 + 0.045, 0.014), (0, MH / 2 - 0.004, 0.0)], 0.007, seg=8, samples=10)

# ---------------------------------------------------------------------------
# what the pointer meets
# ---------------------------------------------------------------------------
with k.part("hit_phone", "stand", parent="phone") as p:
    p.box((PW, PH, PD), (0, PH / 2, -0.004), r=0)
with k.part("hit_keys", "stand", parent="phone") as p:
    p.box((0.45, 0.515, 0.04), (0, 0.297, F + 0.012), r=0)
with k.part("hit_tower", "stand", parent="tower") as p:
    p.box((0.30, 1.0, 0.30), (0, 0.5, 0), r=0)
    p.box((0.50, 0.42, 0.12), (0, 1.40, 0), r=0)
with k.part("hit_desk", "stand", parent="desk") as p:
    p.box((W, H, D), (0, CY, -0.004), r=0)
with k.part("hit_steth", "stand", parent="desk") as p:
    p.box((0.13, 0.66, 0.07), (W / 2 + 0.075, 0.64, 0.0), r=0)

k.export(dist=0.14, skip=("msg", "hook"))
