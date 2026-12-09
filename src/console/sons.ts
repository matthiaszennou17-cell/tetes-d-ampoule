// Petits sons de plateau, synthétisés (pas de fichier audio)
let ctx: AudioContext | null = null;
const ac = () => (ctx ||= new (window.AudioContext || (window as any).webkitAudioContext)());

function note(freq: number, debut: number, duree: number, type: OscillatorType = 'square', vol = 0.12) {
  const c = ac();
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, c.currentTime + debut);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + debut + duree);
  o.connect(g).connect(c.destination);
  o.start(c.currentTime + debut); o.stop(c.currentTime + debut + duree + 0.05);
}

export const sons = {
  deverrouiller() { try { ac().resume(); } catch { /* */ } },
  buzz() { try { note(880, 0, 0.18); note(1320, 0.06, 0.2); } catch { /* */ } },
  bon() { try { note(660, 0, 0.12, 'triangle', 0.2); note(990, 0.12, 0.25, 'triangle', 0.2); } catch { /* */ } },
  faux() { try { note(220, 0, 0.35, 'sawtooth', 0.1); } catch { /* */ } },
  qualif() { try { [523, 659, 784, 1047].forEach((f, i) => note(f, i * 0.1, 0.3, 'triangle', 0.18)); } catch { /* */ } },
};
