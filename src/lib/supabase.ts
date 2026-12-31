// The one Supabase client. Only the public anon key belongs here:
// Row Level Security protects the data. Never use the service role key.
import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!url || !anonKey) {
  const message = 'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY. Copy .env.example to .env, fill it in, and restart.'
  // Show it on the page too, instead of leaving a blank screen
  const root = globalThis.document?.getElementById('root')
  if (root) root.textContent = message
  throw new Error(message)
}

export const supabase = createClient(url, anonKey)
