// Copié du blindtest « qui-chante » (public/js/voix-moteurs.js), sans changement.
// Moteurs de transcription en direct testés au banc à côté d'AssemblyAI : Deepgram (Nova-3) et Speechmatics.
// Même interface que assemblyEngine (voix-assemblyai.js), utilisable par VoixDirecte.press et par runClip :
//   session(opts) → { url, protocols? } ; start?(ws, opts) puis ctx.ready() ; handle(m, ctx) ; stop(ws, { sent }).
// Chaque moteur renvoie ses résultats au format des tours d'AssemblyAI, pour que le jeu et le banc les jugent pareil :
//   cb.onTurn({ words: [{ text, word_is_final, confidence, start (ms) }], transcript, end_of_turn })
//
// Deepgram — vérifié le 29/10/2026 (developers.deepgram.com) : wss://api.deepgram.com/v1/listen, jeton temporaire
// passé en sous-protocole ['bearer', jeton] ; model=nova-3, language=multi (français + anglais) ou fr,
// encoding=linear16, sample_rate=16000, interim_results=true, endpointing (ms), keyterm (répété, Nova-3) ;
// messages Results { channel.alternatives[0].words[{ word, punctuated_word, start (s), confidence }], is_final, speech_final } ;
// fin : { type: 'CloseStream' }.
// Speechmatics — vérifié le 29/10/2026 (docs.speechmatics.com, @speechmatics/real-time-client 8.4) :
// wss://eu.rt.speechmatics.com/v2?jwt=… ; StartRecognition { audio_format { type: 'raw', encoding: 'pcm_s16le',
// sample_rate }, transcription_config { language, enable_partials, max_delay, operating_point, additional_vocab
// [{ content, sounds_like }], conversation_config { end_of_utterance_silence_trigger } } } ; attendre RecognitionStarted ;
// son en binaire ; AddPartialTranscript / AddTranscript { results[{ type, start_time (s), alternatives[{ content, confidence }] }] },
// EndOfUtterance, EndOfTranscript, Error { type, reason } ; fin : { message: 'EndOfStream', last_seq_no }.

function tokenSource(path, auth) {
  let tok = null, renew = null;
  // Durées comptées avec Date.now() (24/11, audit Fable : performance.now() s'arrête pendant la veille de l'iPhone,
  // un jeton expiré passait pour valable) ; demande bornée à 3 s
  const fetchToken = () => {
    const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const tm = ac ? setTimeout(() => ac.abort(), 3000) : null;
    const p = fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(auth()), signal: ac?.signal })
      .finally(() => clearTimeout(tm))
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok || !d.token) throw new Error(d.error || `jeton refusé (${r.status})`);
        return d;
      });
    tok = { p, until: Date.now() + 25000 }; // jetons de 60 s : renouvelés bien avant
    // Jeton plus long annoncé par le serveur (Speechmatics : 10 min depuis le 03/11) : gardé jusqu'à 2 min avant la fin
    p.then((d) => {
      if (tok?.p !== p || !(d.expiresIn > 180)) return;
      tok.until = Date.now() + (d.expiresIn - 120) * 1000;
      // Renouvelé en arrière-plan avant l'expiration (24/11 : sinon le premier appui suivant attendait 2 à 3 s,
      // sur tous les téléphones à la fois, toutes les 8 minutes)
      clearTimeout(renew);
      renew = setTimeout(() => { if (tok?.p === p && document.visibilityState !== 'hidden') fetchToken(); }, Math.max(30000, tok.until - Date.now() - 30000));
    }, () => { tok = null; });
    return p;
  };
  return {
    prepare() { if (!tok || Date.now() > tok.until) fetchToken(); },
    // Connexion refusée avec ce jeton : on n'en veut plus, le prochain essai en demande un neuf
    invalidate() { tok = null; },
    // Un refus passager du service (502 constaté chez Speechmatics le 29/10) : une seconde tentative
    async get() {
      if (!tok || Date.now() > tok.until) fetchToken();
      try { return (await tok.p).token; } catch { await new Promise((r) => setTimeout(r, 400)); return (await fetchToken()).token; }
    },
  };
}

