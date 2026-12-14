// Sources de recettes, correspondance avec le stock, estimations (difficulté, temps, ustensiles).
import { UTENSILS, UTENSIL_COVERS } from './data.js';
import { matchesIngredient, parseMeasure, compatible } from './ingredients.js';
import { cache } from './store.js';

// ---------- TheMealDB (gratuit, sans clé) ----------
const MEALDB = 'https://www.themealdb.com/api/json/v1/1';

export function cachedMealDB() { return cache.get('mealdb', null); }

export async function downloadMealDB(onProgress = () => { }) {
  const letters = 'abcdefghijklmnopqrstuvwxyz'.split('');
  const all = new Map();
  let done = 0;
  // par petits lots pour ne pas saturer
  for (let i = 0; i < letters.length; i += 6) {
    await Promise.all(letters.slice(i, i + 6).map(async l => {
      try {
        const r = await fetch(`${MEALDB}/search.php?f=${l}`);
        const j = await r.json();
        for (const m of j.meals || []) all.set(m.idMeal, fromMealDB(m));
      } catch { /* lettre ignorée */ }
      onProgress(++done / letters.length);
    }));
  }
  if (!all.size) throw new Error('Impossible de télécharger les recettes (connexion ?)');
  const data = { date: Date.now(), recipes: [...all.values()] };
  cache.set('mealdb', data);
  return data;
}

function fromMealDB(m) {
  const ingredients = [];
  for (let i = 1; i <= 20; i++) {
    const name = (m['strIngredient' + i] || '').trim();
    if (!name) continue;
    const measure = (m['strMeasure' + i] || '').trim();
    ingredients.push({ name, measure, ...parseMeasure(measure) });
  }
  return {
    id: 'm' + m.idMeal, source: 'TheMealDB', title: m.strMeal, category: m.strCategory, area: m.strArea,
    img: m.strMealThumb, steps: splitSteps(m.strInstructions || ''), ingredients,
    servings: 4, servingsEstimated: true, time: null, equipment: [],
    url: m.strSource || null, video: m.strYoutube || null,
  };
}

function splitSteps(txt) {
  let lines = txt.split(/\r?\n/).map(s => s.trim())
    .filter(s => s && !/^(step\s*\d+|\d+\.?)$/i.test(s))
    .map(s => s.replace(/^(step\s*\d+[:.)-]?|\d+[.)-])\s*/i, '').trim()).filter(Boolean);
  // un seul gros paragraphe : on découpe par phrases (2 par étape)
  if (lines.length <= 2 && txt.length > 400) {
    const sentences = lines.join(' ').match(/[^.!?]+[.!?]+(\s|$)/g) || lines;
    lines = [];
    for (let i = 0; i < sentences.length; i += 2) lines.push(sentences.slice(i, i + 2).join(' ').trim());
  }
  return lines;
}

// ---------- Spoonacular (optionnel, clé gratuite) ----------
export async function searchSpoonacular(apiKey, keys) {
  const list = [...new Set(keys)].slice(0, 25);
  const ck = 'sp-' + list.slice().sort().join(',');
  const c = cache.get('spoon', {});
  if (c[ck] && Date.now() - c[ck].date < 24 * 3600e3) return c[ck].recipes;

  const base = 'https://api.spoonacular.com/recipes';
  const r1 = await fetch(`${base}/findByIngredients?ingredients=${encodeURIComponent(list.join(','))}&number=20&ranking=2&ignorePantry=true&apiKey=${apiKey}`);
  if (r1.status === 402) throw new Error('Quota Spoonacular du jour atteint');
  if (!r1.ok) throw new Error('Spoonacular : clé invalide ou service indisponible');
  const found = await r1.json();
  if (!found.length) return [];
  const r2 = await fetch(`${base}/informationBulk?ids=${found.map(f => f.id).join(',')}&apiKey=${apiKey}`);
  if (!r2.ok) throw new Error('Spoonacular : erreur sur le détail des recettes');
  const recipes = (await r2.json()).map(fromSpoon);
  // garder un cache limité
  const keysC = Object.keys(c); if (keysC.length > 10) delete c[keysC[0]];
  c[ck] = { date: Date.now(), recipes }; cache.set('spoon', c);
  return recipes;
}

function fromSpoon(s) {
  const steps = [], equipment = new Set();
  for (const block of s.analyzedInstructions || []) for (const st of block.steps || []) {
    steps.push(st.step); (st.equipment || []).forEach(e => equipment.add(e.name.toLowerCase()));
  }
  if (!steps.length && s.instructions) steps.push(...splitSteps(s.instructions.replace(/<[^>]+>/g, '\n')));
  const ingredients = (s.extendedIngredients || []).map(i => {
    const m = i.measures?.metric;
    const measure = m ? `${Math.round(m.amount * 100) / 100} ${m.unitShort}`.trim() : `${i.amount} ${i.unit}`;
    return { name: i.nameClean || i.name, measure, ...parseMeasure(measure) };
  });
  return {
    id: 's' + s.id, source: 'Spoonacular', title: s.title, category: (s.dishTypes || [])[0] || '', area: (s.cuisines || [])[0] || '',
    img: s.image, steps, ingredients, servings: s.servings || 2, servingsEstimated: false,
    time: s.readyInMinutes || null, equipment: [...equipment], url: s.sourceUrl || null, video: null,
  };
}

