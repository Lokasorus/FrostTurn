import { expect, it } from 'vitest';
import { requestLog } from './telemetry';

it('logs static route names and selected fields without sensitive request data', () => {
  const token = 'synthetic-capability-only';
  const password = 'synthetic-password-only';
  const phone = '+910000000000';
  const email = 'sample@example.invalid';
  const jwt = 'mock.jwt.only';
  const log = requestLog({
    requestId: 'trusted-id=', path: `/api/grower/${token}/audio`, operatorId: email, latencyMs: 12.456, status: 409,
    body: JSON.stringify({ code: 'VERSION_CONFLICT', password, phone, email, jwt }),
  });
  expect(log).toMatchObject({ requestId: 'trusted-id=', route: '/api/grower/{token}/audio', latencyMs: 12.46, errorCode: 'VERSION_CONFLICT', status: 409, level: 'warn' });
  for (const privateValue of [token, password, phone, email, jwt]) expect(JSON.stringify(log)).not.toContain(privateValue);
  const audio = requestLog({ requestId: 'trusted-id', path: '/api/grower/audio', latencyMs: 10, status: 200, audioCacheHit: false, body: JSON.stringify({ url: `https://signed.example.invalid/${token}` }) });
  expect(audio.audioCacheHit).toBe(false);
  expect(JSON.stringify(audio)).not.toContain(token);
});
