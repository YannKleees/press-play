// The gym room. Every item has a spot on the tray. Tapping a spot puts the item there or takes it away.
//
//   const room = await createRoom(host, { on: { bench: true }, names: { bench: 'Bench' }, onToggle, onSwipe })
//   room.set(key, bool)    put one item in or take it out
//   room.all({key: bool})  the same for many, one after another
//   room.pick(x, y)        spot under a point in canvas CSS pixels, or null
//   room.at(key)           middle of a spot in canvas CSS pixels
//   room.destroy()
//
// Throws when WebGL is missing, so the app can show its plain list instead.
// Nothing here fetches data: or blob: URLs, so a strict content security policy is fine.
import * as T from './three.js'

const LOOK = { body: '#dedee3', accent: '#3f95ff', dark: '#4d4d55', steel: '#c9c9d2' }
const FEEL = { body: [0.5, 0, 0.1], accent: [0.55, 0, 0.06], dark: [0.55, 0, 0.22], steel: [0.28, 0.9, 1.15] } // roughness, metalness, reflections
const TRAY = '#0c0c0e',
  SPOT = '#37373b'
const IN = 460,
  OUT = 200,
  STAGGER = 45,
  MAX_YAW = (16 * Math.PI) / 180,
  FOV = 18

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const easeOut = t => 1 - (1 - t) ** 3
const settle = t => {
  const c = 1.5,
    u = t - 1
  return 1 + (c + 1) * u * u * u + c * u * u
} // slight overshoot

async function loadModel() {
  const res = await fetch(new URL('room-model.json', import.meta.url))
  if (!res.ok) throw new Error('room model: ' + res.status)
  const doc = await res.json()
  const b64 = doc.buffers[0].uri
  const raw = atob(b64.slice(b64.indexOf(',') + 1))
  const bin = new Uint8Array((raw.length + 3) & ~3)
  for (let i = 0; i < raw.length; i++) bin[i] = raw.charCodeAt(i)
  // hand the loader a binary container, so it never has to fetch the embedded data
  const extras = doc.scenes[0].extras
  delete doc.buffers[0].uri
  doc.buffers[0].byteLength = bin.length
  let text = JSON.stringify(doc)
  text += ' '.repeat(-new TextEncoder().encode(text).length & 3)
  const js = new TextEncoder().encode(text)
  const glb = new ArrayBuffer(28 + js.length + bin.length),
    d = new DataView(glb),
    u = new Uint8Array(glb)
  ;[0x46546c67, 2, glb.byteLength, js.length, 0x4e4f534a].forEach((n, i) => d.setUint32(i * 4, n, true))
  u.set(js, 20)
  d.setUint32(20 + js.length, bin.length, true)
  d.setUint32(24 + js.length, 0x004e4942, true)
  u.set(bin, 28 + js.length)
  const gltf = await new Promise((ok, no) => new T.GLTFLoader().parse(glb, '', ok, no))
  return { root: gltf.scene, extras }
}

function roundRect(P, w, h, r) {
  const x = w / 2,
    y = h / 2
  P.moveTo(-x + r, -y)
  P.lineTo(x - r, -y)
  P.absarc(x - r, -y + r, r, -Math.PI / 2, 0)
  P.lineTo(x, y - r)
  P.absarc(x - r, y - r, r, 0, Math.PI / 2)
  P.lineTo(-x + r, y)
  P.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI)
  P.lineTo(-x, -y + r)
  P.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5)
  return P
}

// Two or three columns, tall things at the back and low ones in front.
function pack(root, keys, W, gap, edge, cols) {
  const all = keys
    .map(k => {
      const u = root.getObjectByName(k).userData
      return { k, w: u.max[0] - u.min[0], d: u.spot[3], tall: u.max[1] }
    })
    .sort((a, b) => b.tall - a.tall)
  const rows = [],
    wide = i => i.w > 1.45
  while (all.length) {
    // The tallest one left, and the tallest that still fit beside it.
    const row = [all.shift()]
    while (row.length < cols) {
      const n = all.findIndex(
        b => row.filter(wide).length + wide(b) < cols && row.reduce((t, i) => t + i.w + 0.2, b.w) < W,
      )
      if (n < 0) break
      row.push(all.splice(n, 1)[0])
    }
    rows.push(row)
  }
  rows.forEach((r, i) => {
    if (r.length > 1 && (i % 2 ? r[0].w < r[1].w : r[0].w > r[1].w)) r.reverse()
  })
  const spots = {},
    inner = W - edge * 2
  let y = edge
  rows.forEach((row, n) => {
    // A tall machine in front hides what is behind it, so the row behind gets more room.
    const front = Math.max(0, ...(rows[n + 1] || []).map(i => i.tall))
    const h = Math.max(...row.map(i => i.d)) + Math.min(0.5, Math.max(0, front - 0.6) * 0.34),
      free = inner - gap * (row.length - 1),
      sum = row.reduce((a, i) => a + i.w + 0.3, 0)
    let x = edge
    for (const i of row) {
      const w = (free * (i.w + 0.3)) / sum
      spots[i.k] = { x: x + w / 2, y: y + h / 2, w, h }
      x += w + gap
    }
    y += h + gap
  })
  return { spots, depth: y - gap + edge }
}

