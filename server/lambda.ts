import type { APIGatewayProxyEventV2, APIGatewayProxyEventV2WithJWTAuthorizer, APIGatewayProxyResultV2 } from 'aws-lambda';
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { createApi } from './api';
import { DynamoRepository } from './dynamo';
import { serveFrontend } from './frontend';

const table = process.env.TABLE_NAME;
if (!table) throw new Error('TABLE_NAME is required.');
const { OPERATOR_ISSUER: issuer, OPERATOR_CLIENT_ID: clientId, OPERATOR_LOGIN: login } = process.env;
const auth = issuer && clientId && login ? { mode: 'cognito' as const, authority: issuer, clientId, logoutUrl: `${login}/logout` } : undefined;
const api = createApi(new DynamoRepository(table), auth);
const authOrigins = auth ? [new URL(auth.authority).origin, new URL(auth.logoutUrl).origin] : [];
const frontendBucket = process.env.FRONTEND_BUCKET;
const s3 = frontendBucket ? new S3Client({}) : undefined;

export async function handler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  if (frontendBucket && s3 && !event.rawPath.startsWith('/api/')) {
    return serveFrontend(event.rawPath, event.requestContext.http.method, async (key) => {
      try {
        const { Body } = await s3.send(new GetObjectCommand({ Bucket: frontendBucket, Key: key }));
        return Body ? Body.transformToByteArray() : null;
      } catch (error) {
        if (error instanceof Error && error.name === 'NoSuchKey') return null;
        throw error;
      }
    }, authOrigins);
  }
  if (event.body && event.body.length > 12_000) {
    return { statusCode: 413, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: '{"error":"The update is too large."}' };
  }
  const headers = new Headers();
  for (const [key, value] of Object.entries(event.headers)) if (value) headers.set(key, value);
  const query = event.rawQueryString ? `?${event.rawQueryString}` : '';
  const request = new Request(`https://frostturn.internal${event.rawPath}${query}`, {
    method: event.requestContext.http.method,
    headers,
    body: event.body ? (event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body) : undefined,
  });
  const claims = (event as APIGatewayProxyEventV2WithJWTAuthorizer).requestContext.authorizer?.jwt.claims;
  const operatorId = claims?.token_use === 'access' && typeof claims.sub === 'string' ? claims.sub : undefined;
  const response = await api(request, operatorId);
  return { statusCode: response.status, headers: Object.fromEntries(response.headers), body: await response.text() };
}
