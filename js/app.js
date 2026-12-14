// Interface de l'application
import { UTENSILS, RAYONS, RAYON_OF, EMOJI, DISH_TYPES, AREAS_FR, dishTypeOf } from './data.js';
import { state, save, uid, exportData, importData } from './store.js';
import { enToFr, entryForKey, entryForRecipeName, toBase, fmtQty, UNITS, compatible, norm } from './ingredients.js';
import { startScanner, stopScanner, listCameras, scanImageFile, lookupBarcode, recognizePhoto } from './scan.js';
import { cachedMealDB, downloadMealDB, searchSpoonacular, rankRecipes, matchRecipe, analyze, ownedUtensils, setCustomUtensils } from './recipes.js';
import { translateAll, cachedTr } from './translate.js';
import { $, esc, h, cap, toast, openSheet, closeSheet, sheetOpen, autocomplete, swipeToDelete } from './ui.js';
import { startCooking } from './cooking.js';
import { editRecipe } from './editor.js';

// ---------- Navigation ----------
let currentTab = 'stock';
function setTab(name) {
  currentTab = name;
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.id === 'tab-' + name));
  document.querySelectorAll('.tabbar button').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
  ({ recettes: renderRecipes, reglages: renderSettings, courses: renderShopping, stock: renderStock })[name]?.();
  scrollTo(0, 0);
}
document.querySelectorAll('.tabbar button').forEach(b => b.onclick = () => setTab(b.dataset.tab));

