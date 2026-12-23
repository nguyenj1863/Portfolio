"""
Chromaticity: a shooting gallery with an obstacle course running past it.

  blender --background --factory-startup --python assets-src/blender/stage/build_chromaticity.py

  booth (node)  > booth_shell, booth_solid, backdrop (uv), trim
                > sign          the marquee's face (uv)
                > sprocket      what the chain runs over (the scene makes the other one)
                > rear, pulley, driver, sign_back (uv), at_plan > sheet_plan (uv)   its back
                > at_cam > cam  a webcam that watches the runner, cam_led
  belt (node)   > belt_frame, belt_skin, roller (again one of two)
  still_solid   the controller's stand and its cable
  pad (node)    > pad_shell, pad_solid, pad_glass, lcd (uv), button, lens      the controller; it aims along -z
  trophy (node) > podium, numeral, cup
  link, cleat, bulb, disc, gem    single pieces the scene repeats (made to one side)
  hit_*         what the pointer meets

The numbers of the chain and the belt are repeated in src/lib/stage/scenes/chromaticity.ts.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit, fillet, rrect  # noqa: E402

k = Kit("chromaticity")


def stadium(length, r, n=14, at=(0, 0)):
    """The outline of a loop round two rollers, `length` apart."""
    x, y = at
    pts = [(x + length / 2 + r * math.sin(a), y - r * math.cos(a)) for a in (math.pi * i / n for i in range(n + 1))]
    return pts + [(x - length / 2 - r * math.sin(a), y + r * math.cos(a)) for a in (math.pi * i / n for i in range(n + 1))]


def wrapped(circles, n=48):
    """A belt pulled tight round circles (x, y, r): the hull of their outlines."""
    pts = sorted({(round(x + r * math.cos(2 * math.pi * i / n), 5), round(y + r * math.sin(2 * math.pi * i / n), 5)) for x, y, r in circles for i in range(n)})

    def half(seq):
        out = []
        for p in seq:
            while len(out) > 1 and (out[-1][0] - out[-2][0]) * (p[1] - out[-2][1]) - (out[-1][1] - out[-2][1]) * (p[0] - out[-2][0]) <= 0:
                out.pop()
            out.append(p)
        return out[:-1]

    return half(pts) + half(pts[::-1])


# ---------------------------------------------------------------------------
# the gallery
# ---------------------------------------------------------------------------
BX, BZ = -0.04, -0.46
W, H, D = 1.72, 1.42, 0.44
WX, WH, WY = 0.74, 0.80, 0.90  # the window: half its width, its height, its middle
HUB = 0.50  # how far from the middle the chain's wheels are
F, B = D / 2, -D / 2
k.pivot("booth", (BX, 0, BZ))
with k.part("booth_shell", "shell", parent="booth") as p:
    p.plate(rrect(W, H, 0.09, 6), 0.06, at=(0, H / 2, F - 0.03), bevel=0.014, bseg=2, holes=[rrect(2 * WX, WH, 0.05, 5, at=(0, WY - H / 2))[::-1]])
    p.drop(lambda c, n: n.z < -0.9 or (abs(c.x) < WX + 0.004 and abs(c.y - WY) < WH / 2 + 0.004))
    for s in (-1, 1):
        # open at the sides, so the drive can be seen
        p.plate(rrect(D - 0.06, H - 0.03, 0.02, 3), 0.036, at=(s * (W / 2 - 0.026), H / 2 - 0.004, -0.028), axis="x", bevel=0.006, bseg=1, holes=[rrect(0.24, 0.60, 0.045, 5, at=(0.0, WY - H / 2))[::-1]])
        p.drop(lambda c, n, s=s: n.x * s < -0.9)
    p.box((W - 0.10, 0.034, D - 0.07), (0, H - 0.024, -0.03), r=0.008, seg=1)
    p.drop(lambda c, n: n.y < -0.9)
    p.plate(rrect(W - 0.05, H - 0.03, 0.05, 5), 0.03, at=(0, H / 2 - 0.004, B + 0.015), bevel=0.008, bseg=1)
    p.drop(lambda c, n: n.z > 0.9)
with k.part("booth_solid", "rubber", parent="booth") as p:
    # the box inside
    for s in (-1, 1):
        p.plate(rrect(D - 0.09, WH + 0.13, 0.01, 2), 0.010, at=(s * 0.812, WY + 0.005, -0.015), axis="x", bevel=0, holes=[rrect(0.228, 0.588, 0.04, 5, at=(0.013, -0.005))[::-1]])
    p.box((1.63, 0.016, D - 0.09), (0, 0.452, -0.015), r=0)
    p.box((1.63, 0.016, D - 0.09), (0, 1.366, -0.015), r=0)
    p.box((W - 0.16, 0.05, 0.02), (0, 0.030, F + 0.002), r=0.004, seg=1)
    # what holds the two wheels of the chain
    p.box((2 * HUB + 0.02, 0.034, 0.014), (0, WY, -0.030), r=0.004, seg=1, tone="graphite")
    for s in (-1, 1):
        p.cyl(0.013, WY - 0.456, (s * HUB, (WY + 0.456) / 2, -0.030), bevel=0, seg=14, tone="steel")
        p.cyl(0.040, 0.012, (s * HUB, 0.466, -0.030), bevel=0.003, seg=20, tone="graphite")
        p.cyl(0.020, 0.09, (s * HUB, WY, 0.0), axis="z", bevel=0.003, seg=18, tone="steel")
    # the marquee on its two feet
    p.box((1.38, 0.174, 0.105), (0, H + 0.092, F - 0.075), r=0.020, seg=3)
    for s in (-1, 1):
        p.box((0.05, 0.05, 0.05), (s * 0.42, H + 0.006, F - 0.075), r=0.004, seg=1, tone="graphite")
    # speakers either side of the lower panel
    for s in (-1, 1):
        for i in range(4):
            p.box((0.012, 0.13, 0.006), (s * 0.68 + (i - 1.5) * 0.034, 0.36, F + 0.001), r=0)
with k.part("trim", "white", parent="booth") as p:
    p.plate(rrect(2 * WX + 0.036, WH + 0.036, 0.062, 6), 0.024, at=(0, WY, F - 0.004), bevel=0.006, bseg=2, holes=[rrect(2 * WX - 0.004, WH - 0.004, 0.044, 6)[::-1]])
with k.part("backdrop", "own", parent="booth") as p:
    p.sheet(1.62, 0.9346, at=(0, WY, B + 0.034))
with k.part("sign", "own", parent="booth") as p:
    p.sheet(1.31, 0.126, at=(0, H + 0.092, F - 0.0205))
k.pivot("at_back", (0, H + 0.092, F - 0.1295), parent="booth", rot=(0, 180, 0))
with k.part("sign_back", "own", parent="at_back") as p:
    p.sheet(1.31, 0.126)

CHAIN_R = 0.165
with k.part("sprocket", "steel", parent="booth", pivot=(-HUB, WY, 0.026)) as p:
    p.gear(CHAIN_R + 0.006, 22, 0.012, hole=0.19, spokes=5, depth=0.022)

# --- its back: what turns the wheels, and how the game was put together
PULL = [(-HUB, WY, 0.085), (HUB, WY, 0.085), (0.0, 1.23, 0.045)]
with k.part("rear", "rubber", parent="booth") as p:
    loop = wrapped([(x, y, r + 0.008) for x, y, r in PULL])
    inner = wrapped([(x, y, r) for x, y, r in PULL])
    p.plate(loop, 0.024, at=(0, 0, B - 0.040), bevel=0, holes=[inner[::-1]])
    # the motor, with its fins
    p.cyl(0.075, 0.09, (0, 1.23, B - 0.085), axis="z", bevel=0.010, seg=30, tone="graphite")
    for i in range(16):
        a = 2 * math.pi * i / 16
        p.box((0.010, 0.016, 0.066), (0.078 * math.cos(a), 1.23 + 0.078 * math.sin(a), B - 0.085), r=0, rot=(0, 0, math.degrees(a) + 90), tone="graphite")
    p.cyl(0.016, 0.012, (0, 1.23, B - 0.134), axis="z", bevel=0.003, seg=16, tone="steel")
    # vents and screws
    for s in (-1, 1):
        for i in range(6):
            p.box((0.010, 0.07, 0.008), (s * 0.68 + (i - 2.5) * 0.026, 1.26, B - 0.001), r=0)
    for x in (-0.78, 0.78):
        for y in (0.10, 1.34):
            p.screw(0.015, (x, y, B - 0.003), axis=(0, 0, -1), tone="steel")
    # the plate's frame
    p.plate(rrect(0.98, 0.42, 0.030, 4), 0.012, at=(0, 0.455, B - 0.002), bevel=0.003, bseg=1, tone="graphite")
for name, (x, y, r) in (("pulley", PULL[0]), ("driver", PULL[2])):
    with k.part(name, "steel", parent="booth", pivot=(x, y, B - 0.040)) as p:
        n = 5 if r > 0.06 else 3
        holes = []
        for s in range(n):
            a0, a1 = 2 * math.pi * (s + 0.13) / n, 2 * math.pi * (s + 0.87) / n
            ro, ri = r - 0.017, r * 0.34
            arc = [(ro * math.cos(a0 + (a1 - a0) * j / 8), ro * math.sin(a0 + (a1 - a0) * j / 8)) for j in range(9)]
            arc += [(ri * math.cos(a1 - 0.14 + (a0 - a1 + 0.28) * j / 4), ri * math.sin(a1 - 0.14 + (a0 - a1 + 0.28) * j / 4)) for j in range(5)]
            holes.append(arc[::-1])
        p.plate([(r * math.cos(2 * math.pi * j / 48), r * math.sin(2 * math.pi * j / 48)) for j in range(48)], 0.020, bevel=0.002, bseg=1, holes=holes if r > 0.06 else [])
        p.cyl(r * 0.24, 0.050, axis="z", bevel=0.003, seg=18, tone="graphite")
k.pivot("at_plan", (0, 0.455, B - 0.0095), parent="booth", rot=(0, 180, 0))
with k.part("sheet_plan", "own", parent="at_plan") as p:
    p.sheet(0.95, 0.39)

# --- a webcam on a bent arm, which keeps its eye on the runner
with k.part("cam_arm", "graphite", parent="booth") as p:
    p.box((0.030, 0.10, 0.07), (W / 2 + 0.004, 0.62, 0.09), r=0.006, seg=1)
    p.tube([(W / 2 + 0.015, 0.63, 0.09), (W / 2 + 0.07, 0.64, 0.10), (W / 2 + 0.10, 0.70, 0.14), (W / 2 + 0.085, 0.775, 0.17)], 0.0085, seg=9, samples=26, tone="steel")
k.pivot("at_cam", (W / 2 + 0.085, 0.80, 0.175), parent="booth")
with k.part("cam", "white", parent="at_cam") as p:
    # it looks along +z
    p.box((0.150, 0.066, 0.050), (0, 0.012, 0), r=0.024, seg=4)
    p.cyl(0.027, 0.018, (0, 0.012, 0.028), axis="z", bevel=0.003, seg=26, tone="rubber")
    p.ring(0.0265, 0.0035, (0, 0.012, 0.037), axis="z", seg=26, rseg=6, tone="steel")
    p.ball(0.015, (0, 0.012, 0.031), seg=16, tone="graphite")
    p.ball(0.018, (0, -0.026, 0), seg=14, tone="rubber")
with k.part("cam_led", "green", parent="at_cam", pivot=(0.050, 0.012, 0.0245)) as p:
    p.ball(0.0065, seg=10, squash=(1, 1, 0.6))

# ---------------------------------------------------------------------------
# the obstacle course
# ---------------------------------------------------------------------------
LX, LR, TOP, LZ = 0.74, 0.055, 0.25, 0.13
AY = TOP - LR
k.pivot("belt", (BX, 0, 0.02))
with k.part("belt_frame", "graphite", parent="belt") as p:
    for s in (-1, 1):
        p.plate(rrect(2 * LX + 0.07, 0.066, 0.033, 8), 0.016, at=(0, AY, s * (LZ + 0.014)), bevel=0.004, bseg=1, tone="steel")
        for x in (-LX, LX):
            p.cyl(0.018, 0.012, (x, AY, s * (LZ + 0.026)), axis="z", bevel=0.002, seg=16)
        for x in (-0.56, 0.0, 0.56):
            p.box((0.034, AY - 0.02, 0.016), (x, (AY - 0.02) / 2 + 0.01, s * (LZ + 0.014)), r=0.003, seg=1)
            p.box((0.075, 0.016, 0.055), (x, 0.008, s * (LZ + 0.014)), r=0.004, seg=1)
with k.part("belt_skin", "rubber", parent="belt") as p:
    p.plate(stadium(2 * LX, LR, 12, at=(0, AY)), 2 * LZ, bevel=0, holes=[stadium(2 * LX, LR - 0.007, 12, at=(0, AY))[::-1]])
with k.part("roller", "steel", parent="belt", pivot=(-LX, AY, 0)) as p:
    p.cyl(LR - 0.010, 2 * LZ - 0.006, axis="z", bevel=0.003, seg=24)
    for j in range(4):
        a = math.pi * j / 2
        p.box((0.012, 0.012, 2 * LZ + 0.004), (0.026 * math.cos(a), 0.026 * math.sin(a), 0), r=0, tone="graphite")

# ---------------------------------------------------------------------------
# the controller: an ESP32, a motion sensor, a screen and a button in one hand
# ---------------------------------------------------------------------------
CX, CY, CZ = 0.80, 0.20, 0.56
with k.part("still_solid", "rubber") as p:
    p.cyl(0.125, 0.022, (CX, 0.011, CZ), bevel=0.006, seg=44)
    p.ring(0.118, 0.004, (CX, 0.022, CZ), seg=44, rseg=6, tone="steel")
    p.cyl(0.017, 0.15, (CX, 0.095, CZ), bevel=0.002, seg=18, tone="steel")
    p.cyl(0.028, 0.030, (CX, 0.165, CZ), bevel=0.005, seg=22, tone="graphite")
    p.cyl(0.012, 0.035, (CX + 0.035, 0.165, CZ), axis="x", bevel=0.003, seg=14, tone="graphite")
    p.ball(0.026, (CX, 0.192, CZ), seg=18, tone="steel")
    # the cable to the gallery, lying in a loop
    p.tube([(CX + 0.02, 0.15, CZ + 0.02), (CX + 0.09, 0.09, CZ + 0.03), (CX + 0.17, 0.012, CZ - 0.03), (CX + 0.20, 0.0095, CZ - 0.20), (CX + 0.10, 0.0095, CZ - 0.30), (CX + 0.03, 0.0095, CZ - 0.22), (CX + 0.12, 0.018, CZ - 0.17), (CX + 0.21, 0.0095, CZ - 0.36), (CX + 0.17, 0.0095, CZ - 0.62), (CX + 0.09, 0.03, CZ - 0.76), (CX + 0.085, 0.07, CZ - 0.83)], 0.0085, seg=8, samples=96)
    p.box((0.05, 0.07, 0.03), (CX + 0.085, 0.09, CZ - 0.83), r=0.006, seg=1, tone="graphite")

k.pivot("pad", (CX, CY, CZ))
with k.part("pad_shell", "fine", parent="pad") as p:
    p.box((0.29, 0.088, 0.43), (0, 0.278, -0.03), r=0.034, seg=5)
    p.drop(lambda c, n: n.y > 0.9 and abs(c.x) < 0.12)
with k.part("pad_solid", "rubber", parent="pad") as p:
    # the grip
    p.box((0.080, 0.25, 0.112), (0, 0.125, 0.018), r=0.032, seg=4, rot=(-7, 0, 0))
    for i in range(4):
        p.box((0.050, 0.010, 0.010), (0, 0.085 + i * 0.033, -0.044 - i * 0.0042), r=0.004, seg=1, tone="graphite")
    p.cyl(0.036, 0.014, (0, 0.006, 0.033), bevel=0.003, seg=22, tone="steel")
    # a seam, a deck for the board, a frame for the cover
    p.box((0.294, 0.008, 0.434), (0, 0.276, -0.03), r=0.003, seg=1)
    p.plate(rrect(0.258, 0.262, 0.026, 5), 0.010, at=(0, 0.322, -0.098), axis="y", bevel=0.002, bseg=1)
    # the board and what is on it
    y = 0.3285
    p.box((0.226, 0.006, 0.230), (0, y, -0.098), r=0, tone=("green", 0.62))
    p.box((0.088, 0.005, 0.128), (-0.052, y + 0.0055, -0.108), r=0)
    p.box((0.072, 0.012, 0.082), (-0.052, y + 0.013, -0.090), r=0.002, seg=1, tone="steel")
    for i in range(5):
        p.box((0.010 if i % 2 else 0.056, 0.002, 0.005), (-0.052 + (0.023 if i % 4 == 1 else -0.023 if i % 4 == 3 else 0), y + 0.009, -0.143 - i * 0.0058), r=0, tone="white")
    for s in (-1, 1):
        for i in range(9):
            p.box((0.007, 0.009, 0.007), (-0.052 + s * 0.050, y + 0.007, -0.158 + i * 0.0145), r=0, tone="steel")
    # the motion sensor on a small board of its own
    p.box((0.066, 0.005, 0.078), (0.060, y + 0.0055, -0.148), r=0, tone=("matcha", 0.9))
    p.box((0.026, 0.008, 0.026), (0.060, y + 0.012, -0.142), r=0.001, seg=1)
    for i in range(6):
        p.box((0.006, 0.010, 0.006), (0.034 + i * 0.0104, y + 0.009, -0.180), r=0, tone="steel")
    p.cyl(0.011, 0.020, (0.040, y + 0.012, -0.060), bevel=0.002, seg=16, tone="steel")
    p.cyl(0.011, 0.020, (0.068, y + 0.012, -0.060), bevel=0.002, seg=16, tone="steel")
    p.box((0.020, 0.006, 0.030), (0.090, y + 0.006, -0.100), r=0.001, seg=1)
    # wires from board to board
    for i, tone in enumerate(("white", "steel", "green", "white")):
        x = 0.036 + i * 0.0104
        p.tube([(x, y + 0.012, -0.183), (x - 0.014, y + 0.034, -0.196 - i * 0.003), (-0.045 + i * 0.012, y + 0.036 - i * 0.002, -0.190 + i * 0.004), (-0.003, y + 0.012, -0.156 + i * 0.0145)], 0.0032, seg=6, samples=22, tone=tone)
    for i, tone in enumerate(("white", "green", "steel")):
        p.tube([(-0.003, y + 0.010, -0.085 + i * 0.0145), (0.012 + i * 0.006, y + 0.030, -0.045 + i * 0.004), (0.004 + i * 0.012, y + 0.030, 0.010), (0.0 + i * 0.012, y + 0.020, 0.048)], 0.0032, seg=6, samples=20, tone=tone)
    # the screen's housing, leaning toward whoever holds it
    p.box((0.262, 0.128, 0.046), (0, 0.352, 0.098), r=0.014, seg=3, rot=(-38, 0, 0))
    # the nose
    p.cyl(0.066, 0.040, (0, 0.280, -0.250), axis="z", bevel=0.006, seg=36)
    p.ring(0.060, 0.006, (0, 0.280, -0.271), axis="z", seg=40, rseg=8, tone="steel")
    p.cyl(0.040, 0.006, (0, 0.268, 0.187), axis="z", bevel=0.001, seg=30, tone="graphite")
    for s in (-1, 1):
        for z in (-0.19, 0.13):
            p.screw(0.010, (s * 0.1465, 0.262, z), axis=(s, 0, 0), tone="steel")
        for i in range(5):
            p.box((0.006, 0.030, 0.007), (s * 0.1455, 0.280, -0.07 + i * 0.019), r=0)
with k.part("pad_glass", "glass", parent="pad") as p:
    p.box((0.250, 0.056, 0.254), (0, 0.353, -0.098), r=0.020, seg=4)
    p.drop(lambda c, n: n.y < -0.9)
k.pivot("at_lcd", (0, 0.352, 0.098), parent="pad", rot=(-38, 0, 0))
with k.part("lcd", "own", parent="at_lcd") as p:
    p.sheet(0.226, 0.094, at=(0, 0.0, 0.0245))
with k.part("button", "green", parent="pad", pivot=(0, 0.268, 0.190)) as p:
    p.lathe([(0.030, 0.0), (0.030, 0.010), (0.026, 0.016), (0.012, 0.019), (0.0, 0.0195)], axis="z", seg=30)
with k.part("lens", "green", parent="pad", pivot=(0, 0.280, -0.262)) as p:
    p.lathe([(0.053, 0.0), (0.046, 0.012), (0.028, 0.020), (0.0, 0.023)], axis=(0, 0, -1), seg=36)

# ---------------------------------------------------------------------------
# third place
# ---------------------------------------------------------------------------
k.pivot("trophy", (-0.93, 0, 0.42), rot=(0, 14, 0))
with k.part("podium", "mid", parent="trophy") as p:
    p.box((0.30, 0.215, 0.27), (0, 0.1075, 0), r=0.018, seg=3)
    p.drop(lambda c, n: n.y < -0.9)
with k.part("podium_solid", "white", parent="trophy") as p:
    p.box((0.32, 0.026, 0.29), (0, 0.222, 0), r=0.008, seg=2)
    for s in (0, 180):
        a = math.radians(s)
        p.text("3", 0.19, 0.014, at=(0, 0.112, 0.140 * math.cos(a)), rot=(0, s, 0), res=4)
with k.part("cup", "own", parent="trophy", pivot=(0, 0.236, 0)) as p:
    p.lathe([(0.0, 0.0), (0.072, 0.0), (0.074, 0.010), (0.062, 0.020), (0.040, 0.026), (0.020, 0.040), (0.015, 0.066), (0.024, 0.084), (0.022, 0.090), (0.032, 0.100), (0.066, 0.122), (0.086, 0.162), (0.092, 0.215), (0.096, 0.240), (0.101, 0.246), (0.098, 0.252), (0.090, 0.250), (0.084, 0.215), (0.076, 0.165), (0.054, 0.130), (0.0, 0.120)], seg=48)
    for s in (-1, 1):
        p.tube([(s * 0.090, 0.226, 0), (s * 0.128, 0.236, 0), (s * 0.150, 0.200, 0), (s * 0.128, 0.156, 0), (s * 0.076, 0.140, 0)], 0.0090, seg=9, samples=30)
    # a star on both sides
    star = [((0.031 if i % 2 == 0 else 0.0135) * math.sin(math.pi * i / 5), (0.031 if i % 2 == 0 else 0.0135) * math.cos(math.pi * i / 5)) for i in range(10)]
    for s in (0, 180):
        a = math.radians(s)
        p.plate(star[::-1], 0.012, at=(0, 0.192, 0.090 * math.cos(a)), rot=(-8 if s == 0 else 8, s, 0), bevel=0.002, bseg=1)

# ---------------------------------------------------------------------------
# single pieces, off to one side so that nothing darkens them
# ---------------------------------------------------------------------------
with k.part("link", "steel", pivot=(-3, 0.5, 0)) as p:
    p.plate(rrect(0.040, 0.017, 0.0084, 4), 0.004, at=(0, 0, 0.006), bevel=0)
    p.plate(rrect(0.040, 0.017, 0.0084, 4), 0.004, at=(0, 0, -0.006), bevel=0)
    p.cyl(0.0055, 0.018, (0.012, 0, 0), axis="z", bevel=0, seg=8, tone="graphite")
    p.cyl(0.0055, 0.018, (-0.012, 0, 0), axis="z", bevel=0, seg=8, tone="graphite")
with k.part("cleat", "graphite", pivot=(-3, 1.0, 0)) as p:
    p.box((0.014, 0.006, 2 * LZ - 0.02), (0, 0.002, 0), r=0)
with k.part("bulb", "white", pivot=(-3, 1.5, 0)) as p:
    p.cyl(0.021, 0.008, (0, 0, 0.002), axis="z", bevel=0.002, seg=16, bseg=1, tone="graphite")
    p.ball(0.0145, (0, 0, 0.010), seg=12)
with k.part("disc", "white", pivot=(-3, 2.0, 0)) as p:
    # it hangs from a pin at its middle; the pin goes through to the chain
    p.cyl(0.074, 0.014, axis="z", bevel=0.003, seg=40, bseg=1)
    for s in (1, -1):
        p.cyl(0.057, 0.003, (0, 0, s * 0.0078), axis="z", bevel=0, seg=36, tone="rubber")
        p.cyl(0.039, 0.003, (0, 0, s * 0.0092), axis="z", bevel=0, seg=30)
        p.cyl(0.020, 0.004, (0, 0, s * 0.0106), axis="z", bevel=0, seg=22, tone="green" if s > 0 else "graphite")
with k.part("gem", "own", pivot=(-3, 2.5, 0), smooth=5) as p:
    p.lathe([(0.0, -0.094), (0.066, 0.020), (0.046, 0.062), (0.0, 0.070)], seg=6)

# ---------------------------------------------------------------------------
# what the pointer meets
# ---------------------------------------------------------------------------
with k.part("hit_gallery", "stand", parent="booth") as p:
    p.box((1.58, 0.92, 0.30), (0, WY, 0.060), r=0)
with k.part("hit_belt", "stand", parent="belt") as p:
    p.box((1.62, 0.22, 0.32), (0, 0.17, 0), r=0)
with k.part("hit_pad", "stand", parent="pad") as p:
    p.box((0.29, 0.17, 0.44), (0, 0.31, -0.04), r=0)
    p.box((0.10, 0.24, 0.13), (0, 0.12, 0.018), r=0)
with k.part("hit_trophy", "stand", parent="trophy") as p:
    p.box((0.32, 0.50, 0.29), (0, 0.25, 0), r=0)

k.export(dist=0.14, skip=("cam", "cam_led", "pad_shell", "pad_solid", "button", "lens"))
