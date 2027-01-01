import { describe, it, expect, vi } from 'vitest'
import { getOAuthRedirectUrl, useAuth } from '../../src/auth/useAuth'
import { isSupabaseConfigured } from '../../src/config/env'

describe('useAuth (local mode — no Supabase credentials in test env)', () => {
  it('keeps OAuth redirects within the deployed project path', () => {
    expect(
      getOAuthRedirectUrl(
        'https://www.ebrahimkaram.com/Karam-Family-tree/?query=value#access_token=secret',
        './'
      )
    ).toBe('https://www.ebrahimkaram.com/Karam-Family-tree/')
  })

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

  it('lets an editor switch to viewer mode without changing their role', async () => {
    const auth = useAuth()
    await auth.init()
    auth.setInteractionMode('editor')

    expect(auth.canSwitchInteractionMode.value).toBe(true)
    expect(auth.setInteractionMode('viewer')).toBe(true)
    expect(auth.interactionMode.value).toBe('viewer')
    expect(auth.role.value).toBe('editor')
    expect(auth.canEdit.value).toBe(false)
    expect(auth.canView.value).toBe(true)

    expect(auth.setInteractionMode('editor')).toBe(true)
    expect(auth.canEdit.value).toBe(true)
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

describe('useAuth (remote mode)', () => {
  it('shows why the OAuth redirect failed', async () => {
    vi.resetModules()
    vi.doMock('../../src/config/env', () => ({ isSupabaseConfigured: () => true }))
    vi.doMock('../../src/lib/supabaseClient', () => ({
      getSupabaseClient: () => ({
        auth: {
          initialize: async () => ({ error: new Error('Unable to exchange external code') }),
          getSession: async () => ({ data: { session: null } }),
          onAuthStateChange: () => {}
        }
      })
    }))
    const { useAuth: useRemoteAuth } = await import('../../src/auth/useAuth')
    const auth = useRemoteAuth()
    await auth.init()
    expect(auth.authError.value).toBe('Sign-in failed: Unable to exchange external code')
    expect(auth.isSignedIn.value).toBe(false)
  })
})
