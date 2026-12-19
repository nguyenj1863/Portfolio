"""
Karbon Digital: the AI optometrist. A phoropter (the lens-testing instrument
an optometrist swings in front of your eyes) and a dial gauge for accuracy.
The scanned page, the extracted fields and the floating bookmarks are made
at runtime (src/lib/stage/scenes/karbon.ts).

  blender --background --factory-startup --python assets-src/blender/stage/build_karbon.py -- \
      --out public/models/stage/karbon.glb --renders <dir>

Modelled facing -Y (glTF +Z, toward the viewer), Z up. Objects:
  housing      both lens drums, the bridge, the top bar with its level vial; pivot at
               the centre between the drums
  dial_L/R     the big knurled sphere dials on the outer sides; pivots at their centres (axis X)
  wheel_L/R    lens discs set in front of the drums, six apertures with lens rings; pivots
               at their hubs (axis Y). Lens k sits at angle 90 + 60k degrees: lens 0 is in
               front of the sight window
  lenses_L/R   the turrets' glass, in the wheels' frames (lens 3 of the right turret is missing:
               it is lens_green)
  lens_green   the right turret's emerald lens, in wheel_R's frame
  knob_top     the levelling knob on the top bar; pivot at its base (axis Z)
  arm_L/R      swing arms carrying a cross-cylinder lens; pivots at their hinges (axis Y)
  armlens_L/R  the arms' glass, in the arms' frames
  gauge        a meter with a 0-100 % scale over 180 degrees; pivot at the needle's hub
  needle       its needle, pointing up (50 %); pivot at the hub (axis Y)
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib  # noqa: E402

DX = 0.43           # drum centres at x = +-DX
DR = 0.3            # drum radius
DD = 0.2            # drum depth (y from -DD/2 to +DD/2)
FRONT = -DD / 2     # front face (toward the viewer)
WIN = 0.05          # sight window radius
LENS_RING = 0.105   # lenses sit on this circle around the hub
WH_Z = -LENS_RING   # turret hub height: lens 0 sits on the window (z 0)
WH_R = 0.166        # turret radius: the disc stays inside the drum's outline
LENSES = 6
LENS_R = 0.036      # glass radius; the aperture is a little larger, the ring larger still
WH_Y = FRONT - 0.045  # turret plane, clear of the drum's raised face ring

TO_FRONT = Matrix.Rotation(math.pi / 2, 4, "X")   # lathe axis +Z -> -Y (front)
TO_SIDE = Matrix.Rotation(math.pi / 2, 4, "Y")    # +Z -> +X


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    out = {"out": None, "renders": None}
    i = 0
    while i < len(argv):
        k = argv[i].lstrip("-")
        if k in out and i + 1 < len(argv):
            out[k] = argv[i + 1]
            i += 2
        else:
            i += 1
    return out


def moved(bm, m):
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    return bm


def drum():
    """One lens drum, axis along Y, front at y = FRONT: a bevelled rim, a raised face ring with
    engraved ticks (painted later), a recessed sight window, and a smaller window at the back."""
    h = DD / 2
    prof = [(0.0, -h + 0.012), (0.07, -h + 0.012), (0.075, -h), (0.26, -h), (DR - 0.012, -h + 0.012),
            (DR, -h + 0.04), (DR, h - 0.04), (DR - 0.012, h - 0.012), (0.255, h), (0.205, h),
            (0.198, h + 0.016), (0.185, h + 0.022), (0.128, h + 0.022), (0.118, h + 0.012),
            (0.11, h), (WIN + 0.012, h), (WIN + 0.004, h + 0.008), (WIN, h - 0.02), (0.0, h - 0.02)]
    bm = lib.lathe(lib.densify(prof, 0.02), segments=96)
    return moved(bm, TO_FRONT)


def side_dial():
    """The big sphere dial on a drum's outer side: a knurled disc, axis along Z here (turned to X later)."""
    prof = [(0.0, -0.028), (0.17, -0.028), (0.19, -0.022), (0.2, -0.01), (0.2, 0.01), (0.19, 0.022),
            (0.17, 0.028), (0.06, 0.028), (0.055, 0.04), (0.0, 0.04)]
    bm = lib.lathe(lib.densify(prof, 0.008), segments=144)
    for v in bm.verts:
        r = math.hypot(v.co.x, v.co.y)
        if r > 0.185 and abs(v.co.z) < 0.02:
            a = math.atan2(v.co.y, v.co.x)
            k = (0.5 + 0.5 * math.cos(a * 48)) ** 2
            s = (r + 0.008 * k) / r
            v.co.x *= s
            v.co.y *= s
    return bm