export async function configured(path) {
  try { return !!(await (await fetch(path + '?check=1', { cache: 'no-store' })).json()).configured; } catch { return false; }
}

// Tour en cours : mots définitifs accumulés + mots provisoires du moment ; remis à zéro après une fin de phrase
function turnBuilder(cb) {
  let finals = [];
  return {
    push(words, isFinal, endOfTurn) {
      if (isFinal) finals = finals.concat(words);
      const all = isFinal ? finals : finals.concat(words);
      cb.onTurn?.({ words: all, transcript: all.map((w) => w.text).join(' '), end_of_turn: !!endOfTurn });
      if (endOfTurn) finals = [];
    },
    end() { if (finals.length) { cb.onTurn?.({ words: finals, transcript: finals.map((w) => w.text).join(' '), end_of_turn: true }); finals = []; } },
    reset() { finals = []; },
  };
}

// ---------- Deepgram ----------
export function deepgramEngine({ auth = () => ({}) } = {}) {
  const T = tokenSource('/api/deepgram-token', auth);
  return {
    name: 'deepgram',
    afterStopMs: 1500,
    prepare: T.prepare,
    invalidate: T.invalidate,
    async session(opts) {
      const token = await T.get();
      const q = new URLSearchParams({
        model: opts.model || 'nova-3', language: opts.language || 'multi', encoding: 'linear16', sample_rate: '16000', channels: '1',
        interim_results: 'true', endpointing: String(opts.minTurnSilence || 300), punctuate: 'false', smart_format: 'false',
      });
      for (const k of (opts.keyterms || []).slice(0, 100)) q.append('keyterm', k);
      return { url: 'wss://api.deepgram.com/v1/listen?' + q.toString(), protocols: ['bearer', token] };
    },
    handle(m, ctx) {
      ctx.dg ||= turnBuilder(ctx.cb);
      if (m.type === 'Results') {
        const alt = m.channel?.alternatives?.[0];
        const words = (alt?.words || []).map((w) => ({ text: w.punctuated_word || w.word, word_is_final: !!m.is_final, confidence: w.confidence, start: Math.round((w.start || 0) * 1000), end: w.end != null ? Math.round(w.end * 1000) : null }));
        if (!words.length && !m.speech_final) return;
        ctx.dg.push(words, !!m.is_final, !!m.speech_final);
      } else if (m.type === 'Metadata') {
        ctx.dg.end();
        ctx.cb.onTermination?.({ session_duration_seconds: m.duration ?? null });
      } else if (m.type === 'Error' || m.err_msg) {
        ctx.fail('erreur', m.description || m.err_msg || m.message || 'erreur Deepgram');
      }
    },
    stop(ws) { ws.send(JSON.stringify({ type: 'CloseStream' })); },
  };
}

// ---------- Speechmatics ----------
// opts.vocab : [{ content, sounds_like? }] ou noms simples
export function speechmaticsEngine({ auth = () => ({}) } = {}) {
  const T = tokenSource('/api/speechmatics-token', auth);
  return {
    name: 'speechmatics',
    afterStopMs: 2500,
    prepare: T.prepare,
    invalidate: T.invalidate,
    async session() {
      const token = await T.get();
      return { url: 'wss://eu.rt.speechmatics.com/v2?jwt=' + encodeURIComponent(token) };
    },
    start(ws, opts) {
      const tc = {
        language: opts.language || 'fr', enable_partials: true, max_delay: opts.maxDelay || 0.7, operating_point: 'enhanced', // max_delay 0,7 s (30/10) : minimum autorisé, mots définitifs plus tôt
        conversation_config: { end_of_utterance_silence_trigger: (opts.minTurnSilence || 300) / 1000 },
      };
      const vocab = (opts.vocab || (opts.keyterms || []).map((k) => ({ content: k }))).slice(0, 1000);
      if (vocab.length) tc.additional_vocab = vocab;
      ws.send(JSON.stringify({ message: 'StartRecognition', audio_format: { type: 'raw', encoding: 'pcm_s16le', sample_rate: 16000 }, transcription_config: tc }));
    },
    handle(m, ctx) {
      ctx.sm ||= turnBuilder(ctx.cb);
      const words = () => (m.results || []).filter((r) => r.type === 'word' && r.alternatives?.length)
        .map((r) => ({ text: r.alternatives[0].content, word_is_final: m.message === 'AddTranscript', confidence: r.alternatives[0].confidence, start: Math.round((r.start_time || 0) * 1000), end: r.end_time != null ? Math.round(r.end_time * 1000) : null }));
      if (m.message === 'RecognitionStarted') { ctx.cb.onBegin?.({ id: m.id, model: 'speechmatics' }); ctx.ready(); }
      else if (m.message === 'AddPartialTranscript') { const w = words(); if (w.length) ctx.sm.push(w, false, false); }
      else if (m.message === 'AddTranscript') { const w = words(); if (w.length) ctx.sm.push(w, true, false); }
      else if (m.message === 'EndOfUtterance') ctx.sm.push([], true, true);
      else if (m.message === 'EndOfTranscript') { ctx.sm.end(); ctx.cb.onTermination?.({}); ctx.finish('fin'); }
      else if (m.message === 'Error') ctx.fail('erreur', `${m.type || 'erreur'} : ${m.reason || 'Speechmatics'}`);
    },
    stop(ws, { sent = 0 } = {}) { ws.send(JSON.stringify({ message: 'EndOfStream', last_seq_no: sent })); },
  };
}

