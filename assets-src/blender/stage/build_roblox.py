"""
Roblox: an obstacle course that goes round a small concert stage.

  blender --background --factory-startup --python assets-src/blender/stage/build_roblox.py

Thirteen floating platforms ride round the stage like marks on a record, and a
small block figure with headphones runs on the spot at the front. Every green
checkpoint it reaches wakes another part of the band; after a whole lap it
jumps up and plays the guitar.

  still_*                       the stage: deck, scaffold, trusses, stands
  slab_i                        the platforms, modelled at the front of the ring (pivot: the ring's middle, on
                                top of the platform) far to the side, so that their shading is their own
  spawn, hurdle, pole_i, flag_i, post, bar, cone_5, crumb_*, key_*
                                what is on them (children of their slab; crumbs and keys have pivots of their own)
  fig > leg_l/r, torso, arm_l/r, head
                                every limb is a part, because it comes apart
  cones                         the speakers' (they move together, along z)
  kick, tom_*, snare, cym_*     drums that shake (pivot: middle), stick_l/r (pivot: the hand's end)
  keyboard, keys_pic, guitar    what is played
  can_0..3                      the lights (pivot: where they hang)
  screen, tour, drumhead        pictures (uv): the wall's front, its back, the bass drum

Everything that happens is in src/lib/stage/scenes/roblox.ts, which knows the
platforms by the same table.
"""
import math
import os
import sys
from contextlib import contextmanager

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit, fillet, rrect  # noqa: E402

R0, R1, RM = 0.865, 1.095, 0.98
T = 0.045
# width in degrees, and what is on it
PLATS = [(26, "spawn"), (13, ""), (32, "hurdle"), (18, "check"), (14, "bob"), (14, "speaker"), (15, ""), (18, "check"), (32, "spinner"), (12, ""), (18, "check"), (14, "crumble"), (16, "keys")]
AHEAD = 2.0  # obstacles stand this many degrees past the middle

DY, DZ = 0.56, -0.08  # the deck's top and middle

k = Kit("roblox")
STILL = {look: k.part(f"still_{look}", look) for look in ("mid", "dark", "steel", "graphite", "rubber", "white", "green")}


@contextmanager
def still(look):
    yield STILL[look]


def spot(deg, r=RM):
    a = math.radians(deg)
    return r * math.sin(a), r * math.cos(a)


def sector(deg, r0=R0, r1=R1, c=0.022, at=0.0):
    """The outline of a piece of the ring, for plates extruded along y."""
    a = math.radians(deg) / 2
    b = math.radians(at)
    n = max(3, int(deg / 3))
    out = [(r1, -a + 2 * a * i / n) for i in range(n + 1)] + [(r0, a - 2 * a * i / n) for i in range(n + 1)]
    pts = [(r * math.sin(t + b), -r * math.cos(t + b)) for r, t in out]
    rad = [0] * len(pts)
    for i in (0, n, n + 1, 2 * n + 1):
        rad[i] = c
    return fillet(pts, rad, 4)


