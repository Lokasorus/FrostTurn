import { describe, expect, it, vi } from 'vitest';
import { serveFrontend } from './frontend';

describe('frontend delivery through API Gateway', () => {
  const read = vi.fn(async () => new Uint8Array([0xff, 0x00, 0x7f]));

  it('serves the entry page and returns hashed assets with an immutable cache policy', async () => {
    const home = await serveFrontend('/', 'GET', read);
    expect(read).toHaveBeenLastCalledWith('index.html');
    expect(home.headers?.['Cache-Control']).toBe('no-cache');
    const asset = await serveFrontend('/assets/index-Ab3.js', 'GET', read);
    expect(read).toHaveBeenLastCalledWith('assets/index-Ab3.js');
    expect(asset).toMatchObject({ statusCode: 200, isBase64Encoded: true, body: '/wB/', headers: { 'Cache-Control': 'public, max-age=31536000, immutable' } });
    expect((await serveFrontend('/fonts/manrope.woff2', 'HEAD', read)).body).toBeUndefined();
  });

  it('only reads designated public assets and never reads S3 for an invalid request', async () => {
    const invalid = vi.fn();
    expect((await serveFrontend('/assets/../private.txt', 'GET', invalid)).statusCode).toBe(404);
    expect((await serveFrontend('/', 'POST', invalid)).statusCode).toBe(405);
    expect(invalid).not.toHaveBeenCalled();
  });
});
