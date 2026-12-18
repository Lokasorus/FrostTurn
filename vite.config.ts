import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { createApi } from './server/api';
import { MemoryRepository } from './server/repository';

function localApi(): Plugin {
  const api = createApi(new MemoryRepository());
  return {
    name: 'frostturn-local-api',
    configureServer(server) { server.middlewares.use(handle); },
    configurePreviewServer(server) { server.middlewares.use(handle); },
  };

  function handle(incoming: import('node:http').IncomingMessage, outgoing: import('node:http').ServerResponse, next: () => void) {
    if (!incoming.url?.startsWith('/api/')) return next();
    void (async () => {
      let raw = '';
      for await (const chunk of incoming) {
        raw += chunk.toString();
        if (raw.length > 12_000) {
          outgoing.writeHead(413).end();
          return;
        }
      }
      const headers = new Headers();
      if (incoming.headers.authorization) headers.set('authorization', incoming.headers.authorization);
      const response = await api(new Request(`http://localhost${incoming.url}`, { method: incoming.method, headers, body: raw || undefined }));
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      outgoing.end(await response.text());
    })().catch(() => outgoing.writeHead(500).end());
  }
}

export default defineConfig({ plugins: [react(), localApi()] });