function applyTheme() {
  if (state.theme === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = state.theme;
}

function renderPersons() { $('#persons-label').textContent = `${state.persons} pers.`; }
function changePersons(d) {
  state.persons = Math.min(20, Math.max(1, state.persons + d)); save(); renderPersons();
  if (currentTab === 'recettes') renderRecipes();
  if (currentRecipe && sheetOpen()) showRecipe(currentRecipe, true);
}
document.querySelectorAll('[data-persons]').forEach(b => b.onclick = () => changePersons(+b.dataset.persons));

// ---------- STOCK ----------
const ingLabel = key => entryForKey(key)?.fr || enToFr(key) || key;
const rayonOf = it => it.rayon || RAYON_OF[it.key] || 'autre';
const emojiOf = it => EMOJI[it.key] || RAYONS.find(r => r.id === rayonOf(it))?.emoji || '📦';
function stepFor(item) { return item.unit === 'pcs' ? 1 : (item.qty ?? 0) >= 500 ? 100 : (item.qty ?? 0) >= 100 ? 50 : 10; }
function fmtStock(item) {
  if (item.qty == null) return '—';
  return item.unit === 'pcs' ? `${fmtQty(item.qty, 'pcs')} pce${item.qty > 1 ? 's' : ''}` : fmtQty(item.qty, item.unit);
}

function removeWithUndo(item) {
  const idx = state.stock.indexOf(item);
  if (idx < 0) return;
  state.stock.splice(idx, 1); save(); renderStock();
  toast(`« ${item.name} » supprimé`, 5000, { label: 'Annuler', fn: () => { state.stock.splice(idx, 0, item); save(); renderStock(); } });
}

$('#stock-search').oninput = () => renderStock();
function renderStock() {
  const box = $('#stock-groups'); box.innerHTML = '';
  const q = norm($('#stock-search').value);
  const items = state.stock.filter(it => !q || norm(it.name).includes(q) || norm(ingLabel(it.key || '')).includes(q))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  for (const r of RAYONS) {
    const group = items.filter(it => rayonOf(it) === r.id);
    if (!group.length) continue;
    box.append(h(`<div class="group-title">${r.emoji} ${esc(r.fr)} (${group.length})</div>`));
    const ul = h('<ul class="list"></ul>');
    for (const it of group) {
      const li = h(`<li>
        ${it.img ? `<img class="thumb" src="${esc(it.img)}" alt="" loading="lazy">` : `<div class="thumb">${emojiOf(it)}</div>`}
        <div class="grow"><div class="name">${esc(it.name)}</div>
          <div class="sub">${it.key ? '= ' + esc(ingLabel(it.key)) : '⚠️ non reconnu : touche pour corriger'}</div></div>
        <div class="qty"><button aria-label="Moins">−</button><span>${fmtStock(it)}</span><button aria-label="Plus">+</button></div>
      </li>`);
      li.querySelector('.grow').onclick = () => editItem(it);
      const [minus, plus] = li.querySelectorAll('.qty button');
      minus.onclick = () => {
        const nq = Math.max(0, (it.qty ?? 0) - stepFor(it));
        if (nq === 0) return removeWithUndo(it);
        it.qty = nq; save(); renderStock();
      };
      plus.onclick = () => { it.qty = (it.qty ?? 0) + stepFor(it); save(); renderStock(); };
      swipeToDelete(li, () => removeWithUndo(it));
      ul.append(li);
    }
    box.append(ul);
  }
  $('#stock-empty').hidden = state.stock.length > 0;
  $('#stock-search').hidden = state.stock.length < 6;
  $('#stock-tip').hidden = !state.stock.length;
  if (q && !items.length) box.innerHTML = '<p class="empty">Rien ne correspond.</p>';
}

/** Ajoute (ou fusionne) un article dans le stock */
function addToStock(it) {
  const same = state.stock.find(s => (it.barcode && s.barcode === it.barcode) || (s.key && s.key === it.key && norm(s.name) === norm(it.name)));
  if (same && compatible(same.unit, it.unit) && same.qty != null && it.qty != null) { same.qty += it.qty; save(); return same; }
  const n = { ...it, id: uid() }; state.stock.push(n); save(); return n;
}

/** Formulaire d'ajout / modification d'un article */
function editItem(item, { isNew = false, title, onDone } = {}) {
  const it = { ...item };
  const body = openSheet(`
    <h2>${esc(title || (isNew ? 'Ajouter au stock' : 'Modifier'))}</h2>
    ${it.img ? `<img src="${esc(it.img)}" alt="" style="height:90px;border-radius:10px;margin-bottom:10px">` : ''}
    <label class="field"><span>Nom</span><input id="ei-name" value="${esc(it.name || '')}"></label>
    <label class="field"><span>Ingrédient utilisé pour les recettes</span>
      <div class="autocomplete"><input id="ei-key" type="search" value="${esc(it.key ? ingLabel(it.key) : '')}" placeholder="ex : pâtes, oeuf, tomate…" autocomplete="off">
      <ul class="suggestions" id="ei-sugg"></ul></div></label>
    <div class="row">
      <label class="field"><span>Quantité</span><input id="ei-qty" type="number" inputmode="decimal" min="0" step="any" value="${it.qty ?? ''}"></label>
      <label class="field"><span>Unité</span><select id="ei-unit">${UNITS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>
    </div>
    <label class="field"><span>Rayon</span><select id="ei-rayon">${RAYONS.map(r => `<option value="${r.id}">${r.emoji} ${r.fr}</option>`).join('')}</select></label>
    <div class="actions">
      ${isNew ? '' : '<button class="btn danger" id="ei-del">🗑 Supprimer</button>'}
      <button class="btn primary" id="ei-ok">${isNew ? 'Ajouter' : 'Enregistrer'}</button>
    </div>`);
  const unitSel = body.querySelector('#ei-unit'), qtyIn = body.querySelector('#ei-qty'), rayonSel = body.querySelector('#ei-rayon');
  if (it.unit === 'g' && it.qty >= 1000) { unitSel.value = 'kg'; qtyIn.value = it.qty / 1000; }
  else if (it.unit === 'ml' && it.qty >= 1000) { unitSel.value = 'L'; qtyIn.value = it.qty / 1000; }
  else unitSel.value = it.unit || 'g';
  rayonSel.value = rayonOf(it);
  let rayonTouched = !!it.rayon;
  rayonSel.onchange = () => { rayonTouched = true; };

  const keyInput = body.querySelector('#ei-key');
  autocomplete(keyInput, body.querySelector('#ei-sugg'), e => {
    if (!e) return;
    it.key = e.en; keyInput.value = e.fr;
    if (!body.querySelector('#ei-name').value) body.querySelector('#ei-name').value = cap(e.fr);
    if (!qtyIn.value) unitSel.value = e.unit;
    if (!rayonTouched) rayonSel.value = RAYON_OF[e.en] || 'autre';
  }, { allowFree: false });
  keyInput.addEventListener('change', () => { if (!keyInput.value.trim()) it.key = null; });

  body.querySelector('#ei-ok').onclick = () => {
    const name = body.querySelector('#ei-name').value.trim() || keyInput.value.trim();
    if (!name) return toast('Donne un nom au produit');
    const raw = parseFloat(String(qtyIn.value).replace(',', '.'));
    const { qty, unit } = toBase(isNaN(raw) ? null : raw, unitSel.value);
    Object.assign(it, { name, qty, unit });
    // le rayon n'est mémorisé que s'il diffère du rayon par défaut (ex : surgelés)
    if (rayonSel.value !== (RAYON_OF[it.key] || 'autre')) it.rayon = rayonSel.value; else delete it.rayon;
    if (isNew) { addToStock(it); toast(`« ${name} » ajouté au stock`); }
    else { const idx = state.stock.findIndex(s => s.id === it.id); state.stock[idx] = it; save(); }
    if (it.barcode) { state.barcodes[it.barcode] = { code: it.barcode, name: it.name, key: it.key, qty: it.qty, unit: it.unit, img: it.img || null }; save(); }
    renderStock();
    if (onDone) onDone(); else closeSheet();
  };
  body.querySelector('#ei-del')?.addEventListener('click', () => { closeSheet(); removeWithUndo(state.stock.find(s => s.id === it.id)); });
}

autocomplete($('#quick-add'), $('#quick-sugg'), (e, q) => {
  $('#quick-add').value = ''; $('#quick-add').blur();
  if (e) editItem({ name: cap(e.fr), key: e.en, unit: e.unit, qty: e.unit === 'pcs' ? 1 : null }, { isNew: true });
  else editItem({ name: q, key: null, unit: 'g', qty: null }, { isNew: true });
});

// ---------- SCAN (simple ou en rafale) ----------
$('#btn-scan').onclick = () => openScanner();
let burstAdded = [];
async function openScanner() {
  const body = openSheet(`
    <h2>Scanner un code-barres</h2>
    <label class="switch" style="margin-bottom:10px"><input type="checkbox" id="sc-burst" ${state.burst ? 'checked' : ''}> ⚡ Mode rafale (retour de courses : ajoute et enchaîne)</label>
    <div class="video-wrap"><video id="sc-video" class="mirror" playsinline muted></video><div class="aim"></div>
      <div class="msg" id="sc-msg">Place le code-barres dans le cadre, à 15–20 cm</div></div>
    <div class="row" style="margin-bottom:10px"><select id="sc-cam"></select></div>
    <div id="sc-added"></div>
    <div class="actions">
      <label class="btn">🖼 Depuis une photo<input type="file" id="sc-file" accept="image/*" hidden></label>
    </div>
    <div class="row"><input id="sc-manual" inputmode="numeric" placeholder="ou tape le numéro du code-barres"><button class="btn" id="sc-go" style="flex:none">OK</button></div>`,
    () => { stopScanner(); });
  const video = body.querySelector('#sc-video'), sel = body.querySelector('#sc-cam'), msg = body.querySelector('#sc-msg');
  body.querySelector('#sc-burst').onchange = e => { state.burst = e.target.checked; save(); };
  const renderAdded = () => {
    body.querySelector('#sc-added').innerHTML = burstAdded.length
      ? `<div class="notice">✅ Ajoutés : ${burstAdded.map(esc).join(', ')}</div>` : '';
  };
  renderAdded();
  let opts = { facing: 'user' };
  const go = async () => {
    try { await startScanner(video, onCode, opts); msg.textContent = 'Place le code-barres dans le cadre, à 15–20 cm'; }
    catch (e) { msg.textContent = '⚠️ Caméra indisponible : ' + (e.name === 'NotAllowedError' ? 'autorise l\'accès à la caméra' : e.message); }
  };
  const lastCodes = new Map(); // évite de compter 2 fois le même produit en 3 s
  const onCode = async code => {
    if (!state.burst) return handleCode(code);
    if (Date.now() - (lastCodes.get(code) || 0) < 3000) return go();
    lastCodes.set(code, Date.now());
    msg.textContent = `🔎 ${code}…`;
    let prod = null;
    try { prod = await lookupBarcode(code); } catch { }
    if (prod && prod.key) {
      addToStock({ name: prod.name, key: prod.key, qty: prod.qty, unit: prod.unit, barcode: code, img: prod.img });
      burstAdded.push(prod.name); renderAdded(); renderStock();
      msg.textContent = `✅ ${prod.name}`;
      setTimeout(() => { if (sheetOpen() && body.isConnected) go(); }, 1200);
    } else {
      // produit inconnu ou non reconnu : on complète, puis on revient au scanner
      editItem(prod ? { name: prod.name, key: null, qty: prod.qty, unit: prod.unit, barcode: code, img: prod.img } : { name: '', key: null, qty: null, unit: 'g', barcode: code },
        { isNew: true, title: prod ? 'Quel ingrédient est-ce ?' : 'Produit inconnu : complète-le', onDone: () => openScanner() });
    }
  };
  await go();
  try {
    const cams = await listCameras();
    sel.innerHTML = cams.map((c, i) => `<option value="${esc(c.deviceId)}">${esc(c.label || 'Caméra ' + (i + 1))}</option>`).join('');
    const cur = video.srcObject?.getVideoTracks()[0]?.getSettings().deviceId;
    if (cur) sel.value = cur;
    sel.hidden = cams.length < 2;
    sel.onchange = () => {
      video.classList.toggle('mirror', /front|avant|user/.test(sel.selectedOptions[0].textContent.toLowerCase()));
      opts = { deviceId: sel.value }; go();
    };
  } catch { sel.hidden = true; }
  body.querySelector('#sc-file').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    msg.textContent = 'Lecture de la photo…';
    const code = await scanImageFile(f).catch(() => null);
    if (code) onCode(code); else toast('Aucun code-barres trouvé sur la photo');
  };
  const manual = () => { const v = body.querySelector('#sc-manual').value.replace(/\D/g, ''); if (v.length >= 8) onCode(v); else toast('Numéro trop court'); };
  body.querySelector('#sc-go').onclick = manual;
  body.querySelector('#sc-manual').onkeydown = e => { if (e.key === 'Enter') manual(); };
}

