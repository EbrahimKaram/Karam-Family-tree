/**
 * supabaseRepository — Postgres + Storage backend.
 * Implements the FamilyRepository interface (see family/repository.js).
 *
 * Sync strategy (deliberately simple for family scale): every save() compares
 * the snapshot with what the app last loaded or saved, and sends only the rows
 * the user changed or removed. Rows the app has never seen (another editor's
 * additions) are never deleted. Rapid saves and realtime reloads are
 * coalesced, and unsent changes are kept on top of reloaded data. Realtime
 * changes are applied by the composable's applyRemote(), which ignores echo
 * payloads identical to local state.
 */
import '../lib/supabaseClient'
import './repository'

const PEOPLE_TABLE = 'people'
const MARRIAGES_TABLE = 'marriages'
const GET_ADMIN_FIELDS_RPC = 'get_person_admin_fields'
const SAVE_ADMIN_FIELDS_RPC = 'save_person_admin_fields'
const PHOTO_BUCKET = 'person-photos'
const PHOTO_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
const PHOTO_EXTENSIONS = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif'
}
const SAVE_DEBOUNCE_MS = 800
const REALTIME_RELOAD_DEBOUNCE_MS = 200
const RELOAD_RETRY_MS = 5000

const PERSON_COLUMNS = [
  'id', 'first_name', 'last_name', 'first_name_ar',
  'last_name_ar', 'maiden_name', 'maiden_name_ar', 'father_id', 'mother_id', 'gender', 'birthday',
  'notes', 'photo_url'
]

const MARRIAGE_COLUMNS = ['id', 'person_a_id', 'person_b_id', 'marriage_date', 'notes']

const nullToEmpty = (v) => (v === null || v === undefined ? '' : v)

function personFromRow(r) {
  return {
    id: r.id,
    first_name: nullToEmpty(r.first_name),
    last_name: nullToEmpty(r.last_name),
    first_name_ar: nullToEmpty(r.first_name_ar),
    last_name_ar: nullToEmpty(r.last_name_ar),
    maiden_name: nullToEmpty(r.maiden_name),
    maiden_name_ar: nullToEmpty(r.maiden_name_ar),
    father_id: r.father_id || null,
    mother_id: r.mother_id || null,
    gender: r.gender || 'Male',
    birthday: r.birthday || '',
    notes: nullToEmpty(r.notes),
    photo_url: nullToEmpty(r.photo_url)
  }
}

function personToRow(p) {
  return {
    id: p.id,
    first_name: p.first_name || '',
    last_name: p.last_name || '',
    first_name_ar: p.first_name_ar || '',
    last_name_ar: p.last_name_ar || '',
    maiden_name: p.maiden_name || '',
    maiden_name_ar: p.maiden_name_ar || '',
    father_id: p.father_id || null,
    mother_id: p.mother_id || null,
    gender: p.gender === 'Female' ? 'Female' : 'Male',
    birthday: p.birthday || null,
    notes: p.notes || '',
    photo_url: p.photo_url || ''
  }
}

function adminFieldsFromRow(r) {
  return {
    id: r.id,
    religion: nullToEmpty(r.religion),
    national_id: nullToEmpty(r.national_id),
    registration: nullToEmpty(r.registration)
  }
}

function adminFieldsToRow(p) {
  return {
    id: p.id,
    religion: p.religion || '',
    national_id: p.national_id || '',
    registration: p.registration || ''
  }
}

function marriageFromRow(r) {
  return {
    id: r.id,
    person_a_id: r.person_a_id,
    person_b_id: r.person_b_id,
    marriage_date: r.marriage_date || '',
    notes: nullToEmpty(r.notes)
  }
}

function marriageToRow(m) {
  return {
    id: m.id,
    person_a_id: m.person_a_id,
    person_b_id: m.person_b_id,
    marriage_date: m.marriage_date || null,
    notes: m.notes || ''
  }
}

function sameRow(left, right) {
  return left !== undefined && JSON.stringify(left) === JSON.stringify(right)
}

const emptyChanges = () => ({ upsert: new Map(), remove: new Set() })
const emptyBatch = () => ({
  people: emptyChanges(),
  adminFields: emptyChanges(),
  marriages: emptyChanges()
})

// Postgres data, constraint and permission errors: resending cannot succeed.
const isRejection = (error) => /^(22|23|42)/.test(error.code || '')

