import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { createApi } from './server/api.ts';
import { MemoryRepository } from './server/repository.ts';

function localApi(): Plugin {
  const api = createApi(new MemoryRepository(), { mode: 'local' });
  return {
    name: 'frostturn-local-api',
    configureServer(server) { server.middlewares.use(handle); },
    configurePreviewServer(server) { server.middlewares.use(handle); },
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
      if (incoming.headers.authorization) headers.set('authorization', incoming.headers.authorization);
      const operatorId = incoming.url?.startsWith('/api/operator/') && incoming.headers.authorization === 'Bearer local-operator' ? 'local-operator' : undefined;
      const response = await api(new Request(`http://localhost${incoming.url}`, { method: incoming.method, headers, body: size ? Buffer.concat(chunks).toString('utf8') : undefined }), operatorId);
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      outgoing.end(await response.text());
    })().catch(() => outgoing.writeHead(500).end());
  }
}

export default defineConfig({ plugins: [react(), localApi()] });
