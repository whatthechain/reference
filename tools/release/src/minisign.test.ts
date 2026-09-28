import { createHash, randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { blake2b } from './blake2b.ts';
import {
  formatPublicKey,
  formatSecretKey,
  generateKeyPair,
  isEncryptedSecretKey,
  keyIdHex,
  MinisignError,
  parsePublicKey,
  parseSecretKey,
  publicKeyOf,
  scryptParameters,
  SENSITIVE_LIMITS,
  sign,
  verify,
  type KdfLimits,
} from './minisign.ts';
import * as vectors from './minisign-vectors.test-data.ts';

/** Cheap scrypt limits for tests (N = 2^10); the file stores them, so minisign accepts them too. */
const FAST: KdfLimits = { opslimit: 32_768n, memlimit: 16_777_216n };

const bundle = Buffer.from('{"tag":"ratings-2026-10-15"}\n');

/** Replaces line `index` (0-based) of a signature file. */
const withLine = (text: string, index: number, line: string) => {
  const lines = text.split('\n');
  lines[index] = line;
  return lines.join('\n');
};

describe('BLAKE2b', () => {
  it('matches the RFC 7693 and reference vectors', () => {
    expect(blake2b(Buffer.from('abc')).toString('hex')).toBe(
      'ba80a53f981c4d0d6a2797b69f12f6e94c212f14685ac4b74b12bb6fdbffa2d17d87c5392aab792dc252d5de4533cc9518d38aa8dbf1925ab92386edd4009923',
    );
    expect(blake2b(new Uint8Array(0), 32).toString('hex')).toBe(
      '0e5751c026e543b2e8ab2eb06099daa1d1e5df47778f7787faab45cdf12fe3a8',
    );
    expect(blake2b(Buffer.from('abc'), 32).toString('hex')).toBe(
      'bddd813c634239723171ef3fee98579b94964e3bb1cb3e427262c8c068d52319',
    );
  });

  it('agrees with node:crypto blake2b512 across block boundaries', () => {
    for (const length of [0, 1, 127, 128, 129, 255, 256, 1000]) {
      const input = randomBytes(length);
      expect(blake2b(input).equals(createHash('blake2b512').update(input).digest())).toBe(true);
    }
  });

  it('rejects output lengths outside 1..64', () => {
    expect(() => blake2b(Buffer.alloc(1), 0)).toThrow(RangeError);
    expect(() => blake2b(Buffer.alloc(1), 65)).toThrow(RangeError);
  });
});

describe('keys', () => {
  it('formats and parses a public key file and the bare base64 key', () => {
    const { publicKey } = generateKeyPair();
    const text = formatPublicKey(publicKey);
    expect(text).toMatch(
      /^untrusted comment: minisign public key [0-9A-F]{16}\nRW[A-Za-z0-9+/]{54}\n$/,
    );
    expect(parsePublicKey(text)).toEqual(publicKey);
    expect(parsePublicKey(text.split('\n')[1] ?? '')).toEqual(publicKey);
  });

  it('prints key ids the way minisign does (little-endian)', () => {
    expect(keyIdHex(parsePublicKey(vectors.PUBLIC_KEY).keyId)).toBe('7E49B32099C93941');
    expect(keyIdHex(Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]))).toBe('0807060504030201');
  });

  it('round-trips an unencrypted secret key in minisign -W layout', () => {
    const { secretKey } = generateKeyPair();
    const text = formatSecretKey(secretKey);
    expect(isEncryptedSecretKey(text)).toBe(false);
    expect(parseSecretKey(text)).toEqual(secretKey);
    const bytes = Buffer.from(text.split('\n')[1] ?? '', 'base64');
    expect(bytes.subarray(0, 6).toString('latin1')).toBe('Ed\0\0B2');
    expect(bytes.subarray(6, 54).every((byte) => byte === 0)).toBe(true);
  });

  it('round-trips an encrypted secret key and rejects a wrong or missing password', () => {
    const { secretKey } = generateKeyPair();
    const text = formatSecretKey(secretKey, { password: 'correct horse', limits: FAST });
    expect(isEncryptedSecretKey(text)).toBe(true);
    expect(parseSecretKey(text, 'correct horse')).toEqual(secretKey);
    expect(() => parseSecretKey(text, 'wrong')).toThrow('wrong password');
    expect(() => parseSecretKey(text)).toThrow('password needed');
  });

  it('derives libsodium scrypt parameters from the stored limits', () => {
    expect(scryptParameters(SENSITIVE_LIMITS)).toEqual({ N: 2 ** 20, r: 8, p: 1 });
    expect(scryptParameters(FAST)).toEqual({ N: 2 ** 10, r: 8, p: 1 });
    expect(scryptParameters({ opslimit: 1n, memlimit: 1n })).toEqual({ N: 2, r: 8, p: 512 });
    expect(scryptParameters({ opslimit: 2n ** 40n, memlimit: 2n ** 40n })).toEqual({
      N: 2 ** 30,
      r: 8,
      p: 32,
    });
  });

  it('reads minisign-generated secret keys, unencrypted and encrypted', () => {
    const publicKey = parsePublicKey(vectors.PUBLIC_KEY);
    expect(publicKeyOf(parseSecretKey(vectors.SECRET_KEY_UNENCRYPTED))).toEqual(publicKey);
    const encrypted = parseSecretKey(vectors.SECRET_KEY_ENCRYPTED, vectors.ENCRYPTED_PASSWORD);
    expect(publicKeyOf(encrypted)).toEqual(parsePublicKey(vectors.ENCRYPTED_PUBLIC_KEY));
  });

  it('rejects malformed and corrupted key files', () => {
    const { secretKey, publicKey } = generateKeyPair();
    const pub = formatPublicKey(publicKey);
    expect(() => parsePublicKey('')).toThrow('empty');
    expect(() => parsePublicKey('not base64!')).toThrow('not base64');
    expect(() => parsePublicKey('AAAA')).toThrow('expected 42 bytes');
    expect(() => parsePublicKey(`${pub}extra\n`)).toThrow('one base64 line');
    expect(() => parsePublicKey('line one\nline two\n')).toThrow('unexpected content');
    const other = Buffer.from(pub.split('\n')[1] ?? '', 'base64');
    other.write('XX', 0, 'latin1');
    expect(() => parsePublicKey(other.toString('base64'))).toThrow(
      'unsupported signature algorithm',
    );

    const blob = Buffer.from(formatSecretKey(secretKey).split('\n')[1] ?? '', 'base64');
    const mutate = (offset: number, bytes: string) => {
      const copy = Buffer.from(blob);
      copy.write(bytes, offset, 'latin1');
      return copy.toString('base64');
    };
    expect(() => parseSecretKey(mutate(0, 'XX'))).toThrow('unsupported signature algorithm');
    expect(() => parseSecretKey(mutate(2, 'Zz'))).toThrow('unsupported key derivation');
    expect(() => parseSecretKey(mutate(4, 'XX'))).toThrow('unsupported checksum');
    expect(() => parseSecretKey(mutate(70, 'X'))).toThrow('does not match the seed');
    expect(() => parseSecretKey(mutate(130, 'X'))).toThrow('bad checksum');
  });
});

