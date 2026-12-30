import { starts, segAt, credit, mmss, clean } from './lib.js'
import { timer, youtube, clips } from './players.js'
import { inPool, oneSide, progress } from './make.js'
import { h, btn, tool, sheet, menu, toast, calm } from './ui.js'
import { icon } from './icons.js'
import { S, DEMO, exFor, load, store, work, saveLib, lastSet, shown, toKg } from './state.js'
import { thumb, pick } from './parts.js'
import { sfx } from './sound.js'

// The running workout. It lives outside the pages, so leaving a page never stops or reloads it.
export let run = load('run', null)
// An old workout goes only when nothing in it was done. Finished sets wait until they are saved or discarded.
const old = run && Date.now() - run.saved > 6 * 3600e3
if (old) {
  run.live = false
  if (!run.items.some(x => !x.rest && (x.on || (!x.open && (x.done || 0) >= x.sec * 0.5)))) run = null
}
const layer = document.querySelector('#live'),
  mini = document.querySelector('#mini')
let p = null,
  reel = null,
  ui = null,
  prev = 0,
  wall = 0,
  clock = null,
  hold = null,
  lock = null,
  spoke = -1,
  still = false,
  beeped = ''

const keep = () => {
  if (run) {
    run.saved = Date.now()
    if (p) {
      run.live = p.playing()
      run.at = Date.now()
    }
  }
  store('run', run)
}
export function copyDown(items, x, key, all) {
  items
    .slice(items.indexOf(x) + 1)
    .filter(y => y.name === x.name && ((all && !y.on) || y[key] === '' || y[key] == null))
    .forEach(y => {
      y[key] = x[key]
    })
}
// A lift counts only after its tap. Everything else counts when at least half of it was done.
export const isOn = x => (x.open ? !!x.on : (x.on ?? (x.done || 0) >= x.sec * 0.5))
// Some creators publish only the start of each exercise, so the pause in it must not count as work.
export const real = x => Math.min(x.done || 0, run?.work || Infinity)
export const played = () =>
  run.sets && run.begun
    ? Math.round((new Date(run.last) - new Date(run.begun)) / 1000)
    : Math.round(work(run.items).reduce((s, x) => s + real(x), 0))
// "Goblet Squat (Dumbbell)" is easier to read from the floor as a name and a tool.
const short = t => (run.sets ? t.replace(/ \([^)]*\)$/, '') : t),
  kind = t => {
    const m = t.match(/ \(([^)]*)\)$/)
    return m ? `${m[1]}, ` : ''
  }
const LEAD = 5
let auto = false,
  revive = !!run?.live

// `short` keeps only the first sets, to try a workout without doing all of it.
export function begin(w, short = 0) {
  drop()
  revive = false
  // A gym video shows one exercise after another. Its parts loop while the sets are done at your own pace.
  if (w.guide) w = { ...w, video: null, start: 0, clip: { video: w.video, by: w.by } }
  let list = w.items
  if (short) {
    const n = work(list)[short]
    if (n) list = list.slice(0, list.indexOf(n))
    while (list.at(-1)?.rest) list = list.slice(0, -1)
  }
  run = {
    id: w.id,
    title: clean(w.title || 'Workout'),
    video: w.video,
    start: w.video ? w.start : LEAD,
    t: w.video ? Math.max(0, w.start - LEAD) : 0,
    sure: !!w.sure || !w.video,
    work: w.work,
    clip: w.clip || null,
    sets: list.some(x => x.open),
    items: list.map((x, i) => (x.rest ? { ...x, done: 0 } : { ...x, done: 0, ...last(x) })),
    begun: null,
    last: null,
    private: true,
  }
  keep()
  // A built workout starts by itself. A video waits for its player.
  if (!w.video) auto = true
  location.hash = '#live'
}
function last(x) {
  const l = lastSet(x.name),
    n = x.open ? progress(inPool(x.name), l, S.unit === 'lb' ? toKg('5') : 2.5) : l
  return { kg: n.kg, reps: x.want || n.reps || x.goal || '', was: l.reps ? { kg: l.kg, reps: l.reps } : null }
}
export function drop() {
  p?.close()
  reel?.close?.()
  reel = null
  clearInterval(clock)
  clearTimeout(hold)
  release()
  p = ui = clock = hold = null
  run = null
  spoke = -1
  layer.replaceChildren()
  layer.className = ''
  mini.replaceChildren()
  store('run', null)
}
function release() {
  Promise.resolve(lock)
    .then(l => l?.release?.())
    .catch(() => {})
  lock = null
}
const wake = () => {
  if (!lock && navigator.wakeLock) lock = navigator.wakeLock.request('screen').catch(() => null)
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && p?.playing()) {
    lock = null
    wake()
  } else keep()
})

function say(text) {
  if (!S.sound || !window.speechSynthesis) return
  speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'en-US'
  speechSynthesis.speak(u)
}

