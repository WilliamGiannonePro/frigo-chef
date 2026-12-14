// Petits outils d'interface partagés
import { suggest, norm } from './ingredients.js';

export const $ = s => document.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const h = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
export const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;

let toastT;
/** Message bref, avec un bouton d'action optionnel (ex : Annuler) */
export function toast(msg, ms = 2600, action) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>`;
  if (action) {
    const b = h(`<button>${esc(action.label)}</button>`);
    b.onclick = () => { t.hidden = true; action.fn(); };
    t.append(b);
  }
  t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, action ? Math.max(ms, 5000) : ms);
}

// Feuille modale (une seule à la fois ; le bouton retour Android la ferme)
let onSheetClose = null;
export function openSheet(html, onClose) {
  const wasOpen = !$('#sheet-bg').hidden;
  if (wasOpen) { const cb = onSheetClose; onSheetClose = null; cb?.(); }
  $('#sheet-body').innerHTML = '';
  if (typeof html === 'string') $('#sheet-body').innerHTML = html; else $('#sheet-body').append(html);
  $('#sheet-bg').hidden = false; $('#sheet').scrollTop = 0;
  onSheetClose = onClose || null;
  if (!wasOpen) history.pushState({ sheet: true }, '');
  return $('#sheet-body');
}
export function closeSheet(fromHistory) {
  if ($('#sheet-bg').hidden) return;
  $('#sheet-bg').hidden = true;
  const cb = onSheetClose; onSheetClose = null; cb?.();
  if (!fromHistory && history.state?.sheet) history.back();
}
export const sheetOpen = () => !$('#sheet-bg').hidden;
// bouton retour Android : ferme la feuille (sauf si on revient juste du mode cuisine vers la feuille)
addEventListener('popstate', e => { if (!e.state?.sheet) closeSheet(true); });
$('#sheet-close').onclick = () => closeSheet();
$('#sheet-bg').onclick = e => { if (e.target.id === 'sheet-bg') closeSheet(); };

/** Auto-complétion sur le dictionnaire d'ingrédients */
export function autocomplete(input, list, onPick, { allowFree = true } = {}) {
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

/** Glisser vers la gauche pour supprimer un élément de liste */
export function swipeToDelete(li, onDelete) {
  let x0 = null, y0 = 0, dx = 0, locked = null;
  li.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; locked = null; }, { passive: true });
  li.addEventListener('touchmove', e => {
    if (x0 == null) return;
    const mx = e.touches[0].clientX - x0, my = e.touches[0].clientY - y0;
    if (locked == null && (Math.abs(mx) > 8 || Math.abs(my) > 8)) locked = Math.abs(mx) > Math.abs(my) ? 'x' : 'y';
    if (locked !== 'x') return;
    dx = Math.min(0, mx);
    li.classList.add('swiping');
    li.style.transform = `translateX(${dx}px)`;
    li.style.opacity = String(1 + dx / 400);
  }, { passive: true });
  li.addEventListener('touchend', () => {
    li.classList.remove('swiping');
    if (dx < -110) { li.style.transform = 'translateX(-100%)'; setTimeout(onDelete, 150); }
    else { li.style.transform = ''; li.style.opacity = ''; }
    x0 = null;
  });
}

/** Bip sonore (fin de minuteur) */
let actx;
export function beep(times = 3) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    for (let i = 0; i < times; i++) {
      const o = actx.createOscillator(), g = actx.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(actx.destination);
      const t = actx.currentTime + i * 0.45;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.4, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      o.start(t); o.stop(t + 0.4);
    }
  } catch { }
}
