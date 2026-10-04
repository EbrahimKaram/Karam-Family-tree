import { describe, it, expect } from 'vitest'
import { useAuth } from '../../src/auth/useAuth'
import { isSupabaseConfigured } from '../../src/config/env'

describe('useAuth (local mode — no Supabase credentials in test env)', () => {
  it('runs unconfigured without credentials', () => {
    expect(isSupabaseConfigured()).toBe(false)
  })

  it('inits as local editor with full access', async () => {
    const auth = useAuth()
    await auth.init()
    expect(auth.mode.value).toBe('local')
    expect(auth.authReady.value).toBe(true)
    expect(auth.role.value).toBe('editor')
    expect(auth.canEdit.value).toBe(true)
    expect(auth.isSignedIn.value).toBe(true)
    expect(auth.user.value).toBeNull()
  })

  it('sign-in/out are safe no-ops without a backend', async () => {
    const auth = useAuth()
    await auth.init()
    await auth.signInWithGoogle()
    expect(auth.authError.value).toBe('')
    await auth.signOut()
    expect(auth.role.value).toBe('editor')
  })
})
