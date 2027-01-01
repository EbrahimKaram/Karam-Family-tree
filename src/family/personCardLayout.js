import { personMaidenName } from './personForm'

export const BASE_CARD_HEIGHT = 120
export const CARD_NAME_LINE_HEIGHT = 12

export function wrapCardText(value, maxCharacters) {
  const text = String(value || '').trim().replace(/\s+/g, ' ')
  if (!text) return []

  const lines = []
  let current = ''
  for (const word of text.split(' ')) {
    const candidate = current ? `${current} ${word}` : word
    if (characterCount(candidate) <= maxCharacters) {
      current = candidate
      continue
    }

    if (current) {
      lines.push(current)
      current = ''
    }

    for (const character of Array.from(word)) {
      const next = current + character
      if (current && characterCount(next) > maxCharacters) {
        lines.push(current)
        current = character
      } else {
        current = next
      }
    }
  }
  if (current) lines.push(current)
  return lines
}

export function personCardLayout(person) {
  const englishName = ((person?.first_name || '') + ' ' + (person?.last_name || '')).trim()
  const arabicName = ((person?.first_name_ar || '') + ' ' + (person?.last_name_ar || '')).trim()
  const maidenName = personMaidenName(person)
  const english = wrapCardText(englishName || (arabicName ? '' : 'Unnamed'), 18)
  const arabic = wrapCardText(arabicName, 20)
  const maiden = wrapCardText(maidenName ? `née ${maidenName}` : '', 24)
  const extraLines = Math.max(0, english.length - 1)
    + Math.max(0, arabic.length - 1)
    + Math.max(0, maiden.length - 1)

  return {
    english,
    arabic,
    maiden,
    extraLines,
    height: BASE_CARD_HEIGHT + extraLines * CARD_NAME_LINE_HEIGHT
  }
}

function characterCount(value) {
  return Array.from(value).length
}
