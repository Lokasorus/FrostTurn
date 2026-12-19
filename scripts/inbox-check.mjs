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
    const smallControls = await page.locator('button, a.button, input:not([type="file"], [type="hidden"], [type="checkbox"]), select, textarea')
      .evaluateAll((controls) => controls.filter((control) => !control.closest('[aria-hidden="true"]')
        && control.getBoundingClientRect().height > 0 && control.getBoundingClientRect().height < 44)
        .map((control) => control.getAttribute('aria-label') ?? control.textContent.trim() ?? control.tagName));
    assert.deepEqual(smallControls, [], `${name} has small controls at ${width}px`);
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
  async function seedPlan(date, method, body) {
    const response = await operator.request.fetch(`${base}/api/operator/plan?date=${date}`, {
      method, headers: { Authorization: 'Bearer local-operator' }, data: body,
    });
    assert(response.ok(), `Isolated schedule fixture returned ${response.status()}`);
    return response.json();
  }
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
  await phone.getByLabel('इस समय तक पूरा करें').selectOption('690');
  await capture(phone, 'intake');
  await phone.getByRole('button', { name: 'अनुरोध भेजें' }).click();
  await phone.getByRole('heading', { name: 'संचालक को भेजा गया — समीक्षा बाकी है' }).waitFor();
  await capture(phone, 'receipt');
  await operator.getByRole('button', { name: 'Review सरसों का खेत' }).waitFor({ timeout: 15000 });
  await capture(operator, 'inbox');
  await operator.getByRole('button', { name: 'Review सरसों का खेत' }).click();
  await dialog.getByLabel('Save to grower directory').check();
  await dialog.getByRole('button', { name: 'Preview changes' }).click();
  await dialog.getByText('Before and after').waitFor();
  await dialog.getByRole('button', { name: 'Confirm and publish' }).click();
  await phone.getByRole('link', { name: 'मेरी बारी की पर्ची खोलें' }).waitFor({ timeout: 15000 });
  await phone.getByRole('link', { name: 'मेरी बारी की पर्ची खोलें' }).click();
  await phone.getByRole('heading', { name: 'सरसों का खेत', exact: true }).waitFor();
  await phone.getByRole('button', { name: 'मेरी बारी की पुष्टि करें' }).click();
  await operator.getByRole('button', { name: 'Pump plan' }).click();
  await operator.getByText('Confirmed', { exact: true }).waitFor({ timeout: 15000 });
  const date = await operator.getByLabel('Schedule date').inputValue();
  await capture(operator, 'pump-workspace');
  await operator.getByRole('button', { name: 'Add request', exact: true }).click();
  await dialog.getByRole('button', { name: 'Add request', exact: true }).focus();
  await operator.keyboard.press('Shift+Tab');
  assert(await dialog.evaluate((element) => element.contains(document.activeElement)), 'Focus left the request dialog');
  await capture(operator, 'add-request');
  await operator.keyboard.press('Escape');
  assert(await operator.getByRole('button', { name: 'Add request', exact: true }).evaluate((element) => element === document.activeElement));
  await operator.getByRole('button', { name: 'Account settings' }).click();
  await capture(operator, 'account-settings');
  await operator.keyboard.press('Escape');
  await operator.getByRole('button', { name: 'Plot requests', exact: true }).click();
  await operator.getByText('Grower link · Active', { exact: true }).waitFor();
  await capture(operator, 'plot-requests');
  await operator.getByRole('button', { name: 'Plot directory' }).click();
  await operator.getByRole('button', { name: 'Edit सरसों का खेत' }).waitFor();
  await capture(operator, 'directory');
  await operator.getByRole('button', { name: 'Pump plan' }).click();
  const { plan: beforeOutage } = await seedPlan(date, 'GET');
  const { plan: withSecondPlot } = await seedPlan(date, 'PATCH', { version: beforeOutage.version,
    command: { type: 'add', plot: { name: 'मटर का खेत', crop: 'मटर', minutes: 15, deadline: 690 } } });
  const secondPlot = withSecondPlot.plots.find(({ name }) => name === 'मटर का खेत').id;
  await operator.getByRole('button', { name: /मटर का खेत/ }).waitFor({ timeout: 15000 });
  await operator.getByRole('button', { name: 'Preview outage' }).click();
  await dialog.getByLabel('Reported outage ends').selectOption('660');
  await dialog.getByLabel('Estimated restoration').selectOption('660');
  await capture(operator, 'outage-preview');
  const publication = operator.waitForResponse((response) => new URL(response.url()).pathname === '/api/operator/plan' && response.request().method() === 'PATCH');
  await dialog.getByRole('button', { name: 'Apply and publish outage' }).click();
  assert.equal((await publication).status(), 200, 'Operator outage publication failed');
  await operator.getByText('Outage active', { exact: true }).waitFor();
  assert((await seedPlan(date, 'GET')).plan.optimized.waiting.includes(secondPlot));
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
  assert((await seedPlan(date, 'GET')).plan.optimized.bookings.some(({ plotId, start }) => plotId === secondPlot && start === 660),
    'The waiting plot did not take the freed 11:00 IST turn');
  await phone.goto(`${base}/g/${'A'.repeat(43)}?lang=hi`);
  await phone.getByRole('alert').first().waitFor();
  await capture(phone, 'expired-link');
  console.log('Passed isolated dual-window Hindi intake → live inbox → publish → live ticket confirmation → outage → in-app deferral → waiting plot takes freed 11:00 IST turn.');
  if (output) {
    const printDate = new Date(Date.parse(`${date}T00:00:00Z`) + 3 * 86400_000).toISOString().slice(0, 10);
    await seedPlan(printDate, 'PUT', { pump: 'North pump', location: 'Bharatpur', start: 600, end: 1260 });
    for (let i = 0; i < 14; i += 1) {
      await seedPlan(printDate, 'PATCH', { version: i + 1, command: { type: 'add',
        plot: { name: `सरसों का खेत ${i + 1}`, crop: 'सरसों', minutes: 30, deadline: 1260 } } });
    }
    await seedPlan(printDate, 'PATCH', { version: 15, command: { type: 'publish-outage',
      outage: { start: 600, end: 630, expectedRestore: 630, reason: 'Power cut' } } });
    await operator.getByLabel('Schedule date').fill(printDate);
    await operator.getByRole('button', { name: /सरसों का खेत 14/ }).waitFor();
    await operator.evaluate(() => { window.print = () => { document.body.dataset.testPrinted = 'yes'; }; });
    await operator.getByRole('button', { name: 'Print run sheet' }).click();
    await dialog.getByRole('button', { name: 'Prepare and print' }).click();
    await operator.waitForFunction(() => document.body.dataset.testPrinted === 'yes');
    await operator.emulateMedia({ media: 'print' });
    const sheet = operator.locator('.run-sheet');
    assert.equal(await sheet.locator('tbody tr').count(), 14);
    assert.equal(await sheet.getByRole('img', { name: /Grower QR/ }).count(), 14);
    await sheet.getByText(/Operator signature/).waitFor();
    await sheet.getByText('Outages', { exact: true }).waitFor();
    assert.equal(await operator.locator('#root').isVisible(), false);
    await capture(operator, 'print-a4');
    const pdf = await operator.pdf({ path: resolve(output, 'run-sheet-a4.pdf'), format: 'A4', preferCSSPageSize: true });
    assert.equal([...pdf.toString('latin1').matchAll(/\/Type\s*\/Page\b/g)].length, 1, 'The 14-turn fixture should fit on one A4 page.');
    console.log('Rendered one A4 page with 14 Hindi plots, 14 grower QR images, an active outage, and the notes and signature lines.');
  }
} finally {
  await browser?.close();
  if (server.exitCode === null && server.signalCode === null) {
    const exit = once(server, 'exit');
    server.kill();
    await exit;
  }
}
