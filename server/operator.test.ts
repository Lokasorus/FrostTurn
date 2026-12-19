import { describe, expect, it } from 'vitest';
import { createApi } from './api';
import { MemoryRepository } from './repository';
import { testLinkSealer } from './link-crypto';

const settings = { pump: 'Village pump', location: 'Bharatpur', start: 600, end: 900 };

function client() {
  const api = createApi(new MemoryRepository(), undefined, false, testLinkSealer());
  return (path: string, method = 'GET', actor?: string, payload?: object, shareToken?: string, extra?: Record<string, string>) => api(new Request(`http://localhost/api/${path}`, {
    method, headers: { ...extra, ...(shareToken ? { Authorization: `Bearer ${shareToken}` } : {}) }, body: payload ? JSON.stringify(payload) : undefined,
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
    expect((await request(`operator/share?date=${date}`, 'POST', 'operator-a', { plotId: plan.plots[0].id })).status).toBe(409);
    await request(path, 'PATCH', 'operator-a', { version: 2, command: { type: 'publish' } });
    const share = await request(`operator/share?date=${date}`, 'POST', 'operator-a', { plotId: plan.plots[0].id });
    const { token } = await share.json();
    const view = await (await request('grower', 'GET', undefined, undefined, token)).json();
    expect(view).toMatchObject({ date, pump: 'Village pump', booking: { start: 600, end: 630 } });
    expect((await request(path, 'PATCH', 'operator-a', { version: 2, command: { type: 'reset' } })).status).toBe(400);
    expect((await request(path, 'PATCH', 'operator-a', { version: 3, command: { type: 'add', plot: { ...plot, deadline: 1200 } } })).status).toBe(400);
    const outage = { start: 600, end: 660, reason: 'Power cut' };
    expect((await request(path, 'PATCH', 'operator-a', { version: 3, command: { type: 'outage', outage } })).status).toBe(200);
    expect(await (await request('grower', 'GET', undefined, undefined, token)).json()).toMatchObject({ booking: { start: 600, end: 630 }, outages: [] });
    await request(path, 'PATCH', 'operator-a', { version: 4, command: { type: 'publish' } });
    expect(await (await request('grower', 'GET', undefined, undefined, token)).json()).toMatchObject({ booking: null, outages: [{ start: 600, end: 660 }], reason: { code: 'OUTAGE_OVERLAP' } });
  });

  it('scopes pumps and directory entries, copies an earlier plan and computes read-only fairness', async () => {
    const request = client();
    const { pump } = await (await request('operator/pumps', 'POST', 'operator-a', { ...settings, pump: 'Second pump' })).json();
    expect((await request(`operator/plan?date=2099-12-21&pump=${pump.id}`, 'PUT', 'operator-b', settings)).status).toBe(404);
    const entry = { name: 'Grower Plot', crop: 'Peas', minutes: 30, grower: 'Grower A', phone: '', language: 'hi', notes: '' };
    const { plots: [directory] } = await (await request('operator/directory', 'POST', 'operator-a', entry)).json();
    expect((await request('operator/directory-import', 'POST', 'operator-a', [entry, entry])).status).toBe(422);
    expect(await (await request('operator/directory?q=grow', 'GET', 'operator-b')).json()).toMatchObject({ plots: [] });
    const previous = `date=2099-12-21&pump=${pump.id}`;
    const current = `date=2099-12-22&pump=${pump.id}`;
    await request(`operator/plan?${previous}`, 'PUT', 'operator-a', settings);
    await request(`operator/plan?${previous}`, 'PATCH', 'operator-a', { version: 1, command: { type: 'add', plot: { name: entry.name, crop: 'Peas', minutes: 30, deadline: 630, directoryId: directory.id } } });
    await request(`operator/plan?${previous}`, 'PATCH', 'operator-a', { version: 2, command: { type: 'outage', outage: { start: 600, end: 660, reason: 'Power cut' } } });
    await request(`operator/plan?${previous}`, 'PATCH', 'operator-a', { version: 3, command: { type: 'publish' } });
    const copied = await request(`operator/plan?${current}`, 'PUT', 'operator-a', { ...settings, copyPrevious: true });
    expect(await copied.json()).toMatchObject({ plan: { outages: [], plots: [{ directoryId: directory.id }] } });
    expect(await (await request(`operator/fairness?${current}`, 'GET', 'operator-a')).json()).toMatchObject({ plots: [{ missedYesterday: true, missedLast7Days: 1 }] });
    expect(await (await request('operator/plan?date=2099-12-22', 'GET', 'operator-a')).json()).toEqual({ plan: null });
  });

  it('replays the same idempotency key and records only committed mutations', async () => {
    const request = client();
    const path = 'operator/plan?date=2099-12-21';
    await request(path, 'PUT', 'operator-a', settings);
    const add = { version: 1, command: { type: 'add', plot: { name: 'North', crop: 'Peas', minutes: 30, deadline: 660 } } };
    const headers = { 'Idempotency-Key': 'same-logical-command', 'If-Match': '"1"' };
    const first = await request(path, 'PATCH', 'operator-a', add, undefined, headers);
    const repeat = await request(path, 'PATCH', 'operator-a', add, undefined, headers);
    expect(repeat.headers.get('Idempotency-Replayed')).toBe('true');
    expect(await repeat.json()).toEqual(await first.json());
    expect((await request(path, 'PATCH', 'operator-a', { ...add, version: 2 }, undefined, headers)).status).toBe(422);
    const conflict = await request(path, 'PATCH', 'operator-a', add);
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toMatchObject({ code: 'VERSION_CONFLICT', currentVersion: 2, currentSummary: { requests: 1 }, updatedBy: 'Operator' });
    const { entries } = await (await request('operator/audit', 'GET', 'operator-a')).json();
    expect(entries.map((item: { action: string }) => item.action)).toEqual(expect.arrayContaining(['REQUEST_ADDED', 'PLAN_CREATED']));
    expect(entries).toHaveLength(2);
  });

  it('creates a private, versioned profile and seeds only explicit onboarding plots', async () => {
    const request = client();
    const profile = { displayName: 'Operator A', shed: 'East Shed', village: 'Bharatpur', language: 'hi', phone: '' };
    const workspace = { profile, pump: settings, plots: [{ name: 'My real plot', crop: 'Peas', minutes: 30, deadline: 660 }] };
    expect((await request('plans', 'POST')).status).toBe(404);
    expect(await (await request('operator/profile', 'GET', 'operator-a')).json()).toEqual({ profile: null });
    expect((await request('operator/profile', 'PUT', 'operator-a', { version: 0, workspace })).status).toBe(201);
    expect(await (await request('operator/profile', 'GET', 'operator-b')).json()).toEqual({ profile: null });
    expect((await request('operator/profile', 'PUT', 'operator-a', { version: 0, workspace })).status).toBe(409);
    const changed = await request('operator/profile', 'PUT', 'operator-a', { version: 1, workspace: { ...workspace, profile: { ...profile, language: 'en' } } });
    expect(await changed.json()).toMatchObject({ profile: { version: 2, workspace: { profile: { language: 'en' } } } });
    const seeded = await request('operator/plan?date=2099-12-21', 'PUT', 'operator-a', { ...settings, useStarterPlots: true });
    expect((await seeded.json()).plan.plots).toMatchObject([{ name: 'My real plot' }]);
    const blank = await request('operator/plan?date=2099-12-22', 'PUT', 'operator-a', settings);
    expect((await blank.json()).plan.plots).toEqual([]);
  });
});
