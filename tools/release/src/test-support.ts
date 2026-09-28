// Test helpers: temporary copies of the fixture tree that tests can break on purpose.
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { REPO_ROOT } from './cli.ts';

export const FIXTURE = join(REPO_ROOT, 'fixtures', 'appendix-a');

const temps: string[] = [];

export function tempDir(prefix = 'release-'): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  temps.push(dir);
  return dir;
}

export function cleanTemps(): void {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
}

/** A copy of fixtures/appendix-a, plus a source register entry, in a fresh temporary directory. */
export function fixtureTree(): string {
  const root = tempDir('tree-');
  cpSync(FIXTURE, root, { recursive: true });
  put(root, 'sources/src-example-vendor.yaml', SOURCE);
  return root;
}

export function put(root: string, path: string, text: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

export const SOURCE = `id: src-example-vendor
publisher: Example Vendor
title: Firmware release notes
url: https://example.com/release-notes
licence: TODO(to be provided by the client)
redistributable: false
attribution: null
cadence: on_publication
owner: Rating team
`;

export const EVIDENCE = `product_id: hardware-wallets/hardware-a
items:
  - id: ev-001
    statement: The firmware is open source.
    sources: [src-example-vendor]
    retrieved_on: 2026-09-01
`;

export const TERM = (id: string, extra = '') => `id: ${id}
term: ${id}
definition: A test definition.
category: ownership-and-custody
${extra}`;

export const CHANGE = `changes:
  - product: hardware-wallets/hardware-a
    criterion: privacy
    old: 74
    new: 78
    reason: Telemetry opt-out added.
    sources: [src-example-vendor]
    event_type: event_driven
`;
