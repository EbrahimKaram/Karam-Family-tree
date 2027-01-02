import { describe, it, expect, beforeEach } from 'vitest'
import { useFamilyTree } from '../../src/family/useFamilyTree'
import { localRepository } from '../../src/family/localRepository'

const t = useFamilyTree()

async function resetToSeedState() {
  localStorage.clear()
  // restore the real local backend (other suites may inject fakes) and
  // re-subscribe cleanly — loadData replaces the previous listener
  useFamilyTree({ repository: localRepository })
  t.canEdit.value = true
  t.canViewAdminFields.value = true
  await t.loadData()
}

beforeEach(async () => {
  await resetToSeedState()
})

describe('seed', () => {
  it('loads the bundled seed data', () => {
    expect(t.people.value.length).toBe(8)
    expect(t.marriages.value.length).toBe(2)
  })
})

describe('single-spouse guards', () => {
  it('blocks addSpouse when the person is already married', () => {
    // p1 (George) is married to p2 in the seed
    const res = t.addSpouse('p1')
    expect(res).toBeNull()
    expect(t.lastError.value).toMatch(/already has a spouse/i)
    expect(t.people.value.length).toBe(8)
  })

  it('allows addSpouse for a single person', () => {
    // p5 (Antoine) is single in the seed
    const spouse = t.addSpouse('p5')
    expect(spouse).not.toBeNull()
    expect(t.getMarriagesForPerson('p5').length).toBe(1)
  })

  it('blocks addMarriage duplicates, self-links and second spouses', () => {
    expect(t.addMarriage({ person_a_id: 'p1', person_b_id: 'p2' })).toBeNull() // duplicate
    expect(t.addMarriage({ person_a_id: 'p5', person_b_id: 'p5' })).toBeNull() // self
    expect(t.addMarriage({ person_a_id: 'p1', person_b_id: 'p5' })).toBeNull() // p1 taken
    expect(t.addMarriage({ person_a_id: '', person_b_id: 'p5' })).toBeNull() // missing
    expect(t.marriages.value.length).toBe(2)
  })

  it('allows remarriage after divorce (removeMarriage clears the slot)', () => {
    expect(t.removeMarriage('m1')).toBe(true)
    const m = t.addMarriage({ person_a_id: 'p1', person_b_id: 'p5' })
    expect(m).not.toBeNull()
  })

  it('removeMarriage keeps children linked to their parents', () => {
    // m2 = Joseph + Nadia, parents of Sara (p7)
    expect(t.removeMarriage('m2')).toBe(true)
    const sara = t.getPersonById('p7')
    expect(sara.father_id).toBe('p3')
    expect(sara.mother_id).toBe('p4')
  })
})

describe('addParents guard', () => {
  it('blocks overwriting an existing parent set (no silent orphans)', () => {
    // p3 (Joseph) already has p1/p2
    const res = t.addParents('p3')
    expect(res).toBeNull()
    expect(t.lastError.value).toMatch(/already has parents/i)
    expect(t.people.value.length).toBe(8)
  })

  it('creates a father+mother couple for a root person', () => {
    const res = t.addParents('p1')
    expect(res).not.toBeNull()
    const p1 = t.getPersonById('p1')
    expect(p1.father_id).toBe(res.father.id)
    expect(p1.mother_id).toBe(res.mother.id)
    // the new parents are married to each other
    expect(t.getMarriagesForPerson(res.father.id).length).toBe(1)
  })
})

describe('undo / redo', () => {
  it('undoes addPerson and redoes it', () => {
    const n = t.people.value.length
    t.addPerson({ first_name: 'Test' })
    expect(t.people.value.length).toBe(n + 1)
    expect(t.canUndo.value).toBe(true)
    expect(t.undo()).toBe(true)
    expect(t.people.value.length).toBe(n)
    expect(t.canRedo.value).toBe(true)
    expect(t.redo()).toBe(true)
    expect(t.people.value.length).toBe(n + 1)
  })

  it('undoes delete (person, marriages and parent refs come back)', () => {
    expect(t.deletePerson('p1')).toBe(true)
    expect(t.getPersonById('p1')).toBeNull()
    expect(t.undo()).toBe(true)
    expect(t.getPersonById('p1')).not.toBeNull()
    expect(t.marriages.value.some(m => m.id === 'm1')).toBe(true)
    expect(t.getPersonById('p3').father_id).toBe('p1')
  })

  it('undoes updatePerson', () => {
    t.updatePerson({ id: 'p3', first_name: 'Changed' })
    expect(t.getPersonById('p3').first_name).toBe('Changed')
    t.undo()
    expect(t.getPersonById('p3').first_name).toBe('Joseph')
  })

  it('a new action clears the redo stack', () => {
    t.addPerson({ first_name: 'A' })
    t.undo()
    expect(t.canRedo.value).toBe(true)
    t.addPerson({ first_name: 'B' })
    expect(t.canRedo.value).toBe(false)
  })
})

describe('canEdit gate (viewer role)', () => {
  it('blocks all mutations and surfaces lastError', () => {
    t.canEdit.value = false
    expect(t.addPerson({})).toBeNull()
    expect(t.updatePerson({ id: 'p1', first_name: 'X' })).toBe(false)
    expect(t.deletePerson('p1')).toBe(false)
    expect(t.addSpouse('p5')).toBeNull()
    expect(t.addParents('p1')).toBeNull()
    expect(t.addMarriage({ person_a_id: 'p5', person_b_id: 'p6' })).toBeNull()
    expect(t.removeMarriage('m1')).toBe(false)
    expect(t.undo()).toBe(false)
    expect(t.lastError.value).not.toBe('')
    // nothing changed
    expect(t.people.value.length).toBe(8)
    expect(t.marriages.value.length).toBe(2)
  })
})

describe('admin field gate (editor role)', () => {
  it('ignores admin-only fields while preserving normal edits', () => {
    const original = t.getPersonById('p1').religion
    t.canViewAdminFields.value = false

    expect(t.updatePerson({
      id: 'p1',
      first_name: 'Edited',
      religion: 'Private replacement',
      national_id: '123',
      registration: '456'
    })).toBe(true)

    const updated = t.getPersonById('p1')
    expect(updated.first_name).toBe('Edited')
    expect(updated.religion).toBe(original)
    expect(updated.national_id).not.toBe('123')
    expect(updated.registration).not.toBe('456')

    const created = t.addPerson({
      first_name: 'New',
      religion: 'Secret',
      national_id: '789',
      registration: '012'
    })
    expect(created.religion).toBe('')
    expect(created.national_id).toBe('')
    expect(created.registration).toBe('')
  })
})
