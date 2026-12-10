// POST /api/voix { texte, modele? } → { audio (mp3 base64), mots: [{ debut_ms, fin_ms }], modele }
// Voix de Jean-Pierre générée par ElevenLabs avec le minutage de chaque mot (affichage mot à mot, pauses, reprise
// après un buzz). La clé ElevenLabs ne quitte jamais Netlify. Le texte arrive déjà sans balise « | » (texteVoix).
import { getEnv, json } from '../lib/env.js';
import { motsDepuisAlignement } from '../lib/alignement.js';

const MODELES = {
  eleven_multilingual_v2: { stability: 0.5, similarity_boost: 0.8, style: 0.15, use_speaker_boost: true, speed: 1 },
  eleven_flash_v2_5: { stability: 0.5, similarity_boost: 0.8, speed: 1 },
  eleven_v3: { stability: 0, similarity_boost: 0.8 }, // 0 = « Creative » : le réglage expressif retenu par j
};
const PAR_DEFAUT = 'eleven_v3';

export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST attendu' }, 405);
  const url = new URL(req.url);
  const origin = req.headers.get('origin');
  if (origin && new URL(origin).host !== url.host) return json({ error: 'origine refusée' }, 403);
  const cle = getEnv('ELEVENLABS_API_KEY');
  const voix = getEnv('ELEVENLABS_VOICE_ID');
  if (!cle || !voix) return json({ error: 'ELEVENLABS_API_KEY ou ELEVENLABS_VOICE_ID manquante sur Netlify' }, 500);
  let corps;
  try { corps = await req.json(); } catch { return json({ error: 'JSON attendu' }, 400); }
  const texte = String(corps?.texte || '').replace(/\s+/g, ' ').trim();
  if (!texte || texte.length > 700) return json({ error: 'texte vide ou trop long (700 caractères max)' }, 400);
  const modele = MODELES[corps?.modele] ? corps.modele : PAR_DEFAUT;
  const reglages = { ...MODELES[modele], ...(typeof corps?.stabilite === 'number' ? { stability: corps.stabilite } : {}) };

  const body = { text: texte, model_id: modele, voice_settings: reglages };
  if (modele !== 'eleven_multilingual_v2') body.language_code = 'fr';
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voix)}/with-timestamps?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': cle, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const brut = await r.text();
  if (!r.ok) return json({ error: `ElevenLabs a refusé (${r.status}) : ${brut.slice(0, 300)}`, modele }, 502);
  let d;
  try { d = JSON.parse(brut); } catch { return json({ error: 'réponse ElevenLabs illisible' }, 502); }
  return json({ audio: d.audio_base64, mots: motsDepuisAlignement(texte, d.alignment || d.normalized_alignment), modele });
};

export const config = { path: '/api/voix' };
