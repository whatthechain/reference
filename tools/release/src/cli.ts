// Release tools for the reference repository. Run from the repository root:
//
//   node tools/release/src/cli.ts validate [--root DIR]
//   node tools/release/src/cli.ts score    [--root DIR] [--out FILE]
//   node tools/release/src/cli.ts bundle   [--root DIR] [--out DIR] [--tag TAG] [--generated-at TS] [--since REF]
//   node tools/release/src/cli.ts keygen   --secret-key FILE --public-key FILE [--unencrypted] [--force]
//   node tools/release/src/cli.ts sign     [--secret-key FILE] [--tag TAG | --trusted-comment TEXT] FILE...
//   node tools/release/src/cli.ts verify   (--public-key FILE | --public-key-string B64) FILE...
//   node tools/release/src/cli.ts webhook  --url URL --tag TAG --bundle-url URL --bundle FILE
//
// Secrets come from files outside the repository or from the environment, never from arguments:
//   MINISIGN_SECRET_KEY   secret key file content (instead of --secret-key)
//   MINISIGN_PASSWORD     password of an encrypted secret key (or --password-file)
//   WTC_WEBHOOK_SECRET    HMAC secret of the webhook
// Exit codes: 0 ok, 1 check or verification failed, 2 usage or configuration error.
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { BundleError, sha256Hex, writeBundle } from './bundle.ts';
import { checkTree, formatIssue, loadValidTree, ValidationError } from './content.ts';
import {
  formatPublicKey,
  formatSecretKey,
  generateKeyPair,
  isEncryptedSecretKey,
  keyIdHex,
  MinisignError,
  parsePublicKey,
  parseSecretKey,
  sign,
  verify,
} from './minisign.ts';
import { scoreContent, serialise } from './score.ts';
import { sendWebhook } from './webhook.ts';

/** The reference repository root (this file is tools/release/src/cli.ts). */
export const REPO_ROOT = resolve(fileURLToPath(new URL('../../..', import.meta.url)));

class UsageError extends Error {
  override readonly name = 'UsageError';
}

type Values = Record<string, string | boolean | undefined>;

function args(argv: string[], options: Record<string, { type: 'string' | 'boolean' }>) {
  try {
    const parsed = parseArgs({ args: argv, options, allowPositionals: true, strict: true });
    return { values: parsed.values as Values, positionals: parsed.positionals };
  } catch (error) {
    throw new UsageError(error instanceof Error ? error.message : String(error));
  }
}

const str = (values: Values, name: string): string | undefined => {
  const value = values[name];
  return typeof value === 'string' ? value : undefined;
};

function required(values: Values, name: string): string {
  const value = str(values, name);
  if (value === undefined || value === '') throw new UsageError(`--${name} is required`);
  return value;
}

const rootOf = (values: Values) => resolve(str(values, 'root') ?? REPO_ROOT);

/** Refuses key material stored inside the repository work tree (it could be committed). */
function outsideRepository(path: string, what: string): string {
  const full = resolve(path);
  let existing = full;
  while (!existsSync(existing) && dirname(existing) !== existing) existing = dirname(existing);
  const real = resolve(realpathSync(existing), relative(existing, full));
  const rel = relative(realpathSync(REPO_ROOT), real);
  if (!rel.startsWith('..') && !isAbsolute(rel)) {
    throw new UsageError(`${what} ${path} is inside the repository: keep keys outside it`);
  }
  return full;
}

function password(values: Values, env: NodeJS.ProcessEnv): string | undefined {
  const file = str(values, 'password-file');
  if (file !== undefined) return readFileSync(file, 'utf8').replace(/\r?\n$/, '');
  const value = env['MINISIGN_PASSWORD'];
  return value === '' ? undefined : value; // an unset GitHub secret arrives as ''
}

type Out = (line: string) => void;

interface Io {
  readonly env: NodeJS.ProcessEnv;
  readonly out: Out;
  readonly err: Out;
}

function validateCommand(argv: string[], io: Io): number {
  const { values } = args(argv, { root: { type: 'string' } });
  const { content, issues, warnings } = checkTree(rootOf(values));
  for (const warning of warnings) io.err(`warning: ${formatIssue(warning)}`);
  for (const issue of issues) io.err(formatIssue(issue));
  const warned = warnings.length > 0 ? `, ${String(warnings.length)} warning(s)` : '';
  if (issues.length > 0) {
    io.err(
      `validate: ${String(issues.length)} issue(s)${warned} in ${String(content.files.length)} files`,
    );
    return 1;
  }
  const version = content.active?.data.version ?? '-';
  io.out(
    `validate: ${String(content.files.length)} files ok${warned} (active method version ${version})`,
  );
  return 0;
}

