import { ref, computed } from 'vue'
import { isSupabaseConfigured } from '../config/env'
import { getSupabaseClient } from '../lib/supabaseClient'

/**
 * useAuth — Google sign-in + role resolution (singleton).
 *
 * Modes:
 * - 'local'  — no Supabase credentials. Single user, full access, banner shown.
 * - 'remote' — Supabase session required to view (per plan). New users with
 *   no user_roles row default to 'viewer' (read-only) until an editor grants
 *   them a role. RLS enforces this server-side; canEdit is UX-only.
 */
const user = ref(null)
const role = ref(null) // 'viewer' | 'editor' | null (null = unknown/signed out)
const authReady = ref(false)
const authError = ref('')
const mode = ref(isSupabaseConfigured() ? 'remote' : 'local')

const canEdit = computed(() =>
  mode.value === 'local' ? true : role.value === 'editor'
)
const isSignedIn = computed(() => mode.value === 'local' || !!user.value)

async function refreshRole() {
  const client = getSupabaseClient()
  if (!client || !user.value) {
    role.value = mode.value === 'local' ? 'editor' : null
    return
  }
  const { data, error } = await client
    .from('user_roles')
    .select('role')
    .eq('user_id', user.value.id)
    .maybeSingle()
  if (error) {
    authError.value = 'Could not load your access role. You are read-only for now.'
    role.value = 'viewer'
    return
  }
  role.value = data ? data.role : 'viewer'
}

async function init() {
  authError.value = ''
  if (mode.value === 'local') {
    role.value = 'editor'
    authReady.value = true
    return
  }
  const client = getSupabaseClient()
  const { data } = await client.auth.getSession()
  user.value = data.session?.user || null
  await refreshRole()
  client.auth.onAuthStateChange(async (_event, session) => {
    user.value = session?.user || null
    await refreshRole()
  })
  authReady.value = true
}

async function signInWithGoogle() {
  const client = getSupabaseClient()
  if (!client) return
  authError.value = ''
  const redirectTo = window.location.origin + (import.meta.env.BASE_URL || '/')
  const { error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo }
  })
  if (error) authError.value = error.message
}

async function signOut() {
  const client = getSupabaseClient()
  if (!client) return
  await client.auth.signOut()
  user.value = null
  role.value = null
}

export function useAuth() {
  return {
    user,
    role,
    mode,
    authReady,
    authError,
    canEdit,
    isSignedIn,
    init,
    refreshRole,
    signInWithGoogle,
    signOut
  }
}
