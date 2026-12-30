import { POOL } from './pool.js'

export const GEAR = {
  mat: 'Mat',
  dumbbells: 'Dumbbells',
  kettlebell: 'Kettlebell',
  band: 'Band',
  bench: 'Bench',
  barbell: 'Barbell',
  bar: 'Pull up bar',
  trx: 'Straps',
  box: 'Box',
  wheel: 'Ab wheel',
  rope: 'Jump rope',
  cable: 'Cable',
  smith: 'Smith machine',
  pecdeck: 'Chest fly',
  legpress: 'Leg press',
  legcurl: 'Leg curl',
  cardio: 'Elliptical',
  treadmill: 'Treadmill',
  bike: 'Bike',
  rower: 'Rower',
}
const all = v => Object.fromEntries(Object.keys(GEAR).map(k => [k, v]))
export const PLACES = {
  Gym: all(true),
  Home: { ...all(false), mat: true, dumbbells: true, bench: true, band: true },
  Nothing: all(false),
}

export const GROUPS = {
  chest: ['Chest', ['chest']],
  back: ['Back', ['lats', 'upper_back', 'lower_back', 'traps']],
  shoulders: ['Shoulders', ['shoulders']],
  biceps: ['Biceps', ['biceps', 'forearms']],
  triceps: ['Triceps', ['triceps']],
  core: ['Core', ['abdominals']],
  quads: ['Quads', ['quadriceps', 'adductors']],
  hamstrings: ['Hamstrings', ['hamstrings']],
  glutes: ['Glutes', ['glutes', 'abductors']],
  calves: ['Calves', ['calves']],
  cardio: ['Cardio', ['full_body', 'cardio']],
}
// What people in a gym call it.
export const SPLITS = {
  Push: ['chest', 'shoulders', 'triceps'],
  Pull: ['back', 'biceps'],
  Legs: ['quads', 'hamstrings', 'glutes', 'calves'],
  Upper: ['chest', 'back', 'shoulders', 'biceps', 'triceps'],
  'Full body': ['quads', 'chest', 'back', 'hamstrings', 'shoulders', 'core'],
  Core: ['core'],
  Cardio: ['cardio'],
}
export const groupOf = m => Object.keys(GROUPS).find(g => GROUPS[g][1].includes(m))
const area = m => {
  const g = groupOf(m)
  return SPLITS.Legs.includes(g) ? 'legs' : g
}
// The equipment that does something for these muscles. A mat is always offered: it helps for anything on the floor.
export const useful = groups =>
  Object.keys(GEAR).filter(
    k => k === 'mat' || POOL.some(x => x.needs.includes(k) && groups.includes(groupOf(x.muscle))),
  )
export const usable = on => POOL.filter(x => x.needs.every(n => on[n]))
export const inPool = title => POOL.find(x => x.title === title)
const COUNT = { 15: 3, 30: 5, 45: 7 }

// A bench beats the floor, and a cable tower beats a band.
const makeshift = (x, on) => ((x.title.startsWith('Floor') && on.bench) || (x.needs[0] === 'band' && on.cable) ? 25 : 0)

// Small repeatable randomness, so "Shuffle" changes the plan but a reload does not.
const noise = (s, seed) => {
  let n = seed * 7919 + 17
  for (const c of s) n = (n * 31 + c.charCodeAt(0)) % 9973
  return n / 9973
}

const REAR = ['Superman', 'Bird Dog', 'Reverse Plank', 'Glute Bridge', 'Plank', 'Side Plank']
export const holds = on =>
  ['dumbbells', 'kettlebell', 'band', 'barbell', 'bar', 'trx', 'cable', 'smith', 'rower'].some(k => on[k])

// Picks exercises: heavy ones first, a different movement each time, nothing the person cannot do here.
export function choose({ on, groups, minutes, seed = 0, known = () => false, fresh = () => true, not = [] }) {
  const pool = usable(on).filter(x => !not.includes(x.title)),
    out = []
  const cost = x =>
    x.rank * 10 +
    out.filter(y => y.muscle === x.muscle).length * 14 +
    out.filter(y => y.pattern === x.pattern && (x.pattern === 'press' || area(y.muscle) === area(x.muscle))).length *
      30 +
    makeshift(x, on) -
    (x.needs.length ? 5 : 0) +
    (x.mat && !on.mat ? 8 : 0) -
    (known(x) ? 4 : 0) +
    (fresh(x) ? 0 : 6) +
    noise(x.title, seed) * (seed ? 14 : 3)
  for (let i = 0; out.length < COUNT[minutes] && i < COUNT[minutes] * 3; i++) {
    const g = groups[i % groups.length],
      left = pool.filter(x => !out.includes(x) && groupOf(x.muscle) === g)
    if (left.length) out.push(left.reduce((a, b) => (cost(b) < cost(a) ? b : a)))
  }
  // Pulling needs something to hold on to. Without it, moves for the back side of the body complete the workout.
  if (groups.some(g => g === 'back' || g === 'biceps'))
    for (const t of REAR) {
      const x = pool.find(y => y.title === t)
      if (out.length < Math.min(COUNT[minutes], groups.length * 3) && x && !out.includes(x)) out.push(x)
    }
  // Heavy lifts first, then core, conditioning last.
  const late = x => (x.pattern === 'cardio' && x.rank > 1 ? 2 : x.muscle === 'abdominals' ? 1 : 0)
  return out.sort((a, b) => late(a) - late(b) || a.rank - b.rank)
}

