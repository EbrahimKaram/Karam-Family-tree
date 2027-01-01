/**
 * Record-level undo and remote merging over { people, marriages }. A change
 * lists only the records that differ, so undoing it never disturbs records
 * that someone else changed.
 */

const blank = (value) => value ?? ''

function sameValue(a, b, key) {
  return blank(a[key]) === blank(b[key])
}

function sameRecord(a, b) {
  return Object.keys({ ...a, ...b }).every(key => sameValue(a, b, key))
}

function diffRecords(before, after) {
  const old = new Map(before.map((record, index) => [record.id, { record, index }]))
  const changes = []
  for (const record of after) {
    const previous = old.get(record.id)
    old.delete(record.id)
    if (!previous) changes.push({ id: record.id, before: null, after: record })
    else if (!sameRecord(previous.record, record)) {
      changes.push({ id: record.id, before: previous.record, after: record })
    }
  }
  for (const [id, { record, index }] of old) changes.push({ id, before: record, after: null, index })
  return changes
}

/** The change from one state to another, or null when nothing differs. */
export function diffState(before, after) {
  const people = diffRecords(before.people, after.people)
  const marriages = diffRecords(before.marriages, after.marriages)
  return people.length || marriages.length ? { people, marriages } : null
}

function revertRecords(records, changes, canRestore = () => true) {
  const result = [...records]
  for (const { id, before, after, index } of changes) {
    const at = result.findIndex(record => record.id === id)
    if (!before) {
      if (at > -1) result.splice(at, 1)
    } else if (!after) {
      if (at === -1 && canRestore(before, result)) result.splice(index, 0, before)
    } else if (at > -1) {
      // Only revert fields that still hold the value this change gave them.
      const record = { ...result[at] }
      for (const key of Object.keys({ ...before, ...after })) {
        if (!sameValue(before, after, key) && sameValue(record, after, key)) record[key] = before[key]
      }
      result[at] = record
    }
  }
  return result
}

const spouses = (marriage) => [marriage.person_a_id, marriage.person_b_id]

/** Undo a change on top of the current state, which may have moved on since. */
export function revertChange(state, change) {
  const people = revertRecords(state.people, change.people)
  const ids = new Set(people.map(person => person.id))
  const marriages = revertRecords(state.marriages, change.marriages, (restored, current) =>
    !current.some(other => spouses(other).some(id => spouses(restored).includes(id)))
  )
  const existing = (id) => (id && !ids.has(id) ? null : id)
  return {
    people: people.map(person => ({
      ...person,
      father_id: existing(person.father_id),
      mother_id: existing(person.mother_id)
    })),
    marriages: marriages.filter(marriage => spouses(marriage).every(id => ids.has(id)))
  }
}

/**
 * Apply an external record list. Unchanged records keep their object and
 * position; returns `current` itself when nothing differs.
 */
export function mergeRecords(current, incoming) {
  const next = new Map(incoming.map(record => [record.id, record]))
  const merged = []
  let changed = false
  for (const record of current) {
    const update = next.get(record.id)
    next.delete(record.id)
    if (update && sameRecord(record, update)) merged.push(record)
    else {
      changed = true
      if (update) merged.push({ ...update })
    }
  }
  for (const record of next.values()) merged.push({ ...record })
  return changed || next.size ? merged : current
}
