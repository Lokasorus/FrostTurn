import { describe, expect, it } from 'vitest';
import { createApi } from './api';
import { MemoryRepository } from './repository';

function client() {
  const api = createApi(new MemoryRepository(), undefined, true);
  return (path: string, method = 'GET', token?: string, payload?: object) => api(new Request(`http://localhost/api/${path}`, {
    method, headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    body: payload ? JSON.stringify(payload) : undefined,
  }));
}

describe('plan API', () => {
  it('detects lost updates when two operators submit against the same version', async () => {
    const request = client();
    const { token } = await (await request('plans', 'POST')).json();
    const response = await Promise.all(['plot-1', 'plot-2'].map((id) => request('plan', 'PATCH', token, { version: 1, command: { type: 'remove', id } })));
    expect(response.map((result) => result.status).sort()).toEqual([200, 409]);
    const { plan } = await (await request('plan', 'GET', token)).json();
    expect(plan.version).toBe(2);
    expect(plan.plots).toHaveLength(11);
  });

  it('serves only the shared plot and prevents its link from writing to the plan', async () => {
    const request = client();
    const { token } = await (await request('plans', 'POST')).json();
    const share = await (await request('share', 'POST', token, { plotId: 'plot-1' })).json();
    const result = await request('grower', 'GET', share.token);
    expect(result.headers.get('Cache-Control')).toBe('no-store');
    expect(await result.json()).toMatchObject({ plot: { id: 'plot-1' }, completed: false });
    expect((await request('plan', 'PATCH', share.token, { version: 1, command: { type: 'reset' } })).status).toBe(404);
    expect((await request('grower', 'GET', token)).status).toBe(404);
    await request('plan', 'PATCH', token, { version: 1, command: { type: 'remove', id: 'plot-1' } });
    expect((await request('grower', 'GET', share.token)).status).toBe(404);
  });

  it('rejects a backwards outage without changing the plan', async () => {
    const request = client();
    const { token } = await (await request('plans', 'POST')).json();
    const result = await request('plan', 'PATCH', token, { version: 1, command: { type: 'outage', outage: { start: 1200, end: 1005, reason: 'Power cut' } } });
    expect(result.status).toBe(400);
    const { plan } = await (await request('plan', 'GET', token)).json();
    expect(plan.version).toBe(1);
  });

  it('updates the same grower link when an outage removes a turn', async () => {
    const request = client();
    const { token } = await (await request('plans', 'POST')).json();
    const share = await (await request('share', 'POST', token, { plotId: 'plot-12' })).json();
    expect((await (await request('grower', 'GET', share.token)).json()).booking).not.toBeNull();
    const outage = { start: 1035, end: 1110, reason: 'Power cut' };
    expect((await request('plan', 'PATCH', token, { version: 1, command: { type: 'outage', outage } })).status).toBe(200);
    const view = await (await request('grower', 'GET', share.token)).json();
    expect(view).toMatchObject({ plot: { name: 'Station Edge' }, booking: null, outages: [{ start: 1035, end: 1110 }] });
    expect(view).not.toHaveProperty('plots');
  });
});
