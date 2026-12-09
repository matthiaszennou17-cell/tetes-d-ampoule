// Signature d'une « TokenRequest » Ably (HMAC-SHA256), sans SDK : la clé secrète ne quitte jamais le serveur.
const enc = (s) => new TextEncoder().encode(s);

export function randomNonce() {
  const b = crypto.getRandomValues(new Uint8Array(12));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export async function createTokenRequest({ apiKey, clientId = '', capability, ttl, timestamp = Date.now(), nonce = randomNonce() }) {
  const idx = apiKey.indexOf(':');
  if (idx < 0) throw new Error('ABLY_API_KEY mal formée (attendu « nom:secret »)');
  const keyName = apiKey.slice(0, idx);
  const secret = apiKey.slice(idx + 1);
  const text = [keyName, ttl, capability, clientId, timestamp, nonce, ''].join('\n');
  const key = await crypto.subtle.importKey('raw', enc(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc(text)));
  let bin = '';
  for (const x of sig) bin += String.fromCharCode(x);
  return { keyName, ttl, capability, clientId, timestamp, nonce, mac: btoa(bin) };
}
