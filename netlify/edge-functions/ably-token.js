// /api/ably-token — délivre un jeton temps réel limité aux canaux du jeu.
import { getEnv, json } from '../lib/env.js';
import { createTokenRequest } from '../lib/ably-sign.js';

export default async (req) => {
  const apiKey = getEnv('ABLY_API_KEY');
  if (!apiKey) return json({ error: 'ABLY_API_KEY manquante dans les variables d’environnement Netlify' }, 500);
  const url = new URL(req.url);
  if (url.searchParams.has('check')) return json({ ok: true });
  const clientId = (url.searchParams.get('clientId') || '').replace(/[^\w-]/g, '').slice(0, 64);
  try {
    const tr = await createTokenRequest({
      apiKey,
      clientId,
      capability: JSON.stringify({ 'ta:*': ['publish', 'subscribe'] }),
      ttl: 4 * 3600 * 1000,
    });
    return json(tr);
  } catch (e) {
    return json({ error: e.message }, 500);
  }
};

export const config = { path: '/api/ably-token' };
