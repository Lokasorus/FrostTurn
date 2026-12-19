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
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  if (process.env.FROSTTURN_OPERATOR_EMAIL) {
    const form = page.getByRole('dialog', { name: 'Sign in' });
    await form.getByRole('textbox', { name: 'Email' }).fill(process.env.FROSTTURN_OPERATOR_EMAIL);
    await form.getByLabel('Password', { exact: true }).fill(process.env.FROSTTURN_OPERATOR_PASSWORD ?? '');
    await form.getByRole('button', { name: 'Sign in', exact: true }).click();
  }
  const setup = page.getByRole('heading', { name: 'Set up your pump shed' });
  await setup.or(page.getByLabel('Schedule date')).first().waitFor();
  if (await setup.isVisible()) {
    await page.getByLabel('Display name').fill('Field Operator');
    await page.getByLabel('Pump shed name').fill('East Shed');
    await page.getByLabel('Village or block').fill('Bharatpur');
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByLabel('Pump name').fill('East well');
    await page.getByLabel('Pump opens').selectOption('600');
    await page.getByLabel('Pump closes').selectOption('900');
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    const csv = { name: 'plots.csv', mimeType: 'text/csv', buffer: Buffer.from('plot,crop,minutes,deadline\nNorthern Plot,Mustard,30,12:00') };
    await page.getByLabel('Preview CSV import').setInputFiles(csv);
    await page.getByRole('list', { name: 'Plots to save' }).getByText('Northern Plot').waitFor();
    await page.getByRole('button', { name: 'Save workspace' }).click();
    await page.getByRole('button', { name: /Northern Plot/ }).waitFor();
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
  await page.getByRole('button', { name: 'Publish changes' }).click();
  await page.getByRole('button', { name: new RegExp(`${plotName}.*Chickpea`) }).click();
  await dialog.getByRole('button', { name: 'Create grower link' }).click();
  const link = await dialog.getByRole('textbox', { name: 'Grower link' }).inputValue();
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await day.fill(later);
  await page.getByRole('heading', { name: 'No schedule for this date' }).waitFor();
  await day.fill(tomorrow);
  await page.getByRole('button', { name: new RegExp(plotName) }).waitFor();
  await page.reload();
  if (process.env.FROSTTURN_OPERATOR_EMAIL) {
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    const form = page.getByRole('dialog', { name: 'Sign in' });
    await form.getByRole('textbox', { name: 'Email' }).fill(process.env.FROSTTURN_OPERATOR_EMAIL);
    await form.getByLabel('Password', { exact: true }).fill(process.env.FROSTTURN_OPERATOR_PASSWORD ?? '');
    await form.getByRole('button', { name: 'Sign in', exact: true }).click();
  }
  await day.fill(tomorrow);
  await page.getByRole('button', { name: new RegExp(plotName) }).waitFor();
  const grower = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await grower.goto(link);
  await grower.getByRole('heading', { name: plotName }).waitFor();
  await grower.getByRole('button', { name: 'हिन्दी' }).click();
  await grower.getByText('चना', { exact: true }).waitFor();
  assert.match(await grower.locator('.grower-location').innerText(), /East well, Bharatpur/);
  await page.getByRole('button', { name: 'Account settings' }).click();
  await dialog.getByLabel('Display name').fill('East Shed Operator');
  await dialog.getByRole('button', { name: 'Save profile' }).click();
  await dialog.getByText('Profile saved.').waitFor();
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await page.getByRole('button', { name: 'Manage pumps' }).click();
  await dialog.getByRole('button', { name: 'Add pump' }).click();
  const second = `West pump ${Date.now().toString().slice(-5)}`;
  await dialog.getByLabel('Pump name').fill(second);
  await dialog.getByRole('button', { name: 'Save pump', exact: true }).click();
  await dialog.getByRole('button', { name: `Edit ${second}` }).waitFor();
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await page.getByRole('heading', { name: 'No schedule for this date' }).waitFor();
  await page.getByRole('button', { name: 'Create schedule' }).click();
  await dialog.getByRole('button', { name: 'Create schedule', exact: true }).click();
  await page.getByRole('heading', { name: second }).waitFor();
  await page.getByRole('button', { name: 'Plot directory' }).click();
  await dialog.getByRole('button', { name: 'Add directory plot' }).click();
  const directoryName = `Directory Plot ${Date.now().toString().slice(-5)}`;
  await dialog.getByLabel('Plot label').fill(directoryName);
  await dialog.getByLabel('Crop', { exact: true }).fill('Peas');
  await dialog.getByRole('button', { name: 'Save plot' }).click();
  await dialog.getByText('Plot saved.').waitFor();
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await page.getByRole('button', { name: 'Add request', exact: true }).click();
  await dialog.getByRole('button', { name: 'Choose from directory' }).click();
  await dialog.getByRole('button', { name: `Use ${directoryName}` }).click();
  await dialog.getByRole('button', { name: 'Add request' }).click();
  await page.getByRole('button', { name: new RegExp(directoryName) }).waitFor();
  await day.fill(later);
  await page.getByRole('button', { name: 'Copy from previous date' }).click();
  await dialog.getByRole('button', { name: 'Copy schedule' }).click();
  await page.getByRole('button', { name: new RegExp(directoryName) }).waitFor();
  await page.getByRole('button', { name: 'Activity log' }).click();
  await page.getByRole('button', { name: 'Open workspace activity' }).click();
  await dialog.getByText('directory plot saved', { exact: true }).waitFor();
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await page.getByRole('button', { name: 'Account settings' }).click();
  await dialog.getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.getByRole('heading', { name: 'Plan your shared pump turns' }).waitFor();
  console.log('Passed sign-in, first-run CSV onboarding, separate pumps and dates, directory selection, copy previous date, publishing, Hindi grower link, audit, account settings, and sign-out.');
} finally {
  await browser.close();
}
