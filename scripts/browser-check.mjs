import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';

const base = process.env.FROSTTURN_URL ?? 'http://127.0.0.1:4173';
const local = ['127.0.0.1', 'localhost'].includes(new URL(base).hostname);
const cognito = { auth: { mode: 'cognito', poolId: 'ap-south-1_TestPool', clientId: 'test-client', logoutUrl: 'https://cognito.test/logout' } };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true });
const screenshots = process.env.FROSTTURN_SCREENSHOTS;
if (screenshots) await mkdir(screenshots, { recursive: true });

try {
  for (const [width, height] of [[1440, 900], [1280, 720], [900, 700], [768, 1024], [360, 740]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    if (local) await page.route('**/api/config', (route) => route.fulfill({ json: cognito }));
    const apiRequests = [];
    page.on('request', (request) => { if (new URL(request.url()).pathname.startsWith('/api/')) apiRequests.push(request.method()); });
    await page.goto(base);
    await page.getByRole('heading', { name: 'Plan your shared pump turns' }).waitFor();
    const growerLink = page.getByRole('link', { name: 'View a sample grower ticket' });
    await growerLink.waitFor();
    await page.getByRole('button', { name: 'Operator sign in' }).waitFor();
    const controls = [page.getByRole('button', { name: 'Operator sign in' }), page.getByRole('link', { name: 'Try interactive sample (read-only)' }), page.getByRole('button', { name: 'हिन्दी' })];
    if (local) controls.push(page.getByRole('button', { name: 'Create operator account' }));
    for (const target of controls) {
      const bounds = await target.boundingBox();
      assert(bounds && bounds.y + bounds.height <= height && bounds.height >= 44, `Landing control runs below ${width}×${height} or has a small tap target.`);
    }
    apiRequests.length = 0;
    await growerLink.click();
    await page.getByRole('heading', { name: 'Sample grower ticket' }).waitFor();
    await page.getByRole('heading', { name: 'Recorded pump outage' }).waitFor();
    await page.getByRole('button', { name: 'हिन्दी' }).click();
    await page.getByRole('heading', { name: 'किसान की पर्ची का उदाहरण' }).waitFor();
    assert.equal(await page.getByLabel('Pump shed name').count(), 0);
    assert.deepEqual(apiRequests, []);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.goto(base);
    await page.getByRole('heading', { name: 'Plan your shared pump turns' }).waitFor();
    const sampleLink = page.getByRole('link', { name: 'Try interactive sample (read-only)' });
    if (screenshots) await page.screenshot({ path: resolve(screenshots, `landing-${width}.png`), fullPage: true });
    apiRequests.length = 0;
    await sampleLink.click();
    await page.waitForURL('**/sample');
    await page.getByText('SAMPLE PREVIEW — READ ONLY / NOT SAVED').waitFor();
    assert.match(await page.getByRole('region', { name: 'Sample schedule comparison' }).innerText(), /9\/12[\s\S]*11\/12/);
    await page.getByRole('button', { name: 'हिन्दी' }).click();
    await page.getByText('तय समय से पहले बारी पाने वाले खेत').waitFor();
    await page.evaluate(() => document.fonts.ready);
    assert(await page.evaluate(() => [...document.fonts].some((font) => font.family === 'Noto Sans Devanagari' && font.status === 'loaded')));
    await page.getByRole('button', { name: 'Booking order', exact: true }).click();
    await page.getByRole('button', { name: 'Smart plan', exact: true }).click();
    const plot = page.getByRole('button', { name: /Canal Bend/ });
    await plot.click();
    await page.getByRole('dialog', { name: 'Canal Bend' }).waitFor();
    await page.keyboard.press('Escape');
    assert(await plot.evaluate((element) => element === document.activeElement));
    await page.getByRole('button', { name: /Outage on/ }).click();
    assert.match(await page.getByRole('region', { name: 'Sample schedule comparison' }).innerText(), /10\/12[\s\S]*12\/12/);
    assert.equal(await page.getByRole('button', { name: /add request|apply outage|create grower link/i }).count(), 0);
    assert.deepEqual(apiRequests, []);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    if (screenshots) await page.screenshot({ path: resolve(screenshots, `sample-${width}.png`), fullPage: true });
    await page.close();
  }

  if (local) {
    const page = await browser.newPage();
    const operations = [];
    await page.route('**/api/config', (route) => route.fulfill({ json: cognito }));
    await page.route('https://cognito-idp.ap-south-1.amazonaws.com/**', async (route) => {
      const target = route.request().headers()['x-amz-target']?.split('.').at(-1);
      operations.push(target);
      const delivery = { Destination: 'o***@example.invalid', DeliveryMedium: 'EMAIL', AttributeName: 'email' };
      if (target === 'SignUp') await route.fulfill({ json: { UserConfirmed: false, UserSub: 'synthetic', CodeDeliveryDetails: delivery } });
      else if (target === 'ForgotPassword') await route.fulfill({ json: { CodeDeliveryDetails: delivery } });
      else if (target === 'ConfirmSignUp' || target === 'ConfirmForgotPassword') await route.fulfill({ json: {} });
      else await route.abort();
    });
    await page.goto(base);
    await page.getByRole('button', { name: 'Create operator account' }).click();
    let dialog = page.getByRole('dialog');
    const testPassword = `Fixture2!${randomUUID()}`;
    await dialog.getByLabel('Full name').fill('Test Operator');
    await dialog.getByLabel('Email').fill('operator@example.invalid');
    await dialog.getByLabel('New password').fill(testPassword);
    await dialog.getByRole('button', { name: 'Create operator account' }).click();
    await dialog.getByLabel('Six-digit code').fill('123456');
    await dialog.getByText(/spam or junk/i).waitFor();
    assert(await dialog.getByRole('button', { name: /Resend in/ }).isDisabled());
    await dialog.getByRole('button', { name: 'Verify your email' }).click();
    await dialog.getByText('Email verified. Sign in to set up your workspace.').waitFor();
    await dialog.getByRole('button', { name: 'Forgot password?' }).click();
    await dialog.getByRole('button', { name: 'Reset your password' }).click();
    await dialog.getByLabel('Six-digit code').fill('123456');
    await dialog.getByLabel('New password').fill(testPassword);
    await dialog.getByRole('button', { name: 'Enter the recovery code' }).click();
    await dialog.getByText('Password updated. Sign in with your new password.').waitFor();
    assert.deepEqual(operations, ['SignUp', 'ConfirmSignUp', 'ForgotPassword', 'ConfirmForgotPassword']);
  }

  console.log('Passed five viewports, operator and grower samples, Hindi webfont, keyboard focus, and zero sample API requests.');
  if (local) console.log('Passed sign-up, email verification and recovery with mocked Cognito transport.');
} finally {
  await browser.close();
}
