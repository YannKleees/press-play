import { videoId, mmss, clean } from './lib.js'
import { h, btn, tool, sheet, menu, toast, sortable, calm } from './ui.js'
import { icon } from './icons.js'
import { body, crop, NAMES } from './body.js'
import { relative, top } from './plan.js'
import {
  S,
  DEMO,
  BUILTIN,
  VIDEOS,
  exFor,
  setPick,
  byId,
  now7,
  muscles,
  work,
  length,
  getWork,
  add,
  own,
  saveLib,
  plan,
  api,
  post,
  connect,
  loadPast,
  loadOld,
  forget,
  forRoutine,
  store,
  load,
  lastSet,
  shown,
  toKg,
  fits,
} from './state.js'
import { thumb, pick } from './parts.js'
import {
  GEAR,
  PLACES,
  GROUPS,
  SPLITS,
  useful,
  groupOf,
  usable,
  choose,
  replace,
  toSets,
  inPool,
  isLong,
  oneSide,
  pause,
  progress,
  holds,
} from './make.js'
import { clips } from './players.js'
import { sfx, kind as soundKind } from './sound.js'
import { run, begin, drop, open as openLive, hide as hideLive, isOn, played, real, copyDown } from './live.js'

const page = document.querySelector('#page'),
  tabs = document.querySelector('#tabs')
const go = hash => {
  location.hash = hash
}
const back = to =>
  tool('left', 'Back', () => {
    if (depth > 0) history.back()
    else go(to)
  })
const names = w => [...new Set(work(w.items).map(x => exFor(x.name)?.title || x.name))].join(', ')
const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`
const minutes = w =>
  count(Math.max(1, Math.round(((!w.guide && w.len) || length(w.items)) / 60)), 'min').replace('mins', 'min')
const main = w => top(muscles(w.items), 1)[0]?.[0]
const cover = w =>
  w.video
    ? h(
        'span',
        { className: 'cover' },
        h('img', {
          src: `https://i.ytimg.com/vi/${w.video}/mqdefault.jpg`,
          alt: '',
          loading: 'lazy',
          onerror(e) {
            e.target.replaceWith(crop(main(w)))
          },
        }),
      )
    : h('span', { className: 'cover' }, crop(main(w)))
const start = (w, short) => {
  if (!work(w.items).length) return go(`#edit-${own(w).id}`)
  if (run && run.begun)
    return menu('A workout is still running', [
      ['play', 'Continue it', () => go('#live')],
      [
        'x',
        'Discard it and start this one',
        () => {
          sfx('start')
          begin(w, short)
        },
        'red',
      ],
    ])
  sfx('start')
  begin(w, short)
}

function options(w) {
  const mine = S.lib.includes(w),
    m = main(w),
    rest = work(w.items).filter(x => !exFor(x.name)).length
  menu(w.title || 'Workout', [
    ['list', mine ? 'Edit' : 'Edit a copy', () => go(`#edit-${own(w).id}`)],
    m && ['search', 'Find similar videos', () => go(`#find-${m}`)],
    S.user &&
      !w.routine &&
      work(w.items).length &&
      !rest && [
        'lift',
        'Save as Hevy routine',
        async () => {
          try {
            await post('/api/routines', {
              title: w.title || 'Workout',
              video: w.video,
              exercises: payload(work(w.items).map(x => ({ ...x, done: x.sec, reps: '' }))),
            })
            toast('Saved to your Hevy routines')
          } catch (e) {
            toast(e.message)
          }
        },
      ],
    mine && [
      'x',
      'Delete',
      () => {
        S.lib = S.lib.filter(x => x !== w)
        saveLib()
        toast('Deleted here. Workouts in Hevy stay.')
        go('#workouts')
        route()
      },
      'red',
    ],
  ])
}
const grouped = items =>
  work(items).reduce((m, x) => {
    const k = exFor(x.name)?.title || x.name
    return m.set(k, [...(m.get(k) || []), x])
  }, new Map())
const payload = rows =>
  rows.map(x => {
    const e = exFor(x.name)
    return {
      id: e.id,
      type: e.type,
      seconds: Math.round(real(x) || x.sec),
      reps: Math.max(0, Math.round(+x.reps)) || null,
      kg: /weight/.test(e.type) && x.kg !== '' && x.kg != null ? Math.max(0, +x.kg) : null,
      clock: !x.open && !+x.reps && !e.type.includes('duration') ? Math.round(real(x) || x.sec) : null,
    }
  })

function account() {
  const s = sheet(S.user || 'Press Play', [
    S.user
      ? btn(
          'Disconnect Hevy',
          async () => {
            await api('/api/disconnect', { method: 'POST' }).catch(() => {})
            forget()
            s.close()
            route()
          },
          'btn soft full',
        )
      : DEMO
        ? h('p', { className: 'grey' }, 'Demo with a sample week')
        : h('a', { href: '/login', className: 'btn full' }, 'Connect Hevy'),
    h(
      'div',
      { className: 'seg mt-4', style: `--i: ${S.unit === 'lb' ? 1 : 0}`, role: 'group', 'aria-label': 'Weight unit' },
      ['kg', 'lb'].map(u => {
        const b = btn(
          u,
          () => {
            S.unit = u
            store('unit', u)
            s.close()
            account()
          },
          '',
        )
        b.setAttribute('aria-pressed', S.unit === u)
        return b
      }),
    ),
    h(
      'label',
      { className: 'line static mt-2 justify-between' },
      'Sound',
      h('input', {
        type: 'checkbox',
        className: 'switch',
        checked: S.sound,
        onchange(e) {
          S.sound = e.target.checked
          store('sound', S.sound)
          sfx('end')
        },
      }),
    ),
    navigator.audioSession
      ? h(
          'label',
          { className: 'line static justify-between' },
          'Also when silent',
          h('input', {
            type: 'checkbox',
            className: 'switch',
            checked: S.loud,
            onchange(e) {
              S.loud = e.target.checked
              store('loud', S.loud)
              soundKind()
              sfx('end')
            },
          }),
        )
      : null,
    h(
      'p',
      { className: 'grey mt-2 text-sm' },
      'Not affiliated with Hevy. ',
      DEMO ? '' : h('a', { href: 'privacy.html', className: 'blue' }, 'Privacy'),
    ),
  ])
}

// The three steps: what is here, what to train, and the finished workout.
const saved = load('setup', null)
const setup = {
  place: 'Home',
  on: { ...PLACES.Home },
  groups: null,
  routine: null,
  minutes: 30,
  seed: 0,
  ...saved,
  ...(/^#(plan|gear)$/.test(location.hash) ? {} : { groups: null, seed: 0 }),
}
if (!setup.rooms)
  setup.rooms = { Home: setup.place === 'Gym' ? { ...PLACES.Home } : { ...setup.on }, Gym: { ...PLACES.Gym } }
for (const p of ['Home', 'Gym']) setup.rooms[p] = { ...PLACES[p], ...setup.rooms[p] } // new equipment for old rooms
if (!setup.rooms[setup.place]) setup.place = 'Home'
const bare = mat => ({ ...PLACES.Nothing, mat })
setup.on = setup.bare ? bare(setup.bare === 'mat') : setup.rooms[setup.place]
const keepSetup = () => store('setup', setup)
const usedDays = () => {
  const l = now7().last
  return g => Math.min(...GROUPS[g][1].map(m => l[m] ?? 99))
}
// The split that waited longest. A split counts as trained when its least rested muscle was.
const dueGroups = () => {
  const days = usedDays(),
    rest = k => Math.min(...SPLITS[k].map(days))
  return SPLITS[['Push', 'Pull', 'Legs'].reduce((a, b) => (rest(b) > rest(a) ? b : a))]
}
const splitOf = gs =>
  Object.keys(SPLITS).find(k => SPLITS[k].length === gs.length && SPLITS[k].every(g => gs.includes(g)))
const say = gs =>
  gs
    .map(g => GROUPS[g][0])
    .join(', ')
    .replace(/, ([^,]*)$/, ' and $1')
    .toLowerCase()
    .replace(/^./, c => c.toUpperCase())
// The highlight of a segment slides to the pressed button.
const segAtPressed = seg => {
  const i = [...seg.children].findIndex(b => b.getAttribute('aria-pressed') === 'true')
  seg.classList.toggle('none', i < 0)
  if (i >= 0) seg.style.setProperty('--i', i)
}
const pressed = (b, on) => {
  b.setAttribute('aria-pressed', !!on)
  return b
}

// "Bench Press (Barbell)" is one name and one tool. Pages with little room show them apart.
const lean = t => t.replace(/ \([^)]*\)$/, ''),
  gearOf = t => t.match(/ \(([^)]*)\)$/)?.[1] || ''

