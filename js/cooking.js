// Mode cuisine (une étape à la fois, écran allumé) et minuteurs
import { $, esc, h, toast, beep } from './ui.js';

// ---------- Minuteurs ----------
const timers = []; // {id, label, end, ringing}
let tick = null;

export function addTimer(minutes, label) {
  timers.push({ id: Math.random().toString(36).slice(2), label, end: Date.now() + minutes * 60e3, ringing: false });
  toast(`⏱ Minuteur ${fmt(minutes * 60)} lancé`);
  if (window.Notification?.permission === 'default') Notification.requestPermission().catch(() => { });
  renderTimers();
  if (!tick) tick = setInterval(renderTimers, 1000);
}
const fmt = s => { s = Math.max(0, Math.round(s)); const m = Math.floor(s / 60); return m >= 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}` : `${m}:${String(s % 60).padStart(2, '0')}`; };

function renderTimers() {
  const box = $('#timers'); box.innerHTML = '';
  for (const t of timers) {
    const left = (t.end - Date.now()) / 1000;
    if (left <= 0 && !t.ringing) {
      t.ringing = true; beep(4); navigator.vibrate?.([400, 200, 400, 200, 400]);
      try { if (window.Notification?.permission === 'granted') new Notification('⏰ Frigo Chef', { body: `${t.label} : c'est prêt !`, icon: 'icons/icon-192.png' }); } catch { }
    }
    if (t.ringing && Math.round(-left) % 5 === 0) beep(1); // rappel toutes les 5 s
    const el = h(`<div class="timer ${t.ringing ? 'ring' : ''}">${t.ringing ? '⏰' : '⏱'} ${esc(t.label)} · ${t.ringing ? 'Prêt !' : fmt(left)}<button aria-label="Arrêter">✕</button></div>`);
    el.querySelector('button').onclick = () => { timers.splice(timers.indexOf(t), 1); renderTimers(); };
    box.append(el);
  }
  if (!timers.length) { clearInterval(tick); tick = null; }
}

/** Repère les durées dans une étape : "10 minutes", "1 h 30", "2 hours"... -> minutes */
export function durationsIn(text) {
  const out = [];
  const re = /(\d+(?:[.,]\d+)?)(?:\s*(?:-|–|à|to)\s*(\d+(?:[.,]\d+)?))?\s*(heures?|hours?|hrs?|h\b|minutes?|mins?|min\b|mn)(?:\s*(\d+))?/gi;
  let m;
  while ((m = re.exec(text))) {
    const a = parseFloat(m[1].replace(',', '.')), b = m[2] ? parseFloat(m[2].replace(',', '.')) : null;
    let v = b ?? a; // on prend la borne haute ("10 à 15 min" -> 15)
    if (/^h/i.test(m[3])) v = v * 60 + (m[4] ? +m[4] : 0);
    if (v > 0 && v <= 24 * 60 && !out.includes(v)) out.push(v);
  }
  return out;
}

// ---------- Mode cuisine ----------
let wakeLock = null;
async function keepAwake() {
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && $('.cook')) keepAwake(); });

/** steps : textes affichés ; ingredients : [{label, amount}] ; title */
export function startCooking({ title, steps, ingredients }) {
  let i = -1; // -1 = écran ingrédients
  keepAwake();
  const root = h(`<div class="cook" role="dialog" aria-modal="true">
    <header><h2>👨‍🍳 ${esc(title)}</h2><button class="btn small" id="ck-exit">Quitter</button></header>
    <div class="progress"><div></div></div>
    <div class="step" id="ck-step"></div>
    <div class="tbtns" id="ck-timers"></div>
    <nav><button class="btn" id="ck-prev">◀ Précédent</button><button class="btn primary" id="ck-next">Suivant ▶</button></nav>
  </div>`);
  document.body.append(root);
  history.pushState({ cook: true }, '');
  const exit = fromHistory => {
    root.remove(); wakeLock?.release?.().catch(() => { }); wakeLock = null;
    removeEventListener('popstate', onPop);
    if (!fromHistory && history.state?.cook) history.back();
  };
  const onPop = () => exit(true);
  addEventListener('popstate', onPop);

  const render = () => {
    root.querySelector('.progress div').style.width = `${((i + 1) / (steps.length + 1)) * 100}%`;
    const box = root.querySelector('#ck-step'), tb = root.querySelector('#ck-timers');
    tb.innerHTML = '';
    if (i < 0) {
      box.innerHTML = `<span class="num">Avant de commencer : sors tout</span><ul class="ing-list ings">${ingredients.map(x =>
        `<li><span>${esc(x.label)}</span><span class="amt">${esc(x.amount)}</span></li>`).join('')}</ul>`;
    } else {
      box.innerHTML = `<span class="num">Étape ${i + 1} / ${steps.length}</span>${esc(steps[i])}`;
      for (const d of durationsIn(steps[i])) {
        const b = h(`<button class="btn small">⏱ Lancer ${d >= 60 ? `${Math.floor(d / 60)} h${d % 60 ? String(d % 60).padStart(2, '0') : ''}` : d + ' min'}</button>`);
        b.onclick = () => addTimer(d, `Étape ${i + 1}`);
        tb.append(b);
      }
      const custom = h(`<button class="btn small">⏱ Autre…</button>`);
      custom.onclick = () => { const v = parseFloat(prompt('Minuteur : combien de minutes ?', '10')); if (v > 0) addTimer(v, `Étape ${i + 1}`); };
      tb.append(custom);
    }
    root.querySelector('#ck-prev').disabled = i < 0;
    root.querySelector('#ck-next').textContent = i >= steps.length - 1 ? '✅ Terminé' : i < 0 ? "C'est parti ▶" : 'Suivant ▶';
    box.scrollTop = 0;
  };
  root.querySelector('#ck-prev').onclick = () => { if (i >= 0) { i--; render(); } };
  root.querySelector('#ck-next').onclick = () => { if (i >= steps.length - 1) { exit(); toast('Bon appétit ! Pense à « J\'ai cuisiné ça » pour mettre à jour le stock.', 4000); } else { i++; render(); } };
  root.querySelector('#ck-exit').onclick = () => exit();
  render();
}
