import { h, btn, sheet } from './ui.js'
import { crop, NAMES } from './body.js'
import { S, post, setPick } from './state.js'

export function thumb(e, cls = '') {
  const box = h('span', { className: `thumb ${cls}` })
  const draw = () => box.replaceChildren(crop(e?.muscle))
  if (e?.img) box.append(h('img', { src: e.img, alt: '', loading: 'lazy', onerror: draw }))
  else draw()
  return box
}

// Finds a Hevy exercise. Exercises for the same muscle come first.
export function pick(name, done, { muscle, under, title = 'Choose exercise' } = {}) {
  const out = h('ul', {})
  const input = h('input', {
    className: 'field',
    type: 'search',
    placeholder: 'Search exercises',
    'aria-label': 'Search exercises',
    oninput: draw,
  })
  const choose = e => {
    s.close()
    done(e)
  }
  function draw() {
    const q = input.value.toLowerCase().split(' ').filter(Boolean)
    const hits = S.list
      .filter(e =>
        q.length
          ? q.every(w => e.title.toLowerCase().includes(w))
          : (!muscle || e.muscle === muscle) && e.equipment === 'none' && e.title !== name,
      )
      .slice(0, 30)
    out.replaceChildren(
      ...hits.map(e =>
        h(
          'li',
          {},
          h(
            'button',
            { type: 'button', className: 'line', onclick: () => choose(e) },
            thumb(e),
            h(
              'span',
              { className: 'min-w-0 flex-1 text-left' },
              h('span', { className: 'one font-medium' }, e.title),
              h(
                'span',
                { className: 'grey text-sm' },
                `${NAMES[e.muscle] || 'Full body'}, ${e.type.includes('duration') ? 'time' : 'reps'}`,
              ),
            ),
          ),
        ),
      ),
    )
    if (!hits.length)
      out.append(
        h(
          'li',
          { className: 'grey py-4' },
          S.user ? 'No exercise found.' : 'Not in the sample list. Connect Hevy to search all exercises.',
        ),
      )
  }
  const kind = h(
    'select',
    { className: 'field', 'aria-label': 'Main muscle' },
    Object.entries(NAMES).map(([k, v]) => h('option', { value: k }, v)),
  )
  kind.value = muscle in NAMES ? muscle : 'abdominals'
  const err = h('p', { className: 'red mt-2', role: 'alert' })
  const make =
    S.user &&
    h(
      'details',
      { className: 'mt-4' },
      h('summary', { className: 'blue cursor-pointer py-2' }, 'Create a new timed exercise'),
      h(
        'div',
        { className: 'mt-2 flex gap-2' },
        kind,
        btn(
          'Create',
          async ev => {
            const title = input.value.trim() || name || 'New exercise'
            ev.target.disabled = true
            try {
              const e = await post('/api/exercises', { title, muscle: kind.value })
              S.list.push(e)
              choose(e)
            } catch (x) {
              err.textContent = x.message
              ev.target.disabled = false
            }
          },
          'btn',
        ),
      ),
      err,
    )
  const s = sheet(title, [input, out, make], { under, tall: !under })
  draw()
}
export { setPick }
