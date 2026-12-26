"""
Behind the Site: the frame that stands round the homepage's sculpture and
carries one stage of the work into the next.

  blender --background --factory-startup --python assets-src/blender/stage/build_website.py

The sculpture itself is the homepage's own model (build_dessert.py): the stage
draws it four times over, so there is nothing of it here.

  frame    slim, satin silver, open enough for the dessert; its pivot is on the platform
  strip    the line of light along its inside
  feet     what it runs on, and the knob on top
  rails    two, and their ends
  handle   what a pointer takes hold of (never seen)
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import Kit, rrect  # noqa: E402

# the opening: half as wide as this, and as high (the runtime's REACH and SIZE go with it: scenes/website.ts)
HALF, HIGH = 0.774, 1.3
THIN, DEEP = 0.0125, 0.026
RAIL, LONG = 0.0065, 0.85

k = Kit("website")


def upright(points):
    """A plate that stands across x is given as (-z, y)."""
    return [(-z, y) for z, y in points]


def loop(inset, r, foot):
    """The frame's outline this much inside its outer edge."""
    w, h = 2 * (HALF + THIN - inset), HIGH + THIN - inset - foot
    return upright(rrect(w, h, r, 10, at=(0, foot + h / 2)))


with k.part("frame", "silver", smooth=35) as p:
    p.plate(loop(0, 0.15, 0.03), DEEP, axis="x", bevel=0.0035, holes=[list(reversed(loop(THIN, 0.137, 0.03 + THIN)))], bseg=2)

with k.part("strip", "own", smooth=35) as p:
    p.plate(loop(THIN - 0.0004, 0.137, 0.03 + THIN - 0.0004), 0.007, axis="x", bevel=0.0, holes=[list(reversed(loop(THIN + 0.0034, 0.134, 0.03 + THIN + 0.0034)))], bseg=1)

with k.part("feet", "slate", smooth=35) as p:
    for s in (-1, 1):
        z = s * (HALF + THIN / 2)
        p.box((0.13, 0.022, 0.05), (0, 0.027, z), r=0.007, seg=3)
        p.box((0.056, 0.03, 0.03), (0, 0.05, z), r=0.007, seg=3)
    # a knob to take it by
    top = HIGH + THIN
    p.cyl(0.012, 0.02, (0, top + 0.008, 0), bevel=0.002, seg=24)
    p.cyl(0.03, 0.026, (0, top + 0.03, 0), bevel=0.006, seg=40, bseg=3)

with k.part("rails", "silver", smooth=35) as p:
    for s in (-1, 1):
        z = s * (HALF + THIN / 2)
        p.cyl(RAIL, 2 * LONG, (0, 0.016, z), axis="x", bevel=0.001, seg=16)
        for e in (-1, 1):
            p.box((0.026, 0.032, 0.034), (e * LONG, 0.016, z), r=0.006, seg=3)

with k.part("handle", "stand") as p:
    for s in (-1, 1):
        p.box((0.19, HIGH + 0.12, 0.15), (0, HIGH / 2 + 0.03, s * (HALF + 0.02)), r=0, seg=0)
    p.box((0.19, 0.2, 2 * HALF), (0, HIGH + 0.04, 0), r=0, seg=0)

k.export(rays=10, dist=0.1, skip=("strip",))
