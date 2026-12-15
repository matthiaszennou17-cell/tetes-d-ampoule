// Téléphone d'un joueur : rejoindre, buzzer, puis répondre à la voix (ou au clavier en mode test).
// Le téléphone n'a rien à calculer : il affiche l'état envoyé par l'écran principal.
import '../styles/play.css';
import { createTransport, isLocalMode, uid, store, STATUS_LABEL, type Transport } from '../shared/reseau';
import { Horloge } from '../shared/horloge';
import { esc } from '../shared/texte';
import { aPropose } from '../core/judge';
import type { EtatPublic } from '../core/types';
// Moteur vocal repris du blindtest (micro, filtrage du bruit, Speechmatics en direct)
// @ts-ignore module JavaScript
import { VoixDirecte, GATE_DB, MIN_VOICE_DB } from '../voix/voix-directe.js';
// @ts-ignore module JavaScript
import { speechmaticsEngine } from '../voix/moteurs.js';

const $ = (s: string) => document.querySelector(s) as HTMLElement;
const params = new URLSearchParams(location.search);
const code = (location.pathname.match(/\/j\/([A-Za-z]{4})/)?.[1] || params.get('code') || '').toUpperCase();
const pid: string = params.get('pid') || store.get('ta-pid', '') || uid(10);
store.set('ta-pid', pid);
const DUREE_REPONSE_MS = params.has('rapide') ? 1000 : 8000;

let E: EtatPublic | null = null;
let transport: Transport;
let horloge: Horloge;
let nom = params.get('nom') || store.get('ta-nom', '');
const voix: any = new (VoixDirecte as any)({ gateDb: GATE_DB, minDb: MIN_VOICE_DB });
const smx: any = (speechmaticsEngine as any)({ auth: () => ({ pass: E?.pass }) });
let reponseEnCours: string | null = null; // « q:essai » de la réponse en cours
let dernierBuzz = 0;

const moi = () => E?.joueurs.find((j) => j.pid === pid);

// ---------- Rejoindre ----------
function ecranRejoindre() {
  document.body.dataset.ecran = 'rejoindre';
  $('#code-partie').textContent = code || '????';
  ($('#nom') as HTMLInputElement).value = nom;
  $('#form-rejoindre').addEventListener('submit', async (e) => {
    e.preventDefault();
    nom = ($('#nom') as HTMLInputElement).value.trim().slice(0, 16);
    if (!nom || !code) return;
    store.set('ta-nom', nom);
    // Le micro s'ouvre dans ce geste (exigence de l'iPhone) ; un refus n'empêche pas de jouer au clavier
    if (!isLocalMode()) voix.openMic().catch((err: Error) => { $('#alerte').textContent = 'Micro indisponible : ' + err.message; });
    await rejoindre();
  });
}

async function rejoindre() {
  document.body.dataset.ecran = 'attente';
  $('#mon-nom').textContent = nom;
  transport = await createTransport({ code, clientId: 'j-' + pid, onStatus: (s, r) => { $('#reseau').textContent = (STATUS_LABEL[s] || s) + (r ? ` (${r})` : ''); $('#reseau').dataset.s = s; } });
  horloge = new Horloge(transport, pid);
  transport.on('state', (d: EtatPublic) => { E = d; rendre(); });
  transport.on('refus', (d) => { if (d?.to === pid) { $('#alerte').textContent = d.raison; document.body.dataset.ecran = 'refus'; } });
  horloge.start();
  // « hello » toutes les 4 s tant que l'écran principal ne nous connaît pas
  const hello = () => { if (!moi()) transport.publish('hello', { pid, nom }); };
  hello();
  setInterval(hello, 4000);
}

// ---------- Buzzer ----------
const peutBuzzer = () => {
  const j = moi();
  return !!(E && j && E.buzzOuvert && E.eligibles.includes(pid) && !E.bloques.includes(pid) && (E.phase === 'lecture' || E.phase === 'attente'));
};

function buzzer(e: Event) {
  e.preventDefault();
  if (!voix.ready && !isLocalMode() && E?.voix === 'speechmatics') voix.openMic().catch(() => {}); // geste : on en profite
  if (!peutBuzzer() || !E) return;
  const t = performance.now();
  if (t - dernierBuzz < 500) return;
  dernierBuzz = t;
  transport.publish('buzz', { pid, q: E.q, tAppui: horloge.versConsole(t) });
  navigator.vibrate?.(60);
  $('#buzzer').classList.add('appuye');
  setTimeout(() => $('#buzzer').classList.remove('appuye'), 300);
}

