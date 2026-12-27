import { useCallback, useEffect, useRef, useState } from 'react'
import { rpc } from './supabase.js'

// Demande l'état de la partie chaque seconde (une seule requête à la fois).
export function useGame(code, token, hostKey) {
  const [state, setState] = useState(null)
  const [error, setError] = useState('')
  const seq = useRef(0)

  const refresh = useCallback(async () => {
    const n = ++seq.current
    try {
      const s = await rpc('game_state', { p_code: code, p_token: token || null, p_key: hostKey || null })
      if (n !== seq.current) return // une réponse plus récente est attendue
      setState({ ...s, deadline: s.remaining_ms == null ? null : Date.now() + s.remaining_ms })
      setError('')
    } catch (e) {
      if (n === seq.current) setError(e.message)
    }
  }, [code, token, hostKey])

  useEffect(() => {
    let timer
    let stopped = false
    const loop = async () => {
      await refresh()
      if (!stopped) timer = setTimeout(loop, 1000)
    }
    loop()
    return () => { stopped = true; clearTimeout(timer) }
  }, [refresh])

  return { state, error, refresh }
}

export function useSeconds(deadline) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 200)
    return () => clearInterval(t)
  }, [])
  return deadline == null ? null : Math.max(0, Math.ceil((deadline - now) / 1000))
}
