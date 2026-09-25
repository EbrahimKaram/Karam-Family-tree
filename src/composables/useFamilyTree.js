import { ref, computed } from 'vue'
import seedData from '../data/people.json'

const STORAGE_KEY = 'karam-family-tree'

const people = ref([])
const marriages = ref([])
const collapsedIds = ref(new Set())
const selectedPersonId = ref(null)

let _nextId = 1000

function nextId() {
  return 'p' + (_nextId++)
}

function nextMarriageId() {
  return 'm' + (_nextId++)
}

function saveToStorage() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({
    people: people.value,
    marriages: marriages.value
  }))
}

export function useFamilyTree() {

  function loadData() {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored) {
      try {
        const parsed = JSON.parse(stored)
        people.value = parsed.people || []
        marriages.value = parsed.marriages || []
      } catch {
        loadSeedData()
      }
    } else {
      loadSeedData()
    }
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
    localStorage.removeItem(STORAGE_KEY)
    loadSeedData()
  }

  // ── CRUD ──

  function updatePerson(updated) {
    const i = people.value.findIndex(p => p.id === updated.id)
    if (i > -1) {
      people.value[i] = { ...people.value[i], ...updated }
    }
    saveToStorage()
  }

  function addPerson(person) {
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
  }

  function addMarriage(marriage) {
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
    marriages.value = marriages.value.filter(m => m.id !== marriageId)
    // Children keep their father_id/mother_id; the tree layout falls back to
    // showing them under a single parent so nobody vanishes after a divorce.
    saveToStorage()
  }

  function addChild(fatherId, motherId) {
    const child = addPerson({
      first_name: 'New',
      last_name: 'Person',
      first_name_ar: 'جديد',
      last_name_ar: '',
      father_id: fatherId || null,
      mother_id: motherId || null
    })
    selectedPersonId.value = child.id
    return child
  }

  function addSpouse(personId) {
    const person = people.value.find(p => p.id === personId)
    if (!person) return null

    const spouse = addPerson({
      first_name: 'New',
      last_name: 'Spouse',
      first_name_ar: 'جديد',
      last_name_ar: '',
      gender: person.gender === 'Male' ? 'Female' : 'Male'
    })

    addMarriage({
      person_a_id: personId,
      person_b_id: spouse.id
    })

    selectedPersonId.value = spouse.id
    return spouse
  }

  function addParents(personId) {
    const person = people.value.find(p => p.id === personId)
    if (!person) return

    const father = addPerson({ first_name: 'New', last_name: 'Father', first_name_ar: 'أب', last_name_ar: 'جديد', gender: 'Male' })
    const mother = addPerson({ first_name: 'New', last_name: 'Mother', first_name_ar: 'أم', last_name_ar: 'جديدة', gender: 'Female' })
    addMarriage({ person_a_id: father.id, person_b_id: mother.id })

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
    getSpouseInMarriage
  }
}
