import { describe, expect, it } from 'vitest';
import { createApi } from './api';
import { MemoryRepository } from './repository';

const settings = { pump: 'Village pump', location: 'Bharatpur', start: 600, end: 900 };

function client() {
  const api = createApi(new MemoryRepository());
  return (path: string, method = 'GET', actor?: string, payload?: object, shareToken?: string) => api(new Request(`http://localhost/api/${path}`, {
    method, headers: shareToken ? { Authorization: `Bearer ${shareToken}` } : undefined, body: payload ? JSON.stringify(payload) : undefined,
  }), actor);
}

describe('dated operator schedules', () => {
  it('requires the authenticated operator and isolates accounts and dates', async () => {
    const request = client();
    const monday = 'operator/plan?date=2099-12-21';
    const tuesday = 'operator/plan?date=2099-12-22';
    expect((await request(monday)).status).toBe(401);
    expect((await request(monday, 'PUT', 'operator-a', settings)).status).toBe(201);
    const repeated = await request(monday, 'PUT', 'operator-a', { ...settings, pump: 'Different pump' });
    expect(await repeated.json()).toMatchObject({ plan: { settings: { pump: 'Village pump' } } });
    expect(await (await request(monday, 'GET', 'operator-b')).json()).toEqual({ plan: null });
    expect(await (await request(tuesday, 'GET', 'operator-a')).json()).toEqual({ plan: null });
    expect((await request(tuesday, 'PUT', 'operator-a', settings)).status).toBe(201);
    expect(await (await request('operator/dates', 'GET', 'operator-a')).json()).toEqual({ dates: ['2099-12-21', '2099-12-22'] });
    expect(await (await request('operator/dates', 'GET', 'operator-b')).json()).toEqual({ dates: [] });
  });

  it('uses the selected window and publishes a link tied to the specific date', async () => {
    const request = client();
    const date = '2099-12-21';
    const path = `operator/plan?date=${date}`;
    await request(path, 'PUT', 'operator-a', settings);
    const plot = { name: 'North Plot', crop: 'Peas', minutes: 30, deadline: 660 };
    const update = await request(path, 'PATCH', 'operator-a', { version: 1, command: { type: 'add', plot } });
    const { plan } = await update.json();
    expect(plan.optimized.bookings[0]).toMatchObject({ start: 600, end: 630 });
    const share = await request(`operator/share?date=${date}`, 'POST', 'operator-a', { plotId: plan.plots[0].id });
    const { token } = await share.json();
    const view = await (await request('grower', 'GET', undefined, undefined, token)).json();
    expect(view).toMatchObject({ date, pump: 'Village pump', booking: { start: 600, end: 630 } });
    expect((await request(path, 'PATCH', 'operator-a', { version: 2, command: { type: 'reset' } })).status).toBe(400);
    expect((await request(path, 'PATCH', 'operator-a', { version: 2, command: { type: 'add', plot: { ...plot, deadline: 1200 } } })).status).toBe(400);
  });
});
