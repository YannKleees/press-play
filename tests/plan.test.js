import test from 'node:test'
import assert from 'node:assert/strict'
import { addSets, week, missing, fit, compare } from '../public/plan.js'
import { EXERCISES, TIMERS, ROUTINES } from '../public/sample.js'
import { VIDEOS } from '../public/videos.js'
import { parse, match } from '../public/lib.js'

const byId = new Map(EXERCISES.map(e => [e.id, e])),
  now = Date.parse('2027-01-10T12:00:00Z')
const wk = week(
  [
    { start: '2027-01-09T10:00:00Z', sets: [['392887AA', 4]] },
    { start: '2026-12-30T10:00:00Z', sets: [['9694DA61', 4]] },
  ],
  byId,
  now,
)

test('a week counts helpers as half and ignores older workouts', () => {
  assert.deepEqual(wk.sum, { chest: 4, triceps: 2, shoulders: 2 })
  assert.equal(wk.last.quadriceps, 11)
  assert.ok(missing(wk.sum).includes('abdominals') && !missing(wk.sum).includes('chest'))
})
test('the fit text states facts from the log', () => {
  const push = byId.get('392887AA'),
    crunch = byId.get('DCF3B31B')
  assert.match(fit(addSets({}, push, 3), wk).join(' '), /already did 4 sets for chest.*yesterday/)
  assert.match(fit(addSets({}, crunch, 3), wk).join(' '), /New for your week: abs/)
  assert.deepEqual(fit({}, wk), [])
})
test('every built-in timer matches real exercises', () => {
  for (const t of TIMERS)
    for (const x of parse(t.text)) if (!x.rest) assert.equal(match(x.name, EXERCISES)?.title, x.name)
})
test('a video is compared exercise by exercise', () => {
  const find = n => EXERCISES.find(e => e.title === n),
    rows = l => l.map(name => ({ name }))
  const c = compare(
    rows(['Bench Press (Barbell)', 'Lat Pulldown (Cable)', 'Crunch', 'Leg Press (Machine)']),
    rows(['Push Up', 'Bent Over Row (Dumbbell)', 'Crunch']),
    find,
  )
  assert.deepEqual(
    c.pairs.map(p => p.got?.title),
    ['Push Up', 'Bent Over Row (Dumbbell)', 'Crunch', undefined],
  )
  assert.deepEqual([c.hit, c.of, c.pairs[2].same], [3, 4, true])
  assert.equal(compare([], rows(['Crunch']), find).score, 0)
})
test('the video library is consistent', () => {
  for (const v of VIDEOS) {
    if (v.guide) {
      assert.ok(
        v.guide.length > 1 &&
          v.guide.every(
            ([t, n, goal, from, to]) =>
              n > 0 && goal > 0 && to > from && to <= v.len && EXERCISES.some(e => e.title === t),
          ),
        v.title,
      )
      continue
    }
    const sum = v.items.reduce((s, x) => s + x.sec, v.start)
    assert.ok(/^[\w-]{11}$/.test(v.video) && sum <= v.len + 1 && v.items.every(x => x.sec > 0), v.title)
    for (const x of v.items) assert.ok(x.rest || EXERCISES.some(e => e.title === x.name), x.name)
  }
  for (const r of ROUTINES)
    assert.ok(
      r.exercises.every(e => e.id),
      r.title,
    )
})
