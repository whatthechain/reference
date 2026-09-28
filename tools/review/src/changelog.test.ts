import { afterEach, describe, expect, it } from 'vitest';
import { change, changesYaml, fixtureRepo, type Repo } from './repo.test-data.ts';

const repos: Repo[] = [];
const repo = (subdir?: string) => {
  const created = fixtureRepo(subdir);
  repos.push(created);
  return created;
};
afterEach(() => {
  for (const created of repos.splice(0)) created.cleanup();
});

describe('changelog --base (P1-M2 exit criterion 1)', () => {
  it('passes a pull request that changes no score', () => {
    const r = repo();
    r.write('products/README.md', 'Products.\n').commit('docs');
    expect(r.run('changelog', '--base', 'main')).toEqual({
      code: 0,
      out: 'changelog: no criterion score changes',
      err: '',
    });
  });

  it('fails a score change without a changelog entry, naming it', () => {
    const r = repo();
    r.score('hardware-a', 'security', 90).commit('lower security');
    const result = r.run('changelog', '--base', 'main');
    expect(result.code).toBe(1);
    expect(result.err).toContain(
      'hardware-wallets/hardware-a security: 94 → 90 has no entry in changes/*.yaml',
    );
    expect(result.out).toBe('');
  });

  it('passes the same change with a matching entry', () => {
    const r = repo();
    r.score('hardware-a', 'security', 90)
      .score('mobile-d', 'cost', 70)
      .write(
        'changes/2026-10-15-security-review.yaml',
        changesYaml([
          change({ product: 'hardware-a', criterion: 'security', old: 94, new: 90 }),
          change({ product: 'mobile-d', criterion: 'cost', old: 85, new: 70 }),
        ]),
      )
      .commit('lower security, with entries');
    expect(r.run('changelog', '--base', 'main')).toEqual({
      code: 0,
      out: 'changelog: 2 score changes, each with its entry in changes/',
      err: '',
    });
  });

  it('fails an entry whose old or new score does not match', () => {
    const r = repo();
    r.score('hardware-a', 'security', 90)
      .write(
        'changes/2026-10-15-security.yaml',
        changesYaml([change({ product: 'hardware-a', criterion: 'security', old: 94, new: 91 })]),
      )
      .commit('mismatch');
    const result = r.run('changelog', '--base', 'main');
    expect(result.code).toBe(1);
    expect(result.err).toContain(
      'hardware-wallets/hardware-a security: changes/2026-10-15-security.yaml says 94 → 91, but the score changes 94 → 90',
    );
  });

  it('fails an entry for a score that does not change', () => {
    const r = repo();
    r.write(
      'changes/2026-10-15-noop.yaml',
      changesYaml([change({ product: 'hardware-b', criterion: 'cost', old: 74, new: 75 })]),
    ).commit('stray entry');
    const result = r.run('changelog', '--base', 'main');
    expect(result.code).toBe(1);
    expect(result.err).toContain(
      'hardware-wallets/hardware-b cost: changes/2026-10-15-noop.yaml says 74 → 75, but that score does not change',
    );
  });

  it('fails two entries for one change, across files', () => {
    const r = repo();
    const entry = change({ product: 'hardware-a', criterion: 'security', old: 94, new: 90 });
    r.score('hardware-a', 'security', 90)
      .write('changes/2026-10-15-a.yaml', changesYaml([entry]))
      .write('changes/2026-10-15-b.yaml', changesYaml([entry]))
      .commit('twice');
    const result = r.run('changelog', '--base', 'main');
    expect(result.code).toBe(1);
    expect(result.err).toContain(
      'hardware-wallets/hardware-a security: 94 → 90 has 2 entries (changes/2026-10-15-a.yaml, changes/2026-10-15-b.yaml); write one',
    );
  });

  it('fails a changes file that is not named <date>-<slug>.yaml', () => {
    const r = repo();
    r.score('hardware-a', 'security', 90)
      .write(
        'changes/security.yaml',
        changesYaml([change({ product: 'hardware-a', criterion: 'security', old: 94, new: 90 })]),
      )
      .commit('misnamed');
    const result = r.run('changelog', '--base', 'main');
    expect(result.code).toBe(1);
    expect(result.err).toContain(
      'changes/security.yaml: changes files are named changes/<YYYY-MM-DD>-<slug>.yaml',
    );
    expect(result.err).toContain('has no entry');
  });

  it('treats a score that becomes not rated as a change to null', () => {
    const r = repo();
    r.score('hardware-a', 'privacy', null).commit('unrate privacy');
    expect(r.run('changelog', '--base', 'main').err).toContain(
      'hardware-wallets/hardware-a privacy: 78 → null has no entry',
    );
    r.write(
      'changes/2026-10-15-privacy.yaml',
      changesYaml([change({ product: 'hardware-a', criterion: 'privacy', old: 78, new: null })]),
    ).commit('entry');
    expect(r.run('changelog', '--base', 'main').code).toBe(0);
  });

  it('needs entries from null for a new product, and to null for a removed one', () => {
    const r = repo();
    r.write(
      'products/hardware-wallets/hardware-g/product.yaml',
      'id: hardware-wallets/hardware-g\ncategory: hardware-wallets\nname: Hardware G\n',
    )
      .write(
        'products/hardware-wallets/hardware-g/assessment.yaml',
        [
          'product_id: hardware-wallets/hardware-g',
          'method_version: 0.0.0-fixture',
          'criteria:',
          '  cost:',
          '    score: 50',
          '    confidence: low',
          '    rationale: Fictional.',
          '',
        ].join('\n'),
      )
      .remove('products/hardware-wallets/hardware-f/assessment.yaml')
      .remove('products/hardware-wallets/hardware-f/product.yaml')
      .commit('add g, remove f');
    const { code, err } = r.run('changelog', '--base', 'main');
    expect(code).toBe(1);
    expect(err).toContain('hardware-wallets/hardware-g cost: null → 50 has no entry');
    expect(err).toContain('hardware-wallets/hardware-f security: 99 → null has no entry');
    // Criteria that stay unrated (null → null) are not changes.
    expect(err).not.toContain('hardware-g security');
  });

  it('does not count an existing entry whose reason is corrected', () => {
    const r = repo();
    const entry = change({ product: 'hardware-a', criterion: 'security', old: 94, new: 90 });
    r.checkout('main')
      .score('hardware-a', 'security', 90)
      .write('changes/2026-10-01-security.yaml', changesYaml([entry]))
      .commit('earlier change on main');
    r.git('branch', '--quiet', '--force', 'pr', 'main');
    r.checkout('pr')
      .write(
        'changes/2026-10-01-security.yaml',
        changesYaml([{ ...entry, reason: 'Corrected reason.' }]),
      )
      .commit('fix reason');
    expect(r.run('changelog', '--base', 'main').code).toBe(0);
  });

  it('measures from the merge base, not from the moving base branch', () => {
    const r = repo();
    r.score('hardware-b', 'cost', 81)
      .write(
        'changes/2026-10-15-cost.yaml',
        changesYaml([change({ product: 'hardware-b', criterion: 'cost', old: 74, new: 81 })]),
      )
      .commit('pr change');
    r.checkout('main').score('mobile-c', 'cost', 87);
    r.write(
      'changes/2026-10-14-other.yaml',
      changesYaml([change({ product: 'mobile-c', criterion: 'cost', old: 88, new: 87 })]),
    ).commit('landed on main meanwhile');
    r.checkout('pr');
    expect(r.run('changelog', '--base', 'main')).toMatchObject({ code: 0 });
  });

  it('works when the reference tree is a subdirectory of the repository', () => {
    const r = repo('reference');
    r.score('hardware-a', 'security', 90).commit('lower security');
    expect(r.run('changelog', '--base', 'main').err).toContain(
      'hardware-wallets/hardware-a security: 94 → 90 has no entry',
    );
  });
});
