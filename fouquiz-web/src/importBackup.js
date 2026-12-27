// Import d'une sauvegarde ZIP de la version Python (quizzes.json + media/).
import JSZip from 'jszip'
import { client, rpc } from './supabase.js'

const MEDIA_NAME = /^[0-9a-f]{32}\.[a-z0-9]{2,5}$/
const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
  mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4' }

export async function uploadMedia(name, blob) {
  const type = TYPES[name.split('.').pop().toLowerCase()]
  if (!type) throw new Error('Format non accepté (png, jpg, gif, webp, mp4, webm, mp3, ogg, wav, m4a).')
  const bucket = client.storage.from('media')
  const { error } = await bucket.upload(name, blob, { contentType: type })
  if (error && !/exists|duplicate/i.test(error.message)) throw new Error(error.message)
  return bucket.getPublicUrl(name).data.publicUrl
}

export async function importBackup(file, existing) {
  let zip, items
  try {
    zip = await JSZip.loadAsync(file)
    items = JSON.parse(await zip.file('quizzes.json').async('string')).quizzes
    if (!Array.isArray(items)) throw new Error()
  } catch {
    throw new Error("Ce fichier n'est pas une sauvegarde Fouquiz valide.")
  }

  const key = (title, count, first) => JSON.stringify([title, Number(count), first])
  const known = new Set(existing.map((q) => key(q.title, q.questions, q.first_question)))
  const problems = []
  let added = 0
  let present = 0

  for (const item of items) {
    try {
      const questions = item.questions || []
      if (known.has(key(item.title, questions.length, questions[0]?.text))) { present++; continue }
      if (questions.some((q) => q.kind === 'ordre' || q.kind === 'point')) {
        throw new Error('contient des questions « ordre » ou « point », pas encore prises en charge')
      }
      const out = []
      for (const q of questions) {
        let url = q.media_type === 'none' ? '' : q.media_url || ''
        if (url.startsWith('/media/')) {
          const name = url.slice('/media/'.length)
          const entry = MEDIA_NAME.test(name) && zip.file(`media/${name}`)
          if (!entry) throw new Error(`média absent de la sauvegarde (${name})`)
          url = await uploadMedia(name, await entry.async('blob'))
        } else if (url.startsWith('/static/demo/')) {
          url = url.slice('/static/demo'.length)
        }
        out.push({ ...q, image_url: url })
      }
      await rpc('save_quiz', { p_id: null, p_quiz: { ...item, questions: out } })
      known.add(key(item.title, questions.length, questions[0]?.text))
      added++
    } catch (e) {
      problems.push(`⚠️ « ${item.title} » non importé : ${e.message}`)
    }
  }
  return [`${added} quiz importé(s), ${present} déjà présent(s).`, ...problems]
}
