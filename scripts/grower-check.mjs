import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { createApi } from '../server/api.ts';
import { serveFrontend } from '../server/frontend.ts';
import { testLinkSealer } from '../server/link-crypto.ts';
import { MemoryRepository } from '../server/repository.ts';

const db = new MemoryRepository();
const api = createApi(db, undefined, false, testLinkSealer());
const filename = (path) => resolve('dist', path);
await readFile(filename('index.html'));
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname.startsWith('/api/')) {
      const request = new Request(url, { method: req.method, headers: req.headers });
      const response = await api(request);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(await response.text());
    } else {
      const response = await serveFrontend(url.pathname, req.method, async (key) => {
        try { return await readFile(filename(key)); }
        catch (failure) { if (failure.code === 'ENOENT') return null; throw failure; }
      });
      res.writeHead(response.statusCode, response.headers);
      res.end(response.isBase64Encoded ? Buffer.from(response.body, 'base64') : response.body);
    }
  } catch {
    res.writeHead(500).end();
  }
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true });
try {
  const date = '2099-12-21';
  const operatorId = 'release-preview';
  async function operator(path, method, body) {
    const response = await api(new Request(`${base}/api/operator/${path}`, { method, body: JSON.stringify(body) }), operatorId);
    assert(response.ok, `Fixture ${method} ${path.split('?')[0]} failed with ${response.status}`);
    return response.json();
  }
  const pump = { pump: 'East well', location: 'Bharatpur', start: 600, end: 900 };
  await operator('profile', 'PUT', {
    version: 0, workspace: { profile: { displayName: 'Field Operator', shed: 'East shed', village: 'Bharatpur', phone: '+919000000000', language: 'hi' }, pump, plots: [] },
  });
  const path = `plan?date=${date}`;
  await operator(path, 'PUT', pump);
  const { plan } = await operator(path, 'PATCH', { version: 1, command: { type: 'add', plot: { name: 'सरसों खेत', crop: 'Mustard', minutes: 30, deadline: 660 } } });
  await operator(path, 'PATCH', { version: 2, command: { type: 'publish' } });
  const plotId = plan.plots[0].id;
  const shareOperation = `share?date=${date}`;
  const { token } = await operator(shareOperation, 'POST', { plotId });
  const context = await browser.newContext({ viewport: { width: 360, height: 800 }, acceptDownloads: true });
  const page = await context.newPage();
  await page.goto(`${base}/?lang=hi#grower=${token}`);
  await page.getByRole('heading', { name: 'सरसों खेत' }).waitFor();
  await page.getByRole('heading', { name: 'पंप पर आपकी बारी' }).waitFor();
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  assert.equal(await page.getByRole('link', { name: 'संचालक को फ़ोन करें' }).getAttribute('href'), 'tel:+919000000000');
  const calendar = page.waitForEvent('download');
  await page.getByRole('button', { name: 'कैलेंडर रिमाइंडर डाउनलोड करें' }).click();
  assert.match((await calendar).suggestedFilename(), /\.ics$/);
  await page.getByRole('button', { name: 'सुनें' }).click();
  await page.getByText(/इस डिवाइस पर आवाज़ उपलब्ध नहीं है|डिवाइस की आवाज़ का उपयोग/).waitFor();
  let audioRequests = 0;
  await page.route('**/api/grower/audio?*', (route) => {
    const first = ++audioRequests === 1;
    return route.fulfill({ json: { url: `${base}/audio-fixture-${first ? 'expired' : 'renewed'}`, expiresAt: Date.now() / 1000 + (first ? -1 : 300) } });
  });
  await page.route('**/audio-fixture-expired', (route) => route.fulfill({ status: 403 }));
  await page.route('**/audio-fixture-renewed', (route) => route.fulfill({ status: 503 }));
  const renew = page.waitForResponse('**/audio-fixture-renewed');
  await page.getByRole('button', { name: 'सुनें' }).click();
  await renew;
  assert.equal(audioRequests, 2, 'An expired recording should trigger one signed URL renewal');
  await page.getByText(/इस डिवाइस पर आवाज़ उपलब्ध नहीं है|डिवाइस की आवाज़ का उपयोग/).waitFor();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.getByRole('button', { name: 'समय फिर से देखें' }).click();
  await page.waitForFunction(async () => {
    const names = await caches.keys();
    if (!names.includes('frostturn-grower-v1')) return false;
    const cache = await caches.open('frostturn-grower-v1');
    return (await cache.keys()).length === 1;
  });
  assert(await page.evaluate(async () => {
    const keys = await (await caches.open('frostturn-grower-v1')).keys();
    return keys.every((key) => !key.headers.has('Authorization') && /\/_cached-grower\/[a-f0-9]{64}$/.test(new URL(key.url).pathname));
  }));
  await context.setOffline(true);
  await page.reload();
  await page.getByText('ऑफ़लाइन / सहेजी हुई जानकारी', { exact: false }).waitFor();
  const output = process.env.FROSTTURN_SCREENSHOTS;
  if (output) {
    await mkdir(output, { recursive: true });
    for (const [width, height] of [[1280, 720], [900, 700], [360, 740]]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => document.fonts.ready);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      await page.screenshot({ path: resolve(output, `hindi-offline-ticket-${width}.png`), fullPage: true });
    }
  }
  await page.getByRole('button', { name: 'English' }).click();
  await page.getByText('Offline / saved copy', { exact: false }).waitFor();
  await context.setOffline(false);
  await operator(shareOperation, 'POST', { plotId, action: 'revoke' });
  await page.getByRole('button', { name: 'Refresh schedule' }).click();
  await page.getByText('This link has expired or been replaced. Ask your pump operator for today’s link.').waitFor();
  assert.equal(await page.evaluate(async () => (await (await caches.open('frostturn-grower-v1')).keys()).length), 0);
  console.log('Passed production-bundle grower ticket at 360px, Hindi and English, calendar, callback, signed audio renewal, audio fallback, offline reload, and revocation cache purge.');
} finally {
  await browser.close();
  await new Promise((done) => server.close(done));
}
