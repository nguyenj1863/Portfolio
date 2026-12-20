"""
This website: the site taking itself apart. A teapot, the old test object of
computer graphics (drawn here from an original profile), and the editor window
its code is typed in. The runtime shows the teapot three ways: the mesh this
script makes, the dots the browser samples on it, and the finished shaded
stipple (src/lib/stage/scenes/website.ts). The lines the editor types are
lines of this script and of that file.

  blender --background --factory-startup --python assets-src/blender/stage/build_website.py -- \
      --out public/models/stage/website.glb --renders <dir>

Modelled with Z up, the viewer at -Y (glTF +Z). Parts (glTF: x right, y up, z toward the viewer):
  teapot   body, spout and handle, origin at the middle of its foot, the spout toward +x.
           extras: wire_profile (the lathe's profile, one path), wire_body, wire_spout,
           wire_handle (paths, each a flat [x, y, z, ...] list in the part's frame, in the order
           they are drawn: the body as the profile sweeps round, the spout and handle from the
           body out), spout_tip
  lid      origin at its rim, in place on the pot; extras: wire
  knob     origin at its foot, in place on the lid; extras: wire
  editor   the editor window floating at the back, origin at its middle, tilted back toward the
           viewer; extras: screen [x, y, z, w, h] (the middle of the screen's front face, in the
           part's frame, and its size)
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402

bake_ao = lib.bake_ao
export_objects = lib.export_objects

# the body's outline (radius, height), foot to rim; smoothed before it is spun
PROFILE = [(0.124, 0.002), (0.162, 0.024), (0.198, 0.07), (0.214, 0.122), (0.205, 0.174), (0.178, 0.22), (0.148, 0.248), (0.138, 0.258)]
RIM = 0.262
# the lid (radius, height above the rim) and the knob (above the lid's top)
LID = [(0.146, 0.0), (0.143, 0.012), (0.127, 0.033), (0.093, 0.052), (0.048, 0.063), (0.0, 0.066)]
LID_TOP = 0.066
KNOB = [(0.022, 0.0), (0.015, 0.012), (0.024, 0.026), (0.026, 0.036), (0.019, 0.048), (0.0, 0.054)]
# the spout and the handle: paths in the pot's side plane (x, height), each starting inside the body
SPOUT = [(0.15, 0.064), (0.222, 0.086), (0.28, 0.124), (0.322, 0.18), (0.347, 0.234), (0.366, 0.268)]
HANDLE = [(-0.15, 0.206), (-0.24, 0.222), (-0.3, 0.2), (-0.326, 0.15), (-0.312, 0.1), (-0.265, 0.068), (-0.2, 0.058), (-0.15, 0.062)]
RING = (0.042, 0.042, 10)      # the spout's section (across, deep, sides), narrowing to the tip
GRIP = (0.0125, 0.021, 8)      # the handle's: flat, deeper than it is wide
TIP = 0.46                     # the spout's tip, as a share of its root
SEG = 32                       # around the pot

# the editor window, floating at the back
EDITOR = (0.0, 0.98, -0.88)    # its middle (x, height, z)
PANEL = (1.74, 0.7, 0.045)     # width, height, depth
BORDER = 0.034
TILT = math.radians(14)        # leaning back toward the viewer


def B(x, h, z):
    return Vector((x, -z, h))


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    out = {"out": None, "renders": None}
    for i, a in enumerate(argv):
        if a in ("--out", "--renders") and i + 1 < len(argv):
            out[a[2:]] = argv[i + 1]
    return out


def moved(bm, m):
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    return bm


def T(x, y, z):
    return Matrix.Translation((x, y, z))


def gl(v):
    """Blender to glTF"""
    return [round(v[0], 4), round(v[2], 4), round(-v[1], 4)]


def flat(points):
    return [c for p in points for c in gl(p)]


# --------------------------------------------------------------------------
# the teapot
# --------------------------------------------------------------------------
def smoothed(profile, n):
    return [(p.x, p.y) for p in lib.catmull([(r, z, 0.0) for r, z in profile], n)]


OUTLINE = smoothed(PROFILE, 22)
LID_OUTLINE = smoothed(LID[:-1], 9) + [LID[-1]]
KNOB_OUTLINE = smoothed(KNOB[:-1], 9) + [KNOB[-1]]


def lathe(profile, segments):
    """the outline spun round the axis, closed at the foot and under the lid"""
    if profile is PROFILE:
        ring = [(0.0, 0.0), (0.112, 0.0)] + OUTLINE + [(0.128, RIM), (0.0, RIM - 0.006)]
    else:
        ring = profile
    return lib.lathe(ring, segments)


def section(spec):
    across, deep, sides = spec
    return lib.ellipse_profile(across, deep, sides)


def sweep(path, spec):
    """a tube along the path; the spout narrows to its tip"""
    pts = lib.catmull([(x, 0.0, h) for x, h in path], 16 if path is SPOUT else 18)
    n = len(pts)
    scales = [(1.0 - (1.0 - TIP) * (i / (n - 1)) ** 1.2,) * 2 for i in range(n)] if path is SPOUT else None
    bm, _ = lib.sweep(pts, section(spec), up_fn=lambda i, p: (0, 1, 0), scales=scales)
    return bm


def teapot():
    body = lathe(PROFILE, 32)
    spout = sweep(SPOUT, RING)
    handle = sweep(HANDLE, GRIP)
    return lib.bm_merge([body, spout, handle])


def lathe_wire(outline, segments, rings, every=1, lift=0.0):
    """meridians and ring chords, in the order the outline sweeps round"""
    paths = []

    def at(r, z, a):
        return (r * math.cos(a), r * math.sin(a), z + lift)

    for i in range(segments):
        a0 = 2 * math.pi * i / segments
        a1 = 2 * math.pi * (i + 1) / segments
        if i % every == 0:
            paths.append(flat([at(r, z, a0) for r, z in outline]))
        for j in rings:
            r, z = outline[j]
            paths.append(flat([at(r, z, a0), at(r, z, a1)]))
    return paths


def sweep_wire(bm, sides, rings_every=2, lines_every=1):
    """a swept tube's rings and lengthwise lines, from its root out"""
    bm.verts.ensure_lookup_table()
    n = len(bm.verts) // sides
    ring = lambda i: [bm.verts[i * sides + k].co.copy() for k in range(sides)]
    paths = []
    rows = list(range(0, n, rings_every))
    if rows[-1] != n - 1:
        rows.append(n - 1)
    for a, b in zip(rows, rows[1:] + [None]):
        r = ring(a)
        paths.append(flat(r + [r[0]]))
        if b is None:
            break
        for k in range(0, sides, lines_every):
            paths.append(flat([bm.verts[i * sides + k].co for i in range(a, b + 1)]))
    return paths


