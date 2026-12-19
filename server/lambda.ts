import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { createApi } from './api';
import { DynamoRepository } from './dynamo';
import { serveFrontend } from './frontend';
import { createOperatorVerifier } from './auth';
import { kmsLinkSealer } from './link-crypto';
import { pollyAudio } from './audio';
import { requestLog, traceAsync } from './telemetry';

const table = process.env.TABLE_NAME;
if (!table) throw new Error('TABLE_NAME is required.');
const { OPERATOR_POOL_ID: poolId, OPERATOR_CLIENT_ID: clientId, OPERATOR_LOGIN: login, AWS_REGION: region } = process.env;
if (!poolId || !clientId || !login || !region) throw new Error('Cognito configuration is required.');
const auth = { mode: 'cognito' as const, poolId, clientId, logoutUrl: `${login}/logout` };
const verifyOperator = createOperatorVerifier(poolId, clientId);
const capabilityKey = process.env.CAPABILITY_KEY_ARN;
if (!capabilityKey) throw new Error('The capability key is required.');
const audioBucket = process.env.AUDIO_BUCKET;
if (process.env.AUDIO_ENABLED === 'true' && !audioBucket) throw new Error('The audio bucket is required when audio is enabled.');
const api = createApi(new DynamoRepository(table), auth, false, kmsLinkSealer(capabilityKey), process.env.AUDIO_ENABLED === 'true' && audioBucket ? pollyAudio(audioBucket) : undefined);
const authOrigins = [`https://cognito-idp.${region}.amazonaws.com`, new URL(auth.logoutUrl).origin];
const frontendBucket = process.env.FRONTEND_BUCKET;
const s3 = frontendBucket ? new S3Client({}) : undefined;

export async function handler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  const requestId = event.requestContext.requestId;
  const started = performance.now();
  let operatorId: string | undefined;
  function logged(status: number, body?: string, audioCacheHit?: boolean) {
    const entry = requestLog({ requestId, path: event.rawPath, operatorId, status, body, audioCacheHit, latencyMs: performance.now() - started });
    const write = status >= 500 ? console.error : status >= 400 ? console.warn : console.info;
    write(entry);
  }
  const fail = (status: number, code: string, error: string) => {
    const body = JSON.stringify({ error, code, requestId });
    logged(status, body);
    return { statusCode: status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Request-Id': requestId }, body };
  };
  if (frontendBucket && s3 && !event.rawPath.startsWith('/api/')) {
    const response = await serveFrontend(event.rawPath, event.requestContext.http.method, async (key) => {
      try {
        const { Body } = await s3.send(new GetObjectCommand({ Bucket: frontendBucket, Key: key }));
        return Body ? Body.transformToByteArray() : null;
      } catch (error) {
        if (error instanceof Error && error.name === 'NoSuchKey') return null;
        throw error;
      }
    }, authOrigins, requestId, process.env.AUDIO_ORIGIN);
    logged(response.statusCode ?? 200, response.statusCode === 503 ? '{"code":"ASSET_UNAVAILABLE"}' : undefined);
    return response;
  }
  if (event.body && event.body.length > 12_000) {
    return fail(413, 'PAYLOAD_TOO_LARGE', 'The update is too large.');
  }
  const headers = new Headers();
  for (const [key, value] of Object.entries(event.headers)) if (value) headers.set(key, value);
  const query = event.rawQueryString ? `?${event.rawQueryString}` : '';
  const request = new Request(`https://frostturn.internal${event.rawPath}${query}`, {
    method: event.requestContext.http.method,
    headers,
    body: event.body ? (event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body) : undefined,
  });
  if (event.rawPath.startsWith('/api/operator/')) {
    try { operatorId = await traceAsync('auth', () => verifyOperator(headers.get('authorization'))); }
    catch {
      return fail(503, 'AUTH_UNAVAILABLE', 'Operator sign-in is temporarily unavailable.');
    }
  }
  const response = await api(request, operatorId, requestId);
  const body = await response.text();
  const audioCache = response.headers.get('X-FrostTurn-Audio-Cache');
  logged(response.status, body, audioCache ? audioCache === 'hit' : undefined);
  return { statusCode: response.status, headers: Object.fromEntries(response.headers), body };
}
