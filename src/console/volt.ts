// Volt, le présentateur robot.
// V1 : voix de synthèse du navigateur (speechSynthesis). Le texte de la question s'affiche mot à mot au rythme de la
// voix : on suit les événements « boundary » quand le navigateur en envoie, sinon une estimation du débit.
// Au buzz, Volt s'arrête net (cancel) et l'on sait à quel mot il s'est arrêté ; il peut reprendre à partir de là.
// Étape suivante prévue : voix ElevenLabs générée à l'avance, avec le minutage exact de chaque mot.

export type Lecture = { fini: boolean; arret: number };

type Options = {
  muet?: boolean;            // pas de son (tests, ou voix indisponible) : seul le texte avance
  vitesse?: number;          // 1 = normal ; les tests accélèrent
  onParle?: (parle: boolean) => void;
};

const msParMot = (mot: string, vitesse: number) => (140 + 48 * mot.replace(/[^\p{L}\p{N}]/gu, '').length) / vitesse;

export class Volt {
  muet: boolean;
  vitesse: number;
  debit = 1;                 // débit de lecture du moment (profil de diction de la manche : plus vif au Quatre à la suite)
  private voix: SpeechSynthesisVoice | null = null;
  private arreter: (() => void) | null = null;
  private onParle: (p: boolean) => void;

  constructor(o: Options = {}) {
    this.muet = !!o.muet || !('speechSynthesis' in window);
    this.vitesse = o.vitesse || 1;
    this.onParle = o.onParle || (() => {});
    if (!this.muet) {
      const choisir = () => { this.voix = choisirVoix(speechSynthesis.getVoices()); };
      choisir();
      speechSynthesis.addEventListener?.('voiceschanged', choisir);
    }
  }

  get nomVoix() { return this.muet ? 'sans voix' : this.voix?.name || 'voix française par défaut'; }

  // Arrêt immédiat (buzz) : la lecture en cours se termine avec fini = false
  stop() { this.arreter?.(); }

  // Phrase courte (annonces, verdicts). Résout quand elle est dite ou interrompue.
  async dire(texte: string): Promise<boolean> {
    texte = texte.replace(/\[[^\]]+\]\s*/g, ''); // tags d'émotion ElevenLabs : sans objet ici
    const mots = texte.split(/\s+/).filter(Boolean);
    const r = await this.lire(mots, 0, () => {});
    return r.fini;
  }

  // Lecture de mots[depuis…] ; onMot(i) est appelé quand le mot i est prononcé. pauses[i] (ms) : Volt tient la voix
  // après le mot i (respiration, suspense, entre deux indices, voir src/voix/diction.ts). Un stop() pendant une pause
  // interrompt la lecture comme sur un mot.
  async lire(mots: string[], depuis: number, onMot: (i: number) => void, pauses: number[] = [], _texteVoix?: string): Promise<Lecture> {
    void _texteVoix;
    let pos = depuis;
    for (;;) {
      let fin = pos;
      while (fin < mots.length - 1 && !(pauses[fin] > 0)) fin++;
      const bout = Math.min(mots.length, fin + 1);
      const r = await this.lireBloc(mots.slice(0, bout), pos, onMot);
      if (!r.fini) return r;
      if (bout >= mots.length) return { fini: true, arret: mots.length };
      if (!(await this.tenir(pauses[fin] / this.vitesse))) return { fini: false, arret: bout };
      pos = bout;
    }
  }

  // Silence interruptible ; résout false si stop() est appelé pendant la pause.
  private tenir(ms: number): Promise<boolean> {
    return new Promise((resolve) => {
      const t = setTimeout(() => { this.arreter = null; resolve(true); }, ms);
      this.arreter = () => { clearTimeout(t); this.arreter = null; resolve(false); };
    });
  }

  private lireBloc(mots: string[], depuis: number, onMot: (i: number) => void): Promise<Lecture> {
    this.stop();
    return new Promise((resolve) => {
      let i = depuis - 1;         // dernier mot prononcé
      let fini = false;
      let timer: ReturnType<typeof setTimeout> | null = null;
      let parleNavigateur = false;
      let boundaries = false;
      const avance = (k: number) => {
        while (i < k && i < mots.length - 1) { i++; onMot(i); }
      };
      const terminer = (complet: boolean) => {
        if (fini) return;
        fini = true;
        if (timer) clearTimeout(timer);
        this.arreter = null;
        if (complet) avance(mots.length - 1);
        if (parleNavigateur) { try { speechSynthesis.cancel(); } catch { /* */ } }
        this.onParle(false);
        resolve({ fini: complet, arret: Math.min(mots.length, i + 1) });
      };
      this.arreter = () => terminer(false);
      if (depuis >= mots.length) { terminer(true); return; }
      this.onParle(true);

      // Débit estimé : fait avancer le texte, et termine la lecture en mode muet
      const pas = () => {
        if (fini) return;
        if (!boundaries) avance(i + 1);
        if (i >= mots.length - 1) {
          if (!parleNavigateur) timer = setTimeout(() => terminer(true), 250 / this.vitesse);
          return; // avec la voix : on attend la fin réelle (onend)
        }
        timer = setTimeout(pas, msParMot(mots[i + 1] || '', this.vitesse * this.debit));
      };
      timer = setTimeout(pas, 60);

      if (!this.muet) {
        try {
          const texte = mots.slice(depuis).join(' ');
          // Position de chaque mot dans le texte prononcé, pour les événements « boundary »
          const debuts: number[] = [];
          let c = 0;
          for (const m of mots.slice(depuis)) { debuts.push(c); c += m.length + 1; }
          const u = new SpeechSynthesisUtterance(texte);
          u.lang = 'fr-FR';
          if (this.voix) u.voice = this.voix;
          u.rate = 1.08 * this.debit;
          u.pitch = 0.85; // un peu plus grave : le timbre de Volt
          u.onboundary = (e) => {
            if (fini || e.name !== 'word') return;
            boundaries = true;
            let k = 0;
            while (k + 1 < debuts.length && debuts[k + 1] <= e.charIndex) k++;
            avance(depuis + k);
          };
          u.onend = () => terminer(true);
          u.onerror = (e) => { if ((e as SpeechSynthesisErrorEvent).error !== 'interrupted' && (e as SpeechSynthesisErrorEvent).error !== 'canceled') { parleNavigateur = false; pas(); } };
          parleNavigateur = true;
          speechSynthesis.cancel();
          speechSynthesis.speak(u);
          // Filet de sécurité : certaines voix n'envoient jamais « onend »
          const total = mots.slice(depuis).reduce((s, m) => s + msParMot(m, 1), 0);
          setTimeout(() => terminer(true), total * 2 + 4000);
        } catch {
          parleNavigateur = false;
        }
      }
    });
  }
}

function choisirVoix(voix: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const fr = voix.filter((v) => /^fr(-|_|$)/i.test(v.lang));
  if (!fr.length) return null;
  const score = (v: SpeechSynthesisVoice) =>
    (/fr-FR/i.test(v.lang) ? 4 : 0) + (/google|thomas|premium|enhanced|natural|neural/i.test(v.name) ? 2 : 0) + (v.localService ? 1 : 0);
  return [...fr].sort((a, b) => score(b) - score(a))[0];
}
