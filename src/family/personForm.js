const NAME_FIELDS = ['first_name', 'last_name', 'first_name_ar', 'last_name_ar']

export function createPersonDraft(overrides = {}) {
  return {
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
    ...overrides
  }
}

export function normalizePerson(person) {
  const normalized = { ...person }
  for (const key of [...NAME_FIELDS, 'birthday', 'religion', 'national_id', 'registration', 'notes', 'photo_url']) {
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

export function personDisplayName(person) {
  const english = ((person?.first_name || '') + ' ' + (person?.last_name || '')).trim()
  if (english) return english
  const arabic = ((person?.first_name_ar || '') + ' ' + (person?.last_name_ar || '')).trim()
  return arabic || 'Unnamed'
}
