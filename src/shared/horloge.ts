// Horloge commune (reprise du blindtest) : chaque téléphone cale son horloge sur celle de la console par échanges
// ping-pong à la façon de NTP. On garde la mesure au plus petit aller-retour et on recale toutes les 30 s.
// Un buzz porte l'instant de l'appui converti en heure de la console : l'ordre d'arrivée réseau ne compte pas.
import type { Transport } from './reseau';

export class Horloge {
  offset: number | null = null;
  rtt = Infinity;
  private sent = new Map<string, number>();
  private timer: ReturnType<typeof setInterval> | null = null;
  constructor(private t: Transport, private pid: string) {
    t.on('tpong', (d) => this.onPong(d));
  }
  start() {
    this.sync(5);
    this.timer = setInterval(() => { this.rtt *= 1.2; this.sync(1); }, 30000);
    // Retour de veille : l'horloge du téléphone a pu sauter, on recale tout de suite
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { this.rtt = Infinity; this.sync(3); } });
  }
  stop() { if (this.timer) clearInterval(this.timer); }
  sync(n: number) {
    for (let i = 0; i < n; i++) {
      setTimeout(() => {
        const id = Math.random().toString(36).slice(2, 9), t0 = performance.now();
        this.sent.set(id, t0);
        this.t.publish('tping', { pid: this.pid, id, t0 });
      }, i * 250);
    }
  }
  private onPong(d: { to: string; id: string; tc: number }) {
    if (d?.to !== this.pid) return;
    const t0 = this.sent.get(d.id);
    if (t0 == null) return;
    this.sent.delete(d.id);
    const t1 = performance.now(), rtt = t1 - t0;
    if (rtt <= this.rtt * 1.5 + 20 || this.offset == null) {
      if (rtt <= this.rtt || this.offset == null) this.rtt = rtt;
      this.offset = d.tc - (t0 + t1) / 2;
    }
  }
  // Instant local (performance.now()) → heure de la console
  versConsole(t: number): number | null { return this.offset == null ? null : Math.round(t + this.offset); }
  // Heure de la console → instant local
  versLocal(tc: number): number | null { return this.offset == null ? null : tc - this.offset; }
}
