// Correction d'une réponse dite à voix haute.
// 1. On retire les hésitations (« euh », « attends », « je crois que c'est »…).
// 2. Seule la première vraie proposition compte, comme à la télé : « euh… Napoléon… non, Louis XIV » → « Napoléon ».
// 3. On la compare aux réponses acceptées : à l'identique, à quelques fautes près, puis à l'oreille (clé phonétique).
import { norm, lev, tolerance, phon } from '../shared/texte';

// Hésitations et formules d'amorce, écrites normalisées (sans accents ni apostrophes)
const FILLERS = [
  'euh', 'heu', 'euhm', 'hum', 'hmm', 'mmh', 'mh', 'bah', 'ben', 'beh', 'eh', 'ah', 'oh', 'hein', 'bon', 'alors', 'donc', 'voila',
  'attends', 'attendez', 'attend', 'genre', 'quoi', 'oui', 'ouais',
  'je crois que c est', 'je crois que', 'je crois', 'je pense que c est', 'je pense que', 'je pense', 'je dirais', 'je dis',
  'c est', 'ce serait', 'ca serait', 'ca doit etre', 'il s agit de', 'il s agit d', 'la reponse est', 'reponse', 'peut etre',
  'j hesite', 'je sais pas', 'je ne sais pas', 'aucune idee',
];
// Mots qui annoncent une seconde proposition : ce qui suit ne compte pas
const CORRECTIONS = ['non', 'pardon', 'enfin', 'plutot', 'ou bien', 'ou alors', 'ou', 'sinon'];
const ARTICLES = /^(le|la|les|l|un|une|des|du|de|d|au|aux) /;

const phraseRe = (list: string[]) => new RegExp(`(?:^| )(?:${[...list].sort((a, b) => b.length - a.length).join('|')})(?= |$)`, 'g');
const FILLER_RE = phraseRe(FILLERS);
const CORRECTION_RE = phraseRe(CORRECTIONS);

// Texte sans hésitations (normalisé)
export function sansHesitations(text: string): string {
  let n = ' ' + norm(text) + ' ';
  let prev = '';
  while (prev !== n) { prev = n; n = n.replace(FILLER_RE, ' '); }
  return n.replace(/\s+/g, ' ').trim();
}

// Le joueur a-t-il déjà dit autre chose qu'une hésitation ?
export const aPropose = (text: string) => sansHesitations(text).length > 0;

// Première vraie proposition (normalisée, sans article de tête)
export function premiereProposition(text: string): string {
  const clean = ' ' + sansHesitations(text) + ' ';
  const parts = clean.split(CORRECTION_RE).map((p) => p.trim()).filter(Boolean);
  return (parts[0] || '').replace(ARTICLES, '').trim();
}

const formes = (s: string) => {
  const n = norm(s);
  const sansArt = n.replace(ARTICLES, '');
  return [...new Set([n, sansArt].map((x) => x.replace(/ /g, '')).filter(Boolean))];
};

export type Verdict = { ok: boolean; proposition: string; reponse?: string; comment?: 'exact' | 'fautes' | 'oreille' };

export function juger(text: string, acceptees: string[]): Verdict {
  const proposition = premiereProposition(text);
  const p = proposition.replace(/ /g, '');
  if (!p) return { ok: false, proposition };
  const pp = phon(proposition);
  for (const r of acceptees) {
    for (const f of formes(r)) {
      if (p === f) return { ok: true, proposition, reponse: r, comment: 'exact' };
      // Réponse dite au milieu d'une courte phrase (« le cordon ombilical bien sûr »)
      if (f.length >= 5 && p.includes(f) && p.length <= f.length + 12) return { ok: true, proposition, reponse: r, comment: 'exact' };
    }
  }
  for (const r of acceptees) {
    for (const f of formes(r)) {
      // Pas de tolérance pour les réponses très courtes ou les nombres : « 4 » n'est pas « 5 »
      if (/^\d+$/.test(f) || f.length <= 4) continue;
      const tol = tolerance(f.length);
      if (lev(p, f, tol) <= tol) return { ok: true, proposition, reponse: r, comment: 'fautes' };
    }
  }
  if (pp.length >= 4) {
    for (const r of acceptees) {
      const rp = phon(norm(r).replace(ARTICLES, ''));
      if (rp.length < 4) continue;
      const tol = rp.length <= 6 ? 0 : rp.length <= 10 ? 1 : 2;
      if (lev(pp, rp, tol) <= tol) return { ok: true, proposition, reponse: r, comment: 'oreille' };
    }
  }
  return { ok: false, proposition };
}