def lens_angle(k):
    return math.radians(90 + 360 / LENSES * k)


def turret(side):
    """A lens disc: a plate with six apertures, a ring round each, a knurled rim and a hub.
    Axis along Y, hub at the origin."""
    pieces = []
    plate = bmesh.new()
    nr, na = 22, 216
    r0, r1 = 0.034, WH_R - 0.01
    grid = []
    for i in range(nr + 1):
        r = r0 + (r1 - r0) * i / nr
        grid.append([plate.verts.new((math.cos(2 * math.pi * j / na) * r, 0, math.sin(2 * math.pi * j / na) * r)) for j in range(na)])
    centres = [(math.cos(lens_angle(k)) * LENS_RING, math.sin(lens_angle(k)) * LENS_RING) for k in range(LENSES)]
    hole = LENS_R + 0.006
    for i in range(nr):
        for j in range(na):
            jj = (j + 1) % na
            vs = (grid[i][j], grid[i + 1][j], grid[i + 1][jj], grid[i][jj])
            cx = sum(v.co.x for v in vs) / 4
            cz = sum(v.co.z for v in vs) / 4
            if any(math.hypot(cx - a, cz - b) < hole for a, b in centres):
                continue
            plate.faces.new(vs)
    bmesh.ops.delete(plate, geom=[v for v in plate.verts if not v.link_faces], context="VERTS")
    bmesh.ops.solidify(plate, geom=plate.faces[:], thickness=0.012)
    bmesh.ops.recalc_face_normals(plate, faces=plate.faces[:])
    pieces.append(plate)
    hub = lib.round_cylinder(0.04, 0.03, 0.01, seg=40)
    pieces.append(moved(hub, Matrix.Translation((0, -0.012, 0)) @ TO_FRONT))
    cap = lib.round_cylinder(0.022, 0.05, 0.007, seg=32)
    pieces.append(moved(cap, Matrix.Translation((0, -0.02, 0)) @ TO_FRONT))
    rim = lib.torus(WH_R - 0.01, 0.013, seg=160, rseg=12, squash=0.8)
    for v in rim.verts:
        a = math.atan2(v.co.y, v.co.x)
        r = math.hypot(v.co.x, v.co.y)
        if r > WH_R - 0.005:
            k = (0.5 + 0.5 * math.cos(a * 72)) ** 2
            v.co.x *= (r + 0.0035 * k) / r
            v.co.y *= (r + 0.0035 * k) / r
    pieces.append(moved(rim, TO_FRONT))
    for (cx, cz) in centres:
        ring = lib.torus(hole + 0.004, 0.008, seg=48, rseg=10, squash=0.8)
        pieces.append(moved(ring, Matrix.Translation((cx, -0.008, cz)) @ TO_FRONT))
    return lib.bm_merge(pieces)


def lenses(side, skip=None):
    """The turret's glass: slightly convex discs in the apertures (the wheel's frame)."""
    pieces = []
    R = LENS_R
    for k in range(LENSES):
        if k == skip:
            continue
        a = lens_angle(k)
        c = Vector((math.cos(a) * LENS_RING, -0.006, math.sin(a) * LENS_RING))
        prof = [(0.0, 0.007), (R * 0.5, 0.006), (R * 0.94, 0.0035), (R, 0.0), (R * 0.94, -0.0035), (R * 0.5, -0.006), (0.0, -0.007)]
        disc = lib.lathe(prof, segments=40)
        pieces.append(moved(disc, Matrix.Translation(c) @ TO_FRONT))
    return lib.bm_merge(pieces)


