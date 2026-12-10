export type Question = {
  id: string;
  theme: string;
  texte: string;            // tel que Volt le lit
  reponse: string;          // réponse affichée
  variantes?: string[];     // autres réponses acceptées
  contexte?: string;        // phrase dite après la bonne réponse
  image?: string;           // URL d'une image (questions image)
  niveau?: 1 | 2 | 3;       // 1 facile, 2 moyen, 3 costaud (voir data/README.md)
  source?: string;          // provenance (club-paris:…, clubs:…, openquizzdb:…)
  statut?: 'brut' | 'relu'; // brut = reprise automatique à relire
  rang?: number;            // Quatre à la suite : position dans la série (1 à 4)
  serie?: string;           // Quatre à la suite : identifiant de la série d'origine
  indices?: string[];       // Face-à-face : indices lus, du plus dur au plus facile
  date_actu?: string;       // questions d'actualité : date (AAAA-MM), retirée après 2 ans
};

export type Joueur = {
  pid: string;
  nom: string;
  couleur: string;
  score: number;             // score de la manche en cours
  qualifie: boolean;         // qualifié pour la manche suivante (manche en cours)
  rangQualif: number | null; // 1 = premier qualifié
  elimine: boolean;          // sorti de la partie : il ne joue plus
  connecte: boolean;
};

export type Phase =
  | 'accueil' | 'annonce' | 'lecture' | 'attente' | 'reponse' | 'verdict' | 'solution' | 'fin'
  | 'choix'      // Quatre à la suite : un joueur choisit son thème
  | 'main'       // Face-à-face : un joueur choisit de prendre ou de laisser la main
  | 'vainqueur';

// Quatre à la suite
export type Manche2 = {
  themes: { nom: string; mystere: boolean; pris: string | null }[];
  choisit: string | null;    // joueur qui choisit son thème
  joueur: string | null;     // joueur dont c'est le tour
  serie: number;             // série en cours (0 à 4)
  finTour: number | null;    // horloge de la console : fin des 40 s
  dernier: 'bon' | 'faux' | null; // dernier verdict, pour l'indicateur visuel
  solution: string | null;   // bonne réponse après une erreur (affichée, pas dite)
};

// Face-à-face
export type Manche3 = {
  cible: number;             // points pour gagner (12 ou 21, réglable)
  finalistes: string[];
  main: string | null;       // joueur qui a la main
  propose: string | null;    // joueur à qui Jean-Pierre propose la main
  ecoule: number;            // ms écoulées sur le sablier (arrêté pendant les réponses)
  total: number;             // durée du sablier
};

// Jeu décisif (égalité pour une place)
export type Departage = { joueurs: string[]; points: Record<string, number>; places: number };

// État public envoyé aux téléphones à chaque changement
export type EtatPublic = {
  code: string;
  pass: string | null;
  manche: 1 | 2 | 3;
  phase: Phase;
  joueurs: Joueur[];
  cible: number;            // nombre de qualifiés à la fin de la manche
  q: number;                // numéro de la question en cours (0 = aucune)
  theme: string;
  valeur: number;
  buzzOuvert: boolean;
  eligibles: string[];      // joueurs qui peuvent buzzer en ce moment
  bloques: string[];        // joueurs qui ont déjà répondu faux à cette question
  repondant: string | null;
  finReponse: number | null; // horloge de la console : fin de la fenêtre de parole
  vocab: string[];          // réponses de la manche, mélangées (aide à la transcription)
  voix: 'speechmatics' | 'texte';
  verdict: { pid: string; ok: boolean; texte: string } | null;
  hote: string | null;      // premier joueur arrivé : son téléphone peut « Passer » les annonces
  passable: boolean;        // annonce en cours qu'on peut passer (accueil, règles, qualifiés)
  m2: Manche2 | null;
  m3: Manche3 | null;
  departage: Departage | null;
  vainqueur: string | null;
};
