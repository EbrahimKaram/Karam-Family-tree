import { ref, computed } from 'vue'
import seedData from '../data/people.json'
import { localRepository } from './localRepository'
import { diffState, mergeRecords, revertChange } from './history'
import { ADMIN_ONLY_PERSON_FIELDS } from './personForm'
import './repository'

const HISTORY_LIMIT = 50

const people = ref([])
const marriages = ref([])
const collapsedIds = ref(new Set())
const selectedPersonId = ref(null)

// ── injected seams ──────────────────────────────────────────────────────
// repository: any FamilyRepository (localStorage default, Supabase when
// configured, in-memory fake in tests). Switch once at startup via the
// `repository` option; then call loadData().
// canEdit: shared with useAuth — pass the auth ref so sign-in/role changes
// propagate. Defaults to an always-true ref (local single-user mode).
const defaultCanEdit = ref(true)
const defaultCanViewAdminFields = ref(true)
let activeRepository = localRepository
let activeCanEdit = defaultCanEdit
let activeCanViewAdminFields = defaultCanViewAdminFields

// Last guard/gate rejection, for UI feedback (alert/toast) and tests.
// Composable stays UI-agnostic: it never calls alert()/confirm() itself.
const lastError = ref('')

// 'idle' | 'loading' | 'ready' | 'error'. Nothing may be edited or saved
// unless 'ready', or an empty tree would be written over the stored one.
const loadState = ref('idle')
// Bumped by unload() so a slow, superseded load() is ignored.
let loadGeneration = 0

// ── Undo ────────────────────────────────────────────────────────────────
// Each entry holds only the records one user action changed (people +
// marriages; collapsedIds/selection are view state). Remote changes are never
// recorded, so undo can't revert them. Every persist() pushes the whole
// snapshot through the active repository, so undo/redo automatically sync.
const past = ref([])
const future = ref([])
// State captured before an action; persist() turns it into a history entry.
let changeStart = null

const canUndo = computed(() => past.value.length > 0)
const canRedo = computed(() => future.value.length > 0)

function snapshot() {
  return {
    people: JSON.parse(JSON.stringify(people.value)),
    marriages: JSON.parse(JSON.stringify(marriages.value))
  }
}

/** Call before mutating; persist() then records what the action changed. */
function pushHistory() {
  changeStart = snapshot()
}

function commitChange() {
  if (!changeStart) return
  const change = diffState(changeStart, snapshot())
  changeStart = null
  if (!change) return
  past.value.push(change)
  if (past.value.length > HISTORY_LIMIT) past.value.shift()
  future.value = []
}

function dropMissingSelection() {
  if (selectedPersonId.value && !people.value.some(p => p.id === selectedPersonId.value)) {
    selectedPersonId.value = null
    return true
  }
  return false
}

/** Revert the newest change in `from`, recording its inverse in `to`. */
function step(from, to) {
  if (!from.value.length) return false
  if (!requireEdit('read-only')) return false
  while (from.value.length) {
    const before = snapshot()
    const after = revertChange(snapshot(), from.value.pop())
    const inverse = diffState(before, after)
    // Nothing left to revert: those records were since changed elsewhere.
    if (!inverse) continue
    to.value.push(inverse)
    people.value = JSON.parse(JSON.stringify(after.people))
    marriages.value = JSON.parse(JSON.stringify(after.marriages))
    dropMissingSelection()
    persist()
    return true
  }
  lastError.value = 'Those records were changed elsewhere, so there is nothing to revert.'
  return false
}

const undo = () => step(past, future)
const redo = () => step(future, past)

function clearHistory() {
  changeStart = null
  past.value = []
  future.value = []
}

// Random so two editors can never mint the same ID. getRandomValues (unlike
// randomUUID) also works over plain http, e.g. a dev server on the LAN.
function randomId(prefix) {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return prefix + Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
}

function nextId() {
  return randomId('p')
}

function nextMarriageId() {
  return randomId('m')
}

function requireEdit(action = 'edit') {
  if (!activeCanEdit.value) {
    lastError.value = `You don't have permission to ${action}. Ask an editor for access.`
    return false
  }
  if (loadState.value !== 'ready') {
    lastError.value = 'The family tree has not loaded yet.'
    return false
  }
  return true
}

