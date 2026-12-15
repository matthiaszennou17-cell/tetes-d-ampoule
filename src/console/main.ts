// Écran principal (la « console ») : il fait autorité. Il tient l'état de la partie, arbitre les buzz, juge les
// réponses et fait parler Jean-Pierre. Les téléphones envoient des événements et reçoivent l'état complet à chaque
// changement. Déroulé : Neuf points gagnants → Quatre à la suite → Face-à-face (voir src/core/regles*.ts).
import '../styles/console.css';
import { createTransport, isLocalMode, gameCode, uid, store, shuffle, sleep, STATUS_LABEL, type Transport } from '../shared/reseau';
import { esc } from '../shared/texte';
import { chargerBanque, Pioche, marquerVue, tirerThemes, type Banque, type Theme } from '../core/banque';
import { juger } from '../core/judge';
import {
  cibleQualifies, valeurQuestion, bonneReponse, mancheFinie, completerQualifies, enLice, enJeu, nouvelleManche,
  gagnantBuzz, FENETRE_DEPARTAGE_MS, MAX_JOUEURS, POINTS_QUALIF, type Buzz,
} from '../core/regles';
import { DUREE_TOUR_MS, SERIE_MAX, FINALISTES, prochaineQuestion, apresReponse, nbThemes, classer } from '../core/regles2';
import { CIBLE_PAR_DEFAUT, DUREE_SABLIER_MS, zone, quiPeutBuzzer, adversaire, aQuiProposer } from '../core/regles3';
import type { EtatPublic, Joueur, Question } from '../core/types';
import { Volt } from './volt';
import { decouper, pointDeReprise, texteVoixSuspense, PROFILS, type Decoupage, type Profil } from '../voix/diction';
import { VoixJP } from '../voix/jean-pierre';
import { annonce as annonceVariee, reponseFausse } from '../voix/repliques';
import { Presentateur } from './presentateur';
import { sons } from './sons';

const params = new URLSearchParams(location.search);
const RAPIDE = params.has('rapide');                  // tests : tout va plus vite
const MUET = params.has('muet') || RAPIDE;
const ACCEL = RAPIDE ? 8 : 1;
const T = (ms: number) => Math.round(ms / ACCEL);
const DUREE_REPONSE_MS = 8000;                        // micro ouvert au plus 8 s après le buzz
const MARGE_TRANSCRIPTION_MS = 6000;                  // temps de transcription et de réseau, non décompté au joueur
const ATTENTE_APRES_LECTURE_MS = 5000;                // temps laissé pour buzzer une fois la question lue
const ATTENTE_CHOIX_MS = 15000;                       // choix du thème ou de la main sur le téléphone
// Teintes pastel des avatars, accordées au papier crème de l'identité
const COULEURS = ['#E6DEFF', '#FFE7A3', '#FFD3CB', '#CFE6FF', '#D9F2C7', '#FFD9F0', '#FFDDB8', '#C9EFE6', '#EADCC4', '#D6D0FF', '#F4F1A8', '#F7C9D9'];
const initiales = (n: string) => n.trim().slice(0, 2).toUpperCase();
const SAUVEGARDE = 'ta-partie';
const NOMS_MANCHES = { 1: 'Neuf points gagnants', 2: 'Quatre à la suite', 3: 'Face-à-face' } as const;

const $ = (s: string) => document.querySelector(s) as HTMLElement;

type Etat = EtatPublic & { qi: number; cycle: number };
const S: Etat = {
  code: gameCode(), pass: null, manche: 1, phase: 'accueil', joueurs: [], cible: 3, q: 0, theme: '', valeur: 1,
  buzzOuvert: false, eligibles: [], bloques: [], repondant: null, finReponse: null, vocab: [],
  voix: isLocalMode() ? 'texte' : 'speechmatics', verdict: null, hote: null, passable: false,
  m2: null, m3: null, departage: null, vainqueur: null, qi: 0, cycle: 0,
};
let transport: Transport;
let jp: Presentateur | null = null; // Jean-Pierre, le présentateur (boucles vidéo)
const quandParle = (p: boolean) => jp?.mettre(p ? 'parle' : S.phase === 'reponse' ? 'ecoute' : 'attend');
const volt = new Volt({ muet: MUET, vitesse: RAPIDE ? 6 : 1, onParle: quandParle });
// Voix ElevenLabs de Jean-Pierre en ligne (ou forcée par ?voix=eleven) ; voix du navigateur en mode test local,
// muet, ou si ElevenLabs ne répond pas
const voix: VoixJP | Volt = params.get('voix') === 'eleven' || !(MUET || isLocalMode()) ? new VoixJP(volt, quandParle) : volt;
const precharger = (...t: (string | undefined)[]) => { if (voix instanceof VoixJP) voix.precharger(...t); };
// Débit de lecture : celui du profil de la manche pour les questions, normal pour les annonces
function debit(v: number) { volt.debit = v; if (voix instanceof VoixJP) voix.vitesse = v; }
let prochaineFausse = reponseFausse();
// Banque de questions (data/questions/) ; ?demo : petite banque de démonstration
let banque: Banque;
let pioche1: Pioche, piocheDecisif: Pioche, piocheFils: Pioche;
function nouvellesPioches() {
  pioche1 = new Pioche(banque.neufPoints);
  piocheDecisif = new Pioche(banque.decisif);
  piocheFils = new Pioche(banque.faceAFace);
}
// Manche 1 : une question de la valeur annoncée (1, 2 ou 3 points), sinon n'importe laquelle
const deValeur = (v: number) => (q: { points?: number }) => !q.points || q.points === v;
const tirer1 = (v: number) => pioche1.tirer(deValeur(v)) || pioche1.tirer();
let cibleFaceAFace = Number(params.get('cible')) || CIBLE_PAR_DEFAUT;

