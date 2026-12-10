// Diction de Jean-Pierre : rythme, respirations et suspense pendant la lecture des questions.
//
// Principe (après écoute de la v3 par j, 2026-12-10) : à l'intérieur d'une question, c'est la VOIX qui fait ses
// respirations et son suspense. Mettre l'audio en pause au milieu d'une phrase s'entendait comme une coupure, même
// sur une virgule. Le suspense passe donc par le texte envoyé à la voix (« … » à la place de la virgule, sans changer
// l'affichage). Le lecteur ne tient de vraies pauses qu'entre deux phrases (indices du face-à-face), là où la voix
// marque déjà un long blanc, et entre l'annonce et la question (clips séparés).
//
// Balisage dans le texte d'une question (banque) :
//   « , ; : »  respiration courte (automatique)
//   « | »      pause de suspense, placée juste avant l'information décisive (mot isolé entre deux espaces)
//   « . ? ! » en milieu de texte : fin d'indice (face-à-face, « Je suis… »), pause entre indices
// Sans « | », une pause de suspense est placée automatiquement à la dernière virgule (voir suspenseAuto).

export type Manche = 'neufPoints' | 'quatreALaSuite' | 'faceAFace';

export type Profil = {
  vitesse: number;            // vitesse de lecture de l'audio ElevenLabs (1 = tel que généré)
  pauseApresAnnonce: number;  // ms entre « Pour deux points. Cinéma. » (ou « Top ! ») et la question
  respiration: number;        // ms ajoutées après , ; :
  suspense: number;           // ms ajoutées au « | »
  entreIndices: number;       // ms ajoutées entre deux phrases d'une même question
  reprise: 'segment' | 'indice' | 'mot' | 'motAvant'; // où reprendre après une mauvaise réponse
  reculMax: number;           // nombre de mots qu'on accepte de relire au maximum
};

// Valeurs de départ, à régler à l'oreille. Ordre de grandeur : un présentateur lit environ 3 mots par seconde ; une
// pause de plus de ~0,8 s à l'intérieur d'une question s'entend comme un trou, pas comme du suspense.
export const PROFILS: Record<Manche, Profil> = {
  // Le suspense vient surtout de l'annonce (valeur + thème) et de la construction de la question.
  // Reprise un mot avant l'arrêt : le texte déjà dit reste affiché, inutile de relire toute la phrase (choix de j).
  neufPoints: { vitesse: 0.98, pauseApresAnnonce: 350, respiration: 0, suspense: 0, entreIndices: 0, reprise: 'motAvant', reculMax: 1 },
  // Enchaînement « Top ! » puis rafale : aucune pause dans les questions, débit un peu plus vif.
  // j (2026-12-10) : plus rapide, et pas de validation à voix haute : la bonne réponse s'affiche, Jean-Pierre
  // enchaîne directement sur la question suivante. Seule une mauvaise réponse est dite (et remet la série à 0).
  quatreALaSuite: { vitesse: 1.1, pauseApresAnnonce: 250, respiration: 0, suspense: 0, entreIndices: 0, reprise: 'mot', reculMax: 0 },
  // Indices « Je suis… » détachés les uns des autres ; après une erreur on repart au début de l'indice en cours.
  faceAFace: { vitesse: 0.96, pauseApresAnnonce: 350, respiration: 0, suspense: 0, entreIndices: 600, reprise: 'indice', reculMax: 14 },
};

export type Decoupage = {
  mots: string[];        // mots affichés et prononcés (sans balise)
  pauses: number[];      // pauses[i] = ms à tenir après le mot i (0 = enchaîner)
  segments: number[];    // indices des mots qui ouvrent un segment (après une respiration, un « | » ou une phrase)
  indices: number[];     // indices des mots qui ouvrent une phrase
};