def green_lens():
    a = lens_angle(3)
    c = Vector((math.cos(a) * LENS_RING, -0.006, math.sin(a) * LENS_RING))
    R = LENS_R + 0.002
    prof = [(0.0, 0.01), (R * 0.5, 0.009), (R * 0.94, 0.0045), (R, 0.0), (R * 0.94, -0.0045), (R * 0.5, -0.009), (0.0, -0.01)]
    return moved(lib.lathe(prof, segments=48), Matrix.Translation(c) @ TO_FRONT)


def housing():
    pieces = []
    for s in (-1, 1):
        d = drum()
        pieces.append(moved(d, Matrix.Translation((s * DX, 0, 0))))
        # axle stub where the turret turns, and the dial's boss on the outer side
        stub = lib.round_cylinder(0.02, 0.05, 0.006, seg=24)
        pieces.append(moved(stub, Matrix.Translation((s * DX, FRONT - 0.012, WH_Z)) @ TO_FRONT))
        boss = lib.round_cylinder(0.07, 0.05, 0.01, seg=40)
        pieces.append(moved(boss, Matrix.Translation((s * (DX + DR + 0.012), 0, 0)) @ TO_SIDE))
        # cylinder-axis knob under the drum's front, and a little nameplate band around the rim
        kn = lib.round_cylinder(0.035, 0.05, 0.01, seg=32)
        pieces.append(moved(kn, Matrix.Translation((s * (DX + 0.2), FRONT - 0.01, -0.22)) @ TO_FRONT))
        # hinge blocks for the swing arms
        hb = lib.round_box(0.06, 0.05, 0.05, 0.012)
        pieces.append(moved(hb, Matrix.Translation((s * (DX + 0.2), FRONT - 0.02, 0.24))))
    # the bridge between the drums, with the PD knob on its front
    br = lib.round_box(0.22, 0.17, 0.3, 0.05)
    pieces.append(moved(br, Matrix.Translation((0, 0.005, 0.0))))
    pd = lib.round_cylinder(0.048, 0.05, 0.01, seg=40)
    for v in pd.verts:
        r = math.hypot(v.co.x, v.co.y)
        if r > 0.04 and abs(v.co.z) < 0.018:
            a = math.atan2(v.co.y, v.co.x)
            k = (0.5 + 0.5 * math.cos(a * 24)) ** 2
            v.co.x *= (r + 0.004 * k) / r
            v.co.y *= (r + 0.004 * k) / r
    pieces.append(moved(pd, Matrix.Translation((0, -0.1, -0.06)) @ TO_FRONT))
    # forehead rest behind the bridge
    fr = lib.capsule(Vector((-0.12, 0.13, 0.12)), Vector((0.12, 0.13, 0.12)), 0.035, seg=24, rings=8)
    pieces.append(fr)
    # top bar joining the drums, with a level vial on top
    tb = lib.round_box(1.22, 0.1, 0.075, 0.03)
    pieces.append(moved(tb, Matrix.Translation((0, 0.0, 0.33))))
    for s in (-1, 1):
        post = lib.round_box(0.08, 0.08, 0.1, 0.02)
        pieces.append(moved(post, Matrix.Translation((s * DX, 0.0, 0.29))))
        cap = lib.round_cylinder(0.05, 0.03, 0.01, seg=32)
        pieces.append(moved(cap, Matrix.Translation((s * 0.63, 0, 0.33)) @ TO_SIDE))
    vial_seat = lib.round_box(0.2, 0.07, 0.03, 0.012)
    pieces.append(moved(vial_seat, Matrix.Translation((0.2, -0.0, 0.38))))
    vial = lib.capsule(Vector((0.13, -0.0, 0.405)), Vector((0.27, -0.0, 0.405)), 0.017, seg=20, rings=8)
    pieces.append(vial)
    # where the instrument mounts: a short collar on the top bar
    collar = lib.round_cylinder(0.05, 0.05, 0.012, seg=32)
    pieces.append(moved(collar, Matrix.Translation((-0.24, 0.02, 0.37))))
    return lib.bm_merge(pieces)


