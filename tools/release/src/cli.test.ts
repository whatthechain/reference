import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { main, REPO_ROOT } from './cli.ts';
import { formatSecretKey, generateKeyPair } from './minisign.ts';
import { cleanTemps, FIXTURE, fixtureTree, put, researchTree, tempDir } from './test-support.ts';

afterAll(cleanTemps);

async function run(args: string[], env: NodeJS.ProcessEnv = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const code = await main(args, { env, out: (l) => out.push(l), err: (l) => err.push(l) });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

const FAST = { opslimit: 32_768n, memlimit: 16_777_216n };

describe('cli', () => {
  it('prints usage for an unknown command', async () => {
    expect(await run([])).toMatchObject({ code: 2, err: expect.stringContaining('usage') });
    expect((await run(['publish'])).code).toBe(2);
    expect(await run(['validate', '--nope'])).toMatchObject({
      code: 2,
      err: expect.stringContaining('--nope'),
    });
  });

  it('validate: ok on the fixtures, file: path: message lines otherwise', async () => {
    expect(await run(['validate', '--root', FIXTURE])).toMatchObject({
      code: 0,
      out: 'validate: 17 files ok (active method version 0.0.0-fixture)',
    });
    const root = fixtureTree();
    put(root, 'categories/broken.yaml', 'id: broken\nname: Broken\n');
    const result = await run(['validate', '--root', root]);
    expect(result.code).toBe(1);
    expect(result.err).toContain('categories/broken.yaml: description: ');
    expect(result.err).toContain('validate: 1 issue(s) in 19 files');
  });

  it('validate: lists warnings without failing', async () => {
    const root = researchTree();
    const file = join(root, 'products/exchanges/exchange-full/assessment.yaml');
    const text = readFileSync(file, 'utf8');
    writeFileSync(
      file,
      text.replace('        not_higher: Fictional. No passkey or security key is offered.\n', ''),
    );
    const result = await run(['validate', '--root', root]);
    expect(result.code).toBe(0);
    expect(result.err).toBe(
      'warning: products/exchanges/exchange-full/assessment.yaml: criteria.security.reasons.protection-mechanisms.not_higher: missing: say what the next anchor needs (the sub-score is 75)',
    );
    expect(result.out).toMatch(/^validate: \d+ files ok, 1 warning\(s\) \(active method version /);
  });

  it('score: deterministic JSON to stdout or a file; refuses an invalid tree', async () => {
    const first = await run(['score', '--root', FIXTURE]);
    expect(first.code).toBe(0);
    expect(JSON.parse(first.out)).toHaveProperty(
      'categories.hardware-wallets.frontier.security',
      94,
    );
    const file = join(tempDir(), 'scores.json');
    await run(['score', '--root', FIXTURE, '--out', file]);
    expect(readFileSync(file, 'utf8')).toBe(`${first.out}\n`);
    const root = fixtureTree();
    put(root, 'categories/broken.yaml', 'id: broken\n');
    const broken = await run(['score', '--root', root]);
    expect(broken.code).toBe(1);
    expect(broken.err).toContain('the tree is not valid');
  });

  it('bundle: writes bundle.json and SHA256SUMS; reports configuration errors', async () => {
    const out = tempDir();
    const result = await run([
      'bundle',
      '--root',
      FIXTURE,
      '--out',
      out,
      '--tag',
      'ratings-2026-10-15',
      '--generated-at',
      '2026-10-15T09:00:00Z',
    ]);
    expect(result.code).toBe(0);
    expect(existsSync(join(out, 'bundle.json'))).toBe(true);
    expect(result.out).toContain('  bundle.json');
    const bad = await run(['bundle', '--root', FIXTURE, '--out', out, '--tag', 'nope']);
    expect(bad).toMatchObject({ code: 2, err: expect.stringContaining('is not a release tag') });
    const since = await run([
      'bundle',
      '--root',
      FIXTURE,
      '--out',
      out,
      '--tag',
      'ratings-2026-10-15',
      '--generated-at',
      '2026-10-15T09:00:00Z',
      '--since',
      'HEAD',
    ]);
    expect(since.code).toBe(2);
  });

  it('keygen, sign and verify: an encrypted key pair end to end', async () => {
    const dir = tempDir();
    const secretKey = join(dir, 'release.key');
    const publicKey = join(dir, 'release.pub');
    const passwordFile = join(dir, 'password');
    writeFileSync(passwordFile, 'correct horse\n');
    const generated = await run([
      'keygen',
      '--secret-key',
      secretKey,
      '--public-key',
      publicKey,
      '--password-file',
      passwordFile,
    ]);
    expect(generated.code).toBe(0);
    expect(generated.out).toMatch(/key id [0-9A-F]{16}/);
    expect(statSync(secretKey).mode & 0o777).toBe(0o600);
    expect(readFileSync(secretKey, 'utf8')).toContain('minisign encrypted secret key');

    const file = join(dir, 'bundle.json');
    writeFileSync(file, '{}\n');
    const signed = await run(
      ['sign', '--secret-key', secretKey, '--tag', 'ratings-2026-10-15', file],
      { MINISIGN_PASSWORD: 'correct horse' },
    );
    expect(signed.code).toBe(0);
    expect(readFileSync(`${file}.minisig`, 'utf8')).toContain(
      'trusted comment: tag:ratings-2026-10-15\tfile:bundle.json\thashed',
    );
    const verified = await run(['verify', '--public-key', publicKey, file]);
    expect(verified).toMatchObject({
      code: 0,
      out: expect.stringContaining('trusted comment: tag:ratings-2026-10-15'),
    });

    const key = readFileSync(publicKey, 'utf8').split('\n')[1] ?? '';
    expect(
      (await run(['verify', '--public-key-string', key, '--signature', `${file}.minisig`, file]))
        .code,
    ).toBe(0);
    writeFileSync(file, '{"x":1}\n');
    expect(await run(['verify', '--public-key-string', key, file])).toMatchObject({
      code: 1,
      err: expect.stringContaining('signature verification failed'),
    });
    expect(
      await run(['sign', '--secret-key', secretKey, file], { MINISIGN_PASSWORD: 'wrong' }),
    ).toMatchObject({ code: 1, err: expect.stringContaining('wrong password') });
  });

  it('sign: reads the key from MINISIGN_SECRET_KEY, with a custom trusted comment', async () => {
    const dir = tempDir();
    const { secretKey } = generateKeyPair();
    const file = join(dir, 'SHA256SUMS');
    writeFileSync(file, 'x\n');
    const env = {
      MINISIGN_SECRET_KEY: formatSecretKey(secretKey, { password: 'pw', limits: FAST }),
      MINISIGN_PASSWORD: 'pw',
    };
    expect(
      (
        await run(
          ['sign', '--trusted-comment', 'custom', '--untrusted-comment', 'release', file],
          env,
        )
      ).code,
    ).toBe(0);
    expect(readFileSync(`${file}.minisig`, 'utf8')).toMatch(
      /^untrusted comment: release\n.*\ntrusted comment: custom\n/,
    );
    expect(
      (await run(['sign', file], { MINISIGN_SECRET_KEY: env.MINISIGN_SECRET_KEY })).err,
    ).toContain('encrypted');
    expect((await run(['sign', file])).err).toContain('MINISIGN_SECRET_KEY');
    expect((await run(['sign'], env)).err).toContain('name the files');
    const plain = { MINISIGN_SECRET_KEY: formatSecretKey(secretKey) };
    expect((await run(['sign', file], plain)).code).toBe(0);
  });

  it('keygen: unencrypted keys, overwrite protection and keys inside the repository', async () => {
    const dir = tempDir();
    const secretKey = join(dir, 'k.key');
    const publicKey = join(dir, 'k.pub');
    expect(
      (await run(['keygen', '--secret-key', secretKey, '--public-key', publicKey])).err,
    ).toContain('--unencrypted');
    const plain = await run([
      'keygen',
      '--secret-key',
      secretKey,
      '--public-key',
      publicKey,
      '--unencrypted',
    ]);
    expect(plain.out).toContain('(unencrypted)');
    expect(
      (await run(['keygen', '--secret-key', secretKey, '--public-key', publicKey, '--unencrypted']))
        .err,
    ).toContain('exists');
    expect(
      (
        await run([
          'keygen',
          '--secret-key',
          secretKey,
          '--public-key',
          publicKey,
          '--unencrypted',
          '--force',
        ])
      ).code,
    ).toBe(0);
    expect(
      (
        await run(
          [
            'keygen',
            '--secret-key',
            secretKey,
            '--public-key',
            publicKey,
            '--force',
            '--unencrypted',
          ],
          { MINISIGN_PASSWORD: 'x' },
        )
      ).err,
    ).toContain('exclude');
    const inside = await run([
      'keygen',
      '--secret-key',
      join(REPO_ROOT, 'dist', 'x.key'),
      '--public-key',
      publicKey,
      '--unencrypted',
    ]);
    expect(inside).toMatchObject({
      code: 2,
      err: expect.stringContaining('inside the repository'),
    });
    expect((await run(['keygen', '--public-key', publicKey])).err).toContain(
      '--secret-key is required',
    );
    expect(
      (await run(['sign', '--secret-key', join(REPO_ROOT, 'package.json'), 'x'])).err,
    ).toContain('inside the repository');
  });

  it('verify: needs exactly one public key and one file per --signature', async () => {
    expect((await run(['verify', 'x'])).err).toContain('exactly one');
    expect(
      (await run(['verify', '--public-key-string', 'a', '--public-key', 'b', 'x'])).err,
    ).toContain('exactly one');
    expect((await run(['verify', '--public-key-string', 'a'])).err).toContain('name the files');
    const { publicKey } = generateKeyPair();
    const key = Buffer.concat([Buffer.from('Ed'), publicKey.keyId, publicKey.key]).toString(
      'base64',
    );
    expect(
      (await run(['verify', '--public-key-string', key, '--signature', 's', 'a', 'b'])).err,
    ).toContain('single file');
  });

  it('webhook: posts the bundle hash with the secret from the environment', async () => {
    const bodies: string[] = [];
    const server = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk: Buffer) => (body += chunk.toString()));
      req.on('end', () => {
        bodies.push(body);
        res.writeHead(200).end();
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const bundle = join(tempDir(), 'bundle.json');
    writeFileSync(bundle, '{}\n');
    const args = [
      'webhook',
      '--url',
      `http://127.0.0.1:${String(port)}/`,
      '--tag',
      'ratings-2026-10-15',
      '--bundle-url',
      'https://example.test/bundle.json',
      '--bundle',
      bundle,
    ];
    try {
      expect((await run(args)).err).toContain('WTC_WEBHOOK_SECRET');
      expect(await run(args, { WTC_WEBHOOK_SECRET: 's' })).toMatchObject({
        code: 0,
        out: expect.stringContaining('delivered (HTTP 200'),
      });
    } finally {
      server.close();
    }
    expect(JSON.parse(bodies[0] ?? '')).toEqual({
      tag: 'ratings-2026-10-15',
      bundle_url: 'https://example.test/bundle.json',
      sha256: 'ca3d163bab055381827226140568f3bef7eaac187cebd76878e0b63e9e442356',
    });
  });

  it('runs as a script from the repository root', () => {
    const result = spawnSync(
      'node',
      ['tools/release/src/cli.ts', 'validate', '--root', 'fixtures/appendix-a'],
      {
        cwd: REPO_ROOT,
        encoding: 'utf8',
      },
    );
    expect(result.stdout).toContain('17 files ok');
    expect(result.status).toBe(0);
  });
});