// The closest exercise that works with this equipment: same movement first, then same muscle.
export function replace(e, on, taken = []) {
  const here = usable(on).filter(x => !taken.includes(x.title)),
    own = inPool(e.title)
  if (own ? here.includes(own) : e.equipment === 'none') return e
  const rear = x => /rear|reverse fly|face pull|pullapart/i.test(x.title),
    pattern = own?.pattern || guess(e)
  const cost = x =>
    (x.muscle === e.muscle ? 0 : 6) +
    (x.pattern === pattern ? 0 : 4) +
    (rear(x) === rear(e) ? 0 : 20) +
    (x.muscle === 'lower_back' && x.muscle !== e.muscle ? 10 : 0) +
    makeshift(x, on) / 5 +
    x.rank * 0.5 -
    (x.needs.length ? 1 : 0)
  const near = here.filter(x => area(x.muscle) === area(e.muscle))
  const best = near.reduce((a, b) => (!a || cost(b) < cost(a) ? b : a), null)
  return best && cost(best) < 14 ? best : null
}
function guess(e) {
  const t = e.title.toLowerCase()
  return [
    [/pulldown|pull up|chin/, 'pulldown'],
    [/row/, 'row'],
    [/fly|pec deck/, 'fly'],
    [/overhead|shoulder press|military/, 'overhead'],
    [/lateral raise/, 'lateral'],
    [/rear|face pull/, 'rear'],
    [/incline/, 'incline'],
    [/bench|chest press/, 'press'],
    [/hammer/, 'hammer'],
    [/leg curl/, 'legcurl'],
    [/curl/, 'curl'],
    [/push ?down|press ?down/, 'pushdown'],
    [/extension|skull/, 'extension'],
    [/lunge|split squat|step up/, 'lunge'],
    [/squat|leg press/, 'squat'],
    [/deadlift/, 'hinge'],
    [/thrust|bridge/, 'thrust'],
    [/calf/, 'calf'],
    [/crunch|sit up/, 'crunch'],
    [/raise/, 'legraise'],
  ].find(([r]) => r.test(t))?.[1]
}

const goal = x =>
  x.type?.includes('duration')
    ? 0
    : /^(Pull|Chin) Up|Pike/.test(x.title)
      ? 6
      : /Swing|Calf|^Glute Bridge|Squat \(Bodyweight|Twist|Bicycle|Pullaparts|Taps/.test(x.title)
        ? 15
        : x.rank === 1
          ? 8
          : x.rank === 2
            ? 10
            : 12
// Two reps above the goal last time means it is time for a little more weight.
export const progress = (x, l, step) =>
  x && x.rank < 3 && l.kg && l.reps >= goal(x) + 2 ? { kg: +l.kg + step, reps: goal(x), up: true } : l
// Cardio machines run as one long set.
export const isLong = x => x.pattern === 'cardio' && x.type?.includes('distance')
export const oneSide = x => /Lunge|Split Squat|Single Leg|Side Plank/.test(x.title)
export const pause = x => (x.pattern === 'cardio' || x.muscle === 'abdominals' ? 40 : x.rank === 1 ? 90 : 60)

// Turns exercises into sets. Lifts wait for a tap, holds and cardio run on the clock.
export function toSets(list, sets = 3) {
  const items = []
  // time: seconds per set, or 0 for reps. Without it the exercise decides.
  for (const { x, n = sets, instead, time, reps, rest } of list) {
    const timed = time == null ? x.type.includes('duration') || x.pattern === 'cardio' : time > 0,
      long = isLong(x) && !time
    for (let i = 0; i < (long ? 1 : n); i++) {
      items.push({
        name: x.title,
        sec: (long ? 480 : timed ? time || 40 : 45) * (oneSide(x) ? 2 : 1),
        rest: false,
        ...(timed ? {} : { open: true, goal: reps || goal(x) || 12, ...(reps ? { want: reps } : {}) }),
        ...(instead ? { instead } : {}),
      })
      items.push({ name: 'Rest', sec: rest ?? pause(x), rest: true })
    }
  }
  items.pop()
  return items
}
