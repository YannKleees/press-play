// A front and a back figure. Shapes are drawn once for the left side and mirrored.
const el = (x, y, rx, ry, r = 0) =>
  `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" transform="rotate(${r} ${x} ${y})"/>`
const path = d => `<path d="${d}"/>`
const SHELL =
  el(0, 15, 9, 11.5) +
  path(
    'M-6 22H6L7 33C16 36 25 37 29 45C33 54 35 66 37 76C41 88 45 100 46 112C46 121 40 121 39 114C36 102 32 92 29 82L23 63C22 76 19 84 19 94C21 106 23 114 23 126C23 146 20 160 19 172C20 188 17 204 15 218L18 226H6L7 214C4 200 4 186 5 172C4 156 2 142 0 130C-2 142-4 156-5 172C-4 186-4 200-7 214L-6 226H-18L-15 218C-17 204-20 188-19 172C-20 160-23 146-23 126C-23 114-21 106-19 94C-19 84-22 76-23 63L-29 82C-32 92-36 102-39 114C-40 121-46 121-46 112C-45 100-41 88-37 76C-35 66-33 54-29 45C-25 37-16 36-7 33Z',
  )
const FRONT = {
  traps: path('M7 33C11 36 15 37 19 38L8 41Z'),
  shoulders: path('M20 39C28 39 32 46 32 57C28 57 24 52 21 47Z'),
  chest: path('M1.5 43C8 41 15 40 19 42C22 48 22 54 18 59C12 63 5 62 1.5 59Z'),
  biceps: el(29, 68, 4.5, 10, -14),
  forearms: el(37.5, 93, 4.3, 13, -14),
  abdominals:
    [66, 77, 88].map(y => `<rect x="1.5" y="${y}" width="8" height="9" rx="2.5"/>`).join('') +
    path('M1.5 99H9.5C9 108 6 115 1.5 119Z') +
    path('M12 65C16 65 19 63 20 61C20 74 17 82 17 93L12 97Z'),
  abductors: path('M18 98C20 105 21.5 112 21.5 121C18 115 16 107 15 101Z'),
  adductors: path('M2 122C6 120 8 122 8 128C8 140 7 148 5.500 156C4 146 2 134 2 122Z'),
  quadriceps: path('M12 107C18 114 21 124 20 138C19 152 17 160 15 167C11 168 8.500 166 8 162C10 146 11 126 12 107Z'),
  calves: path('M7 178C10 175 15 175 17 179C17 192 15 203 13 212H9C7 202 6 190 7 178Z'),
}
const BACK = {
  traps: path('M1 29H6L7 34C11 37 15 38 18 39C13 46 7 56 1 70Z'),
  shoulders: FRONT.shoulders,
  triceps: el(29, 68, 4.5, 11, -14),
  forearms: FRONT.forearms,
  upper_back: path('M19 42C22 47 22 54 20 59L8 62C12 55 16 48 19 42Z'),
  lats: path('M7 65L21 62C21 74 18 82 17 91C12 88 8 80 3 74Z'),
  lower_back: path('M1.500 78C6 84 11 89 16 95L15 101C10 101 5 103 1.500 106Z'),
  glutes: path('M1.500 110C6 105 15 103 19 106C22 113 22 121 19 126C13 131 5 130 1.500 125Z'),
  hamstrings: path('M5 133C10 134 16 133 21 130C21 146 18 158 16 168C12 164 9 165 7 168C6 156 5 144 5 133Z'),
  calves: path('M6 174C10 170 15 170 18 175C19 188 16 197 14 202C11 199 9 199 8 202C6 194 5 184 6 174Z'),
}
export const NAMES = {
  abdominals: 'Abs',
  shoulders: 'Shoulders',
  biceps: 'Biceps',
  triceps: 'Triceps',
  forearms: 'Forearms',
  quadriceps: 'Quads',
  hamstrings: 'Hamstrings',
  calves: 'Calves',
  glutes: 'Glutes',
  abductors: 'Outer hips',
  adductors: 'Inner thighs',
  lats: 'Lats',
  upper_back: 'Upper back',
  traps: 'Traps',
  lower_back: 'Lower back',
  chest: 'Chest',
}