// ---------- Diffusion de l'état ----------
const publique = (): EtatPublic => {
  const { qi, cycle, ...pub } = S;
  void qi; void cycle;
  return pub;
};
function publier() {
  transport?.publish('state', publique());
  if (S.phase !== 'accueil' && S.phase !== 'vainqueur') store.set(SAUVEGARDE, { t: Date.now(), S });
  rendre();
}

// ---------- Buzz ----------
let attenteBuzz: ((pid: string) => void) | null = null;
let premierBuzz: (() => void) | null = null;
let buzzRecus: Buzz[] = [];
let fenetre: ReturnType<typeof setTimeout> | null = null;

function onBuzz(d: { pid: string; q: number; tAppui: number | null }) {
  if (!S.buzzOuvert || d.q !== S.q) return;
  if (!S.eligibles.includes(d.pid) || S.bloques.includes(d.pid) || buzzRecus.some((b) => b.pid === d.pid)) return;
  buzzRecus.push({ pid: d.pid, tAppui: d.tAppui, arrivee: performance.now() });
  if (buzzRecus.length > 1) return;
  // Premier buzz reçu : Jean-Pierre s'arrête net, puis courte fenêtre de départage (téléphone plus lent qu'un autre)
  premierBuzz?.();
  sons.buzz();
  fenetre = setTimeout(() => {
    const pid = gagnantBuzz(buzzRecus);
    buzzRecus = [];
    if (pid) attenteBuzz?.(pid);
  }, FENETRE_DEPARTAGE_MS);
}

function ouvrirBuzz(): Promise<string> {
  buzzRecus = [];
  if (fenetre) clearTimeout(fenetre);
  S.buzzOuvert = true;
  return new Promise((resolve) => { attenteBuzz = (pid) => { attenteBuzz = null; resolve(pid); }; });
}
function fermerBuzz() { S.buzzOuvert = false; S.eligibles = []; attenteBuzz = null; premierBuzz = null; }

// ---------- Réponses ----------
let attenteReponse: ((texte: string) => void) | null = null;
let transcription = '';
function onVoix(d: { pid: string; q: number; texte: string }) {
  if (S.phase !== 'reponse' || d.pid !== S.repondant || d.q !== S.q) return;
  transcription = d.texte || '';
  rendreTranscription();
}
function onFinVoix(d: { pid: string; q: number; texte: string; erreur?: string }) {
  if (S.phase !== 'reponse' || d.pid !== S.repondant || d.q !== S.q) return;
  transcription = d.texte || transcription;
  if (d.erreur) journal(`Voix de ${nom(d.pid)} : ${d.erreur}`);
  attenteReponse?.(transcription);
}
function attendreReponse(): Promise<string> {
  transcription = '';
  return new Promise((resolve) => {
    const t = setTimeout(() => { attenteReponse = null; resolve(transcription); }, T(DUREE_REPONSE_MS) + MARGE_TRANSCRIPTION_MS);
    attenteReponse = (txt) => { clearTimeout(t); attenteReponse = null; resolve(txt); };
  });
}
// Micro ouvert pour pid ; renvoie le verdict
async function ecouter(pid: string, q: Question): Promise<{ ok: boolean; texte: string }> {
  qCourante = q;
  S.repondant = pid;
  S.finReponse = Math.round(performance.now() + T(DUREE_REPONSE_MS));
  S.phase = 'reponse'; publier();
  jp?.mettre('ecoute');
  rendreMots();
  const texte = await attendreReponse();
  const v = juger(texte, [q.reponse, ...(q.variantes || [])]);
  journal(`${nom(pid)} : « ${texte || '(rien)'} » → ${v.ok ? 'bonne réponse' : 'faux'}${v.proposition ? ` (proposition retenue : ${v.proposition})` : ''}`);
  return { ok: v.ok, texte };
}

// ---------- Choix sur le téléphone (thème, main) ----------
let attenteChoix: ((d: any) => void) | null = null;
function onChoix(d: any) { attenteChoix?.(d); }
function attendreChoix<R>(accepte: (d: any) => R | undefined, defaut: () => R): Promise<R> {
  return new Promise((resolve) => {
    const t = setTimeout(() => { attenteChoix = null; resolve(defaut()); }, T(ATTENTE_CHOIX_MS));
    attenteChoix = (d) => {
      const r = accepte(d);
      if (r === undefined) return;
      clearTimeout(t); attenteChoix = null; resolve(r);
    };
  });
}

// ---------- Lecture ----------
const nom = (pid: string | null) => S.joueurs.find((j) => j.pid === pid)?.nom || '?';
const joueur = (pid: string | null) => S.joueurs.find((j) => j.pid === pid);
const points = (v: number) => (v > 1 ? `${v} points` : '1 point');
let mots: string[] = [];
let decoupage: Decoupage = decouper('', PROFILS.neufPoints);
let diction: Profil = PROFILS.neufPoints;
let qCourante: Question | null = null;
let motsDits = 0;    // mots déjà affichés (ne recule jamais)
let posLecture = 0;  // prochain mot à prononcer (peut reculer pour reprendre une phrase après une erreur)

function preparer(texte: string, profil: Profil) {
  diction = profil;
  texteLu = texteVoixSuspense(texte);
  debit(profil.vitesse);
  decoupage = decouper(texte, profil);
  mots = decoupage.mots;
  motsDits = 0; posLecture = 0;
}
let texteLu = '';    // texte envoyé à la voix (avec le suspense écrit), même découpage en mots que l'affichage
const lire = () => voix.lire(mots, posLecture, (i) => { motsDits = Math.max(motsDits, i + 1); rendreMots(); }, decoupage.pauses, texteLu);

