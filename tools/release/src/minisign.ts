// minisign-compatible keys and signatures on node:crypto only (https://jedisct1.github.io/minisign/).
//
// Public key:  base64("Ed" ‖ key_id[8] ‖ ed25519_pk[32])
// Secret key:  base64("Ed" ‖ kdf_alg[2] ‖ "B2" ‖ salt[32] ‖ opslimit[8 LE] ‖ memlimit[8 LE] ‖
//                     key_id[8] ‖ ed25519_sk[64] ‖ checksum[32])
//              kdf_alg is "Sc" (scrypt; the last 104 bytes are XORed with scrypt(password)) or
//              "\0\0" (unencrypted, `minisign -W`). checksum = BLAKE2b-256("Ed" ‖ key_id ‖ sk).
//              Like minisign 0.12 -W, an unencrypted key has zero salt, limits and checksum; its
//              integrity is checked by deriving the public half from the seed instead.
// Signature:   untrusted comment line, base64("ED" ‖ key_id ‖ ed25519(BLAKE2b-512(file))),
//              trusted comment line, base64(ed25519(signature ‖ trusted_comment)).
//
// Only prehashed ("ED") signatures are produced and accepted; legacy "Ed" signatures over the raw
// file are rejected.
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  randomBytes,
  scryptSync,
  sign as ed25519Sign,
  verify as ed25519Verify,
  type KeyObject,
} from 'node:crypto';
import { blake2b } from './blake2b.ts';

const SIG_ALG = Buffer.from('Ed');
const SIG_ALG_HASHED = Buffer.from('ED');
const KDF_SCRYPT = Buffer.from('Sc');
const KDF_NONE = Buffer.from([0, 0]);
const CHK_ALG = Buffer.from('B2');

const KEY_ID_BYTES = 8;
const SALT_BYTES = 32;
const KEYNUM_SK_BYTES = KEY_ID_BYTES + 64 + 32;
const SECRET_KEY_BYTES = 2 + 2 + 2 + SALT_BYTES + 8 + 8 + KEYNUM_SK_BYTES;
const PUBLIC_KEY_BYTES = 2 + KEY_ID_BYTES + 32;
const SIGNATURE_BYTES = 2 + KEY_ID_BYTES + 64;
const COMMENT_MAX = 1024;

const UNTRUSTED = 'untrusted comment: ';
const TRUSTED = 'trusted comment: ';

// DER prefixes that wrap a raw Ed25519 seed (PKCS#8) or public key (SPKI) for node:crypto.
const PKCS8_ED25519 = Buffer.from('302e020100300506032b657004220420', 'hex');
const SPKI_ED25519 = Buffer.from('302a300506032b6570032100', 'hex');

/** scrypt limits as libsodium's crypto_pwhash_scryptsalsa208sha256 takes them. */
export interface KdfLimits {
  readonly opslimit: bigint;
  readonly memlimit: bigint;
}

/** What `minisign -G` uses: OPSLIMIT_SENSITIVE and MEMLIMIT_SENSITIVE (N = 2^20, r = 8, p = 1). */
export const SENSITIVE_LIMITS: KdfLimits = { opslimit: 33_554_432n, memlimit: 1_073_741_824n };

export interface PublicKey {
  readonly keyId: Buffer;
  readonly key: Buffer;
}

export interface SecretKey {
  readonly keyId: Buffer;
  readonly seed: Buffer;
  readonly publicKey: Buffer;
}

export class MinisignError extends Error {
  override readonly name = 'MinisignError';
}

/** The key id as minisign prints it: the 8 bytes as a little-endian integer, 16 hex digits. */
export function keyIdHex(keyId: Buffer): string {
  return Buffer.from(keyId).reverse().toString('hex').toUpperCase();
}

const toPrivateKey = (seed: Buffer): KeyObject =>
  createPrivateKey({ key: Buffer.concat([PKCS8_ED25519, seed]), format: 'der', type: 'pkcs8' });

const toPublicKey = (key: Buffer): KeyObject =>
  createPublicKey({ key: Buffer.concat([SPKI_ED25519, key]), format: 'der', type: 'spki' });

