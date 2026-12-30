import { NAMES } from './body.js'

const DAY = 86400000
const FULL = ['quadriceps', 'glutes', 'abdominals', 'shoulders', 'chest']
export const MAIN = [
  'chest',
  'lats',
  'upper_back',
  'shoulders',
  'biceps',
  'triceps',
  'abdominals',
  'quadriceps',
  'hamstrings',
  'glutes',
]

// The main muscle counts a full set, helping muscles half a set.
export function addSets(sum, e, n = 1) {
  const main = e.muscle === 'full_body' ? FULL : [e.muscle]
  main.forEach(m => {
    if (NAMES[m]) sum[m] = (sum[m] || 0) + (main.length > 1 ? n / 2 : n)
  })
  ;(e.other || []).forEach(m => {
    if (NAMES[m] && !main.includes(m)) sum[m] = (sum[m] || 0) + n / 2
  })
  return sum
}

export function week(history, byId, now = Date.now()) {
  const sum = {},
    last = {}
  for (const w of history) {
    const days = (now - new Date(w.start)) / DAY
    for (const [id, n] of w.sets) {
      const e = byId.get(id)
      if (!e || !n) continue
      if (days <= 7) addSets(sum, e, n)
      // Helping along is not training: only the main muscle starts to rest.
      last[e.muscle] = Math.min(last[e.muscle] ?? 99, Math.floor(days))
    }
  }
  return { sum, last }
}

// Ten sets a week fill a muscle completely. This is only the scale of the picture.
export const levels = (sum, full = 10) =>
  Object.fromEntries(Object.entries(sum).map(([m, n]) => [m, Math.min(1, n / full)]))
export const relative = sum => levels(sum, Math.max(1, ...Object.values(sum)))
export const top = (sum, n = 6) =>
  Object.entries(sum)
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
export const missing = sum => MAIN.filter(m => !(sum[m] >= 1))

const join = a => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : a[0])
export const words = ms => join(ms.map((m, i) => (i ? NAMES[m].toLowerCase() : NAMES[m])))

// Plain facts from the user's own log. No scores and no promises.
export function fit(add, wk) {
  const main = top(add, 3)
    .filter(([, n]) => n >= 1)
    .map(([m]) => m)
  if (!main.length) return []
  const out = [`Mostly trains ${words(main).replace(/^./, c => c.toLowerCase())}.`]
  const fresh = main.filter(m => !(wk.sum[m] >= 1))
  const days = wk.last[main[0]]
  if (fresh.length) out.push(`New for your week: ${words(fresh).toLowerCase()}.`)
  else
    out.push(
      `You already did ${Math.round(wk.sum[main[0]])} sets for ${NAMES[main[0]].toLowerCase()} in the last 7 days, most recently ${days < 1 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`}.`,
    )
  const gap = missing(wk.sum)
    .filter(m => !(add[m] >= 1))
    .slice(0, 3)
  if (gap.length) out.push(`Still missing after it: ${words(gap).toLowerCase()}.`)
  return out
}

// Lifts for the back can replace each other, although Hevy files them under different muscles.
const family = m => ({ lats: 'back', upper_back: 'back', traps: 'back' })[m] || m

// Pressing never trains the rear shoulder.
const rear = e => /rear|reverse fly|face pull/i.test(e.title)

// Pairs every exercise of a workout with the closest one in a video.
export function compare(want, offer, find, findIn = find) {
  const uniq = (items, f) => [
    ...new Map(
      items
        .filter(x => !x.rest)
        .map(x => f(x.name))
        .filter(Boolean)
        .map(e => [e.id, e]),
    ).values(),
  ]
  const a = uniq(want, find),
    b = uniq(offer, findIn)
  const near = (x, y) =>
    family(x.muscle) !== family(y.muscle) || rear(x) !== rear(y)
      ? 0
      : 2 +
        (x.muscle === y.muscle) +
        (x.other || []).filter(m => (y.other || []).includes(m)).length * 0.5 -
        Math.abs((x.other || []).length - (y.other || []).length) * 0.2
  const pairs = a.map(x => {
    if (b.some(y => y.id === x.id)) return { want: x, got: x, same: true }
    const got = b.reduce((best, y) => (near(x, y) > (best ? near(x, best) : 0) ? y : best), null)
    return { want: x, got, same: false }
  })
  // The first exercise of a workout matters most, so a video without it ranks lower.
  const hit = pairs.filter(p => p.got).length,
    moves = new Set(pairs.filter(p => p.got).map(p => p.got.id)).size,
    extra = b.filter(y => !a.some(x => family(x.muscle) === family(y.muscle))).length
  return {
    pairs,
    hit,
    moves,
    of: a.length,
    score: a.length
      ? hit / a.length +
        pairs.filter(p => p.same).length * 0.05 -
        (extra / Math.max(1, b.length)) * 0.4 -
        (pairs[0].got ? 0 : 0.25)
      : 0,
  }
}
