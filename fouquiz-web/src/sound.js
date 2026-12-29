import { store } from './storage.js'

// Sons générés avec WebAudio : aucun fichier à télécharger.
let ctx = null
let muted = store.get('fouquiz:muted') === '1'

export function unlock() {
  const AC = window.AudioContext || window.webkitAudioContext
  if (!ctx && AC) ctx = new AC()
  if (ctx?.state === 'suspended') ctx.resume()
}
// certains téléphones n'autorisent la voix qu'après une première phrase lancée par un geste
window.addEventListener('pointerdown', () => {
  if (!window.speechSynthesis) return
  const u = new SpeechSynthesisUtterance(' ')
  u.volume = 0
  window.speechSynthesis.speak(u)
}, { once: true })
// les navigateurs n'autorisent le son qu'après un premier geste
window.addEventListener('pointerdown', unlock)

const SOUNDS = {
  click: [[660, 0, 0.08, 'triangle']],
  tick: [[880, 0, 0.06, 'square', 0.06]],
  joker: [[988, 0, 0.1], [740, 0.09, 0.1], [1319, 0.18, 0.2]],
  join: [[740, 0, 0.1, 'triangle'], [988, 0.1, 0.14, 'triangle']],
  start: [[523, 0, 0.12], [659, 0.12, 0.12], [784, 0.24, 0.2]],
  correct: [[659, 0, 0.12, 'triangle'], [880, 0.12, 0.12, 'triangle'], [1175, 0.24, 0.25, 'triangle']],
  wrong: [[220, 0, 0.18, 'sawtooth', 0.1], [165, 0.18, 0.3, 'sawtooth', 0.1]],
  fanfare: [[523, 0, 0.15, 'square', 0.1], [523, 0.18, 0.15, 'square', 0.1], [523, 0.36, 0.15, 'square', 0.1],
    [659, 0.54, 0.25, 'square', 0.1], [784, 0.84, 0.5, 'square', 0.1], [1047, 1.0, 0.7, 'triangle', 0.14]],
}

export function play(name) {
  if (muted || !ctx) return
  for (const [freq, start, dur, type = 'sine', vol = 0.15] of SOUNDS[name]) {
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    const t = ctx.currentTime + start
    o.type = type
    o.frequency.setValueAtTime(freq, t)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g).connect(ctx.destination)
    o.start(t)
    o.stop(t + dur + 0.05)
  }
}

// vibration du téléphone (Android ; l'iPhone ne la permet pas aux sites web)
export const vibrate = () => { try { navigator.vibrate?.([200, 100, 200]) } catch { /* refusée */ } }

export const isMuted = () => muted
export function toggleMuted() {
  muted = !muted
  if (muted) window.speechSynthesis?.cancel()
  store.set('fouquiz:muted', muted ? '1' : '0')
  if (!muted) { unlock(); play('click') }
  return muted
}
