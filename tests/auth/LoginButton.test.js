import { afterEach, expect, it } from 'vitest'
import { createApp, h } from 'vue'
import LoginButton from '../../src/auth/LoginButton.vue'
import { useAuth } from '../../src/auth/useAuth'

const auth = useAuth()
const originalState = {
  user: auth.user.value,
  role: auth.role.value,
  mode: auth.mode.value
}

afterEach(() => {
  auth.user.value = originalState.user
  auth.role.value = originalState.role
  auth.mode.value = originalState.mode
  document.body.innerHTML = ''
})

it('shows the signed-in Google account name, email, role, and avatar', () => {
  auth.mode.value = 'remote'
  auth.role.value = 'editor'
  auth.user.value = {
    email: 'nadia@example.com',
    user_metadata: {
      full_name: 'Nadia Karam',
      avatar_url: 'https://example.com/nadia.jpg'
    }
  }

  const el = document.body.appendChild(document.createElement('div'))
  const app = createApp({ render: () => h(LoginButton) })
  app.mount(el)

  expect(el.querySelector('.account-name').textContent).toBe('Nadia Karam')
  expect(el.querySelector('.auth-email').textContent).toBe('nadia@example.com')
  expect(el.querySelector('.auth-pill').textContent.trim()).toBe('Editor')
  expect(el.querySelector('.account-avatar').getAttribute('src')).toBe(
    'https://example.com/nadia.jpg'
  )
  expect(el.querySelector('.account-avatar').getAttribute('alt')).toContain('Nadia Karam')
  expect(el.querySelector('.sign-out')).not.toBeNull()

  app.unmount()
})

it('uses initials when a Google profile photo is unavailable', () => {
  auth.mode.value = 'remote'
  auth.role.value = 'viewer'
  auth.user.value = {
    email: 'john.doe@example.com',
    user_metadata: {}
  }

  const el = document.body.appendChild(document.createElement('div'))
  const app = createApp({ render: () => h(LoginButton) })
  app.mount(el)

  expect(el.querySelector('.account-name').textContent).toBe('john.doe')
  expect(el.querySelector('.account-initials').textContent.trim()).toBe('J')
  expect(el.querySelector('img.account-avatar')).toBeNull()

  app.unmount()
})
