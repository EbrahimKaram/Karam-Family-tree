import { describe, it, expect, beforeEach, vi } from 'vitest'
import { ref } from 'vue'
import { createSupabaseRepository } from '../../src/family/supabaseRepository'

/** Minimal in-memory supabase-js stub: tables + storage + channels. */
function fakeClient(seed = { people: [], marriages: [] }) {
  const tables = {
    people: seed.people.map(r => ({ ...r })),
    marriages: seed.marriages.map(r => ({ ...r }))
  }
  const listeners = []
  const queries = []

  const from = (table) => ({
    select: async (columns) => {
      queries.push({ table, op: 'select', columns })
      return { data: tables[table].map(r => ({ ...r })), error: null }
    },
    upsert: async (rows) => {
      queries.push({ table, op: 'upsert', rows })
      for (const row of rows) {
        const i = tables[table].findIndex(r => r.id === row.id)
        if (i > -1) tables[table][i] = { ...tables[table][i], ...row }
        else tables[table].push({ ...row })
      }
      return { error: null }
    },
    delete: () => ({
      in: async (col, ids) => {
        queries.push({ table, op: 'delete', ids })
        tables[table] = tables[table].filter(r => !ids.includes(r[col]))
        return { error: null }
      }
    })
  })

  return {
    tables,
    queries,
    from,
    channel: () => ({
      on: function () { return this },
      subscribe: () => ({})
    }),
    removeChannel: vi.fn(),
    rpc: async (name, args) => {
      queries.push({ op: 'rpc', name, args })
      if (name === 'get_person_admin_fields') {
        return {
          data: tables.people.map(row => ({
            id: row.id,
            religion: row.religion || '',
            national_id: row.national_id || '',
            registration: row.registration || ''
          })),
          error: null
        }
      }
      if (name === 'save_person_admin_fields') {
        for (const field of args.fields) {
          const row = tables.people.find(person => person.id === field.id)
          Object.assign(row, field)
        }
        return { data: null, error: null }
      }
      throw new Error('Unexpected RPC: ' + name)
    },
    emitRemote: async () => {
      for (const cb of listeners) await cb()
    },
    _listeners: listeners,
    storage: {
      from: () => ({
        upload: async () => ({ error: null }),
        getPublicUrl: (path) => ({ data: { publicUrl: 'https://cdn.test/' + path } })
      })
    }
  }
}

// Patch subscribe path: the repo wires channel().on().subscribe(); capture
// reload callbacks by spying on channel creation instead.
function fakeClientWithRealtime(seed) {
  const c = fakeClient(seed)
  const reloads = []
  c.channel = () => {
    const ch = {
      on: function (_ev, _f, cb) { reloads.push(cb); return this },
      subscribe: () => ({})
    }
    return ch
  }
  c.reloads = reloads
  return c
}

const personRow = (id, extra = {}) => ({
  id, first_name: id, last_name: '', first_name_ar: '',
  last_name_ar: '', maiden_name: '', maiden_name_ar: '',
  father_id: null, mother_id: null, gender: 'Male',
  birthday: null, notes: '', photo_url: '',
  ...extra
})