// Annonce variée (formule + ton) ; tirée à l'avance pour les trois valeurs possibles, afin d'être déjà générée
const annonces = new Map<string, string>();
function annonce(q: Question, v: number): string {
  const k = `${q.id}|${v}`;
  if (!annonces.has(k)) annonces.set(k, annonceVariee(v, q.theme, v === 3 && S.joueurs.every((j) => !j.qualifie)));
  return annonces.get(k)!;
}
const solutionTexte = (q: Question, intro = '') => `${intro} La réponse était : ${q.reponse}.`.trim();
// Préchargement économe (chaque phrase générée est payée) : la question suivante avec l'annonce de sa valeur
// probable, et « Oui ! … » + le contexte. La solution est préparée pendant les secondes d'attente après la lecture.
function prechargerQuestion(q: Question | undefined) {
  if (!q) return;
  precharger(annonce(q, valeurQuestion(S.joueurs, S.cible, S.cycle)), texteVoixSuspense(q.texte), `Oui ! ${q.reponse}.`, q.contexte);
}

// ---------- « Passer », comme une cinématique ----------
// Accueil, règles de manche et annonces de fin de manche : la console (touche Espace) ou le téléphone de l'hôte
// peuvent les passer. La lecture des questions, elle, ne se passe jamais.
let passe = false;
async function passable(...phrases: string[]) {
  passe = false;
  debit(PROFILS.neufPoints.vitesse);
  S.passable = true; publier();
  for (const p of phrases) { if (passe) break; await voix.dire(p); }
  S.passable = false; publier();
}
function passer() {
  if (!S.passable) return;
  passe = true;
  voix.stop();
}

// ---------- Partie ----------
async function partie(depuis: 1 | 2 | 3 = 1, reprise = false) {
  sons.deverrouiller();
  if (!reprise) {
    S.phase = 'annonce'; publier();
    sons.jouer('generique');
    await passable('Bonsoir et bienvenue dans La Confiture !');
  }
  // 4 joueurs ou plus : Neuf points gagnants. 3 : directement le Quatre à la suite. 2 : directement le Face-à-face.
  let ordre = enJeu(S.joueurs).map((j) => j.pid);
  if (depuis <= 1 && enJeu(S.joueurs).length >= 4) ordre = await manche1(reprise && depuis === 1);
  if (depuis <= 2 && ordre.length >= 3) ordre = await manche2(ordre);
  await manche3(ordre.slice(0, 2));
}

// Fin de manche : les qualifiés dans l'ordre, les autres sont éliminés et les scores repartent à zéro.
async function finDeManche(texte: string): Promise<string[]> {
  fermerBuzz();
  S.phase = 'fin'; S.repondant = null; S.verdict = null; publier();
  const qualifies = S.joueurs.filter((j) => j.qualifie).sort((a, b) => (a.rangQualif || 0) - (b.rangQualif || 0)).map((j) => j.pid);
  await passable(`${texte} ${qualifies.map(nom).join(', ')}. Bravo !`);
  nouvelleManche(S.joueurs);
  publier();
  return qualifies;
}

// ---------- Manche 1 : Neuf points gagnants ----------
async function manche1(reprise = false): Promise<string[]> {
  S.manche = 1;
  S.cible = cibleQualifies(enJeu(S.joueurs).length);
  S.vocab = pioche1.reponses();
  const regles = `Première manche : neuf points gagnants. Les ${S.cible} premiers à neuf points passent à la manche suivante.`;
  precharger(regles);
  prechargerQuestion(pioche1.voir(deValeur(valeurQuestion(S.joueurs, S.cible, S.cycle))));
  if (!reprise) {
    S.phase = 'annonce'; publier();
    await passable(regles);
  }
  while (!mancheFinie(S.joueurs, S.cible) && pioche1.taille) {
    S.valeur = valeurQuestion(S.joueurs, S.cible, S.cycle);
    const q = tirer1(S.valeur)!;
    S.qi++;
    if (S.joueurs.every((j) => !j.qualifie)) S.cycle++;
    prechargerQuestion(pioche1.voir(deValeur(valeurQuestion(S.joueurs, S.cible, S.cycle)))); // la suivante probable
    await jouerQuestion(q, annonce(q, S.valeur), PROFILS.neufPoints, () => enLice(S.joueurs).map((j) => j.pid), async (pid) => {
      const qualifie = bonneReponse(S.joueurs, pid, S.valeur);
      publier();
      if (qualifie) { sons.jouer('neuf'); await voix.dire(`${nom(pid)} est qualifié pour la manche suivante !`); }
      else {
        setTimeout(() => sons.jouer('point'), 600);
        const j = joueur(pid);
        if (j && j.score >= 6 && j.score < POINTS_QUALIF) await voix.dire(`Attention, ${j.nom} est à ${j.score}.`);
      }
    });
    await sleep(T(900));
  }
  if (!mancheFinie(S.joueurs, S.cible)) completerQualifies(S.joueurs, S.cible);
  return finDeManche('Fin de la première manche. Sont qualifiés :');
}

