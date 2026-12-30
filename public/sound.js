// Short, soft tones made on the phone, so there is nothing to load. Each one means one thing, and page changes stay silent.
import { S } from './state.js'

let ctx = null,
  out = null
// Browsers allow sound only after a touch, and an iPhone may put it to sleep again after a call or a lock.
// "playback" also sounds when the phone is on silent, but it stops the music of other apps. So it is a choice.
export function kind() {
  if (navigator.audioSession) navigator.audioSession.type = S.loud ? 'playback' : 'transient'
}
function unlock() {
  const Ctx = window.AudioContext || window.webkitAudioContext
  if (!Ctx || !S.sound) return
  if (!ctx || ctx.state === 'closed') {
    kind()
    ctx = new Ctx()
    out = chain(ctx)
    // The first sound inside a touch opens the speaker for all later ones.
    const n = ctx.createBufferSource()
    n.buffer = ctx.createBuffer(1, 1, 22050)
    n.connect(ctx.destination)
    n.start(0)
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {})
}
for (const t of ['touchend', 'pointerup', 'click', 'keydown'])
  addEventListener(t, unlock, { capture: true, passive: true })

function chain(c) {
  const low = c.createBiquadFilter(),
    soft = c.createDynamicsCompressor(),
    gain = c.createGain()
  low.type = 'lowpass'
  low.frequency.value = 4200
  gain.gain.value = 0.9
  low.connect(soft).connect(gain).connect(c.destination)
  return low
}
// frequency, start, length, loudness
const TONES = {
  on: [
    [587, 0, 0.07, 0.07],
    [880, 0.05, 0.12, 0.07],
  ],
  off: [
    [587, 0, 0.07, 0.06],
    [440, 0.05, 0.11, 0.05],
  ],
  pick: [[740, 0, 0.07, 0.08]],
  start: [
    [392, 0, 0.16, 0.11],
    [587, 0.1, 0.26, 0.12],
  ],
  done: [
    [784, 0, 0.1, 0.13],
    [1175, 0.07, 0.28, 0.13],
  ],
  tick: [[880, 0, 0.14, 0.3]],
  go: [
    [659, 0, 0.16, 0.3],
    [988, 0.12, 0.4, 0.34],
  ],
  end: [
    [988, 0, 0.15, 0.32],
    [988, 0.17, 0.15, 0.32],
    [1319, 0.34, 0.6, 0.36],
  ],
  finish: [
    [523, 0, 0.2, 0.12],
    [659, 0.11, 0.2, 0.12],
    [784, 0.22, 0.22, 0.13],
    [1047, 0.34, 0.7, 0.15],
  ],
}
export function ring(c, to, name, at = c.currentTime + 0.005) {
  for (const [f, t, len, vol] of TONES[name])
    for (const [k, part] of [
      [1, 1],
      [2, 0.18],
      [3, 0.05],
    ]) {
      const o = c.createOscillator(),
        g = c.createGain()
      o.frequency.value = f * k
      g.gain.setValueAtTime(0, at + t)
      g.gain.linearRampToValueAtTime(vol * part, at + t + 0.006)
      g.gain.exponentialRampToValueAtTime(0.0001, at + t + len / k ** 0.5)
      o.connect(g).connect(to)
      o.start(at + t)
      o.stop(at + t + len + 0.02)
    }
}
export function sfx(name) {
  if (!name || !S.sound) return
  unlock()
  if (!ctx) return
  if (ctx.state === 'running') return ring(ctx, out, name)
  // The speaker is still opening: the tone follows, unless that took too long to make sense.
  const asked = performance.now()
  ctx
    .resume()
    .then(() => {
      if (performance.now() - asked < 600) ring(ctx, out, name)
    })
    .catch(() => {})
}
export { TONES, chain }
