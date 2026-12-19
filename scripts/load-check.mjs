import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { CreateTableCommand, DeleteTableCommand, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { createApi } from '../server/api.ts';
import { DynamoRepository } from '../server/dynamo.ts';
import { testLinkSealer } from '../server/link-crypto.ts';
import { MemoryRepository, OPERATOR_DATE_INDEX } from '../server/repository.ts';

const total = Number(process.env.FROSTTURN_REQUESTS ?? 300);
const rate = Number(process.env.FROSTTURN_RPS ?? 30);
const concurrency = Number(process.env.FROSTTURN_CONCURRENCY ?? 16);
assert(Number.isInteger(total) && total >= concurrency);
assert(Number.isInteger(concurrency) && concurrency >= 1 && concurrency <= 100);
assert(Number.isFinite(rate) && rate > 0 && rate <= 500);
const localEndpoint = process.env.FROSTTURN_DYNAMODB_LOCAL;
const table = `frostturn-load-${randomUUID()}`;
let sdk;
let created = false;
let server;
let repository = new MemoryRepository();

try {
  if (localEndpoint) {
    const endpoint = new URL(localEndpoint);
    assert(endpoint.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(endpoint.hostname), 'Use DynamoDB Local on loopback.');
    sdk = new DynamoDBClient({ endpoint: endpoint.href, region: 'ap-south-1', credentials: { accessKeyId: 'local', secretAccessKey: 'local' } });
    await sdk.send(new CreateTableCommand({
      TableName: table, BillingMode: 'PAY_PER_REQUEST',
      AttributeDefinitions: ['pk', 'operator', 'scheduledDate'].map((AttributeName) => ({ AttributeName, AttributeType: 'S' })),
      KeySchema: [{ AttributeName: 'pk', KeyType: 'HASH' }],
      GlobalSecondaryIndexes: [{ IndexName: OPERATOR_DATE_INDEX, KeySchema: [{ AttributeName: 'operator', KeyType: 'HASH' }, { AttributeName: 'scheduledDate', KeyType: 'RANGE' }], Projection: { ProjectionType: 'KEYS_ONLY' } }],
    }));
    created = true;
    repository = new DynamoRepository(table, DynamoDBDocumentClient.from(sdk));
  }
  const service = createApi(repository, undefined, false, testLinkSealer());
  const tenants = new Map();
  server = createServer(async (req, res) => {
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const request = new Request(new URL(req.url, 'http://127.0.0.1'), {
        method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined,
      });
      const actor = tenants.get(req.headers.authorization);
      const response = await service(request, actor);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(await response.text());
    } catch { res.writeHead(500).end(); }
  });
  await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
  const base = `http://127.0.0.1:${server.address().port}`;
  const date = '2099-12-21';
  const path = `operator/plan?date=${date}`;
  const settings = { pump: 'Load check pump', location: 'Bharatpur', start: 600, end: 900 };
  const authorization = (token) => ({ Authorization: `Bearer ${token}` });
  const send = (operation, token, method = 'GET', body) => fetch(`${base}/api/${operation}`, {
    method, headers: authorization(token), body: body ? JSON.stringify(body) : undefined,
  });
  const samples = [];
  for (let index = 0; index < 8; index += 1) {
    const operatorToken = randomUUID();
    tenants.set(`Bearer ${operatorToken}`, `load-fixture-${index}`);
    assert.equal((await send(path, operatorToken, 'PUT', settings)).status, 201);
    const plot = { name: `Load plot ${index}`, crop: 'Peas', minutes: 30, deadline: 660 };
    const response = await send(path, operatorToken, 'PATCH', { version: 1, command: { type: 'add', plot } });
    const { plan } = await response.json();
    assert.equal((await send(path, operatorToken, 'PATCH', { version: 2, command: { type: 'publish' } })).status, 200);
    const share = await send(`operator/share?date=${date}`, operatorToken, 'POST', { plotId: plan.plots[0].id });
    assert.equal(share.status, 201);
    samples.push({ operator: operatorToken, grower: (await share.json()).token });
  }
  const times = { operator: [], grower: [] };
  const statuses = {};
  const start = performance.now();
  await Promise.all(Array.from({ length: concurrency }, async (_, worker) => {
    for (let index = worker; index < total; index += concurrency) {
      const wait = start + index * 1000 / rate - performance.now();
      if (wait > 0) await delay(wait);
      const type = index % 2 ? 'operator' : 'grower';
      const sample = samples[Math.floor(index / 2) % samples.length];
      const now = performance.now();
      const response = await send(type === 'operator' ? path : 'grower', sample[type]);
      await response.arrayBuffer();
      times[type].push(performance.now() - now);
      statuses[response.status] = (statuses[response.status] ?? 0) + 1;
    }
  }));
  const elapsed = (performance.now() - start) / 1000;
  const operator = samples[0].operator;
  const writes = await Promise.all(Array.from({ length: 8 }, (_, index) => send(path, operator, 'PATCH', {
    version: 3, command: { type: 'add', plot: { name: `Concurrent plot ${index}`, crop: 'Peas', minutes: 15, deadline: 660 } },
  })));
  const accepted = writes.filter(({ status }) => status === 200).length;
  const conflicts = writes.filter(({ status }) => status === 409).length;
  const latest = (await (await send(path, operator)).json()).plan;
  function percentiles(values) {
    values.sort((a, b) => a - b);
    const p = (n) => Number(values[Math.max(0, Math.ceil(values.length * n) - 1)].toFixed(2));
    return { requests: values.length, p50Ms: p(.5), p95Ms: p(.95), p99Ms: p(.99) };
  }
  assert.equal(statuses[200], total);
  assert.equal(accepted, 1);
  assert.equal(conflicts, 7);
  assert.equal(latest.version, 4);
  assert.equal(latest.plots.length, 2);
  console.log(JSON.stringify({ scope: `Loopback HTTP with ${sdk ? 'DynamoDB Local' : 'in-memory storage'}, eight independent schedules`, rate, achievedRps: Number((total / elapsed).toFixed(2)),
    statusCounts: statuses, grower: percentiles(times.grower), operator: percentiles(times.operator), concurrentWrites: { accepted, conflicts, finalVersion: latest.version, finalPlotCount: latest.plots.length },
  }, null, 2));
} finally {
  if (server) await new Promise((done) => server.close(done));
  if (created) await sdk.send(new DeleteTableCommand({ TableName: table }));
  sdk?.destroy();
}
