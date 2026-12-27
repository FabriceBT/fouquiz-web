import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
export const configured = Boolean(url && key)
export const client = configured ? createClient(url, key) : null

export async function rpc(fn, args) {
  const { data, error } = await client.rpc(fn, args)
  if (error) throw new Error(error.message)
  return data
}
