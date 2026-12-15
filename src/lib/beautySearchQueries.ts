/** Build several OBF search strings from a noisy retailer / Amazon title. */

/**
 * Marketing words dropped from search and display.
 * Product forms (cream, lotion, cleanser, serum, milk, pads, ...) stay.
 * Stripping them makes a cream and a lotion collapse to the same query.
 */
const FLUFF = new Set(
  [
    'sunscreen',
    'sunblock',
    'lightweight',
    'non',
    'comedogenic',
    'non-comedogenic',
    'fragrance',
    'free',
    'fragrance-free',
    'reef',
    'safe',
    'ultra',
    'texture',
    'high',
    'uva',
    'uvb',
    'protection',
    'invisible',
    'finish',
    'water',
    'sweat',
    'resistant',
    'spf',
    'face',
    'body',
    'daily',
    'broad',
    'spectrum',
    'oz',
    'fl',
    'pack',
    'count',
    'with',
    'and',
    'for',
    'the',
    'new',
    'improved',
    'formulated',
    'irritated',
    'dermatologist',
    'recommended',
    'treatment',
    'skincare',
    'hydrating',
    'dual',
    'textured',
  ].map((s) => s.toLowerCase()),
)

const PRODUCT_LINES = [
  'anthelios',
  'toleriane',
  'cicaplast',
  'effaclar',
  'lipikar',
  'pure vitamin',
  'hyalu b5',
  'retinol b3',
  'mineral 89',
  'double repair',
  'daily facial',
  'oil control',
  'zero pore',
]

const LRP_LINES = new Set([
  'anthelios',
  'toleriane',
  'cicaplast',
  'effaclar',
  'lipikar',
])

/** Fix common Amazon slug truncations and tidy for search/display. */
export function repairProductName(raw: string): string {
  let name = raw
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b\d+(\.\d+)?\s*(ml|oz|g|fl\.?\s*oz)\b/gi, ' ')
    .replace(/\bpack of\s*\d+\b/gi, ' ')
    .replace(/\bspf\s*\d+(\.\d+)?\b/gi, ' ')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  // Amazon often drops the leading "La" from La Roche-Posay
  name = name.replace(/\broche\s*posay\b/gi, 'La Roche-Posay')
  name = name.replace(/\bla\s+la\s+roche-posay\b/gi, 'La Roche-Posay')

  return name.replace(/\s+/g, ' ').trim()
}

function detectLine(lower: string): string | null {
  for (const line of PRODUCT_LINES) {
    if (lower.includes(line)) return line
  }
  return null
}

function identityTokens(repaired: string): string[] {
  return repaired.split(/\s+/).filter((token) => {
    const key = token.toLowerCase().replace(/\./g, '')
    // "Vitamin" and the letter after it (C, E, B) are the product, not fluff.
    if (key === 'vitamin' || /^[a-ek]$/.test(key)) return true
    if (token.length <= 1) return false
    return !FLUFF.has(key)
  })
}

/** Brand and line words are not a variant ("Double Repair", "Gentle Clear", "Cream"). */
function isBrandOrLineToken(token: string, line: string | null): boolean {
  const key = token.toLowerCase().replace(/\./g, '')
  if (
    key === 'la' ||
    key === 'roche' ||
    key === 'posay' ||
    key === 'roche-posay' ||
    key === 'la-roche-posay'
  ) {
    return true
  }
  if (!line) return false
  return line.split(' ').includes(key)
}

function titleCaseLine(line: string): string {
  return line
    .split(' ')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

export function buildBeautySearchQueries(rawName: string): string[] {
  const repaired = repairProductName(rawName)
  if (repaired.length < 4) return []

  const line = detectLine(repaired.toLowerCase())
  const tokens = identityTokens(repaired)
  const compact = tokens.join(' ').trim()
  const queries: string[] = []

  const variantTokens = tokens.filter((token) => !isBrandOrLineToken(token, line))
  // A bare line ("Toleriane" plus marketing) has nothing else to search.
  // A real variant must be searched first — "La Roche-Posay toleriane" and
  // "Cetaphil moisturizing lotion" match a different SKU and save its INCI list.
  if (line && LRP_LINES.has(line) && variantTokens.length === 0) {
    queries.push(`La Roche-Posay ${line}`)
    queries.push(line)
  }

  if (compact) queries.push(compact)

  // Fallback only when the title did not already name a vitamin (E, B5, ...).
  // "Vitamin Booster" slugs often dropped the "C"; "Vitamin E" must not become C.
  const namesOtherVitamin = /\bvitamin\s+([abdek]\d{0,2}|b3|b5|b6|b12)\b/i.test(
    repaired,
  )
  if (
    /\bvitamin\b/i.test(repaired) &&
    !/\bvitamin\s*c\b/i.test(repaired) &&
    !namesOtherVitamin
  ) {
    const brand = tokens.find((token) => token.length > 2)
    if (brand && /\bbooster\b/i.test(repaired)) {
      queries.push(`${brand} Vitamin C Booster`)
      queries.push(`${brand} Vitamin C Booster Shot`)
    } else if (compact) {
      queries.push(compact.replace(/\bvitamin\b/i, 'Vitamin C'))
    }
  }

  const seen = new Set<string>()
  return queries.filter((query) => {
    const key = query.toLowerCase()
    if (seen.has(key) || key.length < 4) return false
    seen.add(key)
    return true
  })
}

/** Cleaner label for the UI (drops marketing fluff from Amazon slugs). */
export function cleanDisplayProductName(raw: string): string {
  const repaired = repairProductName(raw)
  const line = detectLine(repaired.toLowerCase())
  const tokens = identityTokens(repaired)
  const variantTokens = tokens.filter((token) => !isBrandOrLineToken(token, line))

  // "Toleriane" + marketing fluff has no variant — keep the brand prefix.
  // Do not collapse "Toleriane Double Repair Moisturizer" to the line name.
  if (line && LRP_LINES.has(line) && variantTokens.length === 0) {
    return `La Roche-Posay ${titleCaseLine(line)}`
  }

  if (tokens.length >= 2) return tokens.slice(0, 8).join(' ')
  if (tokens.length === 1 && line && LRP_LINES.has(line)) {
    return `La Roche-Posay ${titleCaseLine(line)}`
  }
  return tokens.join(' ') || repaired
}
