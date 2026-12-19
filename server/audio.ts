import { createHash } from 'node:crypto';
import { PollyClient, SynthesizeSpeechCommand } from '@aws-sdk/client-polly';
import { GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { audioScript, type Language } from '../src/domain/grower-text.ts';
import type { GrowerView } from '../src/domain/model';
import { traceAsync } from './telemetry.ts';

type AudioStore = {
  has: (key: string) => Promise<boolean>;
  put: (key: string, bytes: Uint8Array) => Promise<void>;
  url: (key: string, lifetime: number) => Promise<string>;
};
type Speech = (script: string, language: Language) => Promise<Uint8Array>;

export function createAudio(store: AudioStore, synthesize: Speech) {
  return async (view: GrowerView, language: Language) => {
    const script = audioScript(view, language);
    const key = `audio/${createHash('sha256').update(`Kajal/neural/${language}/${script}`).digest('hex')}.mp3`;
    const cacheHit = await store.has(key);
    if (!cacheHit) await store.put(key, await synthesize(script, language));
    const remaining = view.linkExpiresAt === undefined ? 300 : Math.floor(view.linkExpiresAt - Date.now() / 1000);
    if (remaining <= 0) throw new Error('The grower link expired during synthesis.');
    const lifetime = Math.min(remaining, 300);
    return { url: await store.url(key, lifetime), expiresAt: Math.floor(Date.now() / 1000) + lifetime, cacheHit };
  };
}

export function pollyAudio(bucket: string, s3 = new S3Client({}), polly = new PollyClient({})) {
  return createAudio({
    async has(key) {
      const { Contents } = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: key, MaxKeys: 1 }));
      return Contents?.some((item) => item.Key === key) ?? false;
    },
    async put(key, bytes) {
      try {
        await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: bytes, ContentType: 'audio/mpeg', CacheControl: 'private, no-store', IfNoneMatch: '*' }));
      } catch (error) {
        if (!(error instanceof Error) || error.name !== 'PreconditionFailed') throw error;
      }
    },
    url: (key, lifetime) => getSignedUrl(s3, new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn: lifetime }),
  }, async (script, language) => {
    const { AudioStream } = await traceAsync('polly', () => polly.send(new SynthesizeSpeechCommand({
      Engine: 'neural', VoiceId: 'Kajal', LanguageCode: language === 'hi' ? 'hi-IN' : 'en-IN', Text: script, OutputFormat: 'mp3',
    })));
    if (!AudioStream) throw new Error('Polly returned no audio.');
    return AudioStream.transformToByteArray();
  });
}
