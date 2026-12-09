// GET /api/game-pass?code=ABCD — laissez-passer de la partie, demandé par la console et transmis aux téléphones.
import { getEnv, json } from '../lib/env.js';
import { makePass } from '../lib/pass.js';

export default async (req) => {
  const url = new URL(req.url);
  const code = (url.searchParams.get('code') || '').toUpperCase();
  if (!/^[A-Z]{4}$/.test(code)) return json({ error: 'code de partie attendu (4 lettres)' }, 400);
  const origin = req.headers.get('origin');
  if (origin && new URL(origin).host !== url.host) return json({ error: 'origine refusée' }, 403);
  try { return json(await makePass(getEnv, code)); } catch (e) { return json({ error: e.message }, 500); }
};

export const config = { path: '/api/game-pass' };