function publicKeyOfSeed(seed: Buffer): Buffer {
  const der = createPublicKey(toPrivateKey(seed)).export({ format: 'der', type: 'spki' });
  return Buffer.from(der.subarray(SPKI_ED25519.length));
}

/** A new key pair with a random key id. */
export function generateKeyPair(): { secretKey: SecretKey; publicKey: PublicKey } {
  const seed = randomBytes(32);
  const keyId = randomBytes(KEY_ID_BYTES);
  const key = publicKeyOfSeed(seed);
  return { secretKey: { keyId, seed, publicKey: key }, publicKey: { keyId, key } };
}

export function publicKeyOf(secretKey: SecretKey): PublicKey {
  return { keyId: secretKey.keyId, key: secretKey.publicKey };
}

/** Strict base64 (minisign rejects anything else), decoded to exactly `length` bytes. */
function decodeBase64(text: string, length: number, what: string): Buffer {
  const trimmed = text.trim();
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(trimmed) || trimmed.length % 4 !== 0) {
    throw new MinisignError(`${what}: not base64`);
  }
  const bytes = Buffer.from(trimmed, 'base64');
  if (bytes.length !== length) {
    throw new MinisignError(
      `${what}: expected ${String(length)} bytes, got ${String(bytes.length)}`,
    );
  }
  return bytes;
}

function checkComment(comment: string, what: string): void {
  if (/[\r\n]/.test(comment)) throw new MinisignError(`${what} must be a single line`);
  if (Buffer.byteLength(comment) > COMMENT_MAX) {
    throw new MinisignError(`${what} is longer than ${String(COMMENT_MAX)} bytes`);
  }
}

