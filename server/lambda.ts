import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { createApi } from './api';
import { DynamoRepository } from './dynamo';

const table = process.env.TABLE_NAME;
if (!table) throw new Error('TABLE_NAME is required.');
const api = createApi(new DynamoRepository(table));

export async function handler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  if (event.body && event.body.length > 12_000) {
    return { statusCode: 413, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: '{"error":"The update is too large."}' };
  }
  const headers = new Headers();
  for (const [key, value] of Object.entries(event.headers)) if (value) headers.set(key, value);
  const request = new Request(`https://frostturn.internal${event.rawPath}`, {
    method: event.requestContext.http.method,
    headers,
    body: event.body ? (event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body) : undefined,
  });
  const response = await api(request);
  return { statusCode: response.status, headers: Object.fromEntries(response.headers), body: await response.text() };
}
