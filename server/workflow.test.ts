import { beforeEach, describe, expect, it } from 'vitest';
import { createApi } from './api';
import { hash } from './operator';
import { testLinkSealer } from './link-crypto';
import { MemoryRepository } from './repository';
import { todayInIndia } from '../src/domain/model';
import { addDays } from '../src/domain/workspace';

const actor = 'workflow-operator';
const day = todayInIndia();
const tomorrow = addDays(day, 1);
const settings = { pump: 'North well', location: 'Bharatpur', start: 600, end: 735 };
const input = { grower: 'Grower Fixture', name: 'North plot', date: day, crop: 'Mustard', minutes: 30, deadline: 720, phone: '', language: 'hi', note: 'Dry soil' };
const endpoint = (part: string, date = day) => `operator/${part}?date=${date}`;

function fixture() {
  const repository = new MemoryRepository();
  const api = createApi(repository, undefined, false, testLinkSealer());
  async function call(path: string, method = 'GET', data?: object, init?: { capability?: string; key?: string; other?: boolean }) {
    return api(new Request(`https://example.invalid/api/${path}`, {
      method, body: data && JSON.stringify(data),
      headers: { ...(init?.capability ? { Authorization: `Bearer ${init.capability}` } : {}), ...(init?.key ? { 'Idempotency-Key': init.key } : {}) },
    }), path.startsWith('operator/') ? init?.other ? 'different-operator' : actor : undefined);
  }
  const signup = () => call('operator/profile', 'PUT', { version: 0, workspace: {
    profile: { displayName: 'Operator Fixture', shed: 'North shed', village: 'Bharatpur', phone: '', language: 'en' },
    pump: settings, plots: [],
  } });
  async function enable() {
    expect((await call('operator/intake', 'POST', { action: 'enable' })).status).toBe(200);
    return (await (await call('operator/intake')).json()).code as string;
  }
  async function publish(capability: string, plot = input, key = 'workflow-request') {
    const result = await call('intake', 'POST', plot, { capability, key });
    expect(result.status).toBe(201);
    const { receipt } = await result.json();
    const { items } = await (await call(endpoint('inbox'))).json();
    const row = items.find((item: { details?: typeof input }) => item.details?.name === plot.name);
    const preview = await (await call(endpoint('inbox'), 'POST', { id: row.id, action: 'preview' })).json();
    const accepted = await call(endpoint('inbox'), 'POST', { id: row.id, action: 'approve', todayVersion: preview.todayVersion });
    expect(accepted.status).toBe(200);
    const { request } = await (await call('request-status', 'GET', undefined, { capability: receipt })).json();
    return { receipt, ticket: request.ticket.split('/').at(-1) as string, id: row.id as string };
  }
  return { repository, call, signup, enable, publish };
}