let room = null,
  figure = null,
  caption = 0
const ROOMS = ['Home', 'Gym']
// One quiet line under the picture. It confirms a tap and then returns to the hint.
function whisper(hint) {
  const el = h('p', { className: 'said', role: 'status' })
  const rest = () => {
    clearTimeout(caption)
    el.textContent = hint()
  }
  const tell = text => {
    el.textContent = text
    clearTimeout(caption)
    caption = setTimeout(rest, 1600)
    if (!calm.matches)
      el.animate(
        [
          { opacity: 0, transform: 'translateY(4px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 200, easing: 'cubic-bezier(.23,1,.32,1)' },
      )
  }
  return { el, rest, tell }
}
const wordRow = (label, names) => h('div', { className: 'places', role: 'group', 'aria-label': label }, names)

let chosen = false
// First: what to train. Gym words on top, single muscles by touching the body.
function home() {
  const days = usedDays(),
    names = Object.keys(GROUPS)
  // A suggestion stays open until the first tap, because the Hevy log may still be loading.
  setup.groups = ((chosen && setup.groups) || dueGroups()).filter(g => GROUPS[g])
  const line = whisper(() => {
    const gs = setup.groups
    if (!gs.length || splitOf(gs) || gs.length < 3) return ''
    return say(gs)
  })
  const pickMuscle = m => {
      const g = groupOf(m)
      if (g) flip(g)
    },
    who = h('div', { className: 'who' }),
    chips = h('div', { className: 'sr-only', role: 'group', 'aria-label': 'Muscles' })
  const list = Object.keys(SPLITS),
    since = gs => {
      if (!S.past.length) return ''
      const d = Math.min(...gs.map(days))
      return d > 27 ? '4+ weeks' : d < 1 ? 'Today' : d < 2 ? 'Yesterday' : `${Math.floor(d)} days`
    }
  const light = gs => ({
    ...(gs.includes('cardio') ? Object.fromEntries(names.flatMap(g => GROUPS[g][1]).map(m => [m, 0.4])) : {}),
    ...Object.fromEntries(gs.flatMap(g => GROUPS[g][1]).map(m => [m, 1])),
  })
  const name = h('span', { className: 'one' })
  const title = h(
    'button',
    { type: 'button', className: 'choice', 'aria-haspopup': 'dialog', onclick: () => choices() },
    name,
    icon('down', 24),
  )
  const take = k => {
    sfx('pick')
    chosen = true
    setup.groups = [...SPLITS[k]]
    draw(true, true)
    line.rest()
  }
  // Every choice with its picture, its muscles and how long they have rested.
  function choices() {
    const due = splitOf(dueGroups()),
      now = splitOf(setup.groups)
    const s = sheet(
      'Workouts',
      [
        h(
          'ul',
          {},
          list.map(k =>
            h(
              'li',
              {},
              h(
                'button',
                {
                  type: 'button',
                  className: 'line pickrow',
                  'aria-pressed': String(k === now),
                  onclick() {
                    s.close()
                    take(k)
                  },
                },
                h('span', { className: 'mini' }, crop(k)),
                h('span', { className: 'one flex-1 font-semibold' }, k),
                h(
                  'span',
                  { className: `text-sm ${k === due ? 'blue font-semibold' : 'grey'}` },
                  k === due ? 'Suggested' : since(SPLITS[k]),
                ),
                k === now ? icon('check', 20) : null,
              ),
            ),
          ),
        ),
      ],
      { tall: true },
    )
  }
  const send = btn(
    '',
    () => {
      chosen = true
      setup.routine = null
      setup.seed = 0
      keepSetup()
      go('#gear')
    },
    'btn full onward',
  )
  const flip = g => {
    chosen = true
    const had = setup.groups.includes(g)
    setup.groups = had ? setup.groups.filter(x => x !== g) : [...setup.groups, g]
    sfx(had ? 'off' : 'on')
    draw(true)
    line.tell(`${GROUPS[g][0]} ${had ? 'removed' : 'added'}`)
  }
  function draw(tapped, turn) {
    if (tapped) navigator.vibrate?.(8)
    const now = splitOf(setup.groups)
    figure?.set(light(setup.groups), turn)
    name.textContent =
      now ||
      (setup.groups.length > 2
        ? `${setup.groups.length} muscle groups`
        : setup.groups.length
          ? say(setup.groups)
          : 'Pick a muscle')
    title.setAttribute('aria-label', `${name.textContent}. Choose another workout`)
    chips.replaceChildren(
      ...names.map(g =>
        pressed(
          btn(GROUPS[g][0], () => flip(g), ''),
          setup.groups.includes(g),
        ),
      ),
    )
    const n = setup.groups.length
    send.replaceChildren(h('span', { className: 'one' }, 'Continue'), icon('right', 22))
    send.disabled = !n
  }
  draw()
  line.rest()
  // Without WebGL the flat drawing does the same job.
  import('./figure.js')
    .then(m => m.createFigure(who, { onpick: pickMuscle }))
    .catch(e => {
      console.warn(e)
      const flat = body({}, pickMuscle)
      who.replaceChildren(flat)
      return { set: flat.set, destroy() {} }
    })
    .then(x => {
      if (!who.isConnected || figure) return x.destroy()
      figure = x
      x.set(light(setup.groups))
      x.spin?.()
      who.classList.add('there')
    })
  return [
    h(
      'div',
      { className: 'home' },
      h(
        'header',
        { className: 'big-bar gap-3' },
        h('h1', { className: 'min-w-0 flex-1' }, title),
        tool('user', 'Account', account),
      ),
      who,
      chips,
      line.el,
      h('div', { className: 'next' }, send),
    ),
  ]
}

// Second: the equipment that helps for it. Tapping a spot puts it there or takes it away.
function gear() {
  const r = S.routines.find(x => x.id === setup.routine),
    all = byId()
  const groups = r
    ? [...new Set(r.exercises.map(e => groupOf((all.get(e.id) || exFor(e.title))?.muscle)).filter(Boolean))]
    : setup.groups?.length
      ? setup.groups
      : (setup.groups = [...dueGroups()])
  // Coming back from a workout without equipment, the room is as it was left.
  setup.bare = false
  setup.on = setup.rooms[setup.place]
  const show = useful(groups),
    names = Object.fromEntries(show.map(k => [k, GEAR[k]]))
  const host = h('div', { className: 'room' }),
    chips = h('div', { className: 'gear', role: 'group', 'aria-label': 'Equipment' })
  const line = whisper(() => '')
  const flip = k => {
    setup.on[k] = !setup.on[k]
    keepSetup()
    room?.set(k, setup.on[k])
    sfx(setup.on[k] ? 'on' : 'off')
    navigator.vibrate?.(8)
    draw()
    line.tell(GEAR[k])
  }
  // Each place keeps its own equipment.
  const move = p => {
    if (!p || p === setup.place) return
    setup.place = p
    setup.on = setup.rooms[p]
    keepSetup()
    room?.all(setup.on)
    sfx('pick')
    navigator.vibrate?.(8)
    draw()
    line.rest()
  }
  const top = wordRow(
    'Where you train',
    ROOMS.map(p => btn(p, () => move(p), '')),
  )
  function draw() {
    ;[...top.children].forEach(b => pressed(b, b.textContent === setup.place))
    // Without WebGL these are the page. With it they serve keyboards and screen readers.
    chips.replaceChildren(
      ...show.map(k =>
        pressed(
          btn(GEAR[k], () => flip(k), 'chip'),
          setup.on[k],
        ),
      ),
    )
  }
  draw()
  line.rest()
  room?.destroy()
  room = null
  if (show.length)
    import('./room.js')
      .then(m =>
        m.createRoom(host, {
          on: {},
          names,
          onToggle: flip,
          onSwipe: d => move(ROOMS[ROOMS.indexOf(setup.place) + d]),
        }),
      )
      .then(x => {
        if (!host.isConnected) return x.destroy()
        room = x
        chips.classList.add('sr-only')
        x.all(setup.on)
      })
      .catch(e => {
        console.warn(e)
        host.hidden = true
      })
  return [
    h(
      'div',
      { className: 'home deep' },
      h('header', { className: 'bar' }, back('#home'), h('span', { className: 'flex-1' }), top),
      host,
      chips,
      h(
        'div',
        { className: 'foot' },
        line.el,
        h(
          'div',
          { className: 'next stack' },
          btn('Build workout', () => go('#plan'), 'btn full'),
          h(
            'div',
            { className: 'flex justify-center gap-2' },
            [
              ['Only a mat', 'mat'],
              ['No equipment', 'none'],
            ].map(([label, v]) =>
              btn(
                label,
                () => {
                  setup.bare = v
                  setup.on = bare(v === 'mat')
                  keepSetup()
                  go('#plan')
                },
                'quiet',
              ),
            ),
          ),
        ),
      ),
    ),
  ]
}

const known = x => S.past.some(w => w.sets.some(s => s[0] === x.id))
function list() {
  const r = S.routines.find(x => x.id === setup.routine)
  if (!r) {
    const wk = now7(),
      found = choose({
        on: setup.on,
        groups: setup.groups?.length ? setup.groups : (setup.groups = [...dueGroups()]),
        minutes: setup.minutes,
        seed: setup.seed,
        known,
        fresh: x => !(wk.last[x.muscle] < 2),
      })
    // As many sets as fit the chosen time.
    const off = k => Math.abs(length(toSets(found.map(x => ({ x, n: k })))) - setup.minutes * 60),
      n = [2, 3, 4, 5].reduce((a, b) => (off(b) < off(a) ? b : a))
    return { title: splitOf(setup.groups) || say(setup.groups), rows: found.map(x => ({ x, n })), missing: [] }
  }
  const all = byId(),
    rows = [],
    missing = []
  for (const e of r.exercises) {
    const was = all.get(e.id) || exFor(e.title),
      x =
        was &&
        replace(
          was,
          setup.on,
          rows.map(y => y.x.title),
        )
    if (x)
      rows.push({
        x: { rank: 2, pattern: '', needs: [], ...x },
        n: Math.min(5, e.sets || 3),
        instead: x.title === e.title ? '' : e.title,
      })
    else missing.push(e.title)
  }
  return { title: r.title, rows, missing }
}

let made = load('made', null)
// What was set by hand on this page comes first, then what was used the last time.
const tune = row => ({ ...row, time: row.time ?? S.modes[row.x.title], rest: row.rest ?? S.rests[row.x.title] })
function ready() {
  if (!setup.groups?.length) setup.groups = [...dueGroups()]
  const key = JSON.stringify([setup.on, setup.groups, setup.routine, setup.minutes, setup.seed])
  if (made?.key !== key) made = { key, ...list() }
  store('setup', setup)
  store('made', made)
  loadOld(made.rows.map(r => r.x.id)).then(
    got => {
      if (got && location.hash === '#plan') route()
    },
    () => {},
  )
  const { title, rows, missing } = made,
    w = { id: 'made', title: title || 'Workout', items: rows.length ? toSets(rows.map(tune)) : [], start: 0 }
  const r = S.routines.find(x => x.id === setup.routine)
  S.on = setup.on
  const vids = r
    ? forRoutine(r)
        .filter(x => x.c.hit >= Math.max(2, x.c.of / 2))
        .map(x => [x.w, `${x.c.hit} of ${x.c.of} exercises`])
    : matching(setup.groups).map(v => [v, ''])
  const other = row => {
    const near = usable(setup.on)
      .filter(x => groupOf(x.muscle) === groupOf(row.x.muscle) && !rows.some(y => y.x.title === x.title))
      .sort(
        (a, b) =>
          (b.pattern === row.x.pattern) - (a.pattern === row.x.pattern) ||
          (b.muscle === row.x.muscle) - (a.muscle === row.x.muscle) ||
          a.rank - b.rank,
      )
      .slice(0, 8)
    const s = sheet(
      'Swap',
      near.length
        ? h(
            'ul',
            {},
            near.map(x =>
              h(
                'li',
                {},
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'line',
                    onclick() {
                      s.close()
                      row.x = x
                      row.instead = ''
                      route()
                    },
                  },
                  photo(x.title, x),
                  h(
                    'span',
                    { className: 'min-w-0 flex-1' },
                    h('span', { className: 'two font-medium' }, lean(x.title)),
                    h('span', { className: 'grey text-sm' }, gearOf(x.title)),
                  ),
                ),
              ),
            ),
          )
        : h('p', { className: 'grey' }, 'Nothing else fits.'),
    )
  }
  // The same words go to YouTube: inside the app with a login, as a link without one.
  const ask = wish(w.title),
    found = h('div', {}),
    extra = h(
      'a',
      {
        className: 'shot more-tile',
        'aria-label': 'More on YouTube',
        href: `https://www.youtube.com/results?search_query=${encodeURIComponent(ask)}`,
        target: '_blank',
        rel: 'noopener',
      },
      icon('search', 28),
    )
  if (S.user && rows.length)
    api(`/api/search?q=${encodeURIComponent(ask)}`).then(
      d => {
        const hits = d.filter(v => possible(v) && !VIDEOS.some(x => x.video === v.video)).slice(0, 8)
        // An unknown video runs beside the sets of this workout.
        if (hits.length)
          found.append(
            shelf(
              hits.map(v => [
                {
                  ...v,
                  id: v.video,
                  items: [],
                  open: () => start({ ...w, title: v.title, clip: { video: v.video, by: v.by, from: 0, whole: true } }),
                },
                v.by,
              ]),
            ),
          )
      },
      () => {},
    )
  const sets = row => (isLong(row.x) && !row.time ? 1 : row.n)
  // Sets, reps or time, and rest of one exercise.
  function adjust(row) {
    const x = row.x,
      fixed = x.type.includes('duration'),
      box = h('div', { className: 'flex flex-col gap-3 pb-2' })
    const dial = (label, value, down, up, top) =>
      h(
        'div',
        { className: 'dial' },
        top || h('span', { className: 'grey text-[13px]' }, label),
        h(
          'div',
          {},
          tool(
            'minus',
            `Less ${label}`,
            () => {
              down()
              show()
            },
            'side small',
          ),
          h('b', { className: 'big-num num', 'aria-live': 'polite' }, value),
          tool(
            'plus',
            `More ${label}`,
            () => {
              up()
              show()
            },
            'side small',
          ),
        ),
      )
    const jumpBy = (v, d) => d * (v + (d < 0 ? -1 : 0) >= 60 ? 15 : 5)
    function show() {
      const t = tune(row),
        item = toSets([{ ...t, n: 1 }])[0],
        timer = !item.open,
        sec = item.sec / (oneSide(x) ? 2 : 1),
        rest = t.rest ?? pause(x),
        goal = item.want || item.goal
      const word = (text, on, act) => {
        const b = btn(
          text,
          () => {
            act()
            sfx('pick')
            show()
          },
          '',
        )
        return pressed(b, on)
      }
      const kind = fixed
        ? null
        : h(
            'div',
            { className: 'kind', role: 'group', 'aria-label': 'Count reps or time' },
            word('reps', !timer, () => {
              row.time = 0
            }),
            word('time', timer, () => {
              row.time = S.modes[x.title] || 40
            }),
          )
      box.replaceChildren(
        h(
          'div',
          { className: 'flex gap-3' },
          dial(
            'sets',
            sets(row),
            () => {
              row.n = Math.max(1, row.n - 1)
            },
            () => {
              row.n = Math.min(10, row.n + 1)
              if (isLong(x)) row.time ||= sec
            },
          ),
          timer
            ? dial(
                'time',
                mmss(sec),
                () => {
                  row.time = Math.max(5, sec + jumpBy(sec, -1))
                },
                () => {
                  row.time = Math.min(3600, sec + jumpBy(sec, 1))
                },
                kind,
              )
            : dial(
                'reps',
                goal,
                () => {
                  row.reps = Math.max(1, goal - 1)
                },
                () => {
                  row.reps = goal + 1
                },
                kind,
              ),
        ),
        dial(
          'rest',
          mmss(rest),
          () => {
            row.rest = Math.max(0, rest - 15)
          },
          () => {
            row.rest = Math.min(600, rest + 15)
          },
        ),
      )
    }
    show()
    sheet(lean(x.title), box, {
      onclose: () => {
        store('made', made)
        route()
      },
    })
  }
  const saveRoutine = async () => {
    const list = w.items.flatMap((x, i) =>
      x.rest
        ? []
        : [
            {
              ...x,
              done: x.sec,
              reps: x.goal || '',
              kg: progress(inPool(x.name), lastSet(x.name), S.unit === 'lb' ? toKg('5') : 2.5).kg,
              pause: w.items[i + 1]?.sec || 0,
            },
          ],
    )
    const known = list.filter(x => exFor(x.name)),
      rows = payload(known).map((x, i) => ({ ...x, rest: known[i].pause }))
    try {
      await post('/api/routines', { title: w.title, exercises: rows })
      sfx('done')
      toast('Saved to Hevy')
    } catch (e) {
      toast(e.message)
    }
  }
  const more = x => {
    const l = lastSet(x.title),
      n = progress(x, l, S.unit === 'lb' ? toKg('5') : 2.5)
    return n.up ? `, ${shown(n.kg)} ${S.unit}` : l.kg ? `, ${shown(l.kg)} ${S.unit}` : ''
  }
  const mins = h(
    'div',
    { className: 'seg three mx-0! mt-4', role: 'group', 'aria-label': 'Minutes' },
    [15, 30, 45].map(n =>
      pressed(
        btn(
          `${n} min`,
          () => {
            setup.minutes = n
            sfx('pick')
            keepSetup()
            segAtPressed(mins)
            mins.style.setProperty('--i', [15, 30, 45].indexOf(n))
            setTimeout(route, calm.matches ? 0 : 220)
          },
          '',
        ),
        setup.minutes === n,
      ),
    ),
  )
  segAtPressed(mins)
  const shape = row => {
    const x = row.x,
      s = toSets([{ ...tune(row), n: 1 }])[0]
    const each = oneSide(x)
    return (
      (s.open ? s.goal : isLong(x) && s.sec === 480 ? minutes({ items: [s] }) : `${s.sec / (each ? 2 : 1)} s`) +
      (each ? ' each side' : '')
    )
  }
  return [
    h(
      'header',
      { className: 'bar' },
      back('#gear'),
      h('h1', { className: 'one flex-1 text-center text-[17px] font-semibold' }, w.title),
      r
        ? h('span', { className: 'w-11' })
        : tool('shuffle', 'Shuffle', () => {
            setup.seed++
            route()
          }),
      S.user && !r && rows.length
        ? tool('more', 'Options', () => menu('Workout', [['lift', 'Save as Hevy routine', saveRoutine]]))
        : null,
    ),
    h(
      'div',
      { className: 'px-4' },
      rows.length ? null : h('p', { className: 'grey pb-3 text-center' }, 'Nothing fits this equipment.'),
      r ? null : mins,
      h(
        'ul',
        { className: 'plan mt-2' },
        rows.map(row =>
          h(
            'li',
            { className: 'line static' },
            still(row.x),
            h(
              'button',
              {
                type: 'button',
                className: 'min-h-11 min-w-0 flex-1 text-left',
                'aria-label': `Change sets, reps and rest of ${row.x.title}`,
                onclick: () => adjust(row),
              },
              h('span', { className: 'two font-semibold' }, lean(row.x.title)),
              h('span', { className: 'grey one text-[15px]' }, `${sets(row)} × ${shape(row)}${more(row.x)}`),
              row.instead && lean(row.instead) !== lean(row.x.title)
                ? h('span', { className: 'grey one text-[15px]' }, `For ${lean(row.instead)}`)
                : null,
            ),
            tool('swap', `Swap ${row.x.title}`, () => other(row)),
          ),
        ),
      ),
      !r && !holds(setup.on) && setup.groups.some(g => g === 'back' || g === 'biceps')
        ? h('p', { className: 'grey mt-3 text-[15px]' }, 'Rows and curls need a band or a weight.')
        : !r && rows.length && (rows.length < 3 || length(w.items) < setup.minutes * 45)
          ? h('p', { className: 'grey mt-3 text-[15px]' }, 'Add equipment for a longer workout.')
          : null,
      missing.length
        ? h('p', { className: 'grey mt-3 text-[15px]' }, `Left out: ${missing.map(lean).join(', ')}`)
        : null,
    ),
    shelf(vids.slice(0, 10), extra),
    found,
    h(
      'footer',
      { className: 'dock' },
      h(
        'button',
        { type: 'button', className: 'btn full', disabled: !rows.length, onclick: () => start(w) },
        icon('play', 20),
        'Start workout',
      ),
    ),
  ]
}
// Whole workouts for these muscles that need nothing the person lacks. Close in length and with the equipment in use comes first.
const foreign = v => !/^(de|lb)/i.test(navigator.language) && /[äöüß]|zuhause|muskel/i.test(v.title) // German videos go last for people who read English
function matching(groups) {
  const trained = v => work(v.items).map(x => groupOf(exFor(x.name)?.muscle)),
    took = v => (v.guide ? length(v.items) : v.len) / 60
  const part = v => {
    const t = trained(v)
    return t.filter(g => groups.includes(g)).length / (t.length || 1)
  }
  const points = v =>
    part(v) * 3 +
    (groups.filter(g => trained(v).includes(g)).length / groups.length) * 2 +
    (v.needs.some(k => k !== 'mat') ? 1 : 0) -
    (foreign(v) ? 3 : 0) -
    Math.abs(took(v) - setup.minutes) / 30
  return VIDEOS.filter(v => !v.calm && fits(v) && part(v) > 0.5)
    .map(v => [v, points(v)])
    .sort((x, y) => y[1] - x[1])
    .map(([v]) => v)
}
// The search a person would type for this workout.
function wish(title) {
  const on = k => setup.on[k],
    gym = ['cable', 'smith', 'legpress', 'pecdeck', 'legcurl'].some(on),
    own = ['dumbbells', 'barbell', 'kettlebell', 'band', 'trx', 'bar'].filter(
      k => on(k) && useful(setup.groups || []).includes(k),
    )
  const what = setup.groups?.includes('cardio')
    ? ['treadmill', 'bike', 'rower', 'cardio', 'rope']
        .filter(on)
        .slice(0, 1)
        .map(k => GEAR[k])
    : own.slice(0, 2).map(k => GEAR[k])
  return `${title} workout ${gym && !setup.groups?.includes('cardio') ? 'gym' : what.join(' ') || 'no equipment'} ${setup.minutes} min`.toLowerCase()
}
// Words that give away equipment, to leave out videos nobody here could follow.
const WORDS = {
  dumbbells: /dumb ?bell|kurzhantel/,
  kettlebell: /kettlebell/,
  barbell: /barbell|langhantel/,
  band: /\bbands?\b/,
  bench: /\bbench(?! dip)/,
  bar: /pull[- ]?up bar|\bpull[- ]?ups?\b/,
  trx: /\btrx|suspension/,
  box: /plyo|\bbox jump/,
  wheel: /ab wheel|ab roller/,
  rope: /jump rope|skipping/,
  cable: /\bcables?\b/,
  smith: /smith/,
  pecdeck: /pec deck/,
  legpress: /leg press/,
  treadmill: /treadmill/,
  bike: /\bbike|cycling|spin/,
  rower: /rower|rowing machine/,
  cardio: /elliptical|cross ?trainer/,
}
const possible = v => {
  const t = `${v.title} ${v.text || ''}`.toLowerCase()
  return Object.entries(WORDS).every(([k, re]) => setup.on[k] || !re.test(t)) && v.len > 240 && v.len < 4200
}
// The exercise itself as a picture, where a video of it is known.
const photo = (title, e) => {
  const d = inPool(title)?.demo
  return d
    ? h(
        'span',
        { className: 'still' },
        h('img', {
          src: `https://i.ytimg.com/vi/${d.video}/mqdefault.jpg`,
          alt: '',
          loading: 'lazy',
          onerror(ev) {
            ev.target.replaceWith(crop(e?.muscle))
          },
        }),
      )
    : h('span', { className: 'still' }, crop(e?.muscle))
}
// A picture of the exercise's own video. A tap plays it.
function still(x) {
  const d = x.demo || inPool(x.title)?.demo
  if (!d) return thumb(exFor(x.title), 'big')
  const look = () => {
    const box = h('div', { className: 'video m-0!' })
    if (DEMO)
      box.append(
        h(
          'a',
          {
            className: 'away',
            style: `--still:url(https://i.ytimg.com/vi/${d.video}/hqdefault.jpg)`,
            href: `https://www.youtube.com/watch?v=${d.video}&t=${d.from || 0}s`,
            target: '_blank',
            rel: 'noopener',
            'aria-label': 'Watch the exercise on YouTube',
          },
          h('span', { className: 'round' }, icon('play')),
        ),
      )
    let reel = null,
      shut = false
    sheet(x.title, box, {
      onclose() {
        shut = true
        reel?.close()
      },
    })
    if (!DEMO) {
      const slot = h('div')
      box.append(slot)
      clips(slot).then(
        c => {
          if (shut) c.close()
          else {
            reel = c
            c.show(d)
          }
        },
        () => {
          box.replaceChildren(h('p', { className: 'grey p-6 text-center' }, 'This clip cannot be played here.'))
        },
      )
    }
  }
  return h(
    'button',
    { type: 'button', className: 'still', 'aria-label': `Watch ${x.title}`, onclick: look },
    h('img', {
      src: `https://i.ytimg.com/vi/${d.video}/mqdefault.jpg`,
      alt: '',
      loading: 'lazy',
      onerror(e) {
        e.target.replaceWith(crop(x.muscle))
      },
    }),
    icon('play', 16),
  )
}
const disc = w =>
  h(
    'span',
    { className: 'shot' },
    cover(w),
    h('span', { className: 'badge num' }, w.guide ? minutes(w) : mmss(w.len || length(w.items))),
    h('span', { className: 'round' }, icon('play')),
  )