// ---------- Répondre ----------
function demarrerReponse() {
  if (!E) return;
  const cle = `${E.q}:${E.finReponse}`; // une clé par prise de parole (au face-à-face, on peut répondre deux fois à la même question)
  if (reponseEnCours === cle) return;
  reponseEnCours = cle;
  const q = E.q;
  const debut = performance.now();
  const chrono = setInterval(() => {
    const reste = Math.max(0, DUREE_REPONSE_MS - (performance.now() - debut));
    $('#chrono-joueur-c').style.width = (reste / DUREE_REPONSE_MS) * 100 + '%';
    $('.anneau').style.setProperty('--p', String(reste / DUREE_REPONSE_MS));
    $('#chrono-joueur').textContent = `${Math.ceil(reste / 1000)} s`;
    if (!reste) clearInterval(chrono);
  }, 50);
  let envoye = false;
  const finir = (texte: string, erreur?: string) => {
    if (envoye) return;
    envoye = true;
    clearInterval(chrono);
    transport.publish('fin_voix', { pid, q, texte, erreur });
  };

  // Mode clavier : test sans micro, micro indisponible, ou voix en panne en cours de route
  const clavier = (dureeMs: number) => {
    document.body.dataset.ecran = 'clavier';
    const input = $('#reponse-texte') as HTMLInputElement;
    input.value = '';
    setTimeout(() => input.focus(), 50);
    // Ce qui est tapé s'affiche en direct sur l'écran principal, comme la transcription vocale
    input.oninput = () => transport.publish('voix', { pid, q, texte: input.value });
    const envoyer = (ev?: Event) => { ev?.preventDefault(); finir(input.value.trim()); };
    ($('#form-reponse') as HTMLFormElement).onsubmit = envoyer;
    setTimeout(() => finir(input.value.trim()), dureeMs);
  };
  if (E.voix === 'texte' || !voix.ready) { clavier(DUREE_REPONSE_MS); return; }

  // À la voix : micro ouvert 8 s au plus ; fin anticipée après 1 s de silence une fois une vraie proposition dite
  document.body.dataset.ecran = 'micro';
  const finales: string[] = [];
  let partiel = '';
  let dernierEnvoi = 0;
  let bascule = false;
  const texte = () => [...finales, partiel].filter(Boolean).join(' ').trim();
  const diffuser = (force = false) => {
    const t = performance.now();
    if (!force && t - dernierEnvoi < 150) return;
    dernierEnvoi = t;
    transport.publish('voix', { pid, q, texte: texte() });
    $('#entendu').textContent = texte();
  };
  const h = voix.press(smx, { language: 'fr', vocab: (E.vocab || []).map((c) => ({ content: c })), minTurnSilence: 1000 }, {
    onTurn: (t: { transcript: string; end_of_turn: boolean }) => {
      if (t.end_of_turn) { if (t.transcript) finales.push(t.transcript); partiel = ''; }
      else partiel = t.transcript;
      diffuser(t.end_of_turn);
      if (t.end_of_turn && aPropose(texte())) h.stop();
    },
    onError: (_c: string, msg: string) => {
      $('#alerte').textContent = 'Voix : ' + msg;
      // Rien entendu et la voix tombe : on passe au clavier pour le temps qui reste, plutôt que de compter une réponse vide
      if (!texte() && !bascule) {
        bascule = true;
        clavier(Math.max(0, DUREE_REPONSE_MS - (performance.now() - debut)));
      }
    },
    onEnd: () => { if (bascule) return; if (partiel && !finales.length) finales.push(partiel); partiel = ''; diffuser(true); finir(texte()); },
  }, DUREE_REPONSE_MS);
}

// ---------- Affichage ----------
const nomDe = (p: string | null) => E?.joueurs.find((x) => x.pid === p)?.nom || '';
function message(txt: string) { document.body.dataset.ecran = 'message'; $('#message').textContent = txt; }
// Boutons de choix : on ne les recrée que s'ils changent (un nouvel état ne doit pas avaler un appui)
function boutons(titre: string, html: string) {
  document.body.dataset.ecran = 'choix';
  $('#choix-titre').textContent = titre;
  if ($('#choix').dataset.html !== html) { $('#choix').innerHTML = html; $('#choix').dataset.html = html; }
}