const side = (parts, x) =>
  `<g transform="translate(${x} 0)"><g class="shell">${SHELL}</g>${Object.entries(parts)
    .map(([m, s]) => `<g class="muscle" data-m="${m}">${s}<g transform="scale(-1 1)">${s}</g></g>`)
    .join('')}</g>`

// Centre and zoom window of each muscle in the drawing: x, y, size.
const SPOT = {
  chest: [55, 52, 62],
  abdominals: [55, 90, 72],
  shoulders: [55, 52, 78],
  biceps: [55, 68, 82],
  forearms: [55, 92, 100],
  quadriceps: [55, 138, 78],
  adductors: [55, 138, 70],
  abductors: [55, 118, 76],
  traps: [165, 58, 96],
  upper_back: [165, 50, 104],
  lats: [165, 66, 108],
  triceps: [165, 68, 82],
  lower_back: [165, 88, 88],
  glutes: [165, 118, 62],
  hamstrings: [165, 148, 70],
  calves: [165, 188, 70],
}

const make = (view, cls) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', view)
  svg.setAttribute('class', cls)
  svg.setAttribute('aria-hidden', 'true')
  svg.innerHTML = side(FRONT, 55) + side(BACK, 165)
  svg.set = lv =>
    svg.querySelectorAll('.muscle').forEach(g => g.style.setProperty('--v', Math.min(1, lv[g.dataset.m] || 0)))
  return svg
}

// Small pictures of the 3D body, one row of tiles, see tools/build_thumbs.py. Takes a muscle or a workout name.
const TILES = [
  'Push',
  'Pull',
  'Legs',
  'Upper',
  'Full body',
  'Core',
  'Cardio',
  'chest',
  'abdominals',
  'shoulders',
  'biceps',
  'forearms',
  'quadriceps',
  'adductors',
  'abductors',
  'traps',
  'upper_back',
  'lats',
  'triceps',
  'lower_back',
  'glutes',
  'hamstrings',
  'calves',
]
export function crop(m) {
  const el = document.createElement('span'),
    i = TILES.indexOf(m)
  el.className = 'crop'
  el.setAttribute('aria-hidden', 'true')
  el.style.backgroundPosition = `${((i < 0 ? 6 : i) / (TILES.length - 1)) * 100}% 0`
  return el
}

// levels: muscle to 0..1. The chips beside the figure offer the same choices to keyboards and screen readers.
export function body(levels = {}, onpick) {
  const svg = make('0 0 220 230', onpick ? 'body body-pick' : 'body')
  svg.set(levels)
  svg.focusOn = m => {
    const [x, y] = SPOT[m] || [110, 115]
    svg.classList.toggle('zoomed', !!m)
    svg.style.transform = m ? `translate(${((110 - x) / 2.2) * 1.9}%, ${((70 - y) / 2.3) * 1.9}%) scale(1.9)` : ''
    svg.querySelectorAll('.muscle').forEach(g => g.classList.toggle('picked', g.dataset.m === m))
  }
  // Fingers are wide and forearms are narrow, so a near miss counts for the closest muscle.
  if (onpick)
    svg.addEventListener('click', e => {
      let best = null,
        gap = 26
      for (const el of svg.querySelectorAll('.muscle > :not(g), .muscle > g > *')) {
        const r = el.getBoundingClientRect()
        const d = Math.hypot(
          Math.max(r.left - e.clientX, 0, e.clientX - r.right),
          Math.max(r.top - e.clientY, 0, e.clientY - r.bottom),
        )
        if (d < gap) [best, gap] = [el.closest('.muscle').dataset.m, d]
      }
      const hit = e.target.closest('.muscle')?.dataset.m || best
      if (hit) onpick(hit)
    })
  return svg
}