# ---------------------------------------------------------------------------
# the ring
# ---------------------------------------------------------------------------
for i, (w, kind) in enumerate(PLATS):
    far = (4 + i * 1.6, 0.5, 0)
    if kind == "speaker":
        with k.part(f"slab_{i}", "dark", pivot=far) as p:
            p.plate(sector(w), 0.075, at=(0, -0.0375, 0), axis="y", bevel=0.009)
        with k.part("speaker_rim", "steel", parent=f"slab_{i}") as p:
            p.ring(0.094, 0.0075, at=(0, 0.002, RM), seg=44, rseg=8)
        with k.part("cone_5", "rubber", pivot=(0, 0.0, RM), parent=f"slab_{i}") as p:
            p.lathe([(0.0, 0.012), (0.03, 0.009), (0.034, -0.004), (0.074, 0.006), (0.082, 0.010), (0.090, 0.003), (0.09, -0.006), (0.0, -0.006)], seg=40)
    elif kind == "crumble":
        with k.part(f"slab_{i}", "stand", pivot=far) as p:
            p.box((0.02, 0.02, 0.02), (0, -0.06, RM), r=0)
        for j in range(4):
            q = w / 4
            at = -w / 2 + q * (j + 0.5)
            x, z = spot(at)
            with k.part(f"crumb_{j}", "mid", pivot=(x, 0, z), parent=f"slab_{i}") as p:
                p.plate([(a - x, b + z) for a, b in sector(q - 0.35, R0 + 0.004 * (j % 2), R1 - 0.006 * ((j + 1) % 2), 0.008, at)], T, at=(0, -T / 2, 0), axis="y", bevel=0.006)
    elif kind == "keys":
        with k.part(f"slab_{i}", "rubber", pivot=far) as p:
            p.plate(sector(w), 0.03, at=(0, -0.035, 0), axis="y", bevel=0.006)
            q = w / 6
            for j in (1, 2, 4, 5):
                p.plate(sector(1.5, R0 + 0.004, R0 + 0.13, 0.004, -w / 2 + q * j), 0.022, at=(0, 0.006, 0), axis="y", bevel=0.003, bseg=1)
        for j in range(6):
            at = -w / 2 + q * (j + 0.5)
            x, z = spot(at, R0)
            with k.part(f"key_{j}", "white", pivot=(x, -0.004, z), parent=f"slab_{i}") as p:
                p.plate([(a - x, b + z) for a, b in sector(q - 0.22, R0 + 0.002, R1 - 0.002, 0.005, at)], 0.024, at=(0, -0.008, 0), axis="y", bevel=0.003, bseg=1)
    else:
        with k.part(f"slab_{i}", "shell", pivot=far) as p:
            p.plate(sector(w), T, at=(0, -T / 2, 0), axis="y", bevel=0.009)
    if kind == "spawn":
        with k.part("spawn", "green", parent=f"slab_{i}") as p:
            p.lathe([(0.066, 0.0), (0.066, 0.005), (0.085, 0.005), (0.085, 0.0)], at=(0, 0, RM), seg=44)
            for j in range(4):
                a = math.radians(45 + 90 * j)
                p.box((0.03, 0.005, 0.012), (0.105 * math.cos(a), 0.0025, RM + 0.105 * math.sin(a) * 0.86), r=0, rot=(0, -math.degrees(a), 0))
    if kind == "hurdle":
        x, z = spot(AHEAD)
        with k.part("hurdle", "white", pivot=(x, 0, z), parent=f"slab_{i}") as p:
            p.box((0.066, 0.088, 0.205), (0, 0.04, 0), r=0.007, seg=2)
            for s in (-1, 1):
                for j in range(3):
                    # stripes on the ends, and on the faces a runner comes up against
                    p.plate([(-0.0335, -0.012), (0.0335, 0.012), (0.0335, 0.026), (-0.0335, 0.002)], 0.003, at=(0, 0.012 + j * 0.029, s * 0.1025), bevel=0, tone="rubber")
                    a = -0.094 + j * 0.06
                    p.plate([(a, 0.003), (a + 0.03, 0.003), (a + 0.066, 0.077), (a + 0.036, 0.077)], 0.003, at=(s * 0.033, 0, 0), axis="x", bevel=0, tone="rubber")
    if kind == "check":
        x, z = spot(-w / 2 + 4.6, R0 + 0.026)
        with k.part(f"pole_{i}", "steel", parent=f"slab_{i}") as p:
            p.cyl(0.0062, 0.36, (x, 0.18, z), bevel=0.001, seg=10)
            p.cyl(0.02, 0.012, (x, 0.006, z), bevel=0.003, seg=18, bseg=1)
            p.ball(0.0105, (x, 0.364, z), seg=12)
            p.plate(sector(1.6, R0 + 0.03, R1 - 0.02, 0.002, -w / 2 + 2.4), 0.004, at=(0, 0.001, 0), axis="y", bevel=0, tone="green")
        with k.part(f"flag_{i}", "green", pivot=(x, 0.305, z), parent=f"slab_{i}") as p:
            p.sheet(0.135, 0.09, at=(0.0735, 0, 0), nx=8, ny=1, bend=lambda u, v, x, y: (x, y, 0.012 * math.sin(u * 6.0) * u), thick=0.004)
    if kind == "spinner":
        x, z = spot(AHEAD)
        with k.part("post", "steel", parent=f"slab_{i}") as p:
            p.cyl(0.021, 0.05, (x, 0.024, z), bevel=0.004, seg=22)
        with k.part("bar", "white", pivot=(x, 0.062, z), parent=f"slab_{i}") as p:
            p.cyl(0.0185, 0.29, (0, 0, 0), axis="x", bevel=0.006, seg=18)
            for j in range(-3, 4):
                p.cyl(0.0193, 0.019, (j * 0.041, 0, 0), axis="x", bevel=0, seg=18, tone="rubber")
            p.cyl(0.026, 0.03, (0, 0, 0), bevel=0.004, seg=20, bseg=1, tone="rubber")

