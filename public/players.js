// Both players share the same small interface: time, len, playing, rate, play, pause, seek, close.
export function timer(at = 0) {
  let base = at,
    since = null
  const time = () => base + (since === null ? 0 : (performance.now() - since) / 1000)
  return {
    time,
    len: () => 0,
    rate: () => 1,
    playing: () => since !== null,
    play() {
      if (since === null) since = performance.now()
    },
    pause() {
      base = time()
      since = null
    },
    seek(t) {
      base = t
      if (since !== null) since = performance.now()
    },
    close() {},
  }
}

let api
const loadApi = () =>
  (api ??= new Promise((ok, fail) => {
    window.onYouTubeIframeAPIReady = ok
    const s = document.createElement('script')
    s.src = 'https://www.youtube.com/iframe_api'
    s.onerror = () => {
      api = null
      fail(new Error('YouTube did not load. Check your connection.'))
    }
    document.head.append(s)
    setTimeout(() => {
      if (!window.YT?.Player) s.onerror()
    }, 8000)
  }))

const ERR = {
  100: 'This video is private or was removed.',
  101: 'The owner does not allow this video outside YouTube.',
  150: 'The owner does not allow this video outside YouTube.',
}

export async function youtube(el, id, at = 0, broke) {
  await loadApi()
  return new Promise((ok, fail) => {
    const p = new YT.Player(el, {
      videoId: id,
      width: '100%',
      height: '100%',
      host: 'https://www.youtube-nocookie.com',
      playerVars: { playsinline: 1, rel: 0, start: Math.floor(at) },
      events: {
        onError: e => {
          const x = new Error(ERR[e.data] || 'YouTube cannot play this video here.')
          fail(x)
          broke?.(x)
        },
        onReady: () =>
          ok({
            time: () => p.getCurrentTime() || 0,
            len: () => p.getDuration() || 0,
            rate: () => p.getPlaybackRate(),
            playing: () => p.getPlayerState() === 1,
            ended: () => p.getPlayerState() === 0,
            title: () => p.getVideoData?.().title || '',
            play: () => p.playVideo(),
            pause: () => p.pauseVideo(),
            seek: t => p.seekTo(t, true),
            close: () => p.destroy(),
          }),
      },
    })
  })
}

// Shows one short exercise clip after another, silent and looping. A whole video plays once, with sound.
export async function clips(el, broke, whole) {
  await loadApi()
  let now = null
  return new Promise((ok, fail) => {
    const p = new YT.Player(el, {
      width: '100%',
      height: '100%',
      host: 'https://www.youtube-nocookie.com',
      playerVars: {
        playsinline: 1,
        rel: 0,
        controls: whole ? 1 : 0,
        mute: whole ? 0 : 1,
        disablekb: whole ? 0 : 1,
        fs: 0,
      },
      events: {
        onReady: () =>
          ok({
            show(d) {
              if (now?.video === d?.video && now?.from === d?.from) return
              now = d
              if (d)
                p.loadVideoById({ videoId: d.video, startSeconds: d.from || 0, ...(d.to ? { endSeconds: d.to } : {}) })
              else p.stopVideo()
            },
            play: () => now && p.playVideo(),
            pause: () => p.pauseVideo(),
            close: () => p.destroy(),
          }),
        onStateChange: e => {
          if (e.data === 0 && now && !whole) {
            p.seekTo(now.from || 0, true)
            p.playVideo()
          }
        },
        onError: () => {
          fail(new Error('Clip'))
          broke?.()
        },
      },
    })
  })
}
