// Bruitages du plateau : fichiers choisis par j (ElevenLabs Sound Effects), dans public/sons/.
// Chaque son est préchargé ; un même son peut se chevaucher avec lui-même (on rejoue depuis le début).
// Le sablier du face-à-face tourne en boucle discrète pendant la lecture des indices.
export type Son =
  | 'buzz' | 'bonne' | 'mauvaise' | 'temps' | 'point' | 'neuf' | 'quatre' | 'enchaine' | 'serie0'
  | 'sablier' | 'palier' | 'manche' | 'vainqueur' | 'generique';

const VOLUMES: Partial<Record<Son, number>> = { sablier: 0.25, generique: 0.7, palier: 0.6 };
const NOMS: Son[] = ['buzz', 'bonne', 'mauvaise', 'temps', 'point', 'neuf', 'quatre', 'enchaine', 'serie0', 'sablier', 'palier', 'manche', 'vainqueur', 'generique'];

const muet = new URLSearchParams(location.search).has('muet') || new URLSearchParams(location.search).has('rapide');
const audios = new Map<Son, HTMLAudioElement>();
function audio(s: Son): HTMLAudioElement {
  let a = audios.get(s);
  if (!a) {
    a = new Audio(`/sons/${s}.mp3`);
    a.preload = 'auto';
    a.volume = VOLUMES[s] ?? 1;
    if (s === 'sablier') a.loop = true;
    audios.set(s, a);
  }
  return a;
}

export const sons = {
  // À appeler dans un geste (clic sur « Lancer ») : précharge tout et débloque la lecture audio du navigateur
  deverrouiller() { if (!muet) for (const s of NOMS) audio(s).load(); },
  jouer(s: Son) {
    if (muet) return;
    const a = audio(s);
    try { a.currentTime = 0; void a.play().catch(() => {}); } catch { /* */ }
  },
  arreter(s: Son) { const a = audios.get(s); if (a) { a.pause(); a.currentTime = 0; } },
  // Raccourcis des moments du jeu
  buzz() { this.jouer('buzz'); },
  bon() { this.jouer('bonne'); },
  faux() { this.jouer('mauvaise'); },
  qualif() { this.jouer('neuf'); },
};
