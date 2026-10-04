import { createClient } from '@supabase/supabase-js'
import { SUPABASE_URL, SUPABASE_ANON_KEY, isSupabaseConfigured } from '../config/env'

let _client = null

/**
 * Lazily-created Supabase client, or null when no credentials are set.
 * Import-time safe: calling this never throws, so local-only dev and
 * unit tests work without a .env.
 */
export function getSupabaseClient() {
  if (!isSupabaseConfigured()) return null
  if (!_client) {
    _client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  }
  return _client
}

/** Test/dev escape hatch: drop the cached client (e.g. after logout). */
export function resetSupabaseClient() {
  _client = null
}
