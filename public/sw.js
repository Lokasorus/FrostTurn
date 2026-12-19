const shell = 'frostturn-shell-v1';
const snapshots = 'frostturn-grower-v1';
const core = ['/', '/fonts/manrope.woff2', '/fonts/baskervville.woff2', '/fonts/noto-sans-devanagari.woff2', '/manifest.webmanifest', '/frostturn-icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(shell);
    await cache.addAll(core);
    const root = await cache.match('/');
    const html = await root?.text() ?? '';
    const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((entry) => entry[1]);
    await cache.addAll(assets);
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name.startsWith('frostturn-') && ![shell, snapshots].includes(name)) await caches.delete(name);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'FROSTTURN_APPLY_UPDATE') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname === '/api/grower' && !url.search && request.headers.has('Authorization')) {
    event.respondWith(ticket(request));
    return;
  }
  if (url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate' && (['/', '/sample'].includes(url.pathname) || /^\/g\/[^/]+$/.test(url.pathname))) {
    event.respondWith(documentResponse(request));
    return;
  }
  if (/^\/(assets|fonts)\//.test(url.pathname) || core.includes(url.pathname) || url.pathname === '/mustard-field.webp') event.respondWith(staticResponse(request));
});

async function documentResponse(request) {
  const cache = await caches.open(shell);
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put('/', response.clone());
    return response;
  } catch {
    return await cache.match('/') ?? new Response('FrostTurn is unavailable offline.', { status: 503 });
  }
}

async function staticResponse(request) {
  const cache = await caches.open(shell);
  const local = await cache.match(request);
  if (local) return local;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

async function ticket(request) {
  const scope = request.headers.get('Authorization').match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
  if (!scope) return fetch(request);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(scope));
  const key = new URL('/_cached-grower/' + [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join(''), self.location.origin);
  const cache = await caches.open(snapshots);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const response = await fetch(request, { signal: controller.signal });
    if (response.status === 401 || response.status === 404) await cache.delete(key);
    if (response.ok) {
      const copy = await response.clone().json();
      if (Number.isFinite(copy.linkExpiresAt) && copy.linkExpiresAt > Date.now() / 1000) {
        const headers = new Headers(response.headers);
        headers.set('X-FrostTurn-Cached-At', new Date().toISOString());
        headers.set('X-FrostTurn-Expires-At', String(copy.linkExpiresAt));
        await cache.put(key, new Response(JSON.stringify(copy), { headers }));
        const keys = await cache.keys();
        for (const entry of keys.slice(0, Math.max(0, keys.length - 24))) await cache.delete(entry);
      }
      return response;
    }
    if (response.status < 500) return response;
  } catch {
    // The same capability can read its saved copy until the recorded expiry.
  } finally { clearTimeout(timer); }
  const saved = await cache.match(key);
  if (saved && Number(saved.headers.get('X-FrostTurn-Expires-At')) > Date.now() / 1000) return saved;
  if (saved) await cache.delete(key);
  return new Response(JSON.stringify({ error: 'No saved grower schedule is available.', code: 'OFFLINE_NO_COPY' }), {
    status: 503, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}
