import time

import httpx
import pytest
from fastapi.testclient import TestClient

import main

real = httpx.AsyncClient


@pytest.fixture
def hevy(monkeypatch):
    log = []

    def reply(r):
        log.append(r)
        if r.url.path == "/api/token":
            n = sum(x.url.path == "/api/token" for x in log)
            return httpx.Response(
                200,
                json={
                    "access_token": f"a{n}" + "x" * reply.size,
                    "refresh_token": f"r{n}" + "y" * reply.size,
                    "expires_in": 3600,
                    "username": "yann",
                },
            )
        if r.url.path.endswith("/exercise_templates"):
            p = int(r.url.params["page"])
            return httpx.Response(
                200,
                json={
                    "page_count": 2,
                    "exercise_templates": [
                        {
                            "id": str(p),
                            "title": "Plank",
                            "type": "duration",
                            "equipment": "none",
                            "primary_muscle_group": "abdominals",
                        }
                    ],
                },
            )
        if r.url.path == "/v1/workouts" and r.method == "GET":

            def days(n):
                return main.datetime.now(main.timezone.utc) - main.timedelta(days=n)

            def row(n):
                return {
                    "description": "Made with Press Play. https://youtu.be/UYWBfKXPJvA",
                    "start_time": days(n).isoformat(),
                    "exercises": [
                        {
                            "exercise_template_id": "P",
                            "sets": [{"type": "warmup"}, {"type": "normal", "weight_kg": 20, "reps": 8}],
                        }
                    ],
                }

            return httpx.Response(200, json={"page_count": 9, "workouts": [row(1), row(40)]})
        if "/exercise_history/" in r.url.path:

            def row(d, kg, t="normal"):
                return {"workout_start_time": d, "set_type": t, "weight_kg": kg, "reps": 8}

            return httpx.Response(
                200,
                json={
                    "exercise_history": [row("2026-06-01", 60, "warmup"), row("2026-06-01", 80), row("2026-05-01", 70)]
                },
            )
        if r.url.path == "/youtube/v3/search":
            return httpx.Response(200, json={"items": [{"id": {"videoId": "UYWBfKXPJvA"}}]})
        if r.url.path == "/youtube/v3/videos":
            text = "Hi\n0:00 Intro\n0:30 Plank\n1:00 Crunches\nBye"
            return httpx.Response(
                200,
                json={
                    "items": [
                        {
                            "id": "UYWBfKXPJvA",
                            "contentDetails": {"duration": "PT7M5S"},
                            "snippet": {
                                "title": "Abs",
                                "channelTitle": "Me",
                                "description": text,
                                "thumbnails": {"medium": {"url": "u"}},
                            },
                        }
                    ]
                },
            )
        return httpx.Response(reply.save, json={"workout": []})

    reply.save, reply.size = 201, 0
    monkeypatch.setattr(main, "CLIENT_ID", "id")
    monkeypatch.setattr(main.httpx, "AsyncClient", lambda **k: real(transport=httpx.MockTransport(reply), **k))
    c = TestClient(main.app, base_url="http://localhost:3000", follow_redirects=False)
    return c, log, reply


def connect(c):
    url = httpx.URL(c.get("/login").headers["location"])
    return c.get("/oauth/callback", params={"code": "x", "state": url.params["state"]})


BODY = {
    "title": "Core",
    "start": "2026-12-29T18:00:00Z",
    "end": "2026-12-29T18:07:00Z",
    "video": "UYWBfKXPJvA",
    "exercises": [
        {"id": "P", "type": "duration", "seconds": 30, "reps": None},
        {"id": "C", "type": "weight_reps", "seconds": 30, "reps": 22, "kg": 12.5},
        {"id": "C", "type": "reps_only", "seconds": 28, "reps": None},
    ],
}


def test_payload():
    w = main.build_workout(BODY)["workout"]
    plank, crunch = w["exercises"]
    assert plank["sets"] == [{"type": "normal", "weight_kg": None, "reps": None, "duration_seconds": 30}]
    assert [s["reps"] for s in crunch["sets"]] == [22, None]
    assert crunch["sets"][0]["weight_kg"] == 12.5
    assert w["is_private"] is True


def test_login_and_save(hevy):
    c, log, _ = hevy
    assert connect(c).headers["location"] == "/?connected=1"
    assert c.get("/api/me").json() == {"name": "yann"}
    assert len(c.get("/api/exercises").json()) == 2
    assert c.post("/api/workouts", json=BODY).status_code == 200
    assert log[-1].headers["authorization"] == "Bearer a1"
    c.post("/api/disconnect")
    assert c.get("/api/me").json() == {"name": None}


def test_wrong_state(hevy):
    c, log, _ = hevy
    c.get("/login")
    assert c.get("/oauth/callback?code=x&state=bad").headers["location"] == "/?error=login"
    assert c.get("/oauth/callback?code=x&state=%C3%A4").headers["location"] == "/?error=login"
    assert not log