async function handleCode(code) {
  stopScanner();
  openSheet(`<h2>Code ${esc(code)}</h2><p><span class="spinner"></span> Recherche du produit sur Open Food Facts…</p>`);
  let prod = null;
  try { prod = await lookupBarcode(code); } catch { toast('Pas de connexion à Open Food Facts : saisie manuelle'); }
  if (prod) editItem({ name: prod.name, key: prod.key, qty: prod.qty, unit: prod.unit, barcode: code, img: prod.img }, { isNew: true, title: 'Produit trouvé ✅' });
  else editItem({ name: '', key: null, qty: null, unit: 'g', barcode: code }, { isNew: true, title: 'Produit inconnu : complète-le' });
}

// ---------- RECONNAISSANCE PHOTO ----------
$('#btn-photo').onclick = () => {
  const body = openSheet(`
    <h2>Fruit ou légume en photo</h2>
    <p class="hint">L'appli essaie de deviner ce que c'est (gratuit, sur ton téléphone). Ça marche surtout pour les fruits et légumes courants et peut se tromper : tu valides toujours.</p>
    <div class="actions">
      <label class="btn primary">🤳 Prendre une photo<input type="file" id="ph-cam" accept="image/*" capture="user" hidden></label>
      <label class="btn">🖼 Galerie<input type="file" id="ph-gal" accept="image/*" hidden></label>
    </div>
    <div id="ph-out"></div>`);
  const handle = async e => {
    const f = e.target.files[0]; if (!f) return;
    const out = body.querySelector('#ph-out');
    const img = new Image(); img.className = 'photo-preview'; img.src = URL.createObjectURL(f);
    out.innerHTML = ''; out.append(img, h(`<p><span class="spinner"></span> Analyse… (le premier essai télécharge le modèle, ~15 Mo)</p>`));
    await img.decode();
    try {
      const guesses = await recognizePhoto(img);
      out.lastElementChild.remove();
      const box = h(`<div><p>${guesses.length ? 'C\'est plutôt :' : 'Je n\'ai pas reconnu. Tape le nom :'}</p><div class="chips"></div>
        <div class="autocomplete"><input type="search" placeholder="Autre chose…" autocomplete="off"><ul class="suggestions"></ul></div></div>`);
      for (const g of guesses) {
        const e2 = entryForKey(g.key);
        const b = h(`<button class="chip">${esc(e2?.fr || g.key)} <small>${Math.round(g.prob * 100)} %</small></button>`);
        b.onclick = () => editItem({ name: cap(e2?.fr || g.key), key: g.key, unit: e2?.unit || 'pcs', qty: e2?.unit === 'pcs' ? 1 : null }, { isNew: true });
        box.querySelector('.chips').append(b);
      }
      autocomplete(box.querySelector('input'), box.querySelector('ul'), (e3, q) =>
        editItem(e3 ? { name: cap(e3.fr), key: e3.en, unit: e3.unit, qty: e3.unit === 'pcs' ? 1 : null } : { name: q, key: null, unit: 'g', qty: null }, { isNew: true }));
      out.append(box);
    } catch {
      out.lastElementChild.textContent = '⚠️ Impossible de charger la reconnaissance (connexion ?). Utilise la saisie rapide.';
    }
  };
  body.querySelector('#ph-cam').onchange = handle;
  body.querySelector('#ph-gal').onchange = handle;
};

