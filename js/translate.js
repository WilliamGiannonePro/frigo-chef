// Traduction anglais -> français, gratuite, avec cache local.
// 1) Traducteur intégré à Chrome (sur l'appareil) s'il est disponible
// 2) sinon le service gratuit MyMemory (quota quotidien limité)
import { cache } from './store.js';

const tr = cache.get('tr', {});
let saveT;
const persist = () => { clearTimeout(saveT); saveT = setTimeout(() => cache.set('tr', tr), 300); };

let chromeTr = null;
const timeout = (p, ms) => Promise.race([p, new Promise((_, ko) => setTimeout(() => ko(new Error('délai dépassé')), ms))]);
async function getChromeTranslator() {
  if (chromeTr !== null) return chromeTr;
  chromeTr = false;
  try {
    if ('Translator' in self) {
      // le modèle peut être en cours de téléchargement : on n'attend pas plus de 5 s
      const av = await timeout(Translator.availability({ sourceLanguage: 'en', targetLanguage: 'fr' }), 3000);
      if (av !== 'unavailable') chromeTr = await timeout(Translator.create({ sourceLanguage: 'en', targetLanguage: 'fr' }), 5000);
    }
  } catch { chromeTr = false; }
  return chromeTr;
}

async function myMemory(text) {
  // MyMemory accepte ~500 caractères par requête
  const chunks = [];
  let cur = '';
  for (const s of text.match(/[^.!?]+[.!?]*\s*/g) || [text]) {
    if ((cur + s).length > 450 && cur) { chunks.push(cur); cur = ''; }
    cur += s;
  }
  if (cur) chunks.push(cur);
  const out = [];
  for (const c of chunks) {
    const r = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(c.trim())}&langpair=en|fr`);
    const j = await r.json();
    if (j.responseStatus !== 200 && j.responseStatus !== '200') throw new Error(j.responseDetails || 'Quota de traduction atteint');
    out.push(j.responseData.translatedText);
  }
  return out.join(' ');
}

export const cachedTr = text => tr[text];

/** Traduit une liste de textes. Les textes déjà traduits viennent du cache. */
export async function translateAll(texts) {
  const res = [];
  let t = await getChromeTranslator();
  for (const text of texts) {
    if (!text) { res.push(text); continue; }
    if (tr[text]) { res.push(tr[text]); continue; }
    let fr = null;
    if (t && chromeTr) { try { fr = await timeout(t.translate(text), 8000); } catch { chromeTr = false; } }
    if (!fr) fr = await myMemory(text);
    tr[text] = decode(fr); persist();
    res.push(tr[text]);
  }
  return res;
}

function decode(s) { const d = document.createElement('textarea'); d.innerHTML = s; return d.value; }
