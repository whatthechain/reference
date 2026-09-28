import { afterEach, describe, expect, it } from 'vitest';
import { parseLabels } from './method-check.ts';
import { fixtureRepo, type Repo } from './repo.test-data.ts';

const repos: Repo[] = [];
const repo = () => {
  const created = fixtureRepo();
  repos.push(created);
  return created;
};
afterEach(() => {
  for (const created of repos.splice(0)) created.cleanup();
});

const V0 = 'method/versions/0.0.0-fixture.yaml';

/** Adds method version `version` as a copy of the fixture version. */
const addVersion = (r: Repo, version: string, file = `method/versions/${version}.yaml`) =>
  r.write(file, r.read(V0).replace('version: 0.0.0-fixture', `version: ${version}`));

describe('method-check --base --labels', () => {
  it('passes a pull request that does not touch method/', () => {
    const r = repo();
    r.score('hardware-a', 'cost', 60).commit('score');
    expect(r.run('method-check', '--base', 'main', '--labels', '')).toEqual({
      code: 0,
      out: 'method-check: method/ is unchanged',
      err: '',
    });
  });

  it('passes a new, higher version with the method-change label', () => {
    const r = repo();
    addVersion(r, '1.0.0').write('method/CHANGELOG.md', '# 1.0.0\n').commit('method 1.0.0');
    expect(r.run('method-check', '--base', 'main', '--labels', 'content, method-change')).toEqual({
      code: 0,
      out: 'method-check: method change to 1.0.0 (from 0.0.0-fixture), labelled `method-change`',
      err: '',
    });
  });

  it('fails a method change without the label', () => {
    const r = repo();
    addVersion(r, '1.0.0').commit('method 1.0.0');
    const result = r.run('method-check', '--base', 'main', '--labels', 'content');
    expect(result.code).toBe(1);
    expect(result.err).toContain(
      'method/ changes (method/versions/1.0.0.yaml): add the label `method-change`',
    );
  });

  it('fails a method change without a version bump, even with the label', () => {
    const r = repo();
    r.write('method/methodology.md', '# Methodology\n\nEdited.\n').commit('edit prose');
    const result = r.run('method-check', '--base', 'main', '--labels', 'method-change');
    expect(result.code).toBe(1);
    expect(result.err).toBe(
      'method-check: 1 problem:\n  method/ changes need a new method/versions/<semver>.yaml above 0.0.0-fixture',
    );
  });

  it('fails an edit of a published version file, with or without the label', () => {
    const r = repo();
    r.set(V0, ['catalogues', 'hardware-wallets', 'default_weights', 'cost'], 11).commit('edit');
    for (const labels of ['', 'method-change']) {
      const result = r.run('method-check', '--base', 'main', '--labels', labels);
      expect(result.code).toBe(1);
      expect(result.err).toContain(
        `${V0}: published method versions are immutable (modified); add a new version instead`,
      );
    }
  });

  it('fails deleting or renaming a published version file', () => {
    const r = repo();
    addVersion(r, '1.0.0');
    r.remove(V0).commit('replace');
    const result = r.run('method-check', '--base', 'main', '--labels', 'method-change');
    expect(result.code).toBe(1);
    expect(result.err).toContain(`${V0}: published method versions are immutable (deleted)`);
  });

  it('fails a new version that is not higher than the current one', () => {
    const r = repo();
    addVersion(r, '0.0.0-alpha').commit('lower');
    const result = r.run('method-check', '--base', 'main', '--labels', 'method-change');
    expect(result.code).toBe(1);
    expect(result.err).toBe(
      'method-check: 1 problem:\n  method/versions/0.0.0-alpha.yaml: 0.0.0-alpha must be higher than the current method version 0.0.0-fixture',
    );
  });

  it('fails a version file whose name is not a semantic version', () => {
    const r = repo();
    addVersion(r, '1.1', 'method/versions/v1.1.yaml').commit('bad name');
    const result = r.run('method-check', '--base', 'main', '--labels', 'method-change');
    expect(result.code).toBe(1);
    expect(result.err).toContain(
      'method/versions/v1.1.yaml: the file name must be a semantic version (method/versions/1.1.0.yaml)',
    );
    expect(result.err).not.toContain('need a new');
  });

  it('accepts the first method version of an empty repository', () => {
    const r = repo();
    const fixture = r.read(V0);
    r.git('rm', '--quiet', '-r', 'method');
    r.commit('no method yet');
    r.git('branch', '--quiet', '--force', 'main', 'HEAD');
    r.write('method/versions/1.0.0.yaml', fixture.replace('0.0.0-fixture', '1.0.0'));
    r.commit('first method version');
    expect(r.run('method-check', '--base', 'main', '--labels', 'method-change')).toMatchObject({
      code: 0,
      out: 'method-check: method change to 1.0.0 (from none), labelled `method-change`',
    });
  });

  it('reads labels from a comma-separated list', () => {
    expect([...parseLabels(' method-change , ,content,')]).toEqual(['method-change', 'content']);
    expect(parseLabels('').size).toBe(0);
  });
});
