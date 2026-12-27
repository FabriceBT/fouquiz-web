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
