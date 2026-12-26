"""
The dessert spoon: upright beside the dish on "Off the Clock" (build_shelf.py),
and left standing in what is over on the last page (build_contact.py).
"""
import math

import bmesh


def spoon(long, neck=0.7, end=0):
    """
    A grid along the spoon and across it, a front and a back, sewn together at the edge.
    It stands on the end of its handle, its bowl up and hollow toward +z; its neck is at the
    origin, `neck` of its length from the end of the handle. `end`: rows more where the handle ends, for one whose end is seen.
    """
    nv = 10
    bm = bmesh.new()
    sides = [[], []]
    # from the end of the handle to the tip of the bowl, closer together where the outline turns
    n0, n1 = 22, 30
    ys = [neck * long * (i / n0) ** 1.35 for i in range(n0)]
    ys += [neck * long + (1 - neck) * long * 0.5 * (1 - math.cos(math.pi * i / n1)) for i in range(n1 + 1)]
    # (its end is a half circle, 5.5 % of the handle long)
    ys = [neck * long * 0.055 * (1 - math.cos(math.pi / 2 * i / end)) for i in range(end)] + [y for y in ys if not end or y > neck * long * 0.05]
    nu = len(ys) - 1
    for y in ys:
        b = (y - neck * long) / ((1 - neck) * long)
        if b <= 0:
            q = y / (neck * long)
            # the handle: broad and round at its end, slender at the neck
            w = 0.047 - 0.027 * min(1, q / 0.75) ** 0.8
            w *= math.sqrt(max(0.0, 1 - max(0.0, 1 - q / 0.055) ** 2)) or 0.02
            deep, th = 0.0, 0.0085 + 0.006 * max(0.0, (q - 0.4) / 0.6)
            z = 0.055 * math.sin(math.pi * min(1, q * 0.9)) * (1 - 0.4 * q)
        else:
            # the bowl: an egg, wider toward the neck
            e = 2 * b - 1
            w = 0.142 * math.sqrt(max(0.0, 1 - e * e)) * (1 - 0.12 * e)
            w = max(w, 0.02 * (1 - b) ** 6 if b < 0.5 else 0.0)
            deep, th = 0.075 * (1 - e * e) ** 0.8, 0.0075 + 0.007 * (1 - min(1, b / 0.12))
            z = 0.055 * math.sin(math.pi * 0.9) * 0.6 * (1 - min(1, b / 0.3)) ** 2
        for f, row in enumerate(sides):
            line = []
            for j in range(nv + 1):
                v = 2 * j / nv - 1
                x = w * math.sin(v * math.pi / 2)
                edge = 1 - (x / w) ** 2 if w > 1e-6 else 0
                hollow = -deep * edge
                body = th * math.sqrt(max(0.0, edge)) if b <= 0 else th * min(1.0, edge * 6) ** 0.5
                line.append(bm.verts.new((x, y - neck * long, z + hollow + (body if f == 0 else -body) * 0.5)))
            row.append(line)
    for f, row in enumerate(sides):
        for i in range(nu):
            for j in range(nv):
                q = [row[i][j], row[i][j + 1], row[i + 1][j + 1], row[i + 1][j]]
                bm.faces.new(q if f == 0 else q[::-1])
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=2e-5)
    gone = [f for f in bm.faces if f.calc_area() < 1e-10]
    bmesh.ops.delete(bm, geom=gone, context="FACES")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm
