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

/** A copy of fixtures/not-applicable (method 1.5.0+fixture, rule 8), plus a source register entry. */
export function notApplicableTree(): string {
  const root = tempDir('tree-na-');
  cpSync(join(REPO_ROOT, 'fixtures', 'not-applicable'), root, { recursive: true });
  put(root, 'sources/src-example-vendor.yaml', SOURCE);
  return root;
}

/**
 * A copy of fixtures/<name> (method 1.5.0+fixture), plus a source register entry: `publication`
 * (on-ramps: 70 % and weak partial criteria) or `publication-brokers` (rule 25).
 */
export function publicationTree(
  name: 'publication' | 'publication-brokers' = 'publication',
): string {
  const root = tempDir('tree-pub-');
  cpSync(join(REPO_ROOT, 'fixtures', name), root, { recursive: true });
  put(root, 'sources/src-example-vendor.yaml', SOURCE);
  return root;
}

/** A copy of fixtures/research-data (RD-M1: every research data block), with its own sources. */
export function researchTree(): string {
  const root = tempDir('tree-rd-');
  cpSync(join(REPO_ROOT, 'fixtures', 'research-data'), root, { recursive: true });
  return root;
}

/** A copy of fixtures/product-facts (PF-M1: offers, the new measurements and snapshots), with its own sources. */
export function factsTree(): string {
  const root = tempDir('tree-pf-');
  cpSync(join(REPO_ROOT, 'fixtures', 'product-facts'), root, { recursive: true });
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

/** German criterion translations for the fixture method (ADR-167 of the platform). */
export const TRANSLATIONS_DE = `language: de
method_version: 0.0.0-fixture
catalogues:
  hardware-wallets:
    security:
      name: Sicherheit
      description: Secure Element, Open Source, Audits, Erfahrungswerte, Multisig.
      state: approved
    cost:
      name: Kosten
      state: draft
`;

export const EVIDENCE = `product_id: hardware-wallets/hardware-a
items:
  - id: ev-001
    statement: The firmware is open source.
    sources: [src-example-vendor]
    retrieved_on: 2026-09-01
`;

export const CHANGE = `changes:
  - product: hardware-wallets/hardware-a
    criterion: privacy
    old: 74
    new: 78
    reason: Telemetry opt-out added.
    sources: [src-example-vendor]
    event_type: event_driven
`;
