// Keeps the app itself for places without a connection. The network always comes first, and nothing from Hevy is kept here.
const NAME = 'press-play'
const FILES = [
  '/',
  'style.css',
  'inter.woff2',
  'icon.svg',
  'muscles.webp',
  'app.js',
  'body.js',
  'figure.js',
  'icons.js',
  'lib.js',
  'live.js',
  'make.js',
  'parts.js',
  'plan.js',
  'players.js',
  'pool.js',
  'room.js',
  'sample.js',
  'sound.js',
  'state.js',
  'three.js',
  'ui.js',
  'videos.js',
  'body-map.png',
  'body-model.json',
  'room-model.json',
]
self.addEventListener('install', e => {
  self.skipWaiting()
  e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES)))
})
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin || /^\/(api|login|oauth)/.test(url.pathname)) return
  const key = e.request.mode === 'navigate' && url.pathname === '/' ? '/' : e.request
  e.respondWith(
    fetch(e.request)
      .then(r => {
        if (r.ok) {
          const copy = r.clone()
          e.waitUntil(caches.open(NAME).then(c => c.put(key, copy)))
        }
        return r
      })
      .catch(async x => {
        const hit = await caches.match(key)
        if (hit) return hit
        throw x
      }),
  )
})
