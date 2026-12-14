// Outils autour des ingrédients : normalisation, suggestions, traduction, unités.
import { INGREDIENTS } from './data.js';

export const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[’']/g, ' ').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

// Pluriel anglais/français simplifié
const sing = w => w.length > 3 && /(ies)$/.test(w) ? w.slice(0, -3) + 'y'
  : w.length > 3 && /(oes|ches|shes)$/.test(w) ? w.slice(0, -2)
  : w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1)
  : w.length > 3 && /x$/.test(w) && !/(ix|ex)$/.test(w) ? w.slice(0, -1) : w;
export const tokens = s => norm(s).split(' ').filter(Boolean).map(sing);

// Mots ignorés dans les noms d'ingrédients de recettes
const NOISE = new Set(['fresh', 'large', 'small', 'medium', 'chopped', 'sliced', 'diced', 'ground', 'dried', 'whole', 'free', 'range',
  'boneless', 'skinless', 'finely', 'roughly', 'minced', 'grated', 'frozen', 'cooked', 'raw', 'ripe', 'organic', 'of', 'and', 'or', 'to', 'taste']);
const coreTokens = s => tokens(s).filter(t => !NOISE.has(t));

/** Un produit (clé anglaise + synonymes) correspond-il à un ingrédient de recette ? */
export function matchesIngredient(stockKey, recipeIng) {
  const r = new Set(coreTokens(recipeIng));
  if (!r.size) return false;
  const candidates = [stockKey, ...(synonymsOf(stockKey))];
  return candidates.some(c => {
    const t = coreTokens(c);
    if (!t.length || !t.every(x => r.has(x))) return false;
    const ct = new Set(t);
    // "chicken" ne doit pas valider "chicken stock", "cream" ne valide pas "cream cheese"...
    for (const x of r) if ((HEADS.has(x) || MODS.has(x)) && !ct.has(x)) return false;
    if (ct.size === 1 && ct.has('pepper') && ['red', 'green', 'yellow', 'bell', 'chilli', 'chili', 'jalapeno'].some(w => r.has(w))) return false;
    return true;
  });
}
const MODS = new Set(['peanut', 'coconut', 'almond', 'soy', 'oat', 'condensed', 'evaporated', 'rice', 'maple', 'golden', 'sweet']);
const HEADS = new Set(['stock', 'broth', 'cube', 'sauce', 'cheese', 'butter', 'milk', 'puree', 'paste', 'cream', 'oil', 'vinegar',
  'flour', 'sugar', 'powder', 'extract', 'essence', 'wine', 'jam', 'soup', 'noodle', 'pastry', 'bread', 'breadcrumb', 'syrup', 'yogurt']);

const byEn = new Map();
for (const e of INGREDIENTS) if (!byEn.has(e.en)) byEn.set(e.en, e);
export function synonymsOf(key) { return byEn.get(key)?.syn || []; }

/** Nom anglais d'ingrédient de recette -> entrée du dictionnaire (ou null) */
const entryCache = new Map();
export function entryForRecipeName(name) {
  const n = norm(name);
  if (entryCache.has(n)) return entryCache.get(n);
  let res = INGREDIENTS.find(e => norm(e.en) === n) || INGREDIENTS.find(e => e.syn.some(s => norm(s) === n))
    || INGREDIENTS.find(e => norm(e.fr) === n) || null;
  if (!res) {
    // meilleure correspondance partielle (le plus de mots en commun)
    let best = 0;
    const rt = new Set(coreTokens(name));
    for (const e of INGREDIENTS) {
      const t = coreTokens(e.en);
      if (t.length && t.every(x => rt.has(x)) && t.length > best) { best = t.length; res = e; }
    }
    if (res && rt.size > best) res = null; // correspondance trop partielle
  }
  entryCache.set(n, res);
  return res;
}
/** Nom anglais d'ingrédient de recette -> nom français (ou null) */
export const enToFr = name => entryForRecipeName(name)?.fr || null;

/** Suggestions pour la saisie rapide (français ou anglais) */
export function suggest(q, limit = 8) {
  const n = norm(q);
  if (!n) return [];
  const scored = [];
  for (const e of INGREDIENTS) {
    const f = norm(e.fr), en = norm(e.en);
    let s = -1;
    if (f.startsWith(n)) s = 0; else if (f.split(' ').some(w => w.startsWith(n))) s = 1;
    else if (en.startsWith(n)) s = 2; else if (f.includes(n)) s = 3;
    if (s >= 0) scored.push([s, f.length, e]);
  }
  scored.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return scored.slice(0, limit).map(x => x[2]);
}

/** Devine l'ingrédient à partir d'un texte libre (nom de produit) */
export function guessFromText(text) {
  const n = ' ' + norm(text) + ' ';
  let best = null;
  for (const e of INGREDIENTS) {
    for (const cand of [e.fr, e.en]) {
      const c = norm(cand);
      const re = new RegExp(`\\b${c}s?\\b`);
      if (re.test(n) && (!best || c.length > best.len)) best = { e, len: c.length };
    }
  }
  return best?.e || null;
}

