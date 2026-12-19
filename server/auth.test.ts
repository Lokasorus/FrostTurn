import { generateKeyPairSync, sign } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { SimpleJwksCache } from 'aws-jwt-verify/jwk';
import { createOperatorVerifier } from './auth';

describe('private-route Cognito access tokens', () => {
  it('requires a genuine signature and the expected subject, client, issuer, use, scope and expiry', async () => {
    const pool = 'ap-south-1_TestPool';
    const client = 'test-client';
    const issuer = `https://cognito-idp.ap-south-1.amazonaws.com/${pool}`;
    const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const keys = new SimpleJwksCache();
    keys.addJwks(`${issuer}/.well-known/jwks.json`, { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'fixture', alg: 'RS256', use: 'sig' } as { kty: string }] });
    const verify = createOperatorVerifier(pool, client, keys);
    const encode = (object: object) => Buffer.from(JSON.stringify(object)).toString('base64url');
    function token(overrides = {}) {
      const header = encode({ kid: 'fixture', alg: 'RS256' });
      const claims = encode({ iss: issuer, sub: 'operator-a', client_id: client, token_use: 'access', scope: 'aws.cognito.signin.user.admin', exp: Math.floor(Date.now() / 1000) + 60, ...overrides });
      const value = `${header}.${claims}`;
      return `Bearer ${value}.${sign('RSA-SHA256', Buffer.from(value), privateKey).toString('base64url')}`;
    }
    expect(await verify(token())).toBe('operator-a');
    expect(await verify(null)).toBeUndefined();
    expect(await verify(token().replace(/\.[^.]+$/, '.AAAA'))).toBeUndefined();
    for (const overrides of [{ sub: '' }, { client_id: 'other' }, { iss: 'https://invalid.example' }, { token_use: 'id' }, { scope: 'openid' }, { exp: 1 }]) {
      expect(await verify(token(overrides))).toBeUndefined();
    }
  });
});
