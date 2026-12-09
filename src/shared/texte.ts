// Normalisation et tolérance aux fautes, reprises du blindtest « qui-chante » (shared.js) et adaptées au quiz :
// réponses de culture générale (noms communs, noms propres, nombres) au lieu de titres et d'artistes.

const SPOKEN: Record<string, string> = {
  docteur: 'dr', monsieur: 'mr', saint: 'st', sainte: 'ste',
  zero: '0', un: '1', une: '1', deux: '2', trois: '3', quatre: '4', cinq: '5', six: '6', sept: '7', huit: '8',
  neuf: '9', dix: '10', onze: '11', douze: '12', treize: '13', quatorze: '14', quinze: '15', seize: '16',
  vingt: '20', trente: '30', quarante: '40', cinquante: '50', soixante: '60', cent: '100', mille: '1000',
};
const SPOKEN_RE = new RegExp(`\\b(${Object.keys(SPOKEN).join('|')})\\b`, 'g');

export function norm(s: unknown): string {
  return String(s ?? '')
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/œ/g, 'oe').replace(/æ/g, 'ae')
    .replace(/&/g, ' et ')
    .replace(/['’`´-]/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(SPOKEN_RE, (w) => SPOKEN[w])
    .replace(/\s+/g, ' ')
    .trim();
}

export const compact = (s: unknown) => norm(s).replace(/ /g, '');

export function lev(a: string, b: string, max = 99): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      cur.push(v);
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

// Nombre de fautes tolérées selon la longueur du mot attendu (réglage du blindtest)
export function tolerance(len: number): number {
  if (len <= 4) return 0;
  if (len <= 7) return 1;
  if (len <= 10) return 2;
  if (len <= 14) return 3;
  return 4;
}

// Clé phonétique « à la française » : la dictée écrit ce qu'elle entend (« jéodézie », « kali »…)
const PHON: [RegExp, string][] = [
  [/ph/g, 'f'], [/th/g, 't'], [/sch/g, 'ch'], [/sh/g, 'ch'], [/ck/g, 'k'], [/qu/g, 'k'], [/q/g, 'k'],
  [/c(?=[eiy])/g, 's'], [/c/g, 'k'], [/dj/g, 'j'], [/g(?=[eiy])/g, 'j'], [/gn/g, 'ni'], [/gu(?=[eiy])/g, 'g'],
  [/w/g, 'v'], [/x/g, 'ks'], [/z/g, 's'], [/y/g, 'i'],
  [/eau|au/g, 'o'], [/oo|ou/g, 'u'], [/ee|ea|ie/g, 'i'], [/ai|ei|ay|ey/g, 'e'],
  [/(?:an|am|en|em)(?![aeiou])/g, 'A'], [/(?:on|om)(?![aeiou])/g, 'O'], [/(?:ain|ein|in|im|un|um)(?![aeiou])/g, 'I'],
  [/h/g, ''], [/([a-zAOI])\1+/g, '$1'], [/(?<=.)[estdxp]$/, ''],
];
const E_FINAL = /(?<=[a-zà-ÿ])(?:ées|ée|és|é|è|ê|ë|aye|aies|aie|aient|ais|ait|ai|ay|ey|ez|et)(?=[^a-zà-ÿ]|$)/g;
export function phon(s: unknown): string {
  let x = norm(String(s ?? '').toLowerCase().replace(E_FINAL, '3')).replace(/ /g, '');
  for (const [re, by] of PHON) x = x.replace(re, by);
  return x;
}

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