// Question au buzzer (manche 1 et jeu décisif). eligibles() : qui peut buzzer ; surBonne : suite d'une bonne réponse ;
// surFausse : suite d'une mauvaise réponse, renvoie true pour arrêter la question (mort subite).
async function jouerQuestion(q: Question, annonce: string, profil: Profil, eligibles: () => string[], surBonne: (pid: string) => Promise<void>,
  surFausse?: (pid: string) => Promise<boolean>) {
  S.q++;
  marquerVue(q.id);
  S.theme = q.theme; S.bloques = []; S.verdict = null; S.repondant = null; S.finReponse = null;
  preparer(q.texte, profil);
  S.phase = 'annonce'; publier(); rendreQuestion(q);
  if (annonce) { debit(PROFILS.neufPoints.vitesse); await voix.dire(annonce); debit(profil.vitesse); }
  await sleep(T(profil.pauseApresAnnonce));
  const libres = () => eligibles().filter((p) => !S.bloques.includes(p));
  for (;;) {
    // Lecture (ou reprise de la lecture) pendant que les buzzers sont ouverts
    S.eligibles = libres();
    const buzz = ouvrirBuzz();
    S.phase = 'lecture'; publier();
    let pid: string | null = null;
    if (posLecture < mots.length) {
      premierBuzz = () => voix.stop();
      const l = await lire();
      posLecture = l.arret;
      motsDits = Math.max(motsDits, l.arret);
      // Lecture interrompue : un buzz est arrivé, on attend la fin de la fenêtre de départage
      if (!l.fini) pid = await buzz;
    }
    if (!pid) {
      // Question lue en entier : quelques secondes pour buzzer
      S.phase = 'attente'; publier();
      precharger(solutionTexte(q, 'Personne ?'));
      premierBuzz = null;
      pid = await Promise.race([buzz, sleep(T(ATTENTE_APRES_LECTURE_MS)).then(() => null)]);
      if (!pid) { fermerBuzz(); await solution(q, 'Personne ?'); return; }
    }
    // Un joueur a la main : micro ouvert 8 s sur son téléphone
    fermerBuzz();
    const v = await ecouter(pid, q);
    S.verdict = { pid, ok: v.ok, texte: v.texte };
    S.phase = 'verdict';
    if (v.ok) {
      publier(); rendreQuestion(q, true);
      sons.bon();
      jp?.reagir('bonne'); // en superposition, sans attendre
      await voix.dire(`Oui ! ${q.reponse}.`);
      if (q.contexte) await voix.dire(q.contexte);
      await surBonne(pid);
      return;
    }
    S.bloques.push(pid);
    publier();
    sons.faux();
    jp?.reagir('mauvaise');
    await voix.dire(v.texte.trim() ? prochaineFausse : 'Temps écoulé.');
    if (v.texte.trim()) { prochaineFausse = reponseFausse(); precharger(prochaineFausse); }
    S.repondant = null; S.verdict = null;
    if (surFausse && (await surFausse(pid))) return;
    posLecture = pointDeReprise(decoupage, posLecture, diction); // Jean-Pierre reprend sa phrase
    if (!libres().length) { await solution(q); return; }
  }
}

async function solution(q: Question, intro = '') {
  S.phase = 'solution'; S.repondant = null; publier();
  sons.jouer('temps');
  rendreQuestion(q, true);
  debit(PROFILS.neufPoints.vitesse);
  await voix.dire(solutionTexte(q, intro));
  if (q.contexte) await voix.dire(q.contexte);
}

// ---------- Manche 2 : Quatre à la suite ----------
async function manche2(ordre: string[]): Promise<string[]> {
  S.manche = 2;
  sons.jouer('manche');
  const themes = tirerThemes(banque.themes, nbThemes(ordre.length));
  S.m2 = { themes: themes.map((t, i) => ({ nom: t.nom, mystere: i === themes.length - 1, pris: null })), choisit: null, joueur: null, serie: 0, finTour: null, dernier: null, solution: null };
  S.vocab = shuffle(themes.flatMap((t) => t.questions.flatMap((q) => [q.reponse, ...(q.variantes || [])]))).slice(0, 400);
  S.theme = ''; mots = []; rendreMots();
  S.phase = 'annonce'; publier();
  await passable('Deuxième manche : quatre à la suite.', 'Chacun choisit son thème et a quarante secondes pour enchaîner quatre bonnes réponses. Une erreur, et la série repart de zéro.');
  for (const pid of ordre) {
    const m2 = S.m2!;
    // Choix du thème sur le téléphone du joueur (au hasard s'il ne choisit pas à temps)
    m2.choisit = pid; m2.joueur = null;
    S.phase = 'choix'; publier();
    const dire = voix.dire(`${nom(pid)}, choisissez votre thème.`);
    const libres = () => m2.themes.map((t, i) => (t.pris ? -1 : i)).filter((i) => i >= 0);
    const i = await attendreChoix<number>(
      (d) => (d?.type === 'theme' && d.pid === pid && libres().includes(d.i) ? d.i : undefined),
      () => shuffle(libres())[0],
    );
    await dire;
    m2.themes[i].pris = pid; m2.choisit = null;
    journal(`${nom(pid)} choisit ${m2.themes[i].nom}${m2.themes[i].mystere ? ' (thème mystère)' : ''}`);
    marquerVue(themes[i].id);
    await tourQuatre(pid, themes[i], m2.themes[i].mystere);
  }
  S.m2!.joueur = null;
  // Les deux meilleures séries vont au face-à-face ; égalité pour une place : jeu décisif
  const c = classer(ordre.map((pid) => ({ pid, score: joueur(pid)!.score })), FINALISTES);
  let qualifies = c.qualifies;
  if (c.departage.length) qualifies = [...qualifies, ...(await departage(c.departage, c.restantes))];
  qualifies.forEach((pid, k) => { const j = joueur(pid)!; j.qualifie = true; j.rangQualif = k + 1; });
  return finDeManche('Fin du quatre à la suite. En face-à-face :');
}