// ---------- Estimations ----------
const analysisCache = new Map();
let customUtensils = [];
export function setCustomUtensils(list) { customUtensils = list.filter(u => u.kw.length); analysisCache.clear(); }
export function analyze(rec) {
  if (analysisCache.has(rec.id)) return analysisCache.get(rec.id);
  const text = (' ' + rec.steps.join(' ') + ' ' + rec.equipment.join(' ') + ' ').toLowerCase();

  // Ustensiles requis (déduits du texte)
  const utensils = [...UTENSILS, ...customUtensils].filter(u => u.kw.some(k => new RegExp(`(^|[^a-z])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(text))).map(u => u.id);
  // "deep fry" ne veut pas dire poêle ; "grill" du four est couvert par le four
  if (utensils.includes('friteuse')) { const i = utensils.indexOf('poele'); if (i >= 0 && !/frying pan|skillet/.test(text)) utensils.splice(i, 1); }

  // Temps : durées citées + préparation estimée
  let cook = 0;
  const re = /(\d+(?:\.\d+)?)(?:\s*(?:-|–|to)\s*(\d+(?:\.\d+)?))?\s*(hours?|hrs?|h\b|minutes?|mins?)/g;
  let m;
  while ((m = re.exec(text))) {
    const v = m[2] ? (+m[1] + +m[2]) / 2 : +m[1];
    cook += /^h/.test(m[3]) ? v * 60 : v;
  }
  if (/overnight/.test(text)) cook += 8 * 60;
  const prep = 5 + rec.ingredients.length * 1.5 + rec.steps.length;
  const estimated = Math.min(Math.round((cook + prep) / 5) * 5, 24 * 60);
  const time = rec.time || estimated;

  // Difficulté
  const tech = ['knead', 'fold in', 'temper', 'caramel', 'pastry', 'prove', 'proof', 'deep fry', 'deep-fry', 'flambe', 'emulsi', 'souffl', 'meringue', 'roux', 'julienne', 'debone', 'fillet the', 'marinate overnight', 'blind bake', 'set aside to rest', 'pipe'];
  const techCount = tech.filter(t => text.includes(t)).length;
  const score = rec.ingredients.length + rec.steps.length * 1.2 + techCount * 4 + (time > 90 ? 4 : 0);
  const difficulty = score < 18 ? 1 : score < 30 ? 2 : 3;

  // Recettes perso : valeurs saisies à la main
  if (rec.source === 'Perso') {
    const r2 = { utensils: rec.utensilsManual || [], time: rec.time || estimated, timeEstimated: !rec.time, difficulty: rec.difficulty || difficulty };
    analysisCache.set(rec.id, r2); return r2;
  }
  const res = { utensils, time, timeEstimated: !rec.time, difficulty };
  analysisCache.set(rec.id, res);
  return res;
}

export function ownedUtensils(list) {
  const s = new Set(list);
  for (const u of list) (UTENSIL_COVERS[u] || []).forEach(x => s.add(x));
  return s;
}

// ---------- Correspondance avec le stock ----------
/**
 * Pour chaque ingrédient : status 'have' | 'low' | 'staple' | 'missing' et l'article de stock utilisé.
 * persons : nombre de personnes voulu (les quantités sont mises à l'échelle).
 */
export function matchRecipe(rec, stock, staples, persons) {
  const factor = persons / (rec.servings || 4);
  const items = rec.ingredients.map(ing => {
    const need = ing.qty != null ? ing.qty * factor : null;
    const st = stock.find(s => s.key && matchesIngredient(s.key, ing.name));
    if (st) {
      let status = 'have';
      if (need != null && st.qty != null && compatible(st.unit, ing.unit) && st.qty < need * 0.9) status = 'low';
      return { ...ing, need, status, stock: st };
    }
    if (staples.some(k => matchesIngredient(k, ing.name))) return { ...ing, need, status: 'staple' };
    return { ...ing, need, status: 'missing' };
  });
  const main = items.filter(i => i.status !== 'staple');
  const have = main.filter(i => i.status === 'have' || i.status === 'low').length;
  const missing = main.length - have;
  return { items, have, missing, ratio: main.length ? have / main.length : 0, factor };
}

/** Classe les recettes selon le stock. Renvoie [{rec, match, info, doable}] */
export function rankRecipes(recipes, st, { includeAll = false } = {}) {
  const owned = ownedUtensils(st.utensils);
  const lastCooked = new Map();
  for (const h of st.history) if (!lastCooked.has(h.id)) lastCooked.set(h.id, h.date);
  const out = [];
  for (const rec of recipes) {
    const match = matchRecipe(rec, st.stock, st.staples, st.persons);
    if (!includeAll && match.have === 0) continue;
    const info = analyze(rec);
    const lacking = info.utensils.filter(u => !owned.has(u));
    const cooked = lastCooked.get(rec.id) || 0;
    const recent = cooked && Date.now() - cooked < 3 * 864e5; // fait il y a moins de 3 jours : relégué
    out.push({ rec, match, info, lacking, cooked, recent });
  }
  out.sort((a, b) => a.recent - b.recent || a.match.missing - b.match.missing || b.match.ratio - a.match.ratio || a.info.time - b.info.time);
  return out;
}
export function forgetAnalysis(id) { analysisCache.delete(id); }
