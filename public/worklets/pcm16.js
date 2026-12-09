// AudioWorklet : son du micro → PCM 16 bits mono 16 kHz, en paquets de 50 ms (800 échantillons, 1 600 octets ;
// réglable par processorOptions.packet),
// avec le niveau RMS (dBFS) de chaque paquet. iOS ignore la fréquence demandée à getUserMedia (souvent 48 kHz) :
// on rééchantillonne ici en moyennant les échantillons d'entrée sur chaque pas de sortie (filtre passe-bas simple).
const OUT_RATE = 16000;

class Pcm16 extends AudioWorkletProcessor {
  constructor(opts) {
    super();
    this.packet = opts?.processorOptions?.packet || 800;
    this.ratio = sampleRate / OUT_RATE; // sampleRate : fréquence réelle du contexte audio
    this.t = 0; this.acc = 0; this.n = 0;
    this.buf = new Int16Array(this.packet); this.len = 0; this.sq = 0;
  }
  process(inputs) {
    const ch = inputs[0]?.[0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      this.acc += ch[i]; this.n++; this.t += 1;
      if (this.t >= this.ratio) {
        this.t -= this.ratio;
        const v = Math.max(-1, Math.min(1, this.acc / this.n));
        this.acc = 0; this.n = 0;
        this.buf[this.len++] = v < 0 ? v * 0x8000 : v * 0x7fff;
        this.sq += v * v;
        if (this.len === this.packet) {
          const rms = Math.sqrt(this.sq / this.packet);
          const db = rms > 0 ? 20 * Math.log10(rms) : -120;
          const out = this.buf.buffer;
          this.port.postMessage({ pcm: out, db }, [out]);
          this.buf = new Int16Array(this.packet); this.len = 0; this.sq = 0;
        }
      }
    }
    return true;
  }
}

registerProcessor('pcm16', Pcm16);