// The pictures of the videos already carry their titles.
const shelf = (rows, extra) =>
  rows.length || extra
    ? h(
        'ul',
        { className: 'shelf', 'aria-label': 'Videos' },
        rows.map(([w]) =>
          h(
            'li',
            {},
            h(
              w.open ? 'button' : 'a',
              {
                'aria-label': clean(w.title),
                ...(w.open
                  ? { type: 'button', className: 'block w-full', onclick: w.open }
                  : { href: `#open-${w.id}` }),
              },
              disc(w),
            ),
          ),
        ),
        extra ? h('li', {}, extra) : null,
      )
    : null

// Library videos first, by how much of the workout goes to this muscle. Then own workouts and timers.
const share = (w, m) => {
  const s = muscles(w.items),
    all = Object.values(s).reduce((a, b) => a + b, 0) || 1
  return (s[m] || 0) >= 1 ? s[m] / all : 0
}
const ranked = m =>
  [...VIDEOS.filter(v => !v.calm), ...S.lib.filter(w => work(w.items).length), ...BUILTIN]
    .filter(w => share(w, m) > 0.15)
    .sort((a, b) => fits(b) - fits(a) || !!b.video - !!a.video || share(b, m) - share(a, m))

const LENGTHS = { Any: [0, 1e9], '< 10': [0, 600], '10 to 20': [600, 1200], '20+ min': [1200, 1e9] }
let size = 'Any'
function find(q = '') {
  const muscle = NAMES[q] ? q : null,
    ask = muscle ? `${NAMES[muscle]} workout` : q
  const input = h('input', {
    type: 'search',
    value: ask,
    enterKeyHint: 'search',
    placeholder: 'Search or paste a YouTube link',
    'aria-label': 'Search workouts or paste a YouTube link',
  })
  const send = () => {
    const v = input.value.trim(),
      video = videoId(v)
    if (video) {
      const w = S.lib.find(x => x.video === video) || add({ video, title: 'YouTube workout' })
      go(work(w.items).length ? `#open-${w.id}` : `#edit-${w.id}`)
    } else go(v ? `#find-${encodeURIComponent(v)}` : '#find')
  }
  input.addEventListener('paste', () => setTimeout(() => videoId(input.value) && send()))
  const head = h(
    'header',
    { className: 'big-bar stick' },
    h(
      'form',
      {
        role: 'search',
        className: 'search',
        onsubmit(e) {
          e.preventDefault()
          input.blur()
          send()
        },
      },
      icon('search', 20),
      input,
    ),
  )
  if (!q)
    return [
      head,
      h(
        'ul',
        { className: 'grid-m' },
        [
          'chest',
          'upper_back',
          'lats',
          'shoulders',
          'biceps',
          'triceps',
          'abdominals',
          'glutes',
          'quadriceps',
          'hamstrings',
          'calves',
          'lower_back',
        ].map(m => h('li', {}, h('a', { href: `#find-${m}`, 'aria-label': NAMES[m] }, crop(m)))),
      ),
    ]

  const out = h('ul', { className: 'results', 'aria-live': 'polite' }),
    note = h('p', { className: 'grey px-4 py-2', role: 'status' })
  const keys = ask
      .toLowerCase()
      .split(/\s+/)
      .filter(k => k.length > 2),
    points = w => {
      const t = `${w.title} ${w.by || ''} ${names(w)} ${NAMES[main(w)] || ''}`.toLowerCase()
      return keys.filter(k => t.includes(k)).length
    }
  const mine = muscle
    ? ranked(muscle)
    : [...VIDEOS, ...S.lib.filter(w => work(w.items).length), ...BUILTIN]
        .filter(w => points(w) >= Math.ceil(keys.length / 2) && points(w))
        .sort((a, b) => points(b) - points(a))
  let hits = mine,
    busy = !!S.user
  const chips = h('div', { className: 'chips' })
  function draw() {
    chips.replaceChildren(
      ...Object.keys(LENGTHS).map(k => {
        const b = btn(
          k,
          () => {
            size = k
            draw()
          },
          'chip',
        )
        b.setAttribute('aria-pressed', k === size)
        return b
      }),
    )
    const [lo, hi] = LENGTHS[size],
      rows = hits.filter(w => {
        const s = (!w.guide && w.len) || length(w.items)
        return s >= lo && s < hi
      })
    out.replaceChildren(
      ...rows.map(w =>
        h(
          'li',
          {},
          h(
            'button',
            {
              type: 'button',
              className: 'block w-full',
              'aria-label': `${clean(w.title)}, ${minutes(w)}`,
              onclick() {
                const x =
                  getWork(w.id) ||
                  S.lib.find(l => l.video === w.video) ||
                  add({
                    video: w.video,
                    title: w.title,
                    len: w.len,
                    start: w.start,
                    items: w.items,
                    sure: w.items.length > 0,
                  })
                go(work(x.items).length ? `#open-${x.id}` : `#edit-${x.id}`)
              },
            },
            disc(w),
          ),
        ),
      ),
      ...(busy ? Array.from({ length: 5 }, () => h('li', { className: 'ghost' }, h('i', {}), h('i', {}))) : []),
    )
    note.textContent = busy || rows.length ? '' : hits.length ? 'Nothing in this length' : 'Nothing found'
  }
  if (S.user)
    api(`/api/search?q=${encodeURIComponent(muscle ? `${ask} at home follow along` : ask)}`)
      .then(
        d => {
          const vids = d.map(v => {
            const p = plan(v.text, v.len),
              n = work(p.items).filter(x => exFor(x.name)).length
            return { ...v, ...(n > 1 ? p : { items: [], start: 0 }), id: null, ready: n > 1 }
          })
          // Checked videos first, then the rest of YouTube.
          hits = [...mine, ...vids.filter(v => !mine.some(m => m.video === v.video)).sort((a, b) => b.ready - a.ready)]
        },
        () => {},
      )
      .then(() => {
        busy = false
        draw()
      })
  draw()
  return [head, chips, note, out]
}