function sanitizePersonInput(person) {
  const sanitized = { ...person }
  if (!activeCanViewAdminFields.value) {
    for (const field of ADMIN_ONLY_PERSON_FIELDS) delete sanitized[field]
  }
  return sanitized
}

/** Fire-and-forget persist: mutations stay sync, storage errors surface. */
function persist() {
  commitChange()
  const snap = snapshot()
  activeRepository.save(snap).catch((e) => {
    lastError.value = e && e.message ? e.message : 'Could not save.'
  })
}

// ── realtime / multi-tab ────────────────────────────────────────────────
// External snapshots are merged record by record, so an echo of our own save
// changes nothing. They are not part of undo history.
let stopSync = null

function applyRemote(snap) {
  if (!snap || !Array.isArray(snap.people) || !Array.isArray(snap.marriages)) return
  people.value = mergeRecords(people.value, snap.people)
  marriages.value = mergeRecords(marriages.value, snap.marriages)
  if (dropMissingSelection()) lastError.value = 'The selected person was deleted elsewhere.'
}

function startSync() {
  stopSync?.()
  stopSync = activeRepository.subscribe(applyRemote)
  return stopSync
}

function stopSyncing() {
  stopSync?.()
  stopSync = null
}

/** Drop the loaded tree and its live subscription (e.g. on sign-out). */
function unload() {
  loadGeneration++
  stopSyncing()
  loadState.value = 'idle'
  people.value = []
  marriages.value = []
  selectedPersonId.value = null
  clearHistory()
}

