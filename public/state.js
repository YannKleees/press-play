import { toSets } from './make.js'
import { parse, match, toPlan } from './lib.js'
import { EXERCISES, TIMERS, HISTORY, ROUTINES } from './sample.js'
import { VIDEOS } from './videos.js'
import { addSets, week, compare } from './plan.js'

export const DEMO = document.documentElement.dataset.demo
// Storage can be blocked by the browser, and the app must still work then.
export const load = (k, d) => {
  try {
    return JSON.parse(localStorage.getItem(k)) ?? d
  } catch {
    return d
  }
}
export const store = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v))
  } catch {}
}

export const S = {
  user: null,
  list: EXERCISES,
  past: HISTORY(),
  routines: ROUTINES,
  lib: [],
  picks: load('picks', {}),
  reps: load('reps', {}),
  kg: load('kg', {}),
  unit: load('unit', 'kg'),
  sound: load('sound', true),
  loud: load('loud', false),
  film: load('film', true),
  modes: load('modes', {}),
  rests: load('rests', {}),
  gear: load('gear', false),
}
export { VIDEOS }
export const plan = (text, len) => toPlan(parse(text, len))
export const saveLib = () => store('library', S.lib)
// Older versions stored workouts as text.
S.lib = load('library', []).map(w => (w.items ? w : { ...w, ...plan(w.text || '', w.len) }))
export const BUILTIN = TIMERS.map((t, i) => ({ id: `t${i}`, title: t.title, ...plan(t.text) }))

const exact = (list, name) => list.find(e => e.title === name)
export const exFor = name =>
  S.picks[name.toLowerCase()] || exact(S.list, name) || exact(EXERCISES, name) || match(name, S.list)
export const setPick = (name, e) => {
  S.picks[name.toLowerCase()] = { id: e.id, title: e.title, type: e.type, muscle: e.muscle, other: e.other, img: e.img }
  store('picks', S.picks)
}
export const byId = () => new Map(S.list.map(e => [e.id, e]))
export const now7 = () => week(S.past, byId())
export const muscles = (items, share = () => 1) =>
  items.reduce((sum, x) => {
    const e = !x.rest && exFor(x.name)
    return e ? addSets(sum, e, share(x)) : sum
  }, {})
export const work = items => items.filter(x => !x.rest)
export const length = items => items.reduce((s, x) => s + x.sec, 0)
export const getWork = id =>
  S.lib.find(w => w.id === id) || VIDEOS.find(w => w.id === id) || BUILTIN.find(w => w.id === id)
export function add(w) {
  const x = { title: '', start: 0, items: [], ...w }
  x.id = 'm' + Math.random().toString(36).slice(2, 10)
  S.lib.unshift(x)
  saveLib()
  return x
}
// Built-in workouts stay as they are. Changing one makes a copy.
export const own = w => (S.lib.includes(w) ? w : add({ ...w, id: undefined, items: w.items.map(x => ({ ...x })) }))

export async function api(path, opts) {
  const r = await fetch(path, opts).catch(() => {
    throw Object.assign(new Error('No connection. Your workout stays here.'), { offline: true })
  })
  const d = await r.json().catch(() => ({}))
  if (r.status === 401) forget(true)
  if (!r.ok) throw new Error(d.detail || 'Something went wrong. Try again.')
  return d
}
export const post = (path, d) =>
  api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) })

// Hevy data must not outlive the connection. An expired login keeps the matches for the next one.
export function forget(keep) {
  Object.assign(S, {
    user: null,
    old: {},
    list: EXERCISES,
    past: HISTORY(),
    routines: ROUTINES,
    picks: keep ? S.picks : {},
    lib: S.lib.filter(w => !w.routine),
  })
  store('picks', S.picks)
  store('me', null)
  saveLib()
}
// The exercise list rarely changes and is long. The last one opens the app at once, also without a connection.
export async function connect() {
  const me = load('me', null)
  S.user = await api('/api/me').then(
    d => d.name || null,
    e => (e.offline ? me?.name || null : null),
  )
  if (!S.user) return
  S.routines = []
  S.past = []
  const list = api('/api/exercises').then(d => {
    S.list = d
    store('me', { name: S.user, list: d })
  })
  if (me?.name === S.user && me.list?.length) {
    S.list = me.list
    list.catch(() => {})
  } else await list
  S.routines = await api('/api/routines')
}
// Exercises that were not trained for a while are looked up one by one, once.
export async function loadOld(ids) {
  S.old ??= {}
  const ask = [...new Set(ids)].filter(i => !(i in S.old) && !S.past.some(w => w.sets.some(s => s[0] === i && s[3])))
  if (!S.user || !ask.length) return false
  ask.forEach(i => {
    S.old[i] = null
  })
  const d = await api(`/api/last?ids=${ask.slice(0, 10)}`)
  Object.assign(S.old, d)
  return Object.keys(d).length > 0
}
export const loadPast = async () => {
  if (S.user) S.past = await api('/api/history')
}

// The weight and reps of the last time, from Hevy or from this app.
export function lastSet(name) {
  const e = exFor(name),
    key = name.toLowerCase()
  // The log comes first: it also knows what was trained in Hevy itself.
  if (e)
    for (const w of S.past) {
      const s = w.sets.findLast(x => x[0] === e.id && x[3])
      if (s) return { kg: s[2] ?? '', reps: s[3] }
    }
  const old = e && S.old?.[e.id]
  return old ? { kg: old[0] ?? '', reps: old[1] } : { kg: S.kg[key] ?? '', reps: S.reps[key] ?? '' }
}
const LB = 0.45359237
export const shown = kg => (kg === '' || kg == null ? '' : +(S.unit === 'lb' ? kg / LB : kg).toFixed(2))
export const toKg = v => (v === '' ? '' : +(S.unit === 'lb' ? v * LB : +v).toFixed(4))

// Guides hold parts of a gym video. Each part becomes sets that wait for a tap.
for (const v of VIDEOS)
  if (v.guide)
    v.items = v.guide
      .flatMap(([title, n, goal, from, to]) =>
        toSets([{ x: { ...exFor(title), title, rank: 2, pattern: '' }, n }])
          .concat({ name: 'Rest', sec: 60, rest: true })
          .map(x => (x.rest ? x : { ...x, ...(x.open ? { goal } : {}), clip: { from, to } })),
      )
      .slice(0, -1)
// A video fits when nothing it needs is missing. Floor work is possible without a mat too.
export const fits = v => (v.needs || []).every(k => k === 'mat' || S.on?.[k])
const pool = () => VIDEOS.filter(v => !v.calm && fits(v))
const items = r => r.exercises.map(e => ({ name: e.title }))
const lookup = r => {
  const known = byId()
  return n => {
    const e = r.exercises.find(x => x.title === n)
    return (e && known.get(e.id)) || exFor(n)
  }
}
// Videos for a Hevy routine, best stand-in first.
export const forRoutine = r =>
  pool()
    .map(w => ({ w, c: compare(items(r), w.items, lookup(r), exFor) }))
    .sort((a, b) => b.c.score + (b.w.needs?.length ? 0.15 : 0) - a.c.score - (a.w.needs?.length ? 0.15 : 0))