export function entryForKey(key) { return byEn.get(key) || null; }

// ---------- Unités ----------
const FRACTIONS = { '½': .5, '¼': .25, '¾': .75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': .125 };
const UNIT_MAP = [
  [/^(kg|kilo|kilos|kilogram|kilograms)$/, 'g', 1000],
  [/^(g|gr|gram|grams|gramme|grammes)$/, 'g', 1],
  [/^(mg)$/, 'g', .001],
  [/^(lb|lbs|pound|pounds)$/, 'g', 454],
  [/^(oz|ounce|ounces)$/, 'g', 28],
  [/^(l|litre|litres|liter|liters)$/, 'ml', 1000],
  [/^(dl)$/, 'ml', 100], [/^(cl)$/, 'ml', 10],
  [/^(ml|millilitre|millilitres|milliliter|milliliters)$/, 'ml', 1],
  [/^(cup|cups|c)$/, 'ml', 240],
  [/^(tbsp|tbs|tblsp|tablespoon|tablespoons|tbls|tb)$/, 'ml', 15],
  [/^(tsp|teaspoon|teaspoons|ts)$/, 'ml', 5],
  [/^(pint|pints)$/, 'ml', 568],
  [/^(pinch|pinches|dash|sprinkle)$/, 'g', .5],
  [/^(clove|cloves|piece|pieces|slice|slices|can|cans|tin|tins|stick|sticks|sprig|sprigs|handful|bunch|large|medium|small|whole|leaves|leaf|fillet|fillets|breast|breasts)$/, 'pcs', 1],
];

function parseNumber(s) {
  s = s.trim();
  for (const [k, v] of Object.entries(FRACTIONS)) s = s.replace(k, ' ' + v);
  let m = s.match(/^(\d+)\s+(\d+)\/(\d+)/); if (m) return { n: +m[1] + m[2] / m[3], rest: s.slice(m[0].length) };
  m = s.match(/^(\d+)\/(\d+)/); if (m) return { n: m[1] / m[2], rest: s.slice(m[0].length) };
  m = s.match(/^(\d+(?:[.,]\d+)?)\s*(?:-|to)\s*(\d+(?:[.,]\d+)?)/); if (m) return { n: (parseFloat(m[1].replace(',', '.')) + parseFloat(m[2].replace(',', '.'))) / 2, rest: s.slice(m[0].length) };
  m = s.match(/^(\d+(?:[.,]\d+)?)/); if (m) return { n: parseFloat(m[1].replace(',', '.')), rest: s.slice(m[0].length) };
  m = s.match(/^\s*(\d+)?\s*(\.\d+)/); if (m) return { n: +(m[1] || 0) + +m[2], rest: s.slice(m[0].length) };
  return null;
}

/** "200g", "1 1/2 cups", "2 tbs", "3", "pinch" -> {qty, unit} (unit: g | ml | pcs | null) */
export function parseMeasure(raw) {
  const s = (raw || '').toLowerCase().trim();
  if (!s) return { qty: null, unit: null, raw };
  const p = parseNumber(s);
  let qty = p ? p.n : null;
  const rest = (p ? p.rest : s).trim();
  const word = (rest.match(/^[a-zà-ü.]+/) || [''])[0].replace(/\.$/, '');
  for (const [re, unit, f] of UNIT_MAP) {
    if (re.test(word)) return { qty: (qty ?? 1) * f, unit, raw };
  }
  if (qty != null) return { qty, unit: 'pcs', raw };
  return { qty: null, unit: null, raw };
}

export const UNITS = [['g', 'g'], ['kg', 'kg'], ['ml', 'ml'], ['L', 'L'], ['pcs', 'pièce(s)']];
/** Convertit une quantité saisie vers l'unité de base (g, ml, pcs) */
export function toBase(qty, unit) {
  if (unit === 'kg') return { qty: qty * 1000, unit: 'g' };
  if (unit === 'L') return { qty: qty * 1000, unit: 'ml' };
  return { qty, unit };
}

/** Affichage lisible d'une quantité en unité de base */
export function fmtQty(qty, unit) {
  if (qty == null || isNaN(qty)) return '';
  const r = x => x >= 100 ? Math.round(x / 5) * 5 : x >= 10 ? Math.round(x) : Math.round(x * 10) / 10;
  if (unit === 'g') return qty >= 1000 ? `${r(qty / 1000)} kg` : `${r(qty)} g`;
  if (unit === 'ml') return qty >= 1000 ? `${r(qty / 1000)} L` : qty < 15 && qty >= 1 ? `${r(qty / 5)} c. à café` : `${r(qty)} ml`;
  if (unit === 'pcs') return `${r(qty)}`;
  return `${r(qty)}`;
}

/** Les unités sont-elles comparables ? (g et ml considérés équivalents, approximation) */
export const compatible = (a, b) => a === b || (['g', 'ml'].includes(a) && ['g', 'ml'].includes(b));
