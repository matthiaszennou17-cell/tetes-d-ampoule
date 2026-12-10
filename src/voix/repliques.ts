// Petites phrases de Jean-Pierre, tirées au hasard sans répéter la précédente. Règle de ton (j, 2026-12-10) : varier,
// rester léger. La plupart des annonces sont sobres ; une sur trois environ a une touche d'humeur (tag v3).
// Les tags [ ] ne servent qu'à ElevenLabs v3 et ne sont jamais affichés.

const PTS = (v: number) => (v === 1 ? 'un point' : v === 2 ? 'deux points' : 'trois points');

const ANNONCES_SOBRES: ((v: number, t: string) => string)[] = [
  (v, t) => `Pour ${PTS(v)}. ${t}.`,
  (v, t) => `${t}, pour ${PTS(v)}.`,
  (v, t) => `Question à ${PTS(v)}. ${t}.`,
  (v, t) => `${t}. Pour ${PTS(v)}.`,
  (v, t) => `On reste sur ${PTS(v)}. ${t}.`,
];
const ANNONCES_HUMEUR: ((v: number, t: string) => string)[] = [
  (v, t) => `[happily] Pour ${PTS(v)}… ${t} !`,
  (v, t) => `[cheeky] Allez, ${PTS(v)}. ${t}.`,
  (v, t) => `[excited] ${t}, et c'est pour ${PTS(v)} !`,
  (v, t) => `[chuckles] ${t}, pour ${PTS(v)}.`,
];
const ANNONCES_TROIS: ((t: string) => string)[] = [
  (t) => `Attention, question à trois points. ${t}.`,
  (t) => `[cautiously] Trois points… et elle est coriace. ${t}.`,
  (t) => `Trois points, plus difficile. ${t}.`,
];

const FAUX = [
  'Non.',
  'Réponse fausse.',
  '[sighs] Ah non… réponse fausse.',
  'Eh non !',
  'Non, ce n’est pas ça.',
  '[chuckles] Raté !',
  'Pas du tout.',
  '[sighs] Non…',
  'Hé non, désolé.',
];

const derniers = new Map<string, string>();
function tirer<T>(cle: string, liste: T[], rendu: (x: T) => string, alea = Math.random): string {
  let s = '';
  for (let essai = 0; essai < 5; essai++) {
    s = rendu(liste[Math.floor(alea() * liste.length)]);
    if (s !== derniers.get(cle) || liste.length < 2) break;
  }
  derniers.set(cle, s);
  return s;
}

export function annonce(valeur: number, theme: string, difficile = false, alea = Math.random): string {
  if (difficile && valeur === 3) return tirer('annonce', ANNONCES_TROIS, (f) => f(theme), alea);
  const liste = alea() < 0.35 ? ANNONCES_HUMEUR : ANNONCES_SOBRES;
  return tirer('annonce', liste, (f) => f(valeur, theme), alea);
}

export const reponseFausse = (alea = Math.random) => tirer('faux', FAUX, (x) => x, alea);

// Version affichable (sans tags)
export const sansTags = (s: string) => s.replace(/\[[^\]]+\]\s*/g, '').trim();
