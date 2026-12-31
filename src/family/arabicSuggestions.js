const MAX_GENERATED_VARIANTS = 32
const MAX_SUGGESTIONS = 7

const MULTI_CHARACTER_OPTIONS = {
  aa: [['ا', 0]],
  ai: [['ي', 0], ['اي', 1]],
  ay: [['ي', 0], ['اي', 1]],
  ch: [['ش', 0], ['تش', 1]],
  dh: [['ذ', 0], ['ظ', 1]],
  ee: [['ي', 0]],
  ei: [['ي', 0], ['اي', 1]],
  ey: [['ي', 0], ['اي', 1]],
  gh: [['غ', 0]],
  ii: [['ي', 0]],
  kh: [['خ', 0]],
  oo: [['و', 0]],
  ou: [['و', 0]],
  ph: [['ف', 0]],
  sh: [['ش', 0]],
  th: [['ث', 0], ['ذ', 1]]
}

const CONSONANT_OPTIONS = {
  b: [['ب', 0]],
  c: [['ك', 0], ['س', 1]],
  d: [['د', 0], ['ض', 2]],
  f: [['ف', 0]],
  g: [['ج', 0], ['غ', 1]],
  h: [['ه', 0], ['ح', 1]],
  j: [['ج', 0]],
  k: [['ك', 0], ['ق', 1]],
  l: [['ل', 0]],
  m: [['م', 0]],
  n: [['ن', 0]],
  p: [['ب', 0]],
  q: [['ق', 0], ['ك', 2]],
  r: [['ر', 0]],
  s: [['س', 0], ['ص', 2]],
  t: [['ت', 0], ['ط', 2]],
  v: [['ف', 0]],
  w: [['و', 0]],
  x: [['كس', 0]],
  y: [['ي', 0]],
  z: [['ز', 0], ['ذ', 1], ['ظ', 2]]
}

const ARABIZI_OPTIONS = {
  2: [['ء', 0], ['ق', 1]],
  3: [['ع', 0]],
  5: [['خ', 0]],
  6: [['ط', 0]],
  7: [['ح', 0]],
  8: [['ق', 0], ['غ', 1]],
  9: [['ص', 0]]
}

function normalizeLatin(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9'\- ]/g, '')
    .trim()
}

function getOptions(word, index, atStart) {
  const remaining = word.slice(index)
  const atEnd = index === word.length - 1

  for (const sequence of Object.keys(MULTI_CHARACTER_OPTIONS)) {
    if (remaining.startsWith(sequence)) {
      return { options: MULTI_CHARACTER_OPTIONS[sequence], length: sequence.length }
    }
  }

  const character = word[index]
  if (ARABIZI_OPTIONS[character]) {
    return { options: ARABIZI_OPTIONS[character], length: 1 }
  }
  if (CONSONANT_OPTIONS[character]) {
    return { options: CONSONANT_OPTIONS[character], length: 1 }
  }
  if (character === 'a') {
    if (atStart) return { options: [['أ', 0], ['ا', 1]], length: 1 }
    if (atEnd) return { options: [['ا', 0], ['ة', 0], ['ى', 1], ['', 1]], length: 1 }
    return { options: [['', 0], ['ا', 1]], length: 1 }
  }
  if (character === 'e') {
    if (atStart) return { options: [['إ', 0], ['ي', 1]], length: 1 }
    if (atEnd) return { options: [['', 0], ['ي', 1], ['ة', 2]], length: 1 }
    return { options: [['', 0], ['ي', 1]], length: 1 }
  }
  if (character === 'i') {
    if (atStart) return { options: [['إ', 0], ['ي', 1]], length: 1 }
    return { options: [['ي', 0], ['', 2]], length: 1 }
  }
  if (character === 'o' || character === 'u') {
    return {
      options: atStart ? [['أو', 0], ['و', 1]] : [['و', 0], ['', 2]],
      length: 1
    }
  }
  if (character === "'" || character === '-') {
    return { options: [['ء', 1], ['', 0]], length: 1 }
  }
  if (character === ' ') {
    return { options: [[' ', 0]], length: 1 }
  }
  return { options: [[character, 0]], length: 1 }
}

function expandVariants(word) {
  let states = [{ text: '', score: 0 }]

  for (let index = 0; index < word.length;) {
    const { options, length } = getOptions(word, index, index === 0)
    const next = []

    for (const state of states) {
      for (const [text, score] of options) {
        next.push({ text: state.text + text, score: state.score + score })
      }
    }

    const unique = new Map()
    for (const state of next.sort((a, b) => a.score - b.score || a.text.length - b.text.length)) {
      if (!unique.has(state.text)) unique.set(state.text, state)
    }
    states = [...unique.values()].slice(0, MAX_GENERATED_VARIANTS)
    index += length
  }

  return states
    .filter(state => state.text.trim())
    .sort((a, b) => a.score - b.score || a.text.length - b.text.length)
    .map(state => state.text)
}

export function getArabicNameSuggestions(latinText, knownNames = []) {
  const query = normalizeLatin(latinText)
  if (query.length < 2 || !/[a-z0-9]/.test(query) || /[\u0600-\u06ff]/.test(latinText)) {
    return []
  }

  const suggestions = []
  const seen = new Set()
  const add = (text, source) => {
    const value = String(text || '').trim()
    if (!value || seen.has(value) || suggestions.length >= MAX_SUGGESTIONS) return
    seen.add(value)
    suggestions.push({ value, source })
  }

  const knownMatches = knownNames
    .map(name => ({ ...name, normalized: normalizeLatin(name.latin) }))
    .filter(name => name.arabic && name.normalized.includes(query))
    .sort((a, b) => {
      const aExact = a.normalized === query ? 0 : 1
      const bExact = b.normalized === query ? 0 : 1
      const aPrefix = a.normalized.startsWith(query) ? 0 : 1
      const bPrefix = b.normalized.startsWith(query) ? 0 : 1
      return aExact - bExact || aPrefix - bPrefix || a.normalized.length - b.normalized.length
    })

  for (const match of knownMatches) add(match.arabic, 'Existing name')
  for (const variant of expandVariants(query)) add(variant, 'Suggested transliteration')

  return suggestions
}