// ---------- COURSES ----------
function fmtShop(it) { return it.qty == null ? '' : it.unit === 'pcs' ? `× ${fmtQty(it.qty, 'pcs')}` : fmtQty(it.qty, it.unit); }
function addToShopping(it) {
  const same = state.shopping.find(s => !s.done && ((it.key && s.key === it.key) || norm(s.name) === norm(it.name)));
  if (same) {
    if (same.qty != null && it.qty != null && compatible(same.unit, it.unit)) same.qty += it.qty;
    else if (same.qty == null) { same.qty = it.qty; same.unit = it.unit; }
    return false;
  }
  state.shopping.push({ id: uid(), done: false, ...it }); return true;
}
function renderShopping() {
  const ul = $('#shop-list'); ul.innerHTML = '';
  const items = [...state.shopping].sort((a, b) => a.done - b.done || (RAYON_OF[a.key] || 'zz').localeCompare(RAYON_OF[b.key] || 'zz') || a.name.localeCompare(b.name, 'fr'));
  for (const it of items) {
    const li = h(`<li class="${it.done ? 'done' : ''}"><input type="checkbox" ${it.done ? 'checked' : ''} aria-label="Acheté">
      <div class="thumb">${EMOJI[it.key] || RAYONS.find(r => r.id === (RAYON_OF[it.key] || 'autre')).emoji}</div>
      <div class="grow"><div class="name">${esc(it.name)}</div><div class="sub">${esc(fmtShop(it))}${it.from ? ' · ' + esc(it.from) : ''}</div></div></li>`);
    li.querySelector('input').onchange = e => { it.done = e.target.checked; save(); renderShopping(); };
    li.querySelector('.grow').onclick = () => {
      const v = prompt(`Quantité pour « ${it.name} » (ex : 500 g, 2, 1 L) :`, fmtShop(it).replace('× ', ''));
      if (v == null) return;
      const m = v.trim().toLowerCase().match(/^(\d+(?:[.,]\d+)?)\s*(kg|g|l|ml|cl)?/);
      if (!m) { it.qty = null; } else {
        const n = parseFloat(m[1].replace(',', '.')), u = m[2] || (it.unit === 'pcs' || !it.unit ? 'pcs' : it.unit);
        Object.assign(it, toBase(u === 'cl' ? n * 10 : n, u === 'l' ? 'L' : u === 'cl' ? 'ml' : u));
      }
      save(); renderShopping();
    };
    swipeToDelete(li, () => {
      const idx = state.shopping.indexOf(it); state.shopping.splice(idx, 1); save(); renderShopping();
      toast(`« ${it.name} » retiré`, 5000, { label: 'Annuler', fn: () => { state.shopping.splice(idx, 0, it); save(); renderShopping(); } });
    });
    ul.append(li);
  }
  $('#shop-empty').hidden = state.shopping.length > 0;
  $('#shop-actions').hidden = !state.shopping.some(s => s.done);
  $('#shop-actions2').hidden = !state.shopping.length;
  const n = state.shopping.filter(s => !s.done).length;
  document.querySelector('[data-tab=courses]').innerHTML = `<span>🛒</span>Courses${n ? ` (${n})` : ''}`;
}
autocomplete($('#shop-add'), $('#shop-sugg'), (e, q) => {
  $('#shop-add').value = '';
  addToShopping(e ? { name: cap(e.fr), key: e.en, qty: null, unit: e.unit } : { name: cap(q), key: null, qty: null, unit: 'pcs' });
  save(); renderShopping();
});
$('#shop-store').onclick = () => {
  const done = state.shopping.filter(s => s.done);
  for (const it of done) addToStock({ name: it.name, key: it.key, qty: it.qty, unit: it.unit || 'pcs' });
  state.shopping = state.shopping.filter(s => !s.done); save();
  renderShopping(); renderStock();
  toast(`${done.length} produit(s) rangé(s) dans le stock 🧺`);
};
$('#shop-share').onclick = async () => {
  const txt = '🛒 Courses\n' + state.shopping.filter(s => !s.done).map(s => `• ${s.name}${fmtShop(s) ? ' (' + fmtShop(s) + ')' : ''}`).join('\n');
  try { if (navigator.share) await navigator.share({ title: 'Liste de courses', text: txt }); else { await navigator.clipboard.writeText(txt); toast('Liste copiée'); } } catch { }
};
$('#shop-clear').onclick = () => { if (confirm('Vider toute la liste de courses ?')) { state.shopping = []; save(); renderShopping(); } };

// ---------- USTENSILES ----------
function allUtensils() { return [...UTENSILS, ...state.customUtensils]; }
const utLabel = id => allUtensils().find(u => u.id === id)?.fr || id;
function renderUtensils() {
  const ul = $('#utensil-list'); ul.innerHTML = '';
  for (const u of allUtensils()) {
    const custom = state.customUtensils.includes(u);
    const li = h(`<li><label><input type="checkbox" ${state.utensils.includes(u.id) ? 'checked' : ''}> ${esc(u.fr)}
      ${custom ? '<button class="del" aria-label="Supprimer">✕</button>' : ''}</label></li>`);
    li.querySelector('input').onchange = e => {
      state.utensils = e.target.checked ? [...new Set([...state.utensils, u.id])] : state.utensils.filter(x => x !== u.id);
      save();
    };
    li.querySelector('.del')?.addEventListener('click', ev => {
      ev.preventDefault();
      state.customUtensils = state.customUtensils.filter(x => x !== u); state.utensils = state.utensils.filter(x => x !== u.id);
      setCustomUtensils(state.customUtensils); save(); renderUtensils();
    });
    ul.append(li);
  }
}
$('#custom-utensil-form').onsubmit = e => {
  e.preventDefault();
  const fr = $('#custom-utensil-fr').value.trim(), en = $('#custom-utensil-en').value.trim().toLowerCase();
  if (!fr) return;
  const u = { id: 'c-' + uid(), fr, kw: en ? [en] : [] };
  state.customUtensils.push(u); state.utensils.push(u.id); setCustomUtensils(state.customUtensils); save();
  e.target.reset(); renderUtensils();
};