async function tourQuatre(pid: string, t: Theme, mystere: boolean) {
  const m2 = S.m2!;
  const j = joueur(pid)!;
  const theme = t.nom;
  const dispo = [...t.questions]; // triées de la plus facile à la plus dure
  m2.joueur = pid; m2.serie = 0; m2.dernier = null; m2.solution = null; m2.finTour = null;
  S.theme = theme; mots = []; rendreMots();
  S.phase = 'annonce'; publier();
  debit(PROFILS.neufPoints.vitesse);
  await voix.dire(`${mystere ? `Thème mystère : ${theme}` : theme}. Top !`);
  let meilleur = 0, finie = false;
  m2.finTour = Math.round(performance.now() + T(DUREE_TOUR_MS));
  const minuteur = setTimeout(() => { finie = true; voix.stop(); }, T(DUREE_TOUR_MS));
  while (!finie && dispo.length) {
    const q = prochaineQuestion(dispo, m2.serie)!;
    dispo.splice(dispo.indexOf(q), 1);
    marquerVue(q.id);
    // Les deux suites possibles (bonne réponse : plus dure ; erreur : on repart du niveau 1)
    for (const s of [m2.serie + 1, 0]) { const n = prochaineQuestion(dispo, s); if (n) precharger(texteVoixSuspense(n.texte)); }
    S.q++; S.repondant = null; S.verdict = null;
    preparer(q.texte, PROFILS.quatreALaSuite);
    S.phase = 'lecture'; publier(); rendreQuestion(q);
    const l = await lire();
    if (!l.fini || finie) break; // temps écoulé pendant la lecture
    const v = await ecouter(pid, q);
    // Pas de validation orale : l'écran montre le verdict et la question suivante part tout de suite
    const r = apresReponse(m2.serie, meilleur, v.ok);
    m2.serie = r.serie; meilleur = r.meilleur; j.score = meilleur;
    m2.dernier = v.ok ? 'bon' : 'faux';
    m2.solution = v.ok ? null : q.reponse;
    S.repondant = null;
    S.phase = 'verdict'; publier();
    sons.jouer(v.ok ? (r.fini ? 'quatre' : 'enchaine') : 'serie0');
    if (r.fini) break;
    await sleep(T(250));
  }
  clearTimeout(minuteur);
  m2.finTour = null;
  S.phase = 'verdict'; publier();
  if (m2.serie >= SERIE_MAX) jp?.reagir('bonne');
  else sons.jouer('temps');
  debit(PROFILS.neufPoints.vitesse);
  await voix.dire(meilleur >= SERIE_MAX ? `Quatre à la suite ! Bravo ${j.nom} !` : `${j.nom}, ${meilleur} à la suite.`);
}

// Jeu décisif (choix de j) : mort subite au buzzer entre les joueurs à égalité, les autres buzzers sont inactifs. Le
// premier qui buzze et répond juste prend la place. S'il se trompe, il sort du jeu décisif ; à deux, l'autre gagne.
// Personne ne trouve : nouvelle question.
async function departage(joueurs: string[], places: number): Promise<string[]> {
  const restants = [...joueurs];
  const gagnants: string[] = [];
  S.departage = { joueurs: [...joueurs], points: Object.fromEntries(joueurs.map((p) => [p, 0])), places };
  S.phase = 'annonce'; publier();
  await passable(`Égalité ! Jeu décisif entre ${joueurs.map(nom).join(', ')}.`, 'Une question, le premier qui buzze et trouve prend la place. Une erreur, et vous sortez.');
  const prendPlace = async (pid: string) => {
    gagnants.push(pid); restants.splice(restants.indexOf(pid), 1); places--;
    S.departage!.points[pid] = 1;
    publier();
    sons.qualif();
    await voix.dire(`${nom(pid)} va au face-à-face !`);
  };
  while (places > 0 && restants.length > places) {
    if (!piocheDecisif.taille) piocheDecisif = new Pioche(banque.decisif);
    const q = piocheDecisif.tirer()!;
    marquerVue(q.id);
    S.valeur = 1;
    await jouerQuestion(q, `Jeu décisif. ${q.theme}.`, PROFILS.neufPoints, () => restants, prendPlace, async (pid) => {
      restants.splice(restants.indexOf(pid), 1);
      S.departage!.joueurs = S.departage!.joueurs.filter((p) => p !== pid);
      publier();
      return true; // on ne laisse pas les autres répondre sur la même question
    });
    await sleep(T(700));
  }
  if (places > 0) gagnants.push(...restants.slice(0, places));
  S.departage = null;
  return gagnants;
}

// ---------- Manche 3 : Face-à-face ----------
async function manche3(finalistes: string[]) {
  S.manche = 3;
  sons.jouer('manche');
  S.m3 = { cible: cibleFaceAFace, finalistes, main: null, propose: null, ecoule: 0, total: DUREE_SABLIER_MS };
  S.vocab = piocheFils.reponses();
  S.theme = ''; mots = []; rendreMots();
  S.phase = 'annonce'; publier();
  await passable(`Face-à-face entre ${finalistes.map(nom).join(' et ')} !`, `J'égrène les indices, du plus difficile au plus simple. Plus vous répondez tôt, plus ça rapporte. Le premier à ${cibleFaceAFace} points l'emporte.`);
  const gagnant = () => finalistes.find((p) => joueur(p)!.score >= cibleFaceAFace);
  for (let n = 0; !gagnant() && piocheFils.taille; n++) {
    const m3 = S.m3!;
    // Prendre ou laisser la main
    const prop = aQuiProposer(finalistes, n);
    m3.propose = prop; m3.main = null;
    S.phase = 'main'; publier();
    debit(PROFILS.neufPoints.vitesse);
    const dire = voix.dire(`${nom(prop)}, vous prenez la main ?`);
    const prendre = await attendreChoix<boolean>((d) => (d?.type === 'main' && d.pid === prop ? !!d.prendre : undefined), () => true);
    await dire;
    m3.main = prendre ? prop : adversaire(finalistes, prop);
    m3.propose = null;
    journal(`${nom(prop)} ${prendre ? 'prend' : 'laisse'} la main`);
    const q = piocheFils.tirer()!;
    marquerVue(q.id);
    const suivant = piocheFils.voir();
    if (suivant) precharger(texteVoixSuspense(suivant.texte), `Oui ! ${suivant.reponse}.`);
    await jouerFil(q);
    await sleep(T(900));
  }
  // Fin : le premier à la cible, sinon (banque épuisée) le meilleur score
  const v = gagnant() || [...finalistes].sort((a, b) => joueur(b)!.score - joueur(a)!.score)[0];
  S.vainqueur = v;
  S.phase = 'vainqueur'; publier();
  store.del(SAUVEGARDE);
  sons.jouer('vainqueur');
  jp?.reagir('bonne');
  await passable(`${nom(v)} remporte La Confiture ! Bravo !`);
}