# --------------------------------------------------------------------------
# the editor window
# --------------------------------------------------------------------------
def editor():
    """the bezel and the outer edge only: the screen (drawn by the runtime) covers the hole, and nothing
    behind the panel is ever seen"""
    w, h, d = PANEL
    outer = lib.rrect_profile(w, h, 0.03, 4)
    inner = lib.rrect_profile(w - BORDER * 2, h - BORDER * 2, 0.012, 4)
    bm = bmesh.new()
    ring = lambda pts, y: [bm.verts.new((x, y, z)) for x, z in pts]
    of, ob, inf = ring(outer, -d / 2), ring(outer, d / 2), ring(inner, -d / 2)
    n = len(outer)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((of[i], of[j], inf[j], inf[i]))    # the bezel, toward the viewer (-y)
        bm.faces.new((of[i], ob[i], ob[j], of[j]))      # the outer edge, facing out
    for f in bm.faces:
        f.normal_update()
    return bm


# --------------------------------------------------------------------------
def main():
    args = parse_args()
    lib.reset_scene()

    pot = lib.to_object("teapot", teapot(), "Ceramic")
    lid = lib.to_object("lid", lathe([(0.0, 0.0)] + LID_OUTLINE, SEG), "Ceramic")
    lid.location = (0, 0, RIM)
    knob = lib.to_object("knob", lathe([(0.0, 0.0)] + KNOB_OUTLINE, 24), "Ceramic")
    knob.location = (0, 0, RIM + LID_TOP)
    ed = lib.to_object("editor", editor(), "Ceramic")
    ed.location = B(*EDITOR)
    ed.rotation_euler = (-TILT, 0, 0)
    parts = [pot, lid, knob, ed]

    # the wire the runtime draws: the pot's rings every other step of its outline, all 32 meridians
    rings = list(range(0, len(OUTLINE), 3)) + [len(OUTLINE) - 1]
    pot["wire_profile"] = [flat([(r, 0.0, z) for r, z in OUTLINE])]
    pot["wire_body"] = lathe_wire(OUTLINE, SEG, sorted(set(rings)))
    sp = sweep(SPOUT, RING)
    pot["wire_spout"] = sweep_wire(sp, RING[2], 2, 2)
    sp.free()
    hd = sweep(HANDLE, GRIP)
    pot["wire_handle"] = sweep_wire(hd, GRIP[2], 2, 2)
    hd.free()
    tip = lib.catmull([(x, 0.0, h) for x, h in SPOUT], 16)[-1]
    pot["spout_tip"] = gl(tip)
    lid["wire"] = lathe_wire(LID_OUTLINE, SEG, [0, 3, 6], every=2)
    knob["wire"] = lathe_wire(KNOB_OUTLINE, 24, [2, 6], every=3)
    w, h, d = PANEL
    ed["screen"] = [0.0, 0.0, round(d / 2, 4), round(w - BORDER * 2, 4), round(h - BORDER * 2, 4)]

    bpy.context.view_layer.update()
    lib.smooth_by_angle(ed, 38)
    bake_ao([pot, lid, knob])
    bake_ao([ed], dist=0.04)
    for o in parts:
        print("PART", o.name, len(o.data.vertices), "verts")
    out = args["out"]
    if out:
        export_objects(out, parts)
    if args["renders"]:
        cam = lib.preview_setup((1400, 900), (0.11, 0.11, 0.115))
        lib.render_turnaround(cam, args["renders"], "ws_all", Vector((0.0, 0.0, 0.5)), 2.2, yaws=(0, -30), elev=12, dist=9)


main()