// ---------- RECETTES ----------
let db = cachedMealDB();
let spoonRecipes = [];
let shown = 40;
const DIFF = ['', 'Facile', 'Moyen', 'Difficile'];
const dots = d => '●'.repeat(d) + '○'.repeat(3 - d);
const fmtTime = m => m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? String(m % 60).padStart(2, '0') : ''}` : `${m} min`;
const isFr = rec => rec.lang === 'fr';
const titleOf = rec => isFr(rec) || state.showEnglish ? rec.title : (cachedTr(rec.title) || rec.title);
const ago = t => { const d = Math.floor((Date.now() - t) / 864e5); return d === 0 ? "aujourd'hui" : d === 1 ? 'hier' : `il y a ${d} j`; };

function allRecipes() {
  const seen = new Set(), out = [];
  for (const r of [...state.myRecipes, ...spoonRecipes, ...Object.values(state.saved), ...(db?.recipes || [])]) if (!seen.has(r.id)) { seen.add(r.id); out.push(r); }
  return out;
}
const getRecipe = id => allRecipes().find(r => r.id === id);

// Remplit les listes Type / Cuisine
function fillFilterOptions() {
  const t = $('#f-type');
  if (t.options.length === 1) DISH_TYPES.forEach(([v, l]) => t.append(new Option('🍽 ' + l, v)));
  const a = $('#f-area'), cur = a.value;
  const areas = [...new Set(allRecipes().map(r => r.area).filter(x => x && x !== 'Unknown'))]
    .map(x => [x, AREAS_FR[x] || x]).sort((p, q) => p[1].localeCompare(q[1], 'fr'));
  a.innerHTML = '<option value="">🌍 Cuisine</option>' + areas.map(([v, l]) => `<option value="${esc(v)}">🌍 ${esc(l)}</option>`).join('');
  a.value = cur;
}

function renderDbStatus() {
  const el = $('#db-status');
  if (!db) {
    el.innerHTML = `<div class="notice">Première utilisation : télécharge la base de recettes (gratuit, ~1 Mo, une seule fois).
      <button class="btn primary" id="btn-dl">⬇️ Télécharger les recettes</button><div class="progress" hidden><div></div></div></div>`;
    el.querySelector('#btn-dl').onclick = () => refreshDb(el);
  } else {
    el.textContent = `${allRecipes().length} recettes · ${state.stock.length} produits en stock`;
  }
  $('#btn-spoon').hidden = !state.spoonKey;
}
async function refreshDb(el) {
  const btn = el.querySelector('button'), bar = el.querySelector('.progress');
  if (btn) btn.disabled = true; if (bar) bar.hidden = false;
  try {
    db = await downloadMealDB(p => { if (bar) bar.firstElementChild.style.width = Math.round(p * 100) + '%'; });
    toast(`${db.recipes.length} recettes téléchargées 🎉`);
  } catch (e) { toast(e.message); if (btn) btn.disabled = false; }
  renderRecipes(); renderSettings();
}

['#f-time', '#f-missing', '#f-diff', '#f-view', '#f-type', '#f-area'].forEach(s => $(s).onchange = () => { shown = 40; renderRecipes(); });
let searchT; $('#r-search').oninput = () => { clearTimeout(searchT); searchT = setTimeout(() => { shown = 40; renderRecipes(); }, 200); };
$('#f-utensils').checked = state.hideImpossible;
$('#f-utensils').onchange = e => { state.hideImpossible = e.target.checked; save(); renderRecipes(); };

/** Recettes filtrées selon l'écran Recettes */
function filteredRecipes() {
  const view = $('#f-view').value;
  const maxT = +$('#f-time').value, maxM = +$('#f-missing').value, maxD = +$('#f-diff').value;
  const type = $('#f-type').value, area = $('#f-area').value, q = norm($('#r-search').value);
  let pool = allRecipes();
  if (view === 'fav') pool = pool.filter(r => state.favorites.includes(r.id));
  if (view === 'mine') pool = state.myRecipes;
  if (view === 'history') { const ids = new Set(state.history.map(x => x.id)); pool = pool.filter(r => ids.has(r.id)); }
  const includeAll = view !== 'all' || !!q;
  let ranked = rankRecipes(pool, state, { includeAll })
    .filter(r => (!maxT || r.info.time <= maxT) && r.match.missing <= maxM && r.info.difficulty <= maxD && (!state.hideImpossible || !r.lacking.length)
      && (!type || dishTypeOf(r.rec) === type) && (!area || r.rec.area === area));
  if (q) ranked = ranked.filter(({ rec }) => norm(rec.title).includes(q) || norm(cachedTr(rec.title) || '').includes(q)
    || rec.ingredients.some(i => norm(i.name).includes(q) || norm(i.label || enToFr(i.name) || '').includes(q)));
  if (view === 'history') ranked.sort((a, b) => b.cooked - a.cooked);
  return ranked;
}

function renderRecipes() {
  renderDbStatus(); fillFilterOptions();
  const list = $('#recipe-list'); list.innerHTML = '';
  const empty = $('#recipe-empty');
  const view = $('#f-view').value;
  if (!db && !spoonRecipes.length && !state.myRecipes.length) { empty.textContent = ''; return; }
  if (!state.stock.length && view === 'all' && !$('#r-search').value) { empty.innerHTML = 'Ajoute des produits dans ton stock pour voir des idées de recettes 🧺'; return; }
  const ranked = filteredRecipes();
  empty.innerHTML = ranked.length ? '' : { fav: 'Aucun favori pour l\'instant. Touche ☆ sur une recette.', mine: 'Aucune recette perso. Touche « 📝 Créer ma recette ».', history: 'Tu n\'as encore rien cuisiné avec l\'appli.' }[view]
    || 'Aucune recette ne correspond.<br>Essaie d\'élargir les filtres ou d\'ajouter des produits.';
  for (const r of ranked.slice(0, shown)) list.append(recipeCard(r));
  if (ranked.length > shown) {
    const more = h(`<button class="btn">Voir plus (${ranked.length - shown} autres)</button>`);
    more.onclick = () => { shown += 40; renderRecipes(); };
    list.append(more);
  }
}

function recipeCard({ rec, match, info, lacking, cooked }) {
  const status = match.missing === 0 ? '<span class="chip ok">✅ Tout est là</span>'
    : `<span class="chip ${match.missing <= 2 ? 'warn' : 'bad'}">🛒 Il manque ${match.missing}</span>`;
  const img = rec.img ? (rec.source === 'TheMealDB' ? rec.img + '/medium' : rec.img) : '';
  const card = h(`<article class="card">
    ${img ? `<img src="${esc(img)}" alt="" loading="lazy">` : `<div style="width:104px;flex:none;display:grid;place-items:center;font-size:2.4rem;background:var(--accent-soft)">📝</div>`}
    <div class="body">
      <h3>${esc(titleOf(rec))}</h3>
      <div class="meta"><span>⏱ ${info.timeEstimated ? '≈ ' : ''}${fmtTime(info.time)}</span><span>${dots(info.difficulty)} ${DIFF[info.difficulty]}</span></div>
      <div class="chips">${status}<span class="chip">🧺 ${match.have} à toi</span>${lacking.length ? `<span class="chip bad">🍴 ${esc(lacking.map(utLabel).join(', '))}</span>` : ''}${cooked ? `<span class="chip">🕑 ${ago(cooked)}</span>` : ''}</div>
      <span class="src">${esc(rec.source === 'Perso' ? '📝 Ma recette' : rec.source)}${rec.area && rec.area !== 'Unknown' && rec.area !== 'Perso' ? ' · ' + esc(AREAS_FR[rec.area] || rec.area) : ''}</span>
    </div>${state.favorites.includes(rec.id) ? '<span class="heart">⭐</span>' : ''}</article>`);
  card.onclick = () => showRecipe(rec);
  return card;
}

$('#btn-tonight').onclick = () => {
  if (!db && !state.myRecipes.length) return toast('Télécharge d\'abord les recettes');
  const pool = rankRecipes(allRecipes(), state).filter(r => !r.recent && !r.lacking.length && r.info.difficulty <= 2);
  let cands = pool.filter(r => r.match.missing === 0);
  if (cands.length < 3) cands = pool.filter(r => r.match.missing <= 1);
  if (!cands.length) cands = pool.filter(r => r.match.missing <= 2);
  if (!cands.length) return toast('Rien de faisable ce soir avec ton stock… direction les courses 🛒', 3500);
  const pick = cands.slice(0, 30)[Math.floor(Math.random() * Math.min(30, cands.length))];
  navigator.vibrate?.(30);
  showRecipe(pick.rec, false, true);
};

$('#btn-spoon').onclick = async () => {
  const keys = state.stock.map(s => s.key).filter(Boolean);
  if (!keys.length) return toast('Ajoute d\'abord des produits reconnus');
  const b = $('#btn-spoon'); b.disabled = true; b.innerHTML = '<span class="spinner"></span> Recherche…';
  try { spoonRecipes = await searchSpoonacular(state.spoonKey, keys); toast(`${spoonRecipes.length} recettes Spoonacular ajoutées`); }
  catch (e) { toast(e.message, 4000); }
  b.disabled = false; b.textContent = '🔎 Chercher sur Spoonacular';
  renderRecipes();
};
$('#btn-new-recipe').onclick = () => editRecipe(undefined, r => { closeSheet(); if (r) { $('#f-view').value = 'mine'; $('#r-search').value = ''; renderRecipes(); } });

// Quantités lisibles en français
const WORDS = {
  clove: ['gousse', 'gousses'], slice: ['tranche', 'tranches'], can: ['boîte', 'boîtes'], tin: ['boîte', 'boîtes'], handful: ['poignée', 'poignées'],
  bunch: ['botte', 'bottes'], sprig: ['brin', 'brins'], stick: ['branche', 'branches'], leaf: ['feuille', 'feuilles'], leave: ['feuille', 'feuilles'],
  fillet: ['filet', 'filets'], breast: ['blanc', 'blancs'], piece: ['morceau', 'morceaux'], sheet: ['feuille', 'feuilles'], packet: ['sachet', 'sachets'],
  large: ['gros', 'gros'], medium: ['moyen', 'moyens'], small: ['petit', 'petits'], whole: ['entier', 'entiers'], jar: ['pot', 'pots'],
};
const FREE = [[/to taste|to season|season|as required|as needed|as desired/, 'selon le goût'], [/to serve|for serving/, 'pour servir'], [/garnish/, 'pour décorer'],
  [/dash|splash|drizzle/, 'un filet'], [/handful/, '1 poignée'], [/top|sprinkl/, 'un peu']];
function niceNum(x) {
  if (x >= 10) return String(Math.round(x));
  const r = Math.round(x * 4) / 4, i = Math.floor(r), f = r - i;
  const fr = { 0: '', .25: '¼', .5: '½', .75: '¾' }[f];
  return i ? `${i}${fr ? ' ' + fr : ''}` : (fr || '¼');
}
function showMeasure(ing, factor) {
  const m = (ing.measure || '').toLowerCase();
  if (/pinch/.test(m)) return '1 pincée';
  if (ing.qty == null) { for (const [re, t] of FREE) if (re.test(m)) return t; return ing.measure; }
  const q = ing.qty * factor;
  if (/tbsp|tbs|tablespoon|tblsp|tbls/.test(m)) return `${niceNum(q / 15)} c. à soupe`;
  if (/tsp|teaspoon/.test(m)) return `${niceNum(q / 5)} c. à café`;
  if (/cup/.test(m)) return `${niceNum(q / 240)} tasse${q > 240 ? 's' : ''} (${fmtQty(q, 'ml')})`;
  if (ing.unit === 'g' || ing.unit === 'ml') return fmtQty(q, ing.unit);
  const w = (m.match(/[a-z]+/) || [''])[0].replace(/e?s$/, '');
  const word = WORDS[w] || WORDS[w + 'e'];
  const n = niceNum(q);
  return word ? `${n} ${q > 1 ? word[1] : word[0]}` : n;
}
const ingName = (i, en) => en ? i.name : (i.label || enToFr(i.name) || i.name);

let currentRecipe = null;
async function showRecipe(rec, keepScroll, fromTonight) {
  const scroll = $('#sheet').scrollTop;
  const match = matchRecipe(rec, state.stock, state.staples, state.persons);
  const info = analyze(rec);
  const owned = ownedUtensils(state.utensils);
  const fr = isFr(rec), en = !fr && state.showEnglish;
  const fav = state.favorites.includes(rec.id);
  const lastCook = state.history.find(x => x.id === rec.id);
  const icon = { have: '✅', low: '⚠️', staple: '🧂', missing: '🛒' };
  const toBuy = match.items.filter(i => i.status === 'missing' || i.status === 'low');

  const body = openSheet(`
    ${rec.img ? `<img class="recipe-hero" src="${esc(rec.img)}" alt="">` : ''}
    ${fromTonight ? '<div class="notice">🎲 Proposition du soir ! Pas convaincu ? <button class="btn small" id="rc-again">Une autre</button></div>' : ''}
    <div style="float:right;display:flex;gap:6px;margin-left:8px">
      <button class="btn small" id="rc-fav" aria-label="Favori">${fav ? '⭐' : '☆'}</button>
      ${fr ? '' : `<button class="btn small" id="rc-lang">${en ? '🇫🇷 FR' : '🇬🇧 EN'}</button>`}
    </div>
    <h2 class="recipe-title" id="rc-title">${esc(titleOf(rec))}</h2>
    <div class="meta" style="margin-bottom:10px">
      <span>⏱ ${info.timeEstimated ? '≈ ' : ''}${fmtTime(info.time)}${info.timeEstimated ? ' (estimé)' : ''}</span>
      <span>${dots(info.difficulty)} ${DIFF[info.difficulty]}</span>
      <span>👥 recette de base : ${rec.servingsEstimated ? '≈ 4' : rec.servings} pers.</span>
      ${lastCook ? `<span>🕑 faite ${ago(lastCook.date)}</span>` : ''}
    </div>
    <div class="persons" style="background:var(--accent);display:inline-flex;margin-bottom:12px">
      <button data-p="-1">−</button><span style="color:#fff">${state.persons} pers.</span><button data-p="1">+</button></div>
    ${info.utensils.length ? `<div class="chips">${info.utensils.map(u => `<span class="chip ${owned.has(u) ? '' : 'bad'}">${owned.has(u) ? '🍴' : '❌'} ${esc(utLabel(u))}</span>`).join('')}</div>` : ''}
    <h3>Ingrédients</h3>
    <ul class="ing-list">${match.items.map(i => `<li class="${i.status === 'staple' ? 'staple' : ''}">
      <span class="ic">${icon[i.status]}</span><span>${esc(ingName(i, en))}${i.stock ? `<br><small class="src">stock : ${esc(i.stock.name)} (${fmtStock(i.stock)})</small>` : ''}</span>
      <span class="amt">${esc(showMeasure(i, match.factor))}</span></li>`).join('')}</ul>
    <p class="hint small">✅ tu l'as · ⚠️ pas assez · 🧂 produit de base · 🛒 à acheter. Quantités converties : à vérifier.</p>
    ${toBuy.length ? `<button class="btn small" id="rc-shop">🛒 Ajouter ${toBuy.length} produit(s) aux courses</button>` : ''}
    <h3>Préparation</h3>
    <div id="rc-trmsg"></div>
    <ol class="steps" id="rc-steps">${rec.steps.map(s => `<li>${esc(fr || en ? s : (cachedTr(s) || s))}</li>`).join('')}</ol>
    ${rec.video ? `<p><a href="${esc(rec.video)}" target="_blank" rel="noopener">▶️ Voir la vidéo</a></p>` : ''}
    ${rec.url ? `<p><a href="${esc(rec.url)}" target="_blank" rel="noopener">🔗 Recette d'origine</a></p>` : ''}
    ${rec.source === 'Perso' ? '<button class="btn small" id="rc-edit">✏️ Modifier ma recette</button>' : ''}
    <div class="sticky-actions"><button class="btn" id="rc-cookmode">👨‍🍳 Mode cuisine</button><button class="btn primary" id="rc-cook">✅ J'ai cuisiné ça</button></div>`,
    () => { currentRecipe = null; });
  currentRecipe = rec;
  if (keepScroll) $('#sheet').scrollTop = scroll;

  body.querySelectorAll('[data-p]').forEach(b => b.onclick = () => changePersons(+b.dataset.p));
  body.querySelector('#rc-again')?.addEventListener('click', () => $('#btn-tonight').click());
  body.querySelector('#rc-lang')?.addEventListener('click', () => { state.showEnglish = !state.showEnglish; save(); showRecipe(rec, true); renderRecipes(); });
  body.querySelector('#rc-fav').onclick = () => {
    if (fav) state.favorites = state.favorites.filter(x => x !== rec.id);
    else { state.favorites.push(rec.id); keepRecipe(rec); }
    save(); toast(fav ? 'Retirée des favoris' : 'Ajoutée aux favoris ⭐'); showRecipe(rec, true); renderRecipes();
  };
  body.querySelector('#rc-shop')?.addEventListener('click', () => {
    let n = 0;
    for (const i of toBuy) {
      const e = entryForRecipeName(i.name);
      const need = i.need != null && (i.unit === 'g' || i.unit === 'ml' || i.unit === 'pcs') ? Math.ceil(i.need - (i.status === 'low' && compatible(i.stock.unit, i.unit) ? i.stock.qty : 0)) : null;
      if (addToShopping({ name: cap(ingName(i, false)), key: e?.en || (i.key ?? null), qty: need > 0 ? need : null, unit: i.unit || e?.unit || 'pcs', from: titleOf(rec) })) n++;
    }
    save(); renderShopping(); toast(`${n} produit(s) ajouté(s) à la liste de courses 🛒`);
  });
  body.querySelector('#rc-edit')?.addEventListener('click', () => editRecipe(rec, r => { renderRecipes(); if (r) showRecipe(r); else closeSheet(); }));
  body.querySelector('#rc-cook').onclick = () => cookRecipe(rec, match);
  body.querySelector('#rc-cookmode').onclick = () => startCooking({
    title: titleOf(rec),
    steps: [...body.querySelectorAll('#rc-steps li')].map(li => li.textContent),
    ingredients: match.items.map(i => ({ label: `${icon[i.status]} ${ingName(i, en)}`, amount: showMeasure(i, match.factor) })),
  });

  // Traduction (si pas déjà en cache)
  if (!fr && !en && (!cachedTr(rec.title) || rec.steps.some(s => !cachedTr(s)))) {
    const msg = body.querySelector('#rc-trmsg');
    msg.innerHTML = '<p class="hint"><span class="spinner"></span> Traduction en cours…</p>';
    try {
      const [title, ...steps] = await translateAll([rec.title, ...rec.steps]);
      if (currentRecipe !== rec || state.showEnglish) return;
      body.querySelector('#rc-title').textContent = title;
      body.querySelector('#rc-steps').innerHTML = steps.map(s => `<li>${esc(s)}</li>`).join('');
      msg.innerHTML = '';
      if (currentTab === 'recettes') renderRecipes();
    } catch (e) {
      if (body.isConnected) msg.innerHTML = `<div class="notice">⚠️ Traduction impossible pour le moment (${esc(e.message)}). Texte affiché en anglais.</div>`;
    }
  }
}
/** Garde une copie des recettes Spoonacular utilisées (sinon elles disparaissent au rechargement) */
function keepRecipe(rec) { if (rec.source === 'Spoonacular') state.saved[rec.id] = rec; }