def knob_top():
    prof = [(0.0, 0.0), (0.04, 0.0), (0.046, 0.006), (0.046, 0.05), (0.04, 0.058), (0.03, 0.062), (0.0, 0.062)]
    bm = lib.lathe(lib.densify(prof, 0.006), segments=96)
    for v in bm.verts:
        r = math.hypot(v.co.x, v.co.y)
        if r > 0.042 and 0.008 < v.co.z < 0.048:
            a = math.atan2(v.co.y, v.co.x)
            k = (0.5 + 0.5 * math.cos(a * 30)) ** 2
            v.co.x *= (r + 0.005 * k) / r
            v.co.y *= (r + 0.005 * k) / r
    return bm


def swing_arm(side):
    """An accessory arm hinged at the top outer corner: a curved flat bar down to a lens ring that
    swings in front of the sight window. In the hinge's frame, at rest pointing down (-Z)."""
    hinge = Vector((side * (DX + 0.2), FRONT - 0.05, 0.24))
    window = Vector((side * DX, FRONT - 0.095, 0.0))
    d = window - hinge
    pieces = []
    pts = [Vector((0, 0, 0)), d * 0.35 + Vector((side * 0.035, 0, 0.0)), d * 0.75 + Vector((side * 0.02, 0, 0.0)), d * 0.93]
    path = lib.catmull(pts, 24)
    prof = lib.rrect_profile(0.03, 0.012, 0.005)
    bar, _ = lib.sweep(path, prof, up_fn=lambda i, p: (0, 1, 0))
    pieces.append(bar)
    ring = lib.torus(0.064, 0.012, seg=56, rseg=10, squash=0.8)
    pieces.append(moved(ring, Matrix.Translation(d) @ TO_FRONT))
    # the cross-cylinder's handle: a little knurled stem sticking out sideways
    stem = lib.round_cylinder(0.012, 0.09, 0.004, seg=16)
    pieces.append(moved(stem, Matrix.Translation(d + Vector((side * 0.11, 0, 0))) @ TO_SIDE))
    knobs = lib.round_cylinder(0.02, 0.03, 0.006, seg=24)
    pieces.append(moved(knobs, Matrix.Translation(d + Vector((side * 0.16, 0, 0))) @ TO_SIDE))
    pin = lib.round_cylinder(0.026, 0.05, 0.008, seg=24)
    pieces.append(moved(pin, TO_FRONT))
    return lib.bm_merge(pieces), hinge, d


def arm_lens(d):
    prof = [(0.0, 0.006), (0.03, 0.005), (0.056, 0.003), (0.06, 0.0), (0.056, -0.003), (0.03, -0.005), (0.0, -0.006)]
    return moved(lib.lathe(prof, segments=40), Matrix.Translation(d) @ TO_FRONT)


