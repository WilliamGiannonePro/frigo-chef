// Interface de l'application
import { UTENSILS } from './data.js';
import { state, save, uid, exportData, importData } from './store.js';
import { suggest, enToFr, entryForKey, toBase, fmtQty, UNITS, compatible, norm } from './ingredients.js';
import { startScanner, stopScanner, listCameras, scanImageFile, lookupBarcode, recognizePhoto } from './scan.js';
import { cachedMealDB, downloadMealDB, searchSpoonacular, rankRecipes, matchRecipe, analyze, ownedUtensils, setCustomUtensils } from './recipes.js';
import { translateAll, cachedTr } from './translate.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };

// ---------- Utilitaires UI ----------
let toastT;
function toast(msg, ms = 2600) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, ms);
}
let onSheetClose = null;
function openSheet(html, onClose) {
  const wasOpen = !$('#sheet-bg').hidden;
  if (wasOpen) { const cb = onSheetClose; onSheetClose = null; cb?.(); } // on remplace le contenu sans toucher à l'historique
  $('#sheet-body').innerHTML = '';
  if (typeof html === 'string') $('#sheet-body').innerHTML = html; else $('#sheet-body').append(html);
  $('#sheet-bg').hidden = false; $('#sheet').scrollTop = 0;
  onSheetClose = onClose || null;
  if (!wasOpen) history.pushState({ sheet: true }, '');
  return $('#sheet-body');
}
function closeSheet(fromHistory) {
  if ($('#sheet-bg').hidden) return;
  $('#sheet-bg').hidden = true;
  const cb = onSheetClose; onSheetClose = null; cb?.();
  if (!fromHistory && history.state?.sheet) history.back();
}
$('#sheet-close').onclick = () => closeSheet();
$('#sheet-bg').onclick = e => { if (e.target.id === 'sheet-bg') closeSheet(); };
addEventListener('popstate', () => closeSheet(true)); // bouton retour Android

function setTab(name) {
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.id === 'tab-' + name));
  document.querySelectorAll('.tabbar button').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
  if (name === 'recettes') renderRecipes();
  if (name === 'reglages') renderSettings();
  scrollTo(0, 0);
}
document.querySelectorAll('.tabbar button').forEach(b => b.onclick = () => setTab(b.dataset.tab));

// Nombre de personnes
function renderPersons() { $('#persons-label').textContent = `${state.persons} pers.`; }
document.querySelectorAll('[data-persons]').forEach(b => b.onclick = () => {
  state.persons = Math.min(20, Math.max(1, state.persons + +b.dataset.persons)); save(); renderPersons();
  if ($('#tab-recettes').classList.contains('active')) renderRecipes();
  if (currentRecipe && !$('#sheet-bg').hidden) showRecipe(currentRecipe, true);
});

// Auto-complétion réutilisable
function autocomplete(input, list, onPick, { allowFree = true } = {}) {
  const render = () => {
    const q = input.value.trim();
    const res = suggest(q);
    list.innerHTML = '';
    for (const e of res) {
      const li = h(`<li>${esc(e.fr)}<small>${esc(e.en)}</small></li>`);
      li.onmousedown = li.ontouchstart = ev => { ev.preventDefault(); list.innerHTML = ''; onPick(e, q); };
      list.append(li);
    }
    if (allowFree && q && !res.some(e => norm(e.fr) === norm(q))) {
      const li = h(`<li>➕ « ${esc(q)} » <small>produit libre</small></li>`);
      li.onmousedown = li.ontouchstart = ev => { ev.preventDefault(); list.innerHTML = ''; onPick(null, q); };
      list.append(li);
    }
  };
  input.addEventListener('input', render);
  input.addEventListener('focus', render);
  input.addEventListener('blur', () => setTimeout(() => list.innerHTML = '', 150));
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); list.firstElementChild?.onmousedown(e); } });
}

// ---------- STOCK ----------
const ingLabel = key => entryForKey(key)?.fr || enToFr(key) || key;
function stepFor(item) { return item.unit === 'pcs' ? 1 : (item.qty ?? 0) >= 500 ? 100 : (item.qty ?? 0) >= 100 ? 50 : 10; }
function fmtStock(item) {
  if (item.qty == null) return '—';
  return item.unit === 'pcs' ? `${fmtQty(item.qty, 'pcs')} pce${item.qty > 1 ? 's' : ''}` : fmtQty(item.qty, item.unit);
}

