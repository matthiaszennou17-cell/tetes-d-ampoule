// Lecture d'une variable d'environnement, sur Netlify (Deno) comme en local (Node).
export function getEnv(name) {
  try { const v = globalThis.Netlify?.env?.get(name); if (v) return v; } catch { /* */ }
  try { if (typeof process !== 'undefined') return process.env[name]; } catch { /* */ }
  return undefined;
}

export const json = (obj, status = 200, extra = {}) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra },
  });
