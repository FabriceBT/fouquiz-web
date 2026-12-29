import { isMuted, play, vibrate } from './sound.js'

// « Bravo » + feu d'artifice si c'est juste, « Looser » + vibration sinon.
export function celebrate(correct) {
  play(correct ? 'correct' : 'wrong')
  if (correct) {
    say('Bravo !', 'fr-FR')
    fireworks()
  } else {
    say('Loser !', 'en-US') // « Looser » à l'oreille, avec une voix anglaise
    vibrate()
  }
}

function say(text, lang) {
  const synth = window.speechSynthesis
  if (isMuted() || !synth) return
  synth.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = lang
  u.rate = 0.95
  setTimeout(() => synth.speak(u), 350) // après le jingle
}

function fireworks() {
  const canvas = document.createElement('canvas')
  canvas.className = 'fireworks'
  const w = (canvas.width = window.innerWidth)
  const h = (canvas.height = window.innerHeight)
  const g = canvas.getContext('2d')
  if (!g) return
  document.body.append(canvas)
  const colors = ['#ff5a36', '#ffb020', '#2563eb', '#12a66a', '#06b6d4', '#e11d48']
  const sparks = [[0.25, 0.3, 0], [0.72, 0.22, 250], [0.5, 0.42, 500]].flatMap(([x, y, delay]) =>
    Array.from({ length: 45 }, (_, i) => {
      const a = (i / 45) * Math.PI * 2
      const v = 70 + Math.random() * 110
      return { x: x * w, y: y * h, vx: Math.cos(a) * v, vy: Math.sin(a) * v, delay, color: colors[i % colors.length] }
    }))
  const start = performance.now()
  const frame = (now) => {
    g.clearRect(0, 0, w, h)
    for (const s of sparks) {
      const t = (now - start - s.delay) / 1000
      if (t < 0 || t > 1.1) continue
      g.globalAlpha = 1 - t / 1.1
      g.fillStyle = s.color
      g.beginPath()
      g.arc(s.x + s.vx * t, s.y + s.vy * t + 90 * t * t, 3.5, 0, Math.PI * 2)
      g.fill()
    }
    if (now - start < 1700) requestAnimationFrame(frame)
    else canvas.remove()
  }
  requestAnimationFrame(frame)
}
