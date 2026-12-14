// Règles du Face-à-face, sans affichage ni réseau (testées à part).
// Jean-Pierre lit un fil d'indices, du plus abstrait au plus simple, pendant que le sablier s'écoule (20 s). Plus on
// répond tôt, plus ça rapporte : 4 points pendant 8 s, puis 3 pendant 6 s, 2 pendant 4 s, 1 pendant 2 s.
// Avant chaque question, un joueur choisit de prendre la main ou de la laisser (on le propose à tour de rôle).
// Le joueur qui a la main peut buzzer dans les zones à 4 et 2 points, l'autre dans les zones à 3 et 1 point.
// Une mauvaise réponse donne la main à l'adversaire. Le sablier s'arrête pendant les réponses.
export const CIBLES = [12, 21] as const;   // 12 dans l'émission quotidienne ; 21 réglable (choix de j en attente)
export const CIBLE_PAR_DEFAUT = 12;
export const DUREE_SABLIER_MS = 20_000;

export type Zone = { fin: number; points: number; pourLaMain: boolean };
export const ZONES: Zone[] = [
  { fin: 8_000, points: 4, pourLaMain: true },
  { fin: 14_000, points: 3, pourLaMain: false },
  { fin: 18_000, points: 2, pourLaMain: true },
  { fin: 20_000, points: 1, pourLaMain: false },
];

export const zone = (ecoule: number): Zone | null => ZONES.find((z) => ecoule < z.fin) || null;

// Qui peut buzzer à cet instant du sablier ?
export function quiPeutBuzzer(finalistes: string[], main: string | null, ecoule: number): string | null {
  const z = zone(ecoule);
  if (!z || !main) return null;
  return z.pourLaMain ? main : finalistes.find((p) => p !== main) || null;
}

export const adversaire = (finalistes: string[], pid: string | null) => finalistes.find((p) => p !== pid) || null;

// À qui propose-t-on la main pour la question n (0, 1, 2…) ? En alternance, en commençant par le mieux classé.
export const aQuiProposer = (finalistes: string[], n: number) => finalistes[n % finalistes.length];