function workouts() {
  const paste = () => {
    const text = h('textarea', {
      className: 'field min-h-52',
      placeholder: 'Crunch 30\nRest 10\nPlank 45',
      'aria-label': 'Exercises and seconds, one per line',
    })
    const s = sheet(
      'Paste a list',
      [
        text,
        btn(
          'Create workout',
          () => {
            const p = plan(text.value)
            if (work(p.items).length) {
              s.close()
              go(`#edit-${add({ title: 'My workout', ...p, start: 0 }).id}`)
            }
          },
          'btn full mt-3',
        ),
      ],
      { tall: true },
    )
  }
  const tile = (w, name, open, play) =>
    h(
      'li',
      { className: 'own' },
      h(
        'a',
        { href: open, className: 'flex min-w-0 flex-1 items-center gap-3' },
        h('span', { className: 'mini' }, crop(main(w))),
        h('b', { className: 'one font-semibold' }, name),
      ),
      play,
    )
  const go1 = (label, act) => tool('play', `Start ${label}`, act, 'round')
  return [
    h(
      'header',
      { className: 'big-bar gap-3' },
      h('h1', { className: 'h1 flex-1' }, 'Mine'),
      tool('list', 'Paste a list', paste),
      tool('plus', 'New workout', () => go(`#edit-${add({ title: 'My workout' }).id}`)),
    ),
    h(
      'ul',
      { className: 'px-4' },
      S.lib
        .filter(w => !w.routine)
        .map(w =>
          tile(
            w,
            clean(w.title || 'Untitled workout'),
            `#${work(w.items).length ? 'open' : 'edit'}-${w.id}`,
            tool('more', `Options for ${w.title}`, () => options(w)),
          ),
        ),
      S.routines
        .map(r => {
          const w = { items: r.exercises.map(e => ({ name: e.title, sec: 40 })) }
          return tile(
            w,
            r.title,
            '#gear',
            go1(r.title, () => {
              setup.routine = r.id
              go('#gear')
            }),
          )
        })
        .map((el, i) => {
          el.firstChild.addEventListener('click', () => {
            setup.routine = S.routines[i].id
          })
          return el
        }),
      BUILTIN.map(w =>
        tile(
          w,
          w.title,
          `#open-${w.id}`,
          go1(w.title, () => start(w)),
        ),
      ),
    ),
  ]
}

