"""Writes public/pool.js: every exercise a workout can be built from, what it needs and its video."""

import json

exercises = json.load(open("tools/data/exercises.json"))
demos = json.load(open("tools/data/demos.json"))

lines = []
for x in exercises:
    d = demos.get(x["title"])
    if d:
        x["demo"] = {"video": d["video"], "from": d.get("from") or 0, "to": d.get("to"), "by": d["by"]}
    lines.append("  " + json.dumps(x, ensure_ascii=False, separators=(",", ":")) + ",\n")

with open("public/pool.js", "w") as f:
    f.write("// Built by tools/build_pool.py.\nexport const POOL = [\n" + "".join(lines) + "]\n")

print(len(exercises), "exercises,", sum(x["title"] in demos for x in exercises), "with a video")
