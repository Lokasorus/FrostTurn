import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.env.FROSTTURN_URL ?? 'http://127.0.0.1:4173';
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 850 } });
  const tomorrow = new Date(Date.now() + 86400_000).toISOString().slice(0, 10);
  const later = new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10);
  const plotName = `East Plot ${Date.now().toString().slice(-5)}`;
  await page.goto(base);
  await page.getByRole('button', { name: 'Operator sign in' }).click();
  if (process.env.FROSTTURN_OPERATOR_EMAIL) {
    await page.getByRole('textbox', { name: /email|username/i }).filter({ visible: true }).first().fill(process.env.FROSTTURN_OPERATOR_EMAIL);
    await page.locator('input[type="password"]:visible').fill(process.env.FROSTTURN_OPERATOR_PASSWORD ?? '');
    await page.getByRole('button', { name: /^sign in$/i }).filter({ visible: true }).first().click();
  }
  const day = page.getByLabel('Schedule date');
  await day.fill(tomorrow);
  const create = page.getByRole('button', { name: 'Create schedule' });
  await create.or(page.getByRole('heading', { name: 'East well', exact: true })).waitFor();
  if (await create.isVisible()) {
    await create.click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Pump name').fill('East well');
    await dialog.getByLabel('Village or area').fill('Bharatpur');
    await dialog.getByLabel('Pump opens').selectOption('600');
    await dialog.getByLabel('Pump closes').selectOption('900');
    await dialog.getByRole('button', { name: 'Create schedule' }).click();
  }
  await page.getByRole('button', { name: 'Add request', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Plot name').fill(plotName);
  await dialog.getByLabel('Crop', { exact: true }).fill('Mustard');
  await dialog.getByLabel('Finish by').selectOption('720');
  await dialog.getByRole('button', { name: 'Add request', exact: true }).click();
  await page.getByRole('button', { name: new RegExp(plotName) }).click();
  await dialog.getByRole('button', { name: 'Edit request' }).click();
  await dialog.getByLabel('Crop', { exact: true }).fill('Chickpea');
  await dialog.getByRole('button', { name: 'Save request' }).click();
  await page.getByRole('button', { name: new RegExp(`${plotName}.*Chickpea`) }).click();
  await dialog.getByRole('button', { name: 'Create grower link' }).click();
  const link = await dialog.getByRole('textbox', { name: 'Grower link' }).inputValue();
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await day.fill(later);
  await page.getByRole('heading', { name: 'No schedule for this date' }).waitFor();
  await day.fill(tomorrow);
  await page.getByRole('button', { name: new RegExp(plotName) }).waitFor();
  await page.reload();
  await day.fill(tomorrow);
  await page.getByRole('button', { name: new RegExp(plotName) }).waitFor();
  const grower = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await grower.goto(link);
  await grower.getByRole('heading', { name: plotName }).waitFor();
  await grower.getByRole('button', { name: 'हिन्दी' }).click();
  await grower.getByText('चना', { exact: true }).waitFor();
  assert.match(await grower.locator('.grower-location').innerText(), /East well, Bharatpur/);
  console.log('Passed operator sign-in, dated schedules, custom hours, editing, durable reload and the Hindi grower link.');
} finally {
  await browser.close();
}
