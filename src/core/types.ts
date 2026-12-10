export type Question = {
  id: string;
  theme: string;
  texte: string;            // tel que Volt le lit
  reponse: string;          // réponse affichée
  variantes?: string[];     // autres réponses acceptées
  contexte?: string;        // phrase dite après la bonne réponse
  image?: string;           // URL d'une image (questions image)
};

export type Joueur = {
  pid: string;
  nom: string;
  couleur: string;
  score: number;
  qualifie: boolean;
  rangQualif: number | null; // 1 = premier qualifié
  connecte: boolean;
};

export type Phase = 'accueil' | 'annonce' | 'lecture' | 'attente' | 'reponse' | 'verdict' | 'solution' | 'fin';

// État public envoyé aux téléphones à chaque changement
export type EtatPublic = {
  code: string;
  pass: string | null;
  manche: 1;
  phase: Phase;
  joueurs: Joueur[];
  cible: number;            // nombre de qualifiés à la fin de la manche
  q: number;                // numéro de la question en cours (0 = aucune)
  theme: string;
  valeur: number;
  buzzOuvert: boolean;
  bloques: string[];        // joueurs qui ont déjà répondu faux à cette question
  repondant: string | null;
  finReponse: number | null; // horloge de la console : fin de la fenêtre de parole
  vocab: string[];          // réponses de la manche, mélangées (aide à la transcription)
  voix: 'speechmatics' | 'texte';
  verdict: { pid: string; ok: boolean; texte: string } | null;
  hote: string | null;      // premier joueur arrivé : son téléphone peut « Passer » les annonces
  passable: boolean;        // annonce en cours qu'on peut passer (accueil, règles, qualifiés)
};
