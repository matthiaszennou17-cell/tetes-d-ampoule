// Règles du « Quatre à la suite » et du jeu décisif, sans affichage ni réseau (testées à part).
// Chaque joueur a 40 s sur le thème qu'il a choisi. Une bonne réponse fait monter la série, une erreur (ou un « passe »)
// la fait retomber à zéro. Quatre d'affilée arrêtent le tour. Le score est la plus longue série. Les deux meilleurs vont
// au face-à-face ; une égalité pour une place se règle au jeu décisif (mort subite au buzzer, voir console/main.ts).
import type { Question } from './types';

export const DUREE_TOUR_MS = 40_000;
export const SERIE_MAX = 4;
export const FINALISTES = 2;

// Difficulté visée selon la série en cours : la 4e question d'une série est la plus dure.
export const niveauVise = (serie: number): 1 | 2 | 3 => ([1, 1, 2, 3] as const)[Math.max(0, Math.min(serie, 3))];

// Prochaine question du thème : le niveau visé, sinon le plus proche (en cas d'égalité, le plus facile).
export function prochaineQuestion(dispo: Question[], serie: number): Question | undefined {
  const vise = niveauVise(serie);
  let mieux: Question | undefined;
  for (const q of dispo) {
    const d = Math.abs((q.niveau || 2) - vise), dm = mieux ? Math.abs((mieux.niveau || 2) - vise) : Infinity;
    if (d < dm || (d === dm && mieux && (q.niveau || 2) < (mieux.niveau || 2))) mieux = q;
  }
  return mieux;
}

// Après une réponse : nouvelle série et meilleur score du tour.
export function apresReponse(serie: number, meilleur: number, ok: boolean): { serie: number; meilleur: number; fini: boolean } {
  const s = ok ? serie + 1 : 0;
  return { serie: s, meilleur: Math.max(meilleur, s), fini: s >= SERIE_MAX };
}

// Nombre de thèmes proposés : un de plus que de joueurs, dont un thème mystère (révélé une fois choisi).
export const nbThemes = (joueurs: number) => joueurs + 1;

// Qui passe ? Les meilleurs scores prennent les places ; s'il y a égalité à la dernière place, ceux qui sont à égalité
// vont au jeu décisif pour les places restantes.
export function classer(scores: { pid: string; score: number }[], places: number): { qualifies: string[]; departage: string[]; restantes: number } {
  const tri = [...scores].sort((a, b) => b.score - a.score);
  if (tri.length <= places) return { qualifies: tri.map((x) => x.pid), departage: [], restantes: 0 };
  const limite = tri[places - 1].score;
  const devant = tri.filter((x) => x.score > limite).map((x) => x.pid);
  const egaux = tri.filter((x) => x.score === limite).map((x) => x.pid);
  if (devant.length + egaux.length <= places) return { qualifies: [...devant, ...egaux], departage: [], restantes: 0 };
  return { qualifies: devant, departage: egaux, restantes: places - devant.length };
}
