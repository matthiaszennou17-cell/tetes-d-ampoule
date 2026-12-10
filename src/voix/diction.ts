// Diction de Jean-Pierre : rythme, respirations et suspense pendant la lecture des questions.
//
// Principe : la voix (navigateur aujourd'hui, ElevenLabs demain) lit le texte d'une traite, avec sa ponctuation, et
// c'est le lecteur qui « tient » la voix quelques centaines de millisecondes à des endroits précis. Les pauses ne
// sont donc jamais cuites dans l'audio : on les règle sans rien régénérer, elles marchent avec tous les modèles, et
// un buzz pendant une pause arrête la lecture exactement comme un buzz sur un mot.
//
// Balisage dans le texte d'une question (banque) :
//   « , ; : »  respiration courte (automatique)
//   « | »      pause de suspense, placée juste avant l'information décisive (mot isolé entre deux espaces)
//   « . ? ! » en milieu de texte : fin d'indice (face-à-face, « Je suis… »), pause entre indices
// Sans « | », une pause de suspense est placée automatiquement à la dernière virgule (voir suspenseAuto).

export type Manche = 'neufPoints' | 'quatreALaSuite' | 'faceAFace';

export type Profil = {
  vitesse: number;            // débit de la voix (1 = normal)
  pauseApresAnnonce: number;  // ms entre « Pour deux points. Cinéma. » (ou « Top ! ») et la question
  respiration: number;        // ms ajoutées après , ; :
  suspense: number;           // ms ajoutées au « | »
  entreIndices: number;       // ms ajoutées entre deux phrases d'une même question
  reprise: 'segment' | 'indice' | 'mot'; // où reprendre après une mauvaise réponse
  reculMax: number;           // nombre de mots qu'on accepte de relire au maximum
};

// Valeurs de départ, à régler à l'oreille. Ordre de grandeur : un présentateur lit environ 3 mots par seconde ; une
// pause de plus de ~0,8 s à l'intérieur d'une question s'entend comme un trou, pas comme du suspense.
export const PROFILS: Record<Manche, Profil> = {
  // Le suspense vient surtout de l'annonce (valeur + thème) et de la construction de la question.
  neufPoints: { vitesse: 1, pauseApresAnnonce: 450, respiration: 80, suspense: 350, entreIndices: 250, reprise: 'segment', reculMax: 6 },
  // Enchaînement « Top ! » puis rafale : aucune pause dans les questions, débit un peu plus vif.
  quatreALaSuite: { vitesse: 1.08, pauseApresAnnonce: 250, respiration: 0, suspense: 0, entreIndices: 0, reprise: 'mot', reculMax: 0 },
  // Indices « Je suis… » détachés les uns des autres ; après une erreur on repart au début de l'indice en cours.
  faceAFace: { vitesse: 0.97, pauseApresAnnonce: 350, respiration: 60, suspense: 300, entreIndices: 650, reprise: 'indice', reculMax: 14 },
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
  const bornes = profil.reprise === 'indice' ? d.indices : d.segments;
  let debut = 0;
  for (const b of bornes) if (b <= arret) debut = b;
  return arret - debut <= profil.reculMax ? debut : arret;
}

// Durée totale des pauses ajoutées (ms), pour estimer la longueur d'une lecture.
export const dureePauses = (d: Decoupage) => d.pauses.reduce((s, p) => s + p, 0);
