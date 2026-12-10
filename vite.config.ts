// Vite : deux pages (écran principal et téléphone). En développement, les fonctions edge de netlify/edge-functions
// répondent sous /api/… (comme sur Netlify), et /j/CODE ouvre la page joueur.
import { defineConfig, type Plugin } from 'vite';
import { resolve } from 'node:path';

const EDGE: Record<string, string> = {
  '/api/ably-token': './netlify/edge-functions/ably-token.js',
  '/api/game-pass': './netlify/edge-functions/game-pass.js',
  '/api/speechmatics-token': './netlify/edge-functions/speechmatics-token.js',
  '/api/voix': './netlify/edge-functions/voix.js',
  '/api/bruitage': './netlify/edge-functions/bruitage.js',
};

function netlifyLocal(): Plugin {
  return {
    name: 'netlify-local',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url || '/', 'http://' + (req.headers.host || 'localhost'));
        if (/^\/j\/[A-Za-z]{4}\/?$/.test(url.pathname)) { req.url = '/play.html' + url.search; return next(); }
        const file = EDGE[url.pathname];
        if (!file) return next();
        try {
          const mod = await server.ssrLoadModule(file);
          const chunks: Buffer[] = [];
          if (req.method === 'POST') for await (const c of req) chunks.push(c as Buffer);
          const headers: Record<string, string> = {};
          for (const h of ['content-type', 'origin']) if (req.headers[h]) headers[h] = String(req.headers[h]);
          const r: Response = await mod.default(new Request(url.href, { method: req.method, headers, body: chunks.length ? Buffer.concat(chunks) : undefined }));
          res.statusCode = r.status;
          r.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(Buffer.from(await r.arrayBuffer()));
        } catch (e) {
          res.statusCode = 500;
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify({ error: (e as Error).message }));
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [netlifyLocal()],
  server: { host: true, port: 8888 },
  build: {
    rollupOptions: {
      input: { console: resolve(import.meta.dirname, 'index.html'), joueur: resolve(import.meta.dirname, 'play.html'), voix: resolve(import.meta.dirname, 'voix-test.html') },
    },
  },
});
