// Page d'essai de la voix (voix-test.html) : 5 questions × 3 modèles ElevenLabs, lues avec la diction du jeu.
import { QUESTIONS_MANCHE1 } from '../core/questions';
import { decouper, pointDeReprise, texteVoix, PROFILS, type Decoupage } from './diction';
import { LecteurAudio, type Minutage } from './lecteur';

const P = PROFILS.neufPoints;
const MODELES = ['eleven_multilingual_v2', 'eleven_v3', 'eleven_flash_v2_5'];
const CHOIX: [string, string][] = [['q007', 'Pour deux points. Musique.'], ['q011', 'Pour un point. Arts.'], ['q016', 'Question à trois points, plus difficile. Histoire.'], ['q026', 'Pour deux points. Gastronomie.'], ['q040', 'Pour trois points. Gastronomie.']];

const $ = (s: string) => document.querySelector(s) as HTMLElement;
const audio = $('#audio') as HTMLAudioElement;
const lecteur = new LecteurAudio(audio);
const cache = new Map<string, Promise<{ url: string; mots: Minutage; ms: number }>>();

type Courant = { d: Decoupage; mots: Minutage; url: string; arret: number; dits: number };
let courant: Courant | null = null;

function preparer(annonce: string, texte: string) {
  const nAnnonce = annonce.split(/\s+/).length;
  const d = decouper(`${annonce} ${texte}`, P);
  d.pauses[nAnnonce - 1] = P.pauseApresAnnonce;
  return d;
}

function generer(texte: string, modele: string) {
  const cle = modele + '|' + texte;
  if (!cache.has(cle)) {
    const t0 = performance.now();
    cache.set(cle, fetch('/api/voix', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ texte, modele }) })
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
  $('#etat').textContent = 'Jean-Pierre lit…';
  const l = await lecteur.lire(c.mots, depuis, (i) => { c.dits = Math.max(c.dits, i + 1); afficher(); }, c.d.pauses);
  c.arret = l.arret;
  $('#etat').textContent = l.fini ? 'Fin de la question.' : `Buzz ! Arrêt après le mot ${l.arret}.`;
}

for (const [id, annonce] of CHOIX) {
  const q = QUESTIONS_MANCHE1.find((x) => x.id === id)!;
  const tr = document.createElement('tr');
  tr.innerHTML = `<td>${annonce}<br><small>${q.texte}</small></td>`;
  for (const modele of MODELES) {
    const td = document.createElement('td');
    const b = document.createElement('button');
    b.textContent = '▶';
    b.onclick = async () => {
      lecteur.stop();
      document.querySelectorAll('button.joue').forEach((x) => x.classList.remove('joue'));
      b.disabled = true;
      $('#etat').textContent = 'Génération…';
      const d = preparer(annonce, q.texte);
      try {
        const g = await generer(texteVoix(d.mots.join(' ')), modele);
        b.disabled = false; b.classList.add('joue');
        b.title = `généré en ${g.ms} ms`;
        courant = { d, mots: g.mots, url: g.url, arret: 0, dits: 0 };
        afficher();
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
  lecteur.stop();
  await new Promise((r) => setTimeout(r, 900)); // le temps de « Non, réponse fausse »
  await jouer(pointDeReprise(courant.d, courant.arret, P));
};
