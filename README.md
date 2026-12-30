# Press Play for Hevy

Tap what you want to train and what is free around you, then start. Every set lands in [Hevy](https://hevy.com).

<p>
  <a href="docs/promo.mp4"><img src="docs/demo.webp" width="24%" alt="Tapping muscles and equipment in the app"></a>
  <img src="docs/1-muscles.png" width="24%" alt="A 3D body with chest, shoulders and triceps lit in blue">
  <img src="docs/2-equipment.png" width="24%" alt="A 3D room full of gym equipment">
  <img src="docs/3-workout.png" width="24%" alt="A finished workout with a video for every exercise">
</p>

**[Watch the 48 second video with sound](docs/promo.mp4)**

Press Play is an independent companion. It is not operated or endorsed by Hevy.

## What it does

1. **Muscles:** tap them on a 3D body, or choose Push, Pull or Legs. The app suggests what has rested longest in your Hevy history.
2. **Equipment:** tap what you have in a 3D room, at home or in the gym. A mat or no equipment works too.
3. **Workout:** you get 15, 30 or 45 minutes that fit both. Every exercise has a video and can be swapped.
4. **Training:** count reps or set a timer. It rings, and your rest starts by itself.
5. **Hevy:** review the workout and save it with one tap.

Everything except saving works without a login. No AI is involved in building the workout, every rule is in the code.

## Run it

```
pip install -r requirements.txt
cp .env.example .env
uvicorn main:app --port 3000
```

Open http://localhost:3000.

## Connect Hevy

Create an OAuth app at https://developers.hevy.com/apps with the redirect URI `BASE_URL/oauth/callback` and these scopes:

| Scope | Used for |
|---|---|
| `modify-workout` | Reading your last 28 days, saving a workout |
| `modify-routine` | Fitting a routine to your equipment, saving a workout as a routine |
| `modify-exercise` | Matching exercises, creating a timed one that is missing |

Then fill in `.env`:

| Variable | Value |
|---|---|
| `HEVY_CLIENT_ID`, `HEVY_CLIENT_SECRET` | From your Hevy OAuth app |
| `SECRET_KEY` | Optional. Encrypts the login cookies, the client secret is used without it |
| `BASE_URL` | `http://localhost:3000`, or your public https address |
| `YOUTUBE_API_KEY` | Optional, for video search |

## Host it

Import the repository on Vercel and add the variables above. Any host for containers works too, with the `Dockerfile`.

## Where things are

| Path | What it holds |
|---|---|
| `main.py` | Hevy login, Hevy API and YouTube search. Logins live in encrypted cookies, there is no database |
| `public/app.js` | All pages except training |
| `public/live.js` | Training: sets, timer, rest |
| `public/make.js` | The rules that build a workout |
| `public/plan.js` | Sets per muscle |
| `public/figure.js`, `public/room.js` | The 3D body and the 3D room, with three.js |
| `public/state.js` | What is kept in the browser |
| `public/pool.js`, `public/videos.js` | 112 exercises and the workout videos, built by `tools/` |
| `src/style.css` | Styles, built with Tailwind |
| `blender/` | The 3D models and the scripts that export them |

## Change it

```
npm install
npm run css            # after changing src/style.css
npm test               # workout rules
pip install pytest
python -m pytest       # server
python tools/build_pool.py              # after changing tools/data
python blender/room.py --export blender/room.blend   # needs pip install bpy
```

## Credits

The body starts from the MakeHuman base mesh (CC0). The app uses three.js (MIT) and the Inter typeface (OFL). Exercise videos play in YouTube's own player and belong to their creators. The clip in the promo video is by PureGym on YouTube.
