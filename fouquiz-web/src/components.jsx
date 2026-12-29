import { useState } from 'react'
import { isMuted, play, toggleMuted } from './sound.js'
import { store } from './storage.js'

export function Media({ url }) {
  if (!url) return null
  const yt = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/)
  if (yt) return <iframe className="video" src={`https://www.youtube-nocookie.com/embed/${yt[1]}`} title="Vidéo" allowFullScreen />
  if (/\.(mp4|webm)(\?|$)/i.test(url)) return <video className="video" src={url} controls playsInline />
  if (/\.(mp3|ogg|wav|m4a)(\?|$)/i.test(url)) return <audio className="video" src={url} controls />
  return <img src={url} alt="" />
}

export function Ranking({ rows, title = 'Classement', max = 50 }) {
  if (!rows?.length) return null
  return (
    <div className="card">
      <h2>{title}</h2>
      <ol>
        {rows.slice(0, max).map((r, i) => (
          <li key={i} className="row"><span>{['🥇', '🥈', '🥉'][r.rank - 1] || `${r.rank}.`} {r.name}</span><b>{r.score}</b></li>
        ))}
      </ol>
    </div>
  )
}

// Les trois premiers seulement : 2e à gauche, 1er au centre, 3e à droite.
export function Podium({ rows, me }) {
  const top = (rows || []).filter((r) => r.rank <= 3) // ex æquo compris
  if (!top.length) return null
  const order = top.length > 1 ? [top[1], top[0], ...top.slice(2)] : top
  const mine = me && rows.find((r) => r.name === me)
  return (
    <div className="card center">
      <h2>🏆 Podium</h2>
      <div className="podium">
        {order.map((r) => (
          <div key={r.name} className={`step p${r.rank}`}>
            <span>{['🥇', '🥈', '🥉'][r.rank - 1]}</span>
            <strong>{r.name}</strong>
            <small>{r.score} pts</small>
          </div>
        ))}
      </div>
      {mine && <p>Votre place : <b>{mine.rank}{mine.rank === 1 ? 'er' : 'e'}</b></p>}
    </div>
  )
}

export function SoundButton() {
  const [muted, setMuted] = useState(isMuted)
  return (
    <button className="sound" onClick={() => setMuted(toggleMuted())}
      aria-label={muted ? 'Activer les sons' : 'Couper les sons'}>{muted ? '🔇' : '🔊'}</button>
  )
}

// Joker 50/50 : un seul par partie, mémorisé sur l'appareil (le serveur le vérifie aussi).
export function useJoker(rpcCall, token, q) {
  const key = `fouquiz:joker:${token}`
  const [used, setUsed] = useState(() => JSON.parse(store.get(key) || 'null'))
  const [busy, setBusy] = useState(false)
  const [jokerError, setJokerError] = useState('')
  const hidden = used && used.question === q.id ? used.hidden : []
  const available = !used && q.kind === 'qcm' && q.choices.length >= 3

  async function useIt() {
    setBusy(true); setJokerError('')
    try {
      const list = await rpcCall({ p_token: token, p_question: q.id })
      const value = { question: q.id, hidden: list }
      store.set(key, JSON.stringify(value)); setUsed(value); play('joker')
    } catch (e) { setJokerError(e.message) } finally { setBusy(false) }
  }

  return { hidden, available, busy, jokerError, useIt }
}

export function JokerButton({ joker }) {
  return (
    <>
      {joker.available && (
        <button className="joker" disabled={joker.busy} onClick={joker.useIt}>
          ✂️ Joker 50/50 <small>une fois par partie, points divisés par 2</small>
        </button>
      )}
      {joker.jokerError && <p className="error">{joker.jokerError}</p>}
    </>
  )
}