describe('supabaseRepository', () => {
  it('loads and maps rows to app shape', async () => {
    const client = fakeClient({
      people: [personRow('p1', { birthday: '1940-03-15', gender: 'Female', maiden_name: 'Haddad' })],
      marriages: [{ id: 'm1', person_a_id: 'p1', person_b_id: 'p2', marriage_date: null, notes: '' }]
    })
    const repo = createSupabaseRepository(client)
    const snap = await repo.load()
    expect(snap.people[0].birthday).toBe('1940-03-15')
    expect(snap.people[0].maiden_name).toBe('Haddad')
    expect(snap.marriages[0].marriage_date).toBe('')
  })

  it('returns null when both tables are empty (caller seeds)', async () => {
    const repo = createSupabaseRepository(fakeClient())
    expect(await repo.load()).toBeNull()
  })

  it('loads and saves sensitive fields only for admins', async () => {
    vi.useFakeTimers()
    try {
      const client = fakeClient({
        people: [personRow('p1', {
          first_name: 'Ann',
          religion: 'Maronite',
          national_id: '12345678',
          registration: '74'
        })],
        marriages: []
      })
      const canViewAdminFields = ref(false)
      const repo = createSupabaseRepository(client, { canViewAdminFields })

      const editorSnapshot = await repo.load()
      expect(editorSnapshot.people[0]).not.toHaveProperty('religion')
      expect(client.queries.filter(q => q.op === 'rpc')).toEqual([])

      editorSnapshot.people[0].religion = 'Editor cannot write this'
      editorSnapshot.people[0].first_name = 'Editor'
      const editorSaving = repo.save(editorSnapshot)
      await vi.runAllTimersAsync()
      await editorSaving
      expect(client.tables.people[0].religion).toBe('Maronite')

      canViewAdminFields.value = true
      const adminSnapshot = await repo.load()
      expect(adminSnapshot.people[0].religion).toBe('Maronite')
      expect(adminSnapshot.people[0].national_id).toBe('12345678')
      adminSnapshot.people[0].religion = 'Maronite Catholic'
      adminSnapshot.people[0].registration = '75'
      const saving = repo.save(adminSnapshot)
      await vi.runAllTimersAsync()
      await saving
      expect(client.tables.people[0]).toEqual(expect.objectContaining({
        religion: 'Maronite Catholic',
        national_id: '12345678',
        registration: '75'
      }))
    } finally {
      vi.useRealTimers()
    }
  })

  it('upserts rows and deletes removed rows on save', async () => {
    vi.useFakeTimers()
    try {
      const client = fakeClient({
        people: [personRow('gone'), personRow('p2')],
        marriages: [{ id: 'm-gone', person_a_id: 'gone', person_b_id: 'p2', marriage_date: null, notes: '' }]
      })
      const repo = createSupabaseRepository(client)
      await repo.load()
      const saving = repo.save({
        people: [{ id: 'p1', first_name: 'A', gender: 'Female', birthday: '', father_id: null, mother_id: null, national_id: '', last_name: '', first_name_ar: '', last_name_ar: '', maiden_name: 'Haddad', maiden_name_ar: 'حداد', religion: '', registration: '', notes: '', photo_url: '' }],
        marriages: []
      })
      await vi.runAllTimersAsync()
      await saving
      expect(client.tables.people.map(p => p.id)).toEqual(['p1'])
      expect(client.tables.people[0].maiden_name).toBe('Haddad')
      expect(client.tables.people[0].maiden_name_ar).toBe('حداد')
      expect(client.tables.marriages).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })

  it('debounces rapid saves into one flush', async () => {
    vi.useFakeTimers()
    try {
      const client = fakeClient()
      const repo = createSupabaseRepository(client)
      const snap = {
        people: [{ id: 'p1', first_name: 'A', gender: 'Male', birthday: '', father_id: null, mother_id: null, national_id: '', last_name: '', first_name_ar: '', last_name_ar: '', maiden_name: '', maiden_name_ar: '', religion: '', registration: '', notes: '', photo_url: '' }],
        marriages: []
      }
      const s1 = repo.save(snap)
      const s2 = repo.save(snap)
      await vi.runAllTimersAsync()
      await Promise.all([s1, s2])
      const upserts = client.queries.filter(q => q.op === 'upsert' && q.table === 'people')
      expect(upserts.length).toBe(1)
      expect(client.tables.people.map(p => p.id)).toEqual(['p1'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('upserts only rows changed since the last load', async () => {
    vi.useFakeTimers()
    try {
      const first = personRow('p1', { first_name: 'Old' })
      const second = personRow('p2', { first_name: 'Same' })
      const client = fakeClient({ people: [first, second], marriages: [] })
      const repo = createSupabaseRepository(client)
      const loaded = await repo.load()
      loaded.people[0].first_name = 'New'
      const saving = repo.save(loaded)
      await vi.runAllTimersAsync()
      await saving
      const upserts = client.queries.filter(q => q.op === 'upsert' && q.table === 'people')
      expect(upserts).toEqual([
        {
          table: 'people',
          op: 'upsert',
          rows: [expect.objectContaining({ id: 'p1', first_name: 'New' })]
        }
      ])
    } finally {
      vi.useRealTimers()
    }
  })

  it('uploads photos to the bucket and returns a public URL', async () => {
    const repo = createSupabaseRepository(fakeClient())
    const url = await repo.uploadPhoto('p1', new File(['x'], 'me.png', { type: 'image/png' }))
    expect(url).toBe('https://cdn.test/p1/avatar.png')
    await expect(repo.uploadPhoto('p1', new File(['x'], 'a.txt', { type: 'text/plain' })))
      .rejects.toThrow(/image/i)
  })

  it('rejects unsupported or oversized photos before uploading', async () => {
    const repo = createSupabaseRepository(fakeClient())
    await expect(repo.uploadPhoto('p1', new File(['x'], 'me.svg', { type: 'image/svg+xml' })))
      .rejects.toThrow(/JPEG|PNG|WebP|GIF/i)
    const oversized = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'me.png', { type: 'image/png' })
    await expect(repo.uploadPhoto('p1', oversized)).rejects.toThrow(/5 MB/i)
  })

  it('requires a client', () => {
    expect(() => createSupabaseRepository(null)).toThrow(/not configured/i)
  })

  const ids = (rows) => rows.map(r => r.id).sort()

  it('never deletes rows another editor added', async () => {
    vi.useFakeTimers()
    try {
      const client = fakeClient({ people: [personRow('p1')], marriages: [] })
      const repo = createSupabaseRepository(client)
      const snap = await repo.load()
      client.tables.people.push(personRow('theirs'))
      snap.people[0].notes = 'mine'
      const saving = repo.save(snap)
      await vi.runAllTimersAsync()
      await saving
      expect(ids(client.tables.people)).toEqual(['p1', 'theirs'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps unsent changes when a realtime reload arrives before the save', async () => {
    vi.useFakeTimers()
    try {
      const client = fakeClientWithRealtime({ people: [personRow('p1'), personRow('p2')], marriages: [] })
      const repo = createSupabaseRepository(client)
      const snap = await repo.load()
      let seen
      const stop = repo.subscribe((next) => { seen = next })

      snap.people = [{ ...snap.people[0], notes: 'mine' }]
      const saving = repo.save(snap)
      client.tables.people.push(personRow('theirs'))
      client.reloads[0]()
      await vi.advanceTimersByTimeAsync(200)
      expect(ids(seen.people)).toEqual(['p1', 'theirs'])
      expect(seen.people.find(p => p.id === 'p1').notes).toBe('mine')

      await vi.runAllTimersAsync()
      await saving
      expect(ids(client.tables.people)).toEqual(['p1', 'theirs'])
      expect(client.tables.people.find(p => p.id === 'p1').notes).toBe('mine')
      stop()
    } finally {
      vi.useRealTimers()
    }
  })

  it('resends changes after a network failure, but not rejected ones', async () => {
    vi.useFakeTimers()
    try {
      const client = fakeClient({ people: [personRow('p1'), personRow('p2')], marriages: [] })
      const realFrom = client.from
      let failure = null
      client.from = (table) => {
        const query = realFrom(table)
        const upsert = query.upsert
        query.upsert = async (rows) => (failure ? { error: failure } : upsert(rows))
        return query
      }
      const repo = createSupabaseRepository(client)
      const snap = await repo.load()
      const saveAndFlush = async () => {
        const result = repo.save(snap).then(() => 'ok', () => 'failed')
        await vi.runAllTimersAsync()
        return result
      }
      const notes = (id) => client.tables.people.find(p => p.id === id).notes

      failure = { message: 'fetch failed' }
      snap.people[0].notes = 'offline edit'
      expect(await saveAndFlush()).toBe('failed')
      failure = null
      expect(await saveAndFlush()).toBe('ok')
      expect(notes('p1')).toBe('offline edit')

      failure = { message: 'violates check constraint', code: '23514' }
      snap.people[0].notes = 'rejected edit'
      expect(await saveAndFlush()).toBe('failed')
      failure = null
      snap.people[1].notes = 'later edit'
      expect(await saveAndFlush()).toBe('ok')
      expect(notes('p1')).toBe('offline edit')
      expect(notes('p2')).toBe('later edit')
    } finally {
      vi.useRealTimers()
    }
  })

  it('reloads on every (re)subscribe and retries a failed reload', async () => {
    vi.useFakeTimers()
    try {
      const client = fakeClient({ people: [personRow('p1')], marriages: [] })
      let onStatus
      client.channel = () => ({
        on() { return this },
        subscribe(cb) { onStatus = cb; return this }
      })
      const seen = []
      const stop = createSupabaseRepository(client).subscribe((snap) => seen.push(snap))

      onStatus('SUBSCRIBED')
      await vi.advanceTimersByTimeAsync(200)
      onStatus('CHANNEL_ERROR')
      client.tables.people.push(personRow('missed'))
      const realFrom = client.from
      client.from = () => ({ select: async () => ({ data: null, error: { message: 'offline' } }) })
      onStatus('SUBSCRIBED')
      await vi.advanceTimersByTimeAsync(200)
      expect(seen.length).toBe(1)

      client.from = realFrom
      await vi.advanceTimersByTimeAsync(5000)
      expect(seen.length).toBe(2)
      expect(seen[1].people.map(p => p.id)).toEqual(['p1', 'missed'])
      stop()
    } finally {
      vi.useRealTimers()
    }
  })

  it('coalesces realtime changes into one reload', async () => {
    vi.useFakeTimers()
    try {
      const client = fakeClientWithRealtime({ people: [personRow('p1')], marriages: [] })
      const repo = createSupabaseRepository(client)
      const seen = []
      const stop = repo.subscribe((snap) => seen.push(snap))
      expect(client.reloads.length).toBe(2) // people + marriages
      for (const reload of client.reloads) reload()
      await vi.runAllTimersAsync()
      expect(seen.length).toBe(1)
      expect(seen[0].people[0].id).toBe('p1')
      stop()
      expect(client.removeChannel).toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
})
