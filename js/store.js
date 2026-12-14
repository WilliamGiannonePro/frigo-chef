// Sauvegarde locale (sur le téléphone uniquement)
import { DEFAULT_STAPLES } from './data.js';

const KEY = 'frigo-chef-v1';
const defaults = () => ({
  stock: [],            // {id, name, key, qty, unit, barcode?, img?}
  utensils: ['plaques', 'poele', 'casserole', 'four', 'fouet', 'rape'],
  customUtensils: [],   // {id, fr, kw:[...]}
  staples: [...DEFAULT_STAPLES],
  persons: 2,
  spoonKey: '',
  showEnglish: false,
  hideImpossible: true,
  barcodes: {},         // cache code-barres -> produit
  shopping: [],         // {id, name, key, qty, unit, done}
  favorites: [],        // ids de recettes
  saved: {},            // recettes Spoonacular gardées (favoris / historique) : id -> recette
  history: [],          // {id, title, date}
  myRecipes: [],        // recettes perso
  theme: 'auto',
  burst: false,         // scan en rafale
  lastBackup: 0,
});

export const state = Object.assign(defaults(), JSON.parse(localStorage.getItem(KEY) || '{}'));
export function save() { localStorage.setItem(KEY, JSON.stringify(state)); }

// Caches volumineux séparés
export const cache = {
  get(name, def) { try { return JSON.parse(localStorage.getItem('fc-' + name)) ?? def; } catch { return def; } },
  set(name, v) {
    try { localStorage.setItem('fc-' + name, JSON.stringify(v)); }
    catch { // stockage plein : on vide les traductions et on réessaie
      localStorage.removeItem('fc-tr'); try { localStorage.setItem('fc-' + name, JSON.stringify(v)); } catch { /* tant pis */ }
    }
  },
};

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export function exportData() { return JSON.stringify(state, null, 1); }
export function importData(txt) { const d = JSON.parse(txt); Object.assign(state, defaults(), d); save(); }
