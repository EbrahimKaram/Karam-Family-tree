/**
 * FamilyRepository — the persistence seam.
 *
 * The tree state (useFamilyTree) talks ONLY through this interface, so
 * localStorage, Supabase, and test fakes are interchangeable. Mutations
 * stay synchronous in memory; persistence is fire-and-forget via save().
 *
 * @typedef {{ people: object[], marriages: object[] }} FamilySnapshot
 *
 * @typedef {object} FamilyRepository
 * @property {() => Promise<FamilySnapshot | null>} load
 *   Resolve the stored snapshot, or null when empty/corrupt (caller seeds).
 *   Must reject, not resolve null, when the data could not be read.
 * @property {(snap: FamilySnapshot) => Promise<void>} save
 *   Persist a snapshot. Remote implementations should debounce/coalesce, and
 *   delete only records removed since the caller last loaded or saved.
 * @property {(cb: (snap: FamilySnapshot) => void) => () => void} subscribe
 *   Listen for EXTERNAL changes (other tabs, realtime). Returns unsubscribe.
 *   Must never echo the caller's own save() back synchronously.
 * @property {(personId: string, file: File) => Promise<string>} uploadPhoto
 *   Store an avatar and resolve its public URL.
 */
