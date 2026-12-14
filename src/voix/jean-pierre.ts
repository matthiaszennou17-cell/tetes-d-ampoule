// Voix de Jean-Pierre en jeu : ElevenLabs (via /api/voix), avec la voix du navigateur (Volt) en secours.
// - Même interface que Volt (dire, lire, stop) : la console n'a rien d'autre à changer.
// - Chaque phrase n'est générée et payée qu'une fois : cache mémoire + Cache Storage du navigateur de la console.
// - precharger() lance la génération à l'avance (question suivante, « Oui ! … », solution) : pas de temps mort.
// - Si ElevenLabs ne répond pas (pas de clé, hors ligne), la phrase est dite par la voix du navigateur.
import { LecteurAudio, type Lecture, type Minutage } from './lecteur';
import { sansTags } from './repliques';
import type { Volt } from '../console/volt';

export const REGLAGES_VOIX = { modele: 'eleven_v3', stabilite: 0, vitesse: 0.98 }; // choisis par j le 2026-12-10
const CACHE = 'jp-voix-v1';

type Clip = { url: string; mots: Minutage };

// ElevenLabs refuse plus de 3 générations simultanées (abonnement de j) : on en lance 2 au plus, les phrases
// à dire tout de suite passent devant les préchargements, et un refus 429 est retenté après une courte attente.
export const MAX_SIMULTANES = 2;
const ESSAIS = 4;
const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class FileGeneration {
  private enCours = 0;
  private attente: { urgent: boolean; go: () => void }[] = [];
  constructor(private max = MAX_SIMULTANES) {}
  async tour<T>(urgent: () => boolean, f: () => Promise<T>): Promise<T> {
    if (this.enCours >= this.max) {
      await new Promise<void>((go) => this.attente.push({ get urgent() { return urgent(); }, go }));
    } else this.enCours++;
    try { return await f(); } finally { this.suivant(); }
  }
  private suivant() {
    const i = this.attente.findIndex((x) => x.urgent);
    const x = this.attente.splice(i >= 0 ? i : 0, 1)[0];
    if (x) x.go(); else this.enCours--;
  }
}

async function cle(texte: string) {
  const brut = new TextEncoder().encode(`${REGLAGES_VOIX.modele}|${REGLAGES_VOIX.stabilite}|${texte}`);
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', brut));
  return 'https://voix.la-confiture.local/' + [...h].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export class VoixJP {
  readonly nomVoix = 'ElevenLabs · Jean-Pierre';
  private audio = new Audio();
  private lecteur = new LecteurAudio(this.audio);
  private clips = new Map<string, Promise<Clip | null>>();
  private urgents = new Set<string>(); // phrases attendues maintenant (dire/lire), prioritaires dans la file
  private file = new FileGeneration();
  private parle = false;
  private arrets = 0; // incrémenté à chaque stop() : une phrase encore en génération ne doit plus être jouée
  vitesse = REGLAGES_VOIX.vitesse; // la console la règle selon la manche (PROFILS[manche].vitesse)

  constructor(private secours: Volt, private onParle: (p: boolean) => void = () => {}) {
    this.audio.preload = 'auto';
  }

  precharger(...textes: (string | undefined | null)[]) {
    for (const t of textes) if (t && t.trim()) void this.charger(t.trim());
  }

  private charger(texte: string, urgent = false): Promise<Clip | null> {
    if (urgent) this.urgents.add(texte);
    if (!this.clips.has(texte)) {
      const p = this.obtenir(texte).catch((e) => { console.warn('[voix] ElevenLabs indisponible, voix du navigateur :', e); return null; });
      this.clips.set(texte, p);
      p.then((c) => { this.urgents.delete(texte); if (!c) this.clips.delete(texte); });
    }
    return this.clips.get(texte)!;
  }

  private async obtenir(texte: string): Promise<Clip> {
    const k = await cle(texte);
    const boite = 'caches' in window ? await caches.open(CACHE).catch(() => null) : null;
    let donnees: { audio: string; mots: Minutage } | null = null;
    const enCache = await boite?.match(k);
    if (enCache) donnees = await enCache.json();
    if (!donnees) {
      const j = await this.file.tour(() => this.urgents.has(texte), () => this.generer(texte));
      donnees = { audio: j.audio, mots: j.mots };
      await boite?.put(k, new Response(JSON.stringify(donnees), { headers: { 'content-type': 'application/json' } }));
    }
    const bin = Uint8Array.from(atob(donnees.audio), (c) => c.charCodeAt(0));
    return { url: URL.createObjectURL(new Blob([bin], { type: 'audio/mpeg' })), mots: donnees.mots };
  }

  private async generer(texte: string): Promise<{ audio: string; mots: Minutage }> {
    for (let essai = 1; ; essai++) {
      const r = await fetch('/api/voix', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ texte, modele: REGLAGES_VOIX.modele, stabilite: REGLAGES_VOIX.stabilite }),
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.audio) return j;
      const engorge = /\(429\)|concurrent|rate_limit/.test(String(j.error || ''));
      if (!engorge || essai >= ESSAIS) throw new Error(j.error || `HTTP ${r.status}`);
      await attendre(300 * essai);
    }
  }

  stop() { this.arrets++; this.lecteur.stop(); this.secours.stop(); }

  private signal(p: boolean) { if (p !== this.parle) { this.parle = p; this.onParle(p); } }

  private async jouer(clip: Clip, depuis: number, onMot: (i: number) => void, pauses: number[]): Promise<Lecture> {
    if (this.audio.src !== clip.url) this.audio.src = clip.url;
    this.audio.playbackRate = this.vitesse;
    this.audio.preservesPitch = true;
    this.signal(true);
    try { return await this.lecteur.lire(clip.mots, depuis, onMot, pauses); } finally { this.signal(false); }
  }

  // Phrase courte (annonces, verdicts). Les tags v3 ([happily]…) sont joués par ElevenLabs, retirés pour le secours.
  async dire(texte: string): Promise<boolean> {
    const a = this.arrets;
    const clip = await this.charger(texte.trim(), true);
    if (a !== this.arrets) return false; // « Passer » ou buzz pendant la génération
    if (!clip) return this.secours.dire(sansTags(texte));
    return (await this.jouer(clip, 0, () => {}, [])).fini;
  }

  // Question : mots affichés + pauses de diction ; texteVoix = texte envoyé à la voix (avec le suspense écrit).
  async lire(mots: string[], depuis: number, onMot: (i: number) => void, pauses: number[] = [], texteVoix?: string): Promise<Lecture> {
    const a = this.arrets;
    const clip = await this.charger((texteVoix || mots.join(' ')).trim(), true);
    if (a !== this.arrets) return { fini: false, arret: depuis };
    if (!clip || clip.mots.length !== mots.length) return this.secours.lire(mots, depuis, onMot, pauses);
    return this.jouer(clip, depuis, onMot, pauses);
  }
}
