import { expect, it, vi } from 'vitest';
import { createAudio } from './audio';

it('uses a language-specific private audio cache and skips synthesis on a hit', async () => {
  const objects = new Map<string, Uint8Array>();
  const synthesize = vi.fn(async (_script: string, _language: 'hi' | 'en') => new Uint8Array([1, 2, 3]));
  const lifetime = vi.fn(async (_key: string, _seconds: number) => 'https://signed.example.invalid');
  const run = createAudio({
    has: async (key) => objects.has(key),
    put: async (key, bytes) => { objects.set(key, bytes); },
    url: lifetime,
  }, synthesize);
  const view = {
    plot: { id: 'plot-fixture', name: 'Pea Field', crop: 'Peas', minutes: 30, deadline: 720 },
    date: '2099-12-21', booking: { start: 600, end: 630 }, outages: [], completed: false, updatedAt: null,
    linkExpiresAt: Math.ceil(Date.now() / 1000) + 100,
  };
  expect((await run(view, 'hi')).cacheHit).toBe(false);
  expect((await run(view, 'hi')).cacheHit).toBe(true);
  expect((await run(view, 'en')).cacheHit).toBe(false);
  expect(synthesize).toHaveBeenCalledTimes(2);
  expect(synthesize.mock.calls).toEqual([[expect.stringContaining('10 बजे'), 'hi'], [expect.stringContaining('10 AM to 10:30 AM'), 'en']]);
  expect(synthesize.mock.calls.every(([script]) => script.length <= 500)).toBe(true);
  expect([...objects.keys()].every((key) => /^audio\/[a-f0-9]{64}\.mp3$/.test(key))).toBe(true);
  expect(lifetime).toHaveBeenCalledWith(expect.any(String), expect.any(Number));
  expect(lifetime.mock.calls.every(([, seconds]) => seconds > 0 && seconds <= 100)).toBe(true);
});
