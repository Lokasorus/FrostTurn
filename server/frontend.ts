import type { APIGatewayProxyStructuredResultV2 } from 'aws-lambda';

type ReadAsset = (key: string) => Promise<Uint8Array | null>;

function assetInfo(path: string) {
  if (path === '/' || path === '/sample' || path === '/index.html') return { key: 'index.html', contentType: 'text/html; charset=utf-8', maxAge: 0 };
  if (path === '/sw.js') return { key: 'sw.js', contentType: 'text/javascript; charset=utf-8', maxAge: 0 };
  if (path === '/manifest.webmanifest') return { key: 'manifest.webmanifest', contentType: 'application/manifest+json', maxAge: 0 };
  if (path === '/frostturn-icon.svg') return { key: 'frostturn-icon.svg', contentType: 'image/svg+xml', maxAge: 3600 };
  if (path === '/mustard-field.webp') return { key: path.slice(1), contentType: 'image/webp', maxAge: 3600 };
  if (/^\/fonts\/(manrope|baskervville|noto-sans-devanagari)\.woff2$/.test(path)) return { key: path.slice(1), contentType: 'font/woff2', maxAge: 3600 };
  if (/^\/assets\/[A-Za-z0-9_-]+\.(js|css)$/.test(path)) {
    return { key: path.slice(1), contentType: path.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/css; charset=utf-8', maxAge: 31536000 };
  }
  return null;
}

export async function serveFrontend(path: string, method: string, readAsset: ReadAsset, authOrigins: string[] = [], requestId = 'unavailable', audioOrigin?: string): Promise<APIGatewayProxyStructuredResultV2> {
  const securityHeaders = {
    'Content-Security-Policy': `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; media-src 'self' ${audioOrigin ?? ''}; worker-src 'self'; connect-src 'self' ${authOrigins.join(' ')}; object-src 'none'; base-uri 'self'; frame-ancestors 'none'`,
    'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Strict-Transport-Security': 'max-age=31536000',
  };
  const missing = { statusCode: 404, headers: { ...securityHeaders, 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' }, body: 'Page not found.' };
  if (method !== 'GET' && method !== 'HEAD') return { ...missing, statusCode: 405, body: 'Method not allowed.', headers: { ...missing.headers, Allow: 'GET, HEAD' } };
  const asset = assetInfo(path);
  if (!asset) return missing;
  try {
    const bytes = await readAsset(asset.key);
    if (!bytes) return missing;
    return {
      statusCode: 200,
      headers: {
        ...securityHeaders,
        'Content-Type': asset.contentType,
        'Cache-Control': asset.maxAge ? `public, max-age=${asset.maxAge}${asset.maxAge === 31536000 ? ', immutable' : ''}` : 'no-cache',
      },
      isBase64Encoded: method === 'GET',
      body: method === 'GET' ? Buffer.from(bytes).toString('base64') : undefined,
    };
  } catch (error) {
    console.error(JSON.stringify({ level: 'error', requestId, code: 'ASSET_UNAVAILABLE', errorName: error instanceof Error ? error.name : 'Unknown' }));
    return { ...missing, statusCode: 503, body: `The FrostTurn page is temporarily unavailable. Reference: ${requestId}` };
  }
}
