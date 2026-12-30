import test from 'node:test'
import assert from 'node:assert/strict'
import { choose, replace, toSets, progress, usable, inPool, PLACES, GROUPS, SPLITS, useful } from '../public/make.js'
import { EXERCISES, ROUTINES } from '../public/sample.js'

test('every place and muscle gives a workout that is possible there', () => {
  for (const [place, on] of Object.entries(PLACES))
    for (const g of Object.keys(GROUPS))
      for (const minutes of [15, 30, 45]) {
        const list = choose({ on, groups: [g], minutes })
        assert.ok(
          list.length >=
            (['biceps', 'hamstrings'].includes(g) && place === 'Nothing'
              ? 0
              : place !== 'Gym' || g === 'calves'
                ? 1
                : 2),
          `${place} ${g} ${minutes}: ${list.length}`,
        )
        assert.ok(list.every(x => x.needs.every(n => on[n])))
        assert.equal(new Set(list.map(x => x.title)).size, list.length)
      }
})
test('groups share the time and shuffling changes the plan', () => {
  const a = choose({ on: PLACES.Gym, groups: ['chest', 'back'], minutes: 45 }),
    b = choose({ on: PLACES.Gym, groups: ['chest', 'back'], minutes: 45, seed: 3 })
  assert.ok(a.filter(x => x.muscle === 'chest').length >= 3 && a.filter(x => x.muscle !== 'chest').length >= 3)
  assert.notDeepEqual(a, b)
  assert.deepEqual(a, choose({ on: PLACES.Gym, groups: ['chest', 'back'], minutes: 45 }))
})
test('routines are swapped to what is there', () => {
  const swap = (t, on) =>
    replace(
      EXERCISES.find(e => e.title === t),
      on,
    )?.title
  assert.equal(swap('Bench Press (Barbell)', PLACES.Home), 'Bench Press (Dumbbell)')
  assert.equal(swap('Lat Pulldown (Cable)', PLACES.Home), 'Lat Pulldown (Band)')
  assert.equal(swap('Seated Cable Row - V Grip (Cable)', PLACES.Home), 'Bent Over Row (Dumbbell)')
  assert.equal(swap('Bench Press (Barbell)', PLACES.Gym), 'Bench Press (Barbell)')
  for (const r of ROUTINES) for (const e of r.exercises) assert.ok(swap(e.title, PLACES.Gym), e.title)
})
test('lifts wait for a tap and holds run on the clock', () => {
  const items = toSets([{ x: inPool('Goblet Squat') }, { x: inPool('Plank'), n: 1 }])
  assert.equal(items.length, 7)
  assert.ok(items[0].open && items[0].goal === 8 && !items.at(-1).open && !items.at(-1).rest)
})
test('weight goes up only after two reps more than the goal', () => {
  const x = inPool('Goblet Squat')
  assert.deepEqual(progress(x, { kg: 20, reps: 10 }, 2.5), { kg: 22.5, reps: 8, up: true })
  assert.deepEqual(progress(x, { kg: 20, reps: 9 }, 2.5), { kg: 20, reps: 9 })
  assert.deepEqual(progress(x, { kg: '', reps: 30 }, 2.5), { kg: '', reps: 30 })
})
test('beginners without equipment get no expert moves and heavy hinges are not stacked', () => {
  for (let seed = 0; seed < 8; seed++) {
    assert.ok(
      choose({ on: PLACES.Nothing, groups: SPLITS.Legs, minutes: 45, seed }).every(x => !/Nordic/.test(x.title)),
    )
    assert.ok(
      choose({ on: PLACES.Gym, groups: SPLITS.Legs, minutes: 30, seed }).filter(x => x.pattern === 'hinge').length < 2,
    )
  }
})
test('every split gives a balanced workout and names its equipment', () => {
  for (const [name, groups] of Object.entries(SPLITS)) {
    const list = choose({ on: PLACES.Gym, groups, minutes: 45 })
    assert.ok(list.length >= 3, `${name}: ${list.length}`)
    for (const g of groups)
      assert.ok(
        list.some(x => GROUPS[g][1].includes(x.muscle)),
        `${name} lacks ${g}`,
      )
  }
  assert.ok(useful(SPLITS.Legs).includes('legpress') && !useful(SPLITS.Legs).includes('cable'))
  assert.ok(!useful(SPLITS.Push).includes('legcurl'))
})

test('without equipment every workout still has enough exercises, and none needs any', () => {
  for (const [name, groups] of Object.entries(SPLITS))
    for (const minutes of [15, 30, 45]) {
      const got = choose({ on: PLACES.Nothing, groups, minutes })
      assert.ok(got.length >= 3, `${name} ${minutes}: ${got.length}`)
      assert.ok(
        got.every(x => !x.needs.length),
        name,
      )
    }
})
test('a mat is offered for every workout', () => {
  for (const g of Object.values(SPLITS)) assert.ok(useful(g).includes('mat'))
})

test('reps can become time, and rest can be changed', () => {
  const x = inPool('Goblet Squat'),
    [a, r] = toSets([{ x, n: 2, time: 30, rest: 45 }]),
    [b] = toSets([{ x, n: 1, reps: 6 }])
  assert.deepEqual([a.open, a.sec, r.sec], [undefined, 30, 45])
  assert.deepEqual([b.open, b.want], [true, 6])
  const [c] = toSets([{ x: inPool('Burpee'), n: 1, time: 0 }])
  assert.equal(c.open, true)
})
