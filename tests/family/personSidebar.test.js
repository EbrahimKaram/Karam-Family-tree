import { it, expect } from 'vitest'
import { createApp, h, nextTick, shallowRef } from 'vue'
import PersonSidebar from '../../src/components/PersonSidebar.vue'

it('keeps typed text when the open person changes elsewhere', async () => {
  const person = shallowRef({ id: 'p1', first_name: 'Ann', religion: '', notes: '' })
  let dirty = false
  const el = document.body.appendChild(document.createElement('div'))
  const app = createApp({
    render: () => h(PersonSidebar, { person: person.value, onDirtyChange: (value) => { dirty = value } })
  })
  app.mount(el)
  const notes = () => el.querySelector('textarea')
  const firstName = () => el.querySelector('input')
  const remote = async (changes) => {
    person.value = { ...person.value, ...changes }
    await nextTick()
    await nextTick()
  }

  notes().value = 'half-typed '
  notes().dispatchEvent(new Event('input'))
  await remote({ first_name: 'Anne' })
  expect(notes().value).toBe('half-typed ')
  expect(firstName().value).toBe('Anne')
  expect(el.textContent).not.toContain('changed elsewhere')

  await remote({ notes: 'theirs' })
  expect(notes().value).toBe('half-typed ')
  expect(el.textContent).toContain('changed elsewhere')

  // our own save comes back trimmed and leaves a clean form
  el.querySelector('.btn-save').click()
  await remote({ notes: 'half-typed' })
  expect(notes().value).toBe('half-typed')
  expect(dirty).toBe(false)
  expect(el.textContent).not.toContain('changed elsewhere')
  app.unmount()
})

it('labels a read-only sidebar as view mode', () => {
  const el = document.body.appendChild(document.createElement('div'))
  const app = createApp({
    render: () => h(PersonSidebar, {
      person: { id: 'p1', first_name: 'Ann' },
      editable: false
    })
  })
  app.mount(el)

  expect(el.querySelector('h2').textContent).toBe('View Person')
  expect(el.textContent).toContain('Viewer mode')
  expect(el.textContent).not.toContain('Edit Person')
  expect(el.querySelector('.sidebar-actions')).toBeNull()

  app.unmount()
})

it('only renders admin-only fields for admins', () => {
  const person = {
    id: 'p1',
    first_name: 'Ann',
    religion: 'Maronite',
    national_id: '12345678',
    registration: '74'
  }
  const hidden = document.body.appendChild(document.createElement('div'))
  const hiddenApp = createApp({
    render: () => h(PersonSidebar, { person, canViewAdminFields: false })
  })
  hiddenApp.mount(hidden)

  expect(hidden.textContent).not.toContain('Religion')
  expect(hidden.textContent).not.toContain('National ID')
  expect(hidden.textContent).not.toContain('Registration')

  hiddenApp.unmount()

  const visible = document.body.appendChild(document.createElement('div'))
  const visibleApp = createApp({
    render: () => h(PersonSidebar, { person, canViewAdminFields: true })
  })
  visibleApp.mount(visible)

  expect(visible.textContent).toContain('Religion')
  expect(visible.textContent).toContain('National ID')
  expect(visible.textContent).toContain('Registration')
  expect(Array.from(visible.querySelectorAll('input')).map(input => input.value))
    .toContain('Maronite')

  visibleApp.unmount()
})