def test_refresh_token_is_used_once(hevy, monkeypatch):
    c, log, reply = hevy
    connect(c)
    now = time.time()
    monkeypatch.setattr(main.time, "time", lambda: now + 4000)
    assert c.get("/api/exercises").status_code == 200
    assert sum(r.url.path == "/api/token" for r in log) == 2
    reply.save = 400
    monkeypatch.setattr(main.time, "time", lambda: now + 9000)
    assert c.post("/api/workouts", json=BODY).status_code == 502
    reply.save = 201
    assert c.post("/api/workouts", json=BODY).status_code == 200
    assert sum(r.url.path == "/api/token" for r in log) == 3


def test_save_needs_login(hevy):
    assert hevy[0].post("/api/workouts", json=BODY).status_code == 401


def test_history_stops_after_four_weeks(hevy):
    c, log, _ = hevy
    connect(c)
    assert [w["sets"] for w in c.get("/api/history").json()] == [[["P", 1, 20, 8]]]
    assert sum(r.url.path == "/v1/workouts" for r in log) == 1


def test_search_reads_chapters_and_uses_memory(hevy, monkeypatch):
    c, log, _ = hevy
    assert c.get("/api/search?q=abs").status_code == 401
    connect(c)
    monkeypatch.setattr(main, "YT_KEY", "")
    assert c.get("/api/search?q=abs").status_code == 503
    monkeypatch.setattr(main, "YT_KEY", "k")
    v = c.get("/api/search?q=Abs").json()[0]
    assert v["len"] == 425 and v["text"].splitlines() == ["0:00 Intro", "0:30 Plank", "1:00 Crunches"]
    c.get("/api/search?q=abs ")
    assert sum(r.url.path.endswith("/search") for r in log) == 1


def test_routine_payload():
    r = main.build_routine(BODY)["routine"]
    assert [len(e["sets"]) for e in r["exercises"]] == [1, 2]
    assert r["notes"].endswith("UYWBfKXPJvA")


def test_large_tokens_survive_in_parts(hevy):
    c, log, reply = hevy
    reply.size = 3000
    connect(c)
    assert all(len(v) < 3600 for v in c.cookies.values())
    assert c.post("/api/workouts", json=BODY).status_code == 200
    assert log[-1].headers["authorization"] == "Bearer a1" + "x" * 3000
    c.post("/api/disconnect")
    assert not [k for k in c.cookies.keys() if k.startswith("session")]


def test_parallel_requests_share_one_renewal(hevy, monkeypatch):
    c, log, _ = hevy
    connect(c)
    now = main.time.time()
    monkeypatch.setattr(main.time, "time", lambda: now + 4000)

    async def go():
        async with real(
            transport=httpx.ASGITransport(main.app), base_url="http://localhost:3000", cookies=dict(c.cookies)
        ) as h:
            return await main.asyncio.gather(h.get("/api/exercises"), h.get("/api/routines"), return_exceptions=True)

    main.renewing.clear()
    main.asyncio.run(go())
    assert sum(r.url.path == "/api/token" for r in log) == 2


def test_history_knows_the_video_and_older_lifts(hevy):
    c, _, _ = hevy
    connect(c)
    w = c.get("/api/history").json()
    assert [(x["video"], x["reps"]) for x in w] == [("UYWBfKXPJvA", 8)]
    assert c.get("/api/last?ids=P,../x").json() == {"P": [80, 8]}


def test_new_account_and_broken_answers(hevy, monkeypatch):
    c, log, _ = hevy
    connect(c)

    def reply(r):
        if (
            "/exercise_history/BAD" in r.url.path
            or r.url.path.endswith("/routines")
            or r.url.path.endswith("/workouts")
            and r.method == "GET"
        ):
            return httpx.Response(404, json={"error": "Page not found"})
        if "/exercise_history/" in r.url.path:
            return httpx.Response(
                200,
                json={
                    "exercise_history": [
                        {"workout_start_time": "2026-06-01", "set_type": "normal", "weight_kg": 80, "reps": 8}
                    ]
                },
            )
        return httpx.Response(201)

    monkeypatch.setattr(main.httpx, "AsyncClient", lambda **k: real(transport=httpx.MockTransport(reply), **k))
    assert c.get("/api/history").json() == c.get("/api/routines").json() == []
    assert c.get("/api/last?ids=BAD,GOOD").json() == {"GOOD": [80, 8]}
    assert c.post("/api/workouts", json=BODY).status_code == 200


def test_set_by_the_clock_gets_a_note():
    w = main.build_workout(
        BODY
        | {
            "exercises": [
                {"id": "S", "type": "weight_reps", "seconds": 40, "reps": None, "kg": 18, "clock": 40},
                {"id": "P", "type": "duration", "seconds": 30, "reps": None, "clock": None},
            ]
        }
    )["workout"]
    assert w["exercises"][0]["notes"] == "40 s per set" and w["exercises"][0]["sets"][0]["reps"] is None
    assert "notes" not in w["exercises"][1]
