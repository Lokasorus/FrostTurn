import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { DecryptCommand, GenerateDataKeyCommand, KMSClient } from '@aws-sdk/client-kms';

export type SealedLink = { iv: string; ciphertext: string; tag: string; encryptedKey?: string };
export type LinkSealer = {
  seal: (token: string, scope: string) => Promise<SealedLink>;
  reveal: (sealed: SealedLink, scope: string) => Promise<string>;
};
export class LinkEncryptionError extends Error {}

function encrypt(plaintext: string, key: Uint8Array, scope: string): SealedLink {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(scope));
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return { iv: iv.toString('base64'), ciphertext: ciphertext.toString('base64'), tag: cipher.getAuthTag().toString('base64') };
}

function decrypt(sealed: SealedLink, key: Uint8Array, scope: string) {
  const cipher = createDecipheriv('aes-256-gcm', key, Buffer.from(sealed.iv, 'base64'));
  cipher.setAAD(Buffer.from(scope));
  cipher.setAuthTag(Buffer.from(sealed.tag, 'base64'));
  return Buffer.concat([cipher.update(Buffer.from(sealed.ciphertext, 'base64')), cipher.final()]).toString('utf8');
}

export function kmsLinkSealer(keyId: string, client = new KMSClient({})): LinkSealer {
  const encryptionContext = (scope: string) => ({ application: 'FrostTurn', capability: scope });
  return {
    async seal(token, scope) {
      try {
        const { Plaintext, CiphertextBlob } = await client.send(new GenerateDataKeyCommand({
          KeyId: keyId, KeySpec: 'AES_256', EncryptionContext: encryptionContext(scope),
        }));
        if (!Plaintext || !CiphertextBlob) throw new LinkEncryptionError();
        try { return { ...encrypt(token, Plaintext, scope), encryptedKey: Buffer.from(CiphertextBlob).toString('base64') }; }
        finally { Plaintext.fill(0); }
      } catch { throw new LinkEncryptionError(); }
    },
    async reveal(sealed, scope) {
      try {
        if (!sealed.encryptedKey) throw new LinkEncryptionError();
        const { Plaintext } = await client.send(new DecryptCommand({
          KeyId: keyId, CiphertextBlob: Buffer.from(sealed.encryptedKey, 'base64'), EncryptionContext: encryptionContext(scope),
        }));
        if (!Plaintext) throw new LinkEncryptionError();
        try { return decrypt(sealed, Plaintext, scope); }
        finally { Plaintext.fill(0); }
      } catch { throw new LinkEncryptionError(); }
    },
  };
}

export function testLinkSealer(): LinkSealer {
  const key = randomBytes(32);
  return { seal: async (token, scope) => encrypt(token, key, scope), reveal: async (sealed, scope) => decrypt(sealed, key, scope) };
}