// Un fil d'indices : le sablier tourne pendant la lecture et s'arrête pendant les réponses.
async function jouerFil(q: Question) {
  const m3 = S.m3!;
  S.q++; S.bloques = []; S.verdict = null; S.repondant = null; S.finReponse = null;
  S.theme = '';
  preparer((q.indices || [q.texte]).join(' '), PROFILS.faceAFace);
  rendreQuestion(q);
  m3.ecoule = 0;
  S.phase = 'annonce'; publier();
  debit(PROFILS.neufPoints.vitesse);
  await voix.dire('Top !');
  debit(diction.vitesse);
  for (;;) {
    // Sablier et lecture ; un seul joueur peut buzzer selon la zone (la main : 4 et 2 points, l'autre : 3 et 1)
    const base = m3.ecoule, t0 = performance.now();
    let palier = zone(m3.ecoule)?.points;
    sons.jouer('sablier');
    let fini = false, pid: string | null = null;
    const qui = () => quiPeutBuzzer(m3.finalistes, m3.main, m3.ecoule);
    S.eligibles = [qui()].filter(Boolean) as string[];
    const buzz = ouvrirBuzz();
    S.phase = posLecture < mots.length ? 'lecture' : 'attente'; publier();
    const finSablier = new Promise<null>((resolve) => {
      const tic = setInterval(() => {
        if (fini) { clearInterval(tic); return; }
        m3.ecoule = Math.min(DUREE_SABLIER_MS, base + (performance.now() - t0) * ACCEL);
        const z = zone(m3.ecoule)?.points;
        if (z !== palier) { if (palier !== undefined && z) sons.jouer('palier'); palier = z; }
        const e = [qui()].filter(Boolean) as string[];
        if (e.join() !== S.eligibles.join()) { S.eligibles = e; publier(); }
        rendreSablier();
        if (m3.ecoule >= DUREE_SABLIER_MS) { clearInterval(tic); fini = true; voix.stop(); resolve(null); }
      }, 50);
      premierBuzz = () => { fini = true; clearInterval(tic); voix.stop(); sons.arreter('sablier'); };
    });
    const lecture = posLecture < mots.length ? lire().then((l) => { posLecture = l.arret; motsDits = Math.max(motsDits, l.arret); if (l.fini && !fini) { S.phase = 'attente'; publier(); } }) : Promise.resolve();
    pid = await Promise.race([buzz, finSablier]);
    fini = true;
    sons.arreter('sablier');
    await lecture;
    fermerBuzz();
    if (!pid) { await solution(q, 'Temps écoulé !'); return; }
    const valeur = zone(m3.ecoule)?.points || 1;
    const v = await ecouter(pid, q);
    S.verdict = { pid, ok: v.ok, texte: v.texte };
    S.phase = 'verdict';
    if (v.ok) {
      const j = joueur(pid)!;
      j.score += valeur;
      publier(); rendreQuestion(q, true);
      sons.bon();
      setTimeout(() => sons.jouer('point'), 600);
      jp?.reagir('bonne');
      debit(PROFILS.neufPoints.vitesse);
      await voix.dire(`Oui ! ${q.reponse}. ${points(valeur)} pour ${j.nom}.`);
      return;
    }
    // Mauvaise réponse : la main passe à l'adversaire, la lecture et le sablier reprennent
    m3.main = adversaire(m3.finalistes, pid);
    publier();
    sons.faux();
    jp?.reagir('mauvaise');
    debit(PROFILS.neufPoints.vitesse);
    await voix.dire(v.texte.trim() ? 'Non !' : 'Temps écoulé.');
    debit(diction.vitesse);
    S.repondant = null; S.verdict = null;
    posLecture = pointDeReprise(decoupage, posLecture, diction);
  }
}

// ---------- Affichage ----------
function rendre() {
  document.body.dataset.phase = S.phase;
  document.body.dataset.manche = String(S.manche);
  $('#code').textContent = S.code;
  const titre = S.phase === 'accueil' ? ''
    : S.manche === 1 ? 'Manche 1 · Neuf points gagnants'
      : S.manche === 2 ? 'Manche 2 · Quatre à la suite'
        : `Face-à-face · ${S.m3?.cible ?? cibleFaceAFace} points`;
  $('#manche-info').textContent = titre;
  $('#question').dataset.titre = S.phase === 'annonce' ? titre.replace(/^Manche \d · /, '') : '';
  const badge = $('#valeur');
  const joueurM2 = S.manche === 2 ? S.m2?.joueur || S.m2?.choisit : null;
  badge.textContent = S.departage ? 'Jeu décisif' : joueurM2 ? nom(joueurM2) : S.manche === 1 && S.q ? points(S.valeur) : '';
  badge.dataset.v = joueurM2 ? '' : String(S.valeur);
  $('#theme').textContent = S.theme;
  rendreJoueurs();
  rendreRepondant();
  rendreManche2();
  rendreSablier();
  $('#btn-lancer').toggleAttribute('disabled', S.joueurs.length < 2);
  $('#nb-joueurs').textContent = `${S.joueurs.length} / ${MAX_JOUEURS} joueurs`;
  $('#passer').hidden = !S.passable;
  $('#vainqueur').textContent = S.vainqueur ? `${nom(S.vainqueur)} remporte La Confiture !` : '';
}