function renderStock() {
  const ul = $('#stock-list'); ul.innerHTML = '';
  const items = [...state.stock].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  for (const it of items) {
    const li = h(`<li>
      ${it.img ? `<img class="thumb" src="${esc(it.img)}" alt="" loading="lazy">` : `<div class="thumb">🥫</div>`}
      <div class="grow"><div class="name">${esc(it.name)}</div>
        <div class="sub">${it.key ? '= ' + esc(ingLabel(it.key)) : '⚠️ ingrédient non reconnu, touche pour corriger'}</div></div>
      <div class="qty"><button aria-label="Moins">−</button><span>${fmtStock(it)}</span><button aria-label="Plus">+</button></div>
    </li>`);
    li.querySelector('.grow').onclick = () => editItem(it);
    const [minus, plus] = li.querySelectorAll('.qty button');
    minus.onclick = () => {
      it.qty = Math.max(0, (it.qty ?? 0) - stepFor(it));
      if (it.qty === 0) { if (confirm(`Plus de « ${it.name} » ? Le retirer du stock ?`)) state.stock = state.stock.filter(s => s !== it); else it.qty = stepFor(it); }
      save(); renderStock();
    };
    plus.onclick = () => { it.qty = (it.qty ?? 0) + stepFor(it); save(); renderStock(); };
    ul.append(li);
  }
  $('#stock-empty').hidden = state.stock.length > 0;
}

/** Formulaire d'ajout / modification d'un article */
function editItem(item, { isNew = false, title } = {}) {
  const it = { ...item };
  const unitOpts = UNITS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
  const body = openSheet(`
    <h2>${esc(title || (isNew ? 'Ajouter au stock' : 'Modifier'))}</h2>
    ${it.img ? `<img src="${esc(it.img)}" alt="" style="height:90px;border-radius:10px;margin-bottom:10px">` : ''}
    <label class="field"><span>Nom</span><input id="ei-name" value="${esc(it.name || '')}"></label>
    <label class="field"><span>Ingrédient utilisé pour les recettes</span>
      <div class="autocomplete"><input id="ei-key" type="search" value="${esc(it.key ? ingLabel(it.key) : '')}" placeholder="ex : pâtes, oeuf, tomate…" autocomplete="off">
      <ul class="suggestions" id="ei-sugg"></ul></div></label>
    <div class="row">
      <label class="field"><span>Quantité</span><input id="ei-qty" type="number" inputmode="decimal" min="0" step="any" value="${it.qty ?? ''}"></label>
      <label class="field"><span>Unité</span><select id="ei-unit">${unitOpts}</select></label>
    </div>
    <div class="actions">
      ${isNew ? '' : '<button class="btn danger" id="ei-del">🗑 Supprimer</button>'}
      <button class="btn primary" id="ei-ok">${isNew ? 'Ajouter' : 'Enregistrer'}</button>
    </div>`);
  const unitSel = body.querySelector('#ei-unit');
  // affiche kg / L pour les grosses quantités
  if (it.unit === 'g' && it.qty >= 1000) { unitSel.value = 'kg'; body.querySelector('#ei-qty').value = it.qty / 1000; }
  else if (it.unit === 'ml' && it.qty >= 1000) { unitSel.value = 'L'; body.querySelector('#ei-qty').value = it.qty / 1000; }
  else unitSel.value = it.unit || 'g';

  const keyInput = body.querySelector('#ei-key');
  autocomplete(keyInput, body.querySelector('#ei-sugg'), e => {
    if (!e) return;
    it.key = e.en; keyInput.value = e.fr;
    if (!body.querySelector('#ei-name').value) body.querySelector('#ei-name').value = e.fr[0].toUpperCase() + e.fr.slice(1);
    if (!body.querySelector('#ei-qty').value) unitSel.value = e.unit;
  }, { allowFree: false });
  keyInput.addEventListener('change', () => { if (!keyInput.value.trim()) it.key = null; });

  body.querySelector('#ei-ok').onclick = () => {
    const name = body.querySelector('#ei-name').value.trim() || keyInput.value.trim();
    if (!name) return toast('Donne un nom au produit');
    const raw = parseFloat(body.querySelector('#ei-qty').value.replace?.(',', '.') ?? body.querySelector('#ei-qty').value);
    const { qty, unit } = toBase(isNaN(raw) ? null : raw, unitSel.value);
    Object.assign(it, { name, qty: qty == null ? null : qty, unit });
    if (isNew) {
      // fusionne avec un article identique déjà présent
      const same = state.stock.find(s => (it.barcode && s.barcode === it.barcode) || (s.key && s.key === it.key && norm(s.name) === norm(it.name)));
      if (same && compatible(same.unit, it.unit) && same.qty != null && it.qty != null) { same.qty += it.qty; toast(`Quantité ajoutée à « ${same.name} »`); }
      else { state.stock.push({ ...it, id: uid() }); toast(`« ${name} » ajouté`); }
    } else {
      const idx = state.stock.findIndex(s => s.id === it.id); state.stock[idx] = it;
    }
    save(); renderStock(); closeSheet();
  };
  body.querySelector('#ei-del')?.addEventListener('click', () => {
    state.stock = state.stock.filter(s => s.id !== it.id); save(); renderStock(); closeSheet(); toast('Supprimé');
  });
}

