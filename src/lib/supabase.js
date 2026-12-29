import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

export const hasSupabase = Boolean(url && key && !url.includes('YOUR_PROJECT') && !key.includes('YOUR_'))
export const supabase = hasSupabase ? createClient(url, key) : null

export async function signInWithGoogle() {
  if (!supabase) throw new Error('尚未設定 Supabase，請先設定 .env.local。')
  const redirectTo = `${window.location.origin}/`
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo }
  })
  if (error) throw error
}

export async function signOut() {
  if (supabase) await supabase.auth.signOut()
}