function rendreJoueurs() {
  const tri = S.phase === 'accueil' ? S.joueurs
    : [...S.joueurs].sort((a, b) => Number(a.elimine) - Number(b.elimine) || Number(b.qualifie) - Number(a.qualifie) || b.score - a.score);
  $('#joueurs').innerHTML = tri.map((j) => {
    const tag = j.elimine ? 'Éliminé' : j.pid === S.vainqueur ? 'Vainqueur' : j.qualifie ? 'Qualifié'
      : S.m3?.main === j.pid && S.phase !== 'fin' ? 'Main'
        : S.departage?.joueurs.includes(j.pid) ? `Jeu décisif · ${S.departage.points[j.pid] || 0}`
          : S.phase === 'accueil' && j.pid === S.hote ? 'Hôte' : '';
    const actif = S.repondant === j.pid || S.m2?.joueur === j.pid || (S.phase === 'choix' && S.m2?.choisit === j.pid);
    return `
    <li class="joueur ${j.qualifie ? 'qualifie' : ''} ${j.elimine ? 'elimine' : ''} ${S.bloques.includes(j.pid) ? 'bloque' : ''} ${actif ? 'main' : ''} ${j.connecte ? '' : 'absent'}" style="--c:${j.couleur}">
      <span class="av">${esc(initiales(j.nom))}</span>
      <span class="nom">${esc(j.nom)}</span>
      ${S.phase === 'accueil' || j.elimine ? '' : `<span class="score">${j.score}</span>`}
      ${tag ? `<span class="tag">${tag}</span>` : ''}
    </li>`;
  }).join('');
}

function rendreQuestion(q: Question, complete = false) {
  if (complete) motsDits = posLecture = mots.length;
  rendreMots();
  $('#reponse').textContent = complete ? q.reponse : '';
  $('#reponse').classList.toggle('visible', complete);
}

function rendreMots() {
  // Face-à-face : les indices sont lus, jamais affichés
  if (S.manche === 3 && S.m3) { $('#question').innerHTML = ''; return; }
  $('#question').innerHTML = mots.map((m, i) => `<span class="${i < motsDits ? 'dit' : 'a-dire'}">${esc(m)}</span>`).join(' ')
    + ((S.phase === 'reponse' || S.phase === 'verdict') && motsDits < mots.length ? '<span class="coupe"> …</span>' : '');
}

// Quatre à la suite : thèmes, série (4 pastilles), chrono du tour, verdict visuel
let chronoTour: ReturnType<typeof setInterval> | null = null;
function rendreManche2() {
  const m2 = S.m2;
  const box = $('#manche2');
  box.hidden = !(S.manche === 2 && m2);
  if (!m2 || S.manche !== 2) return;
  $('#themes').innerHTML = m2.themes.map((t) => `<li class="${t.pris ? 'pris' : ''}">${t.mystere && !t.pris ? 'Thème mystère' : esc(t.nom)}${t.pris ? ` · ${esc(nom(t.pris))}` : ''}</li>`).join('');
  $('#themes').hidden = S.phase !== 'choix';
  $('#serie').hidden = !m2.joueur;
  $('#serie').dataset.dernier = S.phase === 'verdict' ? m2.dernier || '' : '';
  $('#serie').innerHTML = Array.from({ length: SERIE_MAX }, (_, i) =>
    `<span class="${i < m2.serie ? 'allumee' : i === m2.serie ? 'courante' : ''}">${i < m2.serie ? '✓' : i + 1}</span>`).join('<i></i>');
  $('#solution2').textContent = S.phase === 'verdict' && m2.solution ? m2.solution : '';
  if (chronoTour) clearInterval(chronoTour);
  const fin = m2.finTour;
  $('#chrono-tour').hidden = !fin;
  if (fin) {
    const total = T(DUREE_TOUR_MS);
    const maj = () => {
      const reste = Math.max(0, fin - performance.now());
      ($('#chrono-tour').firstElementChild as HTMLElement).style.width = (reste / total) * 100 + '%';
      $('#chrono-tour').dataset.s = String(Math.ceil((reste * ACCEL) / 1000));
      if (!reste && chronoTour) clearInterval(chronoTour);
    };
    maj();
    chronoTour = setInterval(maj, 100);
  }
}

// Face-à-face : le sablier et la valeur qui baisse
function rendreSablier() {
  const m3 = S.m3;
  const box = $('#sablier');
  box.hidden = !(S.manche === 3 && m3 && ['main', 'lecture', 'attente', 'reponse', 'verdict', 'solution'].includes(S.phase));
  if (!m3 || box.hidden) return;
  const reste = Math.max(0, m3.total - m3.ecoule);
  box.style.setProperty('--r', String(reste / m3.total));
  $('#sablier-points').textContent = String(zone(m3.ecoule)?.points ?? 0);
  $('#sablier-main').textContent = m3.main ? `Main : ${nom(m3.main)}` : '';
}

let chrono: ReturnType<typeof setInterval> | null = null;
function rendreRepondant() {
  const box = $('#repondant');
  const visible = S.phase === 'reponse' || (S.phase === 'verdict' && !S.m2?.joueur);
  if (!visible) { box.hidden = true; if (chrono) clearInterval(chrono); return; }
  box.hidden = false;
  const j = joueur(S.repondant || S.verdict?.pid || null);
  box.style.setProperty('--c', j?.couleur || '#fff');
  $('#repondant-nom').textContent = j?.nom || '';
  $('#repondant-av').textContent = j ? initiales(j.nom) : '';
  box.dataset.verdict = S.phase === 'verdict' ? (S.verdict?.ok ? 'bon' : 'faux') : '';
  rendreTranscription();
  if (S.phase === 'reponse' && S.finReponse) {
    const fin = S.finReponse, total = T(DUREE_REPONSE_MS);
    if (chrono) clearInterval(chrono);
    chrono = setInterval(() => {
      const reste = Math.max(0, fin - performance.now());
      $('#chrono').style.setProperty('--p', String(reste / total));
      $('#chrono').textContent = String(Math.ceil((reste * ACCEL) / 1000));
      if (!reste && chrono) clearInterval(chrono);
    }, 50);
  }
}
function rendreTranscription() {
  $('#transcription').textContent = transcription ? `« ${transcription} »` : S.phase === 'reponse' ? '…' : '';
}

function journal(txt: string) {
  const li = document.createElement('li');
  li.textContent = txt;
  $('#journal').prepend(li);
  console.info('[jeu]', txt);
}

