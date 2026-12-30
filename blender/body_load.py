# The base mesh is MakeHuman's, released under CC0.
import numpy as np, os

D = os.environ.get("MAKEHUMAN", "makehuman/data").rstrip("/") + "/"


def load():
    V, F, J, g = [], [], {}, None
    for line in open(D + "3dobjs/base.obj"):
        if line.startswith("v "):
            V.append([float(x) for x in line.split()[1:4]])
        elif line.startswith("g "):
            g = line.split()[1]
        elif line.startswith("f "):
            f = [int(x.split("/")[0]) - 1 for x in line.split()[1:]]
            if g == "body":
                F.append(f)
            elif g.startswith("joint-"):
                J.setdefault(g[6:], set()).update(f)
    V = np.array(V)

    def add(name, w):
        for line in open(D + "targets/macrodetails/" + name):
            if line[0] == "#" or not line.strip():
                continue
            i, x, y, z = line.split()
            V[int(i)] += w * np.array([float(x), float(y), float(z)])

    for r in ("african", "asian", "caucasian"):
        add(f"{r}-male-young.target", 1 / 3)
    add("universal-male-young-maxmuscle-averageweight.target", 0.78)
    add("universal-male-young-averagemuscle-averageweight.target", 0.22)
    add("proportions/male-young-maxmuscle-averageweight-idealproportions.target", 0.6)
    J = {k: V[list(v)].mean(0) for k, v in J.items()}
    return V, F, J


if __name__ == "__main__":
    V, F, J = load()
    u = np.unique(np.concatenate(F))
    print(len(u), len(F), V[u].min(0), V[u].max(0))
    for k in (
        "neck",
        "l-clavicle",
        "l-scapula",
        "l-shoulder",
        "l-elbow",
        "l-hand",
        "spine-1",
        "spine-2",
        "spine-3",
        "spine-4",
        "pelvis",
        "l-upper-leg",
        "l-knee",
        "l-ankle",
        "head",
        "mouth",
    ):
        print(k, J.get(k))