# ---------------------------------------------------------------------------
# the stage
# ---------------------------------------------------------------------------
W, D = 1.14, 0.70
with still("mid") as p:
    p.plate(rrect(W, D, 0.03, 4), 0.05, at=(0, DY - 0.025, DZ), axis="y", bevel=0.007)
with still("green") as p:
    # a line of light along the edge
    p.box((W - 0.06, 0.008, 0.006), (0, DY - 0.036, DZ + D / 2 + 0.001), r=0)
    for s in (-1, 1):
        p.box((0.006, 0.008, D - 0.06), (s * (W / 2 + 0.001), DY - 0.036, DZ), r=0)
with still("graphite") as p:
    xs, zs = (-0.52, 0.0, 0.52), (DZ - 0.29, DZ + 0.29)
    for z in zs:
        for x in xs:
            p.cyl(0.0125, DY - 0.05, (x, (DY - 0.05) / 2, z), bevel=0, seg=10)
            p.cyl(0.026, 0.01, (x, 0.005, z), bevel=0, seg=14)
        for a, b in ((-0.52, 0.0), (0.0, 0.52)):
            p.tube([(a, 0.05, z), (b, DY - 0.08, z)], 0.0065, seg=6, smooth=False)
            p.tube([(a, DY - 0.08, z), (b, 0.05, z)], 0.0065, seg=6, smooth=False)
        p.cyl(0.0085, 1.04, (0, 0.13, z), axis="x", bevel=0, seg=8)
    # two towers and what hangs between them
    TX, TZ, TY = 0.585, DZ - 0.325, 1.50
    for s in (-1, 1):
        for dx in (-0.026, 0.026):
            p.cyl(0.0078, TY - DY + 0.04, (s * TX + dx, (DY - 0.04 + TY) / 2, TZ), bevel=0, seg=8)
        n = 11
        zig = [(s * TX + (0.026 if i % 2 else -0.026), DY + (TY - DY) * i / n, TZ) for i in range(n + 1)]
        for a, b in zip(zig, zig[1:]):
            p.tube([a, b], 0.0048, seg=5, smooth=False)
    for y in (TY, TY - 0.058):
        p.cyl(0.0078, 2 * TX + 0.06, (0, y, TZ), axis="x", bevel=0, seg=8)
    n = 20
    zig = [(-TX + 2 * TX * i / n, TY - (0.058 if i % 2 else 0), TZ) for i in range(n + 1)]
    for a, b in zip(zig, zig[1:]):
        p.tube([a, b], 0.0048, seg=5, smooth=False)
    # the screen's edge
    p.plate(rrect(0.86, 0.35, 0.012, 3), 0.026, at=(0, 1.21, TZ + 0.024), bevel=0.004, holes=[rrect(0.826, 0.316, 0.004, 2)[::-1]], bseg=1)