function toggle() {
  if (!p) return
  if (hold) {
    clearTimeout(hold)
    hold = null
    p.play()
  } else if (p.playing()) p.pause()
  else p.play()
  prev = p.time()
  wall = performance.now()
  paint()
}
function jump(i) {
  const at = starts(run.items, run.start)
  p.seek(i >= run.items.length ? at.at(-1) + run.items.at(-1).sec : i < 0 ? 0 : at[i])
  prev = i < 0 ? 0 : (at[i] ?? at.at(-1) + run.items.at(-1).sec)
  wall = performance.now()
  spoke = -1
  still = true
  navigator.vibrate?.(10)
  paint()
}
// One tap logs the set, keeps the numbers for the next ones and lets the rest begin.
function setDone() {
  const i = here(),
    x = run.items[i]
  if (!x?.open) return
  const at = starts(run.items, run.start)[i]
  if (!p.playing()) p.play()
  x.sec = Math.max(1, Math.round(p.time() - at))
  x.done = x.sec
  x.on = true
  copyDown(run.items, x, 'reps', true)
  copyDown(run.items, x, 'kg', true)
  if (i === run.items.length - 1) {
    run.begun ??= new Date().toISOString()
    run.last = new Date().toISOString()
  }
  prev = p.time()
  wall = performance.now()
  navigator.vibrate?.(15)
  sfx('done')
  keep()
  ui.key = null
  ui.rows.forEach(r => r.fill?.())
  step()
}
// Counts reps out loud, one every three seconds after a short start.
const BEAT = 3
function pace(x, t) {
  const reps = +x.reps || x.goal,
    sides = oneSide({ title: x.name }) ? 2 : 1,
    k = Math.floor((t - 1) / BEAT)
  return { reps, sides, all: reps * sides, k, n: k > 0 ? ((k - 1) % reps) + 1 : 0, half: sides === 2 && k === reps + 1 }
}
const here = () => segAt(run.items, starts(run.items, run.start), p.time())

function more() {
  const i = here()
  if (i < 0) return
  if (run.video && !run.away) {
    // A video cannot be stretched, so it waits instead.
    p.pause()
    clearTimeout(hold)
    ui.until = performance.now() + 15000
    hold = setTimeout(() => {
      hold = null
      p?.play()
    }, 15000)
  } else if (run.items[i].rest) stretch(i, 15)
  else {
    run.items[i].sec += 15
    ui.rows[i]?.time()
  }
  paint()
}

const demoOf = x =>
  run.clip ? (x.clip ? { ...run.clip, ...x.clip } : run.clip) : inPool(exFor(x.name)?.title || x.name)?.demo
