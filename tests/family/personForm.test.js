import { describe, expect, it } from 'vitest'
import {
  createPersonDraft,
  normalizePerson,
  personDisplayName,
  validatePerson
} from '../../src/family/personForm'

describe('person form helpers', () => {
  it('creates an empty person draft without an id', () => {
    const draft = createPersonDraft()
    expect(draft.id).toBeUndefined()
    expect(draft.first_name).toBe('')
    expect(draft.maiden_name).toBe('')
    expect(draft.gender).toBe('Male')
  })

  it('requires a visible English or Arabic name', () => {
    expect(validatePerson(createPersonDraft())).toMatch(/name/i)
    expect(validatePerson(createPersonDraft({ first_name_ar: 'ليلى' }))).toBe('')
  })

  it('trims submitted fields without changing relationship ids', () => {
    const normalized = normalizePerson({
      ...createPersonDraft(),
      first_name: '  George  ',
      maiden_name: '  Haddad  ',
      father_id: 'p1',
      notes: '  family note  '
    })
    expect(normalized.first_name).toBe('George')
    expect(normalized.maiden_name).toBe('Haddad')
    expect(normalized.notes).toBe('family note')
    expect(normalized.father_id).toBe('p1')
  })

  it('uses Arabic names for display when English names are absent', () => {
    expect(personDisplayName(createPersonDraft({ first_name_ar: 'ليلى', last_name_ar: 'كرم' })))
      .toBe('ليلى كرم')
  })

  it('includes a maiden name only for female display names', () => {
    expect(personDisplayName(createPersonDraft({
      first_name: 'Marie',
      last_name: 'Karam',
      maiden_name: 'Haddad',
      gender: 'Female'
    }))).toBe('Marie Karam (née Haddad)')
    expect(personDisplayName(createPersonDraft({
      first_name: 'Marie',
      last_name: 'Karam',
      maiden_name: 'Haddad',
      gender: 'Male'
    }))).toBe('Marie Karam')
  })
})
