const TS = String.raw`(?:(\d+):)?(\d{1,2}):(\d{2})`
const UNIT = String.raw`(s|secs?|seconds?|sek|sekunden?|m|mins?|minutes?|minuten?)`
const PAUSE =
  /^(rest|pause|break|intro|outro|get ready|warm[- ]?up|cool[- ]?down|start|end|einleitung|aufwärmen|ende)\b/i

const toSec = m => (+m[1] || 0) * 3600 + +m[2] * 60 + +m[3]
const span = (n, unit) => n * (/^m/i.test(unit || '') ? 60 : 1)

function parseLine(raw) {
  let s = raw.trim().replace(/^[•*\-–]\s+|^\d+[.)]\s+/, '')
  let at = null,
    sec = null,
    m
  if ((m = s.match(new RegExp(`^[([]?${TS}[)\\]]?`)))) {
    at = toSec(m)
    s = s.slice(m[0].length).replace(/^\s*[-–:|]?\s*/, '')
    if ((m = s.match(new RegExp(`^${TS}`)))) {
      sec = toSec(m) - at
      s = s.slice(m[0].length)
    }
  } else if ((m = s.match(new RegExp(`${TS}$`)))) {
    sec = toSec(m)
    s = s.slice(0, m.index)
  } else if (
    (m = s.match(new RegExp(`(\\d+)\\s*${UNIT}?$`, 'i')) || s.match(new RegExp(`^(\\d+)\\s*${UNIT}\\b`, 'i')))
  ) {
    sec = span(+m[1], m[2])
    s = s.replace(m[0], '')
  }
  const name = s.replace(/^[\s\-–:|,]+|[\s\-–:|,(]+$/g, '')
  return name ? { name, at, sec } : null
}

// Accepts "Plank 30" lists and "0:45 Plank" chapters. Returns positions in seconds.
export function parse(text, videoLen = 0) {
  const rows = text.split('\n').map(parseLine).filter(Boolean)
  const chapters = rows.some(r => r.at !== null)
  let t = 0
  return rows.map((r, i) => {
    const at = chapters && r.at !== null ? r.at : t
    const next = rows[i + 1]?.at ?? (i === rows.length - 1 ? videoLen : 0)
    const sec = r.sec > 0 ? r.sec : chapters && next > at ? next - at : 30
    t = at + sec
    return { name: r.name, at, sec, rest: PAUSE.test(r.name) }
  })
}

const words = s =>
  s
    .toLowerCase()
    .replace(/push[- ]?ups?/g, 'pushup')
    .replace(/sit[- ]?ups?/g, 'situp')
    .replace(/[^\p{L}\d]+/gu, ' ')
    .trim()
    .split(' ')
    .map(w => (w.length > 3 ? w.replace(/(ch|sh|ss|x)es$/, '$1').replace(/(?<!s)s$/, '') : w))

export function match(name, list) {
  const a = words(name)
  let best = null,
    top = 0.6
  for (const e of list) {
    // "Squats" should find "Squat (Bodyweight)", so the part in brackets counts less.
    const fit = t => {
      const b = words(t)
      return (2 * a.filter(w => b.includes(w)).length) / (a.length + b.length)
    }
    const score = Math.max(fit(e.title), fit(e.title.replace(/ \(.*/, '')) - 0.02) + (e.equipment === 'none' ? 0.05 : 0)
    if (score > top) [best, top] = [e, score]
  }
  return best
}

// Turns parsed rows into one gapless list. Gaps become rests, and the first position is the start.
export function toPlan(rows) {
  const items = []
  let t = rows[0]?.at ?? 0
  const lead = rows.findIndex(r => !r.rest)
  if (lead > 0) {
    rows = rows.slice(lead)
    t = rows[0].at
  }
  while (rows.at(-1)?.rest) rows = rows.slice(0, -1)
  const start = t
  for (const r of rows) {
    if (r.at > t) items.push({ name: 'Rest', sec: r.at - t, rest: true })
    items.push({ name: r.name, sec: r.sec, rest: r.rest })
    t = r.at + r.sec
  }
  return { start, items }
}

export function starts(items, from = 0) {
  let t = from
  return items.map(x => (t += x.sec) - x.sec)
}
export const segAt = (items, at, t) => items.findIndex((x, i) => t >= at[i] && t < at[i] + x.sec)

// Counts time only while the video really moves forward. Jumps add nothing.
export function credit(items, at, from, to, wall, rate = 1) {
  const moved = to - from
  if (moved <= 0 || Math.abs(moved - wall * rate) > 1) return
  // One step may cover several sets when the phone paused the page.
  items.forEach((x, i) => {
    const n = Math.min(to, at[i] + x.sec) - Math.max(from, at[i])
    if (n > 0) x.done = Math.min(x.sec, (x.done || 0) + n)
  })
}

export const videoId = s => s.trim().match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([\w-]{11})/)?.[1] || null
// Shouting titles are calmed down: words in capitals keep only the first.
const calmDown = t => {
  const s = t.replace(/\b[A-Z]{3,}\b/g, w => (/^(HIIT|EMOM|AMRAP|DIY)$/.test(w) ? w : w[0] + w.slice(1).toLowerCase()))
  return s[0]?.toUpperCase() + s.slice(1)
}
export const clean = t => calmDown(tidy(t))
const tidy = t =>
  t
    .split(/ [|–] |[–] | \/\/ | ➡️ | – /)[0]
    .replace(/\p{Extended_Pictographic}|\uFE0F/gu, '')
    .trim() || t
export const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
