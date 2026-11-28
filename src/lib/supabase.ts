import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
// Support both the classic anon key and the newer publishable key format
// (sb_publishable_...). Prefer VITE_SUPABASE_ANON_KEY when both are set.
const anonKey =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ||
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)

if (!url || !anonKey) {
  throw new Error(
    'Missing Supabase configuration. Copy .env.example to .env and set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (or VITE_SUPABASE_PUBLISHABLE_KEY). Never use the service_role key in frontend code.',
  )
}

/** Browser client using the anon/publishable key only. RLS enforces all access. */
export const supabase: SupabaseClient = createClient(url, anonKey, {
  auth: { persistSession: true, autoRefreshToken: true },
})

export type Role = 'admin' | 'teacher' | 'head_teacher'
