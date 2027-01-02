import { ref, computed } from 'vue'
import { isSupabaseConfigured } from '../config/env'
import { getSupabaseClient } from '../lib/supabaseClient'

/**
 * useAuth — Google sign-in + role resolution (singleton).
 *
 * Modes:
 * - 'local'  — no Supabase credentials. Single user, full access, banner shown.
 * - 'remote' — Supabase session plus a viewer/editor/admin role required to access
 *   the tree. A database trigger grants Karam Google users viewer access.
 *   RLS enforces this server-side; canEdit also reflects the current
 *   editor/viewer interaction mode.
 */
const user = ref(null)
const role = ref(null) // 'viewer' | 'editor' | 'admin' | null
const authReady = ref(false)
const authError = ref('')
const mode = ref(isSupabaseConfigured() ? 'remote' : 'local')
const interactionMode = ref('editor')

const canEdit = computed(() =>
  (mode.value === 'local' || role.value === 'editor' || role.value === 'admin') &&
  interactionMode.value === 'editor'
)
const canView = computed(() =>
  mode.value === 'local' ||
  role.value === 'viewer' ||
  role.value === 'editor' ||
  role.value === 'admin'
)
const canViewAdminFields = computed(() => mode.value === 'local' || role.value === 'admin')
const canSwitchInteractionMode = computed(() => role.value === 'editor' || role.value === 'admin')
const isSignedIn = computed(() => mode.value === 'local' || !!user.value)

function setInteractionMode(nextMode) {
  if (nextMode === 'viewer') {
    interactionMode.value = 'viewer'
    return true
  }
  if (nextMode === 'editor' && canSwitchInteractionMode.value) {
    interactionMode.value = 'editor'
    return true
  }
  return false
}

export function getOAuthRedirectUrl(
  pageUrl = window.location.href,
  baseUrl = import.meta.env.BASE_URL || '/'
) {
  const redirectUrl = new URL(baseUrl, pageUrl)
  redirectUrl.search = ''
  redirectUrl.hash = ''
  return redirectUrl.href
}

async function refreshRole() {
  const client = getSupabaseClient()
  if (!client || !user.value) {
    role.value = mode.value === 'local' ? 'admin' : null
    return
  }
  const { data, error } = await client
    .from('user_roles')
    .select('role')
    .eq('user_id', user.value.id)
    .maybeSingle()
  if (error) {
    authError.value = 'Could not load your access role. Please try signing in again.'
    role.value = null
    return
  }
  role.value = data?.role || null
}

async function init() {
  authError.value = ''
  if (mode.value === 'local') {
    role.value = 'admin'
    authReady.value = true
    return
  }
  const client = getSupabaseClient()
  // A failed OAuth redirect only reports its reason here; getSession() drops it.
  const { error: redirectError } = await client.auth.initialize()
  if (redirectError) authError.value = `Sign-in failed: ${redirectError.message}`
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
  const redirectTo = getOAuthRedirectUrl()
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
    canView,
    canViewAdminFields,
    interactionMode,
    canSwitchInteractionMode,
    setInteractionMode,
    isSignedIn,
    init,
    refreshRole,
    signInWithGoogle,
    signOut
  }
}
