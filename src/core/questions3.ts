// Banque de démonstration pour le Face-à-face : un fil d'indices lus du plus abstrait au plus simple, en vingt
// secondes environ. Les indices sont dits, jamais affichés. Questions écrites pour ce jeu ; la vraie banque viendra de
// data/questions/face-a-face.json.
import type { Question } from './types';

type Fil = [reponse: string, indices: string[], variantes?: string[]];

const FILS: Fil[] = [
  ['La tour Eiffel', ['Je suis née pour une exposition et l’on m’a promis la démolition.', 'Des artistes ont signé une pétition contre moi.', 'On me repeint tous les sept ans environ.', 'Je mesure plus de trois cents mètres.', 'Je suis la dame de fer du Champ-de-Mars, à Paris.'], ['tour Eiffel']],
  ['Le chat', ['Les Égyptiens me momifiaient.', 'Je passe les deux tiers de ma vie à dormir.', 'J’ai des moustaches qui me servent à mesurer les passages.', 'Je ronronne quand je suis content.', 'Je suis l’animal domestique qui miaule.'], ['chat']],
  ['Victor Hugo', ['J’ai passé dix-neuf ans en exil sur des îles anglo-normandes.', 'Je suis entré au Panthéon après des funérailles suivies par deux millions de personnes.', 'J’ai écrit Notre-Dame de Paris.', 'Je suis l’auteur des Misérables.'], ['Hugo']],
  ['Le chocolat', ['Les Aztèques me buvaient épicé.', 'Mes fèves fermentent avant d’être torréfiées.', 'Je peux être noir, au lait ou blanc.', 'On m’offre en œufs à Pâques.'], ['chocolat']],
  ['La Lune', ['Je m’éloigne de vous de près de quatre centimètres par an.', 'Je n’ai presque pas d’atmosphère et mes cratères gardent leurs traces.', 'Je règle les marées.', 'Douze hommes ont marché sur moi.', 'Je suis le satellite naturel de la Terre.'], ['Lune']],
  ['Le Petit Prince', ['Je viens d’un astéroïde à peine plus grand qu’une maison.', 'J’ai apprivoisé un renard.', 'Je demande qu’on me dessine un mouton.', 'Mon auteur était aviateur, Saint-Exupéry.'], ['Petit Prince']],
  ['Le football', ['On me codifie dans une taverne londonienne en 1863.', 'Le hors-jeu fait mon désespoir.', 'Ma Coupe du monde a lieu tous les quatre ans.', 'Je me joue à onze contre onze avec un ballon rond.'], ['foot', 'football']],
  ['Le Nil', ['Mes sources ont été cherchées pendant des siècles.', 'Ma crue annuelle a fait vivre une civilisation entière.', 'Le barrage d’Assouan m’a dompté.', 'Je traverse Le Caire.', 'Je suis le grand fleuve d’Égypte.'], ['Nil']],
  ['Mozart', ['On m’a enterré dans une fosse commune.', 'Mon deuxième prénom signifie aimé de Dieu.', 'J’ai composé un Requiem que je n’ai pas terminé.', 'Enfant prodige né à Salzbourg, j’ai écrit La Flûte enchantée.'], ['Wolfgang Amadeus Mozart']],
  ['Le cerveau', ['Je consomme un cinquième de votre énergie pour à peine deux pour cent de votre poids.', 'Je n’ai pas de récepteurs de douleur.', 'Mon hippocampe ne nage pas.', 'Je suis divisé en deux hémisphères.', 'Je suis l’organe qui pense, protégé par le crâne.'], ['cerveau']],
  ['La pomme', ['On dit qu’en tombant, j’ai inspiré une loi de la gravitation.', 'Je suis le logo d’une marque d’ordinateurs.', 'Blanche-Neige a croqué ma version empoisonnée.', 'Fruit à pépins, on me fait en tarte et en compote.'], ['pomme']],
  ['Le Titanic', ['Mon équipage n’avait pas de jumelles pour la vigie.', 'On m’a dit insubmersible.', 'J’ai coulé lors de mon voyage inaugural en 1912.', 'J’ai heurté un iceberg dans l’Atlantique Nord.'], ['Titanic']],
  ['Le Mont-Saint-Michel', ['J’ai servi de prison sous la Révolution.', 'Mes marées montent, dit-on, à la vitesse d’un cheval au galop.', 'L’archange me surplombe, tout en or.', 'Je suis un îlot normand surmonté d’une abbaye.'], ['Mont Saint-Michel', 'Mont-Saint-Michel']],
  ['Le piano', ['Mon nom complet dit que je joue doux et fort.', 'Mes cordes sont frappées par des marteaux.', 'J’ai quatre-vingt-huit touches.', 'Chopin m’a consacré presque toute son œuvre.'], ['piano']],
  ['L’Australie', ['J’ai plus de moutons que d’habitants.', 'On a construit ma capitale pour départager deux rivales.', 'La Grande Barrière de corail longe mes côtes.', 'Je suis le pays des kangourous.'], ['Australie']],
  ['Le café', ['Une légende dit qu’un berger m’a découvert grâce à ses chèvres excitées.', 'On me torréfie avant de me moudre.', 'Mon arabica est plus doux que mon robusta.', 'On me boit serré, en expresso.'], ['café']],
  ['Harry Potter', ['J’ai grandi dans un placard sous l’escalier.', 'Mon parrain est un évadé d’Azkaban.', 'Je joue attrapeur au Quidditch.', 'Je suis le sorcier à la cicatrice en forme d’éclair.'], ['Potter']],
  ['Le Soleil', ['Ma lumière met huit minutes à vous parvenir.', 'Je suis une naine jaune, et pourtant je pèse presque tout le système.', 'Je fusionne de l’hydrogène en hélium.', 'Je suis l’étoile autour de laquelle tourne la Terre.'], ['Soleil']],
];

export const QUESTIONS_MANCHE3: Question[] = FILS.map(([reponse, indices, variantes], i) => ({
  id: `m3-${i + 1}`, theme: 'Face-à-face', texte: indices.join(' '), indices, reponse, variantes,
}));