function rendre() {
  if (!E) return;
  // Bouton « Passer » : seulement sur le téléphone de l'hôte, pendant une annonce qu'on peut passer
  $('#passer').hidden = !(E.passable && E.hote === pid);
  const j = moi();
  if (!j) { document.body.dataset.ecran = 'attente'; return; }
  document.body.style.setProperty('--c', j.couleur);
  $('#mon-nom').textContent = j.nom;
  $('#mon-av').textContent = j.nom.trim().slice(0, 2).toUpperCase();
  $('#mon-score').textContent = E.phase === 'accueil' || j.elimine ? '' : String(j.score);
  document.body.dataset.manche = String(E.manche);
  $('#badge-main').hidden = !(E.manche === 3 && E.m3?.main === pid);
  $('#info').textContent = E.manche === 1 && E.theme && !['accueil', 'fin'].includes(E.phase) ? `${E.theme} · ${E.valeur} pt${E.valeur > 1 ? 's' : ''}`
    : E.manche === 2 && E.theme && E.m2?.joueur ? `${E.theme} · ${nomDe(E.m2.joueur)}` : '';

  if (E.phase === 'accueil') { document.body.dataset.ecran = 'attente'; $('#message').textContent = 'Tu es dans la partie. Ça commence bientôt !'; return; }
  if (j.elimine) return message('Éliminé… merci d’avoir joué !');
  if (E.phase === 'vainqueur') return message(E.vainqueur === pid ? 'Tu as gagné La Confiture !' : `${nomDe(E.vainqueur)} a gagné. Bravo pour ta finale !`);
  if (E.phase === 'fin') return message(j.qualifie ? 'Qualifié pour la manche suivante !' : 'Éliminé… merci d’avoir joué !');
  if (E.manche === 1 && j.qualifie) return message('Qualifié ! Attends la fin de la manche.');

  // Quatre à la suite : choix du thème, puis le joueur répond sans buzzer
  if (E.phase === 'choix' && E.m2) {
    if (E.m2.choisit !== pid) return message(`${nomDe(E.m2.choisit)} choisit son thème…`);
    return boutons('Choisis ton thème', E.m2.themes.map((t, i) => `<button data-i="${i}" ${t.pris ? 'disabled' : ''}>${t.mystere ? 'Thème mystère' : esc(t.nom)}</button>`).join(''));
  }
  // Face-à-face : prendre ou laisser la main
  if (E.phase === 'main' && E.m3) {
    if (E.m3.propose !== pid) return message(`${nomDe(E.m3.propose)} choisit de prendre ou de laisser la main…`);
    return boutons('Tu prends la main ?', `<button data-main="1" data-q="${E.q}">Je prends</button><button data-main="0" data-q="${E.q}" class="secondaire">Je laisse</button>`);
  }

  if (E.phase === 'reponse' && E.repondant === pid) { demarrerReponse(); return; }
  if (E.manche === 2 && E.m2?.joueur) {
    if (E.m2.joueur !== pid) return message(`${nomDe(E.m2.joueur)} joue : ${E.m2.serie} à la suite`);
    if (E.phase === 'verdict') return message(E.m2.dernier === 'bon' ? `✓  ${E.m2.serie} à la suite` : `✗  série à 0${E.m2.solution ? ` · ${E.m2.solution}` : ''}`);
    return message('Écoute la question…');
  }
  if (E.phase === 'verdict' && E.verdict?.pid === pid) return message(E.verdict.ok ? 'Bonne réponse !' : 'Raté…');
  if (E.departage && !E.departage.joueurs.includes(pid)) return message('Jeu décisif en cours…');
  document.body.dataset.ecran = 'buzzer';
  const b = $('#buzzer');
  const actif = peutBuzzer();
  b.classList.toggle('actif', actif);
  b.toggleAttribute('disabled', !actif);
  $('#sous-buzzer').innerHTML = E.bloques.includes(pid) ? 'Bloqué pour cette question'
    : E.phase === 'reponse' ? `${esc(nomDe(E.repondant))} a la main`
      : '';
}

$('#choix').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
  if (!b || b.disabled || !E) return;
  if (b.dataset.i !== undefined) transport.publish('choix', { type: 'theme', pid, i: Number(b.dataset.i) });
  if (b.dataset.main !== undefined) transport.publish('choix', { type: 'main', pid, prendre: b.dataset.main === '1' });
  $('#choix').querySelectorAll('button').forEach((x) => ((x as HTMLButtonElement).disabled = true));
  navigator.vibrate?.(30);
});
$('#buzzer').addEventListener('pointerdown', buzzer);
$('#passer').addEventListener('click', () => { transport?.publish('passer', { pid }); $('#passer').hidden = true; });
if (nom && code && params.has('auto')) rejoindre(); else ecranRejoindre();
(window as any).__ta = { get E() { return E; }, pid };