// ---------- Rejouer un enregistrement ----------
// Envoie les mêmes paquets (PCM 16 bits, 16 kHz, 50 ms) à un moteur, au rythme réel, et rassemble ce qu'il comprend.
// cb : onTurn(t, msDepuisDebut), onOpen(ms). Renvoie { turns, error, openMs, ms }.
export function runClip(engine, opts, packets, cb = {}, { packetMs = 50, timeoutMs = 20000 } = {}) {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const at = () => Math.round(performance.now() - t0);
    const out = { turns: [], error: '', openMs: null, ms: null };
    let ws = null, sent = 0, timer = null, done = false;
    const finish = (why) => {
      if (done) return;
      done = true;
      clearInterval(timer); clearTimeout(guard);
      try { ws?.close(); } catch { /* */ }
      out.ms = at(); out.why = why;
      resolve(out);
    };
    const fail = (code, msg) => { out.error = msg || code; finish('erreur'); };
    const guard = setTimeout(() => fail('lent', 'pas de réponse à temps'), timeoutMs);
    const ctx = {
      cb: { onTurn: (t) => { out.turns.push({ ...t, at: at() }); cb.onTurn?.(t, at()); }, onBegin: () => {}, onTermination: () => {} },
      finish, fail, ready: () => {},
    };
    const send = () => {
      out.openMs = at(); cb.onOpen?.(out.openMs);
      let i = 0;
      timer = setInterval(() => {
        if (done) return clearInterval(timer);
        if (i < packets.length) { ws.send(packets[i++]); sent++; return; }
        clearInterval(timer);
        try { engine.stop(ws, { sent }); } catch { /* */ }
        setTimeout(() => finish('fin'), (engine.afterStopMs || 600) + 1500);
      }, packetMs);
    };
    (async () => {
      let s;
      try { s = await engine.session(opts); } catch (e) { return fail('session', e.message); }
      try { ws = s.protocols ? new WebSocket(s.url, s.protocols) : new WebSocket(s.url); } catch (e) { return fail('socket', e.message); }
      ws.binaryType = 'arraybuffer';
      ws.onopen = () => { if (engine.start) { ctx.ready = send; engine.start(ws, opts); } else send(); };
      ws.onmessage = (e) => {
        let m;
        try { m = JSON.parse(typeof e.data === 'string' ? e.data : new TextDecoder().decode(e.data)); } catch { return; }
        engine.handle(m, ctx);
      };
      ws.onerror = () => { if (out.openMs == null) fail('socket', `connexion à ${engine.name} impossible`); };
      ws.onclose = (e) => { if (!done) { if (out.openMs == null) fail('socket', `connexion refusée (${e.code}${e.reason ? ' ' + e.reason : ''})`); else finish('fermé'); } };
    })();
  });
}
