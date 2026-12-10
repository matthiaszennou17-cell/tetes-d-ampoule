// Minutage mot à mot à partir de l'alignement caractère par caractère renvoyé par ElevenLabs (with-timestamps).
// Un mot = un élément de texte.split(/\s+/) : le même découpage que l'affichage de la console.
export function motsDepuisAlignement(texte, al) {
  const mots = texte.split(/\s+/).filter(Boolean);
  const chars = al?.characters || [];
  const debuts = al?.character_start_times_seconds || [];
  const fins = al?.character_end_times_seconds || [];
  const out = [];
  let c = 0;
  for (const mot of mots) {
    while (c < chars.length && /\s/.test(chars[c])) c++;      // espaces entre les mots
    const premier = c;
    let n = 0;
    while (c < chars.length && n < mot.length && !/\s/.test(chars[c])) { c++; n++; }
    // Si l'alignement diffère du texte (normalisation), on avance jusqu'au prochain espace
    while (c < chars.length && !/\s/.test(chars[c])) c++;
    // Fin du mot = fin de sa dernière lettre : la ponctuation qui suit (virgule, point) porte souvent le silence
    let dernier = Math.max(premier, c - 1);
    while (dernier > premier && !/[\p{L}\p{N}]/u.test(chars[dernier])) dernier--;
    const debut = debuts[premier] ?? (out.length ? out[out.length - 1].fin_ms / 1000 : 0);
    const fin = fins[dernier] ?? debut;
    out.push({ debut_ms: Math.round(debut * 1000), fin_ms: Math.round(Math.max(fin, debut) * 1000) });
  }
  return out;
}
