import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';

const base = process.env.FROSTTURN_URL ?? 'http://127.0.0.1:4173';
const screenshotDir = process.env.FROSTTURN_SCREENSHOTS;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true });
const issues = [];
const desktop = await browser.newPage({ viewport: { width: 1440, height: 960 } });
const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
for (const page of [desktop, mobile]) page.on('pageerror', (error) => issues.push(error.message));

async function capture(page, name) {
  if (!screenshotDir) return;
  await mkdir(screenshotDir, { recursive: true });
  await page.screenshot({ path: join(screenshotDir, `${name}.png`), animations: 'disabled' });
}

try {
  await desktop.goto(base);
  await desktop.getByText('Every plot has a turn').waitFor();
  await desktop.evaluate(() => document.fonts.ready);
  await capture(desktop, 'desktop');
  const report = desktop.getByRole('button', { name: 'Report outage' });
  await report.click();
  await desktop.getByRole('heading', { name: 'Report a pump outage' }).waitFor();
  await desktop.keyboard.press('Escape');
  await desktop.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.equal(await report.evaluate((element) => element === document.activeElement), true);
  await report.click();
  await desktop.getByRole('button', { name: 'Apply outage' }).click();
  await desktop.getByText('Outage recorded for 17:15–18:30').waitFor({ state: 'attached' });
  assert.match(await desktop.getByRole('complementary', { name: 'Plan status' }).innerText(), /11\/12[\s\S]*9\/12/);
  await capture(desktop, 'outage');
  await desktop.getByRole('button', { name: 'Booking order', exact: true }).click();
  assert.equal(await desktop.getByRole('button', { name: 'Booking order', exact: true }).getAttribute('aria-pressed'), 'true');
  await desktop.getByText('Comparison preview. Grower links use the smart plan.').waitFor();
  await capture(desktop, 'booking-order');
  await desktop.getByRole('button', { name: 'Smart plan', exact: true }).click();
  await desktop.getByRole('button', { name: 'Plot requests', exact: true }).click();
  await desktop.getByRole('textbox', { name: 'Search plots or crops' }).fill('canal');
  await desktop.getByText('1 of 12 requests').waitFor();
  await desktop.getByRole('button', { name: /Canal Bend/ }).click();
  await desktop.getByRole('button', { name: 'Create grower link' }).click();
  const growerLink = await desktop.getByRole('textbox', { name: 'Grower link' }).inputValue();
  await mobile.goto(growerLink);
  await mobile.getByRole('heading', { name: 'Canal Bend' }).waitFor();
  await mobile.getByRole('button', { name: 'हिन्दी' }).click();
  await mobile.getByRole('heading', { name: 'पंप पर आपकी बारी' }).waitFor();
  await mobile.getByText('सरसों').waitFor();
  assert.equal(await mobile.locator('html').getAttribute('lang'), 'hi');
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await capture(mobile, 'grower-hindi');
  await mobile.goto(base);
  await mobile.getByText('Every plot has a turn').waitFor();
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await capture(mobile, 'mobile');
  await mobile.getByRole('button', { name: 'Report outage' }).click();
  await mobile.getByRole('button', { name: 'Apply outage' }).click();
  await mobile.getByRole('button', { name: /Power outages/ }).click();
  await mobile.getByRole('heading', { name: 'Recorded outages' }).waitFor();
  await mobile.getByText('17:15–18:30 IST', { exact: true }).waitFor();
  await capture(mobile, 'mobile-outage');
  await desktop.getByRole('button', { name: 'Close dialog' }).click();
  await desktop.getByRole('button', { name: 'Pump plan', exact: true }).click();
  await desktop.getByRole('complementary', { name: 'Plan status' }).getByRole('button', { name: /Station Edge/ }).click();
  await desktop.getByRole('button', { name: 'Create grower link' }).click();
  const waitingLink = await desktop.getByRole('textbox', { name: 'Grower link' }).inputValue();
  await mobile.goto(waitingLink);
  await mobile.getByText('No turn before deadline', { exact: true }).waitFor();
  await mobile.getByRole('heading', { name: 'Recorded pump outage' }).waitFor();
  await mobile.getByRole('button', { name: 'हिन्दी' }).click();
  await mobile.getByText('तय समय से पहले बारी नहीं मिली', { exact: true }).waitFor();
  await mobile.getByRole('heading', { name: 'पंप बंद रहने का समय' }).waitFor();
  await capture(mobile, 'grower-outage-hindi');
  await desktop.getByRole('button', { name: 'Close dialog' }).click();
  await desktop.getByRole('button', { name: 'Add request' }).click();
  await desktop.getByRole('textbox', { name: 'Plot name' }).fill('Demo West');
  await desktop.getByRole('textbox', { name: 'Crop', exact: true }).fill('सरसों');
  await desktop.getByRole('dialog').getByRole('button', { name: 'Add request' }).click();
  await desktop.getByText('Request added for Demo West').waitFor({ state: 'attached' });
  await desktop.getByRole('button', { name: 'Activity log', exact: true }).click();
  await desktop.locator('.event-list').getByText('Request added for Demo West').waitFor();
  assert.deepEqual(issues, []);
  console.log('Passed desktop scheduling, mobile layout, keyboard focus, requests, activity, and the Hindi grower flow.');
} finally {
  await browser.close();
}
