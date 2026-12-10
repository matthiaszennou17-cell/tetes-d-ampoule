// Écran principal (la « console ») : il fait autorité. Il tient l'état de la partie, arbitre les buzz, juge les
// réponses et fait parler Volt. Les téléphones envoient des événements et reçoivent l'état complet à chaque changement.
import '../styles/console.css';
import { createTransport, isLocalMode, gameCode, uid, store, shuffle, sleep, STATUS_LABEL, type Transport } from '../shared/reseau';
import { esc } from '../shared/texte';
import { QUESTIONS_MANCHE1 } from '../core/questions';
import { juger } from '../core/judge';
import {
  cibleQualifies, valeurQuestion, bonneReponse, mancheFinie, completerQualifies, buzzPossible,
  gagnantBuzz, FENETRE_DEPARTAGE_MS, MAX_JOUEURS, type Buzz,
} from '../core/regles';
import type { EtatPublic, Joueur, Question } from '../core/types';
import { Volt } from './volt';
import { decouper, pointDeReprise, texteVoixSuspense, PROFILS, type Decoupage } from '../voix/diction';
import { VoixJP } from '../voix/jean-pierre';
import { annonce as annonceVariee, reponseFausse } from '../voix/repliques';
import { Presentateur } from './presentateur';
import { sons } from './sons';

const params = new URLSearchParams(location.search);
const RAPIDE = params.has('rapide');                  // tests : tout va plus vite
const MUET = params.has('muet') || RAPIDE;
const T = (ms: number) => (RAPIDE ? Math.round(ms / 8) : ms);
const DUREE_REPONSE_MS = 8000;                        // micro ouvert au plus 8 s après le buzz
const MARGE_TRANSCRIPTION_MS = 6000;                  // temps de transcription et de réseau, non décompté au joueur
const ATTENTE_APRES_LECTURE_MS = 5000;                // temps laissé pour buzzer une fois la question lue
const COULEURS = ['#ffd23f', '#3bceac', '#ee4266', '#7b6cf6', '#ff8c42', '#4cc9f0', '#a7e05f', '#f78fb3', '#f5f5f5', '#c08552', '#00b894', '#e17055'];
const SAUVEGARDE = 'ta-partie';

const $ = (s: string) => document.querySelector(s) as HTMLElement;

type Etat = EtatPublic & { qi: number; cycle: number };
const S: Etat = {
  code: gameCode(), pass: null, manche: 1, phase: 'accueil', joueurs: [], cible: 3, q: 0, theme: '', valeur: 1,
  buzzOuvert: false, bloques: [], repondant: null, finReponse: null, vocab: [], voix: isLocalMode() ? 'texte' : 'speechmatics',
  verdict: null, hote: null, passable: false, qi: 0, cycle: 0,
};
let transport: Transport;
let jp: Presentateur | null = null; // Jean-Pierre, le présentateur (boucles vidéo)
const quandParle = (p: boolean) => jp?.mettre(p ? 'parle' : S.phase === 'reponse' ? 'ecoute' : 'attend');
const volt = new Volt({ muet: MUET, vitesse: RAPIDE ? 6 : 1, onParle: quandParle });
// Voix ElevenLabs de Jean-Pierre en ligne (ou forcée par ?voix=eleven) ; voix du navigateur en mode test local,
// muet, ou si ElevenLabs ne répond pas
const voix: VoixJP | Volt = params.get('voix') === 'eleven' || !(MUET || isLocalMode()) ? new VoixJP(volt, quandParle) : volt;
const precharger = (...t: (string | undefined)[]) => { if (voix instanceof VoixJP) voix.precharger(...t); };
if (voix instanceof VoixJP) voix.vitesse = PROFILS.neufPoints.vitesse; // manche 1 ; à régler à chaque manche
let questions: Question[] = shuffle(QUESTIONS_MANCHE1);

// ---------- Diffusion de l'état ----------
const publique = (): EtatPublic => {
  const { qi, cycle, ...pub } = S;
  void qi; void cycle;
  return pub;
};
function publier() {
  transport?.publish('state', publique());
  if (S.phase !== 'accueil' && S.phase !== 'fin') store.set(SAUVEGARDE, { t: Date.now(), S, ids: questions.map((q) => q.id) });
  rendre();
}

// ---------- Buzz ----------
let attenteBuzz: ((pid: string) => void) | null = null;
let premierBuzz: (() => void) | null = null;
let buzzRecus: Buzz[] = [];
let fenetre: ReturnType<typeof setTimeout> | null = null;

