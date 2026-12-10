// POST /api/bruitage { texte, duree_s? } → { audio (mp3 base64) }
// Bruitages de plateau générés par ElevenLabs (sound-generation), pour les écouter et choisir. La clé reste sur
// Netlify ; elle doit avoir l'accès « Sound Effects ». Même garde-fous que /api/voix (même origine, texte court).
import { getEnv, json } from '../lib/env.js';

export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST attendu' }, 405);
  const url = new URL(req.url);
  const origin = req.headers.get('origin');
  if (origin && new URL(origin).host !== url.host) return json({ error: 'origine refusée' }, 403);
  const cle = getEnv('ELEVENLABS_API_KEY');
  if (!cle) return json({ error: 'ELEVENLABS_API_KEY manquante sur Netlify' }, 500);
  let corps;
  try { corps = await req.json(); } catch { return json({ error: 'JSON attendu' }, 400); }
  const texte = String(corps?.texte || '').trim();
  if (!texte || texte.length > 450) return json({ error: 'description vide ou trop longue (450 caractères max)' }, 400);
  const body = { text: texte, prompt_influence: 0.5 };
  const d = Number(corps?.duree_s);
  if (d >= 0.5 && d <= 22) body.duration_seconds = d;
  const r = await fetch('https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128', {
    method: 'POST',
    headers: { 'xi-api-key': cle, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!r.ok) return json({ error: `ElevenLabs a refusé (${r.status}) : ${(await r.text()).slice(0, 300)}` }, 502);
  const bytes = new Uint8Array(await r.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return json({ audio: btoa(bin) });
};

export const config = { path: '/api/bruitage' };