function scoreCommand(argv: string[], io: Io): number {
  const { values } = args(argv, { root: { type: 'string' }, out: { type: 'string' } });
  const text = serialise(scoreContent(loadValidTree(rootOf(values))));
  const out = str(values, 'out');
  if (out === undefined) io.out(text.trimEnd());
  else writeFileSync(out, text);
  return 0;
}

function bundleCommand(argv: string[], io: Io): number {
  const { values } = args(argv, {
    root: { type: 'string' },
    out: { type: 'string' },
    tag: { type: 'string' },
    'generated-at': { type: 'string' },
    since: { type: 'string' },
  });
  const root = rootOf(values);
  const outDir = resolve(str(values, 'out') ?? resolve(root, 'dist'));
  const tag = str(values, 'tag');
  const generatedAt = str(values, 'generated-at');
  const since = str(values, 'since');
  const files = writeBundle({
    root,
    outDir,
    env: io.env,
    ...(tag === undefined ? {} : { tag }),
    ...(generatedAt === undefined ? {} : { generatedAt }),
    ...(since === undefined ? {} : { since }),
  });
  io.out(`bundle: wrote ${outDir}/bundle.json and SHA256SUMS`);
  io.out(files.sums.trimEnd());
  return 0;
}

function keygenCommand(argv: string[], io: Io): number {
  const { values } = args(argv, {
    'secret-key': { type: 'string' },
    'public-key': { type: 'string' },
    'password-file': { type: 'string' },
    unencrypted: { type: 'boolean' },
    force: { type: 'boolean' },
  });
  const secretPath = outsideRepository(required(values, 'secret-key'), 'secret key');
  const publicPath = resolve(required(values, 'public-key'));
  for (const path of [secretPath, publicPath]) {
    if (existsSync(path) && values['force'] !== true) {
      throw new UsageError(`${path} exists (pass --force to overwrite)`);
    }
  }
  const secret = password(values, io.env);
  if (secret === undefined && values['unencrypted'] !== true) {
    throw new UsageError('set MINISIGN_PASSWORD or --password-file, or pass --unencrypted');
  }
  if (secret !== undefined && values['unencrypted'] === true) {
    throw new UsageError('--unencrypted and a password exclude each other');
  }
  const { secretKey, publicKey } = generateKeyPair();
  writeFileSync(
    secretPath,
    formatSecretKey(secretKey, secret === undefined ? {} : { password: secret }),
    {
      mode: 0o600,
    },
  );
  writeFileSync(publicPath, formatPublicKey(publicKey));
  io.out(`keygen: key id ${keyIdHex(publicKey.keyId)}`);
  io.out(`secret key: ${secretPath}${secret === undefined ? ' (unencrypted)' : ''}`);
  io.out(`public key: ${publicPath}`);
  io.out(formatPublicKey(publicKey).split('\n')[1] ?? '');
  return 0;
}

function signCommand(argv: string[], io: Io): number {
  const { values, positionals } = args(argv, {
    'secret-key': { type: 'string' },
    'password-file': { type: 'string' },
    'trusted-comment': { type: 'string' },
    'untrusted-comment': { type: 'string' },
    tag: { type: 'string' },
  });
  if (positionals.length === 0) throw new UsageError('sign: name the files to sign');
  const tag = str(values, 'tag');
  const keyPath = str(values, 'secret-key');
  let keyText: string;
  if (keyPath !== undefined)
    keyText = readFileSync(outsideRepository(keyPath, 'secret key'), 'utf8');
  else if ((io.env['MINISIGN_SECRET_KEY'] ?? '') !== '')
    keyText = io.env['MINISIGN_SECRET_KEY'] ?? '';
  else throw new UsageError('pass --secret-key FILE or set MINISIGN_SECRET_KEY');
  const secret = isEncryptedSecretKey(keyText) ? password(values, io.env) : undefined;
  if (isEncryptedSecretKey(keyText) && secret === undefined) {
    throw new UsageError('the secret key is encrypted: set MINISIGN_PASSWORD or --password-file');
  }
  const secretKey = parseSecretKey(keyText, secret);
  for (const file of positionals) {
    const data = readFileSync(file);
    const trustedComment =
      str(values, 'trusted-comment') ??
      `${tag === undefined ? '' : `tag:${tag}\t`}file:${basename(file)}\thashed`;
    const untrusted = str(values, 'untrusted-comment');
    const signature = sign(data, secretKey, {
      trustedComment,
      ...(untrusted === undefined ? {} : { untrustedComment: untrusted }),
    });
    writeFileSync(`${file}.minisig`, signature);
    io.out(`sign: ${file}.minisig (key id ${keyIdHex(secretKey.keyId)})`);
  }
  return 0;
}

