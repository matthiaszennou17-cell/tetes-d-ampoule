// Règles de la manche « Neuf points gagnants », sans affichage ni réseau (testées à part).
import type { Joueur } from './types';

export const POINTS_QUALIF = 9;
export const MAX_JOUEURS = 12;

// Combien de joueurs passent à la manche suivante
export function cibleQualifies(n: number): number {
  if (n <= 3) return n;          // 2 ou 3 joueurs : personne n'est éliminé en première manche
  if (n === 4) return 3;         // 4 joueurs → 3 qualifiés, comme à la télé
  if (n <= 8) return 4;
  return 6;
}

// Valeur de la prochaine question.
// Personne de qualifié : 1, 2, 3 points en boucle. Dès un qualifié : 2 points. Une seule place à prendre : 3 points.
export function valeurQuestion(joueurs: Joueur[], cible: number, numeroDansCycle: number): number {
  const qualifies = joueurs.filter((j) => j.qualifie).length;
  if (cible >= enJeu(joueurs).length) return [1, 2, 3][numeroDansCycle % 3]; // personne à éliminer
  if (qualifies === 0) return [1, 2, 3][numeroDansCycle % 3];
  if (cible - qualifies === 1) return 3;
  return 2;
}

export const enJeu = (joueurs: Joueur[]) => joueurs.filter((j) => !j.elimine);
export const enLice = (joueurs: Joueur[]) => joueurs.filter((j) => !j.elimine && !j.qualifie);

// Bonne réponse : points, et qualification à 9 points. Renvoie true si le joueur vient de se qualifier.
export function bonneReponse(joueurs: Joueur[], pid: string, valeur: number): boolean {
  const j = joueurs.find((x) => x.pid === pid);
  if (!j || j.qualifie) return false;
  j.score += valeur;
  if (j.score >= POINTS_QUALIF) {
    j.qualifie = true;
    j.rangQualif = joueurs.filter((x) => x.qualifie).length;
    return true;
  }
  return false;
}

// Fin de manche : toutes les places prises. Sans élimination (2 ou 3 joueurs), on joue jusqu'à ce que tous aient 9 points.
export const mancheFinie = (joueurs: Joueur[], cible: number) => joueurs.filter((j) => j.qualifie).length >= Math.min(cible, enJeu(joueurs).length);

// Passage à la manche suivante : les non-qualifiés sont éliminés, les scores repartent de zéro.
export function nouvelleManche(joueurs: Joueur[]): void {
  for (const j of joueurs) {
    if (!j.qualifie) j.elimine = true;
    j.qualifie = false; j.rangQualif = null; j.score = 0;
  }
}

// Plus de questions : on complète les qualifiés par les meilleurs scores (à égalité, ordre d'arrivée)
export function completerQualifies(joueurs: Joueur[], cible: number): void {
  const reste = enLice(joueurs).sort((a, b) => b.score - a.score);
  for (const j of reste) {
    if (joueurs.filter((x) => x.qualifie).length >= cible) break;
    j.qualifie = true;
    j.rangQualif = joueurs.filter((x) => x.qualifie).length;
  }
}

// Peut-on encore buzzer sur cette question ? (au moins un joueur en lice non bloqué)
export const buzzPossible = (joueurs: Joueur[], bloques: string[]) => enLice(joueurs).some((j) => !bloques.includes(j.pid));

// Arbitrage : parmi les buzz reçus pendant la fenêtre de départage, le plus tôt à l'horloge commune gagne
export type Buzz = { pid: string; tAppui: number | null; arrivee: number };
export function gagnantBuzz(buzz: Buzz[]): string | null {
  if (!buzz.length) return null;
  const t = (b: Buzz) => (b.tAppui ?? b.arrivee);
  return [...buzz].sort((a, b) => t(a) - t(b) || a.arrivee - b.arrivee)[0].pid;
}
export const FENETRE_DEPARTAGE_MS = 400;
