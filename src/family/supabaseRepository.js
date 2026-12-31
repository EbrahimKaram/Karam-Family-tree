/**
 * supabaseRepository — Postgres + Storage backend.
 * Implements the FamilyRepository interface (see family/repository.js).
 *
 * Sync strategy (deliberately simple for family scale): every save() compares
 * the snapshot with the last known remote rows, upserts only changed rows,
 * and deletes remote rows missing locally. Rapid saves and realtime reloads
 * are coalesced. Realtime changes are applied by the composable's
 * applyRemote(), which ignores echo payloads identical to local state.
 */
import '../lib/supabaseClient'
import './repository'

const PEOPLE_TABLE = 'people'
const MARRIAGES_TABLE = 'marriages'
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

const PERSON_COLUMNS = [
  'id', 'national_id', 'first_name', 'last_name', 'first_name_ar',
  'last_name_ar', 'maiden_name', 'maiden_name_ar', 'father_id', 'mother_id', 'gender', 'birthday',
  'religion', 'registration', 'notes', 'photo_url'
]

const MARRIAGE_COLUMNS = ['id', 'person_a_id', 'person_b_id', 'marriage_date', 'notes']

const nullToEmpty = (v) => (v === null || v === undefined ? '' : v)

function personFromRow(r) {
  return {
    id: r.id,
    national_id: nullToEmpty(r.national_id),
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
    religion: nullToEmpty(r.religion),
    registration: nullToEmpty(r.registration),
    notes: nullToEmpty(r.notes),
    photo_url: nullToEmpty(r.photo_url)
  }
}

function personToRow(p) {
  return {
    id: p.id,
    national_id: p.national_id || '',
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
    religion: p.religion || '',
    registration: p.registration || '',
    notes: p.notes || '',
    photo_url: p.photo_url || ''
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

export function createSupabaseRepository(client) {
  if (!client) throw new Error('Supabase client is not configured.')

  let pending = null
  let timer = 0
  let waiters = []
  let knownPeople = new Map()
  let knownMarriages = new Map()

  async function flush() {
    timer = 0
    const snap = pending
    pending = null
    const done = waiters
    waiters = []
    try {
      await pushSnapshot(snap)
      done.forEach(([resolve]) => resolve())
    } catch (e) {
      done.forEach(([, reject]) => reject(e))
    }
  }

  async function pushSnapshot(snap) {
    const people = snap.people || []
    const marriages = snap.marriages || []

    const peopleRows = people.map(personToRow)
    const changedPeople = peopleRows.filter(row =>
      !sameRow(knownPeople.get(row.id), row)
    )
    if (changedPeople.length) {
      const { error } = await client
        .from(PEOPLE_TABLE)
        .upsert(changedPeople, { onConflict: 'id' })
      if (error) throw new Error('Sync failed (people): ' + error.message)
    }
    // Delete remote people missing locally (collect orphans first so FKs
    // don't block: marriages referencing them are deleted below anyway,
    // and people.father_id/mother_id are ON DELETE SET NULL).
    const { data: remotePeople, error: idsError } = await client
      .from(PEOPLE_TABLE)
      .select('id')
    if (idsError) throw new Error('Sync failed (people scan): ' + idsError.message)
    const keepPerson = new Set(people.map(p => p.id))
    const dropPerson = (remotePeople || []).map(r => r.id).filter(id => !keepPerson.has(id))
    if (dropPerson.length) {
      const { error } = await client.from(PEOPLE_TABLE).delete().in('id', dropPerson)
      if (error) throw new Error('Sync failed (people delete): ' + error.message)
    }

    const marriageRows = marriages.map(marriageToRow)
    const changedMarriages = marriageRows.filter(row =>
      !sameRow(knownMarriages.get(row.id), row)
    )
    if (changedMarriages.length) {
      const { error } = await client
        .from(MARRIAGES_TABLE)
        .upsert(changedMarriages, { onConflict: 'id' })
      if (error) throw new Error('Sync failed (marriages): ' + error.message)
    }
    const { data: remoteMarriages, error: mIdsError } = await client
      .from(MARRIAGES_TABLE)
      .select('id')
    if (mIdsError) throw new Error('Sync failed (marriages scan): ' + mIdsError.message)
    const keepMarriage = new Set(marriages.map(m => m.id))
    const dropMarriage = (remoteMarriages || []).map(r => r.id).filter(id => !keepMarriage.has(id))
    if (dropMarriage.length) {
      const { error } = await client.from(MARRIAGES_TABLE).delete().in('id', dropMarriage)
      if (error) throw new Error('Sync failed (marriages delete): ' + error.message)
    }

    knownPeople = new Map(peopleRows.map(row => [row.id, row]))
    knownMarriages = new Map(marriageRows.map(row => [row.id, row]))
  }

  async function load() {
    const [{ data: people, error: pErr }, { data: marriages, error: mErr }] = await Promise.all([
      client.from(PEOPLE_TABLE).select(PERSON_COLUMNS.join(',')),
      client.from(MARRIAGES_TABLE).select(MARRIAGE_COLUMNS.join(','))
    ])
    if (pErr) throw new Error('Could not load people: ' + pErr.message)
    if (mErr) throw new Error('Could not load marriages: ' + mErr.message)
    const mappedPeople = (people || []).map(personFromRow)
    const mappedMarriages = (marriages || []).map(marriageFromRow)
    knownPeople = new Map(mappedPeople.map(person => [person.id, personToRow(person)]))
    knownMarriages = new Map(mappedMarriages.map(marriage => [marriage.id, marriageToRow(marriage)]))
    if ((!people || !people.length) && (!marriages || !marriages.length)) return null
    return {
      people: mappedPeople,
      marriages: mappedMarriages
    }
  }

  return {
    load,

    save(snap) {
      pending = JSON.parse(JSON.stringify(snap))
      const promise = new Promise((resolve, reject) => {
        waiters.push([resolve, reject])
      })
      if (timer) clearTimeout(timer)
      timer = setTimeout(flush, SAVE_DEBOUNCE_MS)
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
          const snap = await load()
          if (snap) cb(snap)
        } catch {
          // transient realtime hiccup: keep local state, next event retries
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
        .channel('family-tree')
        .on('postgres_changes', { event: '*', schema: 'public', table: PEOPLE_TABLE }, scheduleReload)
        .on('postgres_changes', { event: '*', schema: 'public', table: MARRIAGES_TABLE }, scheduleReload)
        .subscribe()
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

  function sameRow(left, right) {
    return left !== undefined && JSON.stringify(left) === JSON.stringify(right)
  }
}