const FIN_PHRASE = /[.?!…]["»”)]*$/;
const RESPIRATION = /[,;:]["»”)]*$/;

// Texte envoyé au moteur de voix : balises retirées, ponctuation gardée (c'est elle qui donne l'intonation).
export function texteVoix(texte: string): string {
  return texte.replace(/\s+\|\s+/g, ' ').replace(/^\|\s+|\s+\|$/g, '').replace(/\s+/g, ' ').trim();
}

// Mot après lequel placer le suspense : « | » explicite, sinon la dernière virgule (suspenseAuto). -1 = aucun.
export function motSuspense(texte: string): number {
  const mots: string[] = [];
  let k = -1;
  for (const m of texte.split(/\s+/).filter(Boolean)) {
    if (m === '|') { if (mots.length) k = mots.length - 1; continue; }
    mots.push(m);
  }
  return k >= 0 ? k : suspenseAuto(mots);
}

// Texte envoyé à la voix avec le suspense écrit dedans : la virgule (ou rien) devient « … » au mot de suspense.
// Même nombre de mots que l'affichage, donc le minutage mot à mot reste aligné.
export function texteVoixSuspense(texte: string): string {
  const k = motSuspense(texte);
  const mots = texteVoix(texte).split(' ');
  if (k >= 0 && k < mots.length - 1) mots[k] = mots[k].replace(/[,;:]?$/, '…');
  return mots.join(' ');
}

export function decouper(texte: string, profil: Profil): Decoupage {
  const brut = texte.split(/\s+/).filter(Boolean);
  const mots: string[] = [];
  const suspenses = new Set<number>(); // mot après lequel tenir le suspense
  for (const m of brut) {
    if (m === '|') { if (mots.length) suspenses.add(mots.length - 1); continue; }
    mots.push(m);
  }
  if (!suspenses.size) {
    const k = suspenseAuto(mots);
    if (k >= 0) suspenses.add(k);
  }
  const pauses = mots.map(() => 0);
  const segments = mots.length ? [0] : [];
  const indices = mots.length ? [0] : [];
  mots.forEach((m, i) => {
    if (i === mots.length - 1) return;
    let p = 0;
    if (FIN_PHRASE.test(m)) { p = profil.entreIndices; indices.push(i + 1); }
    else if (RESPIRATION.test(m)) p = profil.respiration;
    if (suspenses.has(i)) p = Math.max(p, profil.respiration) + profil.suspense;
    if (FIN_PHRASE.test(m) || RESPIRATION.test(m) || suspenses.has(i)) segments.push(i + 1);
    pauses[i] = p;
  });
  return { mots, pauses, segments, indices };
}

// Pause de suspense automatique : à la dernière virgule, si elle tombe dans la seconde moitié de la dernière phrase
// et laisse au moins trois mots derrière elle (l'information qui départage arrive en fin de question).
export function suspenseAuto(mots: string[]): number {
  let debut = 0;
  for (let i = 0; i < mots.length - 1; i++) if (FIN_PHRASE.test(mots[i])) debut = i + 1;
  const n = mots.length - debut;
  if (n < 8) return -1;
  for (let i = mots.length - 4; i >= debut; i--) {
    if (/,["»”)]*$/.test(mots[i])) return i - debut + 1 >= n / 2 ? i : -1;
  }
  return -1;
}

// Où reprendre la lecture après une mauvaise réponse, la voix s'étant arrêtée avant le mot « arret ».
// On relit le début du segment (ou de l'indice) en cours, comme un présentateur qui reprend sa phrase, sans jamais
// relire plus de reculMax mots ; au-delà on repart exactement où l'on s'était arrêté.
export function pointDeReprise(d: Decoupage, arret: number, profil: Profil): number {
  if (arret <= 0 || arret >= d.mots.length || profil.reprise === 'mot') return arret;
  if (profil.reprise === 'motAvant') return arret - 1;
  const bornes = profil.reprise === 'indice' ? d.indices : d.segments;
  let debut = 0;
  for (const b of bornes) if (b <= arret) debut = b;
  return arret - debut <= profil.reculMax ? debut : arret;
}

// Durée totale des pauses ajoutées (ms), pour estimer la longueur d'une lecture.
export const dureePauses = (d: Decoupage) => d.pauses.reduce((s, p) => s + p, 0);