/** Retire du stock ce qui a été utilisé et note la recette dans l'historique */
function cookRecipe(rec, match) {
  const used = match.items.filter(i => i.stock);
  const rows = used.map((i, n) => {
    let amount = '';
    if (i.need != null && compatible(i.stock.unit, i.unit)) amount = Math.round(i.need);
    else if (i.stock.unit === 'pcs') amount = i.unit === 'pcs' && i.need ? Math.ceil(i.need) : 1;
    const u = i.stock.unit === 'pcs' ? 'pce' : i.stock.unit;
    return `<li><label style="display:flex;gap:10px;align-items:center;width:100%">
      <input type="checkbox" data-n="${n}" ${i.stock.qty != null ? 'checked' : ''} style="width:20px;height:20px;accent-color:var(--accent)">
      <span style="flex:1">${esc(i.stock.name)}<br><small class="src">en stock : ${fmtStock(i.stock)}</small></span>
      <input type="number" inputmode="decimal" data-q="${n}" value="${amount}" style="width:80px"> ${u}</label></li>`;
  }).join('');
  const body = openSheet(`<h2>Bon appétit ! 😋</h2>
    ${used.length ? `<p class="hint">Je retire ces quantités de ton stock (pour ${state.persons} pers.). Ajuste si besoin.</p><ul class="list">${rows}</ul>`
      : '<p class="hint">Aucun produit de ton stock à retirer.</p>'}
    <div class="actions" style="margin-top:14px"><button class="btn" id="ck-cancel">Annuler</button><button class="btn primary" id="ck-ok">Valider</button></div>`);
  body.querySelector('#ck-cancel').onclick = () => showRecipe(rec);
  body.querySelector('#ck-ok').onclick = () => {
    let removed = 0;
    used.forEach((i, n) => {
      if (!body.querySelector(`[data-n="${n}"]`).checked) return;
      const q = parseFloat(body.querySelector(`[data-q="${n}"]`).value);
      if (isNaN(q) || i.stock.qty == null) return;
      i.stock.qty = Math.max(0, i.stock.qty - q);
      if (i.stock.qty <= 0) { state.stock = state.stock.filter(s => s !== i.stock); removed++; }
    });
    state.history.unshift({ id: rec.id, title: titleOf(rec), date: Date.now() });
    state.history = state.history.slice(0, 200);
    keepRecipe(rec);
    save(); renderStock(); renderRecipes(); closeSheet();
    toast(`Stock mis à jour${removed ? ` · ${removed} produit(s) épuisé(s)` : ''} · ajouté à l'historique`);
  };
}