export function useFamilyTree(deps = {}) {
  if (deps.repository) {
    activeRepository = deps.repository
    unload()
  }
  if (deps.canEdit) activeCanEdit = deps.canEdit
  if (deps.canViewAdminFields) activeCanViewAdminFields = deps.canViewAdminFields

  async function loadData() {
    unload()
    const generation = loadGeneration
    loadState.value = 'loading'
    lastError.value = ''
    let stored = null
    try {
      stored = await activeRepository.load()
    } catch (e) {
      if (generation !== loadGeneration) return false
      // A failed read is not an empty tree: never seed or save from here.
      loadState.value = 'error'
      lastError.value = e && e.message ? e.message : 'Could not load data.'
      return false
    }
    if (generation !== loadGeneration) return false
    loadState.value = 'ready'
    if (stored) {
      people.value = stored.people || []
      marriages.value = stored.marriages || []
    } else {
      loadSeedData(activeCanEdit.value)
    }
    startSync()
    return true
  }

  function loadSeedData(shouldPersist = true) {
    people.value = seedData.people.map(p => ({ ...p }))
    marriages.value = seedData.marriages.map(m => ({ ...m }))
    if (shouldPersist) persist()
  }

  function resetToSeed() {
    if (!requireEdit('reset the data')) return false
    pushHistory()
    loadSeedDataWithoutHistory()
    return true
  }

  // loadSeedData() pushes nothing; resetToSeed pushes once before replacing.
  function loadSeedDataWithoutHistory() {
    people.value = seedData.people.map(p => ({ ...p }))
    marriages.value = seedData.marriages.map(m => ({ ...m }))
    persist()
  }

  // ── CRUD ──

  function updatePerson(updated) {
    if (!requireEdit('edit')) return false
    const i = people.value.findIndex(p => p.id === updated.id)
    if (i === -1) {
      lastError.value = 'Person not found.'
      return false
    }
    pushHistory()
    people.value[i] = { ...people.value[i], ...sanitizePersonInput(updated) }
    persist()
    return true
  }

  function addPerson(person) {
    if (!requireEdit('add people')) return null
    const sanitized = sanitizePersonInput(person)
    pushHistory()
    const newPerson = {
      id: nextId(),
      first_name: '',
      last_name: '',
      first_name_ar: '',
      last_name_ar: '',
      maiden_name: '',
      maiden_name_ar: '',
      gender: 'Male',
      birthday: '',
      father_id: null,
      mother_id: null,
      religion: '',
      national_id: '',
      registration: '',
      notes: '',
      photo_url: '',
      ...sanitized
    }
    people.value.push(newPerson)
    persist()
    return newPerson
  }

  function deletePerson(id) {
    if (!requireEdit('delete')) return false
    if (!people.value.some(p => p.id === id)) {
      lastError.value = 'Person not found.'
      return false
    }
    pushHistory()
    // Remove the person
    people.value = people.value.filter(p => p.id !== id)
    // Remove marriages involving them
    marriages.value = marriages.value.filter(m => m.person_a_id !== id && m.person_b_id !== id)
    // Clear parent references in children
    people.value.forEach(p => {
      if (p.father_id === id) p.father_id = null
      if (p.mother_id === id) p.mother_id = null
    })
    if (selectedPersonId.value === id) selectedPersonId.value = null
    persist()
    return true
  }

  function addMarriage(marriage) {
    if (!requireEdit('edit marriages')) return null
    const a = marriage.person_a_id
    const b = marriage.person_b_id
    if (!a || !b) {
      lastError.value = 'Pick two people to link as spouses.'
      return null
    }
    if (a === b) {
      lastError.value = 'A person cannot marry themselves.'
      return null
    }
    const exists = (id) => people.value.some(p => p.id === id)
    if (!exists(a) || !exists(b)) {
      lastError.value = 'One of the linked people no longer exists.'
      return null
    }
    const duplicate = marriages.value.some(m =>
      (m.person_a_id === a && m.person_b_id === b) ||
      (m.person_a_id === b && m.person_b_id === a)
    )
    if (duplicate) {
      lastError.value = 'These two people are already married.'
      return null
    }
    // Single-spouse model: the layout renders each person in exactly one
    // couple unit, so a second concurrent marriage would be invisible.
    // (Remarriage after divorce works: removeMarriage() first, then re-link.)
    const married = (id) => marriages.value.some(m => m.person_a_id === id || m.person_b_id === id)
    if (married(a) || married(b)) {
      lastError.value = 'Only one spouse per person is supported. Remove the current marriage first (children stay linked).'
      return null
    }
    pushHistory()
    const newMarriage = {
      id: nextMarriageId(),
      person_a_id: '',
      person_b_id: '',
      marriage_date: '',
      notes: '',
      ...marriage
    }
    marriages.value.push(newMarriage)
    persist()
    return newMarriage
  }

  function removeMarriage(marriageId) {
    if (!requireEdit('edit marriages')) return false
    if (!marriages.value.some(m => m.id === marriageId)) {
      lastError.value = 'Marriage not found.'
      return false
    }
    pushHistory()
    marriages.value = marriages.value.filter(m => m.id !== marriageId)
    // Children keep their father_id/mother_id; the tree layout falls back to
    // showing them under a single parent so nobody vanishes after a divorce.
    persist()
    return true
  }

  function addChild(fatherId, motherId) {
    if (!requireEdit('add children')) return null
    pushHistory()
    const child = addPersonInner({
      first_name: 'New',
      last_name: 'Person',
      first_name_ar: 'جديد',
      last_name_ar: '',
      father_id: fatherId || null,
      mother_id: motherId || null
    })
    if (child) selectedPersonId.value = child.id
    persist()
    return child
  }

  // addPerson() pushes history + checks edit; inner variant lets addChild /
  // addSpouse / addParents push exactly one history entry AND one persist
  // per user action (callers persist after all writes are done).
  function addPersonInner(person) {
    const newPerson = {
      id: nextId(),
      first_name: '',
      last_name: '',
      first_name_ar: '',
      last_name_ar: '',
      maiden_name: '',
      maiden_name_ar: '',
      gender: 'Male',
      birthday: '',
      father_id: null,
      mother_id: null,
      religion: '',
      national_id: '',
      registration: '',
      notes: '',
      photo_url: '',
      ...sanitizePersonInput(person)
    }
    people.value.push(newPerson)
    return newPerson
  }

  function addSpouse(personId) {
    if (!requireEdit('add a spouse')) return null
    const person = people.value.find(p => p.id === personId)
    if (!person) {
      lastError.value = 'Person not found.'
      return null
    }
    if (getMarriagesForPerson(personId).length > 0) {
      lastError.value = 'This person already has a spouse. Only one spouse per person is supported.'
      return null
    }
    pushHistory()
    const spouse = addPersonInner({
      first_name: 'New',
      last_name: 'Spouse',
      first_name_ar: 'جديد',
      last_name_ar: '',
      gender: person.gender === 'Male' ? 'Female' : 'Male'
    })
    const m = {
      id: nextMarriageId(),
      person_a_id: personId,
      person_b_id: spouse.id,
      marriage_date: '',
      notes: ''
    }
    marriages.value.push(m)
    persist()

    selectedPersonId.value = spouse.id
    return spouse
  }

  function addParents(personId) {
    if (!requireEdit('add parents')) return null
    const person = people.value.find(p => p.id === personId)
    if (!person) {
      lastError.value = 'Person not found.'
      return null
    }
    // Never silently orphan an existing parent set: adding is only allowed
    // when both slots are empty. (Filling a single missing father/mother is
    // a future enhancement; for now edit the person instead.)
    if (person.father_id || person.mother_id) {
      lastError.value = 'This person already has parents. Delete or reassign them first — adding would orphan the existing parents.'
      return null
    }
    pushHistory()
    const father = addPersonInner({ first_name: 'New', last_name: 'Father', first_name_ar: 'أب', last_name_ar: 'جديد', gender: 'Male' })
    const mother = addPersonInner({ first_name: 'New', last_name: 'Mother', first_name_ar: 'أم', last_name_ar: 'جديدة', gender: 'Female' })
    marriages.value.push({ id: nextMarriageId(), person_a_id: father.id, person_b_id: mother.id, marriage_date: '', notes: '' })

    // Append the new parents at the END of the array. The tree layout
    // attaches each couple under its earlier-established parent set, so
    // when the other spouse already has parents the couple stays in their
    // tree and the new parents render beside them as in-laws (both spouses
    // stay connected to their own parents). When neither spouse has
    // parents, the couple attaches under the new parents normally.
    people.value = [
      ...people.value.filter(p => p.id !== father.id && p.id !== mother.id),
      people.value.find(p => p.id === father.id),
      people.value.find(p => p.id === mother.id)
    ]

    person.father_id = father.id
    person.mother_id = mother.id
    persist()
    selectedPersonId.value = father.id
    return { father, mother }
  }

  // ── collapse ──

  function toggleCollapse(personId) {
    const s = new Set(collapsedIds.value)
    if (s.has(personId)) {
      s.delete(personId)
    } else {
      s.add(personId)
    }
    collapsedIds.value = s
  }

  // ── computed ──

  const treeData = computed(() => ({
    people: people.value,
    marriages: marriages.value
  }))

  function getPersonById(id) {
    return people.value.find(p => p.id === id) || null
  }

  function getMarriagesForPerson(id) {
    return marriages.value.filter(m => m.person_a_id === id || m.person_b_id === id)
  }

  function getSpouseInMarriage(marriage, personId) {
    const spouseId = marriage.person_a_id === personId ? marriage.person_b_id : marriage.person_a_id
    return getPersonById(spouseId)
  }

  return {
    people,
    marriages,
    collapsedIds,
    selectedPersonId,
    treeData,
    // NOTE: this is the injected ref (auth-driven when provided, local
    // default otherwise). Inject via useFamilyTree({ canEdit }) on the FIRST
    // call only — later calls reuse the already-active ref.
    canEdit: activeCanEdit,
    canViewAdminFields: activeCanViewAdminFields,
    lastError,
    loadState,
    canUndo,
    canRedo,
    loadData,
    unload,
    resetToSeed,
    updatePerson,
    addPerson,
    deletePerson,
    addMarriage,
    removeMarriage,
    addChild,
    addSpouse,
    addParents,
    toggleCollapse,
    getPersonById,
    getMarriagesForPerson,
    getSpouseInMarriage,
    undo,
    redo,
    clearHistory,
    startSync,
    stopSyncing
  }
}