export function createSupabaseRepository(client, { canViewAdminFields = false } = {}) {
  if (!client) throw new Error('Supabase client is not configured.')

  // Rows as the app last loaded or saved them; save() diffs against these.
  const known = { people: new Map(), adminFields: new Map(), marriages: new Map() }
  // Changes the server has not accepted yet.
  let pending = emptyBatch()
  let timer = 0
  let waiters = []
  let flushing = Promise.resolve()
  let flushCount = 0

  function hasAdminAccess() {
    if (typeof canViewAdminFields === 'function') return Boolean(canViewAdminFields())
    if (canViewAdminFields && typeof canViewAdminFields === 'object') {
      return Boolean(canViewAdminFields.value)
    }
    return Boolean(canViewAdminFields)
  }

  function clearAdminState() {
    known.adminFields.clear()
    pending.adminFields = emptyChanges()
  }

  function queueChanges(table, rows) {
    const next = new Map(rows.map(row => [row.id, row]))
    const changes = pending[table]
    for (const [id, row] of next) {
      if (sameRow(known[table].get(id), row)) continue
      changes.upsert.set(id, row)
      changes.remove.delete(id)
    }
    for (const id of known[table].keys()) {
      if (next.has(id)) continue
      changes.upsert.delete(id)
      changes.remove.add(id)
    }
    known[table] = next
  }

  async function flush() {
    const batch = pending
    pending = emptyBatch()
    const done = waiters
    waiters = []
    flushCount++
    try {
      await upsertRows(PEOPLE_TABLE, batch.people, 'people')
      await upsertAdminFields(batch.adminFields)
      await upsertRows(MARRIAGES_TABLE, batch.marriages, 'marriages')
      await deleteRows(MARRIAGES_TABLE, batch.marriages, 'marriages delete')
      await deleteRows(PEOPLE_TABLE, batch.people, 'people delete')
      done.forEach(([resolve]) => resolve())
    } catch (e) {
      requeue(batch)
      done.forEach(([, reject]) => reject(e))
    }
  }

  async function upsertRows(table, changes, label) {
    if (!changes.upsert.size) return
    const { error } = await client
      .from(table)
      .upsert([...changes.upsert.values()], { onConflict: 'id' })
    if (error) {
      if (isRejection(error)) changes.upsert.clear()
      throw new Error(`Sync failed (${label}): ${error.message}`)
    }
    changes.upsert.clear()
  }

  async function deleteRows(table, changes, label) {
    if (!changes.remove.size) return
    const { error } = await client.from(table).delete().in('id', [...changes.remove])
    if (error) {
      if (isRejection(error)) changes.remove.clear()
      throw new Error(`Sync failed (${label}): ${error.message}`)
    }
    changes.remove.clear()
  }

  async function upsertAdminFields(changes) {
    if (!changes.upsert.size) return
    const { error } = await client.rpc(
      SAVE_ADMIN_FIELDS_RPC,
      { fields: [...changes.upsert.values()] }
    )
    if (error) {
      if (isRejection(error)) changes.upsert.clear()
      throw new Error(`Sync failed (admin fields): ${error.message}`)
    }
    changes.upsert.clear()
  }

  /** Keep a failed batch for the next save, without overriding newer edits. */
  function requeue(batch) {
    for (const table of ['people', 'adminFields', 'marriages']) {
      const newer = pending[table]
      for (const [id, row] of batch[table].upsert) {
        if (!newer.upsert.has(id) && !newer.remove.has(id)) newer.upsert.set(id, row)
      }
      for (const id of batch[table].remove) {
        if (!newer.upsert.has(id)) newer.remove.add(id)
      }
    }
  }

  /** Server rows with unsent changes on top; becomes the new diff baseline. */
  function withPending(table, serverRows, fromRow, toRow) {
    const byId = new Map(serverRows.map(row => [row.id, fromRow(row)]))
    for (const [id, row] of pending[table].upsert) byId.set(id, fromRow(row))
    for (const id of pending[table].remove) byId.delete(id)
    const items = [...byId.values()]
    known[table] = new Map(items.map(item => [item.id, toRow(item)]))
    return items
  }

  async function fetchSnapshot() {
    let results
    let flushesBefore
    let adminAccess
    // A read that overlaps one of our writes may be half old: read again.
    do {
      await flushing
      flushesBefore = flushCount
      adminAccess = hasAdminAccess()
      if (!adminAccess) clearAdminState()
      results = await Promise.all([
        client.from(PEOPLE_TABLE).select(PERSON_COLUMNS.join(',')),
        client.from(MARRIAGES_TABLE).select(MARRIAGE_COLUMNS.join(',')),
        adminAccess
          ? client.rpc(GET_ADMIN_FIELDS_RPC)
          : Promise.resolve({ data: [], error: null })
      ])
    } while (flushesBefore !== flushCount)
    const [
      { data: people, error: pErr },
      { data: marriages, error: mErr },
      { data: adminFields, error: aErr }
    ] = results
    if (pErr) throw new Error('Could not load people: ' + pErr.message)
    if (mErr) throw new Error('Could not load marriages: ' + mErr.message)
    if (aErr) throw new Error('Could not load admin fields: ' + aErr.message)
    const publicPeople = withPending('people', people || [], personFromRow, personToRow)
    const visibleAdminFields = adminAccess
      ? withPending(
          'adminFields',
          adminFields || [],
          adminFieldsFromRow,
          adminFieldsToRow
        )
      : []
    const adminFieldsById = new Map(visibleAdminFields.map(fields => [fields.id, fields]))
    return {
      people: publicPeople.map(person => ({
        ...person,
        ...(adminFieldsById.get(person.id) || {})
      })),
      marriages: withPending('marriages', marriages || [], marriageFromRow, marriageToRow)
    }
  }

  async function load() {
    const snap = await fetchSnapshot()
    return snap.people.length || snap.marriages.length ? snap : null
  }

  return {
    load,

    save(snap) {
      queueChanges('people', (snap.people || []).map(personToRow))
      if (hasAdminAccess()) {
        queueChanges('adminFields', (snap.people || []).map(adminFieldsToRow))
      } else {
        clearAdminState()
      }
      queueChanges('marriages', (snap.marriages || []).map(marriageToRow))
      const promise = new Promise((resolve, reject) => {
        waiters.push([resolve, reject])
      })
      clearTimeout(timer)
      // One flush at a time, so an older write can't land after a newer one.
      timer = setTimeout(() => { flushing = flushing.then(flush) }, SAVE_DEBOUNCE_MS)
      return promise
    },

    subscribe(cb) {
      let reloadTimer = 0
      let stopped = false
      let reloading = false
      let reloadQueued = false

      const reload = async () => {
        if (stopped) return
        if (reloading) {
          reloadQueued = true
          return
        }
        reloading = true
        try {
          // Deliver empty tables too: the baseline and the app must agree.
          const snap = await fetchSnapshot()
          if (!stopped) cb(snap)
        } catch {
          // keep local state and try again, or missed changes stay missed
          if (!stopped) reloadTimer = setTimeout(reload, RELOAD_RETRY_MS)
        } finally {
          reloading = false
          if (reloadQueued && !stopped) {
            reloadQueued = false
            scheduleReload()
          }
        }
      }
      const scheduleReload = () => {
        if (stopped) return
        clearTimeout(reloadTimer)
        reloadTimer = setTimeout(reload, REALTIME_RELOAD_DEBOUNCE_MS)
      }
      const channel = client
        // wait: report SUBSCRIBED only once changes are really streaming
        .channel('family-tree', { config: { postgres_changes_options: { wait: true } } })
        .on('postgres_changes', { event: '*', schema: 'public', table: PEOPLE_TABLE }, scheduleReload)
        .on('postgres_changes', { event: '*', schema: 'public', table: MARRIAGES_TABLE }, scheduleReload)
      channel
        // every join and rejoin: fetch what changed while we weren't listening
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') scheduleReload()
        })
      return () => {
        stopped = true
        clearTimeout(reloadTimer)
        client.removeChannel(channel)
      }
    },

    async uploadPhoto(personId, file) {
      if (!file || !PHOTO_MIME_TYPES.has(file.type)) {
        throw new Error('Please choose a JPEG, PNG, WebP, or GIF image.')
      }
      if (file.size > 5 * 1024 * 1024) {
        throw new Error('Image is too large (max 5 MB).')
      }
      const ext = PHOTO_EXTENSIONS[file.type]
      const path = `${personId}/avatar.${ext}`
      const { error } = await client.storage
        .from(PHOTO_BUCKET)
        .upload(path, file, { upsert: true, contentType: file.type })
      if (error) throw new Error('Photo upload failed: ' + error.message)
      const { data } = client.storage.from(PHOTO_BUCKET).getPublicUrl(path)
      return data.publicUrl
    }
  }
}
