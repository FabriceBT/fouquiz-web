// Appelé chaque jour par Vercel : une petite lecture pour limiter le risque de mise en pause Supabase.
export default async function handler(req, res) {
  const url = process.env.VITE_SUPABASE_URL
  const key = process.env.VITE_SUPABASE_ANON_KEY
  const r = await fetch(`${url}/rest/v1/rpc/list_quizzes`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: '{}',
  })
  res.status(r.ok ? 200 : 502).json({ ok: r.ok })
}
