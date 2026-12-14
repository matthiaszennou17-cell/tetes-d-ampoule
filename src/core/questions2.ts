// Banque de démonstration pour la manche « Quatre à la suite » : des questions courtes, rangées par thème et par
// niveau (1 facile, 2 moyen, 3 difficile). Dans une série, la difficulté monte à chaque bonne réponse.
// Questions écrites pour ce jeu ; la vraie banque viendra de data/questions/quatre-a-la-suite.json.
import type { Question } from './types';

type Ligne = [niveau: 1 | 2 | 3, texte: string, reponse: string, variantes?: string[]];

const THEMES: Record<string, Ligne[]> = {
  'Cinéma': [
    [1, 'Quel ogre vert vit dans un marais avec un âne bavard ?', 'Shrek'],
    [1, 'Quel petit poisson orange se perd dans l’océan dans un film Pixar ?', 'Nemo'],
    [1, 'Quel acteur joue le capitaine Jack Sparrow ?', 'Johnny Depp', ['Depp']],
    [1, 'Dans quelle ville se déroule le festival de cinéma récompensé par la Palme d’or ?', 'Cannes'],
    [2, 'Quel réalisateur a tourné Pulp Fiction ?', 'Quentin Tarantino', ['Tarantino']],
    [2, 'Quel film de 1997 raconte le naufrage d’un paquebot ?', 'Titanic'],
    [2, 'Comment s’appelle le robot nettoyeur resté seul sur Terre chez Pixar ?', 'WALL-E', ['Wally']],
    [3, 'Quel réalisateur français a tourné Les Quatre Cents Coups ?', 'François Truffaut', ['Truffaut']],
    [3, 'Quelle actrice joue Amélie Poulain ?', 'Audrey Tautou', ['Tautou']],
    [3, 'Dans quel film Jean Gabin dit-il « T’as d’beaux yeux, tu sais » à Michèle Morgan ?', 'Le Quai des brumes', ['Quai des brumes']],
  ],
  'Géographie': [
    [1, 'Quelle est la capitale de l’Italie ?', 'Rome'],
    [1, 'Sur quel continent se trouve le Brésil ?', 'L’Amérique du Sud', ['Amérique du Sud', 'Amérique']],
    [1, 'Quel océan borde la côte ouest de la France ?', 'L’océan Atlantique', ['Atlantique']],
    [1, 'Quelle est la capitale du Japon ?', 'Tokyo'],
    [2, 'Quel est le plus long fleuve d’Afrique ?', 'Le Nil', ['Nil']],
    [2, 'Dans quel pays se trouve la ville de Marrakech ?', 'Le Maroc', ['Maroc']],
    [2, 'Quelle est la capitale du Canada ?', 'Ottawa'],
    [3, 'Quelle est la capitale de l’Australie ?', 'Canberra'],
    [3, 'Quel détroit sépare l’Espagne du Maroc ?', 'Le détroit de Gibraltar', ['Gibraltar']],
    [3, 'Quel pays a pour capitale Oulan-Bator ?', 'La Mongolie', ['Mongolie']],
  ],
  'Sport': [
    [1, 'Combien de joueurs compte une équipe de football sur le terrain ?', 'Onze', ['11']],
    [1, 'Dans quel sport marque-t-on un essai ?', 'Le rugby', ['rugby']],
    [1, 'Quelle course cycliste se termine sur les Champs-Élysées ?', 'Le Tour de France', ['Tour de France']],
    [1, 'Dans quel sport utilise-t-on un volant ?', 'Le badminton', ['badminton']],
    [2, 'Tous les combien d’années ont lieu les Jeux olympiques d’été ?', 'Quatre ans', ['4', 'quatre']],
    [2, 'Quel tennisman espagnol a gagné quatorze fois Roland-Garros ?', 'Rafael Nadal', ['Nadal']],
    [2, 'Dans quel sport s’illustre Teddy Riner ?', 'Le judo', ['judo']],
    [3, 'Combien de points vaut un drop au rugby ?', 'Trois', ['3']],
    [3, 'Dans quelle ville se court le marathon le plus ancien, organisé chaque année depuis 1897 ?', 'Boston'],
    [3, 'Quel nageur américain détient le record de médailles d’or olympiques ?', 'Michael Phelps', ['Phelps']],
  ],
  'Musique': [
    [1, 'Combien de cordes compte une guitare classique ?', 'Six', ['6']],
    [1, 'Quel chanteur est surnommé le King ?', 'Elvis Presley', ['Elvis']],
    [1, 'De quel pays vient le groupe ABBA ?', 'La Suède', ['Suède']],
    [1, 'Quel instrument a des touches blanches et noires ?', 'Le piano', ['piano']],
    [2, 'Quel compositeur a écrit les Quatre Saisons ?', 'Vivaldi', ['Antonio Vivaldi']],
    [2, 'Quelle chanteuse française a chanté La Vie en rose ?', 'Édith Piaf', ['Piaf']],
    [2, 'De quel groupe Freddie Mercury était-il le chanteur ?', 'Queen'],
    [3, 'Combien de symphonies Beethoven a-t-il composées ?', 'Neuf', ['9']],
    [3, 'Quel compositeur a écrit le Boléro ?', 'Maurice Ravel', ['Ravel']],
    [3, 'Quel musicien de jazz était surnommé Satchmo ?', 'Louis Armstrong', ['Armstrong']],
  ],
  'Histoire': [
    [1, 'Quel empereur français est mort à Sainte-Hélène ?', 'Napoléon', ['Napoléon Bonaparte', 'Bonaparte']],
    [1, 'En quelle année l’homme a-t-il marché sur la Lune pour la première fois ?', '1969'],
    [1, 'Quel mur est tombé en 1989 ?', 'Le mur de Berlin', ['mur de Berlin', 'Berlin']],
    [1, 'Quelle reine de France a été guillotinée en 1793 ?', 'Marie-Antoinette', ['Marie Antoinette']],
    [2, 'Quel roi était surnommé le Roi-Soleil ?', 'Louis XIV', ['Louis quatorze']],
    [2, 'En quelle année a commencé la Première Guerre mondiale ?', '1914'],
    [2, 'Quelle jeune femme a mené les troupes françaises à Orléans en 1429 ?', 'Jeanne d’Arc', ['Jeanne d’Arc', 'Jeanne d Arc']],
    [3, 'Quel traité a mis fin à la Première Guerre mondiale avec l’Allemagne ?', 'Le traité de Versailles', ['Versailles']],
    [3, 'Quel président américain a été assassiné à Dallas ?', 'John Fitzgerald Kennedy', ['Kennedy', 'JFK']],
    [3, 'En quelle année a eu lieu la bataille de Marignan ?', '1515'],
  ],
  'Sciences': [
    [1, 'Quelle planète est la plus proche du Soleil ?', 'Mercure'],
    [1, 'Combien de pattes a une araignée ?', 'Huit', ['8']],
    [1, 'À quelle température l’eau bout-elle au niveau de la mer, en degrés Celsius ?', 'Cent', ['100']],
    [1, 'Quel organe pompe le sang dans le corps ?', 'Le cœur', ['coeur', 'cœur']],
    [2, 'Quel est le symbole chimique de l’or ?', 'Au'],
    [2, 'Quelle est la planète la plus grande du système solaire ?', 'Jupiter'],
    [2, 'Combien d’os compte environ le corps humain adulte ?', 'Deux cent six', ['206']],
    [3, 'Quel savant a formulé la théorie de la relativité ?', 'Albert Einstein', ['Einstein']],
    [3, 'Quelle particule porte une charge électrique négative ?', 'L’électron', ['électron']],
    [3, 'Quel gaz est le plus abondant dans l’air ?', 'L’azote', ['azote', 'diazote']],
  ],
  'Cuisine': [
    [1, 'Quel fruit sert à faire le guacamole ?', 'L’avocat', ['avocat']],
    [1, 'De quel pays vient la pizza ?', 'L’Italie', ['Italie']],
    [1, 'Quel fromage met-on traditionnellement dans une tartiflette ?', 'Le reblochon', ['reblochon']],
    [1, 'Quelle céréale sert à faire le risotto ?', 'Le riz', ['riz']],
    [2, 'Quel plat japonais associe riz vinaigré et poisson cru ?', 'Les sushis', ['sushi', 'sushis']],
    [2, 'Quelle ville a donné son nom à une moutarde célèbre ?', 'Dijon'],
    [2, 'Quel légume est la base de la soupe appelée gaspacho ?', 'La tomate', ['tomate']],
    [3, 'Quel chef a créé la pêche Melba ?', 'Auguste Escoffier', ['Escoffier']],
    [3, 'De quelle région vient le kouign-amann ?', 'La Bretagne', ['Bretagne']],
    [3, 'Quelle épice, la plus chère du monde, vient d’une fleur de crocus ?', 'Le safran', ['safran']],
  ],
};

const slug = (s: string) => s.normalize('NFD').replace(/[^\w]/g, '').toLowerCase().slice(0, 6);

export const QUESTIONS_MANCHE2: Question[] = Object.entries(THEMES).flatMap(([theme, lignes]) =>
  lignes.map(([niveau, texte, reponse, variantes], i) => ({ id: `m2-${slug(theme)}-${i + 1}`, theme, niveau, texte, reponse, variantes })),
);

export const THEMES_MANCHE2 = Object.keys(THEMES);
