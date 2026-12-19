import { expect, it } from 'vitest';
import { createApi } from './api';
import { testLinkSealer } from './link-crypto';
import { MemoryRepository } from './repository';
import { hash } from './operator';

it('scopes, expires, encrypts, reveals, rotates and revokes a grower capability', async () => {
  const repository = new MemoryRepository();
  const api = createApi(repository, undefined, false, testLinkSealer());
  const actor = 'synthetic-operator';
  const date = '2099-12-21';
  function run(path: string, method = 'GET', body?: object, token?: string, requestActor?: string, idempotency?: string) {
    return api(new Request(`https://test.local/api/${path}`, {
      method, body: body ? JSON.stringify(body) : undefined,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(idempotency ? { 'Idempotency-Key': idempotency } : {}) },
    }), requestActor);
  }
  const schedule = `operator/plan?date=${date}`;
  const share = `operator/share?date=${date}`;
  const settings = { pump: 'Test pump', location: 'Bharatpur', start: 600, end: 900 };
  await run(schedule, 'PUT', settings, undefined, actor);
  const changed = await run(schedule, 'PATCH', { version: 1, command: { type: 'add', plot: { name: 'Test plot', crop: 'Peas', minutes: 30, deadline: 660 } } }, undefined, actor);
  const plotId = (await changed.json()).plan.plots[0].id;
  const states = async () => (await (await run(share, 'GET', undefined, undefined, actor)).json()).states;
  expect(await states()).toEqual({ [plotId]: 'Not issued' });
  await run(schedule, 'PATCH', { version: 2, command: { type: 'publish' } }, undefined, actor);
  const requestKey = 'link-operation-replay';
  const first = await run(share, 'POST', { plotId }, undefined, actor, requestKey);
  const issued = await first.json();
  expect(first.status).toBe(201);
  expect(issued.token).toHaveLength(43);
  expect(await states()).toEqual({ [plotId]: 'Active' });
  expect(issued.expiresAt).toBe(Date.parse('2099-12-23T00:00:00+05:30') / 1000);
  const lookup = await repository.get(`SHARE#${hash(issued.token)}`);
  expect(lookup).toMatchObject({ kind: 'share', plotId });
  const receipt = await repository.get(`OPERATOR#${hash(actor)}#OP#${hash(requestKey)}`);
  expect(JSON.stringify(receipt)).not.toContain(issued.token);
  const repeated = await run(share, 'POST', { plotId }, undefined, actor, requestKey);
  expect(repeated.headers.get('Idempotency-Replayed')).toBe('true');
  expect(await repeated.json()).toEqual(issued);
  expect((await run('grower', 'HEAD', undefined, issued.token)).status).toBe(200);
  expect((await run('grower', 'POST', {}, issued.token)).status).toBe(405);
  expect((await run(share, 'POST', { plotId, action: 'reveal' }, undefined, 'other-operator')).status).toBe(404);
  const reveal = await run(share, 'POST', { plotId, action: 'reveal' }, undefined, actor);
  expect(await reveal.json()).toEqual(issued);
  const rotated = await run(share, 'POST', { plotId, action: 'rotate' }, undefined, actor);
  expect(rotated.status).toBe(201);
  const replacement = await rotated.json();
  expect(replacement.token).not.toBe(issued.token);
  expect(await states()).toEqual({ [plotId]: 'Rotated/Replaced' });
  expect((await run('grower', 'GET', undefined, issued.token)).status).toBe(404);
  expect((await run('grower', 'GET', undefined, replacement.token)).status).toBe(200);
  await run(share, 'POST', { plotId, action: 'revoke' }, undefined, actor);
  expect(await states()).toEqual({ [plotId]: 'Revoked' });
  for (const token of [issued.token, replacement.token, 'invalid']) {
    expect(await (await run('grower', 'GET', undefined, token)).json()).toMatchObject({ error: 'This grower link has expired or is unavailable.', code: 'NOT_FOUND' });
  }
  const audit = await run('operator/audit', 'GET', undefined, undefined, actor);
  expect((await audit.json()).entries.map(({ action }: { action: string }) => action)).toEqual(expect.arrayContaining(['LINK_ISSUED', 'LINK_REVEALED', 'LINK_ROTATED', 'LINK_REVOKED']));
});

it('does not decrypt a capability under another scope', async () => {
  const sealer = testLinkSealer();
  const cipher = await sealer.seal('synthetic capability', 'test-scope');
  expect(await sealer.reveal(cipher, 'test-scope')).toBe('synthetic capability');
  await expect(sealer.reveal(cipher, 'other-scope')).rejects.toThrow();
});
