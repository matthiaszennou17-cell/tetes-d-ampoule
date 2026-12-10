// Page d'essai de la voix (voix-test.html) : 5 questions × 3 modèles ElevenLabs, lues avec la diction du jeu.
import { QUESTIONS_MANCHE1 } from '../core/questions';
import { decouper, pointDeReprise, texteVoix, PROFILS, type Decoupage } from './diction';
import { LecteurAudio, type Minutage } from './lecteur';

const P = PROFILS.neufPoints;
// Deux réglages de la v3 : « Naturel » (stabilité 0,5) et « Expressif » (0 = Creative, plus de variations)
const VARIANTES = [{ modele: 'eleven_v3', stabilite: 0.5 }, { modele: 'eleven_v3', stabilite: 0 }];
// L'annonce est un clip à part, jouée avec des tags d'émotion v3 : c'est là que Jean-Pierre met de la vie.
// La question, elle, reste sans tag (affichage mot à mot) ; entre les deux, un vrai silence, jamais une coupure.
const CHOIX: [string, string][] = [
  ['q007', '[happily] Pour deux points… Musique !'],
  ['q011', '[cheeky] Allez, pour un point. On parle peinture.'],
  ['q016', '[cautiously] Attention, question à trois points… elle est plus difficile. [slowly] Histoire.'],
  ['q026', '[excited] Question à deux points ! Gastronomie.'],
  ['q040', '[chuckles] Pour trois points, et ça va vous donner faim. Gastronomie.'],
];
const PAUSE_APRES_ANNONCE = 350;

const $ = (s: string) => document.querySelector(s) as HTMLElement;
const audio = $('#audio') as HTMLAudioElement;
const lecteur = new LecteurAudio(audio);
const cache = new Map<string, Promise<{ url: string; mots: Minutage; ms: number }>>();

type Courant = { d: Decoupage; mots: Minutage; url: string; arret: number; dits: number; modele: string; stabilite: number };
const vitesse = () => Number(($('#vitesse') as HTMLInputElement).value);
const silence = (ms: number) => new Promise((r) => setTimeout(r, ms));
function jouerClip(url: string) {
  return new Promise<void>((resolve) => {
    audio.src = url;
    audio.playbackRate = vitesse(); audio.preservesPitch = true;
    audio.onended = () => { audio.onended = null; resolve(); };
    audio.play().catch(() => resolve());
  });
}
let courant: Courant | null = null;

function generer(texte: string, modele: string, stabilite: number) {
  const cle = `${modele}|${stabilite}|${texte}`;
  if (!cache.has(cle)) {
    const t0 = performance.now();
    cache.set(cle, fetch('/api/voix', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ texte, modele, stabilite }) })
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error || r.status); return j; })
      .then((j) => {
        const bin = Uint8Array.from(atob(j.audio), (c) => c.charCodeAt(0));
        return { url: URL.createObjectURL(new Blob([bin], { type: 'audio/mpeg' })), mots: j.mots, ms: Math.round(performance.now() - t0) };
      }));
    cache.get(cle)!.catch(() => cache.delete(cle));
  }
  return cache.get(cle)!;
}

function afficher() {
  if (!courant) return;
  $('#question').innerHTML = courant.d.mots.map((m, i) => `<span class="${i < courant!.dits ? '' : 'a-dire'}">${m.replace(/</g, '&lt;')}</span>`).join(' ');
}

async function jouer(depuis: number) {
  if (!courant) return;
  const c = courant;
  if (audio.src !== c.url) audio.src = c.url;
  audio.playbackRate = vitesse(); audio.preservesPitch = true;
  $('#etat').textContent = 'Jean-Pierre lit…';
  const l = await lecteur.lire(c.mots, depuis, (i) => { c.dits = Math.max(c.dits, i + 1); afficher(); }, c.d.pauses);
  c.arret = l.arret;
  $('#etat').textContent = l.fini ? 'Fin de la question.' : `Buzz ! Arrêt après le mot ${l.arret}.`;
}

for (const [id, annonce] of CHOIX) {
  const q = QUESTIONS_MANCHE1.find((x) => x.id === id)!;
  const tr = document.createElement('tr');
  tr.innerHTML = `<td>${annonce.replace(/\[[^\]]+\]\s*/g, '')}<br><small>${q.texte}</small></td>`;
  for (const { modele, stabilite } of VARIANTES) {
    const td = document.createElement('td');
    const b = document.createElement('button');
    b.textContent = '▶';
    b.onclick = async () => {
      lecteur.stop();
      document.querySelectorAll('button.joue').forEach((x) => x.classList.remove('joue'));
      b.disabled = true;
      $('#etat').textContent = 'Génération…';
      const d = decouper(q.texte, P);
      try {
        const [ga, gq] = await Promise.all([generer(annonce, modele, stabilite), generer(texteVoix(q.texte), modele, stabilite)]);
        b.disabled = false; b.classList.add('joue');
        courant = { d, mots: gq.mots, url: gq.url, arret: 0, dits: 0, modele, stabilite };
        afficher();
        $('#etat').textContent = 'Annonce…';
        await jouerClip(ga.url);
        await silence(PAUSE_APRES_ANNONCE);
        await jouer(0);
      } catch (e) {
        b.disabled = false;
        $('#etat').textContent = `Erreur : ${(e as Error).message}`;
      }
    };
    td.append(b);
    tr.append(td);
  }
  $('#grille').append(tr);
}

$('#buzz').onclick = () => lecteur.stop();
$('#erreur').onclick = async () => {
  if (!courant || courant.arret >= courant.d.mots.length) return;
  const c = courant;
  lecteur.stop();
  $('#etat').textContent = 'Réponse fausse…';
  try { await jouerClip((await generer('[sighs] Ah non… réponse fausse.', c.modele, c.stabilite)).url); } catch { /* */ }
  await silence(300);
  await jouer(pointDeReprise(c.d, c.arret, P));
};