function detail(w) {
  const sum = muscles(w.items)
  return [
    h(
      'header',
      { className: 'bar' },
      back('#home'),
      h('span', { className: 'flex-1' }),
      tool('more', 'Options', () => options(w)),
    ),
    h(
      'div',
      { className: 'px-4' },
      w.video ? h('div', { className: 'hero' }, disc(w)) : h('div', { className: 'figure' }, body(relative(sum))),
      h('h1', { className: 'mt-4 text-[20px] leading-6 font-bold' }, clean(w.title || 'Untitled workout')),
      w.by ? h('p', { className: 'grey mt-1' }, w.by) : null,
      h(
        'ul',
        { className: 'plan mt-4' },
        [...grouped(w.items)].map(([title, xs]) => {
          const x = xs[0],
            e = exFor(x.name)
          return h(
            'li',
            { className: 'line static' },
            photo(title, e),
            h('span', { className: 'two min-w-0 flex-1 font-medium' }, lean(title)),
            e
              ? h('span', { className: 'grey num text-[15px]' }, `${xs.length} ×`)
              : btn(
                  'Choose',
                  () =>
                    pick(x.name, c => {
                      setPick(x.name, c)
                      route()
                    }),
                  'blue text-sm',
                ),
          )
        }),
      ),
    ),
    h(
      'footer',
      { className: 'dock' },
      h(
        'div',
        { className: 'flex gap-3' },
        btn('Start workout', () => start(w), 'btn flex-1'),
        work(w.items).length > 3 ? btn('2 sets', () => start(w, 2), 'btn soft') : null,
      ),
    ),
  ]
}

