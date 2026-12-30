// The 3D body. Same idea as body.js, but it turns.
//   const fig = await createFigure(host, { onpick })
//   fig.set({ chest: 1 }, show)   muscles to 0..1. show turns the body so that they are seen
//   fig.at(muscle)                middle of a muscle in canvas CSS pixels, or null when it faces away
//   fig.spin()                    turn slowly until someone touches it
//   fig.destroy()
// Throws when WebGL is missing, so the app can keep its flat drawing.
import * as T from './three.js'

const REST = '#56565c',
  SKIN = '#232327',
  LIT = '#2f86f6',
  TURN = 720,
  FADE = 260,
  FOV = 14
const smooth = t => t * t * (3 - 2 * t),
  out = t => 1 - (1 - t) ** 4,
  near = a => Math.atan2(Math.sin(a), Math.cos(a))
const file = n => new URL(n, import.meta.url).href

let data // read once, used by every visit
const load = () =>
  (data ||= Promise.all([
    fetch(file('body-model.json')).then(r => {
      if (!r.ok) throw new Error('body model: ' + r.status)
      return r.json()
    }),
    new Promise((ok, no) => {
      const i = new Image()
      i.onload = () => ok(i)
      i.onerror = () => no(new Error('body map'))
      i.src = file('body-map.png')
    }),
  ]).catch(e => {
    data = null
    throw e
  }))
const bytes = (s, Type) => {
  const b = atob(s),
    u = new Uint8Array(b.length)
  for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i)
  return new Type(u.buffer)
}

