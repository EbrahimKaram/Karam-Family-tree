import { describe, expect, it } from 'vitest'
import { getArabicNameSuggestions } from '../../src/family/arabicSuggestions'

describe('Arabic name suggestions', () => {
  it('prefers an exact Arabic spelling already stored in the family tree', () => {
    const suggestions = getArabicNameSuggestions('Karam', [
      { latin: 'Karam', arabic: 'كرم' },
      { latin: 'Kareem', arabic: 'كريم' }
    ])

    expect(suggestions[0]).toEqual({ value: 'كرم', source: 'Existing name' })
  })

  it('matches existing names by an unaccented Latin prefix', () => {
    const suggestions = getArabicNameSuggestions('mich', [
      { latin: 'Michel', arabic: 'ميشال' }
    ])

    expect(suggestions[0].value).toBe('ميشال')
  })

  it('generates local transliteration variants for a new Latin name', () => {
    const suggestions = getArabicNameSuggestions('Karam')
    const values = suggestions.map(suggestion => suggestion.value)

    expect(values).toContain('كرم')
    expect(values).toContain('كارم')
  })

  it('does not offer suggestions for Arabic input or very short Latin input', () => {
    expect(getArabicNameSuggestions('كرم')).toEqual([])
    expect(getArabicNameSuggestions('k')).toEqual([])
  })
})
