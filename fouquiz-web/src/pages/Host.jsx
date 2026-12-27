import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { QRCodeSVG } from 'qrcode.react'
import { rpc } from '../supabase.js'
import { store } from '../storage.js'
import { useGame, useSeconds } from '../useGame.js'
import { Media, Ranking } from '../components.jsx'
import { play } from '../sound.js'

export default function Host() {
  const { code } = useParams()
  const key = store.get(`fouquiz:host:${code}`)
  const { state: s, error, refresh } = useGame(code, null, key)
  const [actionError, setActionError] = useState('')
  const [busy, setBusy] = useState(false)
  const seconds = useSeconds(s?.deadline)
  const phase = s?.phase
  const count = s?.player_count
  const previous = useRef(0)

  useEffect(() => {
    if (phase === 'lobby' && count > previous.current) play('join')
    previous.current = count || 0
  }, [phase, count])
  useEffect(() => {
    if (phase === 'question') play('start')
    else if (phase === 'reveal') play('correct')
    else if (phase === 'finished') play('fanfare')
  }, [phase, s?.index])
  useEffect(() => {
    if (phase === 'question' && seconds > 0 && seconds <= 5) play('tick')
  }, [phase, seconds])

  if (!s) return <p className={error ? 'card error' : 'muted'}>{error || 'Chargement…'}</p>
  if (!s.host) return <p className="card">Cet écran organisateur n'est disponible que sur l'appareil qui a créé la partie.</p>

  async function act(action) {
    setBusy(true); setActionError('')
    try {
      await rpc('host_action', { p_code: code, p_key: key, p_action: action, p_phase: s.phase, p_index: s.index })
      await refresh()
    } catch (e) { setActionError(e.message) } finally { setBusy(false) }
  }

  const url = `${window.location.origin}/play/${code}`
  const q = s.question

  return (
    <>
      {s.phase === 'lobby' && (
        <div className="card center">
          <h1>{s.title}</h1>
          <QRCodeSVG value={url} size={220} marginSize={2} />
          <p className="muted">ou {window.location.host}/play avec le code</p>
          <p className="score">{code}</p>
          <h2>👥 {s.player_count} joueur(s)</h2>
          <p>{s.players.join(' · ')}</p>
          {seconds != null && <p>⏩ Début dans {seconds} s</p>}
          <button className="primary big" disabled={busy || !s.player_count} onClick={() => act('next')}>🚀 Lancer le quiz</button>
        </div>
      )}

      {q && (
        <>
          <p className="muted row"><span>Question {s.index}/{s.total}</span><span>Code {code}</span></p>
          <h2>{q.text}</h2>
          <Media url={q.image_url} />
          {q.kind !== 'libre' && (
            <div className="choices">
              {q.choices.map((c, i) => (
                <div key={i} className={`choice c${i} ${s.phase === 'reveal' ? (i === s.correct_index ? 'good' : 'dim') : ''}`}>{c}</div>
              ))}
            </div>
          )}
        </>
      )}

      {s.phase === 'question' && (
        <div className="card center">
          <p className="score">{seconds} s</p>
          <p>{s.answered} / {s.player_count} réponses</p>
          <button className="primary big" disabled={busy} onClick={() => act('skip')}>Afficher la réponse</button>
        </div>
      )}

      {s.phase === 'reveal' && (
        <>
          <div className="card ok">
            <p>Bonne réponse : <b>{s.correct_text}</b></p>
            {s.explanation && <p className="muted">{s.explanation}</p>}
            {seconds != null && <p>⏩ Suite dans {seconds} s</p>}
            <button className="primary big" disabled={busy} onClick={() => act('next')}>
              {s.index >= s.total ? '🏆 Voir le podium' : 'Question suivante'}
            </button>
          </div>
          <Ranking rows={s.ranking} max={10} />
        </>
      )}

      {s.phase === 'finished' && (
        <>
          <h1 className="center">🏆 Podium</h1>
          <Ranking rows={s.ranking} title={s.title} max={200} />
          <Link to="/">← Tous les quiz</Link>
        </>
      )}

      {s.phase !== 'finished' && (
        <label className="card check">
          <input type="checkbox" checked={s.auto} disabled={busy} onChange={() => act(s.auto ? 'auto_off' : 'auto_on')} />
          Mode automatique (départ 30 s après le 1er joueur, 8 s entre les questions)
        </label>
      )}
      {(actionError || error) && <p className="error">{actionError || error}</p>}
    </>
  )
}
