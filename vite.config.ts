import { defineConfig, loadEnv, type Plugin, type ViteDevServer } from 'vite';
import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * Local dev middleware for /api/notifications and /api/autopsy.
 * It loads the exact same handler as the Vercel functions, with env loaded from
 * .env on the server side only (never exposed through the VITE_ prefix).
 */
function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer | string) => chunks.push(typeof c === 'string' ? Buffer.from(c) : c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function apiDevPlugin(): Plugin {
  return {
    name: 'cooked-dev-api',
    configureServer(server: ViteDevServer) {
      const attach = () => {
        server.middlewares.use(async (req: IncomingMessage, res: ServerResponse, next) => {
          const url = (req.url ?? '').split('?')[0];
          if (url !== '/api/notifications' && url !== '/api/autopsy') return next();

          if (req.method !== 'POST') {
            res.statusCode = 405;
            res.setHeader('content-type', 'application/json');
            res.end(JSON.stringify({ error: 'method_not_allowed' }));
            return;
          }

          try {
            const raw = await readBody(req);
            let body: unknown;
            try {
              body = JSON.parse(raw);
            } catch {
              res.statusCode = 400;
              res.setHeader('content-type', 'application/json');
              res.end(JSON.stringify({ error: 'bad_json' }));
              return;
            }

            const fileEnv = loadEnv(server.config.mode, server.config.root, '');
            const env: Record<string, string | undefined> = { ...process.env, ...fileEnv };
            const mod = (await server.ssrLoadModule('/api/_lib/core.ts')) as typeof import('./api/_lib/core');
            const out = url.endsWith('/autopsy')
              ? await mod.handleAutopsy(body, env)
              : await mod.handleNotifications(body, env);

            res.statusCode = out.status;
            res.setHeader('content-type', 'application/json');
            res.setHeader('cache-control', 'no-store');
            res.end(JSON.stringify(out.body));
          } catch {
            res.statusCode = 500;
            res.setHeader('content-type', 'application/json');
            res.end(JSON.stringify({ error: 'server_error' }));
          }
        });
      };
      // run before Vite's internal middlewares so /api/* is never treated as SPA fallback
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? '').split('?')[0];
        if (url === '/api/notifications' || url === '/api/autopsy') return next();
        next();
      });
      attach();
    },
  };
}

export default defineConfig({
  plugins: [apiDevPlugin()],
  server: { host: true, port: 5173, strictPort: false },
  preview: { host: true, port: 4173 },
  build: { target: 'es2022' },
});
