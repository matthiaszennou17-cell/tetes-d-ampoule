// Clé d'un service lue sous plusieurs noms possibles de variable d'environnement Netlify
// (ex. DEEPGRAM_API_KEY ou DEEPGRAM_KEY), pour ne pas dépendre du nom exact choisi à la saisie.
import { getEnv } from './env.js';
export function findKey(...names) {
  for (const n of names) { const v = getEnv(n); if (v) return { key: v, name: n }; }
  return { key: '', name: null };
}
