import { ref, computed } from 'vue'
import seedData from '../data/people.json'

const STORAGE_KEY = 'karam-family-tree'
// Bump when the stored schema changes so old/incompatible payloads fall back
// to seed instead of silently wiping user edits.
const STORAGE_VERSION = 1
const HISTORY_LIMIT = 50

const people = ref([])
const marriages = ref([])
const collapsedIds = ref(new Set())
const selectedPersonId = ref(null)

// ── Phase 3 hook: edit permission ─────────────────────────────────────
// Local-only for now (single user => always editable). When Google sign-in
// lands, wire this to the auth role: `canEdit.value = role === 'editor'`.
// Every mutation below goes through requireEdit(), so viewers become
// read-only in one place. Server-side RLS remains the real enforcement;
// this flag is UX-only.
const canEdit = ref(true)
// Last guard/gate rejection, for UI feedback (alert/toast) and tests.
// Composable stays UI-agnostic: it never calls alert()/confirm() itself.
const lastError = ref('')

// ── Undo (local-only) ─────────────────────────────────────────────────
// Snapshot-based; covers people + marriages. collapsedIds/selection are
// view state and intentionally excluded.
// Phase 2 note: when Supabase becomes the source of truth, undo should
// operate on the same snapshots and then sync (push snapshot or op-log
// to the server). Keep mutations synchronous here so tests stay simple;
// add the async sync as a separate layer, not inside undo().
const past = ref([])
const future = ref([])

const canUndo = computed(() => past.value.length > 0)
const canRedo = computed(() => future.value.length > 0)

function snapshot() {
  return {
    people: JSON.parse(JSON.stringify(people.value)),
    marriages: JSON.parse(JSON.stringify(marriages.value))
  }
}

function pushHistory() {
  past.value.push(snapshot())
  if (past.value.length > HISTORY_LIMIT) past.value.shift()
  future.value = []
}

function restore(snap) {
  people.value = JSON.parse(JSON.stringify(snap.people))
  marriages.value = JSON.parse(JSON.stringify(snap.marriages))
  if (selectedPersonId.value && !people.value.some(p => p.id === selectedPersonId.value)) {
    selectedPersonId.value = null
  }
  saveToStorage()
}

function undo() {
  if (!canUndo.value) return false
  if (!requireEdit('read-only')) return false
  future.value.push(snapshot())
  restore(past.value.pop())
  return true
}

function redo() {
  if (!canRedo.value) return false
  if (!requireEdit('read-only')) return false
  past.value.push(snapshot())
  restore(future.value.pop())
  return true
}

function clearHistory() {
  past.value = []
  future.value = []
}

let _nextId = 1000

function nextId() {
  return 'p' + (_nextId++)
}

function nextMarriageId() {
  return 'm' + (_nextId++)
}

function requireEdit(action = 'edit') {
  if (canEdit.value) return true
  lastError.value = `You don't have permission to ${action}. Ask an editor for access.`
  return false
}

function saveToStorage() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      version: STORAGE_VERSION,
      people: people.value,
      marriages: marriages.value
    }))
  } catch {
    // Quota/private-mode: keep in-memory state, surface for UI if needed.
    lastError.value = 'Could not save to this browser (storage unavailable).'
  }
}

export function useFamilyTree() {

  function loadData() {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored) {
      try {
        const parsed = JSON.parse(stored)
        if (parsed && parsed.version !== STORAGE_VERSION && parsed.version !== undefined) {
          // Version mismatch: fall back to seed rather than squeeze old data
          // into a new schema and corrupt it.
          loadSeedData()
        } else {
          people.value = parsed.people || []
          marriages.value = parsed.marriages || []
        }
      } catch {
        loadSeedData()
      }
    } else {
      loadSeedData()
    }
    clearHistory()
    // Set next ID counter above any existing IDs
    const allIds = [
      ...people.value.map(p => p.id),
      ...marriages.value.map(m => m.id)
    ]
    allIds.forEach(id => {
      const num = parseInt(String(id || '').replace(/\D/g, ''), 10)
      if (!isNaN(num) && num >= _nextId) _nextId = num + 1
    })
  }

  function loadSeedData() {
    people.value = seedData.people.map(p => ({ ...p }))
    marriages.value = seedData.marriages.map(m => ({ ...m }))
    saveToStorage()
  }

  function resetToSeed() {
    if (!requireEdit('reset the data')) return false
    pushHistory()
    localStorage.removeItem(STORAGE_KEY)
    loadSeedDataWithoutHistory()
    return true
  }

  // loadSeedData() pushes nothing; resetToSeed pushes once before replacing.
  function loadSeedDataWithoutHistory() {
    people.value = seedData.people.map(p => ({ ...p }))
    marriages.value = seedData.marriages.map(m => ({ ...m }))
    saveToStorage()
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
    people.value[i] = { ...people.value[i], ...updated }
    saveToStorage()
    return true
  }

  function addPerson(person) {
    if (!requireEdit('add people')) return null
    pushHistory()
    const newPerson = {
      id: nextId(),
      first_name: '',
      last_name: '',
      first_name_ar: '',
      last_name_ar: '',
      gender: 'Male',
      birthday: '',
      father_id: null,
      mother_id: null,
      religion: '',
      national_id: '',
      registration: '',
      notes: '',
      photo_url: '',
      ...person
    }
    people.value.push(newPerson)
    saveToStorage()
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
    saveToStorage()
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
    saveToStorage()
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
    saveToStorage()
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
    return child
  }

  // addPerson() pushes history + checks edit; inner variant lets addChild /
  // addSpouse / addParents push exactly one history entry per user action.
  function addPersonInner(person) {
    const newPerson = {
      id: nextId(),
      first_name: '',
      last_name: '',
      first_name_ar: '',
      last_name_ar: '',
      gender: 'Male',
      birthday: '',
      father_id: null,
      mother_id: null,
      religion: '',
      national_id: '',
      registration: '',
      notes: '',
      photo_url: '',
      ...person
    }
    people.value.push(newPerson)
    saveToStorage()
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
    saveToStorage()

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
    saveToStorage()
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
    canEdit,
    lastError,
    canUndo,
    canRedo,
    loadData,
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
    clearHistory
  }
}