function edit(w) {
  const list = h('ul', { className: 'edit' }),
    sum = h('p', { className: 'grey' })
  const title = h('input', {
    className: 'title-field',
    value: w.title,
    placeholder: 'Workout name',
    'aria-label': 'Workout name',
    oninput() {
      w.title = title.value
      saveLib()
    },
  })
  const save = () => {
    saveLib()
    sum.textContent = work(w.items).length ? `${count(work(w.items).length, 'set')}, ${mmss(length(w.items))}` : ''
  }
  const line = (x, i) => {
    const e = x.rest ? null : exFor(x.name),
      sec = h('span', { className: 'num w-11 text-center' }, mmss(x.sec))
    const step = d => {
      x.sec = Math.max(5, x.sec + d)
      sec.textContent = mmss(x.sec)
      save()
    }
    return h(
      'li',
      { 'data-i': i, className: x.rest ? 'is-rest' : '' },
      tool('grip', `Move ${x.name}`, () => {}, 'handle'),
      x.rest ? null : thumb(e),
      x.rest
        ? h('span', { className: 'grey flex-1' }, 'Rest')
        : h(
            'button',
            {
              type: 'button',
              className: 'min-w-0 flex-1 text-left',
              onclick: () =>
                pick(
                  x.name,
                  c => {
                    x.name = c.title
                    setPick(c.title, c)
                    draw()
                  },
                  { muscle: e?.muscle },
                ),
            },
            h('span', { className: `two ${e ? '' : 'red'}` }, e?.title || `${x.name}: choose`),
          ),
      h(
        'span',
        { className: 'stepper' },
        tool('minus', 'Shorter', () => step(-5)),
        sec,
        tool('plus', 'Longer', () => step(5)),
      ),
      tool('x', `Remove ${x.name}`, () => {
        w.items.splice(w.items.indexOf(x), 1)
        draw()
      }),
    )
  }
  function draw() {
    list.replaceChildren(...w.items.map(line))
    save()
  }
  sortable(list, order => {
    w.items = order.map(i => w.items[i])
    draw()
  })
  draw()
  return [
    h(
      'header',
      { className: 'bar' },
      back('#workouts'),
      h('span', { className: 'flex-1 text-center font-semibold' }, 'Edit workout'),
      btn(
        'Done',
        () => {
          if (w.items.length) location.replace(`#open-${w.id}`)
          else go('#workouts')
        },
        'btn small',
      ),
    ),
    h(
      'div',
      { className: 'px-4' },
      w.video ? h('div', { className: 'hero' }, cover(w)) : null,
      title,
      sum,
      list,
      h(
        'div',
        { className: 'mt-4 flex gap-3' },
        h(
          'button',
          {
            type: 'button',
            className: 'btn soft flex-1',
            onclick: () =>
              pick('', c => {
                setPick(c.title, c)
                w.items.push({ name: c.title, sec: 30, rest: false })
                draw()
              }),
          },
          icon('plus', 20),
          'Exercise',
        ),
        h(
          'button',
          {
            type: 'button',
            className: 'btn soft flex-1',
            onclick: () => {
              w.items.push({ name: 'Rest', sec: 15, rest: true })
              draw()
            },
          },
          icon('plus', 20),
          'Rest',
        ),
      ),
      w.video
        ? h(
            'button',
            {
              type: 'button',
              className: 'btn soft full mt-3',
              onclick() {
                const text = h('textarea', {
                  className: 'field min-h-44',
                  placeholder: '0:00 Intro\n0:30 Plank\n1:00 Crunches',
                  'aria-label': 'Chapters',
                })
                const s = sheet(
                  'Paste chapters',
                  [
                    text,
                    btn(
                      'Use this list',
                      () => {
                        const p = plan(text.value, w.len)
                        if (p.items.length) {
                          Object.assign(w, p, { sure: /\d:\d\d/.test(text.value) })
                          s.close()
                          draw()
                        }
                      },
                      'btn full mt-3',
                    ),
                  ],
                  { tall: true },
                )
              },
            },
            icon('list', 20),
            'Paste chapters from the video',
          )
        : null,
    ),
  ]
}

