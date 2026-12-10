// Jean-Pierre, le présentateur : boucles vidéo pré-générées (sans son), la voix passe par-dessus.
// - Boucle de fond selon ce qu'il fait : attend, parle, écoute. Passage de l'une à l'autre en fondu de 0,2 s.
// - Réactions courtes (bonne / mauvaise réponse, environ 3 s) jouées en superposition : elles ne bloquent jamais le jeu.
export type EtatPresentateur = 'attend' | 'parle' | 'ecoute';
export type Reaction = 'bonne' | 'mauvaise';

const FONDU_MS = 200;
const SOURCES: Record<EtatPresentateur | Reaction, string> = {
  attend: '/presentateur/attend.mp4',
  parle: '/presentateur/parle.mp4',
  ecoute: '/presentateur/ecoute.mp4',
  bonne: '/presentateur/bonne.mp4',
  mauvaise: '/presentateur/mauvaise.mp4',
};

function video(src: string, boucle: boolean): HTMLVideoElement {
  const v = document.createElement('video');
  v.src = src; v.muted = true; v.playsInline = true; v.loop = boucle; v.preload = 'auto';
  v.setAttribute('aria-hidden', 'true');
  return v;
}

export class Presentateur {
  etat: EtatPresentateur = 'attend';
  private fonds: Record<EtatPresentateur, HTMLVideoElement>;
  private reactions: Record<Reaction, HTMLVideoElement>;
  private finReaction: ReturnType<typeof setTimeout> | null = null;

  constructor(private boite: HTMLElement) {
    boite.classList.add('presentateur');
    boite.style.setProperty('--fondu', FONDU_MS + 'ms');
    this.fonds = { attend: video(SOURCES.attend, true), parle: video(SOURCES.parle, true), ecoute: video(SOURCES.ecoute, true) };
    this.reactions = { bonne: video(SOURCES.bonne, false), mauvaise: video(SOURCES.mauvaise, false) };
    for (const v of Object.values(this.fonds)) boite.append(v);
    for (const v of Object.values(this.reactions)) { v.classList.add('reaction'); boite.append(v); }
    this.fonds.attend.classList.add('visible');
    this.lancer(this.fonds.attend);
  }

  private lancer(v: HTMLVideoElement) { v.play().catch(() => { /* lecture auto refusée : l'image fixe reste affichée */ }); }

  // Boucle de fond : fondu enchaîné, la boucle reprend où elle en était (pas de saut au début)
  mettre(etat: EtatPresentateur) {
    if (etat === this.etat) return;
    const avant = this.fonds[this.etat], apres = this.fonds[etat];
    this.etat = etat;
    this.lancer(apres);
    apres.classList.add('visible');
    avant.classList.remove('visible');
    setTimeout(() => { if (!avant.classList.contains('visible')) avant.pause(); }, FONDU_MS + 50);
  }

  // Réaction en superposition (non bloquante) : apparaît en fondu, joue une fois, disparaît en fondu
  reagir(r: Reaction) {
    for (const v of Object.values(this.reactions)) v.classList.remove('visible');
    if (this.finReaction) clearTimeout(this.finReaction);
    const v = this.reactions[r];
    v.currentTime = 0;
    this.lancer(v);
    v.classList.add('visible');
    const duree = Number.isFinite(v.duration) && v.duration > 0 ? v.duration * 1000 : 3000;
    this.finReaction = setTimeout(() => v.classList.remove('visible'), Math.max(FONDU_MS, duree - FONDU_MS));
  }
}
