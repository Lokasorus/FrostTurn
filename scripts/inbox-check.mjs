import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const probe = createServer();
probe.listen(0, '127.0.0.1');
await once(probe, 'listening');
const { port } = probe.address();
await new Promise((done) => probe.close(done));
const base = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, [resolve('node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'], {
  stdio: 'ignore', windowsHide: true,
});
let browser;
let serverError;
server.on('error', (failure) => { serverError = failure; });
const output = process.env.FROSTTURN_SCREENSHOTS;
if (output) await mkdir(output, { recursive: true });
async function capture(page, name) {
  if (!output) return;
  const original = page.viewportSize();
  for (const [width, height] of [[1280, 720], [900, 700], [360, 740]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: resolve(output, `${name}-${width}.png`), fullPage: true,
      mask: [page.locator('.share-result input, input[type="tel"], input[type="email"], input[type="password"]')] });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} overflows at ${width}px`);
  }
  await page.setViewportSize(original);
}

try {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (serverError) throw serverError;
    try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* Wait for Vite to start. */ }
    if (attempt === 99) throw new Error('The isolated browser-test server did not start.');
    await delay(100);
  }
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true });
  const operator = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const phone = await browser.newPage({ viewport: { width: 360, height: 740 }, locale: 'hi-IN' });
  const dialog = operator.getByRole('dialog');
  await operator.goto(base);
  await operator.getByRole('button', { name: 'Operator sign in', exact: true }).click();
  await operator.getByLabel('Display name').fill('Browser operator');
  await operator.getByLabel('Pump shed name').fill('North shed');
  await operator.getByLabel('Village or block').fill('Bharatpur');
  await operator.getByRole('button', { name: 'Continue' }).click();
  await operator.getByLabel('Pump name').fill('North pump');
  await operator.getByLabel('Pump opens').selectOption('600');
  await operator.getByLabel('Pump closes').selectOption('900');
  await operator.getByRole('button', { name: 'Continue' }).click();
  await operator.getByRole('button', { name: 'Skip to blank schedule' }).click();
  await operator.getByRole('heading', { name: 'North pump', exact: true }).waitFor();
  await operator.getByRole('button', { name: 'Intake link' }).click();
  await dialog.getByRole('button', { name: 'Enable intake' }).click();
  const link = await dialog.getByRole('textbox', { name: 'Intake link' }).inputValue();
  assert.match(new URL(link).pathname, /^\/r\/[A-Za-z0-9_-]{43}$/);
  await dialog.getByRole('img', { name: 'Pump intake QR code' }).waitFor();
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await operator.getByRole('button', { name: 'Inbox' }).click();

  await phone.goto(link);
  await phone.getByRole('heading', { name: 'पंप की बारी माँगें' }).waitFor();
  await phone.getByLabel('किसान का नाम').fill('परीक्षण किसान');
  await phone.getByLabel('खेत का नाम').fill('सरसों का खेत');
  await phone.getByLabel('फ़सल', { exact: true }).fill('सरसों');
  await capture(phone, 'intake');
  await phone.getByRole('button', { name: 'अनुरोध भेजें' }).click();
  await phone.getByRole('heading', { name: 'संचालक को भेजा गया — समीक्षा बाकी है' }).waitFor();
  await capture(phone, 'receipt');
  await operator.getByRole('button', { name: 'Review सरसों का खेत' }).waitFor({ timeout: 15000 });
  await capture(operator, 'inbox');
  await operator.getByRole('button', { name: 'Review सरसों का खेत' }).click();
  await dialog.getByRole('button', { name: 'Preview changes' }).click();
  await dialog.getByText('Before and after').waitFor();
  await dialog.getByRole('button', { name: 'Confirm and publish' }).click();
  await phone.getByRole('link', { name: 'मेरी बारी की पर्ची खोलें' }).waitFor({ timeout: 15000 });
  await phone.getByRole('link', { name: 'मेरी बारी की पर्ची खोलें' }).click();
  await phone.getByRole('heading', { name: 'सरसों का खेत', exact: true }).waitFor();
  await phone.getByRole('button', { name: 'मेरी बारी की पुष्टि करें' }).click();
  await operator.getByRole('button', { name: 'Pump plan' }).click();
  await operator.getByText('Confirmed', { exact: true }).waitFor({ timeout: 15000 });
  await capture(operator, 'pump-workspace');
  await operator.getByRole('button', { name: 'Add request', exact: true }).click();
  await capture(operator, 'add-request');
  await operator.keyboard.press('Escape');
  await operator.getByRole('button', { name: 'Account settings' }).click();
  await capture(operator, 'account-settings');
  await operator.keyboard.press('Escape');
  await operator.getByRole('button', { name: 'Plot requests', exact: true }).click();
  await capture(operator, 'plot-requests');
  await operator.getByRole('button', { name: 'Plot directory' }).click();
  await capture(operator, 'directory');
  await operator.getByRole('button', { name: 'Pump plan' }).click();
  await operator.getByRole('button', { name: 'Preview outage' }).click();
  await dialog.getByLabel('Reported outage ends').selectOption('660');
  await dialog.getByLabel('Estimated restoration').selectOption('660');
  await capture(operator, 'outage-preview');
  const publication = operator.waitForResponse((response) => new URL(response.url()).pathname === '/api/operator/plan' && response.request().method() === 'PATCH');
  await dialog.getByRole('button', { name: 'Apply and publish outage' }).click();
  assert.equal((await publication).status(), 200, 'Operator outage publication failed');
  await operator.getByText('Outage active', { exact: true }).waitFor();
  await phone.getByRole('heading', { name: 'पंप बंद रहने का समय' }).waitFor();
  await phone.getByText('पंप बंद होने से आपकी बारी पर असर पड़ा है।').waitFor({ timeout: 15000 });
  await phone.getByRole('button', { name: 'सुनें' }).waitFor();
  await capture(phone, 'hindi-ticket');
  await phone.getByRole('button', { name: 'बारी कल करने का अनुरोध' }).click();
  await phone.getByRole('button', { name: 'संचालक को भेजें' }).click();
  await phone.getByRole('heading', { name: 'समीक्षा बाकी है' }).waitFor();
  await operator.getByRole('button', { name: 'Inbox' }).click();
  await operator.getByRole('button', { name: 'Review Move to tomorrow' }).waitFor({ timeout: 15000 });
  await operator.getByRole('button', { name: 'Review Move to tomorrow' }).click();
  await dialog.getByRole('button', { name: 'Preview changes' }).click();
  await dialog.getByText(/Tomorrow’s draft/).waitFor();
  await dialog.getByRole('button', { name: 'Approve and move to tomorrow' }).click();
  await phone.getByRole('heading', { name: 'मंज़ूर — बारी कल कर दी गई है' }).waitFor({ timeout: 15000 });
  await operator.getByRole('button', { name: 'Pump plan' }).click();
  await operator.getByText('Deferred', { exact: true }).waitFor();
  await phone.goto(`${base}/g/${'A'.repeat(43)}?lang=hi`);
  await phone.getByRole('alert').first().waitFor();
  await capture(phone, 'expired-link');
  console.log('Passed isolated dual-window Hindi intake → live inbox → publish → live ticket confirmation → outage → in-app deferral → operator re-pack.');
} finally {
  await browser?.close();
  if (server.exitCode === null && server.signalCode === null) {
    const exit = once(server, 'exit');
    server.kill();
    await exit;
  }
}