with still("rubber") as p:
    p.box((0.83, 0.32, 0.012), (0, 1.21, TZ + 0.022), r=0)
    # its cables, and what is on the speakers' backs
    for x, dx in ((-0.31, -0.05), (0.25, 0.09)):
        p.tube([(x, 1.06, TZ + 0.012), (x + dx * 0.1, 0.9, TZ + 0.004), (x + dx, 0.7, TZ + 0.012), (x + dx * 1.2, DY + 0.01, TZ + 0.03)], 0.0065, seg=6)
    for s in (-1, 1):
        p.plate(rrect(0.10, 0.07, 0.008, 2), 0.008, at=(s * 0.685, DY + 0.30, DZ - 0.042), bevel=0.002, bseg=1)
        for y in (0.05, 0.17):
            p.box((0.09, 0.02, 0.022), (s * 0.685, DY + y, DZ - 0.05), r=0.004, seg=1)
with k.part("screen", "own") as p:
    p.sheet(0.826, 0.316, at=(0, 1.21, TZ + 0.0285))
with k.part("tour", "own") as p:
    p.sheet(0.826, 0.316, at=(0, 1.21, TZ + 0.0145), rot=(0, 180, 0))

for i in range(4):
    x = -0.405 + 0.27 * i
    with k.part(f"can_{i}", "graphite", pivot=(x, TY - 0.075, TZ + 0.045)) as p:
        p.lathe([(0.0, 0.028), (0.022, 0.026), (0.03, 0.01), (0.033, -0.055), (0.029, -0.055), (0.026, -0.02), (0.0, -0.018)], seg=20)
    with still("graphite") as p:
        p.box((0.01, 0.05, 0.01), (x, TY - 0.05, TZ + 0.022), r=0)

# speakers left and right
for s in (-1, 1):
    cx, cz = s * 0.685, DZ + 0.06
    with still("dark") as p:
        p.box((0.205, 0.62, 0.20), (cx, DY + 0.19, cz), r=0.014, seg=2)
    with still("graphite") as p:
        for z in (cz - 0.07, cz + 0.07):
            p.cyl(0.0125, DY - 0.12, (cx, (DY - 0.12) / 2, z), bevel=0, seg=10)
            p.cyl(0.024, 0.01, (cx, 0.005, z), bevel=0, seg=14)
    with still("steel") as p:
        for y in (DY + 0.0, DY + 0.19):
            p.ring(0.083, 0.006, at=(cx, y, cz + 0.101), axis="z", seg=36, rseg=7)
    with still("rubber") as p:
        # the horn above them
        p.plate(rrect(0.13, 0.075, 0.012, 3), 0.014, at=(cx, DY + 0.375, cz + 0.098), bevel=0.003, bseg=1)
    with still("steel") as p:
        p.box((0.095, 0.006, 0.012), (cx, DY + 0.375, cz + 0.107), r=0)
        p.box((0.006, 0.045, 0.012), (cx, DY + 0.375, cz + 0.107), r=0)

AX, AZ = -0.415, DZ - 0.19
with k.part("cones", "graphite") as p:
    for s in (-1, 1):
        for y in (DY + 0.0, DY + 0.19):
            p.lathe([(0.0, 0.010), (0.024, 0.007), (0.029, -0.012), (0.064, 0.006), (0.071, 0.010), (0.078, 0.004), (0.078, -0.002), (0.0, -0.002)], at=(s * 0.685, y, DZ + 0.16), axis="z", seg=36)
    p.lathe([(0.0, 0.007), (0.02, 0.005), (0.025, -0.006), (0.058, 0.004), (0.069, 0.002), (0.069, -0.003), (0.0, -0.003)], at=(AX, DY + 0.105, AZ + 0.066), axis="z", seg=30)

# the drums, at the back
KX, KZ = 0.0, DZ - 0.15
with k.part("kick", "white", pivot=(KX, DY + 0.135, KZ)) as p:
    p.lathe([(0.0, 0.060), (0.04, 0.060), (0.08, 0.060), (0.116, 0.060), (0.124, 0.056), (0.124, -0.062), (0.118, -0.066), (0.0, -0.066)], axis="z", seg=46)
    for z in (-0.06, 0.06):
        p.ring(0.1255, 0.007, at=(0, 0, z), axis="z", seg=46, rseg=6, tone="rubber")
