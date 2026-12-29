import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { rpc } from '../supabase.js'
import { store } from '../storage.js'
import { JokerButton, Media, Ranking, useJoker } from '../components.jsx'
import { celebrate } from '../feedback.js'
import { play } from '../sound.js'

export default function Quiz() {
  const { id } = useParams()
  const key = `fouquiz:${id}`
  const [token, setToken] = useState(() => store.get(key))
  const [name, setName] = useState(() => store.get('fouquiz:name') || '')
  const [question, setQuestion] = useState(null)
  const [result, setResult] = useState(null)
  const [ranking, setRanking] = useState([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const loadRanking = useCallback(
    () => rpc('leaderboard', { p_quiz: Number(id) }).then(setRanking).catch((e) => setError(e.message)),
    [id],
  )

  const next = useCallback(async (t) => {
    setBusy(true); setError('')
    try {
      const q = await rpc('get_question', { p_token: t })
      setResult(null); setQuestion(q)
      if (q.done) { store.del(key); play('fanfare'); await loadRanking() }
    } catch (e) {
      // jeton périmé (quiz supprimé ou modifié) : on repart de zéro
      store.del(key); setToken(null); setQuestion(null); setError(e.message)
    } finally { setBusy(false) }
  }, [key, loadRanking])

  // reprise après rechargement de la page
  const resumed = useRef(false)
  useEffect(() => {
    if (resumed.current) return
    resumed.current = true
    loadRanking()
    if (token) next(token)
  }, [token, next, loadRanking])

  async function start(e) {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      const t = await rpc('start_attempt', { p_quiz: Number(id), p_name: name })
      store.set(key, t); store.set('fouquiz:name', name); setToken(t)
      play('start')
      await next(t)
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  const answer = useCallback(async (value) => {
    setBusy(true); setError('')
    try {
      const r = await rpc('submit_answer', { p_token: token, p_question: question.id, p_value: value })
      setResult({ ...r, given: value })
      celebrate(r.correct)
    } catch (e) {
      setError(e.message)
    } finally { setBusy(false) }
  }, [token, question])

  if (!question) {
    return (
      <>
        <form className="card" onSubmit={start}>
          <label htmlFor="name">Votre prénom</label>
          <input id="name" value={name} maxLength={20} onChange={(e) => setName(e.target.value)} required />
          <button className="primary big" disabled={busy}>Jouer</button>
          {error && <p className="error">{error}</p>}
        </form>
        <Ranking rows={ranking} title="Classement de la semaine" />
        <Link to="/">← Tous les quiz</Link>
      </>
    )
  }

  if (question.done) {
    return (
      <>
        <div className="card center">
          <h1>Terminé 🎉</h1>
          <p className="score">{question.score} points</p>
          <button className="primary big" onClick={() => { setQuestion(null); setToken(null) }}>Rejouer</button>
        </div>
        <Ranking rows={ranking} title="Classement de la semaine" />
        <Link to="/">← Tous les quiz</Link>
      </>
    )
  }

  return (
    <Question key={question.id} token={token} q={question} result={result} busy={busy} error={error}
      onAnswer={answer} onNext={() => next(token)} />
  )
}

function Question({ token, q, result, busy, error, onAnswer, onNext }) {
  const [deadline] = useState(() => Date.now() + q.remaining_ms)
  const [left, setLeft] = useState(q.remaining_ms)
  const [text, setText] = useState('')
  const sent = useRef(false)
  const [chosen, setChosen] = useState(null)
  const joker = useJoker((args) => rpc('use_joker', args), token, q)
  const seconds = Math.ceil(left / 1000)

  useEffect(() => {
    if (!result && seconds > 0 && seconds <= 5) play('tick')
  }, [seconds, result])

  const send = useCallback((value) => {
    if (sent.current) return
    sent.current = true
    setChosen(value)
    if (value != null) play('click')
    onAnswer(value)
  }, [onAnswer])

  useEffect(() => {
    if (result) return undefined
    const timer = setInterval(() => {
      const ms = Math.max(0, deadline - Date.now())
      setLeft(ms)
      if (ms === 0) send(null)
    }, 100)
    return () => clearInterval(timer)
  }, [deadline, result, send])

  // si l'envoi échoue (réseau), on autorise un nouvel essai
  useEffect(() => { if (error) { sent.current = false; setChosen(null) } }, [error])

  const state = (i) => {
    if (!result) return ''
    if (i === result.correct_index) return 'good'
    return String(i) === result.given ? 'bad' : 'dim'
  }

  return (
    <>
      <p className="muted row"><span>Question {q.index + 1}/{q.total}</span><span>{result ? result.score : q.score} pts</span></p>
      <div className="timer"><div style={{ width: `${(100 * left) / (q.time_limit * 1000)}%` }} /></div>
      <h2>{q.text}</h2>
      <Media url={q.image_url} />

      {q.kind === 'libre' ? (
        <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) send(text) }}>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Votre réponse" maxLength={100} disabled={!!result} />
          {!result && <button className="primary big push" disabled={busy}>Valider</button>}
        </form>
      ) : (
        <div className="choices">
          {q.choices.map((c, i) => (
            <button key={i} className={`choice c${i} ${state(i)} ${joker.hidden.includes(i) ? 'hidden' : ''} ${chosen === String(i) ? 'pressed' : ''}`} disabled={busy || joker.busy || !!result || joker.hidden.includes(i)} onClick={() => send(String(i))}>{c}</button>
          ))}
        </div>
      )}

      {!result && <JokerButton joker={joker} />}

      {error && <p className="error">{error} <button onClick={onNext}>Continuer</button></p>}
      {result && (
        <div className={`card ${result.correct ? 'ok' : 'ko'}`}>
          <strong>{result.correct ? `✅ Bravo ! +${result.points} points` : '❌ Looser !'}</strong>
          {result.bonus > 0 && <span> 🔥 série de {result.streak} (+{result.bonus})</span>}
          {!result.correct && <p>Bonne réponse : <b>{result.correct_text}</b></p>}
          {result.explanation && <p className="muted">{result.explanation}</p>}
          <button className="primary big" disabled={busy} onClick={onNext}>
            {q.index + 1 >= q.total ? 'Voir mon score' : 'Question suivante'}
          </button>
        </div>
      )}
    </>
  )
}

