// Banque de questions de la partie (data/questions/, voir data/README.md), chargée à la demande par la console.
// - Questions relues d'abord ; les questions brutes ne servent qu'en complément quand les relues sont épuisées.
// - Questions déjà posées : mémorisées sur la console (localStorage) pour ne pas revoir les mêmes d'une partie à
//   l'autre ; quand tout a été vu, on recommence.
// - Actualité : au plus 1 question sur 10, jamais deux d'affilée (data/README.md, « Dosage en partie »).
// En cas d'échec du chargement, les banques de démonstration (questions*.ts) prennent le relais.
import type { Question } from './types';
import { QUESTIONS_MANCHE1 } from './questions';
import { QUESTIONS_MANCHE2 } from './questions2';
import { QUESTIONS_MANCHE3 } from './questions3';

export type Entree = Question & { points?: number; statut?: string; bloc?: string };
export type Theme = { id: string; nom: string; questions: Question[] };

const VUES = 'confiture-vues';
const vues = new Set<string>((() => { try { return JSON.parse(localStorage.getItem(VUES) || '[]'); } catch { return []; } })());
const sauverVues = () => { try { localStorage.setItem(VUES, JSON.stringify([...vues].slice(-20000))); } catch { /* */ } };
export const marquerVue = (id: string) => { vues.add(id); sauverVues(); };

const melanger = <T>(t: T[]) => { const a = [...t]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const valide = (q: Entree) => !!(q.texte && q.reponse);

// Ordre de tirage : relues jamais vues, brutes jamais vues, puis relues et brutes déjà vues
function ordonner<T extends { id: string; statut?: string }>(liste: T[]): T[] {
  const rang = (q: T) => (vues.has(q.id) ? 2 : 0) + (q.statut === 'brut' ? 1 : 0);
  return melanger(liste).sort((a, b) => rang(a) - rang(b));
}

// Tirage sans remise dans une liste, avec le dosage de l'actualité
export class Pioche {
  private restantes: Entree[];
  private depuisActu = 10;
  constructor(liste: Entree[]) { this.restantes = ordonner(liste.filter(valide)); }
  get taille() { return this.restantes.length; }
  tirer(filtre: (q: Entree) => boolean = () => true): Entree | undefined {
    const ok = (q: Entree) => filtre(q) && (q.bloc !== 'actu' || this.depuisActu >= 9);
    let i = this.restantes.findIndex(ok);
    if (i < 0) i = this.restantes.findIndex(filtre);
    if (i < 0) return undefined;
    const [q] = this.restantes.splice(i, 1);
    this.depuisActu = q.bloc === 'actu' ? 0 : this.depuisActu + 1;
    return q;
  }
  // Prochaine question qui serait tirée (préchargement de la voix), sans la retirer
  voir(filtre: (q: Entree) => boolean = () => true): Entree | undefined {
    return this.restantes.find((q) => filtre(q) && (q.bloc !== 'actu' || this.depuisActu >= 9)) || this.restantes.find(filtre);
  }
  reponses(n = 400) { return melanger(this.restantes).slice(0, n).flatMap((q) => [q.reponse, ...(q.variantes || [])]); }
}

export type Banque = {
  neufPoints: Entree[];      // manche 1 : champ points (1, 2, 3)
  themes: Theme[];           // Quatre à la suite : questions triées de la plus facile à la plus dure
  faceAFace: Entree[];       // fil d'indices dans texte
  decisif: Entree[];         // « Qui suis-je ? » courts, pour le jeu décisif
  source: 'banque' | 'demo';
};

const DEMO: Banque = {
  neufPoints: QUESTIONS_MANCHE1,
  themes: [...new Set(QUESTIONS_MANCHE2.map((q) => q.theme))].map((nom) => ({ id: 'demo-' + nom, nom, questions: QUESTIONS_MANCHE2.filter((q) => q.theme === nom) })),
  faceAFace: QUESTIONS_MANCHE3.map((q) => ({ ...q, texte: (q.indices || []).join(' ') })),
  decisif: QUESTIONS_MANCHE1,
  source: 'demo',
};

let chargement: Promise<Banque> | null = null;
export function chargerBanque(demo = false): Promise<Banque> {
  if (demo) return Promise.resolve(DEMO);
  return (chargement ||= (async () => {
    try {
      const [n, t, f, d] = await Promise.all([
        import('../../data/questions/neuf-points.json'),
        import('../../data/questions/quatre-a-la-suite-themes.json'),
        import('../../data/questions/face-a-face.json'),
        import('../../data/questions/jeu-decisif.json'),
      ]);
      const themes = ((t.default as any[]) || [])
        .filter((x) => x.statut !== 'brut' && Array.isArray(x.questions) && x.questions.length >= 6)
        .map((x) => ({ id: x.id, nom: x.theme, questions: (x.questions as Question[]).filter(valide).map((q) => ({ ...q, theme: x.theme })) }));
      return {
        neufPoints: (n.default as Entree[]).map((q) => ({ ...q, theme: q.theme || 'Culture générale' })),
        themes,
        faceAFace: f.default as Entree[],
        decisif: d.default as Entree[],
        source: 'banque' as const,
      };
    } catch (e) {
      console.warn('[banque] chargement impossible, questions de démonstration :', e);
      return DEMO;
    }
  })());
}

// Thèmes du Quatre à la suite : jamais vus d'abord
export const tirerThemes = (themes: Theme[], n: number) => ordonner(themes.map((t) => ({ ...t, statut: undefined }))).slice(0, n);
