import { createHash } from 'node:crypto';
import xray from 'aws-xray-sdk-core';

const routeNames = new Set(['/', '/sample', '/api/health', '/api/config', '/api/grower', '/api/grower/audio', '/api/operator/plan',
  '/api/operator/dates', '/api/operator/pumps', '/api/operator/directory', '/api/operator/directory-import', '/api/operator/profile',
  '/api/operator/notifications', '/api/operator/fairness', '/api/operator/audit', '/api/operator/share', '/api/operator/inbox', '/api/operator/intake',
  '/api/operator/sync', '/api/intake', '/api/request-status', '/api/grower/poll', '/api/grower/action']);

export function routeName(path: string) {
  if (routeNames.has(path)) return path;
  const grower = /^\/api\/grower\/[^/]+\/(audio|poll|action)$/.exec(path);
  if (grower) return `/api/grower/{token}/${grower[1]}`;
  if (/^\/api\/intake\/[^/]+$/.test(path)) return '/api/intake/{code}';
  if (/^\/api\/request-status\/[^/]+\/poll$/.test(path)) return '/api/request-status/{token}/poll';
  const page = /^\/(r|g|request-status)\/[^/]+$/.exec(path);
  if (page) return `/${page[1]}/{capability}`;
  return path.startsWith('/api/') ? '/api/unknown' : '/asset';
}

function subsegment(name: 'auth' | 'solver' | 'dynamo' | 'polly') {
  if (!process.env._X_AMZN_TRACE_ID) return undefined;
  try { return xray.getSegment()?.addNewSubsegment(name); }
  catch { return undefined; }
}

export function traceSync<T>(name: 'solver', action: () => T): T {
  const tracing = subsegment(name);
  try { return action(); }
  catch (error) { tracing?.addErrorFlag(); throw error; }
  finally { tracing?.close(); }
}

export async function traceAsync<T>(name: 'auth' | 'dynamo' | 'polly', action: () => Promise<T>): Promise<T> {
  const tracing = subsegment(name);
  try { return await action(); }
  catch (error) { tracing?.addErrorFlag(); throw error; }
  finally { tracing?.close(); }
}

export function requestLog({ requestId, path, operatorId, latencyMs, status, body, audioCacheHit }: {
  requestId: string; path: string; operatorId?: string; latencyMs: number; status: number; body?: string; audioCacheHit?: boolean;
}) {
  let code: string | null = null;
  let solverMs: number | null = null;
  if (body) {
    try {
      const result = JSON.parse(body);
      if (status >= 400 && typeof result?.code === 'string' && /^[A-Z_]{1,36}$/.test(result.code)) code = result.code;
      if (status < 400 && typeof result?.plan?.solver?.solverDurationMs === 'number') solverMs = result.plan.solver.solverDurationMs;
    } catch { /* Static responses have no application metadata. */ }
  }
  return {
    level: status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info',
    requestId: /^[\w+/=-]{1,70}$/.test(requestId) ? requestId : 'unavailable',
    route: routeName(path),
    operatorHash: operatorId ? createHash('sha256').update(operatorId).digest('hex').slice(0, 16) : null,
    latencyMs: Math.round(latencyMs * 100) / 100,
    status,
    errorCode: code,
    solverMs,
    audioCacheHit: audioCacheHit ?? null,
  };
}
