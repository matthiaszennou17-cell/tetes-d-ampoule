// Lecteur de la voix ElevenLabs : joue l'audio d'une question en suivant le minutage de chaque mot, tient les pauses
// de diction (src/voix/diction.ts) et s'arrête net au buzz. Même contrat que Volt.lire : { fini, arret } où arret est
// le nombre de mots déjà prononcés, pour reprendre plus tard (pointDeReprise).
export type Minutage = { debut_ms: number; fin_ms: number }[];
export type Lecture = { fini: boolean; arret: number };

export class LecteurAudio {
  private arreter: (() => void) | null = null;
  constructor(private audio: HTMLAudioElement) {}

  stop() { this.arreter?.(); }

  lire(minutage: Minutage, depuis: number, onMot: (i: number) => void, pauses: number[] = []): Promise<Lecture> {
    this.stop();
    const a = this.audio;
    const n = minutage.length;
    return new Promise((resolve) => {
      if (depuis >= n) { resolve({ fini: true, arret: n }); return; }
      let dit = depuis - 1;            // dernier mot annoncé
      let tenu = depuis - 1;           // dernière pause déjà tenue
      let fini = false;
      let raf = 0;
      let attente: ReturnType<typeof setTimeout> | null = null;
      const terminer = (complet: boolean) => {
        if (fini) return;
        fini = true;
        cancelAnimationFrame(raf);
        if (attente) clearTimeout(attente);
        a.pause();
        a.removeEventListener('ended', surFin);
        this.arreter = null;
        if (complet) while (dit < n - 1) onMot(++dit);
        resolve({ fini: complet, arret: complet ? n : Math.min(n, dit + 1) });
      };
      const surFin = () => terminer(true);
      const boucle = () => {
        if (fini) return;
        const t = a.currentTime * 1000;
        while (dit < n - 1 && minutage[dit + 1].debut_ms <= t + 30) onMot(++dit);
        // Pause de diction : on coupe juste après la fin du mot, avant le suivant
        if (dit > tenu && pauses[dit] > 0 && dit < n - 1) {
          const coupe = Math.min(minutage[dit].fin_ms + 40, minutage[dit + 1].debut_ms);
          if (t >= coupe) {
            tenu = dit;
            a.pause();
            attente = setTimeout(() => { attente = null; if (!fini) { a.play().catch(() => terminer(true)); raf = requestAnimationFrame(boucle); } }, pauses[dit]);
            return;
          }
        }
        raf = requestAnimationFrame(boucle);
      };
      this.arreter = () => terminer(false);
      a.addEventListener('ended', surFin);
      a.currentTime = Math.max(0, (minutage[depuis].debut_ms - 30) / 1000);
      a.play().then(() => { raf = requestAnimationFrame(boucle); }).catch(() => terminer(true));
    });
  }
}