export async function createFigure(host, { onpick } = {}) {
  const canvas = document.createElement('canvas')
  canvas.style.cssText =
    'display:block;width:100%;height:100%;touch-action:pan-y;outline:0;cursor:grab;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none'
  canvas.setAttribute('aria-hidden', 'true')
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true })
  if (!gl) throw new Error('WebGL is not available')
  const [d, image] = await load(),
    n = d.n,
    keys = d.keys,
    [X0, X1, Y0, Y1] = d.window

  const pos = new Float32Array(n * 3),
    q = bytes(d.position, Uint16Array)
  for (let i = 0; i < pos.length; i++) pos[i] = d.lo[i % 3] + (q[i] / 65535) * (d.hi[i % 3] - d.lo[i % 3])
  const nor = bytes(d.normal, Int8Array),
    side = bytes(d.side, Int8Array),
    own = bytes(d.muscle, Uint8Array)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(pos, 3))
  geo.setAttribute(
    'normal',
    new T.BufferAttribute(
      Float32Array.from(nor, v => v / 127),
      3,
    ),
  )
  geo.setAttribute(
    'side',
    new T.BufferAttribute(
      Float32Array.from(side, v => v / 127),
      1,
    ),
  )
  geo.setAttribute(
    'ao',
    new T.BufferAttribute(
      Float32Array.from(bytes(d.ao, Uint8Array), v => v / 255),
      1,
    ),
  )
  geo.setIndex(new T.BufferAttribute(bytes(d.index, Uint16Array), 1))

  const map = new T.Texture(image)
  map.flipY = false
  map.generateMipmaps = false
  map.minFilter = map.magFilter = 1006
  map.needsUpdate = true
  const level = new Float32Array(17),
    goal = new Float32Array(17),
    start = new Float32Array(17)
  const uni = {
    map2: { value: map },
    level: { value: level },
    box: { value: [X0, X1, Y0, Y1] },
    rest: { value: new T.Color(REST) },
    skin: { value: new T.Color(SKIN) },
    lit: { value: new T.Color(LIT) },
  }
  const mat = new T.MeshStandardMaterial({ roughness: 0.54, metalness: 0 })
  // Colour and the fine grooves come from the map, so edges stay crisp at any size.
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, uni)
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
      attribute float side; attribute float ao; varying float vSide, vAo; varying vec3 vRest, vX, vY;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      vSide = side; vAo = ao; vRest = position; vX = normalMatrix * vec3(1., 0., 0.); vY = normalMatrix * vec3(0., 1., 0.);`,
      )
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
      uniform sampler2D map2; uniform float level[17]; uniform float box[4]; uniform vec3 rest, skin, lit; varying float vSide, vAo; varying vec3 vRest, vX, vY;
      vec2 spot(vec2 p, float back) { return vec2(clamp((p.x - box[0]) / (box[1] - box[0]), .002, .998) * .5 + back * .5, (box[3] - p.y) / (box[3] - box[2])); }
      float edge(vec2 p, float back) { return texture2D(map2, spot(p, back)).g * ${d.reach}; }
      int piece(vec2 p, float back) { ivec2 z = textureSize(map2, 0); return int(texelFetch(map2, ivec2(spot(p, back) * vec2(z)), 0).r * 17. + .5); }
      float lift(float e) { float t = clamp(e / .13, 0., 1.); return t * (2. - t); }`,
      )
      .replace(
        '#include <color_fragment>',
        `
      vec2 at = vec2(abs(vRest.x), vRest.y); float back = step(vSide, 0.), flank = abs(vSide);
      int mine = piece(at, back), other = piece(at, 1. - back);
      float e = edge(at, back); if (mine == other) e = mix((e + edge(at, 1. - back)) * .5, e, smoothstep(0., .3, flank)); else if (mine > 0) e = min(e, flank * .7);
      float wide = max(fwidth(vRest.y), fwidth(vRest.x)) * .8, flesh = smoothstep(.002 - wide, .02 + wide, e) * float(mine > 0), on = level[mine];
      vec3 tone = mix(rest, lit, on); diffuseColor.rgb = mix(skin, tone, flesh) * mix(.35, 1., smoothstep(.1, .95, vAo));`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `
      float s2 = .02; vec2 slope = vec2(lift(edge(at + vec2(s2, 0.), back)) - lift(edge(at - vec2(s2, 0.), back)), lift(edge(at + vec2(0., s2), back)) - lift(edge(at - vec2(0., s2), back))) / (2. * s2);
      slope *= .042 * smoothstep(.12, .5, flank); slope.x *= sign(vRest.x);
      vec3 dent = vX * slope.x + vY * slope.y; normal = normalize(normal - (dent - normal * dot(dent, normal)));`,
      )
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += lit * on * flesh * .1;`)
  }

  const renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true })
  renderer.setClearColor(0, 0)
  renderer.outputColorSpace = T.SRGBColorSpace
  renderer.toneMapping = T.NoToneMapping
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(FOV, 1, 10, 200),
    spin = new T.Group(),
    mesh = new T.Mesh(geo, mat)
  const lo = d.lo,
    hi = d.hi,
    mid = (lo[1] + hi[1]) / 2,
    tall = hi[1] - lo[1],
    broad = hi[0] - lo[0]
  mesh.position.set(0, -mid, -0.35)
  spin.add(mesh)
  scene.add(spin)
  scene.add(new T.HemisphereLight('#dfe6f2', '#1a1a20', 1.15))
  for (const [c, i, x, y, z] of [
    ['#ffffff', 2.5, -7, 11, 10],
    ['#c9dcff', 0.9, 10, 3, 7],
    ['#9fc4ff', 2.2, 9, 7, -10],
    ['#9fc4ff', 1.5, -10, 5, -9],
  ]) {
    const l = new T.DirectionalLight(c, i)
    l.position.set(x, y, z)
    scene.add(l)
  }

  // A soft shadow and a faint ring keep the feet on the ground.
  const c2 = document.createElement('canvas'),
    g2 = c2.getContext('2d')
  c2.width = c2.height = 256
  const glow = g2.createRadialGradient(128, 128, 0, 128, 128, 128)
  for (const [at, a] of [
    [0, 0.3],
    [0.45, 0.17],
    [0.8, 0.04],
    [1, 0],
  ])
    glow.addColorStop(at, `rgba(150,165,190,${a})`)
  g2.fillStyle = glow
  g2.fillRect(0, 0, 256, 256)
  const floorMap = new T.CanvasTexture(c2),
    floor = new T.Mesh(
      new T.BoxGeometry(8.4, 0.001, 5.6),
      new T.MeshBasicMaterial({ map: floorMap, transparent: true, depthWrite: false }),
    )
  floor.position.y = lo[1] - mid - 0.02
  floor.renderOrder = -1
  scene.add(floor)

  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  let yaw = 0,
    from = 0,
    to = 0,
    t0 = -1e9,
    f0 = -1e9,
    speed = 0,
    last = 0,
    frame = 0,
    gone = false,
    tour = false,
    pace = 0,
    rest = 0,
    W = 0,
    H = 0
  function draw(t) {
    frame = 0
    if (gone || !W) return
    const dt = Math.min(50, t - last)
    last = t
    const a = Math.min(1, (t - t0) / TURN),
      b = Math.min(1, (t - f0) / FADE)
    if (a < 1) yaw = from + (to - from) * out(a)
    else if (t0 > 0) {
      yaw = to
      t0 = -1e9
    }
    if (!drag && Math.abs(speed) > 0.00002) {
      yaw += speed * dt
      speed *= Math.exp(-dt / 260)
    } else if (!drag) speed = 0
    // Once around in about 50 seconds. A touch stops it, and a few seconds later it goes on.
    if (tour && !calm.matches) {
      pace += ((a >= 1 && !drag && !speed && t > rest ? 1 : 0) - pace) * (1 - Math.exp(-dt / 500))
      yaw += 0.000126 * pace * dt
    }
    for (let i = 0; i < 17; i++) level[i] = start[i] + (goal[i] - start[i]) * smooth(b)
    spin.rotation.y = yaw
    renderer.render(scene, camera)
    if ((a < 1 && t0 > 0) || b < 1 || speed || (tour && !calm.matches && !document.hidden)) wake()
  }
  const wake = () => {
    if (!frame && !gone) frame = requestAnimationFrame(draw)
  }
  function size() {
    const r = host.getBoundingClientRect()
    if (!r.width || !r.height) return
    W = host.clientWidth
    H = host.clientHeight
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2.5))
    renderer.setSize(W, H, false)
    camera.aspect = W / H
    const need = Math.max(tall * 1.035, (broad * 1.06) / camera.aspect)
    camera.position.set(0, 0.4, need / 2 / Math.tan((FOV * Math.PI) / 360) + 1.2)
    camera.lookAt(0, 0, 0)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    wake()
  }

  // Straight from the front or straight from behind, whichever shows the chosen muscles better.
  const VIEWS = [0, Math.PI]
  function best() {
    if (!goal.some(v => v)) return yaw
    const sum = VIEWS.map(v => {
      const x = -Math.sin(v),
        z = Math.cos(v)
      let s = 0
      for (let i = 0; i < n; i += 3)
        if (goal[own[i]]) s += goal[own[i]] * Math.max(0, (nor[i * 3] * x + nor[i * 3 + 2] * z) / 127) ** 2
      return s
    })
    return yaw + near(VIEWS[sum[0] * 1.3 >= sum[1] ? 0 : 1] - yaw)
  }
  function set(levels = {}, show = false) {
    start.set(level)
    keys.forEach((k, i) => {
      goal[i] = i ? Math.min(1, levels[k] || 0) : 0
    })
    f0 = calm.matches ? -1e9 : performance.now()
    if (show) {
      const g = best()
      speed = 0
      if (calm.matches) yaw = g
      else if (Math.abs(g - yaw) > 0.02) {
        from = yaw
        to = g
        t0 = performance.now()
      }
    }
    wake()
  }

  // Fingers are wide and forearms are narrow, so a near miss counts for the closest muscle.
  const ray = new T.Raycaster(),
    v = new T.Vector3()
  function seen(i) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw)
    return nor[i * 3 + 2] * c - nor[i * 3] * s > 12
  }
  function screen(i) {
    v.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2])
    mesh.localToWorld(v).project(camera)
    return [((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H]
  }
  const settle = () => {
    spin.rotation.y = yaw
    scene.updateMatrixWorld()
  }
  function pick(x, y) {
    settle()
    ray.setFromCamera(new T.Vector2((x / W) * 2 - 1, 1 - (y / H) * 2), camera)
    const hit = ray.intersectObject(mesh, false)[0]
    if (hit) {
      const p = mesh.worldToLocal(hit.point.clone())
      let m = 0,
        g = 1e9
      for (const i of [hit.face.a, hit.face.b, hit.face.c]) {
        const e = (pos[i * 3] - p.x) ** 2 + (pos[i * 3 + 1] - p.y) ** 2 + (pos[i * 3 + 2] - p.z) ** 2
        if (own[i] && e < g) {
          g = e
          m = own[i]
        }
      }
      if (m) return keys[m]
    }
    let m = 0,
      g = 22
    for (let i = 0; i < n; i += 2)
      if (own[i] && seen(i)) {
        const [a, b] = screen(i),
          e = Math.hypot(a - x, b - y)
        if (e < g) {
          g = e
          m = own[i]
        }
      }
    return m ? keys[m] : null
  }
  function at(key) {
    const k = keys.indexOf(key)
    let bx = null,
      g = -1
    settle()
    for (let i = 0; i < n; i += 2)
      if (own[i] === k && seen(i)) {
        const [x, y] = screen(i)
        if (keys.indexOf(pick(x, y)) !== k) continue
        const f = nor[i * 3 + 2] * Math.cos(yaw) - nor[i * 3] * Math.sin(yaw)
        if (f > g) {
          g = f
          bx = [x, y]
        }
      }
    return bx
  }

  let drag = null
  const down = e => {
    if (e.button) return
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, last: e.clientX, t: performance.now(), moved: false }
    speed = 0
  }
  const move = e => {
    if (!drag || drag.id !== e.pointerId) return
    if (!drag.moved) {
      if (Math.abs(e.clientX - drag.x) < 7) return
      drag.moved = true
      drag.last = e.clientX
      t0 = -1e9
      canvas.setPointerCapture?.(e.pointerId)
      canvas.style.cursor = 'grabbing'
    }
    const now = performance.now(),
      dx = ((e.clientX - drag.last) * 2.6) / Math.max(240, Math.min(W, 420))
    yaw += dx
    speed = speed * 0.6 + (dx / Math.max(8, now - drag.t)) * 0.4
    drag.last = e.clientX
    drag.t = now
    wake()
  }
  const up = e => {
    if (!drag || drag.id !== e.pointerId) return
    const { moved, x, y, t } = drag
    drag = null
    rest = performance.now() + 4000
    canvas.style.cursor = 'grab'
    if (moved) {
      if (performance.now() - t > 80 || calm.matches) speed = 0
      last = performance.now()
      return wake()
    }
    speed = 0
    if (e.type === 'pointerup' && Math.hypot(e.clientX - x, e.clientY - y) < 12) {
      const r = canvas.getBoundingClientRect(),
        m = pick(((e.clientX - r.left) * W) / r.width, ((e.clientY - r.top) * H) / r.height)
      if (m) onpick?.(m)
    }
  }
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('pointercancel', up)

  const watch = new ResizeObserver(size)
  watch.observe(host)
  // Phones may drop the drawing surface in the background. three.js restores it, then we draw again.
  canvas.addEventListener('webglcontextrestored', wake)
  const awake = () => {
    if (!document.hidden) wake()
  }
  document.addEventListener('visibilitychange', awake)
  host.append(canvas)
  size()
  return {
    canvas,
    set,
    at,
    pick,
    get yaw() {
      return yaw
    },
    spin() {
      tour = true
      wake()
    },
    face(a) {
      yaw = a
      t0 = -1e9
      speed = 0
      wake()
    },
    destroy() {
      gone = true
      cancelAnimationFrame(frame)
      watch.disconnect()
      document.removeEventListener('visibilitychange', awake)
      geo.dispose()
      mat.dispose()
      floor.geometry.dispose()
      floor.material.dispose()
      floorMap.dispose()
      map.dispose()
      renderer.dispose()
      renderer.forceContextLoss?.()
      canvas.remove()
    },
  }
}
