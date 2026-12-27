import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { rpc } from '../supabase.js'
import { store } from '../storage.js'
import { useGame, useSeconds } from '../useGame.js'
import { JokerButton, Media, Ranking, useJoker } from '../components.jsx'
import { play, vibrate } from '../sound.js'

export function JoinCode() {
  const [code, setCode] = useState('')
  const navigate = useNavigate()
  return (
    <form className="card" onSubmit={(e) => { e.preventDefault(); navigate(`/play/${code}`) }}>
      <label htmlFor="code">Code de la partie</label>
      <input id="code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
      <button className="primary big">Rejoindre</button>
    </form>
  )
}

export function Play() {
  const { code } = useParams()
  return <Game key={code} code={code} />
}

function Game({ code }) {
  const key = `fouquiz:play:${code}`
  const [token, setToken] = useState(() => store.get(key))
  const { state: s, error, refresh } = useGame(code, token, null)
  const [name, setName] = useState(() => store.get('fouquiz:name') || '')
  const [joinError, setJoinError] = useState('')
  const [busy, setBusy] = useState(false)

  const phase = s?.phase
  useEffect(() => { if (phase === 'finished') play('fanfare') }, [phase])

  if (!s) return <p className={error ? 'card error' : 'muted'}>{error || 'Chargement…'}</p>

  async function join(e) {
    e.preventDefault()
    setBusy(true); setJoinError('')
    try {
      const t = await rpc('join_game', { p_code: code, p_name: name })
      store.set(key, t); store.set('fouquiz:name', name); setToken(t)
      play('join')
    } catch (err) { setJoinError(err.message) } finally { setBusy(false) }
  }

  if (!s.me) {
    if (token) return <p className="muted">Connexion…</p>
    if (s.phase === 'finished') return <p className="card">Cette partie est terminée.</p>
    return (
      <form className="card" onSubmit={join}>
        <h2>{s.title}</h2>
        <label htmlFor="name">Votre prénom</label>
        <input id="name" value={name} maxLength={20} required onChange={(e) => setName(e.target.value)} />
        <button className="primary big" disabled={busy}>Rejoindre</button>
        {joinError && <p className="error">{joinError}</p>}
      </form>
    )
  }

  if (s.phase === 'lobby') {
    return (
      <div className="card center">
        <h2>Vous êtes inscrit, {s.me.name} 👍</h2>
        <p className="muted">En attente du départ… {s.player_count} joueur(s)</p>
      </div>
    )
  }

  if (s.phase === 'finished') {
    return (
      <>
        <div className="card center"><h1>Terminé 🎉</h1><p className="score">{s.me.score} points</p></div>
        <Ranking rows={s.ranking} />
        <Link to="/">← Tous les quiz</Link>
      </>
    )
  }

  return <LiveQuestion key={s.question.id} s={s} token={token} refresh={refresh} error={error} />
}

function LiveQuestion({ s, token, refresh, error }) {
  const q = s.question
  const seconds = useSeconds(s.deadline)
  const [sent, setSent] = useState(null)
  const [text, setText] = useState('')
  const [sendError, setSendError] = useState('')
  const mine = s.my_value ?? sent
  const reveal = s.phase === 'reveal'
  const joker = useJoker((args) => rpc('live_joker', args), token, q)
  const correct = s.my_result?.correct

  useEffect(() => {
    if (!reveal) return
    play(correct ? 'correct' : 'wrong')
    if (!correct) vibrate()
  }, [reveal, correct])
  useEffect(() => {
    if (!reveal && mine == null && seconds > 0 && seconds <= 5) play('tick')
  }, [seconds, reveal, mine])

  async function send(value) {
    setSent(value); setSendError(''); play('click')
    try {
      await rpc('live_answer', { p_token: token, p_question: q.id, p_value: value })
      await refresh()
    } catch (e) { setSent(null); setSendError(e.message) }
  }

  const state = (i) => {
    if (reveal) return i === s.correct_index ? 'good' : String(i) === mine ? 'bad' : 'dim'
    if (mine == null) return ''
    return String(i) === mine ? 'good' : 'dim'
  }

  return (
    <>
      <p className="muted row"><span>Question {s.index}/{s.total}</span><span>{s.me.score} pts</span></p>
      {!reveal && <p className="score center">{seconds} s</p>}
      <h2>{q.text}</h2>
      <Media url={q.image_url} />
      {q.kind === 'libre' ? (
        <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) send(text) }}>
          <input value={mine ?? text} placeholder="Votre réponse" maxLength={100} disabled={mine != null || reveal}
            onChange={(e) => setText(e.target.value)} />
          {mine == null && !reveal && <button className="primary big">Valider</button>}
        </form>
      ) : (
        <div className="choices">
          {q.choices.map((c, i) => (
            <button key={i} className={`choice c${i} ${state(i)} ${joker.hidden.includes(i) ? 'hidden' : ''}`} disabled={joker.busy || mine != null || reveal || joker.hidden.includes(i)} onClick={() => send(String(i))}>{c}</button>
          ))}
        </div>
      )}
      {!reveal && mine == null && <JokerButton joker={joker} />}
      {!reveal && mine != null && <p className="card center">Réponse enregistrée, en attente des autres…</p>}
      {reveal && (
        <>
          <div className={`card ${s.my_result.correct ? 'ok' : 'ko'}`}>
            <strong>{s.my_result.correct ? `✅ +${s.my_result.points} points` : '❌ Raté'}</strong>
            {!s.my_result.correct && <p>Bonne réponse : <b>{s.correct_text}</b></p>}
            {s.explanation && <p className="muted">{s.explanation}</p>}
          </div>
          <Ranking rows={s.ranking} max={5} />
        </>
      )}
      {(sendError || error) && <p className="error">{sendError || error}</p>}
    </>
  )
}