with k.part("drumhead", "own", parent="kick") as p:
    p.sheet(0.226, 0.226, at=(0, 0, 0.067), nx=6, ny=6)
DRUMS = [("tom_l", (-0.075, DY + 0.325, KZ - 0.005), 0.058, 0.068, 16), ("tom_r", (0.075, DY + 0.325, KZ - 0.005), 0.058, 0.068, 16), ("snare", (-0.205, DY + 0.215, KZ + 0.02), 0.064, 0.048, 6), ("floor", (0.215, DY + 0.155, KZ + 0.01), 0.074, 0.13, 4)]
for name, at, r, h, tilt in DRUMS:
    with k.part(name, "green" if name != "snare" else "steel", pivot=at) as p:
        p.cyl(r, h, (0, 0, 0), bevel=0.004, seg=30, rot=(tilt, 0, 0), bseg=1)
        p.cyl(r * 0.99, 0.008, (0, h / 2 * math.cos(math.radians(tilt)), h / 2 * math.sin(math.radians(tilt))), bevel=0.002, seg=30, rot=(tilt, 0, 0), bseg=1, tone="white")
with still("steel") as p:
    p.tube([(0, DY + 0.25, KZ), (0, DY + 0.33, KZ)], 0.0095, seg=8, smooth=False)
    p.tube([(-0.05, DY + 0.32, KZ), (0.05, DY + 0.32, KZ)], 0.0065, seg=6, smooth=False)
    for at, top in (((-0.205, KZ + 0.02), 0.19), ((-0.315, KZ - 0.02), 0.315), ((-0.15, KZ - 0.085), 0.47), ((0.20, KZ - 0.095), 0.50)):
        x, z = at
        p.cyl(0.0058, top - 0.03, (x, DY + (top + 0.03) / 2, z), bevel=0, seg=8)
        for a in (20, 140, 260):
            p.tube([(x, DY + 0.07, z), (x + 0.055 * math.cos(math.radians(a)), DY + 0.004, z + 0.055 * math.sin(math.radians(a)))], 0.0045, seg=5, smooth=False)
    for a in (30, 150, 270):
        p.cyl(0.005, 0.09, (0.215 + 0.066 * math.cos(math.radians(a)), DY + 0.045, KZ + 0.01 + 0.066 * math.sin(math.radians(a))), bevel=0, seg=6)
for name, at, r in (("cym_hat", (-0.315, DY + 0.318, KZ - 0.02), 0.062), ("cym_l", (-0.15, DY + 0.475, KZ - 0.085), 0.088), ("cym_r", (0.20, DY + 0.505, KZ - 0.095), 0.098)):
    with k.part(name, "steel", pivot=at) as p:
        prof = [(0.0, 0.014), (0.012, 0.0125), (0.022, 0.006), (r, -0.006), (r, -0.0075), (0.02, 0.003), (0.0, 0.004)]
        p.lathe(prof, seg=34)
        if name == "cym_hat":
            p.lathe([(0.0, -0.008), (0.02, -0.01), (r, -0.0015 - 0.012), (r, -0.0155), (0.0, -0.016)], seg=34)
for s, n in ((-1, "l"), (1, "r")):
    with k.part(f"stick_{n}", "white", pivot=(s * 0.06, DY + 0.47, KZ - 0.02)) as p:
        p.tube([(0, 0, 0), (0, 0, 0.165)], 0.0062, seg=8, smooth=False)
        p.ball(0.0095, (0, 0, 0.168), seg=10)

# an amplifier, a keyboard, a guitar, and something to sing into
with still("rubber") as p:
    p.box((0.225, 0.20, 0.13), (AX, DY + 0.105, AZ), r=0.012, seg=2)
    p.box((0.215, 0.068, 0.105), (AX, DY + 0.243, AZ), r=0.01, seg=2)
with still("steel") as p:
    p.box((0.185, 0.034, 0.004), (AX, DY + 0.243, AZ + 0.0535), r=0)
    p.ring(0.075, 0.0045, at=(AX, DY + 0.105, AZ + 0.066), axis="z", seg=34, rseg=6)