export async function createRoom(host, { on = {}, names = {}, onToggle, onSwipe } = {}) {
  const canvas = document.createElement('canvas')
  canvas.style.cssText =
    'display:block;width:100%;height:100%;touch-action:pan-y;outline:0;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none'
  canvas.setAttribute('aria-hidden', 'true')
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true })
  if (!gl) throw new Error('WebGL is not available')

  const model = await loadModel()
  const renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true })
  renderer.setClearColor(0, 0)
  renderer.outputColorSpace = T.SRGBColorSpace
  renderer.toneMapping = T.NoToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.shadowMap.autoUpdate = false

  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(FOV, 1, 5, 80)
  const {
      size: [BASE, FULL],
      elev,
      light,
    } = model.extras,
    KEYS = Object.keys(names),
    GAP = 0.12,
    EDGE = 0.15
  // Two columns or three, whichever shows the machines larger on this screen.
  const wide = n => (n === 3 ? 5.7 : BASE)
  const large = n => {
    const w = host.clientWidth || 375,
      h = host.clientHeight || 480
    return Math.min(w / wide(n), h / (pack(model.root, KEYS, wide(n), GAP, EDGE, n).depth * 0.85 + 1.3))
  }
  const cols = KEYS.length > 5 && large(3) > large(2) ? 3 : 2,
    SW = wide(cols)
  const { spots, depth: SD } = pack(model.root, KEYS, SW, GAP, EDGE, cols)
  scene.add(model.root)

  const key = new T.DirectionalLight('#fffaf4', 2.3),
    mid = new T.Vector3(SW / 2, 0, -SD / 2)
  key.position
    .set(...light)
    .multiplyScalar(10)
    .add(mid)
  key.target.position.copy(mid)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  Object.assign(key.shadow.camera, { left: -5.2, right: 5.2, top: 5.2, bottom: -5.2, near: 1, far: 22 })
  key.shadow.normalBias = 0.02
  key.shadow.radius = 5
  scene.add(key, key.target, new T.HemisphereLight('#f4f6ff', '#66666d', 1.4))

  // A few bright panels in a dark hall, seen only as reflections on the metal.
  const hall = new T.Scene(),
    bake = new T.PMREMGenerator(renderer),
    panels = [
      [0, 9, 0, 9, 0.1, 5, 9],
      [-9, 4, -3, 0.1, 5, 8, 5],
      [9, 3, 4, 0.1, 4, 6, 3],
      [0, 2, 10, 12, 3, 0.1, 2],
    ].map(([x, y, z, a, b, c, i]) => {
      const m = new T.Mesh(new T.BoxGeometry(a, b, c), new T.MeshBasicMaterial({ color: new T.Color(i, i, i * 1.05) }))
      m.position.set(x, y, z)
      hall.add(m)
      return m
    })
  hall.background = new T.Color('#26262b')
  const shine = bake.fromScene(hall, 0.03)
  panels.forEach(m => {
    m.geometry.dispose()
    m.material.dispose()
  })
  bake.dispose()

  const disposables = [shine]
  const keep = o => (disposables.push(o), o)
  const tray = model.root.getObjectByName('room')
  tray.material = keep(new T.MeshStandardMaterial({ color: TRAY, roughness: 0.95, metalness: 0, dithering: true }))
  tray.receiveShadow = true

  // Flat things on the tray: the empty spot with its name, and the soft shadow under an item.
  const flat = (w, h, r, map, color, y) => {
    const g = keep(new T.ShapeGeometry(roundRect(new T.Shape(), w, h, r), 8)),
      uv = g.attributes.uv,
      p = g.attributes.position
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5)
    const m = new T.Mesh(g, keep(new T.MeshBasicMaterial({ map, color, transparent: true, depthWrite: false })))
    m.rotation.set(-Math.PI / 2, 0, Math.PI)
    m.position.y = y
    return m
  }
  const drawn = (w, h, draw) => {
    const c = document.createElement('canvas'),
      k = 200
    c.width = Math.round(w * k)
    c.height = Math.round(h * k)
    draw(c.getContext('2d'), c.width, c.height, k)
    const t = keep(new T.CanvasTexture(c))
    t.colorSpace = T.SRGBColorSpace
    t.anisotropy = renderer.capabilities.getMaxAnisotropy()
    return t
  }

  // The model holds all ten. What nobody asked for goes, and the tray gets shorter without bending its corners.
  for (const n of [...model.root.children]) if (n !== tray && !KEYS.includes(n.name)) n.visible = false
  const g0 = tray.geometry.attributes.position,
    half = -FULL / 2
  tray.updateMatrix()
  const flatPos = new Float32Array(g0.count * 3),
    w0 = new T.Vector3()
  for (let i = 0; i < g0.count; i++) {
    w0.fromBufferAttribute(g0, i).applyMatrix4(tray.matrix)
    if (w0.z < half) w0.z += FULL - SD
    if (w0.x > BASE / 2) w0.x += SW - BASE
    w0.toArray(flatPos, i * 3)
  }
  tray.geometry.setAttribute(
    'position',
    new new T.ShapeGeometry(roundRect(new T.Shape(), 1, 1, 0.1)).attributes.position.constructor(flatPos, 3),
  )
  tray.position.set(0, 0, 0)
  tray.scale.setScalar(1)
  tray.geometry.computeBoundingSphere()

  const items = {},
    solids = [],
    GHOST = new T.Color('#4b4b53')
  for (const k of KEYS) {
    const node = model.root.getObjectByName(k)
    if (!node) throw new Error('room model lacks ' + k)
    const { x, y, w, h } = spots[k],
      [ox, oy] = node.userData.spot
    node.position.x += x - ox
    node.position.z -= y - oy
    node.traverse(m => {
      if (!m.isMesh) return
      const slot = m.material.name
      m.material = keep(
        new T.MeshStandardMaterial({
          color: LOOK[slot],
          roughness: FEEL[slot][0],
          metalness: FEEL[slot][1],
          envMap: shine.texture,
          envMapIntensity: FEEL[slot][2],
          vertexColors: true,
          dithering: true,
        }),
      )
      m.castShadow = m.receiveShadow = true
      m.userData.key = k
      m.userData.own = m.material.color.clone()
      m.userData.shine = m.material.envMapIntensity
      solids.push(m)
    })
    // Drawn as a shadow of something outside the picture, because Safari has no canvas blur filter.
    const soft = drawn(w, h, (c, W, H, u) => {
      c.shadowColor = '#000'
      c.shadowBlur = 0.3 * u
      c.shadowOffsetX = W * 2
      c.fillStyle = '#000'
      c.fillRect(0.24 * u - W * 2, 0.24 * u, W - 0.48 * u, H - 0.48 * u)
    })
    const spot = new T.Group()
    const it = (items[k] = {
      k,
      node,
      meshes: solids.filter(m => m.userData.key === k),
      home: node.position.clone(),
      spot,
      x,
      y,
      w,
      h,
      t: 0,
      to: 0,
      start: 0,
      busy: false,
      press: 0,
      pad: flat(w, h, 0.2, null, SPOT, 0.004),
      soft: flat(w, h, 0.2, soft, '#ffffff', 0.006),
    })
    spot.add(it.pad, it.soft)
    spot.position.set(x, 0, -y)
    scene.add(spot)
  }

  // p runs from 0 to 1 within one change. What you do not have stands there dark, and lights up with a small hop.
  function pose(it, p) {
    const inn = it.to === 1,
      a = inn ? easeOut(p) : 1 - easeOut(p),
      s = 0.93 + 0.07 * (inn ? settle(p) : a)
    it.node.scale.setScalar(s)
    it.node.position.set(
      it.x + (it.home.x - it.x) * s,
      inn ? 0.16 * Math.sin(Math.PI * p) : 0,
      -it.y + (it.home.z + it.y) * s,
    )
    for (const m of it.meshes) {
      m.material.color.copy(GHOST).lerp(m.userData.own, a)
      m.material.envMapIntensity = m.userData.shine * a
    }
    it.t = a
    it.soft.material.opacity = 0.5
    it.pad.material.color.set(SPOT).multiplyScalar(0.62 + 0.38 * a)
  }

  // ---- camera: the whole tray, as large as the screen allows
  const target = new T.Vector3(),
    pts = [],
    v = new T.Vector3()
  for (const x of [0, SW]) for (const z of [0, -SD]) pts.push([x, -0.16, z], [x, 0, z])
  const tops = {}
  for (const k of KEYS) {
    const { min, max } = items[k].node.userData,
      p = items[k].home
    tops[k] = [min[0], max[0]].flatMap(x => [min[2], max[2]].map(z => [p.x + x, max[1], p.z + z]))
  }
  let yaw = 0,
    vel = 0,
    W = 0,
    H = 0,
    dist = 26,
    frames = 0,
    goal = null
  function aim(a) {
    const e = (elev * Math.PI) / 180
    camera.position
      .set(Math.cos(e) * Math.sin(a), Math.sin(e), -Math.cos(e) * Math.cos(a))
      .multiplyScalar(dist)
      .add(target)
    camera.lookAt(target)
    camera.updateMatrixWorld()
  }
  function frame(jump) {
    const d0 = dist,
      y0 = target.y,
      all = [...pts, ...KEYS.flatMap(k => tops[k])]
    camera.aspect = W / H
    camera.updateProjectionMatrix()
    target.set(SW / 2, 0.3, -SD / 2)
    dist = 26
    const mx = 1 - 20 / W,
      my = 1 - 12 / H
    for (let n = 0; n < 40; n++) {
      let x = 0,
        lo = 9,
        hi = -9
      aim(0)
      for (const p of all) {
        v.set(...p).project(camera)
        x = Math.max(x, Math.abs(v.x))
        lo = Math.min(lo, v.y)
        hi = Math.max(hi, v.y)
      }
      target.y += (((hi + lo) / 2) * dist * Math.tan((FOV * Math.PI) / 360)) / Math.cos((elev * Math.PI) / 180)
      dist *= Math.max(x / mx, (hi - lo) / 2 / my)
    }
    goal = [dist, target.y]
    if (!jump && !reduced.matches) {
      dist = d0
      target.y = y0
    }
  }
  function resize() {
    const w = host.clientWidth,
      h = host.clientHeight
    if (!w || !h) return
    W = w
    H = h
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2.5))
    renderer.setSize(w, h, false)
    frame(true)
    invalidate()
  }

  // ---- one frame at a time, and only while something moves
  let raf = 0,
    last = 0,
    dead = false,
    lost = false
  function invalidate() {
    if (!raf && !dead && !lost) raf = requestAnimationFrame(tick)
  }
  function tick(now) {
    raf = 0
    if (!W) return
    let more = false
    const dt = Math.min(0.034, last ? (now - last) / 1000 : 0.016)
    for (const k of KEYS) {
      const it = items[k]
      if (it.busy) {
        const p = clamp((now - it.start) / (it.to ? IN : OUT), 0, 1)
        if (now >= it.start) pose(it, p)
        it.busy = p < 1
        more = true
        renderer.shadowMap.needsUpdate = true
      }
      const press = down?.k === k && !down.far ? 1 : 0 // the spot under the finger gives way a little
      if (it.press !== press) {
        it.press += (press - it.press) * (1 - Math.exp(-dt * 28))
        if (Math.abs(press - it.press) < 0.01) it.press = press
        else more = true
        it.spot.scale.setScalar(1 - 0.04 * it.press)
        it.pad.material.color
          .set(SPOT)
          .multiplyScalar(0.62 + 0.38 * it.t)
          .lerp(white, 0.1 * it.press)
      }
    }
    if (!drag && (yaw || vel)) {
      // critically damped spring back to the front
      const w = 11
      vel += (-2 * w * vel - w * w * yaw) * dt
      yaw = clamp(yaw + vel * dt, -MAX_YAW, MAX_YAW)
      if (Math.abs(yaw) < 0.0004 && Math.abs(vel) < 0.002) yaw = vel = 0
      else more = true
    }
    if (goal && (dist !== goal[0] || target.y !== goal[1])) {
      const f = 1 - Math.exp(-dt * 9)
      dist += (goal[0] - dist) * f
      target.y += (goal[1] - target.y) * f
      if (Math.abs(goal[0] - dist) < 0.01) [dist, target.y] = goal
      else more = true
    }
    aim(yaw)
    renderer.render(scene, camera)
    frames++
    last = more ? now : 0
    if (more) invalidate()
  }
  const white = new T.Color('#ffffff')

  function change(k, val, delay = 0) {
    const it = items[k]
    if (!it || it.to === (val ? 1 : 0)) return
    it.to = val ? 1 : 0
    if (W) frame(false)
    if (reduced.matches) {
      it.busy = false
      pose(it, 1)
      renderer.shadowMap.needsUpdate = true
    } else {
      it.start = performance.now() + delay
      it.busy = true
    }
    invalidate()
  }

  // ---- taps: the thing you see first, then the spot on the floor
  const ray = new T.Raycaster(),
    ndc = new T.Vector2()
  function pick(x, y) {
    aim(yaw)
    ray.setFromCamera(ndc.set((x / W) * 2 - 1, 1 - (y / H) * 2), camera)
    const o = ray.ray.origin,
      d = ray.ray.direction,
      s = -o.y / d.y,
      fx = o.x + d.x * s,
      fy = -(o.z + d.z * s)
    const near = KEYS.map(k => {
      const i = items[k]
      return [k, Math.max(Math.abs(fx - i.x) - i.w / 2, Math.abs(fy - i.y) - i.h / 2)]
    }).sort((a, b) => a[1] - b[1])[0]
    const hit = ray.intersectObjects(solids, false)[0]
    if (hit) return hit.object.userData.key
    return near[1] < 0.25 ? near[0] : null
  }

  // ---- pointer: a sideways drag turns the tray, a long one changes the place
  let drag = null,
    down = null
  const at = e => {
    const r = canvas.getBoundingClientRect()
    return pick(((e.clientX - r.left) * W) / r.width, ((e.clientY - r.top) * H) / r.height)
  }
  const pd = e => {
    if (!e.isPrimary || e.button) return
    down = { id: e.pointerId, x: e.clientX, y: e.clientY, far: false, k: at(e) }
    invalidate()
  }
  const pm = e => {
    if (!down || e.pointerId !== down.id) return
    const dx = e.clientX - down.x,
      dy = e.clientY - down.y
    if (!down.far && Math.hypot(dx, dy) >= 8) {
      down.far = true
      if (Math.abs(dx) >= Math.abs(dy)) {
        drag = { yaw }
        vel = 0
        try {
          canvas.setPointerCapture(e.pointerId)
        } catch {}
      }
    }
    if (drag && !reduced.matches) yaw = MAX_YAW * Math.tanh((drag.yaw + dx * 0.003) / MAX_YAW)
    invalidate()
  }
  const pu = e => {
    if (!down || e.pointerId !== down.id) return
    const { k, far, x } = down,
      dx = e.clientX - x,
      swiped = drag && Math.abs(dx) > 70
    drag = down = null
    invalidate()
    if (e.type !== 'pointerup') return
    if (!far && k) onToggle?.(k)
    else if (swiped) onSwipe?.(dx < 0 ? 1 : -1)
  }
  const onLost = e => {
    e.preventDefault()
    lost = true
    cancelAnimationFrame(raf)
    raf = 0
  }
  const onBack = () => {
    lost = false
    renderer.shadowMap.needsUpdate = true
    invalidate()
  }
  const events = [
    ['pointerdown', pd],
    ['pointermove', pm],
    ['pointerup', pu],
    ['pointercancel', pu],
    ['webglcontextlost', onLost],
    ['webglcontextrestored', onBack],
  ]
  for (const [n, f] of events) canvas.addEventListener(n, f)

  for (const k of KEYS) {
    const it = items[k]
    it.to = on[k] ? 1 : 0
    pose(it, 1)
  }
  renderer.shadowMap.needsUpdate = true
  host.appendChild(canvas)
  const ro = new ResizeObserver(resize)
  ro.observe(host)
  resize()

  return {
    set: (k, val) => change(k, val),
    all(obj) {
      let n = 0
      for (const k of KEYS) if (k in obj && items[k].to !== (obj[k] ? 1 : 0)) change(k, obj[k], n++ * STAGGER)
    },
    pick,
    at(k) {
      aim(yaw)
      v.set(items[k].x, 0, -items[k].y).project(camera)
      return [((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H]
    },
    get frames() {
      return frames
    },
    destroy() {
      dead = true
      cancelAnimationFrame(raf)
      ro.disconnect()
      for (const [n, f] of events) canvas.removeEventListener(n, f)
      model.root.traverse(o => o.geometry && o.geometry.dispose())
      disposables.forEach(d => d.dispose())
      key.shadow.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
    },
  }
}
