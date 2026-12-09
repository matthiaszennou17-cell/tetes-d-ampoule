// Laissez-passer de partie : « CODE.expiration.signature », signé HMAC-SHA256 avec le secret de la clé Ably
// (déjà présent sur Netlify, jamais envoyé au navigateur). La console en demande un pour sa partie et le transmet
// aux téléphones ; la fonction de jeton AssemblyAI ne délivre rien sans laissez-passer valide et non expiré.
const enc = (s) => new TextEncoder().encode(s);
const b64url = (bytes) => { let bin = ''; for (const x of bytes) bin += String.fromCharCode(x); return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };

function secretOf(env) {
  const own = env('QC_PASS_SECRET');
  if (own) return own;
  const ably = env('ABLY_API_KEY') || '';
  const i = ably.indexOf(':');
  return i > 0 ? ably.slice(i + 1) : '';
}

async function sign(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc(text))));
}

export async function makePass(env, code, ttlMs = 8 * 3600e3, now = Date.now()) {
  const secret = secretOf(env);
  if (!secret) throw new Error('secret absent (ABLY_API_KEY ou QC_PASS_SECRET)');
  const exp = now + ttlMs;
  return { pass: `${code}.${exp}.${await sign(secret, `${code}.${exp}`)}`, exp };
}

export async function checkPass(env, pass, now = Date.now()) {
  const secret = secretOf(env);
  if (!secret) return { ok: false, why: 'secret absent sur Netlify' };
  const m = /^([A-Z]{4})\.(\d{10,16})\.([\w-]{20,})$/.exec(String(pass || ''));
  if (!m) return { ok: false, why: 'laissez-passer absent ou mal formé' };
  if (Number(m[2]) < now) return { ok: false, why: 'laissez-passer expiré' };
  const expected = await sign(secret, `${m[1]}.${m[2]}`);
  if (expected !== m[3]) return { ok: false, why: 'laissez-passer invalide' };
  return { ok: true, code: m[1] };
}
