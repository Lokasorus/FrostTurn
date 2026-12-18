import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';

const base = process.env.FROSTTURN_URL ?? 'http://127.0.0.1:4173';
const concurrency = Number(process.env.FROSTTURN_CONCURRENCY ?? 16);
const requests = Number(process.env.FROSTTURN_REQUESTS ?? 1200);
const targetRps = Number(process.env.FROSTTURN_RPS ?? 0);
assert(Number.isInteger(concurrency) && concurrency > 0 && concurrency <= 40, 'Concurrency must be between 1 and 40.');
assert(Number.isInteger(requests) && requests >= concurrency, 'Request count must be at least the concurrency.');
assert(Number.isFinite(targetRps) && targetRps >= 0, 'The target rate must be a nonnegative number.');

const started = await fetch(`${base}/api/plans`, { method: 'POST' });
assert(started.ok, 'Could not create a test workspace.');
const { token } = await started.json();
const times = [];
const outcomes = new Map();
const begin = performance.now();
await Promise.all(Array.from({ length: concurrency }, async (_, worker) => {
  for (let index = worker; index < requests; index += concurrency) {
    if (targetRps) {
      const wait = begin + index * (1000 / targetRps) - performance.now();
      if (wait > 0) await delay(wait);
    }
    const start = performance.now();
    let status;
    try {
      const response = await fetch(`${base}/api/plan`, { headers: { Authorization: `Bearer ${token}` } });
      status = response.status;
      await response.arrayBuffer();
    } catch { status = 'network error'; }
    outcomes.set(status, (outcomes.get(status) ?? 0) + 1);
    times.push(performance.now() - start);
  }
}));
const elapsed = (performance.now() - begin) / 1000;
times.sort((a, b) => a - b);
const percentile = (p) => Number(times[Math.min(times.length - 1, Math.ceil(times.length * p) - 1)].toFixed(2));
console.log(JSON.stringify({ requests, concurrency, targetRps: targetRps || null, elapsedSeconds: Number(elapsed.toFixed(3)), requestsPerSecond: Math.round(requests / elapsed), p50Ms: percentile(0.5), p95Ms: percentile(0.95), statusCounts: Object.fromEntries(outcomes) }, null, 2));
assert.equal(outcomes.get(200), requests, 'Some requests did not return a successful response.');
