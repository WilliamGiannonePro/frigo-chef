// Éditeur de recettes perso
import { UTENSILS, DISH_TYPES } from './data.js';
import { state, save, uid } from './store.js';
import { parseMeasure, entryForKey, UNITS, toBase, fmtQty } from './ingredients.js';
import { forgetAnalysis } from './recipes.js';
import { $, esc, h, toast, openSheet, autocomplete } from './ui.js';

/** Réduit une photo pour la stocker sur le téléphone (~30 Ko) */
async function shrink(file, max = 480) {
  const bmp = await createImageBitmap(file);
  const r = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = bmp.width * r; c.height = bmp.height * r;
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.72);
}

/** Ouvre l'éditeur. rec = recette perso existante (modification) ou undefined (création). onSaved(rec) */
export function editRecipe(rec, onSaved) {
  const r = rec ? structuredClone(rec) : {
    id: 'p' + uid(), source: 'Perso', lang: 'fr', title: '', dishType: 'plat', area: 'Perso', category: '', img: '',
    servings: 2, servingsEstimated: false, time: 30, difficulty: 1, utensilsManual: [], steps: [], ingredients: [], equipment: [],
  };
  const allUt = [...UTENSILS, ...state.customUtensils];
  const body = openSheet(`
    <h2>${rec ? 'Modifier ma recette' : 'Nouvelle recette'}</h2>
    <label class="field"><span>Nom de la recette</span><input id="ed-title" value="${esc(r.title)}" placeholder="ex : Pâtes carbo de mamie"></label>
    <div class="row">
      <label class="field"><span>Type</span><select id="ed-type">${DISH_TYPES.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>
      <label class="field"><span>Pour (pers.)</span><input id="ed-serv" type="number" min="1" value="${r.servings}"></label>
    </div>
    <div class="row">
      <label class="field"><span>Temps total (min)</span><input id="ed-time" type="number" min="1" value="${r.time}"></label>
      <label class="field"><span>Difficulté</span><select id="ed-diff"><option value="1">Facile</option><option value="2">Moyen</option><option value="3">Difficile</option></select></label>
    </div>
    <label class="field"><span>Photo (optionnel)</span>
      <div class="row"><label class="btn">📷 Choisir<input type="file" id="ed-photo" accept="image/*" hidden></label>
      <img id="ed-img" alt="" style="max-height:60px;border-radius:8px;${r.img ? '' : 'display:none'}" src="${esc(r.img)}"></div></label>
    <h3>Ingrédients</h3>
    <p class="hint small">Choisis l'ingrédient dans la liste proposée pour qu'il soit reconnu dans ton stock.</p>
    <div id="ed-ings"></div>
    <button class="btn small" id="ed-add-ing">➕ Ingrédient</button>
    <h3>Ustensiles</h3>
    <div class="ut-grid">${allUt.map(u => `<label><input type="checkbox" value="${u.id}" ${r.utensilsManual.includes(u.id) ? 'checked' : ''}><span>${esc(u.fr)}</span></label>`).join('')}</div>
    <h3>Étapes</h3>
    <p class="hint small">Une étape par ligne. Écris les durées (ex : « cuire 10 min ») pour avoir les minuteurs en mode cuisine.</p>
    <textarea id="ed-steps" placeholder="Faire bouillir l'eau salée.&#10;Cuire les pâtes 10 min.">${esc(r.steps.join('\n'))}</textarea>
    <div class="actions" style="margin-top:14px">
      ${rec ? '<button class="btn danger" id="ed-del">🗑 Supprimer</button>' : ''}
      <button class="btn primary" id="ed-save">💾 Enregistrer</button>
    </div>`);
  body.querySelector('#ed-type').value = r.dishType;
  body.querySelector('#ed-diff').value = String(r.difficulty);

  const ingBox = body.querySelector('#ed-ings');
  const addRow = (ing = { name: '', key: null, qty: null, unit: 'g' }) => {
    // quantités stockées en g / ml / pcs ; affichage en kg / L si gros
    let q = ing.qty, u = ing.unit || 'g';
    if (u === 'g' && q >= 1000) { q /= 1000; u = 'kg'; } else if (u === 'ml' && q >= 1000) { q /= 1000; u = 'L'; }
    const row = h(`<div class="ed-ing">
      <div class="autocomplete" style="margin:0"><input class="ei-name" type="search" placeholder="Ingrédient" value="${esc(ing.label || (ing.key ? entryForKey(ing.key)?.fr : ing.name) || '')}" autocomplete="off"><ul class="suggestions"></ul></div>
      <input class="ei-qty" type="number" step="any" min="0" placeholder="Qté" value="${q ?? ''}">
      <select class="ei-unit">${UNITS.map(([v, l]) => `<option value="${v}">${l === 'pièce(s)' ? 'pce' : l}</option>`).join('')}</select>
      <button class="del" aria-label="Retirer">✕</button></div>`);
    row.querySelector('.ei-unit').value = u;
    row.dataset.key = ing.key || '';
    const inp = row.querySelector('.ei-name');
    autocomplete(inp, row.querySelector('ul'), (e, qtxt) => {
      if (e) { inp.value = e.fr; row.dataset.key = e.en; if (!row.querySelector('.ei-qty').value) row.querySelector('.ei-unit').value = e.unit; }
      else { inp.value = qtxt; row.dataset.key = ''; }
    });
    inp.addEventListener('input', () => { row.dataset.key = ''; });
    row.querySelector('.del').onclick = () => row.remove();
    ingBox.append(row);
  };
  (r.ingredients.length ? r.ingredients : [undefined, undefined, undefined]).forEach(i => addRow(i));
  body.querySelector('#ed-add-ing').onclick = () => addRow();

  body.querySelector('#ed-photo').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    r.img = await shrink(f);
    const im = body.querySelector('#ed-img'); im.src = r.img; im.style.display = '';
  };

  body.querySelector('#ed-save').onclick = () => {
    r.title = body.querySelector('#ed-title').value.trim();
    if (!r.title) return toast('Donne un nom à ta recette');
    r.dishType = body.querySelector('#ed-type').value;
    r.servings = Math.max(1, +body.querySelector('#ed-serv').value || 2);
    r.time = Math.max(1, +body.querySelector('#ed-time').value || 30);
    r.difficulty = +body.querySelector('#ed-diff').value;
    r.utensilsManual = [...body.querySelectorAll('.ut-grid input:checked')].map(i => i.value);
    r.steps = body.querySelector('#ed-steps').value.split('\n').map(s => s.trim()).filter(Boolean);
    r.ingredients = [...ingBox.querySelectorAll('.ed-ing')].map(row => {
      const label = row.querySelector('.ei-name').value.trim();
      if (!label) return null;
      const key = row.dataset.key || null;
      const raw = parseFloat(row.querySelector('.ei-qty').value);
      const { qty, unit } = toBase(isNaN(raw) ? null : raw, row.querySelector('.ei-unit').value);
      // name = clé anglaise si reconnue (pour la correspondance avec le stock), sinon le texte saisi
      const measure = qty == null ? '' : unit === 'pcs' ? String(qty) : `${qty} ${unit}`;
      return { name: key || label, label, key, measure, ...parseMeasure(measure) };
    }).filter(Boolean);
    if (!r.ingredients.length) return toast('Ajoute au moins un ingrédient');
    const idx = state.myRecipes.findIndex(x => x.id === r.id);
    if (idx >= 0) state.myRecipes[idx] = r; else state.myRecipes.push(r);
    forgetAnalysis(r.id);
    save(); toast('Recette enregistrée 📝');
    onSaved?.(r);
  };
  body.querySelector('#ed-del')?.addEventListener('click', () => {
    if (!confirm(`Supprimer « ${r.title} » ?`)) return;
    state.myRecipes = state.myRecipes.filter(x => x.id !== r.id);
    state.favorites = state.favorites.filter(x => x !== r.id);
    save(); toast('Recette supprimée'); onSaved?.(null);
  });
}
export { fmtQty };
