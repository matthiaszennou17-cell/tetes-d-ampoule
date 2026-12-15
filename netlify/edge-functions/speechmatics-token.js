// POST /api/speechmatics-token — clé temporaire Speechmatics (temps réel) pour que le navigateur ouvre lui-même
// la connexion. La clé longue ne quitte jamais Netlify ; l'audio ne passe jamais ici.
// GET /api/speechmatics-token?check=1 — indique seulement si la clé est configurée (et sous quel nom).
// Vérifié le 29/10/2026 (https://docs.speechmatics.com/introduction/authentication) :
// POST https://mp.speechmatics.com/v1/api_keys?type=rt, en-tête « Authorization: Bearer <clé> », corps { ttl } (60 à 86400 s).
// Réponse : { key_value }. Dans le navigateur, la clé temporaire se passe en paramètre : wss://eu.rt.speechmatics.com/v2?jwt=…
import { json, getEnv } from '../lib/env.js';
import { findKey } from '../lib/keys.js';
import { checkPass } from '../lib/pass.js';

export default async (req) => {
  const { key, name, nettoyee } = findKey('Speechmatics_API', 'SPEECHMATICS_API_KEY', 'SPEECHMATICS_KEY', 'SPEECHMATICS_API', 'SPEECHMATICS');
  const url = new URL(req.url);
  if (req.method === 'GET' && url.searchParams.has('check')) return json({ configured: !!key, name, longueur: key.length, nettoyee });
  if (req.method !== 'POST') return json({ error: 'POST attendu' }, 405);
  if (!key) return json({ error: 'clé Speechmatics absente des variables d’environnement Netlify (Speechmatics_API)' }, 503);
  const origin = req.headers.get('origin');
  if (origin && new URL(origin).host !== url.host) return json({ error: 'origine refusée' }, 403);
  let body = {};
  try { body = await req.json(); } catch { /* */ }
  const pass = await checkPass(getEnv, body.pass);
  if (!pass.ok) return json({ error: 'accès refusé : ' + pass.why }, 401);
  try {
    const r = await fetch('https://mp.speechmatics.com/v1/api_keys?type=rt', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
      body: JSON.stringify({ ttl: 600 }), // 10 min (03/11, audit Fable) : le téléphone garde la clé ~8 min au lieu de 25 s
    });
    const text = await r.text();
    let d = null;
    try { d = JSON.parse(text); } catch { /* */ }
    if (r.status === 401 || r.status === 403) return json({ error: `Speechmatics refuse la clé ${name} enregistrée sur Netlify (${r.status}) : clé invalide ou révoquée, à remplacer` }, 502);
    if (!r.ok || !d?.key_value) return json({ error: `Speechmatics a refusé la clé temporaire (${r.status}) : ${d?.detail || d?.message || text.slice(0, 200)}` }, 502);
    return json({ token: d.key_value, expiresIn: 600 });
  } catch (e) {
    return json({ error: 'Speechmatics injoignable : ' + e.message }, 502);
  }
};

export const config = { path: '/api/speechmatics-token' };
