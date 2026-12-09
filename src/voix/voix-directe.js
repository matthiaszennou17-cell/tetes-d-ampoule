// Copié du blindtest « qui-chante » (public/js/voix-gladia.js). Seul changement : le chemin du traitement du son (/worklets/pcm16.js).
// Réponse vocale par un service de transcription en direct (Gladia, AssemblyAI), sans la dictée de Safari :
// le téléphone capte le son lui-même (getUserMedia, une fois), le convertit en PCM 16 kHz (AudioWorklet),
// garde en permanence les 200 dernières ms, et à chaque appui ouvre UNE session (WebSocket) :
// il envoie d'abord ces 200 ms (filtrées comme le reste), puis le direct par paquets de 50 ms, pendant 10 s au plus.
// Réglages du 27/10 (réponse de l'expert, « le micro en soirée ») : bruit de fond mesuré en continu (médiane
// glissante sur 3 s hors écoute), porte d'envoi à bruit + 10 dB, début de parole à bruit + 15 dB sur 2 paquets.
// La clé de chaque service reste sur Netlify ; le téléphone reçoit une URL ou un jeton temporaire.
// Fonctionne dans Safari et Chrome sur iPhone, et sur Android : aucune API propre à Safari.
//
// Un « moteur » décrit le protocole d'un service :
//   name, prepare(opts), session(opts) → { url }, onOpen(ws), handle(message, ctx), stop(ws), afterStopMs

