// Petites phrases de Jean-Pierre, tirées au hasard sans répéter la précédente. Règle de ton (j, 2026-12-10) : varier,
// rester léger, varier aussi le TON des annonces de thème : une formule parmi 9 × un ton v3 (neutre une fois sur deux).
// Les tags [ ] ne servent qu'à ElevenLabs v3 et ne sont jamais affichés.

const PTS = (v: number) => (v === 1 ? 'un point' : v === 2 ? 'deux points' : 'trois points');

// Formules d'annonce (sans ton) : on les combine avec un ton tiré au hasard, pour que deux annonces ne sonnent
// jamais pareil, même avec la même formule.
const FORMULES: ((v: number, t: string) => string)[] = [
  (v, t) => `Pour ${PTS(v)}. ${t}.`,
  (v, t) => `${t}, pour ${PTS(v)}.`,
  (v, t) => `Question à ${PTS(v)}. ${t}.`,
  (v, t) => `${t}. Pour ${PTS(v)}.`,
  (v, t) => `On passe à ${t}, pour ${PTS(v)}.`,
  (v, t) => `Allez, ${PTS(v)}. ${t}.`,
  (v, t) => `${t} ! ${PTS(v)[0].toUpperCase() + PTS(v).slice(1)}.`,
  (v, t) => `Pour ${PTS(v)}… ${t}.`,
  (v, t) => `Et maintenant, ${t}. Pour ${PTS(v)}.`,
];
// Tons v3 : la moitié du temps aucun (ton neutre de présentateur), sinon une couleur parmi celles-ci.
const TONS = ['', '', '', '', '[happily]', '[excited]', '[cheeky]', '[softly]', '[curious]', '[playfully]', '[confidently]', '[warmly]'];
const ANNONCES_TROIS: ((t: string) => string)[] = [
  (t) => `Attention, question à trois points. ${t}.`,
  (t) => `[cautiously] Trois points… et elle est coriace. ${t}.`,
  (t) => `Trois points, plus difficile. ${t}.`,
  (t) => `[softly] Trois points, alors on se concentre. ${t}.`,
  (t) => `[cheeky] Trois points, je vous préviens, ça pique. ${t}.`,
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
  const ton = TONS[Math.floor(alea() * TONS.length)];
  return tirer('annonce', FORMULES, (f) => `${ton} ${f(valeur, theme)}`.trim(), alea);
}

export const reponseFausse = (alea = Math.random) => tirer('faux', FAUX, (x) => x, alea);

// Version affichable (sans tags)
export const sansTags = (s: string) => s.replace(/\[[^\]]+\]\s*/g, '').trim();
