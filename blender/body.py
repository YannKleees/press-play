"""Builds the body: python3 body.py [output folder]
Writes body-model.json (mesh), body-map.png (muscle pieces and their edges) and body.blend.
Start mesh: MakeHuman base mesh and body shapes, CC0 1.0. Set MAKEHUMAN to its data folder."""

import sys, json, base64
import numpy as np, bpy
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, distance_transform_edt, map_coordinates
from body_shape import make, pts, put, edges, relax, ease
from body_muscles import FRONT, BACK

KEYS = [
    "skin",
    "chest",
    "abdominals",
    "shoulders",
    "biceps",
    "forearms",
    "quadriceps",
    "adductors",
    "abductors",
    "traps",
    "upper_back",
    "lats",
    "triceps",
    "lower_back",
    "glutes",
    "hamstrings",
    "calves",
]
X0, X1, Y0, Y1 = -0.25, 3.95, -8.4, 9.3  # window of the map
W, H = 512, 2048
REACH = 0.4  # distance that fills one byte


def side(pieces, up=2):
    w, h = W * up, H * up
    sx, sy = w / (X1 - X0), h / (Y1 - Y0)
    1 / sy
    taken = np.zeros((h, w), bool)
    ids = np.zeros((h, w), np.uint8)
    dist = np.zeros((h, w))
    yy, xx = np.mgrid[0:h, 0:w]
    for key, p in pieces:
        im = Image.new("L", (w, h))
        ImageDraw.Draw(im).polygon([((x - X0) * sx, (Y1 - y) * sy) for x, y in p], fill=255)
        m = gaussian_filter(np.asarray(im, float) / 255, (0.055 * sy, 0.055 * sx)) > 0.5
        free = distance_transform_edt(~taken, sampling=(1 / sy, 1 / sx)) > 0.045 if taken.any() else ~taken
        m &= free
        d = distance_transform_edt(m, sampling=(1 / sy, 1 / sx))
        ids[m] = KEYS.index(key)
        dist = np.maximum(dist, d)
        taken |= m
    # past the middle line only the edge counts, so both halves meet cleanly
    return ids[up // 2 :: up, up // 2 :: up], dist.reshape(H, up, W, up).mean((1, 3))


def main(out="."):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    ob, J = make(0.062)
    f, b = side(FRONT), side(BACK)
    img = np.zeros((H, W * 2, 3), np.uint8)
    for i, (ids, d) in enumerate((f, b)):
        img[:, i * W : (i + 1) * W, 0] = ids * 15
        img[:, i * W : (i + 1) * W, 1] = np.clip(d / REACH, 0, 1) * 255
    Image.fromarray(img).save(f"{out}/body-map.png", optimize=True)

    # real volume: every piece swells a little, the edges stay low
    def normals():
        n = np.empty(len(ob.data.vertices) * 3, np.float32)
        ob.data.vertices.foreach_get("normal", n)
        n = n.reshape(-1, 3)
        return np.stack([n[:, 0], n[:, 2], -n[:, 1]], 1).astype(float)

    P, N, E = pts(ob), normals(), edges(ob)
    S = relax(N, E, np.ones(len(N)), 6)
    S /= np.linalg.norm(S, axis=1)[:, None]

    def read(a, P, o=1):
        return map_coordinates(
            a,
            [(Y1 - P[:, 1]) / (Y1 - Y0) * H - 0.5, (abs(P[:, 0]) - X0) / (X1 - X0) * W - 0.5],
            order=o,
            mode="nearest",
        )

    def lift(ids, d):
        h = np.where(ids > 0, 1 - (1 - np.clip(d / 0.3, 0, 1)) ** 2, 0)
        a = np.array(
            [0, 0.085, 0.06, 0.075, 0.085, 0.05, 0.09, 0.05, 0.05, 0.07, 0.06, 0.075, 0.08, 0.06, 0.05, 0.075, 0.08]
        )[ids]
        return gaussian_filter(h * a - 0.03 * (ids > 0), (3, 3))

    k = ease(S[:, 2], -0.35, 0.35)
    up = read(lift(*f), P) * k + read(lift(*b), P) * (1 - k)
    put(ob, P + S * up[:, None])
    P = pts(ob)
    P = relax(P, E, np.ones(len(P)), 2, 0.4, 0.42)
    put(ob, P)
    m = ob.modifiers.new("d", "DECIMATE")
    m.ratio = float(sys.argv[2]) if len(sys.argv) > 2 else 0.36
    m.use_symmetry = False
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier="d")
    ob.data.calc_loop_triangles()
    T = np.array([t.vertices for t in ob.data.loop_triangles])
    P, N, E = pts(ob), normals(), edges(ob)
    S = relax(N, E, np.ones(len(N)), 4)
    S /= np.linalg.norm(S, axis=1)[:, None]
    ids = np.where(S[:, 2] > 0, read(f[0], P, 0), read(b[0], P, 0))
    # soft shadow in armpits, between the legs, under the chin
    from mathutils.bvhtree import BVHTree
    from mathutils import Vector

    tree = BVHTree.FromPolygons(P.tolist(), T.tolist())
    dirs = []
    for i in range(48):
        u = (i + 0.5) / 48
        a = i * 2.399963
        r = u**0.5
        dirs.append((r * np.cos(a), r * np.sin(a), (1 - u) ** 0.5))
    ao = np.empty(len(P))
    for i in range(len(P)):
        n = Vector(N[i])
        q = n.to_track_quat("Z", "Y")
        p = Vector(P[i]) + n * 0.02
        o = 0
        for d in dirs:
            hit = tree.ray_cast(p, q @ Vector(d), 2.6)
            if hit[0] is not None:
                o += 1 - hit[3] / 2.6
        ao[i] = 1 - o / 48
    ao = relax(np.stack([ao] * 3, 1), E, np.ones(len(P)), 2)[:, 0]
    lo, hi = P.min(0), P.max(0)

    def q(a):
        return base64.b64encode(a.tobytes()).decode()

    assert len(P) < 65536
    json.dump(
        {
            "keys": KEYS,
            "window": [X0, X1, Y0, Y1],
            "reach": REACH,
            "lo": lo.round(5).tolist(),
            "hi": hi.round(5).tolist(),
            "n": len(P),
            "position": q(((P - lo) / (hi - lo) * 65535).round().astype("<u2")),
            "normal": q((N * 127).round().astype("i1")),
            "side": q((S[:, 2] * 127).round().astype("i1")),
            "ao": q((ao.clip(0, 1) * 255).round().astype("u1")),
            "muscle": q(ids.astype("u1")),
            "index": q(T.astype("<u2")),
        },
        open(f"{out}/body-model.json", "w"),
        separators=(",", ":"),
    )
    col = ob.data.color_attributes.new("Muscles", "FLOAT_COLOR", "POINT")
    pal = np.random.default_rng(3).uniform(0.15, 0.9, (len(KEYS), 4))
    pal[:, 3] = 1
    pal[0, :3] = 0.05
    col.data.foreach_set("color", pal[ids].astype(np.float32).ravel())
    mt = bpy.data.materials.new("Body")
    mt.use_nodes = True
    nt = mt.node_tree
    a = nt.nodes.new("ShaderNodeVertexColor")
    a.layer_name = "Muscles"
    nt.links.new(a.outputs[0], nt.nodes["Principled BSDF"].inputs["Base Color"])
    ob.data.materials.append(mt)
    bpy.ops.wm.save_as_mainfile(filepath=f"{out}/body.blend", compress=True)
    print(len(P), len(T))
    return ob


if __name__ == "__main__":
    main(*sys.argv[1:2])