describe('public request and operator inbox', () => {
  let service: ReturnType<typeof fixture>;
  beforeEach(async () => {
    service = fixture();
    expect((await service.signup()).status).toBe(201);
  });

  it('rotates and disables intake, rejects honeypots, and hides private operator and schedule fields', async () => {
    const { call, enable } = service;
    const code = await enable();
    expect(await (await call('intake', 'GET', undefined, { capability: code })).json()).toEqual({ pump: settings.pump, hours: { start: 600, end: 735 }, outage: false });
    expect((await call('intake', 'POST', { ...input, website: 'filled' }, { capability: code, key: 'honeypot-fixture' })).status).toBe(400);
    await call('operator/intake', 'POST', { action: 'rotate' });
    const replacement = (await (await call('operator/intake')).json()).code;
    expect(replacement).not.toBe(code);
    expect((await call('intake', 'GET', undefined, { capability: code })).status).toBe(404);
    await call('operator/intake', 'POST', { action: 'disable' });
    expect((await call('intake', 'GET', undefined, { capability: replacement })).status).toBe(404);
  });

  it('deduplicates, scopes and hashes receipts, caps each day, and handles withdrawal', async () => {
    const { repository, call, enable } = service;
    const code = await enable();
    const send = (key: string, fields = input) => call('intake', 'POST', fields, { capability: code, key });
    const first = await (await send('same-request')).json();
    expect(await (await send('same-request')).json()).toEqual(first);
    const lookup = await repository.get(`RECEIPT#${hash(first.receipt)}`);
    expect(lookup).toMatchObject({ kind: 'receipt', expiresAt: Date.parse(`${addDays(day, 3)}T00:00:00+05:30`) / 1000 });
    expect(await repository.get(`RECEIPT#${first.receipt}`)).toBeNull();
    if (lookup?.kind !== 'receipt') throw Error('Missing receipt lookup');
    const stored = await repository.get(lookup.requestKey);
    expect(JSON.stringify(stored)).not.toContain(first.receipt);
    expect((await send('same-request', { ...input, name: 'Changed plot' })).status).toBe(422);
    const privateView = await (await call('request-status', 'GET', undefined, { capability: first.receipt })).json();
    expect(privateView.request).toMatchObject({ status: 'PENDING' });
    expect(JSON.stringify(privateView)).not.toContain(input.grower);
    expect(await (await call('request-status?sinceRevision=1', 'GET', undefined, { capability: first.receipt })).json()).toEqual({ changed: false, revision: 1 });
    for (let i = 0; i < 24; i += 1) expect((await send(`pending-${i}-fixture`)).status).toBe(201);
    expect(await (await send('over-cap-fixture')).json()).toMatchObject({ code: 'QUEUE_FULL' });
    expect(await (await call(endpoint('inbox'), 'GET', undefined, { other: true })).json()).toMatchObject({ items: [] });
    expect((await call('request-status', 'POST', {}, { capability: first.receipt })).status).toBe(200);
    expect((await send('after-withdraw')).status).toBe(201);
  });

  it('atomically publishes a private ticket, records confirmation, and defers after an outage', async () => {
    const { call, enable, publish } = service;
    const code = await enable();
    const { ticket } = await publish(code);
    const prior = await (await call('grower/poll', 'GET', undefined, { capability: ticket })).json();
    expect(prior.ticket.plot.name).toBe(input.name);
    expect((await call('grower/action', 'POST', { action: 'ACKNOWLEDGE' }, { capability: ticket })).status).toBe(201);
    const { confirmations, plan } = await (await call(endpoint('sync'))).json();
    expect(confirmations).toContain(plan.plots[0].id);
    await call(endpoint('plan'), 'PATCH', { version: plan.version, command: { type: 'publish-outage', outage: { start: 600, end: 630, reason: 'Power cut' } } });
    const changed = await (await call(`grower/poll?sinceRevision=${prior.revision}`, 'GET', undefined, { capability: ticket })).json();
    expect(changed.ticket).toMatchObject({ change: 'SHIFTED', booking: { start: 630 } });
    expect(changed.ticket.confirmedAt).toBeUndefined();
    expect((await call('grower/action', 'POST', { action: 'REQUEST_DEFER', note: 'Tomorrow morning' }, { capability: ticket, key: 'defer-fixture' })).status).toBe(201);
    const list = (await (await call(endpoint('inbox'))).json()).items;
    const id = list.find((item: { kind: string }) => item.kind === 'REQUEST_DEFER').id;
    const preview = await (await call(endpoint('inbox'), 'POST', { action: 'preview', id })).json();
    expect(preview.after.optimized.bookings).toEqual([]);
    expect(preview.tomorrow.plots).toMatchObject([{ name: input.name }]);
    expect((await call(endpoint('inbox'), 'POST', { action: 'approve', id, todayVersion: preview.todayVersion, tomorrowVersion: preview.tomorrowVersion })).status).toBe(200);
    const result = await (await call('grower/poll', 'GET', undefined, { capability: ticket })).json();
    expect(result.ticket).toMatchObject({ booking: null, deferredTo: tomorrow, currentRequest: { status: 'APPROVED', movedTo: tomorrow } });
    const offlineSource = await (await call('grower', 'GET', undefined, { capability: ticket })).json();
    expect(offlineSource).toMatchObject({ booking: null, deferredTo: tomorrow });
    expect(offlineSource).not.toHaveProperty('currentRequest');
    expect((await (await call(endpoint('plan', tomorrow))).json()).plan.status).toBe('DRAFT');
  });

  it('leaves today intact when tomorrow reached the cap and supports withdrawing a grower action', async () => {
    const { call, enable, publish } = service;
    const { ticket } = await publish(await enable());
    await call(endpoint('plan', tomorrow), 'PUT', settings);
    for (let i = 0; i < 14; i += 1) {
      expect((await call(endpoint('plan', tomorrow), 'PATCH', { version: i + 1, command: { type: 'add', plot: { name: `Fixture plot ${i}`, crop: 'Peas', minutes: 15, deadline: 720 } } })).status).toBe(200);
    }
    await call('grower/action', 'POST', { action: 'REQUEST_DEFER', note: '' }, { capability: ticket });
    const { items } = await (await call(endpoint('inbox'))).json();
    const id = items[0].id;
    expect(await (await call(endpoint('inbox'), 'POST', { id, action: 'preview' })).json()).toMatchObject({ code: 'PLAN_CAP' });
    const result = await (await call('grower/poll', 'GET', undefined, { capability: ticket })).json();
    expect(result.ticket.booking).not.toBeNull();
    expect(result.ticket.currentRequest.status).toBe('PENDING');
    expect((await (await call('grower/action', 'POST', { action: 'WITHDRAW' }, { capability: ticket })).json()).request.status).toBe('WITHDRAWN');
  });

  it('executes only deadline-safe swaps and shares only the requesting grower’s ticket', async () => {
    const { call, enable, publish } = service;
    const code = await enable();
    const first = await publish(code);
    const second = await publish(code, { ...input, name: 'Private second plot', grower: 'Private fixture', deadline: 735 }, 'second-intake-fixture');
    const before = (await (await call('grower/poll', 'GET', undefined, { capability: first.ticket })).json()).ticket;
    expect(JSON.stringify(before)).not.toContain('Private second plot');
    const initial = (await (await call(endpoint('plan'))).json()).plan;
    const firstSlot = initial.optimized.bookings.find(({ plotId }: { plotId: string }) => plotId === first.id);
    const secondSlot = initial.optimized.bookings.find(({ plotId }: { plotId: string }) => plotId === second.id);
    expect((await call('grower/action', 'POST', { action: 'REQUEST_SWAP', start: secondSlot.start, end: secondSlot.end, note: '' }, { capability: first.ticket })).status).toBe(201);
    const { items } = await (await call(endpoint('inbox'))).json();
    const id = items[0].id;
    const preview = await (await call(endpoint('inbox'), 'POST', { action: 'preview', id })).json();
    expect(preview.candidates).toMatchObject([{ id: second.id, slot: { start: secondSlot.start } }]);
    expect((await call(endpoint('inbox'), 'POST', { action: 'approve', id, swap: first.id, todayVersion: preview.todayVersion })).status).toBe(409);
    expect((await call(endpoint('inbox'), 'POST', { action: 'approve', id, swap: second.id, todayVersion: preview.todayVersion })).status).toBe(200);
    const [a, b] = await Promise.all([first.ticket, second.ticket].map(async (capability) => (await (await call('grower/poll', 'GET', undefined, { capability })).json()).ticket));
    expect(a.booking.start).toBe(secondSlot.start);
    expect(b.booking.start).toBe(firstSlot.start);
    expect(JSON.stringify(a)).not.toContain('Private second plot');
  });

  it('keeps the directory independent from the 14-plot daily solver limit', async () => {
    const { call } = service;
    const plot = (i: number) => ({ name: `Directory fixture ${i}`, crop: 'Peas', minutes: 15, grower: '', phone: '', language: 'en', notes: '' });
    expect((await call('operator/directory-import', 'POST', Array.from({ length: 14 }, (_, i) => plot(i)))).status).toBe(201);
    expect((await call('operator/directory-import', 'POST', [plot(14), plot(15), plot(16)])).status).toBe(201);
    expect((await (await call('operator/directory')).json()).plots).toHaveLength(17);
    await call(endpoint('plan'), 'PUT', settings);
    for (let i = 0; i < 14; i += 1) {
      expect((await call(endpoint('plan'), 'PATCH', { version: i + 1, command: { type: 'add', plot: { name: plot(i).name, crop: 'Peas', minutes: 15, deadline: 720 } } })).status).toBe(200);
    }
    expect(await (await call(endpoint('plan'), 'PATCH', { version: 15, command: { type: 'add', plot: { name: plot(14).name, crop: 'Peas', minutes: 15, deadline: 720 } } })).json()).toMatchObject({ code: 'REQUEST_LIMIT' });
  });
});
