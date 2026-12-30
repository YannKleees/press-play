import asyncio
import base64
import hashlib
import json
import os
import re
import secrets
import time
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode

import httpx
from cryptography.fernet import Fernet, InvalidToken
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles

load_dotenv()

API = "https://api.hevyapp.com/v1"
AUTH_URL = "https://hevy.com/oauth/authorize"
TOKEN_URL = "https://hevy.com/api/token"
BASE_URL = os.getenv("BASE_URL", "http://localhost:3000").rstrip("/")
CLIENT_ID = os.getenv("HEVY_CLIENT_ID", "")
CLIENT_SECRET = os.getenv("HEVY_CLIENT_SECRET", "")
YT_KEY = os.getenv("YOUTUBE_API_KEY", "")
YT = "https://www.googleapis.com/youtube/v3"
# Encrypts the login cookies. It has to stay the same across restarts, or everyone is logged out.
KEY = os.getenv("SECRET_KEY") or CLIENT_SECRET or secrets.token_hex(32)

box = Fernet(base64.urlsafe_b64encode(hashlib.sha256(KEY.encode()).digest()))
cookie = dict(httponly=True, secure=BASE_URL.startswith("https"), samesite="lax")
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)


# Tokens live only in encrypted cookies, so there is no user database. Browsers cap a cookie at 4 KB, hence the parts.
def read_session(req):
    # A token refreshed earlier in this request replaces the one in the cookie.
    if hasattr(req.state, "session"):
        return req.state.session
    try:
        n = int(req.cookies["session"])
        return json.loads(box.decrypt("".join(req.cookies[f"session{i}"] for i in range(n)).encode()))
    except (KeyError, ValueError, InvalidToken):
        raise HTTPException(401, "Connect Hevy first.")


def write_session(res, s):
    v = box.encrypt(json.dumps(s).encode()).decode()
    parts = [v[i : i + 3500] for i in range(0, len(v), 3500)]
    for k, x in [("session", str(len(parts)))] + [(f"session{i}", x) for i, x in enumerate(parts)]:
        res.set_cookie(k, x, max_age=90 * 86400, **cookie)


async def get_token(http, **data):
    r = await http.post(TOKEN_URL, data={"client_id": CLIENT_ID, "client_secret": CLIENT_SECRET, **data})
    if r.status_code == 401 and "invalid_client" in r.text:
        raise HTTPException(500, "The Hevy login is not set up yet.")
    if r.status_code in (400, 401, 403):
        raise HTTPException(401, "The Hevy connection ended. Connect again.")
    r.raise_for_status()
    t = r.json()
    return {"access": t["access_token"], "refresh": t["refresh_token"], "expires": time.time() + t["expires_in"]}, t


# A refresh token works once, so requests that arrive together share one renewal.
renewing = {}


async def renew(old):
    async def go():
        try:
            async with client() as http:
                return (await get_token(http, grant_type="refresh_token", refresh_token=old))[0]
        except httpx.HTTPError:
            renewing.pop(old, None)
            raise

    if old not in renewing:
        renewing[old] = asyncio.create_task(go())
        asyncio.get_running_loop().call_later(120, renewing.pop, old, None)
    return await asyncio.shield(renewing[old])


async def call(http, req, method, path, **kw):
    s = read_session(req)
    if s["expires"] < time.time() + 60:
        s |= await renew(s["refresh"])
        # Refresh tokens work once, so the new one must reach the browser even if the call below fails.
        req.state.session = s
    r = await http.request(method, API + path, headers={"Authorization": f"Bearer {s['access']}"}, **kw)
    if r.status_code == 401:
        raise HTTPException(401, "The Hevy connection ended. Connect again.")
    if r.status_code == 429:
        raise HTTPException(429, "Hevy is busy. Wait a minute and try again.")
    if r.is_error:
        try:
            d = r.json()
            text = d.get("message") or d.get("error")
        except ValueError:
            text = None
        e = HTTPException(502, text or f"Hevy did not accept this ({r.status_code}).")
        e.status = r.status_code
        raise e
    return r.json() if r.content else {}


@app.middleware("http")
async def keep_session(req, nxt):
    res = await nxt(req)
    if hasattr(req.state, "session") and res.status_code != 401:
        write_session(res, req.state.session)
    return res


@app.exception_handler(httpx.HTTPError)
async def hevy_down(req, e):
    return Response(json.dumps({"detail": "Hevy did not answer. Try again."}), 502, media_type="application/json")