/** Lines of a key or signature file, without line terminators; blank trailing lines dropped. */
function linesOf(text: string): string[] {
  const lines = text.split(/\r?\n/);
  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/** The base64 line of a key file, or the text itself when it is a bare base64 key. */
function keyLine(text: string, what: string): string {
  const lines = linesOf(text).filter((line) => line.trim() !== '');
  const first = lines[0];
  if (first === undefined) throw new MinisignError(`${what}: empty`);
  if (!first.startsWith(UNTRUSTED)) {
    if (lines.length !== 1) throw new MinisignError(`${what}: unexpected content`);
    return first;
  }
  const second = lines[1];
  if (second === undefined || lines.length !== 2) {
    throw new MinisignError(`${what}: expected an untrusted comment and one base64 line`);
  }
  return second;
}

// ---------------------------------------------------------------------------------------------
// Public keys

/** `minisign.pub`: an untrusted comment naming the key id, then the base64 key. */
export function formatPublicKey(publicKey: PublicKey): string {
  const blob = Buffer.concat([SIG_ALG, publicKey.keyId, publicKey.key]).toString('base64');
  return `${UNTRUSTED}minisign public key ${keyIdHex(publicKey.keyId)}\n${blob}\n`;
}

/** Parses a public key file, or the bare base64 key as `minisign -P` takes it. */
export function parsePublicKey(text: string): PublicKey {
  const bytes = decodeBase64(keyLine(text, 'public key'), PUBLIC_KEY_BYTES, 'public key');
  if (!bytes.subarray(0, 2).equals(SIG_ALG)) {
    throw new MinisignError('public key: unsupported signature algorithm');
  }
  return { keyId: bytes.subarray(2, 10), key: bytes.subarray(10) };
}

// ---------------------------------------------------------------------------------------------
// Secret keys

/** libsodium's pickparams for crypto_pwhash_scryptsalsa208sha256: limits → N, r, p. */
export function scryptParameters(limits: KdfLimits): { N: number; r: number; p: number } {
  const opslimit = limits.opslimit < 32_768n ? 32_768n : limits.opslimit;
  const r = 8n;
  const log2Above = (maxN: bigint) => {
    let log2 = 1n;
    while (log2 < 63n && !(1n << log2 > maxN / 2n)) log2 += 1n;
    return log2;
  };
  let log2: bigint;
  let p: bigint;
  if (opslimit < limits.memlimit / 32n) {
    p = 1n;
    log2 = log2Above(opslimit / (r * 4n));
  } else {
    log2 = log2Above(limits.memlimit / (r * 128n));
    let maxrp = opslimit / 4n / (1n << log2);
    if (maxrp > 0x3fffffffn) maxrp = 0x3fffffffn;
    p = maxrp / r;
  }
  return { N: Number(1n << log2), r: Number(r), p: Number(p) };
}

function scryptStream(password: string, salt: Buffer, limits: KdfLimits): Buffer {
  const { N, r, p } = scryptParameters(limits);
  if (N > 2 ** 24 || p < 1) throw new MinisignError('secret key: unsupported scrypt limits');
  return scryptSync(Buffer.from(password, 'utf8'), salt, KEYNUM_SK_BYTES, {
    N,
    r,
    p,
    maxmem: 128 * N * r * 2 + 64 * 1024 * 1024,
  });
}

const xor = (a: Buffer, b: Buffer) => Buffer.from(a.map((byte, i) => byte ^ (b[i] ?? 0)));

const secretKeyChecksum = (keyId: Buffer, sk: Buffer) =>
  blake2b(Buffer.concat([SIG_ALG, keyId, sk]), 32);

export interface SecretKeyOptions {
  /** Encrypts the key with scrypt; omit only for an unencrypted key (`minisign -W`). */
  readonly password?: string;
  readonly limits?: KdfLimits;
}

/** A secret key file, encrypted when a password is given. */
export function formatSecretKey(secretKey: SecretKey, options: SecretKeyOptions = {}): string {
  const encrypted = options.password !== undefined;
  const limits = encrypted ? (options.limits ?? SENSITIVE_LIMITS) : { opslimit: 0n, memlimit: 0n };
  const salt = encrypted ? randomBytes(SALT_BYTES) : Buffer.alloc(SALT_BYTES);
  const sk = Buffer.concat([secretKey.seed, secretKey.publicKey]);
  const checksum = encrypted ? secretKeyChecksum(secretKey.keyId, sk) : Buffer.alloc(32);
  let keynum = Buffer.concat([secretKey.keyId, sk, checksum]);
  if (encrypted) keynum = xor(keynum, scryptStream(options.password ?? '', salt, limits));
  const le64 = (value: bigint) => {
    const out = Buffer.alloc(8);
    out.writeBigUInt64LE(value);
    return out;
  };
  const blob = Buffer.concat([
    SIG_ALG,
    encrypted ? KDF_SCRYPT : KDF_NONE,
    CHK_ALG,
    salt,
    le64(limits.opslimit),
    le64(limits.memlimit),
    keynum,
  ]);
  const comment = encrypted ? 'minisign encrypted secret key' : 'minisign secret key';
  return `${UNTRUSTED}${comment}\n${blob.toString('base64')}\n`;
}

/** Whether a secret key file needs a password. */
export function isEncryptedSecretKey(text: string): boolean {
  const bytes = decodeBase64(keyLine(text, 'secret key'), SECRET_KEY_BYTES, 'secret key');
  return bytes.subarray(2, 4).equals(KDF_SCRYPT);
}

/** Parses (and, with a password, decrypts) a secret key file or its bare base64 line. */
export function parseSecretKey(text: string, password?: string): SecretKey {
  const bytes = decodeBase64(keyLine(text, 'secret key'), SECRET_KEY_BYTES, 'secret key');
  if (!bytes.subarray(0, 2).equals(SIG_ALG)) {
    throw new MinisignError('secret key: unsupported signature algorithm');
  }
  if (!bytes.subarray(4, 6).equals(CHK_ALG)) {
    throw new MinisignError('secret key: unsupported checksum algorithm');
  }
  const kdf = bytes.subarray(2, 4);
  const salt = bytes.subarray(6, 38);
  const limits = { opslimit: bytes.readBigUInt64LE(38), memlimit: bytes.readBigUInt64LE(46) };
  let keynum = bytes.subarray(54);
  if (kdf.equals(KDF_SCRYPT)) {
    if (password === undefined) throw new MinisignError('secret key is encrypted: password needed');
    keynum = xor(keynum, scryptStream(password, salt, limits));
  } else if (!kdf.equals(KDF_NONE)) {
    throw new MinisignError('secret key: unsupported key derivation algorithm');
  }
  const keyId = keynum.subarray(0, 8);
  const sk = keynum.subarray(8, 72);
  const checksum = keynum.subarray(72);
  const unchecked = kdf.equals(KDF_NONE) && checksum.every((byte) => byte === 0);
  if (!unchecked && !secretKeyChecksum(keyId, sk).equals(checksum)) {
    throw new MinisignError(
      kdf.equals(KDF_SCRYPT) ? 'wrong password for the secret key' : 'secret key: bad checksum',
    );
  }
  const seed = Buffer.from(sk.subarray(0, 32));
  const publicKey = Buffer.from(sk.subarray(32));
  if (!publicKeyOfSeed(seed).equals(publicKey)) {
    throw new MinisignError('secret key: public half does not match the seed');
  }
  return { keyId: Buffer.from(keyId), seed, publicKey };
}

// ---------------------------------------------------------------------------------------------
// Signatures

const prehash = (data: Uint8Array) => createHash('blake2b512').update(data).digest();

export interface SignOptions {
  readonly trustedComment: string;
  readonly untrustedComment?: string;
}

/**
 * A minisign signature file for `data`. Ed25519 is deterministic, so the same key, data and
 * comments always give the same bytes.
 */
export function sign(data: Uint8Array, secretKey: SecretKey, options: SignOptions): string {
  const untrusted = options.untrustedComment ?? 'signature from minisign secret key';
  checkComment(untrusted, 'untrusted comment');
  checkComment(options.trustedComment, 'trusted comment');
  const privateKey = toPrivateKey(secretKey.seed);
  const signature = ed25519Sign(null, prehash(data), privateKey);
  const global = ed25519Sign(
    null,
    Buffer.concat([signature, Buffer.from(options.trustedComment, 'utf8')]),
    privateKey,
  );
  const blob = Buffer.concat([SIG_ALG_HASHED, secretKey.keyId, signature]).toString('base64');
  return `${UNTRUSTED}${untrusted}\n${blob}\n${TRUSTED}${options.trustedComment}\n${global.toString('base64')}\n`;
}

export interface Verified {
  readonly keyId: string;
  readonly trustedComment: string;
  readonly untrustedComment: string;
}

/** Verifies a minisign signature file over `data`; throws MinisignError naming what failed. */
export function verify(data: Uint8Array, signatureText: string, publicKey: PublicKey): Verified {
  const lines = linesOf(signatureText);
  const [untrustedLine, sigLine, trustedLine, globalLine] = lines;
  if (
    lines.length !== 4 ||
    untrustedLine === undefined ||
    sigLine === undefined ||
    trustedLine === undefined ||
    globalLine === undefined
  ) {
    throw new MinisignError('signature: expected four lines');
  }
  if (!untrustedLine.startsWith(UNTRUSTED)) {
    throw new MinisignError('signature: missing untrusted comment');
  }
  if (!trustedLine.startsWith(TRUSTED))
    throw new MinisignError('signature: missing trusted comment');
  const blob = decodeBase64(sigLine, SIGNATURE_BYTES, 'signature');
  const globalSignature = decodeBase64(globalLine, 64, 'global signature');
  const algorithm = blob.subarray(0, 2);
  if (algorithm.equals(SIG_ALG)) {
    throw new MinisignError('signature: legacy (non-prehashed) signatures are not accepted');
  }
  if (!algorithm.equals(SIG_ALG_HASHED)) {
    throw new MinisignError('signature: unsupported signature algorithm');
  }
  const keyId = blob.subarray(2, 10);
  if (!keyId.equals(publicKey.keyId)) {
    throw new MinisignError(
      `signature key id ${keyIdHex(keyId)} does not match the public key ${keyIdHex(publicKey.keyId)}`,
    );
  }
  const signature = blob.subarray(10);
  const key = toPublicKey(publicKey.key);
  if (!ed25519Verify(null, prehash(data), key, signature)) {
    throw new MinisignError('signature verification failed');
  }
  const trustedComment = trustedLine.slice(TRUSTED.length);
  const signedComment = Buffer.concat([signature, Buffer.from(trustedComment, 'utf8')]);
  if (!ed25519Verify(null, signedComment, key, globalSignature)) {
    throw new MinisignError('global signature verification failed (trusted comment altered?)');
  }
  return {
    keyId: keyIdHex(keyId),
    trustedComment,
    untrustedComment: untrustedLine.slice(UNTRUSTED.length),
  };
}
