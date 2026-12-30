import { HEVY } from './videos.js'
// Real Hevy exercise IDs, so the built-in timers save correctly and the app can be tried without an account.
const ex = (title, id, muscle, other = [], type = 'reps_only') => ({
  title,
  id,
  muscle,
  other,
  type,
  equipment: 'none',
})
const BASE = [
  ex('Crunch', 'DCF3B31B', 'abdominals'),
  ex('Bicycle Crunch', 'A41C7261', 'abdominals'),
  ex('Reverse Crunch', '7952B5CD', 'abdominals'),
  ex('Lying Leg Raise', '09C9F635', 'abdominals'),
  ex('Toe Touch', '75BAC5C3', 'abdominals'),
  ex('Heel Taps', '567FB505', 'abdominals'),
  ex('Russian Twist (Bodyweight)', 'BB83BDDE', 'abdominals'),
  ex('Flutter Kicks', '2FA77B28', 'abdominals'),
  ex('Plank', 'C6C9B8A0', 'abdominals', [], 'duration'),
  ex('Side Plank', 'E3EDA509', 'abdominals', [], 'duration'),
  ex('Reverse Plank', '99B49684', 'abdominals', ['triceps'], 'duration'),
  ex('Push Up', '392887AA', 'chest', ['triceps', 'shoulders']),
  ex('Plank Pushup', '31436F5D', 'chest', ['shoulders', 'triceps', 'abdominals']),
  ex('Pike Pushup', '0EFE8162', 'shoulders', ['triceps', 'chest']),
  ex('Shoulder Taps', '502FCE31', 'shoulders', ['chest', 'triceps']),
  ex('Squat (Bodyweight)', '9694DA61', 'quadriceps', ['hamstrings', 'glutes']),
  ex('Lunge', '5E1A7777', 'quadriceps', ['hamstrings', 'glutes']),
  ex('Jumping Lunge', '5CC07A1F', 'quadriceps', ['hamstrings', 'glutes', 'calves']),
  ex('Lateral Lunge', 'F2A37357', 'quadriceps', ['hamstrings', 'glutes', 'abductors']),
  ex('Glute Bridge', 'CDA23948', 'glutes', ['hamstrings', 'quadriceps']),
  ex('Single Leg Glute Bridge', 'CBC0D834', 'glutes', ['hamstrings', 'quadriceps']),
  ex('Superman', '218DA87C', 'lower_back', ['glutes', 'hamstrings']),
  ex('Mountain Climber', 'F49E31D6', 'full_body'),
  ex('Jumping Jack', '991833C2', 'full_body'),
  ex('Burpee', 'BB792A36', 'full_body'),
  ex('High Knees', '150E076B', 'full_body'),
  ex('Stretching', '527DA061', 'other', [], 'duration'),
]
export const EXERCISES = [...HEVY, ...BASE.filter(e => !HEVY.some(x => x.id === e.id))]

const rounds = (n, rows, rest = 10) =>
  Array(n)
    .fill(rows.map(r => `${r} 30`).join(`\nRest ${rest}\n`))
    .join(`\nRest 30\n`)
export const TIMERS = [
  { title: 'Two minute core', text: 'Plank 30\nCrunch 20\nRest 10\nMountain Climber 20\nHeel Taps 20\nSide Plank 20' },
  { title: 'Core, two rounds', text: rounds(2, ['Crunch', 'Lying Leg Raise', 'Heel Taps', 'Flutter Kicks', 'Plank']) },
  {
    title: 'Legs and glutes',
    text: rounds(2, ['Squat (Bodyweight)', 'Lunge', 'Glute Bridge', 'Lateral Lunge', 'Single Leg Glute Bridge']),
  },
  {
    title: 'Chest, shoulders and triceps',
    text: rounds(2, ['Push Up', 'Shoulder Taps', 'Pike Pushup', 'Plank Pushup'], 20),
  },
  { title: 'Lower back and hamstrings', text: rounds(3, ['Superman', 'Glute Bridge', 'Reverse Plank']) },
  {
    title: 'Full body sweat',
    text: rounds(2, ['Jumping Jack', 'Squat (Bodyweight)', 'Push Up', 'High Knees', 'Mountain Climber', 'Burpee'], 15),
  },
]
const items = rows =>
  rows.map(([title, sets, rest = 90]) => ({ title, id: HEVY.find(e => e.title === title)?.id, sets, rest, seconds: 0 }))
export const ROUTINES = [
  {
    id: 's1',
    title: 'Push day',
    exercises: items([
      ['Bench Press (Barbell)', 4],
      ['Overhead Press (Barbell)', 3],
      ['Chest Fly (Dumbbell)', 3],
      ['Lateral Raise (Dumbbell)', 3],
      ['Triceps Extension (Cable)', 3],
    ]),
  },
  {
    id: 's2',
    title: 'Pull day',
    exercises: items([
      ['Lat Pulldown (Cable)', 4],
      ['Seated Cable Row - V Grip (Cable)', 3],
      ['Rear Delt Reverse Fly (Dumbbell)', 3],
      ['Bicep Curl (Barbell)', 3],
      ['Hammer Curl (Dumbbell)', 3],
    ]),
  },
  {
    id: 's3',
    title: 'Leg day',
    exercises: items([
      ['Squat (Barbell)', 4],
      ['Romanian Deadlift (Barbell)', 3],
      ['Leg Press (Machine)', 3],
      ['Lying Leg Curl (Machine)', 3],
      ['Standing Calf Raise (Machine)', 4],
    ]),
  },
]
const ago = d => new Date(Date.now() - d * 86400000).toISOString()
export const HISTORY = () => [
  {
    start: ago(1.2),
    sets: [
      ['392887AA', 4, null, 12],
      ['0EFE8162', 3, null, 8],
      ['31436F5D', 2],
    ],
  },
  {
    start: ago(3.1),
    sets: [
      ['DCF3B31B', 3],
      ['C6C9B8A0', 3],
      ['A41C7261', 2],
    ],
  },
  {
    start: ago(6),
    sets: [
      ['23E92538', 3, 20, 10],
      ['3D0C7C75', 3, 18, 9],
      ['72CFFAD5', 3, 22.5, 10],
      ['D2FE7B2E', 3, null, 12],
    ],
  },
  {
    start: ago(10),
    sets: [
      ['9694DA61', 4],
      ['5E1A7777', 3],
    ],
  },
]