@app.get("/login")
def login():
    if not CLIENT_ID:
        return RedirectResponse("/?error=setup")
    state = secrets.token_urlsafe(24)
    q = urlencode({"client_id": CLIENT_ID, "redirect_uri": f"{BASE_URL}/oauth/callback", "state": state})
    res = RedirectResponse(f"{AUTH_URL}?{q}")
    res.set_cookie("state", state, max_age=600, **cookie)
    return res


@app.get("/oauth/callback")
async def callback(req: Request, code="", state="", error=""):
    if (
        error
        or not code
        or not secrets.compare_digest(state.encode(), req.cookies.get("state", "").encode())
        or not state
    ):
        return RedirectResponse("/?error=login")
    async with client() as http:
        try:
            s, t = await get_token(http, grant_type="authorization_code", code=code)
        except HTTPException as e:
            return RedirectResponse("/?error=setup" if e.status_code == 500 else "/?error=login")
        except httpx.HTTPError:
            return RedirectResponse("/?error=login")
    res = RedirectResponse("/?connected=1")
    write_session(res, s | {"name": t.get("username", "")})
    res.delete_cookie("state")
    return res


@app.post("/api/disconnect")
def disconnect(req: Request, res: Response):
    for k in req.cookies:
        if k.startswith("session"):
            res.delete_cookie(k)
    return {"ok": True}


@app.get("/api/me")
def me(req: Request):
    try:
        return {"name": read_session(req)["name"] or "Connected"}
    except HTTPException:
        return {"name": None}


def client():
    return httpx.AsyncClient(timeout=20)


async def pages(http, req, path, key, size, limit):
    page, last = 1, 1
    while page <= min(last, limit):
        try:
            d = await call(http, req, "GET", path, params={"page": page, "pageSize": size})
        except HTTPException as e:
            # A new account has no first page.
            if getattr(e, "status", 0) == 404:
                return
            raise
        last, page = d.get("page_count", 1), page + 1
        for x in d.get(key) or []:
            yield x


@app.get("/api/exercises")
async def exercises(req: Request):
    async with client() as http:
        return [
            {
                "id": e["id"],
                "title": e["title"],
                "type": e["type"],
                "equipment": e.get("equipment"),
                "muscle": e["primary_muscle_group"],
                "other": e.get("secondary_muscle_groups") or [],
                "img": e.get("thumbnail_url"),
            }
            async for e in pages(http, req, "/exercise_templates", "exercise_templates", 100, 30)
        ]


def short(e):
    # Exercise, number of working sets, and the last set's weight and reps.
    rows = [x for x in e["sets"] if x["type"] != "warmup"]
    end = rows[-1] if rows else {}
    return [e["exercise_template_id"], len(rows), end.get("weight_kg"), end.get("reps")]


@app.get("/api/history")
async def history(req: Request):
    since = (datetime.now(timezone.utc) - timedelta(days=28)).isoformat()
    out = []
    async with client() as http:
        async for w in pages(http, req, "/workouts", "workouts", 10, 6):
            if w["start_time"] < since:
                break
            v = re.search(r"youtu\.be/([\w-]{11})", w.get("description") or "")
            reps = sum(x.get("reps") or 0 for e in w["exercises"] for x in e["sets"])
            out.append(
                {
                    "start": w["start_time"],
                    "sets": [short(e) for e in w["exercises"]],
                    "video": v and v[1],
                    "reps": reps,
                }
            )
    return out


@app.get("/api/last")
async def last(req: Request, ids: str):
    # Weight and reps of the last set ever, for exercises the past 28 days do not cover.
    out = {}
    async with client() as http:
        for i in [x for x in ids.split(",") if re.fullmatch(r"[\w-]{1,60}", x)][:10]:
            try:
                d = await call(http, req, "GET", f"/exercise_history/{i}")
            except HTTPException as e:
                if e.status_code in (401, 429):
                    raise
                continue
            rows = [x for x in d.get("exercise_history") or [] if x.get("set_type") != "warmup" and x.get("reps")]
            if rows:
                day = max(x["workout_start_time"] for x in rows)
                end = [x for x in rows if x["workout_start_time"] == day][-1]
                out[i] = [end.get("weight_kg"), end["reps"]]
    return out


@app.get("/api/routines")
async def routines(req: Request):
    async with client() as http:
        return [
            {
                "id": r["id"],
                "title": r["title"],
                "exercises": [
                    {
                        "id": e["exercise_template_id"],
                        "title": e["title"],
                        "sets": len(e["sets"]),
                        "rest": e.get("rest_seconds"),
                        "seconds": max((x.get("duration_seconds") or 0 for x in e["sets"]), default=0),
                    }
                    for e in r["exercises"]
                ],
            }
            async for r in pages(http, req, "/routines", "routines", 10, 10)
        ]


