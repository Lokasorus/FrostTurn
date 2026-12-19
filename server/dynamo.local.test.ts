import { randomUUID } from 'node:crypto';
import { CreateTableCommand, DeleteTableCommand, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApi } from './api';
import { DynamoRepository } from './dynamo';
import { OPERATOR_DATE_INDEX } from './repository';
import { testLinkSealer } from './link-crypto';
import { todayInIndia } from '../src/domain/model';

const endpoint = process.env.FROSTTURN_DYNAMODB_LOCAL;

describe.runIf(Boolean(endpoint))('AWS DynamoDB Local integration', () => {
  const table = `frostturn-test-${randomUUID()}`;
  let client: DynamoDBClient;
  let api: ReturnType<typeof createApi>;
  let tableCreated = false;

  beforeAll(async () => {
    const host = new URL(endpoint!);
    if (host.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(host.hostname)) {
      throw new Error('The DynamoDB Local test endpoint must be a loopback HTTP address.');
    }
    client = new DynamoDBClient({ region: 'ap-south-1', endpoint, credentials: { accessKeyId: 'local', secretAccessKey: 'local' } });
    await client.send(new CreateTableCommand({
      TableName: table, BillingMode: 'PAY_PER_REQUEST',
      AttributeDefinitions: [
        { AttributeName: 'pk', AttributeType: 'S' },
        { AttributeName: 'operator', AttributeType: 'S' },
        { AttributeName: 'scheduledDate', AttributeType: 'S' },
      ],
      KeySchema: [{ AttributeName: 'pk', KeyType: 'HASH' }],
      GlobalSecondaryIndexes: [{
        IndexName: OPERATOR_DATE_INDEX,
        KeySchema: [{ AttributeName: 'operator', KeyType: 'HASH' }, { AttributeName: 'scheduledDate', KeyType: 'RANGE' }],
        Projection: { ProjectionType: 'KEYS_ONLY' },
      }],
    }));
    tableCreated = true;
    api = createApi(new DynamoRepository(table, DynamoDBDocumentClient.from(client)), undefined, true, testLinkSealer());
  }, 15_000);

  afterAll(async () => {
    if (tableCreated) await client.send(new DeleteTableCommand({ TableName: table }));
    client?.destroy();
  });

  it('persists plans, rejects a stale DynamoDB write, and resolves a read-only link', async () => {
    const request = (path: string, method: string, token?: string, data?: object) => api(new Request(`http://localhost/api/${path}`, {
      method, headers: token ? { Authorization: `Bearer ${token}` } : undefined, body: data ? JSON.stringify(data) : undefined,
    }));
    const created = await request('plans', 'POST');
    expect(created.status).toBe(201);
    const { token } = await created.json();
    const result = await Promise.all(['plot-1', 'plot-2'].map((id) => request('plan', 'PATCH', token, { version: 1, command: { type: 'remove', id } })));
    expect(result.map(({ status }) => status).sort()).toEqual([200, 409]);
    const { plan } = await (await request('plan', 'GET', token)).json();
    expect(plan.version).toBe(2);
    const share = await request('share', 'POST', token, { plotId: 'plot-12' });
    expect(share.status).toBe(201);
    const grower = await request('grower', 'GET', (await share.json()).token);
    expect(await grower.json()).toMatchObject({ plot: { name: 'Station Edge' } });
  }, 15_000);

  it('stores operator dates without demo expiry and retrieves them through the index', async () => {
    const day = '2099-12-21';
    const planUrl = `http://localhost/api/operator/plan?date=${day}`;
    const created = await api(new Request(planUrl, {
      method: 'PUT', body: JSON.stringify({ pump: 'East well', location: 'Bharatpur', start: 600, end: 900 }),
    }), 'operator-test');
    expect(created.status).toBe(201);
    const active = await api(new Request(planUrl), 'operator-test');
    expect(await active.json()).toMatchObject({ plan: { date: day, settings: { start: 600, end: 900 } } });
    const list = await api(new Request('http://localhost/api/operator/dates'), 'operator-test');
    expect(await list.json()).toEqual({ dates: [day] });
  });

  it('commits audit and idempotency records atomically for competing writes', async () => {
    const base = 'http://localhost/api/operator/';
    const path = 'plan?date=2099-12-22';
    const request = (operation: string, method = 'GET', data?: object, key?: string) => api(new Request(`${base}${operation}`, {
      method, body: data ? JSON.stringify(data) : undefined, headers: key ? { 'Idempotency-Key': key } : undefined,
    }), 'transaction-check');
    expect((await request(path, 'PUT', { pump: 'East well', location: 'Bharatpur', start: 600, end: 900 })).status).toBe(201);
    const changes = ['First', 'Second'].map((name) => ({ version: 1, command: { type: 'add', plot: { name, crop: 'Peas', minutes: 30, deadline: 660 } } }));
    const results = await Promise.all(changes.map((change, index) => request(path, 'PATCH', change, `unique-operation-${index}`)));
    expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
    const winner = results.findIndex(({ status }) => status === 200);
    const repeated = await request(path, 'PATCH', changes[winner], `unique-operation-${winner}`);
    expect(repeated.headers.get('Idempotency-Replayed')).toBe('true');
    const { entries } = await (await request('audit')).json();
    expect(entries).toHaveLength(2);
    expect(entries.map(({ action }: { action: string }) => action)).toContain('REQUEST_ADDED');
  }, 15_000);

  it('publishes one private ticket atomically when two inbox approvals compete', async () => {
    const date = todayInIndia();
    const pump = { pump: 'Fixture pump', location: 'Bharatpur', start: 600, end: 900 };
    const request = (path: string, method = 'GET', body?: object, capability?: string, key?: string) => api(new Request(`http://localhost/api/${path}`, {
      method, body: body && JSON.stringify(body),
      headers: { ...(capability ? { Authorization: `Bearer ${capability}` } : {}), ...(key ? { 'Idempotency-Key': key } : {}) },
    }), path.startsWith('operator/') ? 'workflow-dynamo-fixture' : undefined);
    expect((await request('operator/profile', 'PUT', { version: 0, workspace: {
      profile: { displayName: 'Fixture user', shed: 'Fixture shed', village: 'Bharatpur', phone: '', language: 'en' }, pump, plots: [],
    } })).status).toBe(201);
    await request('operator/intake', 'POST', { action: 'enable' });
    const { code } = await (await request('operator/intake')).json();
    const submission = await request('intake', 'POST', {
      date, name: 'Fixture field', grower: 'Fixture grower', phone: '', minutes: 30, deadline: 720, note: '', language: 'hi', crop: 'Peas',
    }, code, 'dynamo-fixture-idempotency');
    expect(submission.status).toBe(201);
    const { receipt } = await submission.json();
    const inbox = `operator/inbox?date=${date}`;
    const { items } = await (await request(inbox)).json();
    expect(items).toHaveLength(1);
    const body = { action: 'approve', id: items[0].id, todayVersion: 0 };
    const decisions = await Promise.all([request(inbox, 'POST', body), request(inbox, 'POST', body)]);
    expect(decisions.map(({ status }) => status).sort()).toEqual([200, 409]);
    const status = await (await request('request-status', 'GET', undefined, receipt)).json();
    expect(status.request.status).toBe('APPROVED');
    const token = status.request.ticket.split('/').at(-1);
    expect((await request('grower/action', 'POST', { action: 'ACKNOWLEDGE' }, token)).status).toBe(201);
    expect(await (await request(`operator/sync?date=${date}`)).json()).toMatchObject({ count: 0, confirmations: [items[0].id] });
  }, 15_000);
});
