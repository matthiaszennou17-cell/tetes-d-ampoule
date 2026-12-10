// Page d'essai de la voix (voix-test.html) : Jean-Pierre en v3 « expressif », lu comme en jeu.
// Chaque lecture tire une nouvelle annonce ; « Mauvaise réponse » tire une réplique variée puis reprend un mot avant.
import { QUESTIONS_MANCHE1 } from '../core/questions';
import { decouper, pointDeReprise, texteVoixSuspense, PROFILS, type Decoupage } from './diction';
import { LecteurAudio, type Minutage } from './lecteur';
import { annonce, reponseFausse, sansTags } from './repliques';

const P = PROFILS.neufPoints;
const MODELE = 'eleven_v3';
const STABILITE = 0; // « Creative » : le réglage expressif choisi par j
const CHOIX: [string, number][] = [['q007', 2], ['q011', 1], ['q016', 3], ['q026', 2], ['q040', 3], ['q020', 1], ['q037', 2], ['q013', 3]];

const $ = (s: string) => document.querySelector(s) as HTMLElement;
const audio = $('#audio') as HTMLAudioElement;
const lecteur = new LecteurAudio(audio);
const cache = new Map<string, Promise<{ url: string; mots: Minutage }>>();

type Courant = { d: Decoupage; mots: Minutage; url: string; arret: number; dits: number };
let courant: Courant | null = null;

const vitesse = () => Number(($('#vitesse') as HTMLInputElement).value);
const silence = (ms: number) => new Promise((r) => setTimeout(r, ms));
function regler() { audio.playbackRate = vitesse(); audio.preservesPitch = true; }
function jouerClip(url: string) {
  return new Promise<void>((resolve) => {
    audio.src = url; regler();
    audio.onended = () => { audio.onended = null; resolve(); };
    audio.play().catch(() => resolve());
  });
}

function generer(texte: string) {
  if (!cache.has(texte)) {
    cache.set(texte, fetch('/api/voix', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ texte, modele: MODELE, stabilite: STABILITE }) })
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error || r.status); return j; })
      .then((j) => {
        const bin = Uint8Array.from(atob(j.audio), (c) => c.charCodeAt(0));
        return { url: URL.createObjectURL(new Blob([bin], { type: 'audio/mpeg' })), mots: j.mots };
      }));
    cache.get(texte)!.catch(() => cache.delete(texte));
  }
  return cache.get(texte)!;
}

function afficher() {
  if (!courant) return;
  $('#question').innerHTML = courant.d.mots.map((m, i) => `<span class="${i < courant!.dits ? '' : 'a-dire'}">${m.replace(/</g, '&lt;')}</span>`).join(' ');
}

async function jouer(depuis: number) {
  if (!courant) return;
  const c = courant;
  if (audio.src !== c.url) audio.src = c.url;
  regler();
  $('#etat').textContent = 'Jean-Pierre lit…';
  const l = await lecteur.lire(c.mots, depuis, (i) => { c.dits = Math.max(c.dits, i + 1); afficher(); }, c.d.pauses);
  c.arret = l.arret;
  $('#etat').textContent = l.fini ? 'Fin de la question.' : `Buzz ! Arrêt après le mot ${l.arret}.`;
}

for (const [id, valeur] of CHOIX) {
  const q = QUESTIONS_MANCHE1.find((x) => x.id === id)!;
  const tr = document.createElement('tr');
  tr.innerHTML = `<td><b>${q.theme}</b> · ${valeur} pt${valeur > 1 ? 's' : ''}<br><small>${q.texte}</small></td>`;
  const td = document.createElement('td');
  const b = document.createElement('button');
  b.textContent = '▶';
  b.onclick = async () => {
    lecteur.stop();
    document.querySelectorAll('button.joue').forEach((x) => x.classList.remove('joue'));
    b.disabled = true;
    $('#etat').textContent = 'Génération…';
    const a = annonce(valeur, q.theme, valeur === 3);
    const d = decouper(q.texte, P);
    try {
      const [ga, gq] = await Promise.all([generer(a), generer(texteVoixSuspense(q.texte))]);
      b.disabled = false; b.classList.add('joue');
      courant = { d, mots: gq.mots, url: gq.url, arret: 0, dits: 0 };
      afficher();
      $('#etat').textContent = `Annonce : « ${sansTags(a)} »`;
      await jouerClip(ga.url);
      await silence(P.pauseApresAnnonce);
      await jouer(0);
    } catch (e) {
      b.disabled = false;
      $('#etat').textContent = `Erreur : ${(e as Error).message}`;
    }
  };
  td.append(b);
  tr.append(td);
  $('#grille').append(tr);
}

$('#buzz').onclick = () => lecteur.stop();
$('#erreur').onclick = async () => {
  if (!courant || courant.arret >= courant.d.mots.length) return;
  const c = courant;
  lecteur.stop();
  const r = reponseFausse();
  $('#etat').textContent = `« ${sansTags(r)} »`;
  try { await jouerClip((await generer(r)).url); } catch { /* */ }
  await silence(250);
  await jouer(pointDeReprise(c.d, c.arret, P));
};