def group(rows):
    # Repeated exercises become extra sets, the way Hevy shows them.
    ex = {}
    for e in rows:
        x = ex.setdefault(e["id"], {"timed": "duration" in e["type"], "rows": []})
        x["rows"].append(e)
    return ex.items()


def one_set(e, timed):
    return {
        "type": "normal",
        "weight_kg": e.get("kg"),
        "reps": None if timed else e.get("reps"),
        "duration_seconds": e["seconds"] if timed else None,
    }


def link(d):
    return "Made with Press Play." + (f" https://youtu.be/{d['video']}" if d.get("video") else "")


def build_routine(d):
    return {
        "routine": {
            "title": d["title"],
            "folder_id": None,
            "notes": link(d),
            "exercises": [
                {
                    "exercise_template_id": k,
                    "rest_seconds": x["rows"][0].get("rest") or 0,
                    "sets": [one_set(e, x["timed"]) for e in x["rows"]],
                }
                for k, x in group(d["exercises"])
            ],
        }
    }


def build_workout(d):
    out = []
    for k, x in group(d["exercises"]):
        clock = next((r["clock"] for r in x["rows"] if r.get("clock")), None)
        # Hevy counts reps here. A set done by the clock says so in a note.
        out.append(
            {"exercise_template_id": k, "sets": [one_set(r, x["timed"]) for r in x["rows"]]}
            | ({"notes": f"{clock} s per set"} if clock else {})
        )
    return {
        "workout": {
            "title": d["title"],
            "description": link(d),
            "start_time": d["start"],
            "end_time": d["end"],
            "is_private": d.get("private", True),
            "exercises": out,
        }
    }


@app.post("/api/workouts")
async def save_workout(req: Request):
    async with client() as http:
        await call(http, req, "POST", "/workouts", json=build_workout(await req.json()))
    return {"ok": True}


@app.post("/api/routines")
async def save_routine(req: Request):
    async with client() as http:
        await call(http, req, "POST", "/routines", json=build_routine(await req.json()))
    return {"ok": True}


@app.post("/api/exercises")
async def new_exercise(req: Request):
    d = await req.json()
    async with client() as http:
        r = await call(
            http,
            req,
            "POST",
            "/exercise_templates",
            json={
                "exercise": {
                    "title": d["title"],
                    "exercise_type": "duration",
                    "equipment_category": "none",
                    "muscle_group": d["muscle"],
                    "other_muscles": [],
                }
            },
        )
    return {
        "id": str(r["id"]),
        "title": d["title"],
        "type": "duration",
        "equipment": "none",
        "muscle": d["muscle"],
        "other": [],
    }


def to_sec(s):
    d, h, m, sec = (int(x or 0) for x in re.fullmatch(r"P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", s).groups())
    return d * 86400 + h * 3600 + m * 60 + sec


def chapters(text):
    rows = [x.strip() for x in text.splitlines() if re.match(r"\s*[(\[]?(\d+:)?\d{1,2}:\d{2}\b", x)]
    return "\n".join(rows) if len(rows) >= 3 else ""


found = {}


@app.get("/api/search")
async def search(req: Request, q: str):
    # Each search costs YouTube quota, so it needs a login and repeats come from memory.
    read_session(req)
    if not YT_KEY:
        raise HTTPException(503, "Video search is not set up yet. Paste a YouTube link instead.")
    q = " ".join(q.lower().split())[:100]
    hit = found.get(q)
    if hit and hit[0] > time.time() - 86400:
        return hit[1]
    async with client() as http:
        r = await http.get(
            f"{YT}/search",
            params={
                "key": YT_KEY,
                "part": "id",
                "type": "video",
                "videoEmbeddable": "true",
                "safeSearch": "strict",
                "maxResults": 20,
                "q": q,
            },
        )
        if r.status_code in (403, 429):
            raise HTTPException(503, "The video search limit for today is reached. Paste a YouTube link instead.")
        r.raise_for_status()
        ids = ",".join(x["id"]["videoId"] for x in r.json()["items"])
        v = await http.get(f"{YT}/videos", params={"key": YT_KEY, "part": "snippet,contentDetails", "id": ids})
        v.raise_for_status()
    out = [
        {
            "video": x["id"],
            "title": x["snippet"]["title"],
            "by": x["snippet"]["channelTitle"],
            "len": to_sec(x["contentDetails"]["duration"]),
            "thumb": x["snippet"]["thumbnails"]["medium"]["url"],
            "text": chapters(x["snippet"]["description"]),
        }
        for x in v.json()["items"]
    ]
    if len(found) > 500:
        found.clear()
    found[q] = (time.time(), out)
    return out


app.mount("/", StaticFiles(directory="public", html=True, check_dir=False))
