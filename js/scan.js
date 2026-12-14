// Scan code-barres (caméra ou photo de la galerie), Open Food Facts, reconnaissance photo.
import { OFF_CATEGORIES, IMAGENET_FOOD } from './data.js';
import { guessFromText, entryForKey } from './ingredients.js';
import { state, save } from './store.js';

const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'];
let stream = null, stopLoop = null;

async function getDetector() {
  if ('BarcodeDetector' in window) {
    const supported = await BarcodeDetector.getSupportedFormats();
    return new BarcodeDetector({ formats: FORMATS.filter(f => supported.includes(f)) });
  }
  return null;
}

export async function listCameras() {
  const devs = await navigator.mediaDevices.enumerateDevices();
  return devs.filter(d => d.kind === 'videoinput');
}

/** Démarre la caméra et appelle onCode(code) au premier code-barres lu. */
export async function startScanner(video, onCode, { deviceId, facing = 'user' } = {}) {
  stopScanner();
  const constraints = { video: deviceId ? { deviceId: { exact: deviceId } } : { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false };
  stream = await navigator.mediaDevices.getUserMedia(constraints);
  video.srcObject = stream;
  await video.play();
  // essaie d'activer l'autofocus continu si possible
  try { await stream.getVideoTracks()[0].applyConstraints({ advanced: [{ focusMode: 'continuous' }] }); } catch { }

  const detector = await getDetector();
  let done = false;
  const finish = code => { if (done) return; done = true; navigator.vibrate?.(80); stopScanner(); onCode(code); };

  if (detector) {
    let t;
    const tick = async () => {
      if (done) return;
      try {
        const codes = await detector.detect(video);
        if (codes.length) return finish(codes[0].rawValue);
      } catch { }
      t = setTimeout(tick, 150);
    };
    tick();
    stopLoop = () => { done = true; clearTimeout(t); };
  } else {
    const { BrowserMultiFormatReader } = await import('https://cdn.jsdelivr.net/npm/@zxing/browser@0.1.5/+esm');
    const reader = new BrowserMultiFormatReader();
    const controls = await reader.decodeFromVideoElement(video, res => { if (res) finish(res.getText()); });
    stopLoop = () => { done = true; controls.stop(); };
  }
}

export function stopScanner() {
  stopLoop?.(); stopLoop = null;
  stream?.getTracks().forEach(t => t.stop()); stream = null;
}

/** Lit un code-barres sur une image (galerie ou photo) */
export async function scanImageFile(file) {
  const bmp = await createImageBitmap(file);
  const detector = await getDetector();
  if (detector) {
    const codes = await detector.detect(bmp);
    return codes[0]?.rawValue || null;
  }
  const { BrowserMultiFormatReader } = await import('https://cdn.jsdelivr.net/npm/@zxing/browser@0.1.5/+esm');
  const url = URL.createObjectURL(file);
  try { return (await new BrowserMultiFormatReader().decodeFromImageUrl(url)).getText(); }
  catch { return null; } finally { URL.revokeObjectURL(url); }
}

/** Interroge Open Food Facts (avec cache local) */
export async function lookupBarcode(code) {
  if (state.barcodes[code]) return { ...state.barcodes[code], fromCache: true };
  const fields = 'product_name_fr,product_name,generic_name_fr,brands,quantity,product_quantity,product_quantity_unit,categories_tags,image_small_url';
  const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=${fields}`);
  if (!r.ok && r.status !== 404) throw new Error('Open Food Facts injoignable');
  const j = await r.json();
  if (j.status !== 1 || !j.product) return null;
  const p = j.product;
  const name = p.product_name_fr || p.product_name || p.generic_name_fr || 'Produit inconnu';

  // Ingrédient correspondant
  let key = null;
  const cats = p.categories_tags || [];
  for (const [c, k] of OFF_CATEGORIES) if (cats.includes(c)) { key = k; break; }
  if (!key) key = guessFromText(name)?.en || null;

  // Quantité
  let qty = null, unit = entryForKey(key)?.unit || 'g';
  const qs = (p.quantity || '').toLowerCase();
  const pcs = qs.match(/(\d+)\s*(x\s*)?(oeufs?|œufs?|pi[eè]ces?|pcs|unit[eé]s?|tranches?|sachets?)/);
  const mult = qs.match(/(\d+)\s*x\s*(\d+(?:[.,]\d+)?)\s*(g|kg|ml|cl|l)\b/);
  if (pcs) { qty = +pcs[1]; unit = 'pcs'; }
  else if (mult) { qty = +mult[1] * conv(parseFloat(mult[2].replace(',', '.')), mult[3]).qty; unit = conv(1, mult[3]).unit; }
  else if (p.product_quantity && p.product_quantity_unit) {
    const c = conv(+p.product_quantity, p.product_quantity_unit.toLowerCase()); qty = c.qty; unit = c.unit;
  } else {
    const m = qs.match(/(\d+(?:[.,]\d+)?)\s*(g|kg|ml|cl|l)\b/);
    if (m) { const c = conv(parseFloat(m[1].replace(',', '.')), m[2]); qty = c.qty; unit = c.unit; }
  }
  const prod = { code, name: p.brands ? `${name} (${p.brands.split(',')[0]})` : name, key, qty, unit, img: p.image_small_url || null };
  state.barcodes[code] = prod; save();
  return prod;
}
function conv(q, u) {
  if (u === 'kg') return { qty: q * 1000, unit: 'g' };
  if (u === 'l') return { qty: q * 1000, unit: 'ml' };
  if (u === 'cl') return { qty: q * 10, unit: 'ml' };
  if (u === 'ml') return { qty: q, unit: 'ml' };
  return { qty: q, unit: 'g' };
}

// ---------- Reconnaissance photo (MobileNet, gratuit, sur le téléphone) ----------
let modelP = null;
const loadScript = src => new Promise((ok, ko) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = ko; document.head.append(s); });
async function loadModel() {
  if (!modelP) modelP = (async () => {
    await loadScript('https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js');
    await loadScript('https://cdn.jsdelivr.net/npm/@tensorflow-models/mobilenet@2.1.1/dist/mobilenet.min.js');
    return window.mobilenet.load({ version: 2, alpha: 1.0 });
  })().catch(e => { modelP = null; throw e; });
  return modelP;
}

/** Renvoie une liste de clés d'ingrédients probables pour une image */
export async function recognizePhoto(img) {
  const model = await loadModel();
  const preds = await model.classify(img, 10);
  const out = [];
  for (const p of preds) {
    for (const label of p.className.toLowerCase().split(',').map(s => s.trim())) {
      const k = IMAGENET_FOOD[label];
      if (k && !out.some(o => o.key === k)) out.push({ key: k, prob: p.probability });
    }
  }
  return out;
}
