# Turns the hand-checked video lists into public/videos.js. Every name maps to one real Hevy exercise.
import json, re, sys

T = {e["title"]: e for e in json.load(open(sys.argv[1])).values()}
MOBILITY = {"R3WDe7byUXo", "vYEeGGbsp_s", "hRZoqbEpqnY"}
DB = {
    "TRUjmUacLrI",
    "RD8daKkeWNI",
    "C1HcGNvm5Ug",
    "-AW9AT8JTUA",
    "pnnRUJzUJzM",
    "8482aSMKAPg",
    "8Ow41XXSdXg",
    "pHu1qU-BEic",
}
# Segments that contain work and rest together, because the creator published only the starts.
MIXED = {
    "Jf5_PJCFs-g",
    "C1HcGNvm5Ug",
    "pnnRUJzUJzM",
    "8Ow41XXSdXg",
    "pHu1qU-BEic",
    "vYEeGGbsp_s",
    "dVUxsdNSxTY",
    "6XhCGmJrs50",
    "X_ZJpZgRecI",
}
# Work seconds the creator states for videos whose segments also contain the rest.
WORK = {
    "Jf5_PJCFs-g": 20,
    "C1HcGNvm5Ug": 40,
    "pnnRUJzUJzM": 35,
    "8Ow41XXSdXg": 40,
    "pHu1qU-BEic": 40,
    "vYEeGGbsp_s": 30,
}
PAUSE = re.compile(
    r"^(rest|pause|break|intro|outro|get ready|warm[- ]?up|cool[- ]?down|end|ende|recovery|water)\b", re.I
)
# First match wins. The second name is used when the video needs dumbbells.
RULES = [
    (r"single arm row|bent over .*row|^gorilla", "Bent Over Row (Dumbbell)"),
    (r"rear delt|reverse fly", "Rear Delt Reverse Fly (Dumbbell)"),
    (r"upright row", "Upright Row (Dumbbell)"),
    (r"arnold", "Arnold Press (Dumbbell)"),
    (r"thruster", "Thruster (Kettlebell)"),
    (r"tate|wide-elbow", "Wide-Elbow Triceps Press (Dumbbell)"),
    (r"kickbacks", "Triceps Kickback (Dumbbell)"),
    (r"skull crushers", "Skullcrusher (Dumbbell)"),
    (r"overhead tricep", "Triceps Extension (Dumbbell)"),
    (r"hammer curl", "Hammer Curl (Dumbbell)"),
    (r"curl", "Bicep Curl (Dumbbell)"),
    (r"shrug", "Shrug (Dumbbell)"),
    (r"floor fly|chest fly|low-high fly", "Chest Fly (Dumbbell)"),
    (r"floor press|squeeze press|chest press", "Floor Press (Dumbbell)"),
    (r"lateral.*raise", "Lateral Raise (Dumbbell)"),
    (
        r"lying overhead press|w press|lat pull ?down|w superman|heben|fliegen|vor/rück|ziehen|paddeln|beine anwinkeln|press up|lower back push|lying arm raises|back hold|single arm lifts|superman",
        "Superman",
    ),
    (r"shoulder press|overhead press|single-arm press|dumbbell punches", "Shoulder Press (Dumbbell)"),
    (r"bird dog|vierfüßler|opposite leg", "Bird Dog"),
    (r"cat ?.?cow", "Stretching"),
    (r"b-stance|single leg deadlift", "Single Leg Romanian Deadlift (Dumbbell)"),
    (r"sumo deadlift", "Deadlift (Dumbbell)"),
    (r"romanian|staggered deadlift", "Romanian Deadlift (Dumbbell)"),
    (r"frog pump", "Frog Pumps (Dumbbell)"),
    (r"frog extension", "Glute Bridge"),
    (r"single leg glute bridge", "Single Leg Glute Bridge"),
    (r"glute bridge|hip raises|hamstring walkout", "Glute Bridge", "Hip Thrust (Dumbbell)"),
    (r"bulgarian", "Bulgarian Split Squat (Dumbbell)"),
    (r"step up", "Step Up"),
    (r"curtsy", "Lateral Lunge", "Curtsy Lunge (Dumbbell)"),
    (r"lateral lunge|side lunge", "Lateral Lunge"),
    (r"jumping lunge|jump split|split jump", "Jumping Lunge"),
    (r"reverse lunge", "Reverse Lunge", "Reverse Lunge (Dumbbell)"),
    (r"lunge", "Lunge", "Split Squat (Dumbbell)"),
    (r"calf hop|calf raise", "Standing Calf Raise", "Standing Calf Raise (Dumbbell)"),
    (r"suitcase hold", "Suitcase Carry (Dumbbell)"),
    (r"bear squat push", "Push Up"),
    (r"jump squat|squat jump|pop squat|squat jack|drop squat|squat pulses with jump|lateral squat walk", "Jump Squat"),
    (r"staggered squat", "Split Squat (Dumbbell)"),
    (r"sumo squat|wide squat", "Sumo Squat", "Sumo Squat (Dumbbell)"),
    (r"side to side squat|squat walk", "Lateral Squat"),
    (r"goblet", "Goblet Squat"),
    (r"squat", "Squat (Bodyweight)", "Squat (Dumbbell)"),
    (r"spider(man)? push", "Push Up"),
    (r"diamond|narrow push|skullcrusher push", "Diamond Push Up"),
    (r"pike push", "Pike Pushup"),
    (r"kneeling push", "Kneeling Push Up"),
    (r"commando|up downs|plank to push", "Plank Pushup"),
    (r"push[- ]?up", "Push Up"),
    (r"sprawl|burpee", "Burpee"),
    (r"shoulder tap", "Shoulder Taps"),
    (r"mountain climber|spider climber|plank knee tuck", "Mountain Climber"),
    (r"high knee|speed skater", "High Knees"),
    (r"side plank", "Side Plank"),
    (r"plank|side to side", "Plank"),
    (r"hollow|banane|banana", "Hollow Rock"),
    (r"bicycle|criss cross", "Bicycle Crunch"),
    (r"oblique|side crunch|standing crunch|hip drop", "Oblique Crunch"),
    (r"reverse crunch|hip lift", "Reverse Crunch"),
    (r"flutter|lateral kicks", "Flutter Kicks"),
    (r"leg raise|leg lift", "Lying Leg Raise"),
    (r"twist|cross punches", "Russian Twist (Bodyweight)"),
    (r"toe touch", "Toe Touch"),
    (r"heel tap", "Heel Taps"),
    (r"jackknife|klappmesser|lemon|in and outs|full extension", "Jackknife Sit Up"),
    (r"package|starfish", "V Up"),
    (r"crunch|lean back", "Crunch"),
]


