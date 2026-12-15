import {
  formatIngredientDisplay,
  normalizeIngredient,
} from '../src/lib/normalizeIngredient.ts'
import { parseIngredients } from '../src/lib/parseIngredients.ts'
import { computeSuspects } from '../src/lib/suspects.ts'
import { buildBreakoutCsv, buildCombinedExport } from '../src/lib/exportCsv.ts'
import { importBreakoutCsv, importCombinedCsv } from '../src/lib/importCsv.ts'
import type { Product } from '../src/db/schema.ts'

const parsed = parseIngredients(
  'Ingredients: Water / Aqua / Eau, Glycerin, Myristic Acid, Stearic Acid',
)
console.assert(parsed[0]?.normalized === 'water', 'water alias')
console.assert(parsed[0]?.raw === 'Water', 'water display canonical')
console.assert(parsed.some((p) => p.normalized === 'glycerin'), 'glycerin')

// Case / whitespace equivalence for matching
console.assert(
  normalizeIngredient('  GLYCERIN ') === normalizeIngredient('glycerin'),
  'case+ws match',
)
console.assert(
  normalizeIngredient('Aqua') === normalizeIngredient('Water / Aqua / Eau'),
  'aqua/water alias',
)

// Display casing rules
console.assert(formatIngredientDisplay('GLYCERIN') === 'Glycerin', 'title glycerin')
console.assert(
  formatIngredientDisplay('glyceryl stearate') === 'Glyceryl Stearate',
  'title phrase',
)
console.assert(
  formatIngredientDisplay('peg-100 stearate') === 'PEG-100 Stearate',
  'peg rule',
)
console.assert(formatIngredientDisplay('ci 77891') === 'Titanium Dioxide', 'ci alias display')
console.assert(formatIngredientDisplay('Aqua') === 'Water', 'aqua → Water')
console.assert(
  formatIngredientDisplay('helianthus annuus (sunflower) seed oil') ===
    'Helianthus Annuus (Sunflower) Seed Oil',
  'parentheticals kept',
)

const products: Product[] = [
  {
    name: 'A',
    source: 'manual',
    ingredients: ['GLYCERIN', 'Fragrance'],
    flaggedBreakout: true,
    createdAt: 1,
    updatedAt: 1,
  },
  {
    name: 'B',
    source: 'manual',
    ingredients: ['glycerin', 'Niacinamide'],
    flaggedBreakout: true,
    createdAt: 1,
    updatedAt: 1,
  },
]

const suspects = computeSuspects(products, [])
console.assert(
  suspects.length === 1 && suspects[0].normalizedName === 'glycerin',
  'suspect glycerin',
)
console.assert(suspects[0].displayName === 'Glycerin', 'suspect display casing')

const roundTripProducts: Product[] = [
  {
    name: 'Cleanser',
    source: 'manual',
    ingredients: ['Water', 'Glycerin'],
    flaggedBreakout: true,
    notes: 'jaw, day 2',
    createdAt: 1,
    updatedAt: 1,
  },
  {
    name: 'Lotion',
    source: 'manual',
    ingredients: ['Water', 'Niacinamide'],
    flaggedBreakout: false,
    notes: 'daily use',
    createdAt: 1,
    updatedAt: 1,
  },
]
const combined = buildCombinedExport(roundTripProducts, [])
const roundTrip = importCombinedCsv(combined)
console.assert(roundTrip.products.length === 2, 'full export keeps both products')
console.assert(
  roundTrip.products[0]?.flaggedBreakout === true &&
    roundTrip.products[0]?.notes === 'jaw, day 2',
  'breakout notes survive export',
)
console.assert(
  roundTrip.products[1]?.name === 'Lotion' &&
    roundTrip.products[1]?.flaggedBreakout === false &&
    roundTrip.products[1]?.ingredients.includes('Niacinamide'),
  'tolerated product survives full export',
)
const breakoutOnly = importBreakoutCsv(buildBreakoutCsv(roundTripProducts))
console.assert(
  breakoutOnly.length === 1 && breakoutOnly[0]?.flaggedBreakout === true,
  'breakout csv stays breakouts only',
)
const legacy = importCombinedCsv(
  '# Breakout\nProduct,Ingredient,Ingredient\nCleanser,Water,Glycerin\n\n# Elimination\nIngredient,Cleared\nGlycerin,TRUE\n',
)
console.assert(
  legacy.products.length === 1 &&
    legacy.products[0]?.flaggedBreakout === true &&
    legacy.products[0]?.ingredients.length === 2,
  'legacy breakout export still imports as breakout',
)
console.assert(legacy.metas.length === 1 && legacy.metas[0]?.cleared === true, 'legacy cleared row')

console.log('smoke ok', {
  parsed: parsed.map((p) => p.raw),
  suspects: suspects.map((s) => s.displayName),
})
