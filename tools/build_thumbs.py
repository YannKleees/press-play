"""Renders the small muscle pictures from the 3D body into public/muscles.webp, one row of square tiles.
python3 tools/build_thumbs.py   needs Playwright and Chrome"""

import io, json, subprocess, sys, time
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright

pub = Path(__file__).parent.parent / "public"
F, B, S = 0, 3.1416, 200
PULL = ["traps", "upper_back", "lats", "lower_back", "biceps", "forearms"]
PUSH = ["chest", "shoulders", "triceps"]
LEGS = ["quadriceps", "hamstrings", "glutes", "calves", "adductors", "abductors"]
# name, lit muscles, turn, middle height (0 feet to 1 head), zoom window as part of the height
TILES = [
    ("Push", PUSH, F, 0.765, 0.36),
    ("Pull", PULL, B, 0.74, 0.42),
    ("Legs", LEGS, F, 0.29, 0.58),
    ("Upper", PUSH + PULL, F, 0.74, 0.44),
    ("Full body", PUSH + PULL + LEGS + ["abdominals"], F, 0.5, 1.04),
    ("Core", ["abdominals"], F, 0.655, 0.32),
    ("Cardio", [], F, 0.5, 1.04),
    ("chest", 0, F, 0.775, 0.3),
    ("abdominals", 0, F, 0.655, 0.32),
    ("shoulders", 0, F, 0.79, 0.34),
    ("biceps", 0, F, 0.72, 0.38),
    ("forearms", 0, F, 0.62, 0.46),
    ("quadriceps", 0, F, 0.39, 0.36),
    ("adductors", 0, F, 0.4, 0.34),
    ("abductors", 0, 2.2, 0.54, 0.34),
    ("traps", 0, B, 0.8, 0.34),
    ("upper_back", 0, B, 0.78, 0.34),
    ("lats", 0, B, 0.72, 0.36),
    ("triceps", 0, B, 0.73, 0.38),
    ("lower_back", 0, B, 0.64, 0.32),
    ("glutes", 0, B, 0.52, 0.32),
    ("hamstrings", 0, B, 0.38, 0.36),
    ("calves", 0, B, 0.19, 0.34),
]
PAGE = """<body style="margin:0;background:transparent"><div id=q style="width:900px;height:1600px"></div><script type=module>
import { createFigure } from './figure.js'; window.f = await createFigure(q); window.ok = 1</script>"""

page = pub / "_thumbs.html"
page.write_text(PAGE)
srv = subprocess.Popen([sys.executable, "-m", "http.server", "3199", "-d", pub], stdout=-3, stderr=-3)
time.sleep(1)
out = Image.new("RGBA", (S * len(TILES), S))
try:
    with sync_playwright() as p:
        b = p.chromium.launch(
            executable_path="/usr/bin/google-chrome",
            args=["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
        )
        g = b.new_page(viewport={"width": 900, "height": 1600})
        g.goto("http://localhost:3199/_thumbs.html")
        g.wait_for_function("window.ok")
        for i, (name, lit, yaw, mid, win) in enumerate(TILES):
            lv = {m: 1 for m in (lit if lit != 0 else [name])}
            if name == "Cardio":
                lv = {m: 0.45 for m in PUSH + PULL + LEGS + ["abdominals"]}
            g.evaluate("([l, y]) => { f.set(l); f.face(y) }", [lv, yaw])
            g.wait_for_timeout(900)
            im = Image.open(io.BytesIO(g.screenshot(omit_background=True))).convert("RGBA")
            top, tall = 40, 1525
            w = win * tall / 2
            y = top + (1 - mid) * tall
            out.paste(
                im.crop([round(v) for v in (450 - w, y - w, 450 + w, y + w)]).resize((S, S), Image.LANCZOS), (i * S, 0)
            )
        b.close()
finally:
    srv.kill()
    page.unlink()
out.save(pub / "muscles.webp", quality=86, method=6)
print(json.dumps([t[0] for t in TILES]))