def find(name, vid):
    if vid in MOBILITY:
        return "Stretching"
    for pat, *to in RULES:
        if re.search(pat, name.lower()):
            return to[-1] if vid in DB else to[0]


def sec(t):
    p = [int(x) for x in t.split(":")]
    return sum(x * 60**i for i, x in enumerate(reversed(p)))


POOLED = {x["title"] for x in json.load(open("tools/data/exercises.json"))}
out, used, log = [], set(), {}
for v in json.load(open("tools/data/follow_along.json")):
    rows = []
    for line in v["text"].splitlines():
        t, name = line.strip().split(" ", 1)
        rows.append([sec(t), name.strip()])
    items = []
    for i, (t, name) in enumerate(rows):
        n = (rows[i + 1][0] if i + 1 < len(rows) else v["len"]) - t
        if PAUSE.match(name):
            items.append({"name": "Rest", "sec": n, "rest": True, "t": t})
            continue
        to = find(name, v["video"])
        if not to:
            sys.exit(f"no rule for {name} in {v['video']}")
        used.add(to)
        log.setdefault(to, set()).add(name)
        items.append({"name": to, "say": name, "sec": n, "rest": False, "t": t})
    while items and items[0]["rest"]:
        items.pop(0)
    while items and items[-1]["rest"]:
        items.pop()
    start = items[0]["t"]
    for x in items:
        del x["t"]
    out.append(
        {
            "id": "v" + v["video"],
            "video": v["video"],
            "title": v["title"],
            "by": v["by"],
            "len": v["len"],
            "start": start,
            "sure": True,
            "needs": ["dumbbells"] if v["video"] in DB else [],
            "mixed": v["video"] in MIXED,
            "work": WORK.get(v["video"]),
            "calm": v["video"] in MOBILITY,
            "items": items,
        }
    )
# The second library names the Hevy exercise itself. "follow" runs in real time, "guide" shows one exercise after another.
import glob