// Saisie rapide
autocomplete($('#quick-add'), $('#quick-sugg'), (e, q) => {
  $('#quick-add').value = ''; $('#quick-add').blur();
  if (e) editItem({ name: e.fr[0].toUpperCase() + e.fr.slice(1), key: e.en, unit: e.unit, qty: e.unit === 'pcs' ? 1 : null }, { isNew: true });
  else editItem({ name: q, key: null, unit: 'g', qty: null }, { isNew: true });
});

// ---------- SCAN ----------
$('#btn-scan').onclick = openScanner;
async function openScanner() {
  const body = openSheet(`
    <h2>Scanner un code-barres</h2>
    <div class="video-wrap"><video id="sc-video" class="mirror" playsinline muted></video><div class="aim"></div>
      <div class="msg" id="sc-msg">Place le code-barres dans le cadre, à 15–20 cm</div></div>
    <div class="row" style="margin-bottom:10px"><select id="sc-cam"></select></div>
    <div class="actions">
      <label class="btn">🖼 Depuis une photo<input type="file" id="sc-file" accept="image/*" hidden></label>
    </div>
    <div class="row"><input id="sc-manual" inputmode="numeric" placeholder="ou tape le numéro du code-barres"><button class="btn" id="sc-go" style="flex:none">OK</button></div>`,
    () => stopScanner());
  const video = body.querySelector('#sc-video'), sel = body.querySelector('#sc-cam'), msg = body.querySelector('#sc-msg');
  const go = async opts => {
    try { await startScanner(video, handleCode, opts); }
    catch (e) { msg.textContent = '⚠️ Caméra indisponible : ' + (e.name === 'NotAllowedError' ? 'autorise l\'accès à la caméra' : e.message); }
  };
  await go({ facing: 'user' }); // caméra frontale par défaut
  try {
    const cams = await listCameras();
    sel.innerHTML = cams.map((c, i) => `<option value="${esc(c.deviceId)}">${esc(c.label || 'Caméra ' + (i + 1))}</option>`).join('');
    const cur = video.srcObject?.getVideoTracks()[0]?.getSettings().deviceId;
    if (cur) sel.value = cur;
    sel.hidden = cams.length < 2;
    sel.onchange = () => {
      const label = sel.selectedOptions[0].textContent.toLowerCase();
      video.classList.toggle('mirror', /front|avant|user|facing front/.test(label));
      go({ deviceId: sel.value });
    };
  } catch { sel.hidden = true; }
  body.querySelector('#sc-file').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    msg.textContent = 'Lecture de la photo…';
    const code = await scanImageFile(f).catch(() => null);
    if (code) handleCode(code); else { msg.textContent = 'Aucun code-barres trouvé sur la photo'; toast('Aucun code-barres trouvé sur la photo'); }
  };
  const manual = () => { const v = body.querySelector('#sc-manual').value.replace(/\D/g, ''); if (v.length >= 8) handleCode(v); else toast('Numéro trop court'); };
  body.querySelector('#sc-go').onclick = manual;
  body.querySelector('#sc-manual').onkeydown = e => { if (e.key === 'Enter') manual(); };
}

