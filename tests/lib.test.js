import test from 'node:test'
import assert from 'node:assert/strict'
import { parse, match, credit, videoId, toPlan, starts } from '../public/lib.js'
import { EXERCISES } from '../public/sample.js'

const brief = rows => rows.map(r => [r.name, r.at, r.sec, r.rest])

test('duration lists', () => {
  assert.deepEqual(brief(parse('1. Crunches 30\nRest 10s\n- Plank: 1:00\n45 sec Side plank\nBurpees\nSquats 2 min')), [
    ['Crunches', 0, 30, false],
    ['Rest', 30, 10, true],
    ['Plank', 40, 60, false],
    ['Side plank', 100, 45, false],
    ['Burpees', 145, 30, false],
    ['Squats', 175, 120, false],
  ])
})
test('chapters use the next start and the video length', () => {
  assert.deepEqual(brief(parse('0:00 Intro\n0:45 - Plank\n1:15 Crunches', 100)), [
    ['Intro', 0, 45, true],
    ['Plank', 45, 30, false],
    ['Crunches', 75, 25, false],
  ])
  assert.deepEqual(brief(parse('0:10 - 0:40 Plank\n0:50 - 1:20 Lunges')), [
    ['Plank', 10, 30, false],
    ['Lunges', 50, 30, false],
  ])
})
test('exercise matching', () => {
  const t = n => match(n, EXERCISES)?.title
  assert.equal(t('Crunches'), 'Crunch')
  assert.equal(t('Mountain climbers'), 'Mountain Climber')
  assert.equal(t('push-ups'), 'Push Up')
  assert.equal(t('Pushups'), 'Push Up')
  assert.equal(t('Squats'), 'Squat (Bodyweight)')
  assert.equal(t('Something odd'), undefined)
})
test('jumps are not counted as training', () => {
  const { items } = toPlan(parse('Plank 30\nCrunch 30')),
    at = starts(items)
  credit(items, at, 0, 0.2, 0.2)
  credit(items, at, 0.2, 40, 0.2)
  credit(items, at, 40, 40.4, 0.2, 2)
  credit(items, at, 40, 10, 0.2)
  assert.deepEqual(
    items.map(x => +x.done.toFixed(2)),
    [0.2, 0.4],
  )
})
test('a frozen page still credits every set it covered', () => {
  const { items } = toPlan(parse('Plank 5\nCrunch 5')),
    at = starts(items)
  credit(items, at, 0, 10, 10)
  assert.deepEqual(
    items.map(x => x.done),
    [5, 5],
  )
})
test('plans drop the intro and fill gaps with rest', () => {
  assert.deepEqual(toPlan(parse('0:00 Intro\n0:10 - 0:40 Plank\n0:50 - 1:20 Lunges\n1:20 Outro', 90)), {
    start: 10,
    items: [
      { name: 'Plank', sec: 30, rest: false },
      { name: 'Rest', sec: 10, rest: true },
      { name: 'Lunges', sec: 30, rest: false },
    ],
  })
  assert.deepEqual(toPlan([]), { start: 0, items: [] })
})
test('video links', () => {
  for (const u of [
    'https://www.youtube.com/watch?v=UYWBfKXPJvA&t=3',
    'https://youtu.be/UYWBfKXPJvA?si=x',
    'https://youtube.com/shorts/UYWBfKXPJvA',
  ])
    assert.equal(videoId(u), 'UYWBfKXPJvA')
  assert.equal(videoId('https://example.com'), null)
})