let saving = false
let cheered = null
function finish() {
  if (!run) {
    location.replace('#home')
    return []
  }
  if (cheered !== run.begun) {
    cheered = run.begun
    sfx('finish')
  }
  const sets = work(run.items),
    groups = grouped(run.items)
  const err = h('p', { className: 'red mb-3', role: 'alert' })
  const keep = () => {
    store('run', run)
    if (send && !DEMO) send.disabled = saving || !sets.some(isOn)
  }
  const send = S.user
    ? btn('Save to Hevy', () => save(), 'btn full')
    : DEMO
      ? btn('Done', () => done(false), 'btn full')
      : btn(
          'Connect Hevy to save',
          () => {
            location.href = '/login'
          },
          'btn full',
        )
  async function save(sure) {
    const rows = sets.filter(isOn),
      blank = rows.filter(x => x.open && !+x.reps && !exFor(x.name)?.type.includes('duration')).length
    if (blank && sure !== true)
      return menu(`${count(blank, 'set')} without reps`, [
        ['left', 'Add reps', () => edit()],
        ['check', 'Save without them', () => save(true)],
      ])
    if (rows.some(x => !exFor(x.name)))
      return (err.textContent = 'Choose a Hevy exercise for every ticked set, or untick it.')
    if (saving) return
    const mine = run
    saving = true
    err.textContent = ''
    send.disabled = true
    send.classList.add('busy')
    try {
      // After a broken save nobody knows whether it arrived, so Hevy is asked first.
      const there =
        run.tried && (await api('/api/history')).some(w => Math.abs(new Date(w.start) - new Date(run.begun)) < 2000)
      run.tried = true
      store('run', run)
      if (!there)
        await post('/api/workouts', {
          title: run.title.trim() || 'Workout',
          video: run.video || run.clip?.video,
          start: run.begun,
          end: run.last,
          private: run.private,
          exercises: payload(rows),
        })
      rows.forEach(x => {
        const k = x.name.toLowerCase()
        if (x.reps) S.reps[k] = x.reps
        if (x.kg !== '' && x.kg != null) S.kg[k] = x.kg
      })
      store('reps', S.reps)
      store('kg', S.kg)
      saving = false
      if (run !== mine) return toast('Already saved to Hevy')
      done(true)
    } catch (e) {
      saving = false
      toast(e.message)
      if (location.hash === '#finish') route()
    }
  }
  function done(saved) {
    const rows = sets.filter(isOn),
      known = byId()
    last = { ...facts(rows), saved, sum: muscles(rows) }
    rows.forEach(x => {
      const e = exFor(x.name)
      if (e && !known.has(e.id)) S.list.push(e)
    })
    S.past = [
      {
        start: run.begun,
        video: run.video || run.clip?.video,
        reps: rows.reduce((a, x) => a + (+x.reps || 0), 0),
        sets: rows.map(x => [exFor(x.name)?.id, 1, x.kg === '' ? null : x.kg, +x.reps || null]),
      },
      ...S.past,
    ]
    chosen = false // the next suggestion looks at what was just trained
    drop()
    location.replace(saved ? '#done' : '#home')
    if (saved) sfx('done')
  }
  const fills = []
  const set = (x, i, timed, loaded) => {
    const mark = tool(
      'check',
      `Set ${i + 1} done`,
      () => {
        x.on = !isOn(x)
        mark.setAttribute('aria-pressed', x.on)
        el.classList.toggle('done', x.on)
        keep()
      },
      'mark',
    )
    mark.setAttribute('aria-pressed', isOn(x))
    const el = h(
      'li',
      { className: `tr ${isOn(x) ? 'done' : ''}` },
      h('b', { className: 'num' }, i + 1),
      h('span', { className: 'num' }, isOn(x) || real(x) >= 1 ? mmss(Math.round(real(x)) || x.sec) : ''),
      loaded
        ? h('input', {
            className: 'cell',
            type: 'number',
            inputMode: 'decimal',
            min: 0,
            step: 'any',
            placeholder: S.unit,
            value: shown(x.kg),
            'aria-label': `Weight in ${S.unit} for set ${i + 1}`,
            oninput(e) {
              x.kg = toKg(e.target.value)
              store('run', run)
            },
            onchange() {
              copyDown(run.items, x, 'kg')
              store('run', run)
              fills.forEach(f => f())
            },
          })
        : h('span', {}),
      timed || (run.sets && !x.open)
        ? h('span', {})
        : h('input', {
            className: 'cell',
            type: 'number',
            inputMode: 'numeric',
            min: 1,
            max: 999,
            placeholder: 'reps',
            value: x.reps,
            'aria-label': `Reps for set ${i + 1}`,
            oninput(e) {
              x.reps = e.target.value
              store('run', run)
            },
            onchange() {
              copyDown(run.items, x, 'reps')
              store('run', run)
              fills.forEach(f => f())
            },
          }),
      mark,
    )
    fills.push(() =>
      el.querySelectorAll('input').forEach(n => {
        n.value = n.placeholder === 'reps' ? x.reps : shown(x.kg)
      }),
    )
    return el
  }
  keep()
  // Exercises without a finished set wait behind one button.
  const sorted = [...groups],
    idle = sorted.filter(([, xs]) => !xs.some(isOn)).length,
    all = idle === sorted.length
  // The numbers can be corrected in a sheet. The page itself only shows what was done.
  const edit = () =>
    sheet(
      'Edit',
      [
        h('textarea', {
          className: 'title-field mt-0!',
          rows: 1,
          value: run.title,
          'aria-label': 'Workout name',
          oninput(e) {
            run.title = e.target.value.replace(/\n/g, ' ')
            store('run', run)
          },
        }),
        ...sorted.map(([k, xs]) => {
          const e = exFor(xs[0].name),
            timed = !!e?.type.includes('duration') || (!!run.sets && !xs.some(x => x.open)),
            loaded = /weight/.test(e?.type || '')
          return h(
            'section',
            { className: 'group', hidden: !all && !xs.some(isOn) },
            h(
              'div',
              { className: 'flex items-center gap-3 px-4 py-2' },
              thumb(e),
              e
                ? h('h2', { className: 'blue one font-semibold' }, k)
                : btn(
                    `${k}: choose exercise`,
                    () =>
                      pick(k, c => {
                        setPick(xs[0].name, c)
                        route()
                      }),
                    'red font-semibold',
                  ),
            ),
            h(
              'div',
              { className: 'tr th' },
              h('span', {}, 'Set'),
              h('span', {}, 'Time'),
              h('span', { className: 'text-center' }, loaded ? S.unit : ''),
              h('span', { className: 'text-center' }, timed ? '' : 'Reps'),
              h('span', { className: 'flex justify-center' }, icon('check', 16)),
            ),
            h(
              'ul',
              {},
              xs.map((x, i) => set(x, i, timed, loaded)),
            ),
          )
        }),
        idle && !all
          ? h(
              'button',
              {
                type: 'button',
                className: 'quiet mx-auto mt-2 flex!',
                onclick(e) {
                  e.currentTarget.parentNode.querySelectorAll('.group').forEach(x => {
                    x.hidden = false
                  })
                  e.currentTarget.remove()
                },
              },
              icon('down', 18),
              `${idle} not done`,
            )
          : null,
        h(
          'button',
          {
            type: 'button',
            className: 'line red mt-2',
            onclick() {
              drop()
              go('#home')
              toast('Workout discarded')
            },
          },
          icon('x'),
          'Discard workout',
        ),
      ],
      { tall: true, onclose: () => route() },
    )
  const rows = sets.filter(isOn),
    lock = pressed(
      h('button', {
        type: 'button',
        className: 'quiet',
        onclick() {
          run.private = !run.private
          store('run', run)
          lock.replaceChildren(...label())
          pressed(lock, run.private)
          sfx('pick')
        },
      }),
      run.private,
    )
  const label = () => [icon(run.private ? 'lock' : 'globe', 18), run.private ? 'Private' : 'Public']
  lock.append(...label())
  return result({
    title: 'Workout done',
    back: true,
    sum: muscles(rows),
    ...facts(rows),
    foot: [
      h(
        'div',
        { className: 'flex justify-center gap-2 pb-1' },
        h('button', { type: 'button', className: 'quiet', onclick: edit }, icon('list', 18), 'Edit'),
        S.user ? lock : null,
      ),
      err,
      send,
    ],
  })
}
const facts = rows => ({
  sec: played(),
  sets: rows.length,
  moves: new Set(rows.map(x => x.name)).size,
  kg: rows.reduce((a, x) => a + (+x.kg || 0) * (+x.reps || 0), 0),
})
// The last page: today's muscles on the body, three numbers, one button. Before and after saving it looks the same.
function result({ title, back: way, sum, sec, sets, kg, moves, foot }) {
  const who = h('div', { className: 'who proud' }),
    stat = (name, v) => h('div', {}, h('span', {}, name), h('b', { className: 'num' }, v))
  import('./figure.js')
    .then(m => m.createFigure(who))
    .then(x => {
      if (!who.isConnected || figure) return x.destroy()
      figure = x
      who.classList.add('there')
      x.set(relative(sum))
      x.spin()
    })
    .catch(e => {
      console.warn(e)
      const flat = body(relative(sum))
      who.replaceChildren(flat)
      who.classList.add('there')
    })
  return [
    h(
      'div',
      { className: 'end' },
      h(
        'header',
        { className: 'bar' },
        way ? tool('left', 'Back to the workout', () => go('#live')) : h('span', { className: 'w-11' }),
        h(
          'h1',
          { className: 'flex flex-1 items-center justify-center gap-2 text-[20px] font-bold' },
          h('span', { className: 'seal' }, icon('check', 18)),
          title,
        ),
        h('span', { className: 'w-11' }),
      ),
      who,
      h(
        'div',
        { className: 'stats flat even' },
        stat('Duration', mmss(sec)),
        stat('Sets', sets),
        kg ? stat('Volume', `${Math.round(shown(kg)).toLocaleString('en')} ${S.unit}`) : stat('Exercises', moves),
      ),
      h('div', { className: 'px-4 pt-3 pb-4' }, foot),
    ),
  ]
}

