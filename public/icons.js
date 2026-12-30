const P = {
  home: '<path d="M4 10.5 12 4l8 6.500V20h-5v-6H9v6H4z"/>',
  search: '<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4.500 4.500"/>',
  lift: '<path d="M3 10v4M6 7v10M18 7v10M21 10v4M6 12h12"/>',
  left: '<path d="m14.500 5-7 7 7 7"/>',
  right: '<path d="m9.500 5 7 7-7 7"/>',
  down: '<path d="m5 9 7 7 7-7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  check: '<path class="tick" d="m5 12.500 4.500 4.500L19 7.500" pathLength="1"/>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>',
  more: '<g fill="currentColor" stroke="none"><circle cx="5" cy="12" r="1.700"/><circle cx="12" cy="12" r="1.700"/><circle cx="19" cy="12" r="1.700"/></g>',
  play: '<path fill="currentColor" d="M8 5.500v13l10.500-6.500z"/>',
  pause: '<path fill="currentColor" stroke="none" d="M7 5h3.500v14H7zM13.500 5H17v14h-3.500z"/>',
  next: '<path fill="currentColor" d="M6 6.500v11l8.500-5.500z"/><path d="M18 6v12"/>',
  prev: '<path fill="currentColor" d="M18 6.500v11L9.500 12z"/><path d="M6 6v12"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2.500"/><path d="M8.500 11V8a3.500 3.500 0 0 1 7 0v3"/>',
  globe:
    '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c2.800 2.500 2.800 13.500 0 16M12 4c-2.800 2.500-2.800 13.500 0 16"/>',
  film: '<rect x="3" y="6" width="12.500" height="12" rx="3"/><path d="m15.500 10.800 5.500-3v8.400l-5.500-3"/>',
  sound: '<path d="M5 9.500v5h3l4.500 4v-13L8 9.500zM16 9a4.500 4.500 0 0 1 0 6M18.500 6.500a8 8 0 0 1 0 11"/>',
  mute: '<path d="M5 9.500v5h3l4.500 4v-13L8 9.500zM16.500 10l4 4M20.500 10l-4 4"/>',
  shuffle:
    '<path d="M4 7h3.500l9 10H20M4 17h3.500l2.500-2.800M13.500 9.800 16.500 7H20M17.500 4.500 20 7l-2.500 2.500M17.500 14.500 20 17l-2.500 2.500"/>',
  swap: '<path d="M7 4 4 7l3 3M4 7h13M17 14l3 3-3 3M20 17H7"/>',
  grip: '<path d="M5 9h14M5 15h14"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11M4.500 6h.01M4.500 12h.01M4.500 18h.01"/>',
  user: '<circle cx="12" cy="8.500" r="3.500"/><path d="M5 20c.8-4 3.500-5.500 7-5.500s6.200 1.500 7 5.500"/>',
}
export function icon(name, size = 24) {
  const s = document.createElement('span')
  s.className = 'icon'
  s.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name]}</svg>`
  return s
}
