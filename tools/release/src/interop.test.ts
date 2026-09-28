// Interoperability with the real minisign binary, in a container (P1-M2 exit 2). Runs when Docker
// is available and skips with a visible notice otherwise; MINISIGN_INTEROP=required turns the skip
// into a failure (for CI runners that must prove it).
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { writeBundle } from './bundle.ts';
import { main } from './cli.ts';
import { formatPublicKey, formatSecretKey, generateKeyPair } from './minisign.ts';
import { cleanTemps, FIXTURE, tempDir } from './test-support.ts';

/** minisign 0.12, pinned by digest (linux/amd64; runs emulated on arm64 hosts). */
export const MINISIGN_IMAGE =
  'jedisct1/minisign@sha256:ee60186c5d05e342e66cbc81133aa744d026752d909d8ea021a15c4d16b1193b';

const dockerAvailable =
  spawnSync('docker', ['info'], { stdio: 'ignore', timeout: 20_000 }).status === 0;
const imageAvailable =
  dockerAvailable &&
  spawnSync('docker', ['pull', '--platform', 'linux/amd64', MINISIGN_IMAGE], {
    stdio: 'ignore',
    timeout: 300_000,
  }).status === 0;

if (!imageAvailable) {
  const message = 'minisign interop test SKIPPED: Docker or the minisign image is not available';
  if (process.env['MINISIGN_INTEROP'] === 'required') throw new Error(message);
  console.warn(`\n  ⚠ ${message}\n`);
}

describe.runIf(imageAvailable)(
  'interop with the real minisign (Docker)',
  { timeout: 180_000 },
  () => {
    let dir = '';
    const user =
      typeof process.getuid === 'function'
        ? [`--user=${String(process.getuid())}:${String(process.getgid?.() ?? 0)}`]
        : [];

    const minisign = (args: string[], input = '') => {
      const result = spawnSync(
        'docker',
        [
          'run',
          '--rm',
          '-i',
          '--platform',
          'linux/amd64',
          ...user,
          '-v',
          `${dir}:/data`,
          '-w',
          '/data',
          MINISIGN_IMAGE,
          ...args,
        ],
        { encoding: 'utf8', input, timeout: 120_000 },
      );
      const output = `${result.stdout}${result.stderr}`.trim();
      console.log(`$ minisign ${args.join(' ')}\n${output}\n(exit ${String(result.status)})`);
      return { status: result.status, output };
    };

    const ours = async (args: string[], env: NodeJS.ProcessEnv = {}) => {
      const lines: string[] = [];
      const code = await main(args, { env, out: (l) => lines.push(l), err: (l) => lines.push(l) });
      console.log(
        `$ cli.ts ${args.map((a) => a.replace(dir, '<tmp>')).join(' ')}\n${lines.join('\n').replaceAll(dir, '<tmp>')}\n(exit ${String(code)})`,
      );
      return { code, output: lines.join('\n') };
    };

    beforeAll(() => {
      dir = tempDir('interop-');
      writeBundle({
        root: FIXTURE,
        outDir: dir,
        tag: 'ratings-2026-10-15',
        generatedAt: '2026-10-15T09:00:00Z',
      });
    });
    afterAll(cleanTemps);

    it('minisign verifies a bundle signed by us (encrypted key)', async () => {
      const { secretKey, publicKey } = generateKeyPair();
      const keyFile = join(dir, 'ours.key');
      writeFileSync(
        keyFile,
        formatSecretKey(secretKey, {
          password: 'pw',
          limits: { opslimit: 32_768n, memlimit: 16_777_216n },
        }),
      );
      writeFileSync(join(dir, 'ours.pub'), formatPublicKey(publicKey));
      const signed = await ours(
        ['sign', '--secret-key', keyFile, '--tag', 'ratings-2026-10-15', join(dir, 'bundle.json')],
        {
          MINISIGN_PASSWORD: 'pw',
        },
      );
      expect(signed.code).toBe(0);
      const result = minisign(['-V', '-p', 'ours.pub', '-m', 'bundle.json']);
      expect(result.status).toBe(0);
      expect(result.output).toContain('Signature and comment signature verified');
      expect(result.output).toContain(
        'Trusted comment: tag:ratings-2026-10-15\tfile:bundle.json\thashed',
      );

      // minisign also signs with our encrypted secret key file.
      const again = minisign(
        ['-S', '-s', 'ours.key', '-m', 'SHA256SUMS', '-t', 'by minisign with our key'],
        'pw\n',
      );
      expect(again.status).toBe(0);
      expect(
        (await ours(['verify', '--public-key', join(dir, 'ours.pub'), join(dir, 'SHA256SUMS')]))
          .code,
      ).toBe(0);
    });

    it('minisign rejects a tampered bundle signed by us', () => {
      writeFileSync(
        join(dir, 'tampered.json'),
        readFileSync(join(dir, 'bundle.json'), 'utf8').replace(
          '"overall_default": 82',
          '"overall_default": 83',
        ),
      );
      writeFileSync(
        join(dir, 'tampered.json.minisig'),
        readFileSync(join(dir, 'bundle.json.minisig')),
      );
      const result = minisign(['-V', '-p', 'ours.pub', '-m', 'tampered.json']);
      expect(result.status).not.toBe(0);
    });

    it('we verify a bundle signed by minisign (unencrypted key, -W)', async () => {
      expect(minisign(['-G', '-W', '-p', 'theirs.pub', '-s', 'theirs.key']).status).toBe(0);
      const signed = minisign([
        '-S',
        '-s',
        'theirs.key',
        '-m',
        'bundle.json',
        '-x',
        'bundle.json.theirs',
        '-t',
        'tag:ratings-2026-10-15',
      ]);
      expect(signed.status).toBe(0);
      const verified = await ours([
        'verify',
        '--public-key',
        join(dir, 'theirs.pub'),
        '--signature',
        join(dir, 'bundle.json.theirs'),
        join(dir, 'bundle.json'),
      ]);
      expect(verified.code).toBe(0);
      expect(verified.output).toContain('trusted comment: tag:ratings-2026-10-15');
      const wrongKey = await ours([
        'verify',
        '--public-key',
        join(dir, 'ours.pub'),
        '--signature',
        join(dir, 'bundle.json.theirs'),
        join(dir, 'bundle.json'),
      ]);
      expect(wrongKey.code).toBe(1);
    });

    it('we sign with a minisign-generated encrypted key, and minisign verifies it', async () => {
      expect(minisign(['-G', '-p', 'enc.pub', '-s', 'enc.key'], 'secret\nsecret\n').status).toBe(0);
      const keyFile = join(dir, 'enc.key');
      const signed = await ours(
        ['sign', '--secret-key', keyFile, '--tag', 'ratings-2026-10-15', join(dir, 'SHA256SUMS')],
        {
          MINISIGN_PASSWORD: 'secret',
        },
      );
      expect(signed.code).toBe(0);
      const result = minisign(['-V', '-p', 'enc.pub', '-m', 'SHA256SUMS']);
      expect(result.status).toBe(0);
      expect(result.output).toContain('Signature and comment signature verified');
    });
  },
);