let last = null
function summary() {
  if (!last) {
    go('#home')
    return []
  }
  return result({
    ...last,
    title: last.saved ? 'Saved to Hevy' : 'Workout done',
    foot: btn('Done', () => go('#home'), 'btn full'),
  })
}

const TABS = [
  ['home', 'lift', 'Train'],
  ['find', 'search', 'Find'],
  ['workouts', 'list', 'Mine'],
]
// The second tap of a double tap must not press something on the next page.
let depth = -1,
  was = '',
  moved = 0
page.addEventListener(
  'click',
  e => {
    if (e.isTrusted && performance.now() - moved < 350) {
      e.stopPropagation()
      e.preventDefault()
    }
  },
  true,
)
async function route() {
  document.querySelectorAll('dialog').forEach(d => d.remove())
  const [, view = 'home', id = ''] = location.hash.match(/^#(\w+)-?(.*)/) || []
  if (view === 'live') {
    openLive()
    return
  }
  hideLive(view)
  const w = getWork(id),
    key = location.hash,
    was0 = was
  const draw = () => {
    if (room && view !== 'gear') {
      room.destroy()
      room = null
    }
    figure?.destroy()
    figure = null
    const kids =
      view === 'find'
        ? find(decodeURIComponent(id))
        : view === 'workouts'
          ? workouts()
          : view === 'open' && w
            ? detail(w)
            : view === 'edit' && w && S.lib.includes(w)
              ? edit(w)
              : view === 'finish'
                ? finish()
                : view === 'done'
                  ? summary()
                  : view === 'gear'
                    ? gear()
                    : view === 'plan'
                      ? ready()
                      : home()
    page.replaceChildren(...kids.filter(Boolean))
    if (key !== was0) {
      scrollTo(0, 0)
      page.scrollTop = 0
    }
    page.querySelectorAll('.chips').forEach(c => {
      const on = c.querySelector('[aria-pressed=true]')
      if (on) c.scrollLeft = on.offsetLeft - c.offsetLeft - (c.clientWidth - on.offsetWidth) / 2
    })
    const tab = TABS.some(t => t[0] === view) || !location.hash
    tabs.hidden = !tab
    tabs.querySelectorAll('a').forEach(a => a.toggleAttribute('aria-current', a.hash === `#${view}`))
  }
  if (key !== was) moved = performance.now()
  const root = k => /^#?(home|find|workouts)?$/.test(k)
  const deep = history.state?.d ?? depth + 1
  document.documentElement.dataset.nav =
    key === was ? 'none' : root(key) && root(was) ? 'tab' : deep < depth ? 'pop' : 'push'
  if (!history.state) history.replaceState({ d: deep }, '')
  depth = deep
  was = key
  if (document.startViewTransition && !calm.matches && document.documentElement.dataset.nav.startsWith('p'))
    document.startViewTransition(draw)
  else draw()
}

tabs.append(
  ...TABS.map(([to, ic, label]) => h('a', { href: `#${to}` }, icon(ic), h('span', { className: 'sr-only' }, label))),
)
const q = new URLSearchParams(location.search)
const NOTE = { login: 'Hevy was not connected. Try again.', setup: 'The Hevy login is not set up yet.' }
page.replaceChildren(h('div', { className: 'boot' }, icon('lift', 40)))
await connect().catch(e => toast(e.message))
const shared = videoId(['url', 'text', 'title'].map(k => q.get(k) || '').join(' '))
if (location.search && !DEMO)
  history.replaceState(
    null,
    '',
    '/' +
      (shared
        ? `#edit-${(S.lib.find(x => x.video === shared) || add({ video: shared, title: q.get('title') || 'YouTube workout' })).id}`
        : run?.begun && q.get('connected')
          ? '#finish'
          : ''),
  )
addEventListener('hashchange', route)
if (location.hash === '#live' && !run) history.replaceState(null, '', '#home')
if (location.hash === '#live') {
  history.replaceState(null, '', '#home')
  await route()
  go('#live')
} else route()
loadPast()
  .then(() => {
    if (S.user && /^#?(home)?$/.test(location.hash)) route()
  })
  .catch(e => toast(e.message))
if (NOTE[q.get('error')]) toast(NOTE[q.get('error')])
// Safari shows the keyboard frame when a sheet hands the focus back after a tap. Only keyboards need it.
addEventListener(
  'pointerdown',
  () => {
    document.documentElement.dataset.by = 'touch'
  },
  true,
)
addEventListener(
  'keydown',
  () => {
    delete document.documentElement.dataset.by
  },
  true,
)
// The app opens without a connection too.
if (!DEMO && navigator.serviceWorker) navigator.serviceWorker.register('/sw.js').catch(() => {})