// Une promesse qui ne se termine pas ne doit plus bloquer le micro (audit du 23/11)
export const withTimeout = (p, ms, what = 'attente') => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} : pas de réponse en ${ms / 1000} s`)), ms))]);
export const PACKET_MS = 50;     // durée d'un paquet
const RING_PACKETS = 4;
const SILENT_MS = 3000;          // silence numérique pur au-delà : micro muet (iOS)          // 200 ms avant l'appui (réflexe « je parle en appuyant »)
const MAX_PENDING = 60;          // 3 s de son en attente si la connexion tarde : au-delà on abandonne
const NOISE_PACKETS = 60;        // bruit de fond : médiane des 3 dernières secondes hors écoute
const HANG_PACKETS = 5;          // la porte reste ouverte 250 ms après la voix (fins de mots douces)
const OPEN_TIMEOUT_MS = 1500;    // pas d'ouverture du WebSocket en 1,5 s → repli
export const ONSET_DB = 15;      // début de parole : niveau au-dessus du bruit de fond, sur 2 paquets de suite
// Niveau minimum absolu d'une voix envoyée (30/10) : seule une voix proche du téléphone passe (le joueur qui appuie
// arrive entre −5 et −15 dB d'après les journaux ; une voix à 1-3 m reste en dessous, sauf si elle crie)
export const MIN_VOICE_DB = -22;
export const GATE_DB = 10;       // porte d'envoi : seule la voix du porteur (à moins de 20 cm) passe
export const LOUD_ROOM_DB = -30; // bruit de fond au-dessus : « Parle tout près du micro »

async function configured(path) {
  try { return !!(await (await fetch(path + '?check=1', { cache: 'no-store' })).json()).configured; } catch { return false; }
}
export const gladiaConfigured = () => configured('/api/gladia-session');

// ---------- Moteur Gladia (API live v2) ----------
// Champs vérifiés le 27/10/2026 : https://docs.gladia.io/api-reference/v2/live/init
export function gladiaEngine() {
  let next = null;
  const create = async (opts) => {
    const r = await fetch('/api/gladia-session', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ vocabulary: opts.vocabulary || [], code: opts.code || '', round: opts.round || '', options: opts.options || {} }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !data.url) throw new Error(data.error || `session refusée (${r.status})`);
    return data;
  };
  return {
    name: 'gladia',
    afterStopMs: 800,
    prepare(opts) { const p = create(opts); p.catch(() => {}); next = { key: JSON.stringify(opts), p, at: performance.now() }; },
    async session(opts) {
      const n = next; next = null;
      const s = n && n.key === JSON.stringify(opts) && performance.now() - n.at < 60000 ? await n.p.catch(() => null) : null;
      const out = s || await create(opts);
      this.prepare(opts); // la session de l'appui suivant, en arrière-plan
      return out;
    },
    handle(m, ctx) {
      if (m.type === 'transcript') {
        const text = String(m.data?.utterance?.text || '').trim();
        if (!text) return;
        if (m.data.is_final) ctx.cb.onFinal?.(text); else ctx.cb.onPartial?.(text);
      } else if (m.type === 'error' || m.error) {
        ctx.fail('erreur', m.data?.message || m.message || m.error || 'erreur Gladia');
      } else if (m.type === 'end_session' || m.type === 'end_recording') {
        ctx.finish('fin');
      }
    },
    stop(ws) { ws.send(JSON.stringify({ type: 'stop_recording' })); },
  };
}

const GATE_FLOOR = 10 ** (-30 / 20); // −30 dB
export class VoixDirecte {
  constructor({ onLevel, onLog, gateDb = null, autoNoise = true, minDb = null } = {}) {
    this.minDb = minDb;            // niveau minimum absolu pour qu'un paquet parte (null = pas de minimum)
    this.onLevel = onLevel || (() => {});
    this.log = onLog || (() => {});
    this.ctx = null; this.stream = null; this.node = null; this.src = null;
    this.ring = [];                // derniers paquets { pcm: ArrayBuffer, db, t }
    this.listeners = new Set();    // appuis en cours
    this.noiseDb = null;           // bruit de fond mesuré (médiane, dBFS)
    this.autoNoise = autoNoise;    // bruit de fond mesuré en continu (le banc le mesure à la demande)
    this.gateDb = gateDb;          // seuil d'envoi au-dessus du bruit de fond (null = tout envoyer)
    // Les trois filtres du téléphone : sur iPhone, echoCancellation active le traitement « voix » d'Apple
    this.constraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
    this.levels = [];
    this.idle = [];                // niveaux hors écoute (bruit de fond en continu)
    this.busy = 0;                 // appuis en cours
    this.hang = 0;                 // paquets restants avant de refermer la porte
  }

  get ready() { return !!this.node; }

  // Le son arrive-t-il vraiment ? Après un appel, l'iPhone laisse parfois le micro « vivant » mais muet, ou le
  // traitement du son suspendu : plus aucun paquet. (30/10 : il fallait recharger la page.)
  get alive() {
    const tr = this.stream?.getAudioTracks()[0];
    return !!(this.node && tr && tr.readyState === 'live' && !tr.muted && this.ctx?.state === 'running'
      && performance.now() - (this.lastPacket || 0) < 1500
      // Micro rendu muet par iOS (piste « vivante » mais silence numérique pur) : 3 s à −120 dB = coupé (26/11, audit Fable M9)
      && !(this.lastSound && performance.now() - this.lastSound > SILENT_MS));
  }
  // Tout refaire à neuf : micro, traitement du son et nœud de capture (à appeler dans un geste du joueur)
  // Tout se fait sans attendre avant openMic : sur iPhone, le nouveau traitement du son doit naître dans le geste.
  reset() {
    try { this.stream?.getTracks().forEach((t) => t.stop()); } catch { /* */ }
    try { this.src?.disconnect(); this.node?.disconnect(); } catch { /* */ }
    try { this.ctx?.close(); } catch { /* */ }
    this.stream = null; this.src = null; this.node = null; this.ctx = null; this.ring = [];
    return this.openMic();
  }

  // À appeler dans un geste du joueur (iOS exige le geste pour l'AudioContext et le micro).
  // 24/11 (audit Fable) : on n'attend plus la reprise du contexte avant le micro (sur iPhone, hors vrai geste, cette
  // promesse ne se termine jamais et bloquait tout) ; chaque attente est bornée ; en cas d'échec l'état est remis au propre.
  async openMic(constraints = {}) {
    Object.assign(this.constraints, constraints);
    if (!this.ctx || this.ctx.state === 'closed') {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
    }
    this.ctx.resume?.()?.catch?.(() => {});
    let stream;
    try {
      stream = await withTimeout(navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, sampleRate: 16000, ...this.constraints },
      }), 5000, 'micro');
    } catch (e) { throw e; }
    try { this.stream?.getTracks().forEach((t) => t.stop()); } catch { /* */ }
    this.stream = stream;
    if (!this.node) {
      try {
        await withTimeout(this.ctx.audioWorklet.addModule('/worklets/pcm16.js'), 5000, 'traitement du son');
      } catch (e) { try { stream.getTracks().forEach((t) => t.stop()); } catch { /* */ } this.stream = null; throw e; }
      this.node = new AudioWorkletNode(this.ctx, 'pcm16', { processorOptions: { packet: Math.round(16000 * PACKET_MS / 1000) } });
      this.node.port.onmessage = (e) => this.onPacket(e.data);
      // Le nœud doit être relié à la sortie pour être cadencé ; gain nul : on n'entend rien
      const mute = this.ctx.createGain(); mute.gain.value = 0;
      this.node.connect(mute).connect(this.ctx.destination);
    }
    this.src?.disconnect();
    this.src = this.ctx.createMediaStreamSource(this.stream);
    this.src.connect(this.node);
    // Le micro capté, WebKit autorise la reprise même sans geste ; on ne l'attend pas plus de 0,7 s
    if (this.ctx.state !== 'running') { try { await withTimeout(this.ctx.resume(), 700, 'reprise'); } catch { /* le premier paquet tranchera */ } }
    this.everOpened = true; // le micro a déjà marché : s'il n'est plus prêt, c'est une coupure (bandeau)
    this.log(`Micro ouvert (${Math.round(this.ctx.sampleRate)} Hz → 16 000 Hz)`);
    return this.settings();
  }

  // Un paquet arrive-t-il dans les ms qui viennent ? (le vrai signe que le micro marche)
  waitPacket(ms) {
    const t = performance.now();
    return new Promise((res) => {
      const tick = () => {
        if ((this.lastPacket || 0) > t) return res(true);
        if (performance.now() - t > ms) return res(false);
        setTimeout(tick, 40);
      };
      tick();
    });
  }

  // Relance graduée (24/11, audit Fable), du moins coûteux au plus coûteux ; succès = un paquet reçu.
  // a. reprendre le contexte ; b. nouvelle piste micro sur le même contexte et le même nœud ; c. tout refaire à neuf.
  async revive() {
    const tr = this.stream?.getAudioTracks()[0];
    const usable = () => this.node && this.ctx && this.ctx.state !== 'closed';
    if (usable() && tr && tr.readyState === 'live' && !tr.muted) {
      try { await withTimeout(this.ctx.resume(), 700, 'reprise'); } catch { /* */ }
      if (await this.waitPacket(700)) return 'reprise';
    }
    if (usable()) {
      try {
        const s = await withTimeout(navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, sampleRate: 16000, ...this.constraints } }), 5000, 'micro');
        try { this.stream?.getTracks().forEach((t) => t.stop()); } catch { /* */ }
        this.stream = s;
        try { this.src?.disconnect(); } catch { /* */ }
        this.src = this.ctx.createMediaStreamSource(s);
        this.src.connect(this.node);
        this.ctx.resume?.()?.catch?.(() => {});
        if (await this.waitPacket(1000)) return 'piste';
      } catch { /* étape suivante */ }
    }
    await this.reset();
    if (await this.waitPacket(1500)) return 'neuf';
    throw new Error('le son ne revient pas');
  }

  // Réglages réellement appliqués par le téléphone (iOS en impose parfois)
  settings() { return this.stream?.getAudioTracks()[0]?.getSettings?.() || {}; }

  async setConstraints(c) {
    Object.assign(this.constraints, c);
    const track = this.stream?.getAudioTracks()[0];
    if (!track) return {};
    try { await track.applyConstraints({ ...this.constraints }); } catch { /* certains navigateurs refusent : on rouvre */ }
    const s = track.getSettings?.() || {};
    const applied = Object.keys(c).every((k) => s[k] === undefined || s[k] === this.constraints[k]);
    if (!applied) {
      this.stream.getTracks().forEach((t) => t.stop());
      return this.openMic();
    }
    return s;
  }

  onPacket({ pcm, db }) {
    const t = performance.now();
    this.lastPacket = t;
    if (db > -100) this.lastSound = t;
    this.ring.push({ pcm, db, t });
    if (this.ring.length > RING_PACKETS) this.ring.shift();
    this.levels.push(db);
    if (this.levels.length > 100) this.levels.shift();
    // Bruit de fond en continu, seulement hors écoute (la voix du joueur ne doit pas le gonfler)
    if (!this.busy && this.autoNoise) {
      this.idle.push(db);
      if (this.idle.length > NOISE_PACKETS) this.idle.shift();
      if (this.idle.length >= 20 && this.idle.length % 5 === 0) {
        const s = [...this.idle].sort((a, b) => a - b);
        this.noiseDb = s[Math.floor(s.length / 2)];
      }
    }
    this.onLevel(db);
    for (const l of this.listeners) l(pcm, db, t);
  }

  // Bruit de fond : médiane du niveau sur la durée demandée
  async measureNoise(ms = 2000) {
    const from = performance.now();
    const before = this.levels.length;
    await new Promise((r) => setTimeout(r, ms));
    const n = Math.max(1, Math.min(this.levels.length, Math.round((performance.now() - from) / PACKET_MS), this.levels.length - before + 100));
    const s = this.levels.slice(-n).sort((a, b) => a - b);
    this.noiseDb = s.length ? s[Math.floor(s.length / 2)] : null;
    return this.noiseDb;
  }

  get loudRoom() { return this.noiseDb != null && this.noiseDb > LOUD_ROOM_DB; }

  // Porte d'envoi : sous le seuil, le paquet devient du silence (envoyé quand même, pour garder les temps alignés).
  // Elle reste ouverte 250 ms après la voix pour ne pas rogner les fins de mots.
  // Seuil adaptatif : la voix la plus forte de l'appui (celle du porteur, collée au micro) passe toujours,
  // même quand le téléphone remonte le bruit de fond (gain automatique de l'iPhone) ; ce qui est 8 dB plus bas est coupé.
  gate(pcm, db) {
    if (this.gateDb == null || (this.noiseDb == null && this.minDb == null)) { this.passed++; return pcm; }
    let thr = this.noiseDb == null ? -Infinity : this.noiseDb + this.gateDb;
    if (this.peak != null) thr = Math.min(thr, Math.max(this.noiseDb + 3, this.peak - 8));
    if (this.minDb != null) thr = Math.max(thr, this.minDb);
    if (db >= thr) { this.hang = HANG_PACKETS; this.passed++; return pcm; }
    if (this.hang > 0) { this.hang--; this.passed++; return pcm; }
    // Sous le seuil : atténué de 30 dB plutôt que remplacé par du silence pur (03/11, audit Fable : les coupures
    // franches perturbent le moteur ; à −30 dB la musique et les voisins restent inaudibles pour lui)
    const src = new Int16Array(pcm), out = new Int16Array(src.length);
    for (let i = 0; i < src.length; i++) out[i] = Math.round(src[i] * GATE_FLOOR);
    return out.buffer;
  }

  // Écoute « à vide » d'un appui (sans service) : seulement le début de parole. Sert à la dictée Safari au banc.
  watchSpeech(t0, cb, maxMs = 10000) {
    const self = this;
    let onset = null, voiced = false, above = 0, aboveT = 0;
    const look = (db, t) => {
      if (this.noiseDb == null) return;
      if (!voiced && db >= this.noiseDb + GATE_DB) { voiced = true; cb.onVoice?.(); }
      if (onset != null) return;
      // Début de parole : 2 paquets de suite au-dessus du seuil (pas un éclat de rire isolé)
      if (db >= this.noiseDb + ONSET_DB) {
        if (!above) aboveT = t;
        if (++above >= 2) { onset = Math.round(aboveT - PACKET_MS - t0); cb.onSpeech?.(onset); }
      } else above = 0;
    };
    for (const p of this.ring) look(p.db, p.t);
    const l = (pcm, db, t) => look(db, t);
    this.listeners.add(l);
    const stop = () => this.listeners.delete(l);
    setTimeout(stop, maxMs + 1000);
    return { stop, get onset() { return onset; }, get voiced() { return voiced || self.noiseDb == null; } };
  }

  // Enregistrement d'un appui, sans moteur (banc d'essai) : exactement le son qu'un appui enverrait
  // (200 ms d'avant, même porte d'envoi, même seuil adaptatif). Renvoie { stop(), done: Promise<{ packets, onset, ms }> }.
  record(maxMs = 6000) {
    const t0 = performance.now();
    let onset = null, resolve;
    const done = new Promise((r) => { resolve = r; });
    const speech = this.watchSpeech(t0, { onSpeech: (ms) => { onset = ms; } }, maxMs);
    this.busy++;
    this.hang = 0; this.passed = 0; this.peak = null;
    const packets = this.ring.map((p) => this.gate(p.pcm, p.db));
    this.peak = -120;
    const feed = (pcm, db) => { if (db > this.peak) this.peak = db; packets.push(this.gate(pcm, db)); };
    this.listeners.add(feed);
    let over = false;
    const stop = () => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      this.listeners.delete(feed); speech.stop();
      this.busy = Math.max(0, this.busy - 1);
      resolve({ packets, onset, ms: Math.round(performance.now() - t0), passed: this.passed, noise: this.noiseDb, peak: this.peak });
    };
    const timer = setTimeout(stop, maxMs);
    return { stop, done, t0 };
  }

  // Un appui : écoute jusqu'à maxMs avec le moteur donné, renvoie { stop(), abort() }.
  // cb : onOpen(ms), onPartial(text), onFinal(text), onTurn(msg), onSpeech(ms), onVoice(), onError(code, msg), onEnd({ why })
  // cb.onRetry(code, msg) : la session est tombée, une nouvelle est ouverte avec tout le son déjà capté.
  // retries : nombre de nouvelles tentatives (1 par défaut) avant d'abandonner l'appui.
  press(engine, opts, cb = {}, maxMs = 10000, retries = 1) {
    if (!this.ready) { cb.onError?.('micro', 'micro non ouvert'); cb.onEnd?.({}); return { stop() {}, abort() {} }; }
    const t0 = performance.now();
    const speech = this.watchSpeech(t0, cb, maxMs);
    this.busy++;
    // Zéro de l'audio de la session : début du premier paquet envoyé (200 ms avant l'appui au plus)
    const tAudio0 = this.ring.length ? this.ring[0].t - PACKET_MS : t0;
    this.hang = 0; this.passed = 0; this.peak = null; // les 200 ms d'avant l'appui : seuil fixe (pas de voix voisine)
    const noiseAtPress = this.noiseDb;
    const captured = this.ring.map((p) => this.gate(p.pcm, p.db)); // tout le son de l'appui (200 ms d'avant compris)
    // Niveau de chaque paquet (23/11) : sert à reconnaître l'écho d'un voisin (sa voix, plus faible, captée par ce téléphone)
    const levels = this.ring.map((p) => ({ t: p.t, db: p.db }));
    this.peak = -120;
    let ws = null, open = false, done = false, stopping = false, sent = 0, attempt = 0, gen = 0;
    let stopTimer = null, openTimer = null, endTimer = null, startTimer = null;
    const finish = (why) => {
      if (done) return;
      done = true;
      this.busy = Math.max(0, this.busy - 1);
      clearTimeout(stopTimer); clearTimeout(openTimer); clearTimeout(endTimer); clearTimeout(startTimer);
      this.listeners.delete(feed); speech.stop();
      try { ws?.close(); } catch { /* */ }
      cb.onEnd?.({ why, sent, attempts: attempt + 1, ms: Math.round(performance.now() - t0), passed: this.passed, noise: noiseAtPress, peak: this.peak, rate: this.ctx?.sampleRate });
    };
    // Échec : nouvelle session tant qu'il reste une tentative et que l'écoute n'est pas finie
    const fail = (code, msg) => {
      if (done) return;
      // Connexion refusée ou jamais démarrée : le jeton est peut-être périmé, le prochain essai en demande un neuf
      if (['socket', 'ouverture', 'demarrage', 'erreur'].includes(code)) engine.invalidate?.();
      if (attempt < retries && !stopping && code !== 'lent') {
        attempt++;
        cb.onRetry?.(code, msg);
        const old = ws; ws = null; open = false;
        if (old) { old.onclose = old.onerror = old.onmessage = null; try { old.close(); } catch { /* */ } }
        clearTimeout(openTimer);
        connect();
        return;
      }
      cb.onError?.(code, msg);
      finish(code);
    };
    const feed = (pcm, db) => {
      if (db > this.peak) this.peak = db;
      levels.push({ t: performance.now(), db });
      const out = this.gate(pcm, db);
      captured.push(out);
      if (open) { ws.send(out); sent++; return; }
      if (captured.length > MAX_PENDING + RING_PACKETS + 100) fail('lent', 'connexion trop lente');
    };
    this.listeners.add(feed);

    const stopSending = () => {
      if (done || stopping) return;
      stopping = true;
      this.listeners.delete(feed);
      if (open) { try { engine.stop(ws, { sent }); } catch { /* */ } }
      endTimer = setTimeout(() => finish('fin'), engine.afterStopMs || 600);
    };
    stopTimer = setTimeout(stopSending, maxMs);
    const ctx = { cb, finish, fail, t0, stopSending, ready: () => {} };

    const connect = async () => {
      const my = ++gen;
      let session;
      try { session = await engine.session(opts); } catch (e) { if (my === gen) fail('session', e.message); return; }
      if (done || my !== gen) return;
      let sock;
      try { sock = session.protocols ? new WebSocket(session.url, session.protocols) : new WebSocket(session.url); } catch (e) { return fail('socket', e.message); }
      ws = sock;
      sock.binaryType = 'arraybuffer';
      openTimer = setTimeout(() => { if (!open && my === gen) fail('ouverture', `${engine.name} ne répond pas`); }, OPEN_TIMEOUT_MS);
      // Tout le son déjà capté depuis l'appui (y compris après une coupure), puis le direct
      const go = () => {
        if (my !== gen || open) return;
        open = true;
        cb.onOpen?.(Math.round(performance.now() - t0));
        for (const p of captured) { sock.send(p); sent++; }
        if (stopping) { try { engine.stop(sock, { sent }); } catch { /* */ } }
      };
      sock.onopen = () => {
        if (my !== gen) return;
        clearTimeout(openTimer);
        engine.onOpen?.(sock);
        // Certains moteurs (Speechmatics) attendent un message de démarrage et sa confirmation avant le son
        if (engine.start) {
          ctx.ready = () => { clearTimeout(startTimer); go(); };
          engine.start(sock, opts);
          // Pas de confirmation de démarrage en 2 s : on refait un essai plutôt que de perdre l'appui (audit du 23/11)
          startTimer = setTimeout(() => { if (!open && my === gen) fail('demarrage', `${engine.name} ne démarre pas`); }, 2000);
        } else go();
      };
      sock.onmessage = (e) => {
        if (my !== gen) return;
        let m;
        try { m = JSON.parse(typeof e.data === 'string' ? e.data : new TextDecoder().decode(e.data)); } catch { return; }
        engine.handle(m, ctx);
      };
      sock.onerror = () => { if (!open && my === gen) fail('socket', `connexion à ${engine.name} impossible`); };
      sock.onclose = (e) => {
        if (done || my !== gen) return;
        if (!open) return fail('socket', `connexion refusée (${e.code}${e.reason ? ' ' + e.reason : ''})`);
        if (!stopping) return fail('coupure', `connexion coupée (${e.code}${e.reason ? ' ' + e.reason : ''})`);
        finish('fin');
      };
    };
    connect();

    // Niveau le plus fort entre deux instants (horloge du téléphone), et bruit de fond au moment de l'appui
    const levelAt = (from, to) => {
      let best = null;
      for (const x of levels) if (x.t >= from && x.t - PACKET_MS <= to && (best == null || x.db > best)) best = x.db;
      return best;
    };
    return { stop: stopSending, abort: () => finish('annulé'), t0, tAudio0, levelAt, noise: noiseAtPress };
  }
}

// Compatibilité : l'ancien nom
export { VoixDirecte as VoixGladia };