describe('signatures', () => {
  const { secretKey, publicKey } = generateKeyPair();
  const signed = sign(bundle, secretKey, {
    trustedComment: 'tag:ratings-2026-10-15\tfile:bundle.json',
  });

  it('round-trips, with a prehashed ED signature and the trusted comment', () => {
    expect(signed.split('\n')).toHaveLength(5);
    expect(
      Buffer.from(signed.split('\n')[1] ?? '', 'base64')
        .subarray(0, 2)
        .toString(),
    ).toBe('ED');
    expect(verify(bundle, signed, publicKey)).toEqual({
      keyId: keyIdHex(publicKey.keyId),
      trustedComment: 'tag:ratings-2026-10-15\tfile:bundle.json',
      untrustedComment: 'signature from minisign secret key',
    });
  });

  it('are deterministic for the same key, data and comments', () => {
    expect(
      sign(bundle, secretKey, { trustedComment: 'tag:ratings-2026-10-15\tfile:bundle.json' }),
    ).toBe(signed);
  });

  it('fail on a tampered bundle', () => {
    const tampered = Buffer.from(bundle.toString().replace('10-15', '10-16'));
    expect(() => verify(tampered, signed, publicKey)).toThrow('signature verification failed');
  });

  it('fail on a tampered signature', () => {
    const sig = Buffer.from(signed.split('\n')[1] ?? '', 'base64');
    sig[20] = (sig[20] ?? 0) ^ 1;
    expect(() => verify(bundle, withLine(signed, 1, sig.toString('base64')), publicKey)).toThrow(
      'signature verification failed',
    );
  });

  it('fail on a tampered trusted comment, but not on a changed untrusted comment', () => {
    const tampered = withLine(
      signed,
      2,
      'trusted comment: tag:ratings-2099-01-01\tfile:bundle.json',
    );
    expect(() => verify(bundle, tampered, publicKey)).toThrow(
      'global signature verification failed',
    );
    const relabelled = withLine(signed, 0, 'untrusted comment: anything');
    expect(verify(bundle, relabelled, publicKey).untrustedComment).toBe('anything');
  });

  it('fail with another key, naming both key ids', () => {
    const other = generateKeyPair().publicKey;
    expect(() => verify(bundle, signed, other)).toThrow(
      `signature key id ${keyIdHex(publicKey.keyId)} does not match the public key ${keyIdHex(other.keyId)}`,
    );
    const sameIdOtherKey = { keyId: publicKey.keyId, key: other.key };
    expect(() => verify(bundle, signed, sameIdOtherKey)).toThrow('signature verification failed');
  });

  it('reject legacy, unknown and malformed signature files', () => {
    const sig = Buffer.from(signed.split('\n')[1] ?? '', 'base64');
    const withAlg = (alg: string) => {
      const copy = Buffer.from(sig);
      copy.write(alg, 0, 'latin1');
      return withLine(signed, 1, copy.toString('base64'));
    };
    expect(() => verify(bundle, withAlg('Ed'), publicKey)).toThrow('legacy');
    expect(() => verify(bundle, withAlg('XX'), publicKey)).toThrow(
      'unsupported signature algorithm',
    );
    expect(() => verify(bundle, signed.split('\n').slice(0, 2).join('\n'), publicKey)).toThrow(
      'four lines',
    );
    expect(() => verify(bundle, withLine(signed, 0, 'comment: x'), publicKey)).toThrow('untrusted');
    expect(() => verify(bundle, withLine(signed, 2, 'comment: x'), publicKey)).toThrow(
      'missing trusted',
    );
    expect(() => verify(bundle, withLine(signed, 3, 'AAAA'), publicKey)).toThrow(
      'global signature',
    );
  });

  it('accept CRLF line endings', () => {
    expect(verify(bundle, signed.replace(/\n/g, '\r\n'), publicKey).trustedComment).toContain(
      'tag:',
    );
  });

  it('refuse multi-line and oversized comments', () => {
    expect(() => sign(bundle, secretKey, { trustedComment: 'a\nb' })).toThrow('single line');
    expect(() =>
      sign(bundle, secretKey, { trustedComment: 'x', untrustedComment: 'a\rb' }),
    ).toThrow('single line');
    expect(() => sign(bundle, secretKey, { trustedComment: 'x'.repeat(1025) })).toThrow(
      'longer than',
    );
  });

  it('verify a signature made by the real minisign', () => {
    const result = verify(
      Buffer.from(vectors.DATA),
      vectors.SIGNATURE,
      parsePublicKey(vectors.PUBLIC_KEY),
    );
    expect(result).toEqual({
      keyId: '7E49B32099C93941',
      trustedComment: 'from minisign',
      untrustedComment: 'signature from minisign secret key',
    });
    expect(() =>
      verify(Buffer.from('hello bundle!\n'), vectors.SIGNATURE, parsePublicKey(vectors.PUBLIC_KEY)),
    ).toThrow(MinisignError);
  });

  it('sign with a minisign-generated key so that the minisign public key verifies it', () => {
    const key = parseSecretKey(vectors.SECRET_KEY_UNENCRYPTED);
    const signature = sign(bundle, key, { trustedComment: 'ours' });
    expect(verify(bundle, signature, parsePublicKey(vectors.PUBLIC_KEY)).keyId).toBe(
      '7E49B32099C93941',
    );
  });
});