// ---------- RÉGLAGES & SAUVEGARDE ----------
function renderSettings() {
  const box = $('#staples'); box.innerHTML = '';
  for (const k of state.staples) {
    const c = h(`<span class="chip">${esc(ingLabel(k))}<button aria-label="Retirer">✕</button></span>`);
    c.querySelector('button').onclick = () => { state.staples = state.staples.filter(x => x !== k); save(); renderSettings(); };
    box.append(c);
  }
  $('#set-english').checked = state.showEnglish;
  $('#set-theme').value = state.theme;
  $('#spoon-key').value = state.spoonKey;
  $('#db-info').textContent = db ? `${db.recipes.length} recettes TheMealDB, mises à jour le ${new Date(db.date).toLocaleDateString('fr-FR')}.` : 'Pas encore téléchargée.';
  $('#backup-info').textContent = state.lastBackup
    ? `Dernière sauvegarde : ${new Date(state.lastBackup).toLocaleDateString('fr-FR')}. Tes données restent sur ton téléphone.`
    : 'Tes données restent sur ton téléphone. Fais-en une copie de temps en temps (par exemple vers Google Drive avec « Sauvegarder »).';
  $('#backup-notice').innerHTML = backupDue() ? '<div class="notice">💾 Ça fait plus d\'une semaine sans sauvegarde : pense à en faire une (en bas de cette page).</div>' : '';
}
const backupDue = () => (state.stock.length || state.myRecipes.length) && Date.now() - (state.lastBackup || 0) > 7 * 864e5;
autocomplete($('#staple-add'), $('#staple-sugg'), e => {
  if (!e) return;
  if (!state.staples.includes(e.en)) state.staples.push(e.en);
  $('#staple-add').value = ''; save(); renderSettings();
}, { allowFree: false });
$('#set-english').onchange = e => { state.showEnglish = e.target.checked; save(); };
$('#set-theme').onchange = e => { state.theme = e.target.value; save(); applyTheme(); };
$('#spoon-key').onchange = e => { state.spoonKey = e.target.value.trim(); save(); toast(state.spoonKey ? 'Clé enregistrée' : 'Clé retirée'); };
$('#btn-refresh-db').onclick = async () => {
  const b = $('#btn-refresh-db'); b.disabled = true; b.innerHTML = '<span class="spinner"></span> Téléchargement…';
  try { db = await downloadMealDB(); toast(`${db.recipes.length} recettes à jour`); } catch (e) { toast(e.message); }
  b.disabled = false; b.textContent = '🔄 Mettre à jour les recettes';
  renderSettings();
};
const backupName = () => `frigo-chef-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`;
function markBackup() { state.lastBackup = Date.now(); save(); renderSettings(); }
$('#btn-share-backup').onclick = async () => {
  const file = new File([exportData()], backupName(), { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Sauvegarde Frigo Chef' }); markBackup(); toast('Sauvegarde envoyée ✅'); }
    catch (e) { if (e.name !== 'AbortError') toast('Partage impossible : utilise « Télécharger »'); }
  } else $('#btn-export').click();
};
$('#btn-export').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([exportData()], { type: 'application/json' }));
  a.download = backupName(); a.click();
  markBackup(); toast('Sauvegarde téléchargée ✅');
};
$('#import-file').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  if (!confirm('Remplacer toutes tes données actuelles par cette sauvegarde ?')) return;
  try { importData(await f.text()); setCustomUtensils(state.customUtensils); applyTheme(); init(); toast('Données restaurées ✅'); }
  catch { toast('Fichier invalide'); }
};

// ---------- Démarrage ----------
function init() { renderPersons(); renderStock(); renderUtensils(); renderSettings(); renderShopping(); }
setCustomUtensils(state.customUtensils);
applyTheme();
init();
// demande au navigateur de ne pas effacer les données de l'appli
navigator.storage?.persist?.().catch(() => { });
if (backupDue()) setTimeout(() => toast('💾 Pense à sauvegarder tes données (Réglages)', 4000), 1500);
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