with still("rubber") as p:
    for j in range(5):
        p.cyl(0.0075, 0.012, (AX - 0.065 + j * 0.026, DY + 0.243, AZ + 0.058), axis="z", bevel=0, seg=10)
with still("green") as p:
    p.cyl(0.0068, 0.008, (AX + 0.075, DY + 0.243, AZ + 0.057), axis="z", bevel=0, seg=12)

PX, PZ = 0.385, DZ + 0.045
k.pivot("keyboard", (PX, DY + 0.235, PZ), rot=(9, -14, 0))
with k.part("keyboard_body", "rubber", parent="keyboard") as p:
    p.box((0.35, 0.034, 0.125), (0, 0, 0), r=0.008, seg=2)
with k.part("keys_pic", "own", parent="keyboard") as p:
    p.sheet(0.325, 0.066, at=(0, 0.0178, 0.024), rot=(-90, 0, 0))
with still("steel") as p:
    for s in (-1, 1):
        p.tube([(PX - s * 0.11, DY + 0.006, PZ + 0.045 * s), (PX + s * 0.11, DY + 0.215, PZ - 0.02 * s)], 0.0068, seg=7, smooth=False)
    p.cyl(0.0068, 0.10, (PX - 0.11, DY + 0.006, PZ), axis="z", bevel=0, seg=7)
    p.cyl(0.0068, 0.10, (PX + 0.11, DY + 0.006, PZ), axis="z", bevel=0, seg=7)
    # the microphone
    p.cyl(0.044, 0.012, (0.115, DY + 0.006, DZ + 0.255), bevel=0.003, seg=24, bseg=1)
    p.cyl(0.0058, 0.25, (0.115, DY + 0.13, DZ + 0.255), bevel=0, seg=8)
    p.tube([(0.115, DY + 0.25, DZ + 0.255), (0.05, DY + 0.268, DZ + 0.25)], 0.0048, seg=6, smooth=False)
    p.ball(0.0175, (0.036, DY + 0.272, DZ + 0.249), seg=14)
with still("rubber") as p:
    p.tube([(0.055, DY + 0.267, DZ + 0.25), (0.034, DY + 0.273, DZ + 0.249)], 0.0125, seg=10, smooth=False)
    # the guitar's stand
    for s in (-1, 1):
        p.tube([(-0.20, DY + 0.14, DZ + 0.115), (-0.20 + s * 0.055, DY + 0.005, DZ + 0.165)], 0.0055, seg=6, smooth=False)
    p.tube([(-0.20, DY + 0.14, DZ + 0.115), (-0.20, DY + 0.005, DZ + 0.06)], 0.0055, seg=6, smooth=False)
    # wedges at the edge of the stage
    for s in (-1, 1):
        p.plate(fillet([(0.0, 0.0), (0.095, 0.0), (0.095, 0.03), (0.03, 0.082), (0.0, 0.082)], 0.006, 2), 0.15, at=(s * 0.40, DY, DZ + 0.235), axis="x", bevel=0.004, bseg=1, rot=(0, 0, 0))

with k.part("guitar", "white", pivot=(-0.20, DY + 0.115, DZ + 0.137)) as p:
    # a shape of its own: two uneven horns, a waist, a round foot
    out = [(-0.030, 0.052), (-0.068, 0.078), (-0.082, 0.052), (-0.062, 0.012), (-0.084, -0.034), (-0.062, -0.082), (0.0, -0.094), (0.062, -0.082), (0.084, -0.034), (0.060, 0.012), (0.066, 0.046), (0.056, 0.064), (0.030, 0.046)]
    p.plate(fillet(out, 0.03, 4), 0.026, bevel=0.005)
    p.box((0.022, 0.23, 0.012), (0, 0.135, 0.012), r=0.003, seg=1, tone="rubber")
    p.plate(fillet([(-0.014, 0), (0.014, 0), (0.022, 0.062), (-0.012, 0.052)], 0.004, 2), 0.012, at=(0, 0.247, 0.008), bevel=0.002, bseg=1, tone="rubber")
    p.box((0.05, 0.012, 0.01), (0, 0.004, 0.017), r=0.002, seg=1, tone="rubber")
    p.box((0.05, 0.012, 0.01), (0, -0.024, 0.017), r=0.002, seg=1, tone="rubber")
    p.box((0.044, 0.012, 0.008), (0, -0.05, 0.017), r=0.002, seg=1, tone="steel")
    for j in range(4):
        p.box((0.0014, 0.30, 0.0014), (-0.0068 + j * 0.0045, 0.10, 0.0225), r=0, tone="steel")
    for s in (-1, 1):
        p.cyl(0.006, 0.008, (0.04, -0.05 + s * 0.012, 0.016), axis="z", bevel=0, seg=10, tone="green")

