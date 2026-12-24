"""
The note on the back of the receipt (Contact), written with a pen.

  blender --background --factory-startup --python assets-src/blender/stage/pen_note.py

Sets the words in Reenie Beanie (assets-src/fonts, OFL), nudges each of them the
way a hand does, and writes their outlines to public/images/contact/note.svg, so
the site needs no extra font. Any drawing with the same proportions can take its
place: a scan of real handwriting, for one.
"""
import math
import os
import random

import bpy

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", ".."))
FONT = bpy.data.fonts.load(os.path.join(ROOT, "assets-src", "fonts", "ReenieBeanie-Regular.ttf"))
OUT = os.path.join(ROOT, "public", "images", "contact", "note.svg")
W, H = 340, 330
INK = "#176b45"
SIZE = 66
# how much thicker the pen is than the typeface (tenths)
PEN = 9
# words, where the line starts (x, baseline)
LINES = [("Thank you for", 12, 62), ("making it all the", 6, 124), ("way to the end!", 14, 187), ("John :)", 150, 278)]

random.seed(4)


def outline(word):
    """the word's splines as [(x, y, in, out), ...] with y down, and how wide it is"""
    cu = bpy.data.curves.new("_w", "FONT")
    cu.body, cu.font, cu.size = word, FONT, SIZE
    o = bpy.data.objects.new("_w", cu)
    bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.convert(target="CURVE")
    c = bpy.context.view_layer.objects.active
    out = [[(p.co.copy(), p.handle_left.copy(), p.handle_right.copy()) for p in s.bezier_points] for s in c.data.splines]
    right = max((p[0].x for s in out for p in s), default=0)
    bpy.data.objects.remove(c)
    return out, right


paths = []
for text, x, base in LINES:
    for word in text.split(" "):
        splines, wide = outline(word)
        a = math.radians(random.uniform(-1.6, 1.4))
        dy = random.uniform(-2.2, 2.2)
        k = random.uniform(0.97, 1.04)

        def at(v):
            # in tenths, so the numbers are whole
            px, py = v.x * k, -v.y * k
            return round(10 * (x + px * math.cos(a) - py * math.sin(a))), round(10 * (base + dy + px * math.sin(a) + py * math.cos(a)))

        def step(*points):
            """from the last point, without the spaces nobody needs"""
            text = " ".join(str(v) for p, q in points for v in (p[0] - q[0], p[1] - q[1]))
            return text.replace(" -", "-")

        d = ""
        for s in splines:
            on = at(s[0][0])
            d += f"M{on[0]} {on[1]}"
            for p, q in zip(s, s[1:] + s[:1]):
                to = at(q[0])
                d += "c" + step((at(p[2]), on), (at(q[1]), on), (to, on))
                on = to
            d += "z"
        paths.append(d)
        x += wide * k + SIZE * 0.24

os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, "w", encoding="utf-8", newline="") as f:
    f.write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W * 10} {H * 10}" width="{W}" height="{H}"><path fill="{INK}" stroke="{INK}" stroke-width="{PEN}" stroke-linejoin="round" d="{"".join(paths)}"/></svg>\n')
print("NOTE", os.path.getsize(OUT), "bytes")
