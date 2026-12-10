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
  transport = await createTransport({ code, clientId: 'j-' + pid, onStatus: (s, r) => { $('#reseau').textContent = (STATUS_LABEL[s] || s) + (r ? ` (${r})` : ''); } });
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
  return !!(E && j && E.buzzOuvert && !j.qualifie && !E.bloques.includes(pid) && (E.phase === 'lecture' || E.phase === 'attente'));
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
  const cle = `${E.q}:${E.bloques.length}`;
  if (reponseEnCours === cle) return;
  reponseEnCours = cle;
  const q = E.q;
  const debut = performance.now();
  const chrono = setInterval(() => {
    const reste = Math.max(0, DUREE_REPONSE_MS - (performance.now() - debut));
    for (const id of ['#chrono-joueur', '#chrono-joueur-c']) $(id).style.width = (reste / DUREE_REPONSE_MS) * 100 + '%';
    if (!reste) clearInterval(chrono);
  }, 50);
  let envoye = false;
  const finir = (texte: string, erreur?: string) => {
    if (envoye) return;
    envoye = true;
    clearInterval(chrono);
    transport.publish('fin_voix', { pid, q, texte, erreur });
  };

  if (E.voix === 'texte' || !voix.ready) {
    // Mode clavier : test sans micro, ou micro indisponible
    document.body.dataset.ecran = 'clavier';
    const input = $('#reponse-texte') as HTMLInputElement;
    input.value = '';
    setTimeout(() => input.focus(), 50);
    // Ce qui est tapé s'affiche en direct sur l'écran principal, comme la transcription vocale
    input.oninput = () => transport.publish('voix', { pid, q, texte: input.value });
    const envoyer = (ev?: Event) => { ev?.preventDefault(); finir(input.value.trim()); };
    ($('#form-reponse') as HTMLFormElement).onsubmit = envoyer;
    setTimeout(() => finir(input.value.trim()), DUREE_REPONSE_MS);
    return;
  }

  // À la voix : micro ouvert 8 s au plus ; fin anticipée après 1 s de silence une fois une vraie proposition dite
  document.body.dataset.ecran = 'micro';
  const finales: string[] = [];
  let partiel = '';
  let dernierEnvoi = 0;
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
    onError: (_c: string, msg: string) => { $('#alerte').textContent = 'Voix : ' + msg; },
    onEnd: () => { if (partiel && !finales.length) finales.push(partiel); partiel = ''; diffuser(true); finir(texte()); },
  }, DUREE_REPONSE_MS);
}

// ---------- Affichage ----------
function rendre() {
  if (!E) return;
  // Bouton « Passer » : seulement sur le téléphone de l'hôte, pendant une annonce qu'on peut passer
  $('#passer').hidden = !(E.passable && E.hote === pid);
  const j = moi();
  if (!j) { document.body.dataset.ecran = 'attente'; return; }
  document.body.style.setProperty('--c', j.couleur);
  $('#mon-nom').textContent = j.nom;
  $('#mon-score').textContent = E.phase === 'accueil' ? '' : `${j.score} pt${j.score > 1 ? 's' : ''}`;
  $('#info').textContent = E.theme && E.phase !== 'accueil' && E.phase !== 'fin' ? `${E.theme} · ${E.valeur} pt${E.valeur > 1 ? 's' : ''}` : '';

  if (E.phase === 'accueil') { document.body.dataset.ecran = 'attente'; $('#message').textContent = 'Tu es dans la partie. Ça commence bientôt !'; return; }
  if (E.phase === 'fin') { document.body.dataset.ecran = 'message'; $('#message').textContent = j.qualifie ? 'Qualifié pour la manche suivante !' : 'Éliminé… merci d’avoir joué !'; return; }
  if (j.qualifie) { document.body.dataset.ecran = 'message'; $('#message').textContent = 'Qualifié ! Attends la fin de la manche.'; return; }

  if (E.phase === 'reponse' && E.repondant === pid) { demarrerReponse(); return; }
  if (E.phase === 'verdict' && E.verdict?.pid === pid) {
    document.body.dataset.ecran = 'message';
    $('#message').textContent = E.verdict.ok ? 'Bonne réponse !' : 'Raté…';
    return;
  }
  document.body.dataset.ecran = 'buzzer';
  const b = $('#buzzer');
  const actif = peutBuzzer();
  b.classList.toggle('actif', actif);
  b.toggleAttribute('disabled', !actif);
  $('#sous-buzzer').innerHTML = E.bloques.includes(pid) ? 'Bloqué pour cette question'
    : E.phase === 'reponse' ? `${esc(E.joueurs.find((x) => x.pid === E!.repondant)?.nom || '')} a la main`
      : actif ? 'Buzze dès que tu sais !' : 'Patiente…';
}

$('#buzzer').addEventListener('pointerdown', buzzer);
$('#passer').addEventListener('click', () => { transport?.publish('passer', { pid }); $('#passer').hidden = true; });
if (nom && code && params.has('auto')) rejoindre(); else ecranRejoindre();
(window as any).__ta = { get E() { return E; }, pid };
