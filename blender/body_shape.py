# Base mesh to a clean mannequin: lowered arms, plain head, one even surface.
import numpy as np, bpy, bmesh
from body_load import load


def ease(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def turn(P, c, ang, w):
    a = ang * w
    d = P - c
    o = P.copy()
    o[:, 0] = c[0] + d[:, 0] * np.cos(a) - d[:, 1] * np.sin(a)
    o[:, 1] = c[1] + d[:, 0] * np.sin(a) + d[:, 1] * np.cos(a)
    return o


def shaped(voxel=0.075):
    V, F, J = load()
    used = np.unique(np.concatenate(F))
    m = np.full(len(V), -1)
    m[used] = range(len(used))
    P = V[used]
    F = [[int(m[i]) for i in f] for f in F]
    s = np.sign(P[:, 0])
    Q = P.copy()
    Q[:, 0] = abs(Q[:, 0])
    sh, el = J["l-shoulder"], J["l-elbow"]
    ax = (el - sh) / np.linalg.norm(el - sh)
    t = (Q - sh) @ ax
    w = ease(t, -0.6, 1.0)
    line = 1.75 + np.clip(5.2 - Q[:, 1], 0, 9) * 0.42
    w = w * ease(Q[:, 0] - line, -0.25, 0.3)
    w[Q[:, 1] < 0.2] = 0
    Q = turn(Q, sh, -np.radians(24), w)
    # forearm hangs, fingers a little thicker
    a = w > 0.98
    e2 = turn(el[None], sh, -np.radians(24), np.ones(1))[0]
    k = ease(-(Q[:, 1] - e2[1]), -0.45, 0.55) * a
    ang = np.radians(24) * k
    d = Q - e2
    Q[:, 1] = np.where(a, e2[1] + d[:, 1] * np.cos(ang) + d[:, 2] * -np.sin(ang), Q[:, 1])
    Q[:, 2] = np.where(a, e2[2] + d[:, 1] * np.sin(ang) + d[:, 2] * np.cos(ang), Q[:, 2])
    N = np.zeros_like(Q)
    for f in F:
        A, B, C = Q[f[0]], Q[f[1]], Q[f[2]]
        n = np.cross(B - A, C - A)
        for i in f:
            N[i] += n
    N /= np.linalg.norm(N, axis=1)[:, None] + 1e-9
    N[s < 0] *= -1
    hd = a * ease(-(Q[:, 1] - J["l-elbow"][1]), 2.35, 2.75)
    Q += N * (0.065 * hd)[:, None]
    # legs a little closer
    hip = J["l-upper-leg"]
    Q = turn(Q, hip, -np.radians(2.5), ease(-Q[:, 1], -0.6, 1.2) * (w < 0.01))
    P = Q
    P[:, 0] *= np.where(s == 0, 1, s)
    me = bpy.data.meshes.new("b")
    me.from_pydata([(x, -z, y) for x, y, z in P], [], F)
    ob = bpy.data.objects.new("Body", me)
    bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    r = ob.modifiers.new("r", "REMESH")
    r.mode = "VOXEL"
    r.voxel_size = voxel
    r.use_smooth_shade = True
    bpy.ops.object.modifier_apply(modifier="r")
    bm = bmesh.new()
    bm.from_mesh(me)
    seen = set()
    best = []
    for v in bm.verts:
        if v in seen:
            continue
        st = [v]
        seen.add(v)
        isl = []
        while st:
            a = st.pop()
            isl.append(a)
            for e in a.link_edges:
                b = e.other_vert(a)
                if b not in seen:
                    seen.add(b)
                    st.append(b)
        if len(isl) > len(best):
            best = isl
    keep = set(best)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v not in keep], context="VERTS")
    bm.to_mesh(me)
    bm.free()
    return ob, J


def pts(ob):
    a = np.empty(len(ob.data.vertices) * 3, np.float32)
    ob.data.vertices.foreach_get("co", a)
    a = a.reshape(-1, 3)
    return np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1).astype(float)


def put(ob, P):
    ob.data.vertices.foreach_set("co", np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1).astype(np.float32).ravel())
    ob.data.update()


def edges(ob):
    e = np.empty(len(ob.data.edges) * 2, int)
    ob.data.edges.foreach_get("vertices", e)
    return e.reshape(-1, 2)


def relax(P, E, w, n, k=0.5, back=0):
    n0 = len(P)
    deg = np.bincount(E.ravel(), minlength=n0)[:, None]
    for i in range(n):
        for f in (k, -back) if back else (k,):
            S = (
                np.stack(
                    [
                        np.bincount(E[:, 0], P[E[:, 1], a], n0) + np.bincount(E[:, 1], P[E[:, 0], a], n0)
                        for a in range(3)
                    ],
                    1,
                )
                / deg
            )
            P = P + (S - P) * w[:, None] * f
    return P


def head(P, E):
    # A plain head: low order harmonics keep skull and jaw, lose face and ears.
    from scipy.special import sph_harm_y

    c = np.array([0, 7.85, 0.35])
    d = P - c
    r = np.linalg.norm(d, axis=1)
    th = np.arccos(d[:, 1] / r)
    ph = np.arctan2(d[:, 0], d[:, 2])
    top = P[:, 1] > 6.6
    ear = (abs(P[:, 0]) > 0.72) & (P[:, 1] > 7.2) & (P[:, 1] < 8.5)
    B = []
    for l in range(6):
        for m in range(l + 1):
            B.append(sph_harm_y(l, m, th, ph).real)
    B = np.stack(B, 1)
    fit = top & ~ear & (P[:, 1] > 6.9)
    co = np.linalg.lstsq(B[fit], r[fit], rcond=None)[0]
    R = B @ co
    w = ease(P[:, 1] + 0.35 * np.clip(P[:, 2], -1, 1.2) * 0, 6.9, 7.35) * (np.abs(P[:, 0]) < 1.6)
    return P + (c + d / r[:, None] * R[:, None] - P) * w[:, None]


def make(voxel=0.075):
    ob, J = shaped(voxel)
    P = pts(ob)
    E = edges(ob)
    P = head(P, E)
    P = relax(P, E, ease(P[:, 1], 6.2, 6.8), 12)
    x = abs(P[:, 0])
    arm = ease(-P[:, 1], -5.9, -5.2) * ease(P[:, 1], 4.0, 4.6) * ease(x, 1.5, 1.9)
    P = relax(P, E, arm, 6)
    foot = ease(-P[:, 1], 7.2, 7.6)
    P = relax(P, E, foot, 14)
    hand = (x > 2.6) & (P[:, 1] < 2.2) & (P[:, 1] > -1.8)
    P = relax(P, E, hand * 1.0, 2)
    P = relax(P, E, np.ones(len(P)), 3, 0.5, 0.52)
    P[:, 0] = P[:, 0]
    put(ob, P)
    return ob, J