GEARS = {
    "dumbbells",
    "kettlebell",
    "band",
    "bench",
    "barbell",
    "bar",
    "cable",
    "legpress",
    "legcurl",
    "cardio",
    "mat",
    "treadmill",
    "bike",
    "rower",
    "smith",
    "pecdeck",
    "trx",
    "box",
    "wheel",
    "rope",
}
NEAR = {
    ("seated row", "band"): "Bent Over Row (Band)",
    ("single arm seated row", "band"): "Bent Over Row (Band)",
    ("back lunge", "band"): "Reverse Lunge",
    ("front squat", "smith"): "Squat (Smith Machine)",
    ("sumo squat", "smith"): "Squat (Smith Machine)",
    ("lunge", "smith"): "Lunge",
    ("single leg romanian deadlift", "smith"): "Romanian Deadlift (Smith Machine)",
    ("walking lunge drop set", ""): "Lunge",
    ("incline bench press", ""): "Incline Bench Press (Dumbbell)",
}
DROP = {"sCQI1EUE7bo", "ck1ge8luvHo", "iQAE_rougws"}  # parts or equipment too vague, or a title we do not want
seen, skipped = {v["video"] for v in out}, []
for v in [v for f in sorted(glob.glob("tools/data/videos/*.json")) for v in json.load(open(f))]:
    rows, needs = v["items"], [g for g in v["gear"]]
    for x in rows:
        if not x.get("hevy"):
            x["hevy"] = NEAR.get(
                (
                    re.sub(r",? (left|right|(first|second) side)$", "", x["name"].lower()),
                    next((g for g in needs if g in ("band", "smith")), ""),
                )
            ) or NEAR.get((x["name"].lower(), ""))
    real = [x for x in rows if x.get("hevy") in T]
    unnamed = [x["name"] for x in rows if not x.get("hevy") and not PAUSE.match(x["name"])]
    guide = v["kind"] == "guide"
    why = (
        "dropped by hand"
        if v["video"] in DROP
        else "twice"
        if v["video"] in seen
        else "unknown gear"
        if set(needs) - GEARS
        else "needs " + ", ".join(v["other"])
        if v.get("other") and not guide
        else "too few exercises"
        if len(real) < (4 if guide else 2)
        else f"no Hevy exercise for {unnamed}"
        if len(unnamed) > len(real)
        else ""
    )
    if why:
        skipped.append(f"{v['title'][:60]}: {why}")
        continue
    seen.add(v["video"])
    base = {
        "id": "v" + v["video"],
        "video": v["video"],
        "title": v["title"],
        "by": v["by"],
        "len": v["len"],
        "needs": needs,
        "also": v.get("other") or None,
        "sure": True,
        "calm": False,
    }
    ends = [rows[i + 1]["t"] if i + 1 < len(rows) else v["len"] for i in range(len(rows))]
    if v["kind"] == "guide":
        parts, last = [], None
        for x, end in zip(rows, ends):
            if x.get("hevy") not in T:
                continue
            if last and last[0] == x["hevy"]:
                last[4] = end
                continue
            goal = re.match(r"\d+", str(x.get("reps") or ""))
            last = [x["hevy"], min(6, x.get("sets") or 3), int(goal[0]) if goal else 10, x["t"], end]
            parts.append(last)
            used.add(x["hevy"])
        out.append(base | {"guide": parts, "start": 0})
        continue
    items = []
    for x, end in zip(rows, ends):
        n = end - x["t"]
        if n <= 0:
            continue
        if x.get("hevy") in T:
            used.add(x["hevy"])
            items.append({"name": x["hevy"], "say": x["name"], "sec": n, "rest": False, "t": x["t"]})
        else:
            items.append(
                {"name": "Rest", "sec": n, "rest": True, "t": x["t"]}
                | ({} if PAUSE.match(x["name"]) else {"say": x["name"]})
            )  # shown, but Hevy has no exercise to log
    while items[0]["rest"]:
        items.pop(0)
    while items[-1]["rest"]:
        items.pop()
    start = items[0]["t"]
    for x in items:
        del x["t"]
    # Without marked rests the parts contain them, so the log must not promise pure work.
    out.append(base | {"start": start, "mixed": not any(x["rest"] for x in items), "work": None, "items": items})
extra = [
    "Bench Press (Barbell)",
    "Overhead Press (Barbell)",
    "Triceps Extension (Cable)",
    "Lat Pulldown (Cable)",
    "Seated Cable Row - V Grip (Cable)",
    "Bent Over Row (Barbell)",
    "Bicep Curl (Barbell)",
    "Squat (Barbell)",
    "Romanian Deadlift (Barbell)",
    "Leg Press (Machine)",
    "Leg Extension (Machine)",
    "Lying Leg Curl (Machine)",
    "Standing Calf Raise (Machine)",
    "Deadlift (Barbell)",
    "Pull Up",
    "Dead Bug",
    "Sit Up",
    "Wall Sit",
    "Jump Rope",
    "Bench Dip",
    "Face Pull",
    "Jumping Jack",
]
ex = [
    {
        "id": e["id"],
        "title": k,
        "type": e["type"],
        "muscle": e["primary_muscle_group"],
        "other": e["secondary_muscle_groups"],
        "equipment": e["equipment"],
    }
    for k, e in sorted(T.items())
    if k in used or k in extra or k in POOLED or k in open("public/sample.js").read()
]
missing = used - set(T)
if missing:
    sys.exit(f"unknown Hevy titles: {missing}")


def js(name, rows):
    return (
        f"export const {name} = [\n"
        + "".join("  " + json.dumps(r, ensure_ascii=False, separators=(",", ":")) + ",\n" for r in rows)
        + "]\n"
    )


open("public/videos.js", "w").write(
    "// Built by tools/build_videos.py. Times come from each creator's own description.\n"
    + js("VIDEOS", out)
    + js("HEVY", ex)
)
for k in sorted(log):
    print(k, "<-", ", ".join(sorted(log[k])))
print("\n".join(["Left out:"] + skipped))
print(len(out), "videos", len(ex), "exercises")
