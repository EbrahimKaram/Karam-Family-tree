/**
 * Central place for environment reads so the Supabase wiring degrades
 * gracefully: no credentials => local-only mode (localStorage backend +
 * banner), never a crash at import time.
 */
export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || ''
export const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || ''

export function isSupabaseConfigured() {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY)
}
