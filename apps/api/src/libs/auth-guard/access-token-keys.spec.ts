import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import {
  ed25519Thumbprint,
  importEd25519Jwk,
  loadAccessTokenSigningKey,
  resolveAccessTokenSignAlg,
} from './access-token-keys';

const ed = generateKeyPairSync('ed25519').privateKey;
const derLine = ed.export({ format: 'der', type: 'pkcs8' }).toString('base64');
const pem = ed.export({ format: 'pem', type: 'pkcs8' });

describe('loadAccessTokenSigningKey', () => {
  it('reads the one-line base64 DER form', () => {
    const key = loadAccessTokenSigningKey(derLine);
    expect(key.jwk).toMatchObject({ kty: 'OKP', crv: 'Ed25519', alg: 'EdDSA' });
    expect(key.kid).toBe(ed25519Thumbprint(key.jwk.x));
  });

  it('reads a PEM with real or escaped line breaks, to the same kid', () => {
    const kid = loadAccessTokenSigningKey(derLine).kid;
    expect(loadAccessTokenSigningKey(pem).kid).toBe(kid);
    expect(loadAccessTokenSigningKey(pem.replace(/\n/g, '\\n')).kid).toBe(kid);
  });

  it('refuses a key of another type without echoing it', () => {
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 })
      .privateKey.export({ format: 'der', type: 'pkcs8' })
      .toString('base64');
    expect(() => loadAccessTokenSigningKey(rsa)).toThrow(/must be an Ed25519/);
    try {
      loadAccessTokenSigningKey('not-a-key-value');
    } catch (err) {
      expect((err as Error).message).not.toContain('not-a-key-value');
    }
  });

  it('matches the RFC 8037 thumbprint example', () => {
    // RFC 8037 appendix A.3.
    expect(
      ed25519Thumbprint('11qYAYKxCrfVS_7TyWQHOg7hcvPapiMlrwIaaPcHURo'),
    ).toBe('kPrK_qmxVWaYVA9wwBF6Iuo3vVzz7TxHCTwXBygrS4k');
  });
});

describe('importEd25519Jwk', () => {
  const { jwk } = loadAccessTokenSigningKey(derLine);

  it('imports a published key', () => {
    expect(importEd25519Jwk(jwk)?.asymmetricKeyType).toBe('ed25519');
  });

  it('skips an entry whose kid is not its thumbprint', () => {
    expect(importEd25519Jwk({ ...jwk, kid: 'other' })).toBeNull();
  });

  it('skips an entry whose x is not 32 bytes', () => {
    const x = Buffer.alloc(31).toString('base64url');
    expect(
      importEd25519Jwk({ ...jwk, x, kid: ed25519Thumbprint(x) }),
    ).toBeNull();
  });
});

describe('resolveAccessTokenSignAlg', () => {
  const key = loadAccessTokenSigningKey(derLine);

  it('defaults to EdDSA with a key and HS256 without', () => {
    expect(resolveAccessTokenSignAlg(undefined, key)).toBe('EdDSA');
    expect(resolveAccessTokenSignAlg(undefined, null)).toBe('HS256');
  });

  it('honours HS256 with a key (the rollback)', () => {
    expect(resolveAccessTokenSignAlg('HS256', key)).toBe('HS256');
  });

  it('stops the boot on EdDSA without a key', () => {
    expect(() => resolveAccessTokenSignAlg('EdDSA', null)).toThrow();
  });
});