async function handleCode(code) {
  stopScanner();
  openSheet(`<h2>Code ${esc(code)}</h2><p><span class="spinner"></span> Recherche du produit sur Open Food Facts…</p>`);
  let prod = null;
  try { prod = await lookupBarcode(code); }
  catch { toast('Pas de connexion à Open Food Facts : saisie manuelle'); }
  if (prod) {
    editItem({ name: prod.name, key: prod.key, qty: prod.qty, unit: prod.unit, barcode: code, img: prod.img }, { isNew: true, title: 'Produit trouvé ✅' });
  } else {
    editItem({ name: '', key: null, qty: null, unit: 'g', barcode: code }, { isNew: true, title: 'Produit inconnu : complète-le' });
    // on mémorise ce que l'utilisateur saisira pour ce code-barres
    const ok = $('#ei-ok'), orig = ok.onclick;
    ok.onclick = () => {
      const last = () => state.stock.find(s => s.barcode === code);
      orig();
      const it = last();
      if (it) { state.barcodes[code] = { code, name: it.name, key: it.key, qty: it.qty, unit: it.unit, img: null }; save(); }
    };
  }
}

// ---------- RECONNAISSANCE PHOTO ----------
$('#btn-photo').onclick = () => {
  const body = openSheet(`
    <h2>Fruit ou légume en photo</h2>
    <p class="hint">L'appli essaie de deviner ce que c'est (gratuit, sur ton téléphone). Ça marche surtout pour les fruits et légumes courants, et ça peut se tromper : tu valides toujours.</p>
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
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;

// ---------- USTENSILES ----------
function allUtensils() { return [...UTENSILS, ...state.customUtensils]; }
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
const titleOf = rec => state.showEnglish ? rec.title : (cachedTr(rec.title) || rec.title);

function renderDbStatus() {
  const el = $('#db-status');
  if (!db) {
    el.innerHTML = `<div class="notice">Première utilisation : télécharge la base de recettes (gratuit, ~1 Mo, une seule fois).
      <button class="btn primary" id="btn-dl">⬇️ Télécharger les recettes</button><div class="progress" hidden><div></div></div></div>`;
    el.querySelector('#btn-dl').onclick = () => refreshDb(el);
  } else {
    el.textContent = `${db.recipes.length + spoonRecipes.length} recettes en mémoire · ${state.stock.length} produits en stock`;
  }
  $('#spoon-row').hidden = !state.spoonKey;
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

['#f-time', '#f-missing', '#f-diff'].forEach(s => $(s).onchange = () => { shown = 40; renderRecipes(); });
$('#f-utensils').checked = state.hideImpossible;
$('#f-utensils').onchange = e => { state.hideImpossible = e.target.checked; save(); renderRecipes(); };

function renderRecipes() {
  renderDbStatus();
  const list = $('#recipe-list'); list.innerHTML = '';
  const empty = $('#recipe-empty');
  if (!db && !spoonRecipes.length) { empty.textContent = ''; return; }
  if (!state.stock.length) { empty.innerHTML = 'Ajoute des produits dans ton stock pour voir des idées de recettes 🧺'; return; }

  const maxT = +$('#f-time').value, maxM = +$('#f-missing').value, maxD = +$('#f-diff').value;
  const ranked = rankRecipes([...spoonRecipes, ...(db?.recipes || [])], state)
    .filter(r => (!maxT || r.info.time <= maxT) && r.match.missing <= maxM && r.info.difficulty <= maxD && (!state.hideImpossible || !r.lacking.length));

  empty.innerHTML = ranked.length ? '' : 'Aucune recette ne correspond.<br>Essaie d\'élargir les filtres ou d\'ajouter des produits.';
  for (const r of ranked.slice(0, shown)) {
    const { rec, match, info, lacking } = r;
    const status = match.missing === 0 ? '<span class="chip ok">✅ Tout est là</span>'
      : `<span class="chip ${match.missing <= 2 ? 'warn' : 'bad'}">🛒 Il manque ${match.missing}</span>`;
    const card = h(`<article class="card">
      <img src="${esc(rec.img)}${rec.source === 'TheMealDB' ? '/medium' : ''}" alt="" loading="lazy">
      <div class="body">
        <h3>${esc(titleOf(rec))}</h3>
        <div class="meta"><span>⏱ ${info.timeEstimated ? '≈ ' : ''}${fmtTime(info.time)}</span><span title="${DIFF[info.difficulty]}">${dots(info.difficulty)} ${DIFF[info.difficulty]}</span></div>
        <div class="chips">${status}<span class="chip">🧺 ${match.have} à toi</span>${lacking.length ? `<span class="chip bad">🍴 ${esc(lacking.map(utLabel).join(', '))}</span>` : ''}</div>
        <span class="src">${esc(rec.source)}${rec.area && rec.area !== 'Unknown' ? ' · ' + esc(rec.area) : ''}</span>
      </div></article>`);
    card.onclick = () => showRecipe(rec);
    list.append(card);
  }
  if (ranked.length > shown) {
    const more = h(`<button class="btn">Voir plus (${ranked.length - shown} autres)</button>`);
    more.onclick = () => { shown += 40; renderRecipes(); };
    list.append(more);
  }
}
const utLabel = id => allUtensils().find(u => u.id === id)?.fr || id;

$('#btn-spoon').onclick = async () => {
  const keys = state.stock.map(s => s.key).filter(Boolean);
  if (!keys.length) return toast('Ajoute d\'abord des produits reconnus');
  $('#btn-spoon').disabled = true; $('#btn-spoon').innerHTML = '<span class="spinner"></span> Recherche…';
  try {
    spoonRecipes = await searchSpoonacular(state.spoonKey, keys);
    toast(`${spoonRecipes.length} recettes Spoonacular ajoutées`);
  } catch (e) { toast(e.message, 4000); }
  $('#btn-spoon').disabled = false; $('#btn-spoon').textContent = '🔎 Chercher aussi sur Spoonacular';
  renderRecipes();
};

// Quantités lisibles
const WORDS = { clove: 'gousse', cloves: 'gousses', slice: 'tranche', slices: 'tranches', can: 'boîte', cans: 'boîtes', tin: 'boîte', tins: 'boîtes',
  large: 'gros', medium: 'moyen', small: 'petit', handful: 'poignée', bunch: 'botte', sprig: 'brin', sprigs: 'brins', stick: 'bâton', sticks: 'bâtons',
  leaves: 'feuilles', leaf: 'feuille', fillet: 'filet', fillets: 'filets', breast: 'blanc', breasts: 'blancs', whole: 'entier', piece: 'morceau', pieces: 'morceaux' };
const FREE = [[/to taste|to season|season/, 'selon le goût'], [/to serve|for serving/, 'pour servir'], [/garnish/, 'pour décorer'],
  [/pinch/, '1 pincée'], [/dash|splash|drizzle/, 'un filet'], [/handful/, '1 poignée']];
function niceNum(x) {
  if (x >= 10) return String(Math.round(x));
  const r = Math.round(x * 4) / 4, i = Math.floor(r), f = r - i;
  const fr = { 0: '', .25: '¼', .5: '½', .75: '¾' }[f];
  return i ? `${i}${fr ? ' ' + fr : ''}` : (fr || '¼');
}
function showMeasure(ing, factor) {
  const m = (ing.measure || '').toLowerCase();
  if (ing.qty == null) { for (const [re, t] of FREE) if (re.test(m)) return t; return ing.measure; }
  if (/pinch/.test(m)) return '1 pincée';
  const q = ing.qty * factor;
  if (/tbsp|tbs|tablespoon|tblsp|tbls/.test(m)) return `${niceNum(q / 15)} c. à soupe`;
  if (/tsp|teaspoon/.test(m)) return `${niceNum(q / 5)} c. à café`;
  if (/cup/.test(m)) return `${niceNum(q / 240)} tasse${q > 240 ? 's' : ''} (${fmtQty(q, 'ml')})`;
  if (ing.unit === 'g' || ing.unit === 'ml') return fmtQty(q, ing.unit);
  const w = (m.match(/[a-z]+/) || [''])[0];
  return `${niceNum(q)}${w && WORDS[w] ? ' ' + WORDS[w] : ''}`;
}

let currentRecipe = null;
async function showRecipe(rec, keepScroll) {
  currentRecipe = rec;
  const scroll = $('#sheet').scrollTop;
  const match = matchRecipe(rec, state.stock, state.staples, state.persons);
  const info = analyze(rec);
  const owned = ownedUtensils(state.utensils);
  const en = state.showEnglish;
  const icon = { have: '✅', low: '⚠️', staple: '🧂', missing: '🛒' };
  const ingName = i => en ? i.name : (enToFr(i.name) || i.name);

  const body = openSheet(`
    <img class="recipe-hero" src="${esc(rec.img)}" alt="">
    <button class="btn small toggle-lang" id="rc-lang">${en ? '🇫🇷 Français' : '🇬🇧 Original'}</button>
    <h2 class="recipe-title" id="rc-title">${esc(en ? rec.title : (cachedTr(rec.title) || rec.title))}</h2>
    <div class="meta" style="margin-bottom:10px">
      <span>⏱ ${info.timeEstimated ? '≈ ' : ''}${fmtTime(info.time)}${info.timeEstimated ? ' (estimé)' : ''}</span>
      <span>${dots(info.difficulty)} ${DIFF[info.difficulty]}</span>
      <span>👥 ${state.persons} pers.${rec.servingsEstimated ? ' (recette de base ≈ 4)' : ` (recette de base : ${rec.servings})`}</span>
    </div>
    <div class="persons" style="background:var(--accent);display:inline-flex;margin-bottom:12px">
      <button data-p="-1">−</button><span style="color:#fff">${state.persons} pers.</span><button data-p="1">+</button></div>
    ${info.utensils.length ? `<div class="chips">${info.utensils.map(u => `<span class="chip ${owned.has(u) ? '' : 'bad'}">${owned.has(u) ? '🍴' : '❌'} ${esc(utLabel(u))}</span>`).join('')}</div>` : ''}
    <h3>Ingrédients</h3>
    <ul class="ing-list">${match.items.map(i => `<li class="${i.status === 'staple' ? 'staple' : ''}">
      <span class="ic">${icon[i.status]}</span><span>${esc(ingName(i))}${i.stock ? `<br><small class="src">stock : ${esc(i.stock.name)} (${fmtStock(i.stock)})</small>` : ''}</span>
      <span class="amt">${esc(showMeasure(i, match.factor))}</span></li>`).join('')}</ul>
    <p class="hint small">✅ tu l'as · ⚠️ pas assez · 🧂 produit de base · 🛒 à acheter. Quantités converties : à vérifier.</p>
    <h3>Préparation</h3>
    <div id="rc-trmsg"></div>
    <ol class="steps" id="rc-steps">${rec.steps.map(s => `<li>${esc(en ? s : (cachedTr(s) || s))}</li>`).join('')}</ol>
    ${rec.video ? `<p><a href="${esc(rec.video)}" target="_blank" rel="noopener">▶️ Voir la vidéo</a></p>` : ''}
    ${rec.url ? `<p><a href="${esc(rec.url)}" target="_blank" rel="noopener">🔗 Recette d'origine</a></p>` : ''}
    <div class="sticky-actions"><button class="btn primary" id="rc-cook">👨‍🍳 J'ai cuisiné ça</button></div>`,
    () => { currentRecipe = null; });
  currentRecipe = rec;
  if (keepScroll) $('#sheet').scrollTop = scroll;

  body.querySelectorAll('[data-p]').forEach(b => b.onclick = () => {
    state.persons = Math.min(20, Math.max(1, state.persons + +b.dataset.p)); save(); renderPersons(); showRecipe(rec, true); renderRecipes();
  });
  body.querySelector('#rc-lang').onclick = () => { state.showEnglish = !state.showEnglish; save(); showRecipe(rec, true); renderRecipes(); };
  body.querySelector('#rc-cook').onclick = () => cookRecipe(rec, match);

  // Traduction (si pas déjà en cache)
  if (!en && (!cachedTr(rec.title) || rec.steps.some(s => !cachedTr(s)))) {
    const msg = body.querySelector('#rc-trmsg');
    msg.innerHTML = '<p class="hint"><span class="spinner"></span> Traduction en cours…</p>';
    try {
      const [title, ...steps] = await translateAll([rec.title, ...rec.steps]);
      if (currentRecipe !== rec || state.showEnglish) return;
      body.querySelector('#rc-title').textContent = title;
      body.querySelector('#rc-steps').innerHTML = steps.map(s => `<li>${esc(s)}</li>`).join('');
      msg.innerHTML = '';
      renderRecipes();
    } catch (e) {
      msg.innerHTML = `<div class="notice">⚠️ Traduction impossible pour le moment (${esc(e.message)}). Texte affiché en anglais.</div>`;
    }
  }
}

