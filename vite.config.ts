import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { createApi } from './server/api.ts';
import { MemoryRepository } from './server/repository.ts';
import { testLinkSealer } from './server/link-crypto.ts';

function localApi(): Plugin {
  const api = createApi(new MemoryRepository(), { mode: 'local' }, false, testLinkSealer());
  return {
    name: 'frostturn-local-api',
    configureServer(server) { server.middlewares.use(handle); },
  };

  function handle(incoming: import('node:http').IncomingMessage, outgoing: import('node:http').ServerResponse, next: () => void) {
    if (!incoming.url?.startsWith('/api/')) return next();
    void (async () => {
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of incoming) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        size += buffer.length;
        if (size > 12_000) {
          outgoing.writeHead(413).end();
          return;
        }
        chunks.push(buffer);
      }
      const headers = new Headers();
      for (const name of ['authorization', 'content-type', 'idempotency-key', 'if-match']) {
        const value = incoming.headers[name];
        if (typeof value === 'string') headers.set(name, value);
      }
      const operatorId = incoming.url?.startsWith('/api/operator/') && incoming.headers.authorization === 'Bearer local-operator' ? 'local-operator' : undefined;
      const response = await api(new Request(`http://localhost${incoming.url}`, { method: incoming.method, headers, body: size ? Buffer.concat(chunks).toString('utf8') : undefined }), operatorId);
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      outgoing.end(await response.text());
    })().catch(() => outgoing.writeHead(500).end());
  }
}

export default defineConfig(({ command, mode, isPreview }) => {
  if (command === 'build') {
    const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env };
    const forbidden = ['AUTH_BYPASS', 'MOCK_AUTH', 'AUTH_MOCK', 'IN_MEMORY', 'IN_MEMORY_FALLBACK', 'MEMORY_FALLBACK', 'LOCAL_AUTH', 'DEV_OPERATOR'];
    for (const [name, value] of Object.entries(env)) {
      const flag = name.replace(/^(?:VITE_)?(?:FROSTTURN_)?(?:ENABLE_)?/, '');
      if (forbidden.includes(flag) && !/^(?:false|0|off|no)?$/i.test(value ?? '')) throw new Error(`Production build blocked by ${name}.`);
    }
    if (mode !== 'production' || process.env.NODE_ENV === 'development') throw new Error('Only production mode may build FrostTurn.');
  }
  return { plugins: [react(), ...(command === 'serve' && !isPreview ? [localApi()] : [])] };
});
