import { CognitoJwtVerifier } from 'aws-jwt-verify';
import { FetchError, JwksValidationError, JwkValidationError } from 'aws-jwt-verify/error';
import type { JwksCache } from 'aws-jwt-verify/jwk';

export class AuthServiceUnavailable extends Error {}

export function createOperatorVerifier(poolId: string, clientId: string, jwksCache?: JwksCache) {
  const verifier = CognitoJwtVerifier.create({ userPoolId: poolId, clientId, tokenUse: 'access', scope: 'aws.cognito.signin.user.admin' }, jwksCache && { jwksCache });
  return async (header: string | null) => {
    const token = header?.match(/^Bearer ([A-Za-z0-9_.-]+)$/i)?.[1];
    if (!token || token.length > 8192) return undefined;
    try {
      const claims = await verifier.verify(token);
      return typeof claims.sub === 'string' && claims.sub ? claims.sub : undefined;
    } catch (error) {
      if (error instanceof FetchError || error instanceof JwksValidationError || error instanceof JwkValidationError) throw new AuthServiceUnavailable();
      return undefined;
    }
  };
}
