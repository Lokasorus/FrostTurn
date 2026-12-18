import { randomUUID } from 'node:crypto';
import { CreateTableCommand, DeleteTableCommand, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApi } from './api';
import { DynamoRepository } from './dynamo';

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
      AttributeDefinitions: [{ AttributeName: 'pk', AttributeType: 'S' }],
      KeySchema: [{ AttributeName: 'pk', KeyType: 'HASH' }],
    }));
    tableCreated = true;
    api = createApi(new DynamoRepository(table, DynamoDBDocumentClient.from(client)));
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
});
