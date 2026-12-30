"""Gym room, built from nothing in Blender.

  python3 room.py                     build, save room.blend, export room-model.json
  python3 room.py --draft             same, with rough shading
  python3 room.py --export room.blend export a hand edited room.blend again (nothing is rebuilt)

Units are metres, z is up. Each item is an empty (its pivot on the floor) with its parts below it.
Local +y is the front of an item. Materials: body, accent, dark, steel (room.js sets the real colours).
"""

import bpy, sys, os, math, json, base64, random
import numpy as np
from mathutils import Vector, Matrix, Euler
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
ARGS = sys.argv[1:]
DRAFT = "--draft" in ARGS

W = 3.9  # width of the tray, room.js cuts its length to what is shown
SLAB, CORNER = 0.16, 0.42
LIGHT_FROM = Vector((-0.62, 0.55, 1.75)).normalized()  # key light, shared with room.js through extras
CAM_ELEV = 54.0
# Back to front: tall things first, so that nothing small hides. (name, depth of its spot, turn)
ORDER = [
    ("cable", 1.5, 0),
    ("barbell", 1.5, 0),
    ("pecdeck", 1.4, 0),
    ("smith", 1.4, 0),
    ("bar", 1.4, 0),
    ("legpress", 1.4, -90),
    ("trx", 1.2, 0),
    ("treadmill", 1.2, 90),
    ("legcurl", 1.24, 0),
    ("cardio", 1.24, 90),
    ("dumbbells", 1.02, 0),
    ("bike", 1.1, 90),
    ("band", 0.92, 0),
    ("rower", 1.0, 90),
    ("kettlebell", 0.92, 0),
    ("bench", 1.02, -90),
    ("box", 0.95, 0),
    ("mat", 0.95, -90),
    ("wheel", 0.8, 0),
    ("rope", 0.8, 0),
]
ITEMS = [k for k, _, _ in ORDER]
TURN = {k: t for k, _, t in ORDER}
SPOT, y = {}, 0.15
for a, b in zip(ORDER[::2], ORDER[1::2]):
    d = max(a[1], b[1])
    SPOT[a[0]], SPOT[b[0]] = (0.92, y + d / 2, 1.54, a[1]), (2.78, y + d / 2, 1.94, b[1])
    y += d + 0.12
D = y + 0.03

# ------------------------------------------------------------------ helpers
MAT, PARENT = {}, None
VIEW_COL = {
    "body": (0.78, 0.78, 0.82),
    "accent": (0.07, 0.34, 1),
    "dark": (0.09, 0.09, 0.1),
    "steel": (0.36, 0.36, 0.38),
    "shell": (0.03, 0.03, 0.033),
}


def materials():
    for k, c in VIEW_COL.items():
        m = bpy.data.materials.new(k)
        m.use_nodes = True
        b = m.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = (*c, 1)
        b.inputs["Roughness"].default_value = 0.75
        m.diffuse_color = (*c, 1)
        MAT[k] = m


