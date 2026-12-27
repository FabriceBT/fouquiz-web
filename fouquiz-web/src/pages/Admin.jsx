import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { client, rpc } from '../supabase.js'
import { store } from '../storage.js'
import { importBackup } from '../importBackup.js'

export default function Admin() {
  const [session, setSession] = useState(undefined)

  useEffect(() => {
    client.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = client.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  if (session === undefined) return <p className="muted">Chargement…</p>
  return session ? <Dashboard /> : <Login />
}

function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  async function submit(e) {
    e.preventDefault()
    const { error: err } = await client.auth.signInWithPassword({ email, password })
    if (err) setError('E-mail ou mot de passe incorrect.')
  }
  return (
    <form className="card" onSubmit={submit}>
      <h2>Espace organisateur</h2>
      <label htmlFor="email">E-mail</label>
      <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      <label htmlFor="password">Mot de passe</label>
      <input id="password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      <button className="primary big">Se connecter</button>
      {error && <p className="error">{error}</p>}
    </form>
  )
}

function Dashboard() {
  const [quizzes, setQuizzes] = useState(null)
  const [message, setMessage] = useState([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const navigate = useNavigate()

  const load = useCallback(() => rpc('admin_list').then(setQuizzes).catch((e) => setError(e.message)), [])
  useEffect(() => { load() }, [load])

  async function run(action) {
    setBusy(true); setError('')
    try { await action() } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  const host = (id) => run(async () => {
    const g = await rpc('create_game', { p_quiz: id, p_auto: false })
    store.set(`fouquiz:host:${g.code}`, g.host_key)
    navigate(`/host/${g.code}`)
  })

  const remove = (q) => {
    if (!window.confirm(`Supprimer « ${q.title} » avec ses classements et ses parties ? C'est définitif.`)) return
    run(async () => { await rpc('delete_quiz', { p_id: q.id }); await load() })
  }

  const restore = (e) => {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    setMessage(['Import en cours…'])
    run(async () => {
      try { setMessage(await importBackup(file, quizzes || [])) } catch (err) { setMessage([]); throw err }
      await load()
    })
  }

  return (
    <>
      <h1>Mes quiz</h1>
      <Link to="/admin/quiz/new" className="card center"><strong>➕ Nouveau quiz</strong></Link>
      <label className="card center file">
        <strong>📦 Importer une sauvegarde (ZIP)</strong>
        <input type="file" accept=".zip" disabled={busy || !quizzes} onChange={restore} />
      </label>
      {message.length > 0 && <div className="card">{message.map((m, i) => <p key={i}>{m}</p>)}</div>}
      {error && <p className="error">{error}</p>}
      {quizzes?.map((q) => (
        <div key={q.id} className="card">
          <strong>{q.title}</strong>
          <p className="muted">{q.questions} questions{!q.published && ' · masqué'}</p>
          <div className="actions">
            <button className="primary" disabled={busy} onClick={() => host(q.id)}>📺 Partie</button>
            <button disabled={busy} onClick={() => navigate(`/admin/quiz/${q.id}`)}>✏️ Modifier</button>
            <button disabled={busy} onClick={() => remove(q)}>🗑 Supprimer</button>
          </div>
        </div>
      ))}
      <button onClick={() => client.auth.signOut()}>Se déconnecter</button>
    </>
  )
}
