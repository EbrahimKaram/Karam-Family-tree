import { describe, it, expect, beforeEach } from 'vitest'
import { localRepository } from '../../src/family/localRepository'

beforeEach(() => {
  localStorage.clear()
})

describe('localRepository', () => {
  it('round-trips a snapshot', async () => {
    const snap = {
      people: [{ id: 'p1', first_name: 'A' }],
      marriages: [{ id: 'm1', person_a_id: 'p1', person_b_id: 'p2' }]
    }
    await localRepository.save(snap)
    expect(await localRepository.load()).toEqual(snap)
  })

  it('returns null when empty, corrupt, or version-mismatched', async () => {
    expect(await localRepository.load()).toBeNull()
    localStorage.setItem('karam-family-tree', 'not-json{')
    expect(await localRepository.load()).toBeNull()
    localStorage.setItem('karam-family-tree', JSON.stringify({ version: 999, people: [], marriages: [] }))
    expect(await localRepository.load()).toBeNull()
    localStorage.setItem('karam-family-tree', JSON.stringify({ version: 1, people: 'x' }))
    expect(await localRepository.load()).toBeNull()
  })

  it('notifies subscribers on storage events from other tabs', async () => {
    const seen = []
    const stop = localRepository.subscribe((snap) => seen.push(snap))
    // storage events fire only in OTHER documents; the listener re-reads
    // current storage, so seed it the way another tab's save() would have
    localStorage.setItem('karam-family-tree', JSON.stringify({ version: 1, people: [{ id: 'p9' }], marriages: [] }))
    window.dispatchEvent(new StorageEvent('storage', { key: 'karam-family-tree' }))
    // unrelated keys are ignored
    window.dispatchEvent(new StorageEvent('storage', { key: 'something-else' }))
    expect(seen.length).toBe(1)
    expect(seen[0].people).toEqual([{ id: 'p9' }])
    stop()
  })

  it('rejects non-image / oversized uploads', async () => {
    await expect(localRepository.uploadPhoto('p1', new File(['x'], 'a.txt', { type: 'text/plain' })))
      .rejects.toThrow(/image/i)
    const big = new File([new Uint8Array(600 * 1024)], 'big.png', { type: 'image/png' })
    await expect(localRepository.uploadPhoto('p1', big)).rejects.toThrow(/500 KB/i)
  })

  it('returns a data URL for small images', async () => {
    const url = await localRepository.uploadPhoto('p1', new File(['hi'], 'a.png', { type: 'image/png' }))
    expect(url.startsWith('data:image/png')).toBe(true)
  })
})