def obj(name, verts, faces, mat, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.materials.append(MAT[mat])
    me.validate()
    me.update()
    if smooth:
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    if PARENT:
        o.parent = PARENT
        o.name = f"{PARENT.name}_{name}"
    return o


def bevel(o, w, seg=2, angle=42):
    m = o.modifiers.new("bevel", "BEVEL")
    m.width, m.segments, m.limit_method, m.angle_limit = w, seg, "ANGLE", math.radians(angle)
    m.harden_normals = True
    m.use_clamp_overlap = True
    return o


def box(size, loc, mat="body", rot=(0, 0, 0), bev=0.02, seg=2, cuts=1, name="box"):
    if name == "foot":  # rubber ends
        i = 0 if size[0] > size[1] else 1
        for e in (-1, 1):
            s, c = [size[0] + 0.012, size[1] + 0.012, size[2] + 0.006], list(loc)
            s[i] = 0.075
            c[i] += e * (size[i] / 2 - 0.03)
            box(s, c, "dark", rot, 0.012, 1, 0, "cap")
    """Bevelled box. rot in degrees. cuts splits the long side so the baked occlusion has somewhere to live."""
    s = Vector(size) / 2
    ax = max(range(3), key=lambda i: size[i])
    o1, o2 = [i for i in range(3) if i != ax]
    n = cuts + 1
    V, F = [], []
    for k in range(n + 1):
        t = -s[ax] + size[ax] * k / n
        for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            v = [0, 0, 0]
            v[ax], v[o1], v[o2] = t, a * s[o1], b * s[o2]
            V.append(v)
    for k in range(n):
        for j in range(4):
            a, b = k * 4 + j, k * 4 + (j + 1) % 4
            F.append((a, b, b + 4, a + 4))
    F += [(3, 2, 1, 0), tuple(n * 4 + j for j in range(4))]
    if ax == 1:
        F = [f[::-1] for f in F]
    o = obj(name, V, F, mat)
    o.location = loc
    o.rotation_euler = Euler([math.radians(r) for r in rot])
    return bevel(o, min(bev, min(size) * 0.49), seg)


def beam(p1, p2, w, h, mat="body", bev=0.019, cuts=1, name="beam", seg=2):
    """Box between two points. w is measured along world x (or y for beams along x), h across."""
    p1, p2 = Vector(p1), Vector(p2)
    z = (p2 - p1).normalized()
    ref = Vector((1, 0, 0)) if abs(z.x) < 0.9 else Vector((0, 1, 0))
    y = z.cross(ref).normalized()
    x = y.cross(z)
    o = box((w, h, (p2 - p1).length), (0, 0, 0), mat, bev=bev, cuts=cuts, name=name, seg=seg)
    o.matrix_local = Matrix.Translation((p1 + p2) / 2) @ Matrix((x, y, z)).transposed().to_4x4()
    return o


def cyl(p1, p2, r, mat="steel", n=16, bev=0.008, phase=0, seg=2, name="cyl"):
    p1, p2 = Vector(p1), Vector(p2)
    h = (p2 - p1).length
    z = (p2 - p1).normalized()
    ref = Vector((0, 0, 1)) if abs(z.z) < 0.9 else Vector((1, 0, 0))
    y = z.cross(ref).normalized()
    x = y.cross(z)
    V, F = [], []
    for k in (-0.5, 0.5):
        for j in range(n):
            a = 2 * math.pi * (j + phase) / n
            V.append((r * math.cos(a), r * math.sin(a), k * h))
    for j in range(n):
        F.append((j, (j + 1) % n, n + (j + 1) % n, n + j))
    F += [tuple(range(n))[::-1], tuple(range(n, 2 * n))]
    o = obj(name, V, F, mat)
    o.matrix_local = Matrix.Translation((p1 + p2) / 2) @ Matrix((x, y, z)).transposed().to_4x4()
    return bevel(o, min(bev, h * 0.45, r * 0.6), seg)


def fillet(pts, rad, closed=False, n=5):
    P = [Vector(p) for p in pts]
    out, m = [], len(P)
    for i, p in enumerate(P):
        if not closed and i in (0, m - 1):
            out.append(p)
            continue
        a, b = P[i - 1] - p, P[(i + 1) % m] - p
        d = min(rad, a.length * 0.49, b.length * 0.49)
        s, e = p + a.normalized() * d, p + b.normalized() * d
        for k in range(n + 1):
            t = k / n
            out.append(s * (1 - t) ** 2 + p * 2 * t * (1 - t) + e * t * t)
    return out


def sweep(path, prof, mat, closed=False, name="tube", up=None, dome=0):
    """Sweep a 2D profile along a path; round tubes get domed ends."""
    P = [Vector(p) for p in path]
    m, V, F = len(P), [], []
    T = []
    for i in range(m):
        a = P[i - 1] if (i or closed) else P[i]
        b = P[(i + 1) % m] if (i < m - 1 or closed) else P[i]
        T.append((b - a).normalized())
    u = Vector(up) if up else (Vector((0, 0, 1)) if abs(T[0].z) < 0.8 else Vector((0, 1, 0)))
    rings = []
    for i in range(m):
        u = (u - T[i] * u.dot(T[i])).normalized()
        if up:
            u = (Vector(up) - T[i] * Vector(up).dot(T[i])).normalized()
        rings.append((P[i], u.copy(), T[i].cross(u), 1.0))
    if not closed and dome:
        p, a, b, _ = rings[0]
        rings[:0] = [(p - T[0] * dome * math.sin(t), a, b, max(0.02, math.cos(t))) for t in (1.5, 1.0, 0.5)]
        p, a, b, _ = rings[-1]
        rings += [(p + T[-1] * dome * math.sin(t), a, b, max(0.02, math.cos(t))) for t in (0.5, 1.0, 1.5)]
    k = len(prof)
    for p, a, b, s in rings:
        V += [p + (a * q[0] + b * q[1]) * s for q in prof]
    R = len(rings)
    for i in range(R if closed else R - 1):
        for j in range(k):
            F.append((i * k + j, i * k + (j + 1) % k, ((i + 1) % R) * k + (j + 1) % k, ((i + 1) % R) * k + j))
    if not closed:
        F += [tuple(range(k))[::-1], tuple(range((R - 1) * k, R * k))]
    return obj(name, V, F, mat)


def tube(pts, r, mat="body", rad=0.08, closed=False, n=10, name="tube", steps=4):
    prof = [(r * math.cos(2 * math.pi * j / n), r * math.sin(2 * math.pi * j / n)) for j in range(n)]
    return sweep(fillet(pts, rad, closed, steps), prof, mat, closed, name, dome=r * 0.8)


def lathe(prof, loc, mat, n=28, name="lathe"):
    V = [(r * math.cos(2 * math.pi * j / n), r * math.sin(2 * math.pi * j / n), z) for r, z in prof for j in range(n)]
    F = [
        (i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j)
        for i in range(len(prof) - 1)
        for j in range(n)
    ]
    F += [tuple(range(n))[::-1], tuple(range((len(prof) - 1) * n, len(prof) * n))]
    o = obj(name, V, F, mat)
    o.location = loc
    return o


def pad(size, loc, rot=(0, 0, 0), mat="accent", bev=0.032, name="pad"):
    """Cushion on a dark backing board, the way real benches are built. The thinnest side is its thickness."""
    n = min(range(3), key=lambda i: size[i])
    s, off = [v - 0.05 for v in size], Vector((0, 0, 0))
    s[n] = size[n] * 0.5
    off[n] = -size[n] * 0.42
    if name in ("seat", "back", "backrest"):
        box(s, Vector(loc) + Euler([math.radians(v) for v in rot]).to_matrix() @ off, "dark", rot, 0.012, 1, 0, "board")
    return box(size, loc, mat, rot, bev, 3, 1, name)


def roller(x0, x1, y, z, r=0.065, mat="accent"):
    return cyl((x0, y, z), (x1, y, z), r, mat, 16, 0.02, name="roller", seg=2)


def disc(x, y, z, r, t, mat="accent", hub="body"):
    """Weight plate, axis along x: rubber rim, a coloured ring, a recessed face and a steel hub."""
    cyl((x - t / 2, y, z), (x + t / 2, y, z), r, "dark", 32, 0.016, name="plate")
    cyl((x - t / 2 - 0.006, y, z), (x + t / 2 + 0.006, y, z), r * 0.84, mat, 32, 0.005, name="ring", seg=1)
    cyl((x - t / 2 - 0.008, y, z), (x + t / 2 + 0.008, y, z), r * 0.62, "dark", 28, 0.004, name="face", seg=1)
    if hub:
        cyl((x - t / 2 - 0.016, y, z), (x + t / 2 + 0.016, y, z), r * 0.27, "steel", 20, 0.006, name="hub", seg=1)


def stack(x, y, w, d, z0, count, pitch, split):
    """Weight stack: separate slabs, the top ones picked up in blue."""
    for i in range(count):
        box(
            (w, d, pitch * 0.74),
            (x, y, z0 + i * pitch),
            "accent" if i >= split else "dark",
            bev=0.01,
            seg=1,
            cuts=0,
            name="slab",
        )


# ------------------------------------------------------------------ items
def dumbbells():
    for s in (-1, 1):
        box((0.075, 0.6, 0.07), (s * 0.6, 0, 0.035), name="foot")
        beam((s * 0.6, 0.16, 0.05), (s * 0.6, -0.2, 0.92), 0.075, 0.09, name="upright")
    for z, y in ((0.36, 0.06), (0.76, -0.1)):
        for dy in (-0.12, 0.12):
            beam((-0.6, y + dy, z - dy * 0.3), (0.6, y + dy, z - dy * 0.3), 0.06, 0.04, name="rail")
        for x in (-0.37, 0, 0.37):
            d = Vector((0, 0.955, -0.29))
            c = Vector((x, y, z + 0.145))
            cyl(c - d * 0.1, c + d * 0.1, 0.026, "steel", 12, 0.004, name="handle", seg=1)
            for e in (-1, 1):
                cyl(c + d * e * 0.08, c + d * e * 0.215, 0.135, "dark", 6, 0.022, phase=0.5, name="hex")
                cyl(c + d * e * 0.2, c + d * e * 0.224, 0.092, "accent", 24, 0.006, name="cap")
                cyl(c + d * e * 0.066, c + d * e * 0.09, 0.046, "steel", 14, 0.006, name="collar", seg=1)


def kettlebell():
    for x, r in ((-0.37, 0.125), (-0.04, 0.155), (0.36, 0.19)):
        prof = [(r * 0.62, 0), (r * 0.72, r * 0.03)]
        for a in range(-42, 86, 14):
            prof.append((r * math.cos(math.radians(a)), r * 0.8 + r * math.sin(math.radians(a)) * 0.97))
        lathe(prof, (x, 0, 0), "dark", name="bell")
        cyl((x, r * 0.8, r * 0.82), (x, r * 0.985, r * 0.82), r * 0.5, "accent", 28, 0.006, name="badge")
        t = r * 0.175
        tube(
            [
                (x - r * 0.5, 0, r * 1.45),
                (x - r * 0.74, 0, r * 2.42),
                (x + r * 0.74, 0, r * 2.42),
                (x + r * 0.5, 0, r * 1.45),
            ],
            t,
            "steel",
            r * 0.55,
            n=12,
            name="grip",
            steps=6,
        )


def band():
    box((0.92, 0.07, 0.11), (0, 0, 1.0), "body", bev=0.02, name="board")
    for s in (-1, 1):
        beam((s * 0.43, 0, 0.05), (s * 0.43, 0, 1.02), 0.07, 0.07, name="post")
        box((0.09, 0.5, 0.07), (s * 0.43, 0, 0.035), name="foot")
    for x, zb, w, mat in ((-0.19, 0.14, 0.1, "accent"), (0.19, 0.3, 0.1, "steel")):
        cyl((x, 0.04, 1.0), (x, 0.24, 1.0), 0.042, "body", 16, 0.012, name="peg")
        cyl((x, 0.225, 1.0), (x, 0.26, 1.0), 0.062, "body", 16, 0.012, name="peg_end")
        _top, n, pts = 1.04, 10, []
        for k in range(n + 1):  # over the peg
            a = math.pi * k / n
            pts.append((x + 0.062 * math.cos(a), 0.14, 1.0 + 0.062 * math.sin(a)))
        pts += [(x - 0.085, 0.14, 0.82), (x - w, 0.14, 0.62)]
        for k in range(n + 1):  # loose loop at the bottom
            a = math.pi + math.pi * k / n
            pts.append((x + w * math.cos(a), 0.14, zb + w + w * math.sin(a)))
        pts += [(x + w, 0.14, 0.62), (x + 0.085, 0.14, 0.82)]
        t, d = 0.016, 0.05
        sweep(pts, [(-d, -t), (d, -t), (d, t), (-d, t)], mat, True, "loop", up=(0, 1, 0)).data.polygons.foreach_set(
            "use_smooth", [False] * (len(pts) * 4)
        )


def barbell():
    X = 0.54
    for s in (-1, 1):
        box((0.09, 1.18, 0.08), (s * X, 0.0, 0.04), name="foot")
        box((0.085, 0.085, 1.9), (s * X, 0.08, 0.95), cuts=3, name="upright")
        box((0.085, 0.085, 1.9), (s * X, -0.46, 0.95), cuts=3, name="upright")
        beam((s * X, -0.46, 1.866), (s * X, 0.08, 1.866), 0.072, 0.072, name="top")
        beam((s * X, 0.1, 0.66), (s * X, 0.58, 0.66), 0.07, 0.08, name="safety")
        box((0.075, 0.1, 0.1), (s * X, 0.56, 0.69), "accent", bev=0.02, name="safety_end")
        box((0.1, 0.13, 0.05), (s * X, 0.17, 1.235), "accent", bev=0.012, name="hook")
        box((0.1, 0.03, 0.11), (s * X, 0.225, 1.27), "accent", bev=0.012, name="hook_lip")
        cyl((s * 0.72, 0.165, 1.29), (s * 1.02, 0.165, 1.29), 0.036, "steel", 16, 0.008, name="sleeve")
        disc(s * 0.80, 0.165, 1.29, 0.245, 0.075)
        disc(s * 0.885, 0.165, 1.29, 0.18, 0.06, "body", "steel")
    beam((-X, -0.46, 1.866), (X, -0.46, 1.866), 0.07, 0.072, name="cross")
    beam((-X, 0.08, 1.866), (X, 0.08, 1.866), 0.07, 0.072, name="cross")
    beam((-X, -0.46, 0.3), (X, -0.46, 0.3), 0.07, 0.08, name="cross")
    cyl((-0.75, 0.165, 1.29), (0.75, 0.165, 1.29), 0.026, "steel", 12, 0.004, name="shaft", seg=1)


def bench():
    pad((0.38, 0.42, 0.1), (0, 0.46, 0.47), (4, 0, 0), name="seat")
    a = 24
    c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
    pad((0.38, 0.88, 0.1), (0, 0.22 - 0.44 * c, 0.47 + 0.44 * s), (-a, 0, 0), name="back")
    beam((0, 0.62, 0.3), (0, -0.55, 0.13), 0.09, 0.1, name="spine")
    box((0.56, 0.1, 0.08), (0, 0.62, 0.04), name="foot")
    beam((0, 0.62, 0.06), (0, 0.6, 0.42), 0.09, 0.08, name="post")
    box((0.62, 0.1, 0.08), (0, -0.6, 0.06), name="foot")
    for x in (-0.27, 0.27):
        cyl((x - 0.03, -0.68, 0.06), (x + 0.03, -0.68, 0.06), 0.06, "dark", 16, 0.01, name="wheel")
    beam((0, -0.28, 0.18), (0, -0.34, 0.68), 0.07, 0.06, "steel", name="strut")
    beam((0, 0.24, 0.27), (0, 0.2, 0.44), 0.1, 0.08, name="hinge")


def bar():
    X = 0.46
    for s in (-1, 1):
        box((0.09, 1.1, 0.08), (s * X, 0.02, 0.04), name="foot")
        beam((s * X, -0.34, 0.06), (s * X, -0.2, 2.02), 0.09, 0.09, cuts=3, name="upright")
        beam((s * X, -0.22, 1.97), (s * X, 0.1, 1.98), 0.075, 0.075, name="arm")
        beam((s * X, -0.26, 1.12), (s * X * 0.83, 0.2, 1.12), 0.08, 0.07, name="dip_arm")
        cyl((s * X * 0.86, 0.14, 1.12), (s * X * 0.7, 0.47, 1.12), 0.046, "accent", 14, 0.014, name="dip_grip")
        pad((0.13, 0.3, 0.07), (s * X * 0.92, -0.02, 1.185), (0, 0, s * 12), name="elbow", bev=0.022)
        cyl((s * X, 0.3, 0.3), (s * (X - 0.2), 0.3, 0.3), 0.035, "accent", 12, 0.01, name="step")
        beam((s * X, 0.3, 0.05), (s * X, 0.3, 0.34), 0.06, 0.06, name="step_post")
    tube(
        [(-0.66, 0.1, 1.87), (-0.46, 0.1, 2.02), (0.46, 0.1, 2.02), (0.66, 0.1, 1.87)],
        0.034,
        "steel",
        0.1,
        name="pullup",
    )
    for s in (-1, 1):
        cyl((s * 0.505, 0.1, 1.985), (s * 0.675, 0.1, 1.858), 0.047, "accent", 14, 0.014, name="pull_grip")
        cyl((s * 0.16, 0.1, 2.02), (s * 0.36, 0.1, 2.02), 0.047, "accent", 14, 0.014, name="pull_grip")
    beam((-X, -0.32, 0.32), (X, -0.32, 0.32), 0.08, 0.08, name="cross")
    beam((-X, -0.23, 1.5), (X, -0.23, 1.5), 0.06, 0.1, name="cross")
    beam((-X, -0.47, 0.04), (X, -0.47, 0.04), 0.08, 0.08, name="cross")
    pad((0.32, 0.1, 0.56), (0, -0.13, 1.45), (-4, 0, 0), name="backrest")


def cable():
    X = 0.33
    for s in (-1, 1):
        box((0.09, 0.1, 2.08), (s * X, -0.56, 1.04), cuts=3, name="upright")
        cyl((s * 0.13, -0.56, 0.1), (s * 0.13, -0.56, 2.0), 0.016, "steel", 10, 0.003, name="rod", seg=1)
    box((0.76, 0.34, 0.08), (0, -0.56, 0.04), name="base")
    box((0.76, 0.14, 0.1), (0, -0.56, 2.08), name="head")
    stack(0, -0.56, 0.5, 0.2, 0.13, 10, 0.088, 6)
    beam((0, -0.6, 2.13), (0, 0.3, 2.13), 0.1, 0.1, name="boom")
    cyl((-0.035, 0.27, 2.03), (0.035, 0.27, 2.03), 0.085, "dark", 20, 0.012, name="pulley")
    cyl((0, 0.345, 2.03), (0, 0.345, 1.8), 0.011, "steel", 8, 0.002, name="wire", seg=1)
    tube(
        [(-0.62, 0.345, 1.62), (-0.42, 0.345, 1.76), (0.42, 0.345, 1.76), (0.62, 0.345, 1.62)],
        0.03,
        "body",
        0.08,
        name="latbar",
    )
    for s in (-1, 1):
        cyl((s * 0.44, 0.345, 1.746), (s * 0.63, 0.345, 1.613), 0.043, "accent", 14, 0.012, name="lat_grip")
    beam((0, -0.5, 0.07), (0, 0.72, 0.07), 0.1, 0.09, name="spine")
    box((0.46, 0.1, 0.08), (0, 0.7, 0.04), name="foot")
    beam((0, 0.5, 0.08), (0, 0.5, 0.46), 0.09, 0.09, name="post")
    pad((0.38, 0.42, 0.1), (0, 0.52, 0.5), name="seat")
    beam((0, 0.16, 0.08), (0, 0.16, 0.72), 0.07, 0.07, name="thigh_post")
    for s in (-1, 1):
        roller(s * 0.05, s * 0.3, 0.2, 0.72, 0.07)
    # low pulley and its row handle, parked beside the spine
    cyl((0.17, -0.38, 0.2), (0.23, -0.38, 0.2), 0.075, "dark", 18, 0.012, name="low_pulley")
    cyl((0.2, -0.33, 0.26), (0.2, 0.02, 0.3), 0.011, "steel", 8, 0.002, name="wire", seg=1)
    tube([(0.2, 0.02, 0.3), (0.1, 0.14, 0.3), (0.32, 0.14, 0.3)], 0.018, "steel", 0.02, True, 8, "row_frame", 2)
    cyl((0.08, 0.14, 0.3), (0.34, 0.14, 0.3), 0.034, "accent", 12, 0.01, name="row_handle")


def legpress():
    X = 0.42
    lo, hi = Vector((0, 0.3, 0.26)), Vector((0, -0.78, 1.25))
    d = (hi - lo).normalized()
    n = Vector((0, -d.z, d.y)) * -1  # normal of the rails, up and towards the seat
    ang = math.degrees(math.atan2(d.z, -d.y))
    for s in (-1, 1):
        box((0.1, 1.9, 0.08), (s * X, 0.12, 0.04), cuts=3, name="base")
        beam(lo + Vector((s * X, 0, 0)), hi + Vector((s * X, 0, 0)), 0.085, 0.1, cuts=2, name="rail")
        beam((s * X, -0.75, 0.05), (s * X, -0.75, 1.24), 0.09, 0.09, cuts=2, name="leg")
        beam((s * X, 0.26, 0.05), (s * X, 0.26, 0.3), 0.09, 0.09, name="leg")
        c = lo + d * 0.9 + n * 0.1
        cyl(c + Vector((s * 0.3, 0, 0)), c + Vector((s * 0.72, 0, 0)), 0.034, "steel", 14, 0.008, name="peg")
        disc(s * 0.56, c.y, c.z, 0.235, 0.08)
        disc(s * 0.645, c.y, c.z, 0.19, 0.06, "body", "steel")
        beam((s * 0.3, 0.52, 0.3), (s * 0.3, 0.78, 0.56), 0.05, 0.05, "steel", name="grip_post")
        cyl((s * 0.3, 0.6, 0.6), (s * 0.3, 0.82, 0.56), 0.036, "accent", 12, 0.01, name="grip")
    c = lo + d * 0.9
    box((0.74, 0.5, 0.12), c + n * 0.1, "steel", (-ang, 0, 0), 0.02, name="sled")
    box((0.8, 0.07, 0.66), c - d * 0.28 + n * 0.3, "body", (-ang, 0, 0), 0.025, name="footplate")
    for k in (-1, 0, 1):
        box((0.68, 0.02, 0.05), c - d * 0.32 + n * (0.3 + k * 0.17), "dark", (-ang, 0, 0), 0.008, seg=1, name="tread")
    beam((-X, -0.75, 1.22), (X, -0.75, 1.22), 0.075, 0.075, name="cross")
    beam((-X, 1.02, 0.04), (X, 1.02, 0.04), 0.09, 0.07, name="cross")
    beam((0, 0.3, 0.2), (0, 1.0, 0.1), 0.12, 0.1, name="spine")
    beam((-X, 0.28, 0.2), (X, 0.28, 0.2), 0.09, 0.09, name="cross")
    pad((0.5, 0.42, 0.11), (0, 0.52, 0.3), (10, 0, 0), name="seat")
    pad((0.5, 0.8, 0.12), (0, 0.9, 0.66), (62, 0, 0), name="back")
    pad((0.3, 0.2, 0.1), (0, 1.13, 1.1), (62, 0, 0), name="head")
    beam((0, 1.02, 0.06), (0, 1.02, 0.72), 0.1, 0.08, name="back_post")


def legcurl():
    box((0.1, 1.1, 0.08), (0.26, 0.02, 0.04), name="base")
    box((0.1, 1.1, 0.08), (-0.26, 0.02, 0.04), name="base")
    beam((-0.3, -0.42, 0.04), (0.62, -0.42, 0.04), 0.1, 0.08, name="cross")
    beam((-0.3, 0.5, 0.04), (0.3, 0.5, 0.04), 0.1, 0.08, name="cross")
    for s in (-1, 1):
        beam((s * 0.2, -0.05, 0.06), (s * 0.2, -0.05, 0.5), 0.07, 0.08, name="post")
    pad((0.46, 0.5, 0.12), (0, 0.02, 0.55), (4, 0, 0), name="seat")
    pad((0.44, 0.11, 0.66), (0, -0.31, 0.92), (12, 0, 0), name="back")
    beam((0, -0.42, 0.06), (0, -0.42, 1.0), 0.1, 0.08, name="back_post")
    # lever with shin roller, thigh roller above the knee
    for s in (-1, 1):
        cyl((s * 0.25, 0.27, 0.55), (s * 0.33, 0.27, 0.55), 0.1, "body", 24, 0.016, name="cam")
        beam((s * 0.29, 0.27, 0.55), (s * 0.29, 0.66, 0.3), 0.05, 0.07, "steel", name="lever")
        beam((s * 0.3, 0.12, 0.5), (s * 0.3, 0.2, 0.8), 0.05, 0.05, "steel", name="thigh_arm")
        cyl((s * 0.34, -0.08, 0.66), (s * 0.34, 0.16, 0.66), 0.034, "accent", 12, 0.01, name="handle")
        beam((s * 0.34, -0.04, 0.66), (s * 0.22, -0.04, 0.48), 0.04, 0.04, "steel", name="handle_arm")
    roller(-0.25, 0.25, 0.66, 0.3, 0.085)
    roller(-0.25, 0.25, 0.2, 0.8, 0.07)
    # stack tower
    T = 0.62
    for y in (-0.6, -0.2):
        box((0.085, 0.08, 1.4), (T, y, 0.7), cuts=2, name="tower")
    box((0.13, 0.5, 0.09), (T, -0.4, 1.4), name="tower_top")
    box((0.24, 0.52, 0.07), (T, -0.4, 0.035), name="tower_base")
    stack(T, -0.4, 0.2, 0.3, 0.12, 9, 0.088, 6)
    cyl((T, -0.4, 0.8), (T, -0.4, 1.38), 0.014, "steel", 8, 0.003, name="rod", seg=1)


def cardio():
    box((0.1, 1.56, 0.09), (0, 0, 0.1), cuts=2, name="spine")
    for y in (-0.74, 0.74):
        box((0.62, 0.11, 0.08), (0, y, 0.04), name="foot")
    cyl((-0.09, -0.42, 0.46), (0.09, -0.42, 0.46), 0.36, "body", 40, 0.035, name="housing", seg=3)
    for s in (-1, 1):
        cyl((s * 0.085, -0.42, 0.46), (s * 0.105, -0.42, 0.46), 0.25, "accent", 36, 0.006, name="ring", seg=1)
        cyl((s * 0.095, -0.42, 0.46), (s * 0.118, -0.42, 0.46), 0.17, "body", 32, 0.006, name="cover", seg=1)
    beam((0, -0.4, 0.74), (0, -0.3, 1.36), 0.09, 0.1, name="mast")
    box((0.4, 0.06, 0.28), (0, -0.27, 1.47), "body", (-28, 0, 0), 0.025, name="console")
    box((0.31, 0.02, 0.18), (0, -0.236, 1.485), "dark", (-28, 0, 0), 0.008, name="screen")
    for s, zf, zb, lean in ((-1, 0.33, 0.2, 0.12), (1, 0.58, 0.28, -0.12)):
        x = s * 0.23
        beam((s * 0.17, -0.42, zf), (x, 0.66, zb), 0.055, 0.06, "steel", name="pedal_bar")
        t = 0.74
        yp, zp = -0.42 + 1.08 * t, zf + (zb - zf) * t
        box(
            (0.19, 0.42, 0.055),
            (x, yp, zp + 0.06),
            "dark",
            (-math.degrees(math.atan2(zf - zb, 1.08)), 0, 0),
            0.02,
            name="pedal",
        )
        beam((s * 0.06, -0.36, 0.95), (s * 0.3, -0.36, 0.95), 0.05, 0.05, name="pivot")
        tube(
            [
                (s * 0.3, -0.36 - lean * 0.8, 0.5),
                (s * 0.3, -0.36, 0.95),
                (s * 0.3, -0.3 + lean, 1.36),
                (s * 0.27, -0.1 + lean, 1.62),
            ],
            0.032,
            "body",
            0.16,
            name="arm",
        )
        cyl((s * 0.29, -0.24 + lean, 1.44), (s * 0.268, -0.085 + lean, 1.64), 0.045, "accent", 14, 0.014, name="grip")
        cyl((x - 0.03, 0.7, 0.12), (x + 0.03, 0.7, 0.12), 0.07, "accent", 18, 0.012, name="wheel")
        beam((x, 0.64, 0.1), (x, 0.64, zb), 0.04, 0.05, name="wheel_arm")


def mat():
    box((0.72, 1.42, 0.035), (0, 0.12, 0.018), "accent", bev=0.012, name="sheet")
    cyl((-0.36, -0.68, 0.13), (0.36, -0.68, 0.13), 0.13, "accent", 32, 0.02, name="roll")
    for s in (-1, 1):
        cyl((s * 0.355, -0.68, 0.13), (s * 0.366, -0.68, 0.13), 0.085, "body", 24, 0.004, name="roll_end", seg=1)
        cyl((s * 0.36, -0.68, 0.13), (s * 0.37, -0.68, 0.13), 0.03, "dark", 16, 0.002, name="roll_core", seg=1)
    for x in (-0.29, 0.29):
        box((0.03, 1.3, 0.008), (x, 0.14, 0.038), "body", bev=0.003, seg=1, name="line")


def treadmill():
    box((0.72, 1.62, 0.13), (0, 0.06, 0.12), "body", bev=0.04, seg=3, name="deck")
    box((0.5, 1.5, 0.02), (0, 0.1, 0.19), "dark", bev=0.006, seg=1, name="belt")
    for s in (-1, 1):
        box((0.09, 1.5, 0.03), (s * 0.31, 0.1, 0.195), "accent", bev=0.01, name="rail")
        beam((s * 0.33, -0.6, 0.1), (s * 0.33, -0.42, 1.22), 0.07, 0.1, cuts=2, name="upright")
        tube([(s * 0.33, -0.42, 1.2), (s * 0.33, -0.3, 1.24), (s * 0.33, 0.14, 1.12)], 0.032, "body", 0.1, name="hand")
        cyl((s * 0.33, -0.12, 1.19), (s * 0.33, 0.13, 1.123), 0.042, "accent", 14, 0.014, name="grip")
        cyl((s * 0.28, 0.84, 0.06), (s * 0.36, 0.84, 0.06), 0.06, "dark", 16, 0.01, name="foot")
    box((0.72, 0.36, 0.2), (0, -0.68, 0.16), "body", bev=0.06, seg=3, name="motor")
    box((0.74, 0.07, 0.34), (0, -0.44, 1.36), "body", (-24, 0, 0), 0.03, name="console")
    box((0.5, 0.02, 0.22), (0, -0.4, 1.375), "dark", (-24, 0, 0), 0.008, name="screen")
    beam((-0.33, -0.44, 1.2), (0.33, -0.44, 1.2), 0.07, 0.07, name="cross")


def bike():
    for y in (-0.52, 0.5):
        box((0.52, 0.1, 0.07), (0, y, 0.035), name="foot")
    beam((0, -0.52, 0.07), (0, 0.5, 0.07), 0.09, 0.08, name="spine")
    cyl((-0.045, -0.34, 0.37), (0.045, -0.34, 0.37), 0.27, "accent", 44, 0.02, name="wheel", seg=3)
    cyl((-0.055, -0.34, 0.37), (0.055, -0.34, 0.37), 0.2, "body", 40, 0.01, name="wheel_in")
    cyl((-0.065, -0.34, 0.37), (0.065, -0.34, 0.37), 0.055, "dark", 20, 0.006, name="axle")
    for s in (-1, 1):
        beam((s * 0.085, -0.34, 0.37), (s * 0.085, -0.44, 0.95), 0.04, 0.06, name="fork")
    beam((0, -0.42, 0.9), (0, 0.02, 0.36), 0.08, 0.1, cuts=1, name="down")
    beam((0, 0.02, 0.36), (0, 0.24, 0.86), 0.08, 0.1, name="seat_tube")
    beam((0, 0.02, 0.36), (0, 0.44, 0.08), 0.07, 0.08, name="stay")
    cyl((0, 0.24, 0.84), (0, 0.29, 1.0), 0.03, "steel", 14, 0.006, name="seat_post")
    box((0.2, 0.16, 0.07), (0, 0.38, 1.04), "accent", bev=0.03, seg=3, name="saddle")
    box((0.1, 0.22, 0.06), (0, 0.22, 1.045), "accent", bev=0.026, seg=3, name="saddle_nose")
    cyl((0, -0.44, 0.92), (0, -0.47, 1.12), 0.03, "steel", 14, 0.006, name="stem")
    tube(
        [(-0.22, -0.62, 1.2), (-0.22, -0.42, 1.14), (0.22, -0.42, 1.14), (0.22, -0.62, 1.2)],
        0.028,
        "body",
        0.08,
        name="bars",
    )
    for s in (-1, 1):
        cyl((s * 0.22, -0.63, 1.203), (s * 0.22, -0.48, 1.158), 0.038, "accent", 14, 0.012, name="grip")
    box((0.2, 0.03, 0.13), (0, -0.4, 1.24), "dark", (-30, 0, 0), 0.012, name="screen")
    cyl((-0.1, 0.02, 0.36), (0.1, 0.02, 0.36), 0.1, "dark", 26, 0.01, name="crank")
    for s in (-1, 1):
        beam((s * 0.12, 0.02, 0.36), (s * 0.12, 0.02 + s * 0.12, 0.36 - s * 0.12), 0.03, 0.045, "steel", name="arm")
        box((0.12, 0.09, 0.035), (s * 0.2, 0.02 + s * 0.12, 0.36 - s * 0.12), "dark", bev=0.01, name="pedal")


def rower():
    beam((0, -0.62, 0.3), (0, 1.0, 0.2), 0.1, 0.09, "steel", cuts=2, name="rail")
    box((0.5, 0.1, 0.07), (0, 0.98, 0.035), name="foot")
    beam((0, 0.98, 0.05), (0, 0.98, 0.2), 0.08, 0.07, name="post")
    box((0.5, 0.1, 0.07), (0, -0.8, 0.035), name="foot")
    cyl((-0.1, -0.72, 0.42), (0.1, -0.72, 0.42), 0.36, "body", 44, 0.04, name="housing", seg=3)
    for s in (-1, 1):
        cyl((s * 0.095, -0.72, 0.42), (s * 0.112, -0.72, 0.42), 0.25, "accent", 40, 0.006, name="ring", seg=1)
        cyl((s * 0.1, -0.72, 0.42), (s * 0.122, -0.72, 0.42), 0.17, "dark", 32, 0.006, name="mesh", seg=1)
        box((0.14, 0.05, 0.34), (s * 0.16, -0.24, 0.34), "dark", (-38, 0, 0), 0.02, name="footplate")
        box((0.15, 0.06, 0.05), (s * 0.16, -0.2, 0.4), "accent", (-38, 0, 0), 0.012, name="strap")
    cyl((-0.19, -0.3, 0.24), (0.19, -0.3, 0.24), 0.028, "steel", 12, 0.005, name="foot_axle")
    beam((0, -0.66, 0.7), (0, -0.42, 1.02), 0.05, 0.05, name="arm")
    box((0.26, 0.04, 0.2), (0, -0.38, 1.08), "dark", (-20, 0, 0), 0.02, name="screen")
    cyl((0, -0.42, 0.56), (0, -0.12, 0.56), 0.01, "steel", 8, 0.002, name="chain", seg=1)
    cyl((-0.24, -0.12, 0.56), (0.24, -0.12, 0.56), 0.03, "accent", 14, 0.01, name="handle")
    box((0.32, 0.26, 0.07), (0, 0.38, 0.34), "accent", bev=0.03, seg=3, name="seat")
    box((0.16, 0.2, 0.06), (0, 0.38, 0.28), "body", bev=0.015, name="carriage")


def smith():
    X = 0.6
    for s in (-1, 1):
        box((0.1, 1.2, 0.08), (s * X, -0.05, 0.04), name="foot")
        box((0.1, 0.1, 2.0), (s * X, -0.5, 1.0), cuts=3, name="upright")
        cyl((s * (X - 0.02), 0.1, 0.08), (s * (X - 0.02), 0.1, 2.0), 0.026, "steel", 14, 0.004, name="guide", seg=1)
        beam((s * X, -0.5, 2.0), (s * X, 0.16, 2.0), 0.09, 0.08, name="top")
        for z in (0.45, 0.8, 1.15, 1.5, 1.75):
            cyl((s * X, -0.44, z), (s * X, -0.36, z), 0.02, "dark", 10, 0.004, name="peg", seg=1)
        box((0.09, 0.12, 0.15), (s * (X - 0.02), 0.1, 1.2), "accent", bev=0.02, name="slider")
        box((0.1, 0.14, 0.07), (s * (X - 0.02), 0.1, 0.56), "accent", bev=0.02, name="stop")
        cyl((s * 0.7, 0.1, 1.2), (s * 0.99, 0.1, 1.2), 0.034, "steel", 16, 0.006, name="sleeve")
        disc(s * 0.79, 0.1, 1.2, 0.25, 0.075)
        disc(s * 0.875, 0.1, 1.2, 0.18, 0.06, "body", "steel")
    beam((-X, -0.5, 1.96), (X, -0.5, 1.96), 0.1, 0.1, name="cross")
    beam((-X, 0.14, 2.0), (X, 0.14, 2.0), 0.08, 0.08, name="cross")
    beam((-X, -0.5, 0.3), (X, -0.5, 0.3), 0.08, 0.08, name="cross")
    cyl((-0.7, 0.1, 1.2), (0.7, 0.1, 1.2), 0.026, "steel", 12, 0.004, name="bar", seg=1)


def pecdeck():
    for s in (-1, 1):
        box((0.09, 0.09, 1.86), (s * 0.27, -0.5, 0.93), cuts=3, name="upright")
        cyl((s * 0.11, -0.5, 0.1), (s * 0.11, -0.5, 1.8), 0.015, "steel", 10, 0.003, name="rod", seg=1)
        # the arms: out, down and a pad to press with
        tube(
            [(s * 0.1, -0.34, 1.8), (s * 0.52, -0.3, 1.8), (s * 0.56, 0.02, 1.74), (s * 0.56, 0.08, 1.36)],
            0.036,
            "body",
            0.12,
            name="arm",
        )
        pad((0.13, 0.1, 0.5), (s * 0.56, 0.1, 1.1), (0, 0, s * -18), name="arm_pad")
        cyl((s * 0.56, 0.08, 1.38), (s * 0.56, 0.08, 0.84), 0.024, "steel", 12, 0.004, name="arm_rod")
        box((0.09, 0.9, 0.07), (s * 0.27, -0.05, 0.035), name="foot")
    box((0.64, 0.16, 0.1), (0, -0.5, 1.86), name="head")
    box((0.7, 0.3, 0.07), (0, -0.5, 0.035), name="base")
    stack(0, -0.5, 0.42, 0.18, 0.12, 10, 0.088, 6)
    beam((0, -0.4, 1.8), (0, -0.26, 1.8), 0.12, 0.08, name="neck")
    pad((0.36, 0.11, 0.8), (0, -0.22, 1.02), (-4, 0, 0), name="back")
    beam((0, -0.3, 0.1), (0, -0.3, 1.2), 0.08, 0.06, name="back_post")
    pad((0.4, 0.42, 0.11), (0, 0.06, 0.55), (3, 0, 0), name="seat")
    beam((0, 0.06, 0.06), (0, 0.06, 0.5), 0.1, 0.1, name="post")
    beam((-0.27, 0.3, 0.05), (0.27, 0.3, 0.05), 0.08, 0.07, name="cross")


def trx():
    X = 0.56
    for s in (-1, 1):
        box((0.09, 0.95, 0.07), (s * X, 0, 0.035), name="foot")
        beam((s * X, -0.36, 0.05), (s * X, -0.05, 1.92), 0.07, 0.08, cuts=2, name="leg")
        beam((s * X, 0.36, 0.05), (s * X, 0.05, 1.92), 0.07, 0.08, cuts=2, name="leg")
        # strap, stitched adjuster and handle
        beam((s * 0.03, 0, 1.86), (s * 0.19, 0, 0.98), 0.045, 0.014, "dark", bev=0.004, seg=1, name="strap")
        box((0.07, 0.03, 0.1), (s * 0.125, 0.008, 1.34), "accent", (0, s * -10, 0), 0.01, name="adjuster")
        tube([(s * 0.19, 0, 0.98), (s * 0.09, 0, 0.8), (s * 0.29, 0, 0.8)], 0.013, "dark", 0.03, True, 8, "sling", 2)
        cyl((s * 0.09, 0, 0.8), (s * 0.29, 0, 0.8), 0.034, "accent", 16, 0.012, name="handle")
    cyl((-X - 0.06, 0, 1.92), (X + 0.06, 0, 1.92), 0.05, "steel", 20, 0.014, name="beam")
    cyl((-0.05, 0, 1.92), (0.05, 0, 1.92), 0.062, "accent", 20, 0.012, name="anchor")


def box_():
    # one big and one small box, with the usual hand holes
    for x, y, w, h in ((-0.2, -0.06, 0.78, 0.6), (0.42, 0.14, 0.44, 0.32)):
        box((w, w * 0.82, h), (x, y, h / 2), "body", bev=0.028, seg=3, name="box")
        for s in (-1, 1):
            cyl(
                (x - 0.055 * s, y + w * 0.41 - 0.004, h * 0.72),
                (x - 0.055 * s, y + w * 0.41 + 0.004, h * 0.72),
                0.034,
                "dark",
                20,
                0.001,
                name="hole",
                seg=1,
            )
        box((0.11, 0.008, 0.068), (x, y + w * 0.41, h * 0.72), "dark", bev=0.001, seg=1, name="hole")
        box((w * 0.86, w * 0.7, 0.014), (x, y, h + 0.004), "accent", bev=0.006, seg=1, name="grip")


def wheel():
    for s in (-1, 1):
        cyl((s * 0.035, 0, 0.2), (s * 0.105, 0, 0.2), 0.2, "accent", 44, 0.02, name="tyre", seg=3)
        cyl((s * 0.1, 0, 0.2), (s * 0.118, 0, 0.2), 0.125, "body", 36, 0.006, name="rim")
        cyl((s * 0.12, 0, 0.2), (s * 0.2, 0, 0.2), 0.026, "steel", 14, 0.004, name="rod")
        cyl((s * 0.19, 0, 0.2), (s * 0.43, 0, 0.2), 0.046, "dark", 18, 0.016, name="grip")
        cyl((s * 0.415, 0, 0.2), (s * 0.44, 0, 0.2), 0.054, "accent", 18, 0.01, name="cap")


def rope():
    pts, turns = [], 2.6
    for k in range(64):  # a loose coil
        a, r = 2 * math.pi * turns * k / 63, 0.34 - 0.05 * k / 63
        pts.append((r * 1.15 * math.cos(a), r * 0.8 * math.sin(a), 0.02 + 0.014 * k / 24))
    pts = [(0.62, 0.3, 0.05), (0.5, 0.16, 0.03)] + pts + [(-0.3, 0.22, 0.06), (-0.44, 0.3, 0.06)]
    tube(pts, 0.016, "body", 0.03, n=8, name="cord", steps=1)
    for (x, y), (u, v) in (((0.62, 0.3), (0.17, 0.15)), ((-0.44, 0.3), (-0.2, 0.07))):
        cyl((x, y, 0.055), (x + u, y + v, 0.055), 0.043, "accent", 18, 0.016, name="handle")
        cyl(
            (x + u * 0.92, y + v * 0.92, 0.055), (x + u * 1.08, y + v * 1.08, 0.055), 0.05, "dark", 18, 0.01, name="cap"
        )


def shell():
    """The tray: one slab with round corners."""
    global PARENT
    PARENT = None
    n, pts = 12, []
    for cx, cy, a0 in (
        (W - CORNER, D - CORNER, 0),
        (CORNER, D - CORNER, 90),
        (CORNER, CORNER, 180),
        (W - CORNER, CORNER, 270),
    ):
        for k in range(n + 1):
            a = math.radians(a0 + 90 * k / n)
            pts.append((cx + CORNER * math.cos(a), cy + CORNER * math.sin(a)))
    m = len(pts)
    V = [(x, y, -SLAB) for x, y in pts] + [(x, y, 0) for x, y in pts]
    F = [tuple(range(m))[::-1], tuple(range(m, 2 * m))] + [(k, (k + 1) % m, m + (k + 1) % m, m + k) for k in range(m)]
    bevel(obj("room", V, F, "shell"), 0.045, 4, 60)


def build():
    global PARENT
    bpy.ops.wm.read_factory_settings(use_empty=True)
    materials()
    shell()
    for k in ITEMS:
        e = bpy.data.objects.new(k, None)
        e.empty_display_size = 0.3
        bpy.context.collection.objects.link(e)
        PARENT = e
        globals().get(k + "_", globals()[k])()
        # centre the parts on the spot
        e.rotation_euler = (0, 0, math.radians(TURN.get(k, 0)))
        bpy.context.view_layer.update()
        dg = bpy.context.evaluated_depsgraph_get()
        P = np.vstack([world_mesh(o, dg)[0] for o in e.children])
        c = (P.min(0) + P.max(0)) / 2
        e.location = (SPOT[k][0] - c[0], SPOT[k][1] - c[1], 0)
    PARENT = None
    sc = bpy.context.scene
    sun = bpy.data.objects.new("key", bpy.data.lights.new("key", "SUN"))
    sun.data.energy, sun.data.angle = 3.0, math.radians(9)
    sun.rotation_euler = LIGHT_FROM.to_track_quat("Z", "Y").to_euler()
    sun.location = LIGHT_FROM * 9
    sc.collection.objects.link(sun)
    w = sc.world = bpy.data.worlds.new("ambient")
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.38
    cam = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    e = math.radians(CAM_ELEV)
    v = Vector((0, math.cos(e), math.sin(e)))
    cam.location = Vector((W / 2, D / 2, 0.4)) + v * 26
    cam.rotation_euler = v.to_track_quat("Z", "Y").to_euler()
    cam.data.angle = math.radians(18)
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = 780, 860


# ------------------------------------------------------------------ bake and export
def world_mesh(o, dg):
    """Evaluated triangles in world space: corner positions, corner normals, material per triangle, uv."""
    ev = o.evaluated_get(dg)
    me = ev.to_mesh()
    me.calc_loop_triangles()
    nv, nl, nt = len(me.vertices), len(me.loops), len(me.loop_triangles)
    co = np.empty(nv * 3)
    me.vertices.foreach_get("co", co)
    vi = np.empty(nl, int)
    me.loops.foreach_get("vertex_index", vi)
    no = np.empty(nl * 3)
    me.corner_normals.foreach_get("vector", no)
    tl = np.empty(nt * 3, int)
    me.loop_triangles.foreach_get("loops", tl)
    uv = None
    if me.uv_layers:
        uv = np.empty(nl * 2)
        me.uv_layers[0].uv.foreach_get("vector", uv)
        uv = uv.reshape(-1, 2)[tl]
    M = np.array(o.matrix_world)
    P = co.reshape(-1, 3)[vi[tl]] @ M[:3, :3].T + M[:3, 3]
    N = no.reshape(-1, 3)[tl] @ np.linalg.inv(M[:3, :3])
    N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9
    mat = me.materials[0].name.split(".")[0]
    ev.to_mesh_clear()
    if np.linalg.det(M[:3, :3]) < 0:
        P, N = P.reshape(-1, 3, 3)[:, ::-1].reshape(-1, 3), N.reshape(-1, 3, 3)[:, ::-1].reshape(-1, 3)
    return P, N, mat, uv


def weld(P, N, extra=None):
    key = np.hstack([np.round(P, 4), np.round(N * 40)] + ([np.round(extra, 4)] if extra is not None else []))
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    inv = inv.reshape(-1)
    order = np.argsort(first)  # keep authoring order, better for the vertex cache
    rank = np.empty(len(first), int)
    rank[order] = np.arange(len(first))
    return first[order], rank[inv]


def occlusion(P, N, tree, rays, reach=0.75):
    """Cosine weighted ambient occlusion per vertex, with distance falloff."""
    random.Random(7)
    dirs = []
    for i in range(rays):
        u, a = (i + 0.5) / rays, i * 2.399963
        r = math.sqrt(u)
        dirs.append((r * math.cos(a), r * math.sin(a), math.sqrt(1 - u)))
    out = np.empty(len(P))
    for i in range(len(P)):
        n = Vector(N[i])
        p = Vector(P[i]) + n * 0.004
        q = n.to_track_quat("Z", "Y")
        occ = back = 0
        for d in dirs:
            w = q @ Vector(d)
            hit = tree.ray_cast(p, w, reach)
            if hit[0] is not None:
                occ += (1 - hit[3] / reach) ** 1.2
                back += hit[1].dot(w) > 0
        out[i] = 1 - occ / rays if back < rays * 0.3 else np.nan  # nan: buried inside another part
    return out


def heal(ao, tris):
    """Vertices buried in a neighbouring part are never seen; let them borrow from visible neighbours."""
    for _ in range(12):
        bad = np.isnan(ao)
        if not bad.any():
            break
        tot, cnt = np.zeros(len(ao)), np.zeros(len(ao))
        for a, b in ((0, 1), (1, 2), (2, 0), (1, 0), (2, 1), (0, 2)):
            i, j = tris[:, a], tris[:, b]
            ok = bad[i] & ~bad[j]
            np.add.at(tot, i[ok], ao[j[ok]])
            np.add.at(cnt, i[ok], 1)
        if not cnt.any():
            break
        ao = np.where(cnt > 0, tot / np.maximum(cnt, 1), ao)
    return np.where(np.isnan(ao), 0.85, ao)


def export():
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    parts = {}
    for o in bpy.context.scene.objects:
        if o.type != "MESH":
            continue
        P, N, m, _ = world_mesh(o, dg)
        if o.name == "room":
            SP, SN = P, N
        if o.parent and o.parent.name in ITEMS:
            parts.setdefault(o.parent.name, {}).setdefault(m, []).append((P, N))

    blob, views, acc, meshes, nodes = bytearray(), [], [], [], []

    def view(a, target=None):
        while len(blob) % 4:
            blob.append(0)
        views.append(
            {"buffer": 0, "byteOffset": len(blob), "byteLength": a.nbytes, **({"target": target} if target else {})}
        )
        blob.extend(a.tobytes())
        return len(views) - 1

    def accessor(a, ctype, typ, norm=False, stride=None, lohi=None, target=34962):
        i = view(a, target)
        if stride:
            views[i]["byteStride"] = stride
        d = {"bufferView": i, "componentType": ctype, "count": len(a), "type": typ}
        if norm:
            d["normalized"] = True
        if lohi:
            d["min"], d["max"] = lohi
        acc.append(d)
        return len(acc) - 1

    def yup(A):
        return np.stack([A[:, 0], A[:, 2], -A[:, 1]], 1)

    def primitive(P, N, ao=None, uv=None):
        """Quantised primitive (16 bit positions, 8 bit normals); returns mesh node transform."""
        sel, idx = weld(P, N, uv)
        p, n = P[sel], N[sel]
        c = (p.min(0) + p.max(0)) / 2
        s = float(np.abs(p - c).max()) or 1
        q = np.zeros((len(p), 4), np.int16)
        q[:, :3] = np.round((p - c) / s * 32767)
        nn = np.zeros((len(p), 4), np.int8)
        nn[:, :3] = np.round(n * 127)
        at = {
            "POSITION": accessor(
                q, 5122, "VEC3", True, 8, ([int(v) for v in q[:, :3].min(0)], [int(v) for v in q[:, :3].max(0)])
            ),
            "NORMAL": accessor(nn, 5120, "VEC3", True, 4),
        }
        if ao is not None:
            a = np.full((len(p), 4), 255, np.uint8)
            a[:, :3] = np.round(ao(sel, idx.reshape(-1, 3)) * 255)[:, None]
            at["COLOR_0"] = accessor(a, 5121, "VEC4", True, 4)
        if uv is not None:
            at["TEXCOORD_0"] = accessor(
                np.round(np.clip(uv[sel], 0, 1) * 65535).astype(np.uint16), 5123, "VEC2", True, 4
            )
        ix = accessor(idx.astype(np.uint16), 5123, "SCALAR", target=34963)
        return at, ix, c, s, len(p)

    mats = ["body", "accent", "dark", "steel", "shell"]
    total, report = 0, {}
    roots = []
    for k in ITEMS:
        O = np.array(bpy.data.objects[k].matrix_world.translation)
        allp = np.vstack([p for l in parts[k].values() for p, _ in l]) - O
        # an item can stand alone, so only its own parts and the floor shade it
        V = np.vstack([p for l in parts[k].values() for p, _ in l] + [SP])
        tree = BVHTree.FromPolygons(V.tolist(), np.arange(len(V)).reshape(-1, 3).tolist())
        kids = []
        for m, l in parts[k].items():
            P, N = np.vstack([a for a, _ in l]), np.vstack([b for _, b in l])

            def ao(sel, tri, P=P, N=N):
                return np.clip(heal(occlusion(P[sel], N[sel], tree, 40 if DRAFT else 160), tri), 0, 1)

            at, ix, c, s, nv = primitive(yup(P - O), yup(N), ao)
            total += nv
            report[k] = report.get(k, 0) + nv
            meshes.append(
                {"name": f"{k}_{m}", "primitives": [{"attributes": at, "indices": ix, "material": mats.index(m)}]}
            )
            nodes.append(
                {
                    "name": f"{k}_{m}",
                    "mesh": len(meshes) - 1,
                    "translation": [round(float(v), 5) for v in c],
                    "scale": [round(s, 6)] * 3,
                }
            )
            kids.append(len(nodes) - 1)
        q = yup(allp)
        nodes.append(
            {
                "name": k,
                "children": kids,
                "translation": [round(float(v), 4) for v in yup(O[None])[0]],
                "extras": {
                    "min": [round(float(v), 3) for v in q.min(0)],
                    "max": [round(float(v), 3) for v in q.max(0)],
                    "spot": SPOT[k],
                },
            }
        )
        roots.append(len(nodes) - 1)
    at, ix, c, s, nv = primitive(yup(SP), yup(SN))
    meshes.append({"name": "room", "primitives": [{"attributes": at, "indices": ix, "material": 4}]})
    nodes.append({"name": "room", "mesh": len(meshes) - 1, "translation": [float(v) for v in c], "scale": [s] * 3})
    roots.append(len(nodes) - 1)

    def gl(v):
        return [round(float(a), 4) for a in (v.x, v.z, -v.y)]

    doc = {
        "asset": {"version": "2.0", "generator": "room.py"},
        "extensionsUsed": ["KHR_mesh_quantization"],
        "extensionsRequired": ["KHR_mesh_quantization"],
        "scene": 0,
        "scenes": [{"nodes": roots, "extras": {"light": gl(LIGHT_FROM), "size": [W, D], "elev": CAM_ELEV}}],
        "nodes": nodes,
        "meshes": meshes,
        "materials": [
            {
                "name": m,
                "pbrMetallicRoughness": {
                    "baseColorFactor": [*VIEW_COL[m], 1],
                    "metallicFactor": 0,
                    "roughnessFactor": 0.75,
                },
            }
            for m in mats
        ],
        "accessors": acc,
        "bufferViews": views,
        "buffers": [
            {"byteLength": len(blob), "uri": "data:application/octet-stream;base64," + base64.b64encode(blob).decode()}
        ],
    }
    out = os.path.join(HERE, "room-model.json")
    json.dump(doc, open(out, "w"), separators=(",", ":"))
    print("vertices", total, report, "json KB", os.path.getsize(out) // 1024)


os.makedirs(os.path.join(HERE, "shots"), exist_ok=True)
if "--export" in ARGS:
    bpy.ops.wm.open_mainfile(filepath=os.path.abspath(ARGS[ARGS.index("--export") + 1]))
else:
    build()
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "room.blend"), compress=True)
export()
