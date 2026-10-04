/**
 * localRepository — browser-localStorage backend (dev default + offline
 * fallback). Implements the FamilyRepository interface.
 */
import './repository'

const STORAGE_KEY = 'karam-family-tree'
const STORAGE_VERSION = 1

function readStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    // Version mismatch or shape drift: treat as empty so the caller seeds
    // instead of squeezing old data into a new schema.
    if (parsed && parsed.version !== undefined && parsed.version !== STORAGE_VERSION) return null
    if (!Array.isArray(parsed.people) || !Array.isArray(parsed.marriages)) return null
    return { people: parsed.people, marriages: parsed.marriages }
  } catch {
    return null
  }
}

export const localRepository = {
  async load() {
    return readStorage()
  },

  async save(snap) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        version: STORAGE_VERSION,
        people: snap.people,
        marriages: snap.marriages
      }))
    } catch {
      throw new Error('Could not save to this browser (storage unavailable).')
    }
  },

  /** Multi-tab sync: another tab's save() arrives as a storage event. */
  subscribe(cb) {
    const onStorage = (e) => {
      if (e.key !== STORAGE_KEY) return
      const snap = readStorage()
      if (snap) cb(snap)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  },

  /** Local mode has no bucket: persist small avatars as data URLs. */
  async uploadPhoto(_personId, file) {
    if (!file || !file.type.startsWith('image/')) {
      throw new Error('Please choose an image file.')
    }
    if (file.size > 500 * 1024) {
      throw new Error('Image is too large for local mode (max 500 KB). Use Supabase for bigger photos.')
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result)
      reader.onerror = () => reject(new Error('Could not read the image file.'))
      reader.readAsDataURL(file)
    })
  }
}
