import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { rpc } from '../supabase.js'
import { uploadMedia } from '../importBackup.js'
import { Media } from '../components.jsx'

let seq = 0
const blank = () => ({ key: ++seq, kind: 'qcm', text: '', image_url: '', choices: ['', ''], correct: 0, accepted: [], time_limit: 20, explanation: '' })

export default function Editor() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [quiz, setQuiz] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (id === 'new') { setQuiz({ title: '', description: '', category: '', published: true, questions: [blank()] }); return }
    rpc('admin_get', { p_id: Number(id) }).then((q) => {
      if (!q) throw new Error('Quiz introuvable.')
      setQuiz({ ...q, questions: q.questions.map((x) => ({ ...x, key: ++seq })) })
    }).catch((e) => setError(e.message))
  }, [id])

  if (!quiz) return <p className={error ? 'card error' : 'muted'}>{error || 'Chargement…'}</p>

  const set = (patch) => setQuiz((z) => ({ ...z, ...patch }))
  const setQ = (key, patch) => setQuiz((z) => ({ ...z, questions: z.questions.map((q) => (q.key === key ? { ...q, ...patch } : q)) }))
  const move = (i, d) => {
    const list = [...quiz.questions]
    ;[list[i], list[i + d]] = [list[i + d], list[i]]
    set({ questions: list })
  }

  async function upload(key, file) {
    if (!file) return
    setBusy(true); setError('')
    try {
      const ext = file.name.split('.').pop().toLowerCase()
      setQ(key, { image_url: await uploadMedia(`${crypto.randomUUID().replaceAll('-', '')}.${ext}`, file) })
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  async function save(e) {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      await rpc('save_quiz', { p_id: id === 'new' ? null : Number(id), p_quiz: quiz })
      navigate('/admin')
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  return (
    <form onSubmit={save}>
      <Link to="/admin">← Mes quiz (sans enregistrer)</Link>
      <div className="card">
        <label>Titre<input value={quiz.title} maxLength={80} required onChange={(e) => set({ title: e.target.value })} /></label>
        <label>Description<input value={quiz.description} maxLength={300} onChange={(e) => set({ description: e.target.value })} /></label>
        <label>Rubrique<input value={quiz.category} maxLength={30} onChange={(e) => set({ category: e.target.value })} /></label>
        <label className="check"><input type="checkbox" checked={quiz.published} onChange={(e) => set({ published: e.target.checked })} />Visible dans la bibliothèque</label>
      </div>

      {quiz.questions.map((q, i) => (
        <fieldset key={q.key} className="card">
          <legend>Question {i + 1}</legend>
          <select aria-label="Type" value={q.kind} onChange={(e) => setQ(q.key, { kind: e.target.value, correct: 0, choices: q.choices.length >= 2 && q.kind === 'qcm' ? q.choices : ['', ''] })}>
            <option value="qcm">QCM</option><option value="vf">Vrai / faux</option><option value="libre">Réponse libre</option>
          </select>
          <label>Énoncé<input className="q-text" value={q.text} maxLength={300} required onChange={(e) => setQ(q.key, { text: e.target.value })} /></label>

          {q.kind === 'qcm' && (
            <>
              <p className="muted">Cochez la bonne réponse.</p>
              {q.choices.map((c, j) => (
                <div key={j} className="check">
                  <input type="radio" aria-label={`Bonne réponse ${j + 1}`} checked={q.correct === j} onChange={() => setQ(q.key, { correct: j })} />
                  <input aria-label={`Réponse ${j + 1}`} value={c} maxLength={100} required
                    onChange={(e) => setQ(q.key, { choices: q.choices.map((x, k) => (k === j ? e.target.value : x)) })} />
                </div>
              ))}
              <div className="actions">
                {q.choices.length < 4 && <button type="button" onClick={() => setQ(q.key, { choices: [...q.choices, ''] })}>+ réponse</button>}
                {q.choices.length > 2 && <button type="button" onClick={() => setQ(q.key, { choices: q.choices.slice(0, -1), correct: Math.min(q.correct, q.choices.length - 2) })}>− réponse</button>}
              </div>
            </>
          )}
          {q.kind === 'vf' && (
            <select aria-label="Bonne réponse" value={q.correct ?? 0} onChange={(e) => setQ(q.key, { correct: Number(e.target.value) })}>
              <option value={0}>Vrai</option><option value={1}>Faux</option>
            </select>
          )}
          {q.kind === 'libre' && (
            <label>Réponses acceptées (une par ligne)
              <textarea rows={3} value={q.accepted.join('\n')} required onChange={(e) => setQ(q.key, { accepted: e.target.value.split('\n') })} />
            </label>
          )}

          <label>Temps
            <select value={q.time_limit} onChange={(e) => setQ(q.key, { time_limit: Number(e.target.value) })}>
              {[...new Set([10, 15, 20, 30, q.time_limit])].map((t) => <option key={t} value={t}>{t} s</option>)}
            </select>
          </label>
          <label>Explication<input value={q.explanation} maxLength={500} onChange={(e) => setQ(q.key, { explanation: e.target.value })} /></label>
          <label>Image, vidéo ou son (adresse ou fichier)
            <input value={q.image_url} onChange={(e) => setQ(q.key, { image_url: e.target.value })} />
          </label>
          <input type="file" aria-label="Fichier média" accept="image/png,image/jpeg,image/gif,image/webp,video/mp4,video/webm,audio/*" onChange={(e) => upload(q.key, e.target.files[0])} />
          <Media url={q.image_url} />

          <div className="actions">
            <button type="button" aria-label="Monter" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
            <button type="button" aria-label="Descendre" disabled={i === quiz.questions.length - 1} onClick={() => move(i, 1)}>↓</button>
            <button type="button" disabled={quiz.questions.length === 1} onClick={() => set({ questions: quiz.questions.filter((x) => x.key !== q.key) })}>🗑 Retirer</button>
          </div>
        </fieldset>
      ))}

      <button type="button" className="card big" onClick={() => set({ questions: [...quiz.questions, blank()] })}>➕ Ajouter une question</button>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary big" disabled={busy}>Enregistrer</button>
    </form>
  )
}
