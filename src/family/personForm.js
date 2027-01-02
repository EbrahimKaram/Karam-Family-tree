const NAME_FIELDS = ['first_name', 'last_name', 'first_name_ar', 'last_name_ar']
const OPTIONAL_NAME_FIELDS = ['maiden_name', 'maiden_name_ar']
export const ADMIN_ONLY_PERSON_FIELDS = ['religion', 'national_id', 'registration']

export function createPersonDraft(overrides = {}) {
  return {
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
    ...overrides
  }
}

export function normalizePerson(person) {
  const normalized = { ...person }
  for (const key of [...NAME_FIELDS, ...OPTIONAL_NAME_FIELDS, 'birthday', ...ADMIN_ONLY_PERSON_FIELDS, 'notes', 'photo_url']) {
    if (typeof normalized[key] === 'string') normalized[key] = normalized[key].trim()
  }
  return normalized
}

export function validatePerson(person) {
  const normalized = normalizePerson(person)
  if (!NAME_FIELDS.some(key => normalized[key])) {
    return 'Enter a first or last name in English or Arabic.'
  }
  return ''
}

/**
 * The record changed while its form was open: take the new values but keep
 * what the user typed. `conflict` means both sides changed the same field.
 */
export function mergePersonForm(form, loaded, latest) {
  const merged = { ...latest }
  let conflict = false
  for (const key of Object.keys(form)) {
    if (form[key] === loaded[key]) continue
    if (latest[key] !== loaded[key] && latest[key] !== form[key]) conflict = true
    merged[key] = form[key]
  }
  return { form: merged, conflict }
}

export function personMaidenName(person) {
  if (person?.gender !== 'Female') return ''
  return person?.maiden_name || person?.maiden_name_ar || ''
}

export function personDisplayName(person) {
  const english = ((person?.first_name || '') + ' ' + (person?.last_name || '')).trim()
  const arabic = ((person?.first_name_ar || '') + ' ' + (person?.last_name_ar || '')).trim()
  const name = english || arabic
  if (!name) return 'Unnamed'
  const maidenName = personMaidenName(person)
  return maidenName ? `${name} (née ${maidenName})` : name
}