# ---------------------------------------------------------------------------
# the figure: six blocks and a pair of headphones
# ---------------------------------------------------------------------------
k.pivot("fig", (0, 0.42, RM))
for s, n in ((-1, "l"), (1, "r")):
    with k.part(f"leg_{n}", "rubber", pivot=(s * 0.031, 0.088, 0), parent="fig") as p:
        p.box((0.056, 0.09, 0.062), (0, -0.043, 0), r=0.008, seg=2)
    with k.part(f"arm_{n}", "white", pivot=(s * 0.0855, 0.178, 0), parent="fig") as p:
        p.box((0.045, 0.098, 0.052), (0, -0.036, 0), r=0.009, seg=2)
with k.part("torso", "green", pivot=(0, 0.140, 0), parent="fig") as p:
    p.box((0.126, 0.104, 0.074), (0, 0, 0), r=0.01, seg=2)
    p.plate(fillet([(-0.016, -0.021), (0.022, 0.0), (-0.016, 0.021)], 0.005, 3), 0.005, at=(0, 0.002, 0.0385), bevel=0.001, bseg=1, tone="white")
with k.part("head", "white", pivot=(0, 0.243, 0), parent="fig") as p:
    p.box((0.104, 0.094, 0.094), (0, 0, 0), r=0.022, seg=3)
    for s in (-1, 1):
        p.box((0.011, 0.021, 0.004), (s * 0.0205, 0.010, 0.0475), r=0.002, seg=1, tone="rubber")
    p.strip([(0.019 * math.cos(math.radians(a)), -0.012 - 0.0135 * math.sin(math.radians(a)), 0.0478) for a in range(20, 161, 20)], 0.003, 0.0055, side=(0, 0, 1), tone="rubber")
    p.tube([(0.0575 * math.cos(math.radians(a)), 0.006 + 0.0585 * math.sin(math.radians(a)), 0) for a in range(0, 181, 15)], 0.0072, seg=8, smooth=False, tone="rubber")
    for s in (-1, 1):
        p.cyl(0.0235, 0.022, (s * 0.061, 0.003, 0), axis="x", bevel=0.005, seg=22, tone="green")

# ---------------------------------------------------------------------------
# what the pointer meets
# ---------------------------------------------------------------------------
with k.part("hit_course", "stand") as p:
    p.plate(sector(110, R0, R1, 0.01), 0.60, at=(0, 0.46, 0), axis="y", bevel=0)
with k.part("hit_drums", "stand") as p:
    p.box((0.62, 0.52, 0.30), (-0.04, DY + 0.27, KZ), r=0)
with k.part("hit_guitar", "stand") as p:
    p.box((0.20, 0.44, 0.12), (-0.20, DY + 0.2, DZ + 0.137), r=0)
with k.part("hit_keys", "stand") as p:
    p.box((0.38, 0.30, 0.2), (PX, DY + 0.15, PZ), r=0)
with k.part("hit_screen", "stand") as p:
    p.box((0.86, 0.35, 0.03), (0, 1.21, TZ + 0.02), r=0)
for s, n in ((-1, "l"), (1, "r")):
    with k.part(f"hit_speaker_{n}", "stand") as p:
        p.box((0.22, 0.64, 0.22), (s * 0.685, DY + 0.19, DZ + 0.06), r=0)

for part in STILL.values():
    k.finish(part)
k.export(dist=0.12)