// ---------- Joueurs ----------
function onHello(d: { pid: string; nom: string }) {
  if (!d?.pid) return;
  const nomPropre = String(d.nom || 'Joueur').trim().slice(0, 16) || 'Joueur';
  let j = S.joueurs.find((x) => x.pid === d.pid);
  if (!j) {
    if (S.phase !== 'accueil' || S.joueurs.length >= MAX_JOUEURS) { transport.publish('refus', { to: d.pid, raison: S.phase !== 'accueil' ? 'La partie a déjà commencé.' : 'La partie est complète (12 joueurs).' }); return; }
    const libre = COULEURS.find((c) => !S.joueurs.some((x) => x.couleur === c)) || COULEURS[0];
    j = { pid: d.pid, nom: nomPropre, couleur: libre, score: 0, qualifie: false, rangQualif: null, elimine: false, connecte: true };
    S.joueurs.push(j);
    S.hote ||= j.pid;
    journal(`${j.nom} rejoint la partie${S.hote === j.pid ? ' (hôte)' : ''}`);
  } else {
    j.connecte = true;
    if (S.phase === 'accueil') j.nom = nomPropre;
  }
  publier();
}

// ---------- Démarrage ----------
async function demarrer() {
  jp = new Presentateur($('#volt'));
  $('#passer').addEventListener('click', passer);
  document.addEventListener('keydown', (e) => { if (e.code === 'Space' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement)) { e.preventDefault(); passer(); } });
  const statut = (s: string, r?: string) => { $('#reseau').textContent = (STATUS_LABEL[s] || s) + (r ? ` (${r})` : ''); $('#reseau').dataset.s = s; };
  const sauve = store.get<{ t: number; S: Etat } | null>(SAUVEGARDE, null);
  if (sauve && Date.now() - sauve.t < 6 * 3600e3) {
    $('#reprendre').hidden = false;
    $('#reprendre').addEventListener('click', () => reprendre(sauve));
  }
  banque = await chargerBanque(params.has('demo'));
  nouvellesPioches();
  journal(banque.source === 'banque'
    ? `Banque : ${banque.neufPoints.length} questions, ${banque.themes.length} thèmes, ${banque.faceAFace.length} face-à-face`
    : 'Questions de démonstration');
  await connecter(statut);
  $('#voix-joueurs').addEventListener('change', (e) => { S.voix = (e.target as HTMLSelectElement).value as EtatPublic['voix']; publier(); });
  ($('#voix-joueurs') as HTMLSelectElement).value = S.voix;
  const cible = $('#cible-ff') as HTMLSelectElement;
  cible.value = String(cibleFaceAFace);
  cible.addEventListener('change', () => { cibleFaceAFace = Number(cible.value); });
  $('#btn-lancer').addEventListener('click', () => { $('#btn-lancer').setAttribute('disabled', ''); partie(); });
  precharger('Bonsoir et bienvenue dans La Confiture !', prochaineFausse, 'Temps écoulé.');
  $('#voix-volt').textContent = `Voix : ${voix.nomVoix}`;
  setTimeout(() => { $('#voix-volt').textContent = `Voix : ${voix.nomVoix}`; }, 1500);
  publier();
}

async function connecter(statut: (s: string, r?: string) => void) {
  transport?.close();
  transport = await createTransport({ code: S.code, clientId: 'console-' + uid(6), onStatus: statut });
  transport.on('hello', onHello);
  transport.on('tping', (d) => transport.publish('tpong', { to: d.pid, id: d.id, tc: performance.now() }));
  transport.on('buzz', onBuzz);
  transport.on('voix', onVoix);
  transport.on('fin_voix', onFinVoix);
  transport.on('choix', onChoix);
  transport.on('passer', (d) => { if (d?.pid && d.pid === S.hote) passer(); });
  afficherInvitation();
  if (!isLocalMode()) {
    try { S.pass = (await (await fetch('/api/game-pass?code=' + S.code)).json()).pass || null; } catch { S.pass = null; }
    try { if (!(await (await fetch('/api/speechmatics-token?check=1')).json()).configured) S.voix = 'texte'; } catch { S.voix = 'texte'; }
  }
}

function afficherInvitation() {
  const url = `${location.origin}/j/${S.code}${isLocalMode() ? '?local=1' : ''}`;
  $('#lien').innerHTML = isLocalMode()
    ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(url.replace(/^https?:\/\//, ''))}</a> · mode test local`
    : esc(url.replace(/^https?:\/\//, ''));
  try {
    const qr = window.qrcode(0, 'M');
    qr.addData(url); qr.make();
    $('#qr').innerHTML = qr.createSvgTag({ cellSize: 6, margin: 0, scalable: true });
  } catch { $('#qr').textContent = 'QR indisponible'; }
}

// Reprise après un rechargement : la manche 1 reprend à la question suivante ; les manches 2 et 3 recommencent
// (avec les mêmes joueurs en lice).
async function reprendre(sauve: { S: Etat }) {
  Object.assign(S, sauve.S, { buzzOuvert: false, eligibles: [], repondant: null, verdict: null, finReponse: null, bloques: [], passable: false, departage: null });
  S.joueurs.forEach((j: Joueur) => { j.connecte = false; j.elimine ||= false; });
  if (S.manche > 1) S.joueurs.forEach((j) => { j.score = 0; j.qualifie = false; j.rangQualif = null; });
  if (S.m3) cibleFaceAFace = S.m3.cible;
  $('#reprendre').hidden = true;
  await connecter((s, r) => { $('#reseau').textContent = (STATUS_LABEL[s] || s) + (r ? ` (${r})` : ''); });
  afficherInvitation();
  publier();
  journal(`Partie reprise (${NOMS_MANCHES[S.manche]})`);
  partie(S.manche, true);
}

// Accès pour les tests automatisés
(window as any).__ta = { S, volt, sons, passer, get question() { return qCourante; } };
demarrer();
