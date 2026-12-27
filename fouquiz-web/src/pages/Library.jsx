import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { QRCodeSVG } from 'qrcode.react'
import { rpc } from '../supabase.js'

export default function Library() {
  const [quizzes, setQuizzes] = useState(null)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')

  useEffect(() => { rpc('list_quizzes').then(setQuizzes).catch((e) => setError(e.message)) }, [])

  if (error) return <p className="card error">{error}</p>
  if (!quizzes) return <p className="muted">Chargement…</p>

  const needle = search.trim().toLowerCase()
  const shown = quizzes.filter((q) => `${q.title} ${q.category}`.toLowerCase().includes(needle))

  return (
    <>
      <Link to="/play" className="card center"><strong>🔢 Rejoindre une partie en direct</strong></Link>
      <h1>Choisissez un quiz</h1>
      <input type="search" placeholder="Rechercher…" value={search} onChange={(e) => setSearch(e.target.value)} />
      {shown.length === 0 && <p className="muted">Aucun quiz trouvé.</p>}
      {shown.map((q) => (
        <Link key={q.id} to={`/quiz/${q.id}`} className="card quiz">
          <strong>{q.title}</strong>
          <span className="muted">{q.description}</span>
          <span className="tag">{q.questions} questions{q.category && ` · ${q.category}`}</span>
        </Link>
      ))}
      <p className="center"><Link to="/admin">Espace organisateur</Link></p>
      <details className="card center">
        <summary>📱 QR code à partager</summary>
        <QRCodeSVG value={window.location.origin} size={200} marginSize={2} />
        <p className="muted">{window.location.host}</p>
      </details>
    </>
  )
}
