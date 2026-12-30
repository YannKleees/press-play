import { icon } from './icons.js'

export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null) continue
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else if (k in el && k !== 'list') el[k] = v
    else el.setAttribute(k, v)
  }
  el.append(...kids.flat().filter(x => x !== null && x !== undefined && x !== false && x !== ''))
  return el
}
export const btn = (label, onclick, className = 'btn') => h('button', { type: 'button', className, onclick }, label)
export const tool = (name, label, onclick, className = 'tool') =>
  h('button', { type: 'button', className, 'aria-label': label, onclick }, icon(name))
export const calm = matchMedia('(prefers-reduced-motion: reduce)')
const EASE = 'cubic-bezier(.32,.72,0,1)'
const slide = (el, from, to, ms = 320) =>
  el.animate([{ transform: `translateY(${from})` }, { transform: `translateY(${to})` }], {
    duration: calm.matches ? 0 : ms,
    easing: EASE,
    fill: 'forwards',
  }).finished

// A bottom sheet that follows the finger. `under` keeps it below an element, because nothing may cover a YouTube player.
export function sheet(title, kids, { onclose, under, tall } = {}) {
  const box = h('dialog', { className: `sheet${tall ? ' tall' : ''}${under ? ' clear' : ''}`, 'aria-label': title })
  const grab = h(
    'div',
    { className: 'grab' },
    h('i', {}),
    h(
      'div',
      { className: 'flex items-center justify-between' },
      h('h2', { className: 'h2' }, title),
      tool('x', 'Close', () => close()),
    ),
  )
  const inner = h('div', { className: 'sheet-body' }, kids)
  let shut = false
  async function close() {
    if (shut) return
    shut = true
    onclose?.()
    box.classList.add('closing')
    await slide(box, getComputedStyle(box).translate === 'none' ? `${box.dy || 0}px` : '0', '100%', 240).catch(() => {})
    box.close()
    box.remove()
  }
  box.append(grab, inner)
  if (under) box.style.maxHeight = `${Math.max(260, innerHeight - under.getBoundingClientRect().bottom - 8)}px`
  box.addEventListener('cancel', e => {
    e.preventDefault()
    close()
  })
  box.addEventListener('click', e => {
    if (e.target === box && e.clientY < box.getBoundingClientRect().top) close()
  })
  grab.addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return
    const y = e.clientY,
      t = e.timeStamp
    grab.setPointerCapture(e.pointerId)
    box.getAnimations().forEach(a => a.cancel())
    const move = ev => {
      box.dy = Math.max(0, ev.clientY - y)
      box.style.transform = `translateY(${box.dy}px)`
    }
    const up = ev => {
      grab.removeEventListener('pointermove', move)
      box.style.transform = ''
      if (box.dy > 80 || box.dy / Math.max(1, ev.timeStamp - t) > 0.5) close()
      else if (box.dy) {
        slide(box, `${box.dy}px`, '0', 200).then(() => box.getAnimations().forEach(a => a.cancel()))
        box.dy = 0
      }
    }
    grab.addEventListener('pointermove', move)
    grab.addEventListener('pointerup', up, { once: true })
    grab.addEventListener('pointercancel', up, { once: true })
  })
  document.body.append(box)
  box.tabIndex = -1
  box.showModal()
  box.focus()
  slide(box, '100%', '0')
    .then(() => box.getAnimations().forEach(a => a.cancel()))
    .catch(() => {})
  return { close, inner }
}

export const menu = (title, rows, opt) => {
  let used = false
  const s = sheet(
    title,
    h(
      'ul',
      {},
      rows.filter(Boolean).map(([name, label, act, cls = '']) =>
        h(
          'li',
          {},
          h(
            'button',
            {
              type: 'button',
              className: `line ${cls}`,
              onclick() {
                if (used) return
                used = true
                s.close()
                act()
              },
            },
            icon(name),
            label,
          ),
        ),
      ),
    ),
    opt,
  )
  return s
}

let last
export function toast(text) {
  last?.remove()
  last = h('p', { className: 'toast', role: 'status' }, text)
  document.body.append(last)
  const el = last
  setTimeout(() => el.remove(), 3500)
}

// Moves rows by their handle, with a finger or the arrow keys.
export function sortable(list, onmove) {
  const move = (row, step) => {
    const other = step < 0 ? row.previousElementSibling : row.nextElementSibling
    if (!other) return 0
    const size = other.offsetHeight
    if (step < 0) other.before(row)
    else other.after(row)
    other.animate([{ transform: `translateY(${step < 0 ? -size : size}px)` }, { transform: 'none' }], {
      duration: calm.matches ? 0 : 180,
      easing: EASE,
    })
    return size
  }
  const order = () => onmove([...list.children].map(x => +x.dataset.i))
  list.addEventListener('keydown', e => {
    const g = e.target.closest('.handle'),
      step = { ArrowUp: -1, ArrowDown: 1 }[e.key]
    if (!g || !step) return
    e.preventDefault()
    move(g.closest('li'), step)
    g.focus()
    order()
  })
  list.addEventListener('pointerdown', e => {
    const g = e.target.closest('.handle')
    if (!g) return
    const row = g.closest('li')
    let y = e.clientY
    g.setPointerCapture(e.pointerId)
    row.classList.add('lifted')
    const drag = ev => {
      let d = ev.clientY - y
      const near = d < 0 ? row.previousElementSibling : row.nextElementSibling
      if (near && Math.abs(d) > near.offsetHeight / 2) {
        const step = Math.sign(d)
        y += step * move(row, step)
        g.setPointerCapture(e.pointerId)
        d = ev.clientY - y
      }
      row.style.transform = `translateY(${d}px)`
    }
    const drop = () => {
      g.removeEventListener('pointermove', drag)
      row.classList.remove('lifted')
      row.style.transform = ''
      order()
    }
    g.addEventListener('pointermove', drag)
    g.addEventListener('lostpointercapture', drop, { once: true })
  })
}