/** Retire du stock ce qui a été utilisé */
function cookRecipe(rec, match) {
  const used = match.items.filter(i => i.stock);
  if (!used.length) return toast('Aucun produit de ton stock dans cette recette');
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
    <p class="hint">Je retire ces quantités de ton stock (pour ${state.persons} pers.). Ajuste si besoin.</p>
    <ul class="list">${rows}</ul>
    <div class="actions" style="margin-top:14px"><button class="btn" id="ck-cancel">Annuler</button><button class="btn primary" id="ck-ok">Mettre à jour le stock</button></div>`);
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
    save(); renderStock(); renderRecipes(); closeSheet();
    toast(`Stock mis à jour${removed ? ` · ${removed} produit(s) épuisé(s)` : ''}`);
  };
}

// ---------- RÉGLAGES ----------
function renderSettings() {
  const box = $('#staples'); box.innerHTML = '';
  for (const k of state.staples) {
    const c = h(`<span class="chip">${esc(ingLabel(k))}<button aria-label="Retirer">✕</button></span>`);
    c.querySelector('button').onclick = () => { state.staples = state.staples.filter(x => x !== k); save(); renderSettings(); };
    box.append(c);
  }
  $('#set-english').checked = state.showEnglish;
  $('#spoon-key').value = state.spoonKey;
  $('#db-info').textContent = db ? `${db.recipes.length} recettes TheMealDB, mises à jour le ${new Date(db.date).toLocaleDateString('fr-FR')}.` : 'Pas encore téléchargée.';
}
autocomplete($('#staple-add'), $('#staple-sugg'), e => {
  if (!e) return;
  if (!state.staples.includes(e.en)) state.staples.push(e.en);
  $('#staple-add').value = ''; save(); renderSettings();
}, { allowFree: false });
$('#set-english').onchange = e => { state.showEnglish = e.target.checked; save(); };
$('#spoon-key').onchange = e => { state.spoonKey = e.target.value.trim(); save(); toast(state.spoonKey ? 'Clé enregistrée' : 'Clé retirée'); };
$('#btn-refresh-db').onclick = async () => {
  $('#btn-refresh-db').disabled = true; $('#btn-refresh-db').innerHTML = '<span class="spinner"></span> Téléchargement…';
  try { db = await downloadMealDB(); toast(`${db.recipes.length} recettes à jour`); } catch (e) { toast(e.message); }
  $('#btn-refresh-db').disabled = false; $('#btn-refresh-db').textContent = '🔄 Mettre à jour les recettes';
  renderSettings();
};
$('#btn-export').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([exportData()], { type: 'application/json' }));
  a.download = `frigo-chef-${new Date().toISOString().slice(0, 10)}.json`; a.click();
};
$('#import-file').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try { importData(await f.text()); setCustomUtensils(state.customUtensils); init(); toast('Données importées'); }
  catch { toast('Fichier invalide'); }
};

// ---------- Démarrage ----------
function init() { renderPersons(); renderStock(); renderUtensils(); renderSettings(); }
setCustomUtensils(state.customUtensils);
init();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
