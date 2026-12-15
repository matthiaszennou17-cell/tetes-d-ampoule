// Clé d'un service lue sous plusieurs noms possibles de variable d'environnement Netlify
// (ex. DEEPGRAM_API_KEY ou DEEPGRAM_KEY), pour ne pas dépendre du nom exact choisi à la saisie.
import { getEnv } from './env.js';
// La valeur est nettoyée des erreurs de copier-coller courantes : espaces ou retour à la ligne autour, guillemets,
// préfixe « Bearer ». nettoyee indique qu'il a fallu corriger quelque chose (sans jamais révéler la clé).
export function findKey(...names) {
  for (const n of names) {
    const v = getEnv(n);
    if (!v) continue;
    const key = String(v).trim().replace(/^["'`]+|["'`]+$/g, '').replace(/^bearer\s+/i, '').trim();
    return { key, name: n, nettoyee: key !== v };
  }
  return { key: '', name: null, nettoyee: false };
}