def gauge():
    """A meter: a deep half-round case with a flat face; the scale spans 180 degrees above the hub."""
    pieces = []
    R = 0.3
    n = 72
    # case: a thick half disc plus a base block, built by extruding a profile in the XZ plane along Y
    outline = []
    for i in range(n + 1):
        a = math.pi * i / n
        outline.append((math.cos(a) * R, math.sin(a) * R + 0.04))
    outline += [(-R, -0.06), (R, -0.06)]
    outline = outline[::-1]
    bm = bmesh.new()
    front = [bm.verts.new((x, -0.05, z)) for x, z in outline]
    back = [bm.verts.new((x, 0.05, z)) for x, z in outline]
    m = len(outline)
    for i in range(m):
        j = (i + 1) % m
        bm.faces.new((front[i], front[j], back[j], back[i]))
    bm.faces.new(back)
    bm.faces.new(front[::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    sharp = [e for e in bm.edges if len(e.link_faces) == 2 and abs(e.link_faces[0].normal.dot(e.link_faces[1].normal)) < 0.5]
    try:
        bmesh.ops.bevel(bm, geom=sharp, offset=0.018, segments=3, profile=0.5, affect="EDGES", clamp_overlap=True)
    except Exception as exc:  # a sharp case still dots well
        print("gauge bevel skipped:", exc)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    pieces.append(moved(bm, Matrix.Translation((0, 0, -0.04))))
    # the face: a raised thin plate (scale painted onto it), subdivided so the paint lands
    face = bmesh.new()
    rings = 14
    segs = 90
    grid = []
    for ri in range(rings + 1):
        r = 0.02 + (R - 0.05) * ri / rings
        row = []
        for si in range(segs + 1):
            a = math.pi * si / segs
            row.append(face.verts.new((math.cos(a) * r, -0.056, math.sin(a) * r)))
        grid.append(row)
    for ri in range(rings):
        for si in range(segs):
            face.faces.new((grid[ri][si], grid[ri + 1][si], grid[ri + 1][si + 1], grid[ri][si + 1]))
    bmesh.ops.recalc_face_normals(face, faces=face.faces[:])
    for f in face.faces:
        if f.normal.y > 0:
            f.normal_flip()
    pieces.append(face)
    hub = lib.round_cylinder(0.03, 0.03, 0.008, seg=32)
    pieces.append(moved(hub, Matrix.Translation((0, -0.07, 0)) @ TO_FRONT))
    # a raised bezel along the face's curved edge
    arc = [Vector((math.cos(math.pi * i / 60) * (R - 0.024), -0.058, math.sin(math.pi * i / 60) * (R - 0.024))) for i in range(61)]
    bez, _ = lib.sweep(arc, [(0.011 * math.cos(t), 0.011 * math.sin(t)) for t in [2 * math.pi * i / 10 for i in range(10)]],
                       up_fn=lambda i, p: (0, 1, 0))
    pieces.append(bez)
    return lib.bm_merge(pieces)


def needle():
    prof = [(-0.012, -0.05), (0.012, -0.05), (0.006, 0.22), (0.0, 0.245), (-0.006, 0.22)]
    bm = bmesh.new()
    f0 = [bm.verts.new((x, -0.072, z)) for x, z in prof]
    f1 = [bm.verts.new((x, -0.084, z)) for x, z in prof]
    n = len(prof)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((f0[i], f0[j], f1[j], f1[i]))
    bm.faces.new(f0[::-1])
    bm.faces.new(f1)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    cap = lib.round_cylinder(0.018, 0.016, 0.005, seg=24)
    return lib.bm_merge([bm, moved(cap, Matrix.Translation((0, -0.082, 0)) @ TO_FRONT)])


def paint_tones(by):
    # drums: the sight window is dark; the face ring carries engraved ticks every 6 degrees,
    # longer every 30; a dark band runs around the rim where the drum's two halves meet
    def drum_tone(co, n):
        x = co.x - math.copysign(DX, co.x) if abs(co.x) > 0.2 else None
        if x is not None and co.y < FRONT + 0.03:
            r = math.hypot(x, co.z)
            if r < WIN + 0.002:
                return 0.12
            if 0.128 < r < 0.186 and co.y < FRONT - 0.018:
                a = math.degrees(math.atan2(co.z, x)) % 360
                major = abs(((a + 15) % 30) - 15) < 0.9
                minor = abs(((a + 3) % 6) - 3) < 0.55
                if major and r > 0.14:
                    return 0.3
                if minor and r > 0.165:
                    return 0.42
        if x is not None and abs(co.y) < 0.006 and math.hypot(x, co.z) > DR - 0.02:
            return 0.45
        # the level vial's bubble
        if 0.18 < co.x < 0.22 and co.z > 0.395:
            return 0.5
        return 1.0
    lib.paint_tone(by["housing"], drum_tone)

    # turrets: a small engraved index dot under each lens ring
    def turret_tone(co, n):
        r = math.hypot(co.x, co.z)
        if r > WH_R - 0.03:
            return 0.78
        return 1.0
    for s in ("L", "R"):
        lib.paint_tone(by["wheel_" + s], turret_tone)

    # gauge: ticks every 5 %, long every 10, an emerald-free band from 80 to 100 drawn darker
    def gauge_tone(co, n):
        if co.y > -0.053:
            return 0.55 if co.y > 0.04 else 1.0
        r = math.hypot(co.x, co.z)
        a = math.degrees(math.atan2(co.z, co.x))   # 180 = 0 %, 0 = 100 %
        if a < -1 or a > 181:
            return 1.0
        pct = (180 - a) / 1.8
        if 0.2 < r < 0.245:
            t5 = abs(((pct + 2.5) % 5) - 2.5)
            t10 = abs(((pct + 5) % 10) - 5)
            if t10 < 0.45 and r > 0.205:
                return 0.18
            if t5 < 0.35 and r > 0.222:
                return 0.32
        if 0.25 < r < 0.258:
            return 0.4
        if 0.175 < r < 0.19 and pct >= 80:
            return 0.35
        return 1.0
    lib.paint_tone(by["gauge"], gauge_tone)


def main():
    args = parse_args()
    lib.reset_scene()
    objs = []
    objs.append(lib.to_object("housing", housing(), "Ceramic"))
    for s, sign in (("L", -1), ("R", 1)):
        d = side_dial()
        moved(d, TO_SIDE)
        o = lib.to_object("dial_" + s, d, "Ceramic")
        o.location = (sign * (DX + DR + 0.045), 0, 0)
        objs.append(o)
        w = lib.to_object("wheel_" + s, turret(s), "Ceramic")
        w.location = (sign * DX, WH_Y, WH_Z)
        objs.append(w)
        ln = lib.to_object("lenses_" + s, lenses(s, skip=3 if s == "R" else None), "GlassMat")
        ln.location = (sign * DX, WH_Y, WH_Z)
        objs.append(ln)
        bm, hinge, d_ = swing_arm(sign)
        a = lib.to_object("arm_" + s, bm, "Ceramic")
        a.location = hinge
        objs.append(a)
        al = lib.to_object("armlens_" + s, arm_lens(d_), "GlassMat")
        al.location = hinge
        objs.append(al)
    g = lib.to_object("lens_green", green_lens(), "Matcha")
    g.location = (DX, WH_Y, WH_Z)
    objs.append(g)
    k = lib.to_object("knob_top", knob_top(), "Ceramic")
    k.location = (0, 0, 0.37)
    objs.append(k)
    objs.append(lib.to_object("gauge", gauge(), "Ceramic"))
    objs.append(lib.to_object("needle", needle(), "Matcha"))
    by = {o.name: o for o in objs}
    for o in objs:
        lib.smooth_by_angle(o, 38)
    lib.bake_ao([by["housing"]], [by["housing"], by["dial_L"], by["dial_R"]], rays=16, dist=0.08)
    for n in ("dial_L", "dial_R", "wheel_L", "wheel_R", "knob_top", "arm_L", "arm_R", "gauge"):
        lib.bake_ao([by[n]], [by[n]], rays=12, dist=0.04)
    paint_tones(by)
    for o in objs:
        print("PART", o.name, len(o.data.vertices), "verts", len(o.data.polygons), "faces")
    if args["out"]:
        lib.export_objects(args["out"], objs)
    if args["renders"]:
        # preview the assembled instrument
        # the assembled instrument (the gauge hidden), then the gauge alone
        cam = lib.preview_setup((900, 700), (0.11, 0.11, 0.115))
        for o in objs:
            o.hide_render = o.name in ("gauge", "needle")
        lib.render_turnaround(cam, args["renders"], "karbon_all", Vector((0, 0, 0.0)), 2.0, yaws=(0, -35), elev=8, dist=8)
        for o in objs:
            o.hide_render = False
        lib.render_object_sheet([by["gauge"]], args["renders"], "karbon_gauge", res=(600, 500), elev=8, yaws=(0,))


main()
