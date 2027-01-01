import { ref } from 'vue'
import { describe, it, expect, beforeEach } from 'vitest'
import { useFamilyTree } from '../../src/family/useFamilyTree'
import { localRepository } from '../../src/family/localRepository'

/** In-memory FamilyRepository fake. */
function memoryRepository(initial = null) {
  let stored = initial ? JSON.parse(JSON.stringify(initial)) : null
  const subs = new Set()
  const repo = {
    saves: 0,
    async load() {
      return stored ? JSON.parse(JSON.stringify(stored)) : null
    },
    async save(snap) {
      stored = JSON.parse(JSON.stringify(snap))
      repo.saves++
    },
    subscribe(cb) {
      subs.add(cb)
      return () => subs.delete(cb)
    },
    emit(snap) {
      subs.forEach((cb) => cb(JSON.parse(JSON.stringify(snap))))
    },
    async uploadPhoto() {
      return 'https://cdn.test/avatar.png'
    }
  }
  return repo
}

const t = useFamilyTree()

beforeEach(async () => {
  localStorage.clear()
  t.canEdit.value = true
  useFamilyTree({ repository: localRepository, canEdit: t.canEdit })
  await t.loadData()
})

describe('repository injection', () => {
  it('loads the stored snapshot instead of seed when the repo has data', async () => {
    const repo = memoryRepository({
      people: [{ id: 'solo', first_name: 'Solo', gender: 'Male' }],
      marriages: []
    })
    useFamilyTree({ repository: repo })
    await t.loadData()
    expect(t.people.value.map(p => p.id)).toEqual(['solo'])
  })

  it('persists mutations through the injected repository', async () => {
    const repo = memoryRepository()
    useFamilyTree({ repository: repo })
    await t.loadData() // seeds (repo empty) + saves seed through the fake
    const before = repo.saves
    t.addPerson({ first_name: 'Persisted' })
    expect(repo.saves).toBe(before + 1)
    const stored = await repo.load()
    expect(stored.people.some(p => p.first_name === 'Persisted')).toBe(true)
  })

  it('does not seed an empty remote repository for a read-only user', async () => {
    const repo = memoryRepository()
    const viewer = ref(false)
    useFamilyTree({ repository: repo, canEdit: viewer })
    await t.loadData()
    expect(t.people.value).toHaveLength(8)
    expect(repo.saves).toBe(0)
  })

  it('never seeds or saves after a failed load', async () => {
    const repo = memoryRepository()
    repo.load = async () => { throw new Error('offline') }
    useFamilyTree({ repository: repo })
    expect(await t.loadData()).toBe(false)
    expect(t.loadState.value).toBe('error')
    expect(t.lastError.value).toBe('offline')
    expect(t.people.value).toEqual([])
    expect(t.addPerson({ first_name: 'Too early' })).toBeNull()
    expect(repo.saves).toBe(0)
  })

  it('unload drops the tree, stops live updates and ignores a late load', async () => {
    const data = { people: [{ id: 'solo', first_name: 'Solo', gender: 'Male' }], marriages: [] }
    const repo = memoryRepository(data)
    useFamilyTree({ repository: repo })
    await t.loadData()
    t.unload()
    repo.emit(data)
    expect(t.people.value).toEqual([])

    const late = t.loadData()
    t.unload()
    expect(await late).toBe(false)
    expect(t.people.value).toEqual([])
    expect(t.loadState.value).toBe('idle')
  })

  it('gives new people distinct IDs even next to UUID rows', async () => {
    const repo = memoryRepository({
      people: [{ id: 'c56a4180-65aa-42ec-a945-5fd21dec0538', first_name: 'A', gender: 'Male' }],
      marriages: []
    })
    useFamilyTree({ repository: repo })
    await t.loadData()
    const first = t.addPerson({ first_name: 'B' })
    const second = t.addPerson({ first_name: 'C' })
    expect(first.id).not.toBe(second.id)
  })

  it('applies external snapshots outside undo history and ignores echoes', async () => {
    const repo = memoryRepository()
    useFamilyTree({ repository: repo })
    await t.loadData()
    expect(t.canUndo.value).toBe(false)

    // echo of our own state: ignored, no history entry
    repo.emit({ people: t.people.value, marriages: t.marriages.value })
    expect(t.canUndo.value).toBe(false)

    // genuinely new remote state: applied, but not ours to undo
    const remote = {
      people: [...t.people.value, { id: 'remote-1', first_name: 'Remote', gender: 'Female' }],
      marriages: t.marriages.value
    }
    repo.emit(remote)
    expect(t.people.value.some(p => p.id === 'remote-1')).toBe(true)
    expect(t.canUndo.value).toBe(false)
  })

  it('keeps Redo through an echo with different key and row order', async () => {
    const repo = memoryRepository()
    useFamilyTree({ repository: repo })
    await t.loadData()
    t.addPerson({ first_name: 'Mine' })
    t.updatePerson({ id: 'p1', notes: 'edited' })
    t.undo()
    const first = t.people.value[0]

    const reordered = (record) => Object.fromEntries(Object.entries(record).reverse())
    repo.emit({
      people: [...t.people.value].reverse().map(reordered),
      marriages: t.marriages.value.map(reordered)
    })
    expect(t.canRedo.value).toBe(true)
    expect(t.people.value[0]).toBe(first)
  })

  it('undoes and redoes only our own changes after remote edits', async () => {
    const repo = memoryRepository()
    useFamilyTree({ repository: repo })
    await t.loadData()
    const remoteEdit = (edit) => {
      const snap = JSON.parse(JSON.stringify({ people: t.people.value, marriages: t.marriages.value }))
      edit(snap)
      repo.emit(snap)
    }
    const p1 = () => t.getPersonById('p1')

    t.updatePerson({ id: 'p1', notes: 'mine', religion: 'mine' })
    remoteEdit((snap) => {
      snap.people.push({ id: 'theirs', first_name: 'Theirs', gender: 'Male' })
      snap.people.find(p => p.id === 'p1').religion = 'theirs'
    })
    expect(t.undo()).toBe(true)
    expect(p1().notes).not.toBe('mine')
    expect(p1().religion).toBe('theirs')
    expect(t.getPersonById('theirs')).not.toBeNull()
    expect(t.redo()).toBe(true)
    expect(p1().notes).toBe('mine')
    expect(p1().religion).toBe('theirs')

    // an action whose record someone else deleted is skipped, not resurrected
    const added = t.addPerson({ first_name: 'Temp' })
    remoteEdit((snap) => { snap.people = snap.people.filter(p => p.id !== added.id) })
    expect(t.undo()).toBe(true) // falls through to the notes edit
    expect(p1().notes).not.toBe('mine')
    expect(t.getPersonById(added.id)).toBeNull()
  })

  it('never restores a second spouse or a marriage to a deleted person', async () => {
    const repo = memoryRepository()
    useFamilyTree({ repository: repo })
    await t.loadData()
    t.removeMarriage('m1') // p1 + p2
    const snap = JSON.parse(JSON.stringify({ people: t.people.value, marriages: t.marriages.value }))
    snap.marriages.push({ id: 'theirs', person_a_id: 'p1', person_b_id: 'p5' })
    repo.emit(snap)
    expect(t.undo()).toBe(false)
    expect(t.getMarriagesForPerson('p1').map(m => m.id)).toEqual(['theirs'])
  })
})