function onBuzz(d: { pid: string; q: number; tAppui: number | null }) {
  if (!S.buzzOuvert || d.q !== S.q) return;
  const j = S.joueurs.find((x) => x.pid === d.pid);
  if (!j || j.qualifie || S.bloques.includes(d.pid) || buzzRecus.some((b) => b.pid === d.pid)) return;
  buzzRecus.push({ pid: d.pid, tAppui: d.tAppui, arrivee: performance.now() });
  if (buzzRecus.length > 1) return;
  // Premier buzz reçu : Volt s'arrête net, puis courte fenêtre de départage (téléphone plus lent qu'un autre)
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
function fermerBuzz() { S.buzzOuvert = false; attenteBuzz = null; premierBuzz = null; }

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

// ---------- Déroulé de la manche ----------
const nom = (pid: string | null) => S.joueurs.find((j) => j.pid === pid)?.nom || '?';
const points = (v: number) => (v > 1 ? `${v} points` : '1 point');
const DICTION = PROFILS.neufPoints;
let mots: string[] = [];
let decoupage: Decoupage = decouper('', DICTION);
let motsDits = 0;    // mots déjà affichés (ne recule jamais)
let posLecture = 0;  // prochain mot à prononcer (peut reculer pour reprendre une phrase après une erreur)

// Annonce variée (formule + ton) ; tirée à l'avance pour les trois valeurs possibles, afin d'être déjà générée
const annonces = new Map<string, string>();
function annonce(q: Question, v: number): string {
  const k = `${q.id}|${v}`;
  if (!annonces.has(k)) annonces.set(k, annonceVariee(v, q.theme, v === 3 && S.joueurs.every((j) => !j.qualifie)));
  return annonces.get(k)!;
}
let prochaineFausse = reponseFausse();
const solutionTexte = (q: Question, intro = '') => `${intro} La réponse était : ${q.reponse}.`.trim();
// Préchargement économe (chaque phrase générée est payée) : la question suivante avec l'annonce de sa valeur
// probable, et « Oui ! … » + le contexte. La solution est préparée pendant les secondes d'attente après la lecture.
function prechargerQuestion(q: Question | undefined) {
  if (!q) return;
  precharger(annonce(q, valeurQuestion(S.joueurs, S.cible, S.cycle)), texteVoixSuspense(q.texte), `Oui ! ${q.reponse}.`, q.contexte);
}

// ---------- « Passer », comme une cinématique ----------
// Accueil, règles de manche et annonce des qualifiés : la console (touche Espace) ou le téléphone de l'hôte peuvent
// les passer. La lecture des questions, elle, ne se passe jamais.
let passe = false;
async function passable(...phrases: string[]) {
  passe = false;
  S.passable = true; publier();
  for (const p of phrases) { if (passe) break; await voix.dire(p); }
  S.passable = false; publier();
}
function passer() {
  if (!S.passable) return;
  passe = true;
  voix.stop();
}

async function manche1(reprise = false) {
  sons.deverrouiller();
  S.cible = cibleQualifies(S.joueurs.length);
  S.vocab = shuffle(questions.flatMap((q) => [q.reponse, ...(q.variantes || [])])).slice(0, 400);
  const regles = `Première manche : neuf points gagnants. Les ${S.cible} premiers à neuf points passent à la manche suivante.`;
  precharger('Bonsoir et bienvenue !', regles);
  prechargerQuestion(questions[S.qi]);
  if (!reprise) {
    S.phase = 'annonce'; publier();
    await passable('Bonsoir et bienvenue !', regles);
  }
  while (!mancheFinie(S.joueurs, S.cible) && S.qi < questions.length) {
    const q = questions[S.qi++];
    S.q++;
    S.valeur = valeurQuestion(S.joueurs, S.cible, S.cycle);
    if (S.joueurs.every((j) => !j.qualifie)) S.cycle++;
    S.theme = q.theme; S.bloques = []; S.verdict = null; S.repondant = null; S.finReponse = null;
    decoupage = decouper(q.texte, DICTION);
    mots = decoupage.mots;
    motsDits = 0; posLecture = 0;
    S.phase = 'annonce'; publier(); rendreQuestion(q);
    prechargerQuestion(questions[S.qi]); // la suivante, pendant que celle-ci se joue
    await voix.dire(annonce(q, S.valeur));
    await sleep(T(DICTION.pauseApresAnnonce));
    await jouerQuestion(q);
    await sleep(T(900));
  }
  if (!mancheFinie(S.joueurs, S.cible)) completerQualifies(S.joueurs, S.cible);
  fermerBuzz();
  S.phase = 'fin'; S.repondant = null; publier();
  store.del(SAUVEGARDE);
  const qualifies = S.joueurs.filter((j) => j.qualifie).sort((a, b) => (a.rangQualif || 0) - (b.rangQualif || 0));
  await passable(`Fin de la première manche. Sont qualifiés : ${qualifies.map((j) => j.nom).join(', ')}. Bravo !`);
}

async function jouerQuestion(q: Question) {
  const acceptees = [q.reponse, ...(q.variantes || [])];
  for (;;) {
    // Lecture (ou reprise de la lecture) pendant que les buzzers sont ouverts
    const buzz = ouvrirBuzz();
    S.phase = 'lecture'; publier();
    let pid: string | null = null;
    if (posLecture < mots.length) {
      premierBuzz = () => voix.stop();
      const l = await voix.lire(mots, posLecture, (i) => { motsDits = Math.max(motsDits, i + 1); rendreMots(); }, decoupage.pauses, texteVoixSuspense(q.texte));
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
    S.repondant = pid;
    S.finReponse = Math.round(performance.now() + T(DUREE_REPONSE_MS));
    S.phase = 'reponse'; publier();
    jp?.mettre('ecoute');
    rendreMots();
    const texte = await attendreReponse();
    const v = juger(texte, acceptees);
    journal(`${nom(pid)} : « ${texte || '(rien)'} » → ${v.ok ? 'bonne réponse' : 'faux'}${v.proposition ? ` (proposition retenue : ${v.proposition})` : ''}`);
    S.verdict = { pid, ok: v.ok, texte };
    S.phase = 'verdict';
    if (v.ok) {
      const qualifie = bonneReponse(S.joueurs, pid, S.valeur);
      publier(); rendreQuestion(q, true);
      sons.bon();
      jp?.reagir('bonne'); // en superposition, sans attendre
      await voix.dire(`Oui ! ${q.reponse}.`);
      if (q.contexte) await voix.dire(q.contexte);
      if (qualifie) { sons.qualif(); await voix.dire(`${nom(pid)} est qualifié pour la manche suivante !`); }
      else await rappelScore(pid);
      return;
    }
    S.bloques.push(pid);
    publier();
    sons.faux();
    jp?.reagir('mauvaise');
    await voix.dire(texte.trim() ? prochaineFausse : 'Temps écoulé.');
    if (texte.trim()) { prochaineFausse = reponseFausse(); precharger(prochaineFausse); }
    S.repondant = null; S.verdict = null;
    posLecture = pointDeReprise(decoupage, posLecture, DICTION); // Jean-Pierre reprend le début de sa phrase
    if (!buzzPossible(S.joueurs, S.bloques)) { await solution(q); return; }
  }
}

async function rappelScore(pid: string) {
  const j = S.joueurs.find((x) => x.pid === pid);
  if (j && j.score >= 6 && j.score < 9) await voix.dire(`Attention, ${j.nom} est à ${j.score}.`);
}

async function solution(q: Question, intro = '') {
  S.phase = 'solution'; S.repondant = null; publier();
  rendreQuestion(q, true);
  await voix.dire(solutionTexte(q, intro));
  if (q.contexte) await voix.dire(q.contexte);
}

// ---------- Affichage ----------
function rendre() {
  document.body.dataset.phase = S.phase;
  $('#code').textContent = S.code;
  $('#manche-info').textContent = S.phase === 'accueil' ? '' : `Manche 1 · Neuf points gagnants · ${S.cible} qualifiés`;
  const badge = $('#valeur');
  badge.textContent = S.q ? points(S.valeur) : '';
  badge.dataset.v = String(S.valeur);
  $('#theme').textContent = S.theme;
  rendreJoueurs();
  rendreRepondant();
  $('#btn-lancer').toggleAttribute('disabled', S.joueurs.length < 2);
  $('#nb-joueurs').textContent = `${S.joueurs.length} / ${MAX_JOUEURS} joueurs`;
  $('#passer').hidden = !S.passable;
}

function rendreJoueurs() {
  const tri = S.phase === 'accueil' ? S.joueurs : [...S.joueurs].sort((a, b) => Number(b.qualifie) - Number(a.qualifie) || b.score - a.score);
  $('#joueurs').innerHTML = tri.map((j) => `
    <li class="joueur ${j.qualifie ? 'qualifie' : ''} ${S.bloques.includes(j.pid) ? 'bloque' : ''} ${S.repondant === j.pid ? 'main' : ''} ${j.connecte ? '' : 'absent'}" style="--c:${j.couleur}">
      <span class="pastille"></span>
      <span class="nom">${esc(j.nom)}</span>
      ${S.phase === 'accueil' ? '' : `<span class="jauge"><span style="width:${Math.min(100, (j.score / 9) * 100)}%"></span></span><span class="score">${j.score}</span>`}
      ${j.qualifie ? '<span class="tag">Qualifié</span>' : S.phase === 'accueil' && j.pid === S.hote ? '<span class="tag">Hôte</span>' : ''}
    </li>`).join('');
}

function rendreQuestion(q: Question, complete = false) {
  if (complete) motsDits = posLecture = mots.length;
  rendreMots();
  $('#reponse').textContent = complete ? q.reponse : '';
  $('#reponse').classList.toggle('visible', complete);
}

function rendreMots() {
  $('#question').innerHTML = mots.map((m, i) => `<span class="${i < motsDits ? 'dit' : 'a-dire'}">${esc(m)}</span>`).join(' ')
    + ((S.phase === 'reponse' || S.phase === 'verdict') && motsDits < mots.length ? '<span class="coupe"> …</span>' : '');
}

let chrono: ReturnType<typeof setInterval> | null = null;
function rendreRepondant() {
  const box = $('#repondant');
  if (S.phase !== 'reponse' && S.phase !== 'verdict') { box.hidden = true; if (chrono) clearInterval(chrono); return; }
  box.hidden = false;
  const j = S.joueurs.find((x) => x.pid === (S.repondant || S.verdict?.pid));
  box.style.setProperty('--c', j?.couleur || '#fff');
  $('#repondant-nom').textContent = j?.nom || '';
  box.dataset.verdict = S.phase === 'verdict' ? (S.verdict?.ok ? 'bon' : 'faux') : '';
  rendreTranscription();
  if (S.phase === 'reponse' && S.finReponse) {
    const fin = S.finReponse, total = T(DUREE_REPONSE_MS);
    if (chrono) clearInterval(chrono);
    chrono = setInterval(() => {
      const reste = Math.max(0, fin - performance.now());
      $('#chrono').style.width = (reste / total) * 100 + '%';
      if (!reste && chrono) clearInterval(chrono);
    }, 50);
  }
}
function rendreTranscription() {
  $('#transcription').textContent = transcription ? `« ${transcription} »` : S.phase === 'reponse' ? 'Le joueur répond…' : '';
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
    j = { pid: d.pid, nom: nomPropre, couleur: libre, score: 0, qualifie: false, rangQualif: null, connecte: true };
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
  const sauve = store.get<{ t: number; S: Etat; ids: string[] } | null>(SAUVEGARDE, null);
  if (sauve && Date.now() - sauve.t < 6 * 3600e3) {
    $('#reprendre').hidden = false;
    $('#reprendre').addEventListener('click', () => reprendre(sauve));
  }
  await connecter(statut);
  $('#voix-joueurs').addEventListener('change', (e) => { S.voix = (e.target as HTMLSelectElement).value as EtatPublic['voix']; publier(); });
  ($('#voix-joueurs') as HTMLSelectElement).value = S.voix;
  $('#btn-lancer').addEventListener('click', () => { $('#btn-lancer').setAttribute('disabled', ''); manche1(); });
  $('#voix-volt').textContent = `Voix : ${voix.nomVoix}`;
  setTimeout(() => { $('#voix-volt').textContent = `Voix : ${voix.nomVoix}`; }, 1500);
  precharger(prochaineFausse, 'Temps écoulé.');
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

async function reprendre(sauve: { S: Etat; ids: string[] }) {
  Object.assign(S, sauve.S, { buzzOuvert: false, repondant: null, verdict: null, finReponse: null, bloques: [] });
  const parId = new Map(QUESTIONS_MANCHE1.map((q) => [q.id, q]));
  questions = sauve.ids.map((id) => parId.get(id)).filter(Boolean) as Question[];
  S.joueurs.forEach((j: Joueur) => { j.connecte = false; });
  $('#reprendre').hidden = true;
  await connecter((s, r) => { $('#reseau').textContent = (STATUS_LABEL[s] || s) + (r ? ` (${r})` : ''); });
  afficherInvitation();
  publier();
  journal('Partie reprise');
  manche1(true);
}

// Accès pour les tests automatisés
(window as any).__ta = { S, volt, passer, get question() { return questions[S.qi - 1]; } };
demarrer();