const before = x => (!x.was ? '-' : x.was.kg ? `${shown(x.was.kg)} ${S.unit} × ${x.was.reps}` : `${x.was.reps} reps`)
// Hevy's rest has minus and plus 15 seconds. A video cannot be shortened.
function less() {
  const i = here(),
    x = run.items[i]
  if (!x || (run.video && !run.away)) return
  if (x.rest) stretch(i, -15)
  else x.sec = Math.max(Math.ceil(p.time() - starts(run.items, run.start)[i]) + 1, x.sec - 15)
  ui.rows[i]?.time?.()
  paint()
}
const before1 = i => run.items.slice(0, i).findLast(x => !x.rest)?.name
// A longer or shorter rest counts for all later sets of the exercise, and for the next workout with it.
function stretch(i, d) {
  const x = run.items[i],
    name = before1(i),
    gone = Math.ceil(p.time() - starts(run.items, run.start)[i]),
    to = Math.max(0, x.sec + d)
  x.sec = Math.max(gone + 1, to)
  if (!run.sets || !name) return
  run.items.forEach((y, k) => {
    if (k > i && y.rest && before1(k) === name) y.sec = to
  })
  S.rests[name] = to
  store('rests', S.rests)
  keep()
}
// Reps or a timer, for the sets of an exercise that are not done yet. seconds 0 means reps.
function setMode(x, seconds) {
  const i = run.items.indexOf(x),
    at = starts(run.items, run.start)[i],
    half = oneSide({ title: x.name }) ? 2 : 1
  run.items
    .filter(y => y.name === x.name && !y.rest && (y === x || !isOn(y)))
    .forEach(y => {
      delete y.on
      y.done = 0
      if (seconds) {
        if (y.open) y.kept = y.reps
        y.open = false
        y.reps = ''
        y.sec = seconds * half
      } else {
        if (!y.open) y.held = y.sec / half
        y.open = true
        y.reps = y.kept || y.goal || 10
        y.sec = 45
      }
    })
  S.modes[x.name] = seconds
  store('modes', S.modes)
  // A timer waits for the start button. Reps wait for the tap at the end.
  if (here() === i) {
    p.seek(at)
    if (seconds) p.pause()
    else p.play()
    prev = at
    wall = performance.now()
  }
  sfx('pick')
  keep()
  fillLog()
  ui.key = null
  paint()
}
function setTime(x, d) {
  const i = run.items.indexOf(x),
    half = oneSide({ title: x.name }) ? 2 : 1,
    was = x.sec / half,
    by = d * (was + (d < 0 ? -1 : 0) >= 60 ? 15 : 5)
  const to = Math.min(3600, Math.max(5, was + by)),
    gone = here() === i ? Math.ceil(p.time() - starts(run.items, run.start)[i]) + 1 : 0
  run.items
    .filter(y => y.name === x.name && !y.rest && !y.open && (y === x || !isOn(y)))
    .forEach(y => {
      y.sec = Math.max(y === x ? gone : 0, to * half)
    })
  S.modes[x.name] = to
  store('modes', S.modes)
  keep()
  ui.rows.forEach(r => r.time?.())
  ui.sec = null
  paint()
}
// The sets that start an exercise heading.
const heads = new WeakSet()
function row(x, i) {
  if (run.sets && x.rest) return { el: h('li', { hidden: true }), x }
  if (x.rest)
    return {
      el: h('li', { className: 'pause' }, h('span', {}, x.say || 'Rest'), h('span', { className: 'num' }, mmss(x.sec))),
      x,
    }
  const sweep = h('i', { className: 'sweep' }),
    time = h('span', { className: 'num sub one' })
  const name = h('span', { className: 'blue two' }),
    pic = h('span', {})
  const reps = h('input', {
    className: 'cell',
    type: 'number',
    inputMode: 'numeric',
    min: 1,
    max: 999,
    placeholder: 'reps',
    value: x.reps,
    'aria-label': `Reps for set ${i + 1}`,
    oninput(ev) {
      x.reps = ev.target.value
      keep()
    },
    onchange: () => spread(x, 'reps'),
  })
  const kg = h('input', {
    className: 'cell',
    type: 'number',
    inputMode: 'decimal',
    min: 0,
    step: 'any',
    placeholder: S.unit,
    value: shown(x.kg),
    'aria-label': `Weight in ${S.unit} for set ${i + 1}`,
    oninput(ev) {
      x.kg = toKg(ev.target.value)
      keep()
    },
    onchange: () => spread(x, 'kg'),
  })
  const took = h('span', { className: 'cell num took' }, mmss(x.sec))
  const box = tool(
    'check',
    'Set done',
    () => {
      if (x.open && !x.on && run.items[here()] === x) return setDone()
      x.on = !isOn(x)
      x.ahead = x.on
      keep()
      draw(true)
    },
    'mark',
  )
  // Lifts are listed like in Hevy: one heading, then its numbered sets.
  const nth = work(run.items.slice(0, i + 1)).filter(y => y.name === x.name).length
  const el = h(
    'li',
    { className: `set ${run.sets ? 'slim' : ''}` },
    sweep,
    run.sets ? h('b', { className: 'num w-5 text-center' }, nth) : pic,
    h(
      'button',
      { type: 'button', className: 'min-w-0 flex-1 text-left', onclick: () => swap(x) },
      run.sets ? null : name,
      time,
    ),
    kg,
    reps,
    took,
    box,
  )
  function draw(tapped) {
    const ex = exFor(x.name),
      on = isOn(x)
    name.textContent = ex?.title || x.name
    pic.replaceChildren(thumb(ex))
    reps.hidden = !!ex?.type.includes('duration') || (run.sets && !x.open)
    took.hidden = !run.sets || x.open
    kg.hidden = !/weight/.test(ex?.type || '')
    box.setAttribute('aria-pressed', on)
    el.classList.toggle('done', on && (tapped || el.dataset.s !== 'now'))
  }
  draw()
  const fill = () => {
    reps.value = x.reps
    kg.value = shown(x.kg)
  }
  const r = {
    el,
    fill,
    head:
      run.sets && nth === 1
        ? h(
            'li',
            {},
            h(
              'div',
              { className: 'log-head' },
              pic,
              h(
                'button',
                { type: 'button', className: 'min-h-11 min-w-0 flex-1 text-left', onclick: () => swap(x) },
                name,
              ),
            ),
            h(
              'div',
              { className: 'log-th', 'aria-hidden': 'true' },
              h('span', {}, 'Set'),
              h('span', {}, 'Previous'),
              h('span', {}, /weight/.test(exFor(x.name)?.type || '') ? S.unit : ''),
              h('span', {}, x.open ? 'Reps' : 'Time'),
              h('span', {}, icon('check', 16)),
            ),
          )
        : null,
    x,
    sweep,
    draw,
    time() {
      took.textContent = mmss(x.sec)
      const first = work(run.items).find(y => y.name === x.name),
        at = run.items.indexOf(x),
        prior = run.sets && run.items.slice(0, at).findLast(y => !y.rest)
      time.textContent = x.open
        ? (first === x && prior && !heads.has(x) ? `${name.textContent}, ` : '') + before(x)
        : run.sets
          ? ''
          : x.say && x.say.toLowerCase() !== name.textContent.toLowerCase().replace(/ \(.*/, '')
            ? x.say
            : mmss(x.sec)
    },
  }
  if (nth === 1) heads.add(x)
  r.time()
  return r
}
// One entry is enough: later sets of the same exercise take it over until they get their own.
function spread(x, key) {
  copyDown(run.items, x, key)
  keep()
  ui.rows.forEach(r => r.fill?.())
}
function swap(x) {
  pick(
    x.name,
    e => {
      const old = x.name
      run.items
        .filter(y => y === x || (run.sets && y.name === old && !y.on))
        .forEach(y => {
          y.name = e.title
          y.instead = ''
          if (y !== x) Object.assign(y, last(y))
        })
      x.say = ''
      Object.assign(x, last(x))
      keep()
      ui.key = null
      ui.rows.forEach(r => {
        r.draw?.()
        r.time?.()
      })
      paint()
    },
    { muscle: exFor(x.name)?.muscle, under: run.video ? ui.stage : null, title: 'Choose another move' },
  )
}

function build() {
  const w = run
  w.away = false
  layer.className = w.sets ? 'on sets' : 'on'
  const stage = h('div', { className: w.video ? 'video' : 'hidden' })
  const pic = h('div', { className: 'now-pic' }),
    name = h('h1', { className: 'now-name', 'aria-live': 'polite' }),
    sub = h('p', { className: 'grey one' }),
    big = h('p', { className: 'clock' })
  const whole = h('div', { className: 'whole', role: 'img' }),
    dur = h('b', { className: 'num' }),
    sets = h('b', { className: 'num' }),
    next = h('b', { className: 'one' }),
    vol = h('b', { className: 'num one' }),
    bar = h('i'),
    prog = h('div', { className: 'prog', 'aria-hidden': 'true' }, bar)
  const hit = h('button', { type: 'button', className: 'play', onclick: toggle, 'aria-label': 'Start' })
  const zero = btn(
    'First exercise starts now',
    () => {
      const src = S.lib.find(l => l.id === run.id)
      run.start = Math.round(p.time())
      run.sure = true
      run.items.forEach(x => {
        x.done = 0
      })
      run.begun = null
      if (src) {
        src.start = run.start
        src.sure = true
        saveLib()
      }
      keep()
      paint()
    },
    'btn soft full mt-3',
  )
  const extra = btn('+15 s', more, 'chip'),
    minus = btn('−15 s', less, 'chip')
  // The panel of a lift: weight and reps with big buttons, and one button for "done".
  const lift = h('div', { className: 'lift' })
  const panel = x => {
    const e = exFor(x.name),
      stepper = (label, get, set, by) => {
        const v = h('input', {
          className: 'big-num',
          type: 'number',
          inputMode: 'decimal',
          step: 'any',
          min: 0,
          value: get(),
          placeholder: '0',
          'aria-label': label,
          oninput: ev => {
            set(ev.target.value)
            keep()
          },
          onfocus: ev => ev.target.select(),
        })
        const fitNum = () => {
          v.style.fontSize = v.value.length > 4 ? '22px' : ''
        }
        fitNum()
        const move = d => {
          const n = Math.max(0, +((+get() || 0) + d).toFixed(2))
          set(String(n))
          v.value = get()
          fitNum()
          keep()
          ui.rows.forEach(r => r.fill?.())
        }
        return dial(
          label,
          () => move(-by),
          v,
          () => move(by),
        )
      }
    const dial = (label, down, v, up, top) =>
      h(
        'div',
        { className: 'dial' },
        top || h('span', { className: 'grey text-[13px]' }, label),
        h(
          'div',
          {},
          tool('minus', `Less ${label}`, down, 'side small'),
          v,
          tool('plus', `More ${label}`, up, 'side small'),
        ),
      )
    // Two words over the number: what counts for this exercise. Holds and cardio machines know only time.
    const half = oneSide({ title: x.name }) ? 2 : 1,
      timer = !x.open,
      fixed = !!e?.type.includes('duration')
    const word = (text, on, act) => {
      const b = btn(text, act, '')
      b.setAttribute('aria-pressed', on)
      return b
    }
    const words = fixed
      ? null
      : h(
          'div',
          { className: 'kind', role: 'group', 'aria-label': 'Count reps or time' },
          word('reps', !timer, () => timer && setMode(x, 0)),
          word('time', timer, () => timer || setMode(x, x.held || 40)),
        )
    const load = /weight/.test(e?.type || '')
      ? stepper(
          S.unit,
          () => shown(x.kg),
          v => {
            x.kg = toKg(v)
          },
          S.unit === 'lb' ? 5 : 2.5,
        )
      : null
    if (timer) {
      const v = h('b', { className: 'big-num num', 'aria-live': 'polite' }, mmss(x.sec / half)),
        turn = d => {
          setTime(x, d)
          v.textContent = mmss(x.sec / half)
        }
      return lift.replaceChildren(
        h(
          'div',
          { className: 'flex gap-3' },
          load,
          dial(
            'time',
            () => turn(-1),
            v,
            () => turn(1),
            words,
          ),
        ),
      )
    }
    const repsDial = stepper(
      'reps',
      () => x.reps,
      v => {
        x.reps = v
      },
      1,
    )
    if (words) repsDial.firstChild.replaceWith(words)
    lift.replaceChildren(h('div', { className: 'flex gap-3' }, load, repsDial))
  }
  // One big button always does the next thing. Its word says which.
  const main = h('button', { type: 'button', className: 'btn full main' })
  const sound = tool(S.sound ? 'sound' : 'mute', 'Sound', () => {
    S.sound = !S.sound
    store('sound', S.sound)
    sound.replaceChildren(icon(S.sound ? 'sound' : 'mute'))
    sound.setAttribute('aria-pressed', S.sound)
    sfx('on')
  })
  sound.setAttribute('aria-pressed', S.sound)
  const list = h('ul', { className: 'log' })
  // The video is there to look something up. Who knows the exercise folds it away.
  const film = !w.video && w.items.some(demoOf),
    showFilm = () => {
      layer.classList.toggle('no-film', film && !S.film)
      if (reel && film) S.film ? reel.play() : reel.pause()
    }
  showFilm()
  ui = {
    sound,
    whole,
    main,
    film,
    showFilm,
    panel,
    stage,
    rows: [],
    list,
    pic,
    name,
    sub,
    big,
    dur,
    sets,
    next,
    hit,
    extra,
    minus,
    zero,
    vol,
    bar,
    at: null,
  }
  fillLog()
  layer.replaceChildren(
    ...[
      h(
        'header',
        { className: 'bar' },
        tool('down', 'Minimise', () => (history.length > 1 ? history.back() : (location.hash = '#home'))),
        h('span', { className: 'flex-1 text-center text-[17px]', 'aria-label': 'Duration' }, dur),
        w.sets ? tool('more', 'Options', steer) : sound,
        btn('Finish', finish, 'btn small'),
      ),
      stage,
      whole,
      h(
        'section',
        { className: 'now' },
        h('div', { className: 'flex items-center gap-4' }, pic, h('div', { className: 'min-w-0 flex-1' }, name, sub)),
        big,
        prog,
        lift,
        zero,
        h(
          'div',
          { className: 'controls' },
          minus,
          tool(
            'prev',
            'Back',
            () => {
              const at = starts(run.items, run.start),
                n = run.items.length,
                i = p.time() >= at[n - 1] + run.items[n - 1].sec ? n : here()
              jump(i === n || (i > 0 && p.time() - at[i] < 3) ? i - 1 : i)
            },
            'side',
          ),
          hit,
          tool(
            'next',
            'Skip',
            () => {
              const i = here()
              jump(i >= 0 ? i + 1 : p.time() < run.start ? 0 : run.items.length)
            },
            'side',
          ),
          extra,
        ),
      ),
      w.sets ? h('div', { className: 'main-dock' }, main) : null,
      w.sets ? h('div', { className: 'store', hidden: true }, list) : list,
    ].filter(Boolean),
  )
  const ready = x => {
    p = x
    prev = p.time()
    wall = performance.now()
    clearInterval(clock)
    clock = setInterval(step, 100)
    paint()
    if (auto) {
      auto = false
      toggle()
    } else if (revive) resume()
    revive = false
  }
  if (!w.video) {
    const has = w.items.some(demoOf)
    if (has && !DEMO) {
      const slot = h('div')
      stage.className = 'video'
      stage.append(slot)
      clips(
        slot,
        () => {
          stage.className = 'hidden'
        },
        w.clip?.whole,
      ).then(
        c => {
          if (run !== w) return c.close()
          reel = c
          ui.clip = d => {
            stage.className = d ? 'video' : 'hidden'
            c.show(d)
          }
          ui.key = null
          paint()
        },
        () => {
          stage.className = 'hidden'
        },
      )
    } else if (has) {
      stage.className = 'video'
      ui.clip = d =>
        stage.replaceChildren(
          d
            ? h(
                'a',
                {
                  className: 'away',
                  style: `--still:url(https://i.ytimg.com/vi/${d.video}/hqdefault.jpg)`,
                  href: `https://www.youtube.com/watch?v=${d.video}${d.from ? `&t=${d.from}s` : ''}`,
                  target: '_blank',
                  rel: 'noopener',
                  'aria-label': 'Watch the exercise on YouTube',
                },
                h('span', { className: 'round' }, icon('play')),
              )
            : '',
        )
    }
    return ready(timer(w.t))
  }
  // Some videos may only play on YouTube itself. The log then runs here beside it.
  const outside = text => {
    run.away = true
    stage.replaceChildren(
      h(
        'a',
        {
          className: 'away',
          style: `--still:url(https://i.ytimg.com/vi/${w.video}/hqdefault.jpg)`,
          href: `https://www.youtube.com/watch?v=${w.video}&t=${Math.floor(w.t)}s`,
          target: '_blank',
          rel: 'noopener',
        },
        h('span', { className: 'round' }, icon('play')),
        h('b', {}, 'Open in YouTube'),
        h('span', { className: 'text-sm grey' }, text),
      ),
    )
    ready(timer(w.t))
  }
  if (DEMO) return outside('Start both together. The log runs here.')
  const slot = h('div')
  stage.append(slot)
  youtube(slot, w.video, w.t, e => {
    if (run === w && p && !w.away) {
      p.close()
      outside(e.message)
    }
  }).then(
    x => (run === w ? ready(x) : x.close()),
    e => run === w && outside(e.message),
  )
}

// After a reload the rest and a lift go on as if the page had stayed open. A timed set waits, because nobody saw it.
function resume() {
  const i = here(),
    x = run.items[i],
    at = starts(run.items, run.start)[i],
    gone = Math.min(600, (Date.now() - run.at) / 1000)
  if (run.video || (x && !x.rest && !x.open)) return
  if (x) {
    const t = x.rest ? Math.min(p.time() + gone, at + x.sec - 0.2) : p.time() + gone
    if (x.open) x.sec = Math.max(x.sec, Math.ceil(t - at) + 2)
    p.seek(t)
    prev = t
  }
  p.play()
  wall = performance.now()
  paint()
}

// Lifts end with a line that adds one more set, like in Hevy.
function fillLog() {
  ui.rows = run.items.map(row)
  ui.list.replaceChildren(
    ...ui.rows.flatMap((r, i) => {
      const x = r.x,
        end = run.sets && x.open && !run.items.slice(i + 1).some(y => y.name === x.name)
      return [
        r.head,
        r.el,
        end
          ? h(
              'li',
              { className: 'plus-set' },
              tool('plus', 'Add set', () => addSet(x)),
            )
          : null,
      ].filter(Boolean)
    }),
  )
}
function addSet(x) {
  const i = run.items.indexOf(x),
    at = starts(run.items, run.start),
    passed = p.time() >= at[i] + x.sec
  const rest = run.items.slice(0, i).findLast(y => y.rest)?.sec || 60
  const more = [
    { name: 'Rest', sec: rest, rest: true, done: 0 },
    { ...x, sec: 45, done: 0, on: undefined, ahead: undefined },
  ]
  run.items.splice(i + 1, 0, ...more)
  // A set added to an earlier exercise is only listed. The clock stays where the person is.
  if (passed) {
    p.seek(p.time() + rest + 45)
    prev = p.time()
    wall = performance.now()
  }
  navigator.vibrate?.(8)
  keep()
  fillLog()
  ui.key = null
  paint()
}

function step() {
  if (!run || !p) return
  const t = p.time(),
    ms = performance.now()
  let at = starts(run.items, run.start)
  // The phone may have paused the page. An open set still waits for its tap.
  const o = p.playing() ? run.items.findIndex((x, k) => x.open && !x.on && at[k] + x.sec > prev && at[k] <= t) : -1
  if (o >= 0 && t > at[o] + run.items[o].sec - 1) {
    run.items[o].sec = Math.ceil(t - at[o]) + 1
    at = starts(run.items, run.start)
  }
  if (p.playing()) {
    run.begun ??= new Date().toISOString()
    run.last = new Date().toISOString()
    wake()
    credit(run.items, at, prev, t, (ms - wall) / 1000, p.rate())
  } else if (t > prev && t - prev < 1) credit(run.items, at, prev, t, (ms - wall) / 1000, p.rate())
  prev = t
  wall = ms
  run.t = t
  // A set that was ticked ahead of time is not asked for again.
  const k = here(),
    y = run.items[k]
  if (p.playing() && y?.open && y.on && y.ahead) {
    const n = run.items.findIndex((z, j) => j > k && !z.rest && !(z.open && z.on && z.ahead))
    return jump(n < 0 ? run.items.length : n)
  }
  if (Math.floor(ms / 1000) !== step.last) {
    step.last = Math.floor(ms / 1000)
    keep()
  }
  paint()
  // The end opens the review once. After that the person may look around freely.
  const over = t >= at.at(-1) + run.items.at(-1).sec || p.ended?.()
  if (!over) run.over = false
  else if (run.begun && !run.over) {
    run.over = true
    p.pause()
    location.hash = '#finish'
  }
}

function paint() {
  if (!ui || !p) return
  const t = p.time(),
    at = starts(run.items, run.start),
    i = segAt(run.items, at, t)
  const n = i < 0 ? at.findIndex(x => x > t) : i + 1,
    now = run.items[i],
    after = run.items.slice(Math.max(0, n)).find(x => !x.rest)
  const left = hold
      ? (ui.until - performance.now()) / 1000
      : now
        ? now.open
          ? t - at[i]
          : at[i] + now.sec - t
        : n >= 0
          ? at[n] - t
          : 0,
    sec = Math.max(0, now?.open ? Math.floor(left) : Math.ceil(left))
  const key = `${i}/${hold ? 'h' : ''}`,
    show = now && !now.rest ? now : after
  if (ui.key !== key) {
    ui.key = key
    const ex = show && exFor(show.name)
    ui.name.textContent = hold
      ? 'Take your time'
      : now?.rest
        ? now.say || 'Rest'
        : now
          ? now.say || short(ex?.title || now.name)
          : n >= 0
            ? 'Get ready'
            : 'Done'
    const mine = run.sets && now ? work(run.items).filter(y => y.name === now.name) : work(run.items),
      then = run.sets && after?.name === now?.name ? null : after
    if (run.sets && now && !now.rest)
      ui.sub.textContent = `Set ${mine.indexOf(now) + 1} of ${mine.length}${oneSide({ title: now.name }) ? ', each side' : ''}`
    else if (run.sets && show) {
      const all = work(run.items).filter(y => y.name === show.name)
      ui.sub.textContent = `${now ? 'Next: ' : ''}${short(ex?.title || show.name)}${now && all.indexOf(show) ? `, set ${all.indexOf(show) + 1}` : ''}`
    } else
      ui.sub.textContent =
        now && !now.rest
          ? `${run.sets ? kind(ex?.title || now.name) : ''}${run.sets && kind(ex?.title || now.name) ? 'set' : 'Set'} ${mine.indexOf(now) + 1} of ${mine.length}${run.sets && oneSide({ title: now.name }) ? ', each side' : ''}${(run.video || run.sets) && then ? `, then ${then.say || then.name}` : ''}`
          : show
            ? show.say || short(ex?.title || show.name)
            : ''
    if (!run.sets) ui.pic.replaceChildren(thumb(ex))
    else ui.pic.replaceChildren(...(S.film && ui.film ? [] : [thumb(ex)]))
    if (!calm.matches && ui.at !== null)
      for (const el of [ui.name, ui.pic])
        el.animate(
          [
            { opacity: 0, transform: 'translateX(12px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 240, easing: 'cubic-bezier(.23,1,.32,1)' },
        )
    layer.classList.toggle('resting', !!(now?.rest && !now.say) || !!hold)
    layer.classList.toggle('lifting', !!now?.open)
    ui.extra.classList.toggle('invisible', !now?.rest && !hold && !run.video)
    ui.minus.classList.toggle('invisible', !now?.rest || (run.video && !run.away))
    // Dials stand under the lift, and under the clock of a timed set.
    layer.classList.toggle('timing', !!(run.sets && now && !now.rest && !now.open))
    if (now && !now.rest && (now.open || run.sets)) ui.panel(now)
    ui.demo = show && demoOf(show)
    if (layer.classList.contains('on')) ui.clip?.(ui.demo)
    if (p.playing() && ui.at !== null) {
      // A finished timer rings, the end of a rest calls. Jumping by hand stays quiet.
      const was = run.items[ui.at]
      if (!still && was !== now)
        sfx(now?.rest ? (was?.open ? null : 'end') : was && !was.rest ? (was.open ? null : 'end') : 'go')
      navigator.vibrate?.(now?.rest ? 60 : 180)
      if (run.pace && (!run.video || run.away) && spoke !== i) {
        spoke = i
        say(
          now?.rest && show
            ? `${now.say || 'Rest'}. Next, ${show.say || ex?.title || show.name}`
            : now?.say || ex?.title || now?.name || '',
        )
      }
    }
    ui.rows.forEach((r, k) => r.el.classList.toggle('now', k === i))
    const el = ui.rows[i]?.el
    if (el && !el.hidden)
      ui.list.scrollTo({
        top: el.offsetTop - ui.list.offsetTop - (run.sets ? 84 : 60),
        behavior: calm.matches ? 'auto' : 'smooth',
      })
    ui.at = i
    still = false
  }
  const c = run.pace && now?.open && !now.on ? pace(now, left) : null
  if (c && p.playing() && c.k > 0 && ui.k !== `${i}/${c.k}`) {
    ui.k = `${i}/${c.k}`
    if (c.k > c.all) return setDone()
    say(c.half ? `Switch sides. ${c.n}` : String(c.n))
  }
  if (
    run.sets &&
    now &&
    !now.rest &&
    !now.open &&
    oneSide({ title: now.name }) &&
    p.playing() &&
    left <= now.sec / 2 &&
    left > now.sec / 2 - 1 &&
    ui.turned !== i
  ) {
    ui.turned = i
    sfx('go')
  }
  if (now?.rest || hold) ui.bar.style.transform = `scaleX(${Math.max(0, Math.min(1, left / (hold ? 15 : now.sec)))})`
  if (ui.sec !== sec) {
    ui.sec = sec
    ui.big.textContent = c ? `${Math.min(Math.max(0, c.n), c.reps)}/${c.reps}` : mmss(sec)
    const hot = sec <= 3 && sec > 0 && p.playing() && !now?.open
    ui.big.classList.toggle('hot', hot)
    if (hot && beeped !== `${i}/${sec}`) {
      beeped = `${i}/${sec}`
      sfx('tick')
      if (!calm.matches)
        ui.big.animate([{ transform: 'scale(1.1)' }, { transform: 'none' }], {
          duration: 265,
          easing: 'cubic-bezier(.23,1,.32,1)',
        })
    }
    ui.next.textContent = after ? after.say || after.name : 'Finish'
    ui.dur.textContent = mmss(played())
    if (mini.firstChild) mini.querySelector('.num').textContent = mmss(sec)
  }
  ui.rows.forEach((r, k) => {
    if (r.x.rest) return
    const past = t >= at[k] + r.x.sec,
      on = isOn(r.x),
      full = r.x.open ? !!r.x.on : (r.x.done || 0) >= r.x.sec - 0.3
    const s =
      k === i && !full ? 'now' : r.x.on !== undefined ? 'set' : past || full ? (on || full ? 'done' : 'skip') : ''
    r.sweep.style.transform = `scaleX(${s === 'now' ? (r.x.done || 0) / r.x.sec : 0})`
    if (r.el.dataset.s !== s) {
      const fresh = (s === 'done' || (s === 'set' && on)) && r.el.dataset.s === 'now'
      r.el.dataset.s = s
      r.draw()
      r.el.classList.toggle('done', s === 'done' || (s === 'set' && on))
      r.el.classList.toggle('skip', s === 'skip')
      if (fresh) {
        r.el.classList.add('fresh')
        navigator.vibrate?.(15)
      }
    }
  })
  if (run.sets) segments(now || after)
  layer.classList.toggle('counting', !!c)
  const on = p.playing() || !!hold
  if (ui.hit.dataset.on !== String(on)) {
    ui.hit.dataset.on = on
    ui.hit.replaceChildren(icon(on ? 'pause' : 'play', 34))
    ui.hit.setAttribute('aria-label', on ? 'Pause' : run.begun ? 'Continue' : 'Start')
  }
  if (run.sets) {
    const [word, act] =
      i < 0 && n < 0
        ? ['Finish', finish]
        : i < 0
          ? [
              'Start now',
              () => {
                if (!p.playing()) p.play()
                jump(0)
              },
            ]
          : now.open
            ? ['Done', setDone]
            : !on
              ? [now.rest || now.done > 0 ? 'Continue' : 'Start', toggle]
              : now.rest
                ? ['Skip rest', () => jump(here() + 1)]
                : ['Pause', toggle]
    if (ui.word !== word) {
      ui.word = word
      ui.main.textContent = word
      ui.main.onclick = act
      ui.main.classList.toggle('done-btn', word === 'Done')
      ui.main.classList.toggle('soft', /Skip|Pause/.test(word))
    }
  }
  ui.extra.disabled = i < 0 || !!hold
  ui.minus.disabled = ui.extra.disabled || (run.video && !run.away)
  if (run.sets) {
    const v = work(run.items).reduce((a, x) => a + (isOn(x) ? (+x.kg || 0) * (+x.reps || 0) : 0), 0)
    ui.vol.textContent = `${Math.round(+shown(v) || 0)} ${S.unit}`
  }
  ui.zero.hidden = run.sets || run.sure || !(p.playing() && !hold)
}

// One short line per exercise, filled by its finished sets.
function segments(x) {
  const names = [...new Set(work(run.items).map(y => y.name))],
    bar = ui.whole
  if (bar.children.length !== names.length) bar.replaceChildren(...names.map(() => h('span', {}, h('i'))))
  let sum = 0,
    all = 0
  names.forEach((n, k) => {
    const mine = work(run.items).filter(y => y.name === n),
      got = mine.filter(isOn).length
    sum += got
    all += mine.length
    bar.children[k].firstChild.style.width = `${(got / mine.length) * 100}%`
    bar.children[k].classList.toggle('cur', x?.name === n)
  })
  bar.setAttribute('aria-label', `${sum} of ${all} sets`)
}
// All sets as a table, for looking back and changing numbers.
function table() {
  const home = layer.querySelector('.store')
  sheet('Sets', ui.list, { tall: true, onclose: () => setTimeout(() => home.append(ui.list), 260) })
}

// What a player would show as buttons is rarely needed during a lift.
function steer() {
  const i = here(),
    on = p.playing()
  menu('Workout', [
    ['list', 'All sets', table],
    ui.film && [
      'film',
      S.film ? 'Hide video' : 'Show video',
      () => {
        S.film = !S.film
        store('film', S.film)
        ui.showFilm()
        ui.key = null
        paint()
      },
    ],
    run.items[i]?.open && [
      'lift',
      run.pace ? 'Stop counting reps' : 'Count reps for me',
      () => {
        run.pace = !run.pace
        if (run.pace && !S.sound) ui.sound.click()
        keep()
        ui.sec = null
        paint()
      },
    ],
    (run.items[i]?.open || run.items[i]?.rest) && [on ? 'pause' : 'play', on ? 'Pause' : 'Continue', toggle],
    i > 0 && [
      'prev',
      'Previous set',
      () => {
        let k = i - 1
        while (k > 0 && run.items[k].rest) k--
        run.items[k].on = run.items[k].ahead = undefined
        jump(k)
      },
    ],
    !run.items[i]?.rest && ['next', 'Skip this set', () => jump(i < 0 ? 0 : i + 1)],
    [S.sound ? 'mute' : 'sound', S.sound ? 'Sound off' : 'Sound on', () => ui.sound.click()],
  ])
}
function finish() {
  const was = p?.playing()
  p?.pause()
  clearTimeout(hold)
  hold = null
  paint()
  const some = work(run.items).some(isOn)
  // Something was done: straight to the last page, which also has the way back.
  if (some && run.sets) {
    run.begun ??= new Date().toISOString()
    run.last ??= run.begun
    keep()
    location.hash = '#finish'
    return
  }
  menu(
    'Finish workout?',
    [
      some && [
        'check',
        'Finish',
        () => {
          run.begun ??= new Date().toISOString()
          run.last ??= run.begun
          keep()
          location.hash = '#finish'
        },
      ],
      [
        'x',
        'Discard workout',
        () => {
          drop()
          location.hash = '#home'
          toast('Workout discarded')
        },
        'red',
      ],
    ],
    {
      under: run.video ? ui.stage : null,
      onclose: () => {
        if (was && run && location.hash === '#live' && !p.playing()) toggle()
      },
    },
  )
}

export function open() {
  if (!run) return location.replace('#home')
  if (!ui) build()
  layer.classList.add('on')
  layer.inert = false
  ui.clip?.(ui.demo)
  if (S.film || run.video) reel?.play()
  mini.replaceChildren()
}
// YouTube must not play out of sight, a plain timer may.
export function hide(view) {
  layer.classList.remove('on')
  layer.inert = true
  reel?.pause()
  if (hold) {
    clearTimeout(hold)
    hold = null
  }
  if ((run?.video && !run.away) || view === 'finish') p?.pause()
  if (!run || view === 'finish') return mini.replaceChildren()
  mini.replaceChildren(
    h(
      'button',
      { type: 'button', className: 'resume', onclick: () => (location.hash = '#live') },
      h(
        'span',
        { className: 'min-w-0 flex-1 text-left' },
        h('span', { className: 'one font-semibold' }, run.title),
        h('span', { className: 'grey text-sm' }, old && !ui ? 'Not saved yet' : 'Workout in progress'),
      ),
      h('b', { className: 'num blue' }, ui ? mmss(ui.sec || 0) : ''),
      icon('right'),
    ),
  )
}