function verifyCommand(argv: string[], io: Io): number {
  const { values, positionals } = args(argv, {
    'public-key': { type: 'string' },
    'public-key-string': { type: 'string' },
    signature: { type: 'string' },
  });
  if (positionals.length === 0) throw new UsageError('verify: name the files to verify');
  const keyFile = str(values, 'public-key');
  const keyString = str(values, 'public-key-string');
  if ((keyFile === undefined) === (keyString === undefined)) {
    throw new UsageError('pass exactly one of --public-key FILE and --public-key-string B64');
  }
  const publicKey = parsePublicKey(keyString ?? readFileSync(keyFile ?? '', 'utf8'));
  if (str(values, 'signature') !== undefined && positionals.length !== 1) {
    throw new UsageError('--signature takes a single file');
  }
  let failed = 0;
  for (const file of positionals) {
    const signaturePath = str(values, 'signature') ?? `${file}.minisig`;
    try {
      const result = verify(readFileSync(file), readFileSync(signaturePath, 'utf8'), publicKey);
      io.out(`verify: ${file}: signature and trusted comment ok (key id ${result.keyId})`);
      io.out(`trusted comment: ${result.trustedComment}`);
    } catch (error) {
      if (!(error instanceof MinisignError)) throw error;
      io.err(`verify: ${file}: ${error.message}`);
      failed += 1;
    }
  }
  return failed === 0 ? 0 : 1;
}

async function webhookCommand(argv: string[], io: Io): Promise<number> {
  const { values } = args(argv, {
    url: { type: 'string' },
    tag: { type: 'string' },
    'bundle-url': { type: 'string' },
    bundle: { type: 'string' },
  });
  const secret = io.env['WTC_WEBHOOK_SECRET'] ?? '';
  if (secret === '') throw new UsageError('set WTC_WEBHOOK_SECRET');
  const url = required(values, 'url');
  const payload = {
    tag: required(values, 'tag'),
    bundle_url: required(values, 'bundle-url'),
    sha256: sha256Hex(readFileSync(required(values, 'bundle'))),
  };
  const result = await sendWebhook({ url, secret, payload });
  io.out(
    `webhook: ${payload.tag} delivered (HTTP ${String(result.status)}, attempt ${String(result.attempts)})`,
  );
  return 0;
}

const COMMANDS: Record<string, (argv: string[], io: Io) => number | Promise<number>> = {
  validate: validateCommand,
  score: scoreCommand,
  bundle: bundleCommand,
  keygen: keygenCommand,
  sign: signCommand,
  verify: verifyCommand,
  webhook: webhookCommand,
};

/** Runs one command; returns the exit code. Exported for tests. */
export async function main(argv: string[], io: Io): Promise<number> {
  const [name, ...rest] = argv;
  const command = name === undefined ? undefined : COMMANDS[name];
  if (command === undefined) {
    io.err(`usage: cli.ts <${Object.keys(COMMANDS).join('|')}> [options]`);
    return 2;
  }
  try {
    return await command(rest, io);
  } catch (error) {
    if (error instanceof ValidationError) {
      for (const issue of error.issues) io.err(formatIssue(issue));
      io.err(`${name}: the tree is not valid (run validate)`);
      return 1;
    }
    if (
      error instanceof UsageError ||
      error instanceof BundleError ||
      error instanceof MinisignError
    ) {
      io.err(`${name}: ${error.message}`);
      return error instanceof MinisignError ? 1 : 2;
    }
    throw error;
  }
}

if (
  process.argv[1] !== undefined &&
  realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const io: Io = {
    env: process.env,
    out: (line) => process.stdout.write(`${line}\n`),
    err: (line) => process.stderr.write(`${line}\n`),
  };
  process.exitCode = await main(process.argv.slice(2), io);
}
